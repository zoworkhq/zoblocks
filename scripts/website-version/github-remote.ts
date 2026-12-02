import { mkdtempSync, rmdirSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import {
  readSiteVersionSource,
  updateSiteVersionSource,
  readSiteVersionAtRevision,
  SITE_VERSION_PATH,
} from "./site-version-source";
import {
  discoverWebsiteReleaseBaseline,
  parseWebsiteReleaseTag,
  type WebsiteReleaseBaseline,
} from "./release-baseline";
import type { WebsiteVersionPreparationPlan } from "./preparation";
import {
  requireReleasePat,
  type PreparedBranchSnapshot,
  type WebsiteVersionPullRequest,
  type WebsiteVersionPullRequestDetails,
  type WebsiteVersionRemote,
} from "./remote-reconciliation";
import { assertWebsiteVersionRemoteMutationsApproved } from "./remote-activation";

const BOT_NAME = "github-actions[bot]";
const BOT_EMAIL = "41898282+github-actions[bot]@users.noreply.github.com";
const BRANCH = "website-version/dev";
const MAX_BUFFER = 16 * 1024 * 1024;

function command(
  executable: string,
  args: string[],
  repositoryPath: string,
  options: { env?: Record<string, string | undefined>; input?: Buffer } = {},
): Buffer {
  const result = spawnSync(executable, args, {
    cwd: path.resolve(repositoryPath),
    env: { ...process.env, GIT_NO_LAZY_FETCH: "1", ...options.env },
    input: options.input,
    maxBuffer: MAX_BUFFER,
  });
  if (result.error || result.status !== 0) {
    const stderr = Buffer.isBuffer(result.stderr) ? result.stderr.toString("utf8").trim() : "";
    throw new Error(
      executable +
        " " +
        args[0] +
        " failed: " +
        (stderr || result.error?.message || "no diagnostic"),
    );
  }
  return Buffer.isBuffer(result.stdout) ? result.stdout : Buffer.from(result.stdout ?? "");
}

function resolveCommit(repositoryPath: string, revision: string): string {
  return command(
    "git",
    ["rev-parse", "--verify", "--end-of-options", revision + "^{commit}"],
    repositoryPath,
  )
    .toString("ascii")
    .trim();
}

export function createWebsiteVersionPreparationCommit(
  repositoryPath: string,
  plan: WebsiteVersionPreparationPlan,
): string {
  if (
    plan.status !== "ready" ||
    plan.action !== "prepare" ||
    !plan.targetCommit ||
    !plan.candidateVersion ||
    !plan.baseline ||
    !plan.fingerprint
  )
    throw new Error("A prepared branch commit requires a ready plan whose action is prepare.");

  const target = resolveCommit(repositoryPath, plan.targetCommit);
  if (target !== plan.targetCommit)
    throw new Error("The prepared branch target is not the exact planned dev commit.");
  const entry = command("git", ["ls-tree", target, "--", SITE_VERSION_PATH], repositoryPath)
    .toString("utf8")
    .trim();
  const treeEntry = /^100644 blob ([0-9a-f]{40,64})\t/.exec(entry);
  if (!treeEntry)
    throw new Error("The website version source at the exact dev target is not a regular file.");

  const current = readSiteVersionAtRevision(repositoryPath, target);
  if (current.version !== plan.committedVersion)
    throw new Error("The website version source changed after the plan was calculated.");
  const sourceBlob = command("git", ["show", target + ":" + SITE_VERSION_PATH], repositoryPath);
  const updated = updateSiteVersionSource(sourceBlob.toString("utf8"), plan.candidateVersion);
  if (!updated.changed)
    throw new Error("The exact dev target already contains the candidate website version.");

  const temporaryDirectory = mkdtempSync(path.join(os.tmpdir(), "website-version-index-"));
  const indexPath = path.join(temporaryDirectory, "index");
  try {
    const environment = { GIT_INDEX_FILE: indexPath };
    command("git", ["read-tree", target], repositoryPath, { env: environment });
    const blob = command("git", ["hash-object", "-w", "--stdin"], repositoryPath, {
      env: environment,
      input: Buffer.from(updated.source, "utf8"),
    })
      .toString("ascii")
      .trim();
    command(
      "git",
      ["update-index", "--add", "--cacheinfo", "100644," + blob + "," + SITE_VERSION_PATH],
      repositoryPath,
      { env: environment },
    );
    const tree = command("git", ["write-tree"], repositoryPath, { env: environment })
      .toString("ascii")
      .trim();
    const subject = "chore(website): prepare v" + plan.candidateVersion;
    const body = [
      "Website-Version-Base: " + target,
      "Website-Version-Candidate: " + plan.candidateVersion,
      "Website-Version-Plan: " + plan.fingerprint,
    ].join("\n");
    return command(
      "git",
      [
        "-c",
        "user.name=" + BOT_NAME,
        "-c",
        "user.email=" + BOT_EMAIL,
        "-c",
        "committer.name=" + BOT_NAME,
        "-c",
        "committer.email=" + BOT_EMAIL,
        "commit-tree",
        tree,
        "-p",
        target,
        "-m",
        subject,
        "-m",
        body,
      ],
      repositoryPath,
    )
      .toString("ascii")
      .trim();
  } finally {
    rmSync(indexPath, { force: true });
    rmdirSync(temporaryDirectory);
  }
}

export function inspectWebsiteVersionAutomationCommit(
  repositoryPath: string,
  revision: string,
): PreparedBranchSnapshot {
  const sha = resolveCommit(repositoryPath, revision);
  const metadata = command(
    "git",
    ["show", "-s", "--format=%P%x00%an%x00%ae%x00%cn%x00%ce%x00%s%x00%b", sha],
    repositoryPath,
  )
    .toString("utf8")
    .split("\0");
  const [
    parentsText = "",
    authorName = "",
    authorEmail = "",
    committerName = "",
    committerEmail = "",
    subject = "",
    body = "",
  ] = metadata;
  const parents = parentsText.split(" ").filter(Boolean);
  const base = /^Website-Version-Base: ([0-9a-f]{40,64})$/m.exec(body)?.[1];
  const candidate = /^Website-Version-Candidate: (.+)$/m.exec(body)?.[1];
  const planFingerprint = /^Website-Version-Plan: ([0-9a-f]{64})$/m.exec(body)?.[1];
  let diagnostic = "The branch head is not a recognized website version automation commit.";
  let sourceVersion = "";
  let candidateVersion = candidate ?? "";
  let valid = false;

  if (base && candidate && planFingerprint && parseWebsiteReleaseTag("website-v" + candidate)) {
    try {
      const resolvedBase = resolveCommit(repositoryPath, base);
      const commitSource = readSiteVersionAtRevision(repositoryPath, sha);
      sourceVersion = commitSource.version;
      candidateVersion = candidate;
      const baseTreeEntry = command(
        "git",
        ["ls-tree", resolvedBase, "--", SITE_VERSION_PATH],
        repositoryPath,
      )
        .toString("utf8")
        .trim();
      const commitTreeEntry = command(
        "git",
        ["ls-tree", sha, "--", SITE_VERSION_PATH],
        repositoryPath,
      )
        .toString("utf8")
        .trim();
      const baseSourceBytes = command(
        "git",
        ["show", resolvedBase + ":" + SITE_VERSION_PATH],
        repositoryPath,
      );
      const baseSource = readSiteVersionSource(baseSourceBytes.toString("utf8"));
      const expectedSource = updateSiteVersionSource(baseSource.source, candidate);
      const changedPaths = command(
        "git",
        ["diff-tree", "--no-commit-id", "-r", "--name-only", "-z", resolvedBase, sha],
        repositoryPath,
      )
        .toString("utf8")
        .split("\0")
        .filter(Boolean);
      valid =
        parents.length === 1 &&
        parents[0] === resolvedBase &&
        authorName === BOT_NAME &&
        authorEmail === BOT_EMAIL &&
        committerName === BOT_NAME &&
        committerEmail === BOT_EMAIL &&
        subject === "chore(website): prepare v" + candidate &&
        sourceVersion === candidate &&
        /^100644 blob [0-9a-f]{40,64}\t/.test(baseTreeEntry) &&
        /^100644 blob [0-9a-f]{40,64}\t/.test(commitTreeEntry) &&
        expectedSource.changed &&
        changedPaths.length === 1 &&
        changedPaths[0] === SITE_VERSION_PATH &&
        expectedSource.source ===
          command("git", ["show", sha + ":" + SITE_VERSION_PATH], repositoryPath).toString("utf8");
      diagnostic = valid
        ? ""
        : "The branch head does not have the expected bot identity, exact dev parent, conventional message, candidate, or one-file source-only diff.";
    } catch (error) {
      diagnostic =
        "The branch head cannot be verified as an automation commit: " +
        (error instanceof Error ? error.message : String(error));
    }
  }

  return {
    sha,
    baseCommit: base ?? "",
    candidateVersion,
    sourceVersion,
    recognizedAutomationCommit: valid,
    ...(valid ? {} : { diagnostic }),
  };
}

function parseRemoteHead(output: Buffer): string | undefined {
  const line = output.toString("utf8").trim().split("\n").find(Boolean);
  if (!line) return undefined;
  const sha = line.split(/\s+/)[0];
  if (!sha || !/^[0-9a-f]{40,64}$/i.test(sha))
    throw new Error("Git returned an invalid remote revision.");
  return sha;
}

export class GitHubWebsiteVersionRemote implements WebsiteVersionRemote {
  private readonly token: string;

  constructor(
    private readonly repositoryPath: string,
    token: string | undefined,
  ) {
    requireReleasePat(token);
    this.token = token!;
  }

  private git(args: string[]): Buffer {
    return command("git", args, this.repositoryPath, { env: { GH_TOKEN: this.token } });
  }

  private gh(args: string[]): Buffer {
    return command("gh", args, this.repositoryPath, {
      env: { GH_TOKEN: this.token },
    });
  }

  async authenticate(): Promise<void> {
    const result = spawnSync("gh", ["auth", "status", "--hostname", "github.com"], {
      cwd: path.resolve(this.repositoryPath),
      env: { ...process.env, GH_TOKEN: this.token },
      maxBuffer: MAX_BUFFER,
    });
    if (result.error || result.status !== 0)
      throw new Error(
        "RELEASE_PAT authentication failed for GitHub. Verify the token, organization access, SSO authorization, and repository permissions.",
      );
    this.gh(["auth", "setup-git"]);
  }

  async getDevRevision(): Promise<string> {
    const sha = parseRemoteHead(this.git(["ls-remote", "--heads", "origin", "refs/heads/dev"]));
    if (!sha) throw new Error("Could not resolve the remote dev branch.");
    return sha;
  }

  async getReleaseBaseline(target: string): Promise<WebsiteReleaseBaseline> {
    this.git(["fetch", "--tags", "origin"]);
    return discoverWebsiteReleaseBaseline(this.repositoryPath, target);
  }

  async inspectPreparedBranch(): Promise<PreparedBranchSnapshot | undefined> {
    const remote = parseRemoteHead(
      this.git(["ls-remote", "--heads", "origin", "refs/heads/" + BRANCH]),
    );
    if (!remote) return undefined;
    this.git([
      "fetch",
      "--no-tags",
      "origin",
      "+refs/heads/" + BRANCH + ":refs/remotes/origin/" + BRANCH,
    ]);
    const fetched = resolveCommit(this.repositoryPath, "refs/remotes/origin/" + BRANCH);
    if (fetched !== remote)
      throw new Error("The automation branch changed while it was being inspected.");
    return inspectWebsiteVersionAutomationCommit(this.repositoryPath, fetched);
  }

  async listOpenPullRequests(): Promise<WebsiteVersionPullRequest[]> {
    const json = this.gh([
      "pr",
      "list",
      "--state",
      "open",
      "--head",
      BRANCH,
      "--json",
      "number,baseRefName,title,body",
      "--limit",
      "100",
    ]).toString("utf8");
    const parsed: unknown = JSON.parse(json);
    if (!Array.isArray(parsed)) throw new Error("GitHub returned an invalid pull request list.");
    return parsed.map((entry) => {
      if (
        !entry ||
        typeof entry !== "object" ||
        !("number" in entry) ||
        !("baseRefName" in entry) ||
        !("title" in entry) ||
        !("body" in entry) ||
        typeof entry.number !== "number" ||
        typeof entry.baseRefName !== "string" ||
        typeof entry.title !== "string" ||
        typeof entry.body !== "string"
      )
        throw new Error("GitHub returned an invalid pull request record.");
      return {
        number: entry.number,
        baseRefName: entry.baseRefName,
        title: entry.title,
        body: entry.body,
      };
    });
  }

  async pushPreparedBranch(
    plan: WebsiteVersionPreparationPlan,
    expectedRemoteSha?: string,
  ): Promise<string> {
    assertWebsiteVersionRemoteMutationsApproved();
    const latestRemote = parseRemoteHead(
      this.git(["ls-remote", "--heads", "origin", "refs/heads/" + BRANCH]),
    );
    if (latestRemote !== expectedRemoteSha)
      throw new Error(
        "The website-version/dev branch changed after inspection. The automation branch was not overwritten.",
      );
    const commit = createWebsiteVersionPreparationCommit(this.repositoryPath, plan);
    const lease = "refs/heads/" + BRANCH + ":" + (expectedRemoteSha ?? "");
    this.git(["push", "--force-with-lease=" + lease, "origin", commit + ":refs/heads/" + BRANCH]);
    const pushed = parseRemoteHead(
      this.git(["ls-remote", "--heads", "origin", "refs/heads/" + BRANCH]),
    );
    if (pushed !== commit)
      throw new Error("The automation branch did not resolve to the prepared commit after push.");
    return commit;
  }

  async upsertPullRequest(
    existing: WebsiteVersionPullRequest | undefined,
    details: WebsiteVersionPullRequestDetails,
  ): Promise<void> {
    assertWebsiteVersionRemoteMutationsApproved();
    const args = existing
      ? [
          "pr",
          "edit",
          String(existing.number),
          "--base",
          details.base,
          "--title",
          details.title,
          "--body",
          details.body,
        ]
      : [
          "pr",
          "create",
          "--base",
          details.base,
          "--head",
          details.head,
          "--title",
          details.title,
          "--body",
          details.body,
        ];
    try {
      this.gh(args);
    } catch (error) {
      if (existing) throw error;
      const current = await this.listOpenPullRequests();
      const duplicate = current.sort((a, b) => a.number - b.number)[0];
      if (!duplicate) throw error;
      this.gh([
        "pr",
        "edit",
        String(duplicate.number),
        "--base",
        details.base,
        "--title",
        details.title,
        "--body",
        details.body,
      ]);
    }
  }

  async closePullRequest(request: WebsiteVersionPullRequest, reason: string): Promise<void> {
    assertWebsiteVersionRemoteMutationsApproved();
    this.gh(["pr", "close", String(request.number), "--comment", reason]);
  }
}
