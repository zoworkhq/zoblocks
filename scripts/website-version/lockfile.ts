import { parseAllDocuments } from "yaml";
import type { ChangeClassification } from "./detection";
import { isTestOnlyPackage } from "./dependency-filter";

type RecordValue = Record<string, unknown>;
export type LockRoots = ReadonlyMap<string, ReadonlySet<string>>;

export interface LockfileImpact {
  classification: ChangeClassification;
  hasUnresolved: boolean;
  reason: string;
  diagnostics: string[];
  reachablePackages: string[];
}

interface ParsedLock {
  importers: RecordValue;
  packages: RecordValue;
  snapshots: RecordValue;
  settings: unknown;
  resolutionRules: RecordValue;
}

const isRecord = (value: unknown): value is RecordValue =>
  !!value && typeof value === "object" && !Array.isArray(value);

function stable(value: unknown): string {
  if (Array.isArray(value)) return "[" + value.map(stable).join(",") + "]";
  if (isRecord(value))
    return (
      "{" +
      Object.entries(value)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, item]) => JSON.stringify(key) + ":" + stable(item))
        .join(",") +
      "}"
    );
  return JSON.stringify(value);
}

function parseLock(
  text: string | undefined,
  label: string,
): {
  lock?: ParsedLock;
  diagnostics: string[];
} {
  if (text === undefined) return { diagnostics: [label + " snapshot is missing pnpm-lock.yaml."] };
  const diagnostics: string[] = [];
  try {
    const documents = parseAllDocuments(text);
    if (documents.length !== 1)
      return {
        diagnostics: [label + " pnpm-lock.yaml must contain exactly one YAML document."],
      };
    const document = documents[0];
    if (!document) return { diagnostics: [label + " pnpm-lock.yaml document is missing."] };
    if (document.errors.length || document.warnings.length) {
      diagnostics.push(
        ...document.errors.map((error) => label + " pnpm-lock.yaml: " + error.message),
        ...document.warnings.map((warning) => label + " pnpm-lock.yaml: " + warning.message),
      );
      return { diagnostics };
    }
    const value: unknown = document.toJS();
    if (!isRecord(value))
      return { diagnostics: [label + " pnpm-lock.yaml root must be a mapping."] };
    if (String(value.lockfileVersion) !== "9.0")
      return {
        diagnostics: [
          label +
            " pnpm lockfile version " +
            String(value.lockfileVersion ?? "missing") +
            " is unsupported; expected 9.0.",
        ],
      };
    const importers = value.importers;
    const packages = value.packages;
    const snapshots = value.snapshots;
    if (!isRecord(importers) || !isRecord(packages) || !isRecord(snapshots))
      return {
        diagnostics: [
          label + " pnpm v9 lockfile is missing importers, packages, or snapshots mappings.",
        ],
      };
    const resolutionRules: RecordValue = {};
    for (const key of [
      "overrides",
      "patchedDependencies",
      "packageExtensions",
      "peerDependencyRules",
      "catalogs",
    ]) {
      if (key in value) resolutionRules[key] = value[key];
    }
    return {
      lock: { importers, packages, snapshots, settings: value.settings, resolutionRules },
      diagnostics,
    };
  } catch (error) {
    return {
      diagnostics: [
        label +
          " pnpm-lock.yaml could not be parsed: " +
          (error instanceof Error ? error.message : String(error)),
      ],
    };
  }
}

function packageNameFromRule(key: string): string | undefined {
  if (key.startsWith("@")) {
    const match = /^(@[^/]+\/[^@>]+)(?:[@>]|$)/.exec(key);
    return match?.[1];
  }
  return /^([^@>]+)(?:[@>]|$)/.exec(key)?.[1];
}

export function selectRelevantRules(
  rules: RecordValue,
  reachableNames: ReadonlySet<string>,
): RecordValue {
  const result: RecordValue = {};
  for (const [kind, value] of Object.entries(rules)) {
    if (!isRecord(value)) {
      result[kind] = value;
      continue;
    }
    const selected: RecordValue = {};
    for (const [key, item] of Object.entries(value)) {
      const packageName = packageNameFromRule(key);
      if (packageName && reachableNames.has(packageName)) selected[key] = item;
      else if (key === "*") selected[key] = item;
    }
    if (Object.keys(selected).length > 0) result[kind] = selected;
  }
  return result;
}

function packageNameFromSnapshotId(id: string): string | undefined {
  const base = id.slice(0, id.indexOf("(") < 0 ? undefined : id.indexOf("("));
  const separator = base.startsWith("@")
    ? base.indexOf("@", base.indexOf("/") + 1)
    : base.indexOf("@");
  return separator > 0 ? base.slice(0, separator) : undefined;
}

/** Remove only peer contexts for packages known to be test tooling. */
function normalizePeerContexts(id: string): string {
  const firstPeer = id.indexOf("(");
  if (firstPeer < 0) return id;
  let result = id.slice(0, firstPeer);
  let cursor = firstPeer;
  while (cursor < id.length) {
    if (id[cursor] !== "(") return id;
    const start = ++cursor;
    let depth = 1;
    while (cursor < id.length && depth > 0) {
      if (id[cursor] === "(") depth++;
      else if (id[cursor] === ")") depth--;
      cursor++;
    }
    if (depth !== 0) return id;
    const peer = id.slice(start, cursor - 1);
    const peerName = packageNameFromSnapshotId(peer);
    if (!peerName || !isTestOnlyPackage(peerName))
      result += "(" + normalizePeerContexts(peer) + ")";
  }
  return result;
}

function normalizedVersion(name: string, version: string): string {
  const prefix = name + "@";
  const normalized = normalizePeerContexts(prefix + version);
  return normalized.startsWith(prefix) ? normalized.slice(prefix.length) : version;
}

function normalizedSnapshot(snapshot: RecordValue): RecordValue {
  const result: RecordValue = { ...snapshot };
  for (const section of ["dependencies", "optionalDependencies"]) {
    const dependencies = snapshot[section];
    if (!isRecord(dependencies)) continue;
    result[section] = Object.fromEntries(
      Object.entries(dependencies)
        .filter(([name]) => !isTestOnlyPackage(name))
        .map(([name, version]) => [
          name,
          typeof version === "string" ? normalizedVersion(name, version) : version,
        ]),
    );
  }
  if (Array.isArray(snapshot.transitivePeerDependencies))
    result.transitivePeerDependencies = snapshot.transitivePeerDependencies.filter(
      (name): name is string => typeof name === "string" && !isTestOnlyPackage(name),
    );
  return result;
}

function snapshotId(name: string, version: string, snapshots: RecordValue): string | undefined {
  if (version.startsWith("link:") || version.startsWith("workspace:")) return undefined;
  const exact = name + "@" + version;
  if (exact in snapshots) return exact;
  const normalized = normalizePeerContexts(exact);
  const matches = Object.keys(snapshots).filter((id) => normalizePeerContexts(id) === normalized);
  if (matches.length === 1) return matches[0];
  if (matches.length > 1) {
    const firstId = matches[0];
    const firstSnapshot = firstId ? snapshots[firstId] : undefined;
    if (firstId && isRecord(firstSnapshot)) {
      const first = stable(normalizedSnapshot(firstSnapshot));
      if (
        matches.every(
          (id) =>
            isRecord(snapshots[id]) &&
            stable(normalizedSnapshot(snapshots[id] as RecordValue)) === first,
        )
      )
        return firstId;
    }
  }
  return undefined;
}

function addProjectGraph(
  lock: ParsedLock,
  roots: LockRoots,
  records: Map<string, string>,
  reachableNames: Set<string>,
  diagnostics: string[],
  label: string,
): void {
  const queue: Array<{ name: string; version: string; from: string }> = [];
  for (const [importerPath, names] of roots) {
    if (names.size === 0) continue;
    const importer = lock.importers[importerPath];
    if (!isRecord(importer)) {
      diagnostics.push(label + " lockfile has no importer for " + importerPath + ".");
      continue;
    }
    const foundNames = new Set<string>();
    for (const section of [
      "dependencies",
      "devDependencies",
      "optionalDependencies",
      "peerDependencies",
    ]) {
      const values = importer[section];
      if (!isRecord(values)) continue;
      for (const [name, raw] of Object.entries(values)) {
        if (!names.has(name)) continue;
        foundNames.add(name);
        const entry = typeof raw === "string" ? { specifier: raw, version: raw } : raw;
        if (!isRecord(entry) || typeof entry.version !== "string") {
          diagnostics.push(
            label +
              " importer " +
              importerPath +
              " has an unresolved " +
              section +
              " entry for " +
              name +
              ".",
          );
          continue;
        }
        const key = "importer:" + importerPath + ":" + section + ":" + name;
        records.set(
          key,
          stable({ specifier: entry.specifier, version: normalizedVersion(name, entry.version) }),
        );
        if (
          isTestOnlyPackage(name) ||
          entry.version.startsWith("link:") ||
          entry.version.startsWith("workspace:")
        )
          continue;
        queue.push({ name, version: entry.version, from: key });
      }
    }
    for (const name of names) {
      if (!foundNames.has(name))
        diagnostics.push(
          label +
            " importer " +
            importerPath +
            " does not resolve declared dependency " +
            name +
            ".",
        );
    }
  }

  const visited = new Set<string>();
  while (queue.length) {
    const item = queue.pop()!;
    const id = snapshotId(item.name, item.version, lock.snapshots);
    if (!id) {
      diagnostics.push(
        label + " cannot resolve lockfile snapshot " + item.name + "@" + item.version + ".",
      );
      continue;
    }
    reachableNames.add(item.name);
    if (visited.has(id)) continue;
    visited.add(id);
    const snapshot = lock.snapshots[id];
    if (!isRecord(snapshot)) {
      diagnostics.push(label + " snapshot " + id + " is not a mapping.");
      continue;
    }
    const peerSuffix = id.indexOf("(");
    const metadataId = peerSuffix < 0 ? id : id.slice(0, peerSuffix);
    const metadata = lock.packages[id] ?? lock.packages[metadataId];
    if (metadata === undefined)
      diagnostics.push(label + " has no package metadata for snapshot " + id + ".");
    records.set(
      "snapshot:" + normalizePeerContexts(id),
      stable({ metadata: metadata ?? null, snapshot: normalizedSnapshot(snapshot) }),
    );
    for (const section of ["dependencies", "optionalDependencies"]) {
      const dependencies = snapshot[section];
      if (!isRecord(dependencies)) continue;
      for (const [name, version] of Object.entries(dependencies)) {
        if (isTestOnlyPackage(name)) continue;
        if (typeof version !== "string") {
          diagnostics.push(
            label +
              " snapshot " +
              id +
              " has an unsupported " +
              section +
              " entry for " +
              name +
              ".",
          );
          continue;
        }
        if (version.startsWith("link:") || version.startsWith("workspace:")) continue;
        queue.push({ name, version, from: id });
      }
    }
  }
}

function changedWebsitePatchPaths(
  lock: ParsedLock,
  changedPaths: ReadonlySet<string>,
  reachableNames: ReadonlySet<string>,
  diagnostics: string[],
  label: string,
): Set<string> {
  const result = new Set<string>();
  const patchedDependencies = lock.resolutionRules.patchedDependencies;
  if (patchedDependencies === undefined) return result;
  if (!isRecord(patchedDependencies)) {
    diagnostics.push(label + " pnpm patchedDependencies must be a mapping.");
    return result;
  }
  for (const [selector, raw] of Object.entries(patchedDependencies)) {
    const packageName = packageNameFromRule(selector);
    if (!packageName || !reachableNames.has(packageName)) continue;
    if (!isRecord(raw) || typeof raw.path !== "string") {
      diagnostics.push(
        label + " patched dependency " + selector + " has no resolvable patch path.",
      );
      continue;
    }
    const path = raw.path.replaceAll("\\", "/").replace(/^\.\//, "");
    if (!path || path.startsWith("/") || path.split("/").includes("..")) {
      diagnostics.push(label + " patched dependency " + selector + " has an unsafe patch path.");
      continue;
    }
    if (changedPaths.has(path)) result.add(path);
  }
  return result;
}

function rootEntriesChanged(
  baseline: ParsedLock,
  current: ParsedLock,
  baselineRoots: LockRoots,
  currentRoots: LockRoots,
): boolean {
  const usesCatalog = (lock: ParsedLock, roots: LockRoots): boolean => {
    for (const [importerPath, names] of roots) {
      const importer = lock.importers[importerPath];
      if (!isRecord(importer)) continue;
      for (const section of [
        "dependencies",
        "devDependencies",
        "optionalDependencies",
        "peerDependencies",
      ]) {
        const values = importer[section];
        if (!isRecord(values)) continue;
        for (const [name, entry] of Object.entries(values)) {
          if (!names.has(name) || !isRecord(entry)) continue;
          if (typeof entry.specifier === "string" && entry.specifier.startsWith("catalog:"))
            return true;
        }
      }
    }
    return false;
  };
  if (stable(baseline.settings) !== stable(current.settings)) return true;
  const catalogUsed = usesCatalog(baseline, baselineRoots) || usesCatalog(current, currentRoots);
  if (
    catalogUsed &&
    stable(baseline.resolutionRules.catalogs) !== stable(current.resolutionRules.catalogs)
  )
    return true;
  return false;
}

/** Compare only website-reachable pnpm v9 importer and package graphs. */
export function comparePnpmLockfiles(
  baselineText: string | undefined,
  currentText: string | undefined,
  baselineRoots: LockRoots,
  currentRoots: LockRoots,
  changedPatchPaths: readonly string[] = [],
): LockfileImpact {
  const baseline = parseLock(baselineText, "baseline");
  const current = parseLock(currentText, "current");
  const diagnostics = [...baseline.diagnostics, ...current.diagnostics];
  if (!baseline.lock || !current.lock)
    return {
      classification: "indeterminate",
      hasUnresolved: true,
      reason: "Could not prove website lockfile impact.",
      diagnostics,
      reachablePackages: [],
    };

  const beforeRecords = new Map<string, string>();
  const afterRecords = new Map<string, string>();
  const beforeNames = new Set<string>();
  const afterNames = new Set<string>();
  addProjectGraph(
    baseline.lock,
    baselineRoots,
    beforeRecords,
    beforeNames,
    diagnostics,
    "baseline",
  );
  addProjectGraph(current.lock, currentRoots, afterRecords, afterNames, diagnostics, "current");
  const reachableNames = new Set([...beforeNames, ...afterNames]);
  const beforeRules = selectRelevantRules(baseline.lock.resolutionRules, reachableNames);
  const afterRules = selectRelevantRules(current.lock.resolutionRules, reachableNames);
  const changedPaths = new Set(
    changedPatchPaths.map((path) => path.replaceAll("\\", "/").replace(/^\.\//, "")),
  );
  const websitePatches = new Set([
    ...changedWebsitePatchPaths(
      baseline.lock,
      changedPaths,
      reachableNames,
      diagnostics,
      "baseline",
    ),
    ...changedWebsitePatchPaths(current.lock, changedPaths, reachableNames, diagnostics, "current"),
  ]);
  const rulesChanged = stable(beforeRules) !== stable(afterRules);
  const settingsChanged = rootEntriesChanged(
    baseline.lock,
    current.lock,
    baselineRoots,
    currentRoots,
  );
  const keys = new Set([...beforeRecords.keys(), ...afterRecords.keys()]);
  const graphChanged = [...keys].some((key) => beforeRecords.get(key) !== afterRecords.get(key));
  const hasUnresolved = diagnostics.length > 0;
  const relevant = graphChanged || rulesChanged || settingsChanged || websitePatches.size > 0;

  return {
    classification: relevant ? "relevant" : hasUnresolved ? "indeterminate" : "irrelevant",
    hasUnresolved,
    reason: relevant
      ? websitePatches.size > 0
        ? "A website-reachable patched dependency source changed."
        : graphChanged
          ? "Website-reachable importer or dependency snapshots changed."
          : "Website-relevant pnpm resolution settings or rules changed."
      : hasUnresolved
        ? "Unresolved lockfile graph entries prevent a safe irrelevance decision."
        : "Lockfile changes are limited to importers and packages outside the website graph.",
    diagnostics: [...new Set(diagnostics)],
    reachablePackages: [...reachableNames].sort(),
  };
}
