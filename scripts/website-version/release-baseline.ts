import { existsSync, statSync } from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

export interface WebsiteReleaseBaseline {
  tag: string;
  version: string;
  commit: string;
}

export class UnreachableWebsiteReleaseBoundaryError extends Error {
  constructor(
    readonly baseline: WebsiteReleaseBaseline,
    targetCommit: string,
  ) {
    super(
      "Latest website release boundary " +
        baseline.tag +
        " at " +
        baseline.commit +
        " is not an ancestor of target " +
        targetCommit +
        ". No older tag or merge base will be used.",
    );
  }
}

export interface ParsedWebsiteReleaseTag {
  tag: string;
  version: string;
}

interface ParsedVersion {
  major: bigint;
  minor: bigint;
  patch: bigint;
}

const TAG_PREFIX = "website-v";
const STABLE_VERSION = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const MAX_BUFFER = 4 * 1024 * 1024;

function parseStableVersion(version: string): ParsedVersion {
  const match = STABLE_VERSION.exec(version);
  if (!match)
    throw new Error(
      'Invalid website release tag version "' +
        version +
        '". Expected strict stable SemVer major.minor.patch without a prefix, leading zeroes, prerelease, or build metadata.',
    );
  return { major: BigInt(match[1]!), minor: BigInt(match[2]!), patch: BigInt(match[3]!) };
}

/** Return undefined for non-website tags; reject malformed names in the website namespace. */
export function parseWebsiteReleaseTag(tag: string): ParsedWebsiteReleaseTag | undefined {
  if (!tag.startsWith(TAG_PREFIX)) return undefined;
  const version = tag.slice(TAG_PREFIX.length);
  parseStableVersion(version);
  return { tag, version };
}

export function compareWebsiteVersions(left: string, right: string): number {
  const a = parseStableVersion(left);
  const b = parseStableVersion(right);
  if (a.major !== b.major) return a.major < b.major ? -1 : 1;
  if (a.minor !== b.minor) return a.minor < b.minor ? -1 : 1;
  if (a.patch !== b.patch) return a.patch < b.patch ? -1 : 1;
  return 0;
}

function git(repositoryPath: string, args: string[], requireQuietStderr = false): Buffer {
  const result = spawnSync("git", args, {
    cwd: path.resolve(repositoryPath),
    env: { ...process.env, GIT_NO_LAZY_FETCH: "1" },
    maxBuffer: MAX_BUFFER,
  });
  const stderr = Buffer.isBuffer(result.stderr) ? result.stderr.toString("utf8").trim() : "";
  if (requireQuietStderr && stderr)
    throw new Error(
      "Cannot establish complete website release tag evidence. Inspect and reconcile the Git references before retrying: " +
        stderr,
    );
  if (result.error || result.status !== 0) {
    throw new Error(
      "Git " + args[0] + " failed: " + (stderr || result.error?.message || "no diagnostic"),
    );
  }
  return Buffer.isBuffer(result.stdout) ? result.stdout : Buffer.from(result.stdout ?? "");
}

export function resolveWebsiteRevision(repositoryPath: string, revision: string): string {
  const commit = git(repositoryPath, [
    "rev-parse",
    "--verify",
    "--end-of-options",
    revision + "^{commit}",
  ])
    .toString("ascii")
    .trim();
  if (!/^[0-9a-f]{40,64}$/i.test(commit))
    throw new Error('Git revision "' + revision + '" did not resolve to a full commit SHA.');
  return commit;
}

function isAncestor(repositoryPath: string, ancestor: string, descendant: string): boolean {
  const result = spawnSync("git", ["merge-base", "--is-ancestor", ancestor, descendant], {
    cwd: path.resolve(repositoryPath),
    env: { ...process.env, GIT_NO_LAZY_FETCH: "1" },
    maxBuffer: MAX_BUFFER,
  });
  if (result.status === 0 && !result.error) return true;
  if (result.status === 1 && !result.error) return false;
  const stderr = Buffer.isBuffer(result.stderr) ? result.stderr.toString("utf8").trim() : "";
  throw new Error(
    "Git could not validate release-tag ancestry: " +
      (stderr || result.error?.message || "unknown Git error"),
  );
}

function requireCompleteHistory(repositoryPath: string): void {
  const shallow = git(repositoryPath, ["rev-parse", "--is-shallow-repository"])
    .toString("ascii")
    .trim();
  if (shallow !== "false")
    throw new Error(
      "Git history is shallow or its shallow state is unknown. Fetch complete history and release tags before website version preparation.",
    );
  if (git(repositoryPath, ["replace", "-l"]).toString("utf8").trim())
    throw new Error("Git replace refs make website release history ambiguous.");
  const graftPath = git(repositoryPath, ["rev-parse", "--git-path", "info/grafts"])
    .toString("utf8")
    .trim();
  const absoluteGraftPath = path.resolve(repositoryPath, graftPath);
  if (existsSync(absoluteGraftPath) && statSync(absoluteGraftPath).size > 0)
    throw new Error("Git grafts make website release history incomplete or ambiguous.");
}

function resolveTagCommit(
  repositoryPath: string,
  tag: string,
  objectId: string,
  peeledObjectId: string,
): string {
  const objectType = git(repositoryPath, ["cat-file", "-t", objectId]).toString("ascii").trim();
  if (objectType === "commit") {
    if (peeledObjectId)
      throw new Error("Lightweight release tag " + tag + " unexpectedly has a peeled object.");
    return objectId;
  }
  if (objectType !== "tag")
    throw new Error("Website release tag " + tag + " does not point to a commit or annotated tag.");

  const annotated = git(repositoryPath, ["cat-file", "-p", objectId]).toString("utf8");
  const header = annotated.split("\n\n", 1)[0] ?? "";
  const object = /^object ([0-9a-f]{40,64})$/m.exec(header)?.[1];
  const type = /^type ([^\n]+)$/m.exec(header)?.[1];
  const annotatedName = /^tag ([^\n]+)$/m.exec(header)?.[1];
  if (!object || type !== "commit" || annotatedName !== tag)
    throw new Error(
      "Annotated website release tag " + tag + " has an invalid target or inconsistent tag name.",
    );
  const commit = resolveWebsiteRevision(repositoryPath, object);
  if (commit !== object || peeledObjectId !== commit)
    throw new Error(
      "Annotated website release tag " + tag + " does not peel directly to its commit.",
    );
  return commit;
}

/**
 * Select the highest strict stable website tag by SemVer, then prove that its
 * exact commit is on the requested target's ancestry. The function never
 * substitutes an older reachable tag or a merge base.
 */
export function discoverWebsiteReleaseBaseline(
  repositoryPath: string,
  target: string,
): WebsiteReleaseBaseline {
  requireCompleteHistory(repositoryPath);
  const targetCommit = resolveWebsiteRevision(repositoryPath, target);
  // Git can omit damaged refs and still return success.
  const refs = git(
    repositoryPath,
    ["for-each-ref", "--format=%(refname:strip=2)%00%(objectname)%00%(*objectname)", "refs/tags"],
    true,
  )
    .toString("utf8")
    .split("\n")
    .filter(Boolean);

  const tags: WebsiteReleaseBaseline[] = [];
  for (const ref of refs) {
    const [tag, objectId, peeledObjectId] = ref.split("\0");
    if (!tag?.startsWith(TAG_PREFIX)) continue;
    const parsed = parseWebsiteReleaseTag(tag);
    if (!parsed) continue;
    if (!objectId || !/^[0-9a-f]{40,64}$/i.test(objectId))
      throw new Error("Website release tag " + tag + " has an invalid Git object reference.");
    tags.push({
      ...parsed,
      commit: resolveTagCommit(repositoryPath, tag, objectId, peeledObjectId ?? ""),
    });
  }
  if (tags.length === 0)
    throw new Error(
      "No strict website release tags were found. Create a verified release tag in the approved release flow before preparing website versions.",
    );

  tags.sort((left, right) => compareWebsiteVersions(left.version, right.version));
  const latest = tags.at(-1)!;
  if (!isAncestor(repositoryPath, latest.commit, targetCommit))
    throw new UnreachableWebsiteReleaseBoundaryError(latest, targetCommit);

  for (let index = 1; index < tags.length; index++) {
    const previous = tags[index - 1]!;
    const current = tags[index]!;
    if (previous.commit === current.commit)
      throw new Error(
        "Website release tags " +
          previous.tag +
          " and " +
          current.tag +
          " point to the same commit.",
      );
    if (!isAncestor(repositoryPath, previous.commit, current.commit))
      throw new Error(
        "Website release history is inconsistent: " +
          previous.tag +
          " is not an ancestor of the higher version " +
          current.tag +
          ".",
      );
  }
  return latest;
}
