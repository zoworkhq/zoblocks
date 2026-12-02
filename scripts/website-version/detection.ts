import { parseDocument } from "yaml";
import { discoverWorkspaceImports, type ImportDiscovery } from "./imports";
import { isTestOnlyPackage } from "./dependency-filter";
import { comparePnpmLockfiles, selectRelevantRules, type LockRoots } from "./lockfile";
import { analyzeWorkflowChange, type WorkflowImpact } from "./workflows";
/**
 * Website relevance detection only. Commit parsing, SemVer, release tracking,
 * and deployment are intentionally separate concerns.
 * Inputs are complete baseline/current snapshots keyed by repo-relative path.
 */
export type ChangeStatus = "added" | "modified" | "deleted" | "renamed";
export type ChangeClassification = "relevant" | "irrelevant" | "indeterminate";
export interface ChangedPath {
  status: ChangeStatus;
  path: string;
  previousPath?: string;
}
export type FileSnapshot = Readonly<Record<string, string>>;
export interface PathFinding {
  path: string;
  classification: ChangeClassification;
  hasUnresolved: boolean;
  reason: string;
}
export interface FileFinding {
  status: ChangeStatus;
  paths: string[];
  pathFindings: PathFinding[];
  classification: ChangeClassification;
  hasRelevant: boolean;
  hasIrrelevant: boolean;
  hasUnresolved: boolean;
  reason: string;
}
export interface DetectionResult {
  /** Relevant wins when relevance is confirmed; unresolved details remain explicit below. */
  classification: ChangeClassification;
  hasRelevant: boolean;
  hasIrrelevant: boolean;
  hasUnresolved: boolean;
  /** A later release gate must require this before calculating a version. */
  safeToProceed: boolean;
  files: FileFinding[];
  relevantPackages: string[];
  diagnostics: string[];
}
interface Manifest {
  path: string;
  data: Record<string, unknown>;
}
interface Index {
  files: Map<string, string>;
  packages: Map<string, Manifest>;
  packageAt: Map<string, string>;
  diagnostics: string[];
}

const DOCS = "apps/docs/package.json";
const ROOT = "package.json";
const normalize = (p: string) => p.replaceAll("\\", "/").replace(/^\.\//, "");
const safe = (p: string) =>
  !!p &&
  !p.startsWith("/") &&
  !/^[A-Za-z]:\//.test(p) &&
  !p.split("/").some((part) => !part || part === "." || part === "..");
const pkgDir = (p: string) => /^packages\/([^/]+)\/package\.json$/.exec(p)?.[1];

function json(
  text: string,
  path: string,
  diagnostics: string[],
): Record<string, unknown> | undefined {
  try {
    const value: unknown = JSON.parse(text);
    if (!value || typeof value !== "object" || Array.isArray(value))
      throw new Error("expected an object");
    return value as Record<string, unknown>;
  } catch (error) {
    diagnostics.push(
      path + " could not be parsed: " + (error instanceof Error ? error.message : String(error)),
    );
    return undefined;
  }
}
function record(value: unknown): Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return Object.fromEntries(
    Object.entries(value).filter((x): x is [string, string] => typeof x[1] === "string"),
  );
}
function deps(manifest: Record<string, unknown>): string[] {
  const names = new Set<string>();
  for (const key of [
    "dependencies",
    "devDependencies",
    "optionalDependencies",
    "peerDependencies",
  ]) {
    for (const name of Object.keys(record(manifest[key]))) {
      if (key === "devDependencies" && isTestOnlyPackage(name)) continue;
      names.add(name);
    }
  }
  return [...names];
}
function indexSnapshot(snapshot: FileSnapshot, label: string): Index {
  const files = new Map<string, string>();
  const diagnostics: string[] = [];
  for (const [raw, text] of Object.entries(snapshot)) {
    const path = normalize(raw);
    if (!safe(path)) diagnostics.push(label + " snapshot contains unsafe path " + raw);
    else files.set(path, text);
  }
  const packages = new Map<string, Manifest>();
  const packageAt = new Map<string, string>();
  for (const [path, text] of files) {
    if (!pkgDir(path)) continue;
    // Unrelated workspace manifests should not block detection. A malformed
    // manifest becomes an unresolved dependency diagnostic if the docs closure
    // actually references its package name.
    const data = json(text, path, []);
    if (!data || typeof data.name !== "string") continue;
    packages.set(data.name, { path, data });
    packageAt.set(path, data.name);
  }
  return { files, packages, packageAt, diagnostics };
}
function discoverImports(idx: Index): ImportDiscovery {
  const packagesByDirectory = new Map<string, string>();
  for (const [path, name] of idx.packageAt) {
    const directory = /^packages\/([^/]+)\/package\.json$/.exec(path)?.[1];
    if (directory) packagesByDirectory.set(directory, name);
  }
  return discoverWorkspaceImports(idx.files, packagesByDirectory, (path) => {
    if (
      testPath(path) ||
      bookkeeping(path) ||
      path === "scripts/gen/scaffold.ts" ||
      path === "scripts/gen/emit/react-package.ts"
    )
      return false;
    return (
      path.startsWith("apps/docs/src/") ||
      path === "apps/docs/next.config.ts" ||
      path.startsWith("scripts/gen/") ||
      path.startsWith("registry/zoblocks/") ||
      path.startsWith("examples/") ||
      /^packages\/[^/]+\/component\.meta\.ts$/.test(path)
    );
  });
}
function closure(
  idx: Index,
  label: string,
  importedPackages: ReadonlySet<string>,
): { names: Set<string>; diagnostics: string[] } {
  const diagnostics: string[] = [];
  const text = idx.files.get(DOCS);
  if (text === undefined)
    return { names: new Set(), diagnostics: [label + " snapshot is missing " + DOCS + "."] };
  const docs = json(text, DOCS, diagnostics);
  if (!docs) return { names: new Set(), diagnostics };
  const queue = [
    ...new Set(
      [...deps(docs), ...importedPackages].filter(
        (name) => name.startsWith("@zoblocks/") && !isTestOnlyPackage(name),
      ),
    ),
  ];
  const names = new Set<string>();
  while (queue.length) {
    const name = queue.shift()!;
    if (names.has(name)) continue;
    const found = idx.packages.get(name);
    if (!found) {
      diagnostics.push(label + " snapshot cannot resolve workspace dependency " + name + ".");
      continue;
    }
    names.add(name);
    for (const dep of deps(found.data)) {
      if (dep.startsWith("@zoblocks/") && idx.packages.has(dep) && !names.has(dep)) queue.push(dep);
    }
  }
  return { names, diagnostics };
}
function lockDependencies(manifest: Record<string, unknown>): string[] {
  const names = new Set<string>();
  for (const section of [
    "dependencies",
    "optionalDependencies",
    "devDependencies",
    "peerDependencies",
  ]) {
    for (const name of Object.keys(record(manifest[section]))) {
      if (section === "devDependencies" && isTestOnlyPackage(name)) continue;
      names.add(name);
    }
  }
  return [...names];
}
function supportsRootModuleResolution(idx: Index): boolean {
  const rootText = idx.files.get(ROOT);
  const rootManifest = rootText === undefined ? undefined : json(rootText, ROOT, []);
  if (
    typeof rootManifest?.packageManager !== "string" ||
    !rootManifest.packageManager.startsWith("pnpm@")
  )
    return false;

  const workspaceText = idx.files.get("pnpm-workspace.yaml");
  if (workspaceText === undefined) return false;
  const workspace = parseDocument(workspaceText);
  if (workspace.errors.length > 0 || workspace.warnings.length > 0) return false;
  const workspaceValue: unknown = workspace.toJS();
  if (!workspaceValue || typeof workspaceValue !== "object" || Array.isArray(workspaceValue))
    return false;
  const patterns = (workspaceValue as Record<string, unknown>).packages;
  if (
    !Array.isArray(patterns) ||
    !patterns.some((pattern) => pattern === "apps/*" || pattern === "apps/docs")
  )
    return false;

  const vercelText = idx.files.get("apps/docs/vercel.json");
  const vercel =
    vercelText === undefined ? undefined : json(vercelText, "apps/docs/vercel.json", []);
  const installCommand = vercel?.installCommand;
  const buildCommand = vercel?.buildCommand;
  return (
    typeof installCommand === "string" &&
    /^pnpm\s+install(?:\s|$)/.test(installCommand) &&
    !/\s--(?:prod|production|filter)(?:=|\s|$)/.test(installCommand) &&
    typeof buildCommand === "string" &&
    /\bpnpm\s+-w(?:\s|$)/.test(buildCommand)
  );
}

function declaredRootDependencies(manifest: Record<string, unknown> | undefined): Set<string> {
  const names = new Set<string>();
  if (!manifest) return names;
  for (const section of ["dependencies", "devDependencies"]) {
    for (const [name, version] of Object.entries(record(manifest[section]))) {
      if (
        !isTestOnlyPackage(name) &&
        !version.startsWith("workspace:") &&
        !version.startsWith("link:") &&
        !version.startsWith("file:")
      )
        names.add(name);
    }
  }
  return names;
}

function lockRoots(
  idx: Index,
  workspaceNames: ReadonlySet<string>,
  discovery: ImportDiscovery,
): LockRoots {
  const roots = new Map<string, Set<string>>();
  const docsNames = new Set<string>();
  const docsText = idx.files.get(DOCS);
  const docs = docsText === undefined ? undefined : json(docsText, DOCS, []);
  if (docs) for (const name of lockDependencies(docs)) docsNames.add(name);
  const generatorNames = new Set<string>();
  const rootText = idx.files.get(ROOT);
  const rootManifest = rootText === undefined ? undefined : json(rootText, ROOT, []);
  const rootDevDependencies = rootManifest ? record(rootManifest.devDependencies) : {};
  const docsManifestNames = new Set(docs ? lockDependencies(docs) : []);
  const rootFallbackNames = declaredRootDependencies(rootManifest);
  let rootResolutionSupported: boolean | undefined;
  for (const name of ["tsx", "turbo"]) if (name in rootDevDependencies) generatorNames.add(name);
  for (const [path, names] of discovery.workspacePackagesByPath) {
    if (
      path.startsWith("scripts/gen/") ||
      /^packages\/[^/]+\/component\.meta\.ts$/.test(path) ||
      /^registry\/zoblocks\/[^/]+\/[^/]+\.meta\.ts$/.test(path)
    )
      for (const name of names) if (!isTestOnlyPackage(name)) generatorNames.add(name);
  }
  for (const [path, names] of discovery.externalPackagesByPath) {
    if (path.startsWith("apps/docs/src/") || path === "apps/docs/next.config.ts") {
      for (const name of names) {
        if (isTestOnlyPackage(name)) continue;
        if (!docsManifestNames.has(name) && rootFallbackNames.has(name)) {
          rootResolutionSupported ??= supportsRootModuleResolution(idx);
          if (rootResolutionSupported) {
            generatorNames.add(name);
            continue;
          }
        }
        docsNames.add(name);
      }
    }
    if (
      path.startsWith("scripts/gen/") ||
      /^packages\/[^/]+\/component\.meta\.ts$/.test(path) ||
      /^registry\/zoblocks\/[^/]+\/[^/]+\.meta\.ts$/.test(path)
    )
      for (const name of names) if (!isTestOnlyPackage(name)) generatorNames.add(name);
  }
  roots.set("apps/docs", docsNames);
  roots.set(".", generatorNames);
  for (const name of workspaceNames) {
    const manifest = idx.packages.get(name);
    if (!manifest) continue;
    const match = /^packages\/([^/]+)\/package\.json$/.exec(manifest.path);
    if (!match) continue;
    const names = new Set(lockDependencies(manifest.data));
    roots.set("packages/" + match[1], names);
  }
  return roots;
}
function testPath(p: string): boolean {
  return (
    /(^|\/)(?:test|tests|__tests__|__fixtures__)\//.test(p) ||
    /(^|\/)[^/]+\.(?:test|spec)\.[^/]+$/.test(p) ||
    /(^|\/)(?:vitest|jest|playwright)\.config\.[^/]+$/.test(p)
  );
}
function bookkeeping(p: string): boolean {
  return (
    p === ".changeset" ||
    p.startsWith(".changeset/") ||
    /(^|\/)CHANGELOG(?:\.[^/]*)?$/.test(p) ||
    [
      "apps/docs/README.md",
      "apps/docs/CLAUDE.md",
      "apps/docs/AGENTS.md",
      "apps/docs/src/lib/site-version.ts",
      "apps/docs/src/lib/website-version.ts",
    ].includes(p) ||
    p === ".website-version" ||
    p.startsWith(".website-version/") ||
    p.startsWith("scripts/website-version/")
  );
}
function stable(value: unknown): string {
  if (Array.isArray(value)) return "[" + value.map(stable).join(",") + "]";
  if (value && typeof value === "object") {
    return (
      "{" +
      Object.entries(value as Record<string, unknown>)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([k, v]) => JSON.stringify(k) + ":" + stable(v))
        .join(",") +
      "}"
    );
  }
  return JSON.stringify(value);
}
function pnpmBuildFields(
  value: unknown,
  reachablePackages: ReadonlySet<string>,
): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const source = value as Record<string, unknown>;
  const rules = Object.fromEntries(
    ["overrides", "packageExtensions", "peerDependencyRules", "patchedDependencies"]
      .filter((key) => key in source)
      .map((key) => [key, source[key]]),
  );
  return {
    ...selectRelevantRules(rules, reachablePackages),
    ...("supportedArchitectures" in source
      ? { supportedArchitectures: source.supportedArchitectures }
      : {}),
  };
}
function devDeps(value: unknown): Record<string, string> {
  return Object.fromEntries(
    Object.entries(record(value)).filter(([name]) => !isTestOnlyPackage(name)),
  );
}
function projection(
  path: string,
  m: Record<string, unknown>,
  reachablePackages: ReadonlySet<string>,
): unknown {
  if (path === DOCS)
    return {
      dependencies: m.dependencies ?? {},
      optionalDependencies: m.optionalDependencies ?? {},
      peerDependencies: m.peerDependencies ?? {},
      devDependencies: devDeps(m.devDependencies),
      scripts: Object.fromEntries(
        Object.entries(record(m.scripts)).filter(([n]) =>
          ["build", "prebuild", "postbuild", "dev", "start"].includes(n),
        ),
      ),
      buildFields: Object.fromEntries(
        ["type", "engines", "overrides"].filter((k) => k in m).map((k) => [k, m[k]]),
      ),
    };
  if (path === ROOT)
    return {
      packageManager: m.packageManager,
      engines: m.engines,
      pnpm: pnpmBuildFields(m.pnpm, reachablePackages),
      scripts: Object.fromEntries(
        Object.entries(record(m.scripts)).filter(([n]) =>
          ["build", "gen", "registry:build", "registry:check", "gen:check"].includes(n),
        ),
      ),
      generatorTools: Object.fromEntries(
        Object.entries(record(m.devDependencies)).filter(([n]) => ["tsx", "turbo"].includes(n)),
      ),
    };
  return {
    dependencies: m.dependencies ?? {},
    optionalDependencies: m.optionalDependencies ?? {},
    peerDependencies: m.peerDependencies ?? {},
    devDependencies: devDeps(m.devDependencies),
    exports: m.exports,
    entrypoints: Object.fromEntries(
      [
        "main",
        "module",
        "types",
        "typings",
        "source",
        "browser",
        "style",
        "type",
        "files",
        "sideEffects",
      ]
        .filter((k) => k in m)
        .map((k) => [k, m[k]]),
    ),
    buildScripts: Object.fromEntries(
      Object.entries(record(m.scripts)).filter(([n]) =>
        ["build", "prebuild", "postbuild"].includes(n),
      ),
    ),
  };
}
function manifestFinding(
  path: string,
  a: Index,
  b: Index,
  reachablePackages: ReadonlySet<string>,
): { classification: ChangeClassification; reason: string } {
  const oldText = a.files.get(path),
    newText = b.files.get(path);
  const old = oldText === undefined ? undefined : json(oldText, path, []);
  const current = newText === undefined ? undefined : json(newText, path, []);
  if ((oldText !== undefined && !old) || (newText !== undefined && !current))
    return {
      classification: "indeterminate",
      reason: "Could not parse build-relevant fields in " + path + ".",
    };
  if (!old || !current) {
    if (path === DOCS || path === ROOT)
      return { classification: "indeterminate", reason: path + " is missing from one snapshot." };
    return {
      classification: "relevant",
      reason: path + " was added or removed for a website dependency.",
    };
  }
  if (
    stable(projection(path, old, reachablePackages)) ===
    stable(projection(path, current, reachablePackages))
  )
    return {
      classification: "irrelevant",
      reason: path + " changed only outside website build-relevant fields.",
    };
  return {
    classification: "relevant",
    reason: path + " changed website build inputs or dependency relationships.",
  };
}
function propsPaths(idx: Index): { paths: Set<string>; unknown: Set<string> } {
  const paths = new Set<string>(),
    unknown = new Set<string>();
  for (const [path, text] of idx.files) {
    const match = /^packages\/([^/]+)\/component\.meta\.ts$/.exec(path);
    if (!match) continue;
    const dir = match[1];
    if (!dir) continue;
    const field = (key: string) =>
      new RegExp("\\b" + key + "\\s*:\\s*[\"']([^\"']+)[\"']").exec(text)?.[1];
    const name = field("name"),
      title = field("title"),
      source = field("propsSource");
    if (!name || !title) {
      unknown.add(dir);
      continue;
    }
    const candidates = source
      ? ["packages/" + dir + "/src/" + source.replace(/^\.\//, "")]
      : ["packages/" + dir + "/src/" + title + ".tsx", "packages/" + dir + "/src/" + name + ".tsx"];
    const resolved = candidates.map(normalize).find((candidate) => idx.files.has(candidate));
    if (resolved) paths.add(resolved);
    else unknown.add(dir);
  }
  return { paths, unknown };
}
function classify(
  p: string,
  a: Index,
  b: Index,
  closureNames: Set<string>,
  props: Set<string>,
  unknownMeta: Set<string>,
  lockImpact: {
    classification: ChangeClassification;
    hasUnresolved?: boolean;
    reason: string;
    reachablePackages?: string[];
  },
  workflowImpacts: ReadonlyMap<string, WorkflowImpact>,
): { classification: ChangeClassification; hasUnresolved?: boolean; reason: string } {
  if (!safe(p))
    return { classification: "indeterminate", reason: "Path is not a safe repo-relative path." };
  if (bookkeeping(p))
    return { classification: "irrelevant", reason: "Release bookkeeping is excluded." };
  if (testPath(p))
    return {
      classification: "irrelevant",
      reason: "Test-only files do not affect deployed output.",
    };
  if (p === "pnpm-lock.yaml")
    return {
      classification: lockImpact.classification,
      hasUnresolved: lockImpact.hasUnresolved,
      reason: lockImpact.reason,
    };
  if (p.startsWith("patches/"))
    return {
      classification: lockImpact.classification,
      hasUnresolved: lockImpact.hasUnresolved,
      reason: lockImpact.reason,
    };
  if (p.startsWith(".github/workflows/") || p.startsWith(".github/actions/")) {
    const impact = workflowImpacts.get(p);
    return impact
      ? {
          classification: impact.classification,
          hasUnresolved: impact.hasUnresolved,
          reason: impact.reason,
        }
      : {
          classification: "indeterminate",
          reason: "Workflow impact analysis did not produce a result for " + p + ".",
        };
  }
  if (p === ROOT || p === DOCS || /^packages\/[^/]+\/package\.json$/.test(p)) {
    if (p.startsWith("packages/")) {
      const name = a.packageAt.get(p) ?? b.packageAt.get(p) ?? "";
      if (!closureNames.has(name))
        return {
          classification: "irrelevant",
          reason: "Package is outside the docs dependency closure.",
        };
    }
    return manifestFinding(
      p,
      a,
      b,
      new Set([...closureNames, ...(lockImpact.reachablePackages ?? [])]),
    );
  }
  if (/^packages\/[^/]+\/component\.meta\.ts$/.test(p))
    return {
      classification: "relevant",
      reason: "The website generator reads package component metadata.",
    };
  if (props.has(p))
    return {
      classification: "relevant",
      reason: "The generator reads this package source for the props catalog.",
    };
  const metaDir = /^packages\/([^/]+)\//.exec(p)?.[1];
  if (metaDir && unknownMeta.has(metaDir) && p.startsWith("packages/" + metaDir + "/src/"))
    return {
      classification: "indeterminate",
      reason: "Could not resolve props source from packages/" + metaDir + "/component.meta.ts.",
    };
  if (p.startsWith("apps/docs/")) {
    if (
      [
        "apps/docs/README.md",
        "apps/docs/CLAUDE.md",
        "apps/docs/AGENTS.md",
        "apps/docs/next-env.d.ts",
      ].includes(p)
    )
      return {
        classification: "irrelevant",
        reason:
          "Developer notes or generated Next environment declarations are not deployed inputs.",
      };
    return {
      classification: "relevant",
      reason: "Docs source, content, assets or build configuration changed.",
    };
  }
  if (p.startsWith("registry/zoblocks/"))
    return {
      classification: "relevant",
      reason: "Registry components are consumed by the docs website.",
    };
  if (p.startsWith("examples/"))
    return { classification: "relevant", reason: "Examples are website generator/build inputs." };
  if (p.startsWith("scripts/gen/")) {
    if (p === "scripts/gen/scaffold.ts" || p === "scripts/gen/emit/react-package.ts")
      return {
        classification: "irrelevant",
        reason: "Scaffolding or npm-only package emission does not change website output.",
      };
    return { classification: "relevant", reason: "Website generator input changed." };
  }
  if (p.startsWith("packages/")) {
    const dir = /^packages\/([^/]+)\//.exec(p)?.[1];
    const name = dir
      ? (a.packageAt.get("packages/" + dir + "/package.json") ??
        b.packageAt.get("packages/" + dir + "/package.json") ??
        "")
      : "";
    return closureNames.has(name)
      ? {
          classification: "relevant",
          reason: "Source/build input changed in a direct or transitive docs dependency.",
        }
      : { classification: "irrelevant", reason: "Package is outside the docs dependency closure." };
  }
  if (["turbo.json", "pnpm-workspace.yaml", "tsconfig.generated.json"].includes(p))
    return {
      classification: "relevant",
      reason: "Shared workspace, build or deployment configuration can affect the website.",
    };
  return {
    classification: "irrelevant",
    reason: "Path is outside known website source and build inputs.",
  };
}
function combine(values: ChangeClassification[]): ChangeClassification {
  if (values.includes("relevant")) return "relevant";
  if (values.includes("indeterminate")) return "indeterminate";
  return "irrelevant";
}

/** Classify added, modified, deleted and renamed paths against both snapshots. */
export function detectWebsiteChanges(
  changes: readonly ChangedPath[],
  baselineFiles: FileSnapshot,
  currentFiles: FileSnapshot,
): DetectionResult {
  const base = indexSnapshot(baselineFiles, "baseline"),
    current = indexSnapshot(currentFiles, "current");
  const diagnostics = [...base.diagnostics, ...current.diagnostics];
  const oldImports = discoverImports(base);
  const newImports = discoverImports(current);
  const oldClosure = closure(base, "baseline", oldImports.packages),
    newClosure = closure(current, "current", newImports.packages);
  diagnostics.push(...oldClosure.diagnostics, ...newClosure.diagnostics);
  const packageNames = new Set([...oldClosure.names, ...newClosure.names]);
  const lockChanged = changes.some(
    (change) =>
      normalize(change.path) === "pnpm-lock.yaml" ||
      (change.status === "renamed" && normalize(change.previousPath ?? "") === "pnpm-lock.yaml"),
  );
  const rootConfigChanged = changes.some(
    (change) =>
      normalize(change.path) === ROOT ||
      (change.status === "renamed" && normalize(change.previousPath ?? "") === ROOT),
  );
  const changedPatchPaths = changes.flatMap((change) =>
    (change.status === "renamed" ? [change.previousPath ?? "", change.path] : [change.path])
      .map(normalize)
      .filter((path) => path.startsWith("patches/")),
  );
  const lockImpact =
    lockChanged || rootConfigChanged || changedPatchPaths.length > 0
      ? comparePnpmLockfiles(
          base.files.get("pnpm-lock.yaml"),
          current.files.get("pnpm-lock.yaml"),
          lockRoots(base, oldClosure.names, oldImports),
          lockRoots(current, newClosure.names, newImports),
          changedPatchPaths,
        )
      : {
          classification: "irrelevant" as const,
          hasUnresolved: false,
          reason: "",
          diagnostics: [],
          reachablePackages: [],
        };
  const workflowImpacts = new Map<string, WorkflowImpact>();
  for (const change of changes) {
    const paths =
      change.status === "renamed" ? [change.previousPath ?? "", change.path] : [change.path];
    for (const rawPath of paths) {
      const path = normalize(rawPath);
      const impact = analyzeWorkflowChange(path, baselineFiles, currentFiles);
      if (impact) {
        workflowImpacts.set(path, impact);
        diagnostics.push(...impact.diagnostics);
      }
    }
  }
  diagnostics.push(...lockImpact.diagnostics);
  const oldProps = propsPaths(base),
    newProps = propsPaths(current);
  const props = new Set([...oldProps.paths, ...newProps.paths]);
  const unknownMeta = new Set([...oldProps.unknown, ...newProps.unknown]);

  const files = changes.map((change): FileFinding => {
    const path = normalize(change.path);
    const paths =
      change.status === "renamed" ? [normalize(change.previousPath ?? ""), path] : [path];
    let error: string | undefined;
    if (change.status === "renamed" && !change.previousPath)
      error = "Rename record is missing previousPath.";
    else if (change.status === "added" && !current.files.has(path))
      error = "Added path " + path + " is absent from current snapshot.";
    else if (change.status === "deleted" && !base.files.has(path))
      error = "Deleted path " + path + " is absent from baseline snapshot.";
    else if (change.status === "modified" && (!base.files.has(path) || !current.files.has(path)))
      error = "Modified path " + path + " must exist in both snapshots.";
    else if (
      change.status === "renamed" &&
      change.previousPath &&
      (!base.files.has(normalize(change.previousPath)) || !current.files.has(path))
    )
      error = "Rename source/destination is absent from its corresponding snapshot.";
    if (error)
      return {
        status: change.status,
        paths,
        pathFindings: paths.map((path) => ({
          path,
          classification: "indeterminate",
          hasUnresolved: true,
          reason: error,
        })),
        classification: "indeterminate",
        hasRelevant: false,
        hasIrrelevant: false,
        hasUnresolved: true,
        reason: error,
      };
    const pathFindings = paths.map((path): PathFinding => {
      const finding = classify(
        path,
        base,
        current,
        packageNames,
        props,
        unknownMeta,
        lockImpact,
        workflowImpacts,
      );
      return {
        path,
        ...finding,
        hasUnresolved: finding.hasUnresolved ?? finding.classification === "indeterminate",
      };
    });
    const classification = combine(pathFindings.map((finding) => finding.classification));
    const hasRelevant = pathFindings.some((finding) => finding.classification === "relevant");
    const hasIrrelevant = pathFindings.some((finding) => finding.classification === "irrelevant");
    const hasUnresolved = pathFindings.some(
      (finding) => finding.hasUnresolved || finding.classification === "indeterminate",
    );
    const reason = [...new Set(pathFindings.map((finding) => finding.reason))].join(" ");
    return {
      status: change.status,
      paths,
      pathFindings,
      classification,
      hasRelevant,
      hasIrrelevant,
      hasUnresolved,
      reason,
    };
  });
  const hasRelevant = files.some((file) => file.hasRelevant);
  const hasIrrelevant = files.some((file) => file.hasIrrelevant);
  const hasUnresolved =
    diagnostics.length > 0 ||
    files.some((file) => file.hasUnresolved || file.classification === "indeterminate");
  return {
    classification: combine([
      ...files.map((file) => file.classification),
      ...(hasUnresolved ? ["indeterminate" as const] : []),
    ]),
    hasRelevant,
    hasIrrelevant,
    hasUnresolved,
    safeToProceed: !hasUnresolved,
    files,
    relevantPackages: [...packageNames].sort(),
    diagnostics: [...new Set(diagnostics)],
  };
}
