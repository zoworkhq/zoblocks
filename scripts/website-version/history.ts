import { existsSync, mkdtempSync, rmSync, statSync } from "node:fs";
import { devNull, tmpdir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { calculateWebsiteVersion, type WebsiteVersionCalculation } from "./calculation";
import type { WebsiteBump } from "./classification";
import {
  detectWebsiteChanges,
  type ChangedPath,
  type DetectionResult,
  type FileSnapshot,
} from "./detection";

export interface WebsiteHistoryOptions {
  repositoryPath: string;
  releasedVersion: string;
  baseline: string;
  target: string;
}

type ClassifiedBump = Exclude<WebsiteBump, "none">;

export interface WebsiteHistoryStats {
  commitsInspected: number;
  ordinaryCommits: number;
  mergeCommits: number;
  mergeResolutionCommits: number;
  classifiedCommits: number;
  relevantCommits: number;
  safelyClassifiedCommits: number;
  contributingCommits: number;
  irrelevantCommits: number;
  blockingCommits: number;
  recognizedUnsafeClassifications: number;
  contributingBumpCounts: Record<ClassifiedBump, number>;
  recognizedUnsafeBumpCounts: Record<ClassifiedBump, number>;
}

export interface WebsiteHistoryCalculation extends WebsiteVersionCalculation {
  baseline: string;
  target: string;
  baselineCommit?: string;
  targetCommit?: string;
  endpointDetection?: DetectionResult;
  history: WebsiteHistoryStats;
  executionMs: number;
}

interface TreeEntry {
  mode: string;
  type: string;
  oid: string;
}

interface GitTree {
  entries: Map<string, TreeEntry>;
  snapshot: FileSnapshot;
}

interface Revision {
  oid: string;
  parents: string[];
}

interface PathDelta {
  status: ChangedPath["status"];
  path: string;
  previousPath?: string;
}

const MAX_TREE_CACHE = 6;
const MAX_BLOB_CACHE_BYTES = 32 * 1024 * 1024;
const GIT_MAX_BUFFER = 256 * 1024 * 1024;

function emptyStats(): WebsiteHistoryStats {
  return {
    commitsInspected: 0,
    ordinaryCommits: 0,
    mergeCommits: 0,
    mergeResolutionCommits: 0,
    classifiedCommits: 0,
    relevantCommits: 0,
    safelyClassifiedCommits: 0,
    contributingCommits: 0,
    irrelevantCommits: 0,
    blockingCommits: 0,
    recognizedUnsafeClassifications: 0,
    contributingBumpCounts: { patch: 0, minor: 0, major: 0 },
    recognizedUnsafeBumpCounts: { patch: 0, minor: 0, major: 0 },
  };
}

function failed(
  options: WebsiteHistoryOptions,
  startedAt: number,
  message: string,
  baselineCommit?: string,
  targetCommit?: string,
): WebsiteHistoryCalculation {
  return {
    releasedVersion: options.releasedVersion,
    bump: "none",
    safeToProceed: false,
    commits: [],
    diagnostics: [message],
    baseline: options.baseline,
    target: options.target,
    ...(baselineCommit ? { baselineCommit } : {}),
    ...(targetCommit ? { targetCommit } : {}),
    history: emptyStats(),
    executionMs: Date.now() - startedAt,
  };
}

function commandError(result: ReturnType<typeof spawnSync>, command: string): Error {
  const stderr =
    typeof result.stderr === "string"
      ? result.stderr
      : Buffer.isBuffer(result.stderr)
        ? result.stderr.toString("utf8")
        : "";
  const detail = stderr.trim() || result.error?.message || "Git returned no diagnostic.";
  return new Error(command + " failed: " + detail);
}

class GitObjects {
  readonly repositoryPath: string;
  private readonly treeCache = new Map<string, GitTree>();
  private readonly blobCache = new Map<string, { text: string; bytes: number }>();
  private blobCacheBytes = 0;

  constructor(repositoryPath: string) {
    this.repositoryPath = path.resolve(repositoryPath);
  }

  run(args: string[], input?: Buffer): Buffer {
    const result = spawnSync("git", args, {
      cwd: this.repositoryPath,
      env: { ...process.env, GIT_NO_LAZY_FETCH: "1" },
      input,
      maxBuffer: GIT_MAX_BUFFER,
    });
    if (result.error || result.status !== 0) throw commandError(result, "git " + args.join(" "));
    return Buffer.isBuffer(result.stdout) ? result.stdout : Buffer.from(result.stdout ?? "");
  }

  text(args: string[]): string {
    return this.run(args).toString("utf8");
  }

  resolveCommit(revision: string): string {
    const result = this.text(["rev-parse", "--verify", "--end-of-options", revision + "^{commit}"])
      .trim()
      .split("\n")[0];
    if (!result || !/^[0-9a-f]{40,64}$/i.test(result))
      throw new Error('Revision "' + revision + '" did not resolve to a commit object.');
    return result;
  }

  treeOid(commit: string): string {
    return this.text(["rev-parse", "--verify", commit + "^{tree}"]).trim();
  }

  readMessage(commit: string): string {
    return this.text(["show", "-s", "--format=%B", commit]);
  }

  revisions(baseline: string, target: string): Revision[] {
    const lines = this.text([
      "rev-list",
      "--topo-order",
      "--reverse",
      "--parents",
      baseline + ".." + target,
    ])
      .trim()
      .split("\n")
      .filter(Boolean);
    return lines.map((line) => {
      const [oid, ...parents] = line.split(" ");
      if (!oid || !/^[0-9a-f]{40,64}$/i.test(oid) || parents.some((parent) => !parent))
        throw new Error("Git returned an incomplete commit-parent record: " + line);
      return { oid, parents };
    });
  }

  pathsBetween(fromTree: string, toTree: string): PathDelta[] {
    return parseNameStatus(
      this.run([
        "diff",
        "--no-ext-diff",
        "--no-textconv",
        "--find-renames",
        "--name-status",
        "-z",
        fromTree,
        toTree,
      ]),
    );
  }

  mergeResolutionPaths(commit: string, firstParent: string, paths: string[]): PathDelta[] {
    const objects = this.text([
      "rev-parse",
      "--path-format=absolute",
      "--git-path",
      "objects",
    ]).replace(/\r?\n$/, "");
    const objectFormat = this.text(["rev-parse", "--show-object-format"]).trim();
    const scratch = mkdtempSync(path.join(tmpdir(), "website-version-remerge-"));
    const env = { ...process.env };
    for (const key of Object.keys(env)) if (key.startsWith("GIT_")) delete env[key];
    Object.assign(env, {
      GIT_CONFIG_GLOBAL: devNull,
      GIT_CONFIG_NOSYSTEM: "1",
      GIT_ATTR_NOSYSTEM: "1",
      GIT_NO_LAZY_FETCH: "1",
      GIT_ALTERNATE_OBJECT_DIRECTORIES: JSON.stringify(objects),
    });
    const isolatedGit = (args: string[], input?: Buffer): Buffer => {
      const result = spawnSync("git", ["-c", "core.attributesFile=" + devNull, ...args], {
        cwd: scratch,
        env,
        input,
        maxBuffer: GIT_MAX_BUFFER,
      });
      if (result.error || result.status !== 0)
        throw commandError(result, "Isolated Git " + args.join(" "));
      return result.stdout;
    };

    try {
      // A clean promotion merge starts from its first parent's committed attributes.
      // The scratch repository supplies no local attributes or custom merge drivers.
      isolatedGit(["init", "--bare", "--template=", "--object-format=" + objectFormat]);
      const attrSource = "--attr-source=" + firstParent;
      if (paths.length) {
        const attributes = isolatedGit(
          [attrSource, "check-attr", "-z", "--stdin", "merge"],
          Buffer.from(paths.join("\0") + "\0"),
        )
          .toString("utf8")
          .split("\0");
        for (let index = 0; index + 2 < attributes.length; index += 3) {
          const driver = attributes[index + 2]!;
          if (!["unspecified", "set", "unset", "text", "binary", "union"].includes(driver))
            throw new Error(
              "Committed attributes select unsupported custom merge driver " +
                JSON.stringify(driver) +
                " for " +
                JSON.stringify(attributes[index]) +
                ". Website version calculation supports Git built-in merge drivers only.",
            );
        }
      }
      return parseNameStatus(
        isolatedGit([
          attrSource,
          "show",
          "--remerge-diff",
          "--no-ext-diff",
          "--no-textconv",
          "--format=",
          "--name-status",
          "-z",
          commit,
        ]),
      );
    } finally {
      rmSync(scratch, { recursive: true, force: true });
    }
  }

  tree(treeOid: string): GitTree {
    const cached = this.treeCache.get(treeOid);
    if (cached) {
      this.treeCache.delete(treeOid);
      this.treeCache.set(treeOid, cached);
      return cached;
    }

    const rawEntries = this.run(["ls-tree", "-r", "-z", "--full-tree", treeOid]);
    const entries = new Map<string, TreeEntry>();
    const snapshot: Record<string, string> = {};
    const contentIds: string[] = [];
    let cursor = 0;
    while (cursor < rawEntries.length) {
      const end = rawEntries.indexOf(0, cursor);
      if (end < 0) throw new Error("Git returned a truncated tree listing for " + treeOid + ".");
      const record = rawEntries.subarray(cursor, end);
      cursor = end + 1;
      const tab = record.indexOf(9);
      if (tab < 0) throw new Error("Git returned a malformed tree entry for " + treeOid + ".");
      const header = record.subarray(0, tab).toString("ascii").split(" ");
      const rawPath = record.subarray(tab + 1);
      const filePath = rawPath.toString("utf8");
      if (!Buffer.from(filePath, "utf8").equals(rawPath))
        throw new Error(
          "Git tree " +
            treeOid +
            " has a path that cannot be represented as UTF-8; history analysis cannot safely map it.",
        );
      const [mode, type, oid] = header;
      if (!mode || !type || !oid)
        throw new Error("Git returned an incomplete tree entry for " + filePath + ".");
      entries.set(filePath, { mode, type, oid });
      snapshot[filePath] = "";
      if (type === "blob" && needsText(filePath)) contentIds.push(oid);
    }

    const contents = this.readBlobs([...new Set(contentIds)]);
    for (const [filePath, entry] of entries) {
      if (entry.type !== "blob" || !needsText(filePath)) continue;
      const content = contents.get(entry.oid);
      if (content === undefined)
        throw new Error("Git could not read source blob " + entry.oid + " at " + filePath + ".");
      snapshot[filePath] = content;
    }

    const tree = { entries, snapshot };
    this.treeCache.set(treeOid, tree);
    while (this.treeCache.size > MAX_TREE_CACHE) {
      const oldest = this.treeCache.keys().next().value as string | undefined;
      if (oldest === undefined) break;
      this.treeCache.delete(oldest);
    }
    return tree;
  }

  private readBlobs(oids: string[]): Map<string, string> {
    const result = new Map<string, string>();
    const missing = oids.filter((oid) => {
      const cached = this.blobCache.get(oid);
      if (!cached) return true;
      this.blobCache.delete(oid);
      this.blobCache.set(oid, cached);
      result.set(oid, cached.text);
      return false;
    });
    if (missing.length === 0) return result;

    const input = Buffer.from(missing.join("\n") + "\n", "ascii");
    const output = this.run(["cat-file", "--batch"], input);
    let cursor = 0;
    for (const expectedOid of missing) {
      const lineEnd = output.indexOf(10, cursor);
      if (lineEnd < 0) throw new Error("git cat-file returned a truncated blob header.");
      const header = output.subarray(cursor, lineEnd).toString("ascii").split(" ");
      cursor = lineEnd + 1;
      if (header.length !== 3 || header[0] !== expectedOid || header[1] !== "blob")
        throw new Error("git cat-file could not resolve expected source blob " + expectedOid + ".");
      const size = Number(header[2]);
      if (!Number.isSafeInteger(size) || size < 0 || cursor + size >= output.length)
        throw new Error("git cat-file returned an invalid blob length for " + expectedOid + ".");
      const bytes = output.subarray(cursor, cursor + size);
      const text = bytes.toString("utf8");
      cursor += size;
      if (output[cursor] !== 10)
        throw new Error(
          "git cat-file returned a malformed blob separator for " + expectedOid + ".",
        );
      cursor++;
      result.set(expectedOid, text);
      this.cacheBlob(expectedOid, text, size);
    }
    if (cursor !== output.length)
      throw new Error("git cat-file returned unexpected data after the requested blobs.");
    return result;
  }

  private cacheBlob(oid: string, text: string, bytes: number): void {
    if (bytes > MAX_BLOB_CACHE_BYTES) return;
    const previous = this.blobCache.get(oid);
    if (previous) this.blobCacheBytes -= previous.bytes;
    this.blobCache.delete(oid);
    this.blobCache.set(oid, { text, bytes });
    this.blobCacheBytes += bytes;
    while (this.blobCacheBytes > MAX_BLOB_CACHE_BYTES) {
      const oldest = this.blobCache.keys().next().value as string | undefined;
      if (oldest === undefined) break;
      const removed = this.blobCache.get(oldest);
      if (removed) this.blobCacheBytes -= removed.bytes;
      this.blobCache.delete(oldest);
    }
  }
}

function needsText(filePath: string): boolean {
  if (
    filePath === "package.json" ||
    filePath === "apps/docs/package.json" ||
    filePath === "apps/docs/next.config.ts" ||
    filePath === "apps/docs/vercel.json" ||
    filePath === "pnpm-lock.yaml" ||
    filePath === "pnpm-workspace.yaml" ||
    filePath === "turbo.json" ||
    filePath === "tsconfig.generated.json" ||
    /^packages\/[^/]+\/package\.json$/.test(filePath) ||
    /^packages\/[^/]+\/component\.meta\.ts$/.test(filePath)
  )
    return true;
  if (
    filePath.startsWith(".github/workflows/") ||
    (filePath.startsWith(".github/actions/") &&
      !/(^|\/)(?:README|CHANGELOG)(?:\.[^/]*)?$/i.test(filePath))
  )
    return true;
  const source =
    /\.[cm]?[jt]sx?$/.test(filePath) &&
    !/(^|\/)(?:test|tests|__tests__|__fixtures__)\//.test(filePath) &&
    !/(^|\/)[^/]+\.(?:test|spec)\.[^/]+$/.test(filePath);
  return (
    source &&
    (filePath.startsWith("apps/docs/src/") ||
      filePath.startsWith("scripts/gen/") ||
      filePath.startsWith("registry/zoblocks/") ||
      filePath.startsWith("examples/") ||
      filePath.startsWith("packages/"))
  );
}

function parseNameStatus(output: Buffer): PathDelta[] {
  const fields: Buffer[] = [];
  let cursor = 0;
  while (cursor < output.length) {
    const end = output.indexOf(0, cursor);
    if (end < 0) throw new Error("Git returned a truncated NUL-delimited path list.");
    fields.push(output.subarray(cursor, end));
    cursor = end + 1;
  }
  const deltas: PathDelta[] = [];
  for (let index = 0; index < fields.length;) {
    const status = fields[index++]?.toString("ascii") ?? "";
    const pathField = fields[index++];
    if (!pathField || !status) throw new Error("Git returned an incomplete name-status record.");
    const filePath = pathField.toString("utf8");
    if (status === "A") deltas.push({ status: "added", path: filePath });
    else if (status === "D") deltas.push({ status: "deleted", path: filePath });
    else if (status === "M") deltas.push({ status: "modified", path: filePath });
    else if (status.startsWith("R")) {
      const destination = fields[index++];
      if (!destination) throw new Error("Git returned a rename without a destination path.");
      deltas.push({
        status: "renamed",
        previousPath: filePath,
        path: destination.toString("utf8"),
      });
    } else if (status.startsWith("C")) {
      const destination = fields[index++];
      if (!destination) throw new Error("Git returned a copy without a destination path.");
      deltas.push({ status: "added", path: destination.toString("utf8") });
    } else {
      throw new Error(
        'Git reported unsupported path status "' + status + '" for "' + filePath + '".',
      );
    }
  }
  return deltas;
}

function requireCompleteHistory(git: GitObjects): string | undefined {
  const shallow = git.text(["rev-parse", "--is-shallow-repository"]).trim();
  if (shallow !== "false")
    return "Git history is shallow or Git returned an unknown shallow-state value; fetch complete history before calculating a website version.";
  const replacements = git.text(["replace", "-l"]).trim();
  if (replacements)
    return "Git replace refs are active; commit ancestry or trees may be rewritten, so history calculation is ambiguous.";
  const graftPath = git.text(["rev-parse", "--git-path", "info/grafts"]).trim();
  const absoluteGraftPath = path.resolve(git.repositoryPath, graftPath);
  if (existsSync(absoluteGraftPath) && statSync(absoluteGraftPath).size > 0)
    return (
      "Git grafts are active in " + graftPath + "; commit ancestry is incomplete or rewritten."
    );
  return undefined;
}

function changedPaths(deltas: readonly PathDelta[]): ChangedPath[] {
  return deltas.map((delta) => ({
    status: delta.status,
    path: delta.path,
    ...(delta.previousPath ? { previousPath: delta.previousPath } : {}),
  }));
}

function treeState(tree: GitTree, filePath: string): string | undefined {
  const entry = tree.entries.get(filePath);
  return entry ? entry.mode + " " + entry.type + " " + entry.oid : undefined;
}

function resolutionOnlyDeltas(git: GitObjects, merge: Revision): PathDelta[] {
  const firstParent = merge.parents[0];
  if (!firstParent || !merge.parents[1] || merge.parents.length !== 2)
    throw new Error("Only two-parent merge commits can be analyzed safely.");
  const mergeTree = git.tree(git.treeOid(merge.oid));
  const parentTrees = merge.parents.map((parent) => git.tree(git.treeOid(parent)));
  const paths = new Set<string>();
  for (const tree of [mergeTree, ...parentTrees])
    for (const [filePath, entry] of tree.entries) if (entry.type === "blob") paths.add(filePath);
  const remergePaths = git.mergeResolutionPaths(merge.oid, firstParent, [...paths]);
  const extraPaths = new Set<string>();
  for (const delta of remergePaths) {
    const paths = [delta.path, ...(delta.previousPath ? [delta.previousPath] : [])];
    for (const filePath of paths) {
      const mergedState = treeState(mergeTree, filePath);
      if (parentTrees.every((parent) => treeState(parent, filePath) !== mergedState))
        extraPaths.add(filePath);
    }
  }
  if (extraPaths.size === 0) return [];
  const firstParentTreeOid = git.treeOid(firstParent);
  return git
    .pathsBetween(firstParentTreeOid, git.treeOid(merge.oid))
    .filter((delta) => extraPaths.has(delta.path) || extraPaths.has(delta.previousPath ?? ""));
}

function statsFor(
  records: WebsiteVersionCalculation["commits"],
  revisions: readonly Revision[],
  mergeResolutionCommits: number,
): WebsiteHistoryStats {
  const stats = emptyStats();
  stats.commitsInspected = revisions.length;
  stats.ordinaryCommits = revisions.filter((revision) => revision.parents.length === 1).length;
  stats.mergeCommits = revisions.filter((revision) => revision.parents.length === 2).length;
  stats.mergeResolutionCommits = mergeResolutionCommits;
  stats.classifiedCommits = records.length;
  for (const commit of records) {
    if (commit.files.some((file) => file.hasRelevant)) stats.relevantCommits++;
    if (commit.disposition === "contributes") {
      stats.safelyClassifiedCommits++;
      stats.contributingCommits++;
      if (commit.bump && commit.bump !== "none") stats.contributingBumpCounts[commit.bump]++;
    } else if (commit.disposition === "excluded") {
      stats.safelyClassifiedCommits++;
      stats.irrelevantCommits++;
    } else {
      stats.blockingCommits++;
      if (commit.bump && commit.bump !== "none") {
        stats.recognizedUnsafeClassifications++;
        stats.recognizedUnsafeBumpCounts[commit.bump]++;
      }
    }
  }
  return stats;
}

/**
 * Calculate a website candidate from an explicit released version and two Git
 * snapshots. Git traversal is isolated here; the detector and classifier remain
 * reusable pure layers. The working tree is never read.
 */
export function calculateWebsiteHistory(options: WebsiteHistoryOptions): WebsiteHistoryCalculation {
  const startedAt = Date.now();
  const versionValidation = calculateWebsiteVersion(options.releasedVersion, []);
  if (!versionValidation.safeToProceed)
    return failed(options, startedAt, versionValidation.diagnostics.join(" "));

  let git: GitObjects;
  let baselineCommit: string;
  let targetCommit: string;
  try {
    git = new GitObjects(options.repositoryPath);
    const incomplete = requireCompleteHistory(git);
    if (incomplete) return failed(options, startedAt, incomplete);
    baselineCommit = git.resolveCommit(options.baseline);
    targetCommit = git.resolveCommit(options.target);
  } catch (error) {
    return failed(options, startedAt, error instanceof Error ? error.message : String(error));
  }

  const ancestry = spawnSync("git", ["merge-base", "--is-ancestor", baselineCommit, targetCommit], {
    cwd: git.repositoryPath,
    env: { ...process.env, GIT_NO_LAZY_FETCH: "1" },
    maxBuffer: GIT_MAX_BUFFER,
  });
  if (ancestry.status === 1)
    return failed(
      options,
      startedAt,
      "Baseline " + baselineCommit + " is not an ancestor of target " + targetCommit + ".",
      baselineCommit,
      targetCommit,
    );
  if (ancestry.error || ancestry.status !== 0)
    return failed(
      options,
      startedAt,
      commandError(ancestry, "git merge-base --is-ancestor").message,
      baselineCommit,
      targetCommit,
    );

  let endpointDetection: DetectionResult;
  let revisions: Revision[];
  try {
    const baselineTreeOid = git.treeOid(baselineCommit);
    const targetTreeOid = git.treeOid(targetCommit);
    const endpointDeltas = git.pathsBetween(baselineTreeOid, targetTreeOid);
    const baselineTree = git.tree(baselineTreeOid);
    const targetTree = git.tree(targetTreeOid);
    endpointDetection = detectWebsiteChanges(
      changedPaths(endpointDeltas),
      baselineTree.snapshot,
      targetTree.snapshot,
    );
    revisions = git.revisions(baselineCommit, targetCommit);
    if (revisions.some((revision) => revision.parents.length > 2))
      return failed(
        options,
        startedAt,
        "The release range contains an octopus merge; website impact cannot be safely attributed. Split the merge or resolve it through two-parent merges.",
        baselineCommit,
        targetCommit,
      );
  } catch (error) {
    return failed(
      options,
      startedAt,
      error instanceof Error ? error.message : String(error),
      baselineCommit,
      targetCommit,
    );
  }

  const ordinaryCommits = revisions.filter((revision) => revision.parents.length === 1).length;
  const mergeCommits = revisions.filter((revision) => revision.parents.length === 2).length;
  if (!endpointDetection.safeToProceed || endpointDetection.hasUnresolved)
    return {
      releasedVersion: options.releasedVersion,
      bump: "none",
      safeToProceed: false,
      commits: [],
      diagnostics: [
        "Endpoint website change detection is unresolved; version calculation is blocked.",
        ...endpointDetection.diagnostics,
      ],
      baseline: options.baseline,
      target: options.target,
      baselineCommit,
      targetCommit,
      endpointDetection,
      history: {
        ...emptyStats(),
        commitsInspected: revisions.length,
        ordinaryCommits,
        mergeCommits,
      },
      executionMs: Date.now() - startedAt,
    };

  if (!endpointDetection.hasRelevant) {
    const calculation = calculateWebsiteVersion(options.releasedVersion, []);
    return {
      ...calculation,
      baseline: options.baseline,
      target: options.target,
      baselineCommit,
      targetCommit,
      endpointDetection,
      history: {
        ...emptyStats(),
        commitsInspected: revisions.length,
        ordinaryCommits,
        mergeCommits,
      },
      executionMs: Date.now() - startedAt,
    };
  }

  const records: Array<{ commit: string; message: string; detection: DetectionResult }> = [];
  const mergeResolutionRecordIds = new Set<string>();
  const diagnostics: string[] = [];
  for (const revision of revisions) {
    if (revision.parents.length === 0) {
      diagnostics.push(
        "Commit " +
          revision.oid +
          " has no parent inside this non-empty release range; its parent-to-commit change cannot be analyzed.",
      );
      continue;
    }
    if (revision.parents.length > 2) continue;

    let deltas: PathDelta[];
    if (revision.parents.length === 1) {
      try {
        deltas = git.pathsBetween(git.treeOid(revision.parents[0]!), git.treeOid(revision.oid));
      } catch (error) {
        diagnostics.push(
          "Could not inspect commit " +
            revision.oid +
            ": " +
            (error instanceof Error ? error.message : String(error)),
        );
        continue;
      }
    } else {
      try {
        deltas = resolutionOnlyDeltas(git, revision);
      } catch (error) {
        diagnostics.push(
          "Could not inspect merge conflict resolution in " +
            revision.oid +
            ": " +
            (error instanceof Error ? error.message : String(error)),
        );
        continue;
      }
      if (deltas.length > 0) mergeResolutionRecordIds.add(revision.oid);
      else continue;
    }

    try {
      const beforeTree = git.tree(git.treeOid(revision.parents[0]!));
      const afterTree = git.tree(git.treeOid(revision.oid));
      records.push({
        commit: revision.oid,
        message: git.readMessage(revision.oid),
        detection: detectWebsiteChanges(
          changedPaths(deltas),
          beforeTree.snapshot,
          afterTree.snapshot,
        ),
      });
    } catch (error) {
      diagnostics.push(
        "Could not classify tree changes in " +
          revision.oid +
          ": " +
          (error instanceof Error ? error.message : String(error)),
      );
    }
  }

  // Calculation diagnostics can include informational override reasons; prior history errors still block.
  const historyDiagnosticsBeforeCalculation = diagnostics.length;
  const calculation = calculateWebsiteVersion(options.releasedVersion, records);
  diagnostics.push(...calculation.diagnostics);
  if (!records.some((record) => record.detection.hasRelevant))
    diagnostics.push(
      "The endpoint comparison confirms website-relevant net changes, but no individual commit or merge resolution accounts for them.",
    );
  const safeToProceed =
    calculation.safeToProceed &&
    historyDiagnosticsBeforeCalculation === 0 &&
    records.some((record) => record.detection.hasRelevant);
  const history = statsFor(calculation.commits, revisions, mergeResolutionRecordIds.size);

  return {
    ...calculation,
    ...(safeToProceed ? {} : { candidateVersion: undefined }),
    safeToProceed,
    diagnostics: [...new Set(diagnostics)],
    baseline: options.baseline,
    target: options.target,
    baselineCommit,
    targetCommit,
    endpointDetection,
    history,
    executionMs: Date.now() - startedAt,
  };
}
