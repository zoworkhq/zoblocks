import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createWebsiteVersionPreparationCommit,
  GitHubWebsiteVersionRemote,
  inspectWebsiteVersionAutomationCommit,
} from "../scripts/website-version/github-remote";
import { planWebsiteVersionPreparation } from "../scripts/website-version/preparation";
import {
  createWebsiteVersionPullRequestDetails,
  reconcileWebsiteVersionPullRequest,
  requireReleasePat,
  type PreparedBranchSnapshot,
  type WebsiteVersionPullRequest,
  type WebsiteVersionRemote,
} from "../scripts/website-version/remote-reconciliation";
import { SITE_VERSION_PATH } from "../scripts/website-version/site-version-source";
import { WEBSITE_VERSION_PROVENANCE_VERIFICATION_APPROVED } from "../scripts/website-version/remote-activation";

const temporaryRepositories: string[] = [];
const prepareCliPath = path.resolve(process.cwd(), "scripts/website-version/prepare.ts");
const tsxPath = path.resolve(process.cwd(), "node_modules/tsx/dist/cli.mjs");
const DOCS_MANIFEST = JSON.stringify({
  name: "@zoblocks/docs",
  version: "0.1.0",
  private: true,
  dependencies: {},
  devDependencies: {},
});

function git(repository: string, ...args: string[]): string {
  return execFileSync("git", args, { cwd: repository, encoding: "utf8" }).trim();
}

function write(repository: string, files: Record<string, string | null>): void {
  for (const [relative, content] of Object.entries(files)) {
    const absolute = path.join(repository, relative);
    if (content === null) {
      rmSync(absolute, { force: true });
      continue;
    }
    mkdirSync(path.dirname(absolute), { recursive: true });
    writeFileSync(absolute, content);
  }
}

function commit(repository: string, message: string, files: Record<string, string | null>): string {
  write(repository, files);
  git(repository, "add", "-A");
  git(repository, "commit", "-q", "--allow-empty", "-m", message);
  return git(repository, "rev-parse", "HEAD");
}

function repository(): { path: string; baseline: string } {
  const directory = mkdtempSync(path.join(os.tmpdir(), "website-version-preparation-test-"));
  temporaryRepositories.push(directory);
  git(directory, "init", "-q", "--initial-branch=dev");
  git(directory, "config", "user.name", "Website Version Test");
  git(directory, "config", "user.email", "website-version@example.invalid");
  write(directory, {
    "apps/docs/package.json": DOCS_MANIFEST,
    "apps/docs/src/app/page.mdx": "# Home\n",
    [SITE_VERSION_PATH]: 'export const SITE_VERSION = "0.1.0";\n',
    "package.json": JSON.stringify({ name: "fixture", private: true, devDependencies: {} }),
  });
  git(directory, "add", "-A");
  git(directory, "commit", "-q", "-m", "chore: create test baseline");
  const baseline = git(directory, "rev-parse", "HEAD");
  git(directory, "tag", "website-v0.1.0");
  return { path: directory, baseline };
}

function latest(repositoryPath: string) {
  return planWebsiteVersionPreparation(repositoryPath, "HEAD");
}

function prepareCli(
  repositoryPath: string,
  args: string[],
  env: Record<string, string | undefined> = {},
) {
  return spawnSync(process.execPath, [tsxPath, prepareCliPath, ...args], {
    cwd: repositoryPath,
    encoding: "utf8",
    env: { ...process.env, ...env },
    maxBuffer: 8 * 1024 * 1024,
  });
}

afterEach(() => {
  vi.unstubAllEnvs();
  for (const directory of temporaryRepositories.splice(0))
    rmSync(directory, { recursive: true, force: true });
});

describe("website version preparation plan", () => {
  it.each([
    ["fix(docs): correct home content", "0.1.1", "patch"],
    ["feat(docs): add a docs page", "0.2.0", "minor"],
    ["feat(docs)!: replace the docs contract", "1.0.0", "major"],
  ] as const)("prepares %s from the released version as %s", (message, candidate, bump) => {
    const repo = repository();
    commit(repo.path, message, { "apps/docs/src/app/page.mdx": "# Updated\n" });
    const plan = latest(repo.path);
    expect(plan.status).toBe("ready");
    expect(plan.action).toBe("prepare");
    expect(plan.releasedVersion).toBe("0.1.0");
    expect(plan.candidateVersion).toBe(candidate);
    expect(plan.bump).toBe(bump);
    expect(plan.committedVersion).toBe("0.1.0");
  });

  it("recognizes a candidate already present in the exact target tree", () => {
    const repo = repository();
    commit(repo.path, "feat(docs): add a docs page", {
      "apps/docs/src/app/page.mdx": "# Updated\n",
    });
    commit(repo.path, "chore: prepare a previous candidate", {
      [SITE_VERSION_PATH]: 'export const SITE_VERSION = "0.2.0";' + String.fromCharCode(10),
    });
    const plan = latest(repo.path);
    expect(plan.action).toBe("current");
    expect(plan.candidateVersion).toBe("0.2.0");
    expect(plan.committedVersion).toBe("0.2.0");
  });

  it("supersedes a previously prepared candidate from the released baseline", () => {
    const repo = repository();
    commit(repo.path, "fix(docs): make a small correction", {
      "apps/docs/src/app/page.mdx": "# Fixed\n",
    });
    commit(repo.path, "chore: prepare an old candidate", {
      [SITE_VERSION_PATH]: 'export const SITE_VERSION = "0.1.1";\n',
    });
    commit(repo.path, "feat(docs): add a docs page", {
      "apps/docs/src/app/new/page.mdx": "# New\n",
    });
    const plan = latest(repo.path);
    expect(plan.releasedVersion).toBe("0.1.0");
    expect(plan.candidateVersion).toBe("0.2.0");
    expect(plan.committedVersion).toBe("0.1.1");
    expect(plan.action).toBe("prepare");
  });

  it("corrects a stale candidate back to the released version after a full revert", () => {
    const repo = repository();
    commit(repo.path, "feat(docs): add a docs page", {
      "apps/docs/src/app/page.mdx": "# New\n",
    });
    commit(repo.path, "revert: restore the released page", {
      "apps/docs/src/app/page.mdx": "# Home\n",
      [SITE_VERSION_PATH]: 'export const SITE_VERSION = "0.1.1";\n',
    });
    const plan = latest(repo.path);
    expect(plan.bump).toBe("none");
    expect(plan.candidateVersion).toBe("0.1.0");
    expect(plan.committedVersion).toBe("0.1.1");
    expect(plan.action).toBe("prepare");
  });

  it("does not count a version-source-only change as a website bump", () => {
    const repo = repository();
    commit(repo.path, "chore: prepare a version without website changes", {
      [SITE_VERSION_PATH]: 'export const SITE_VERSION = "0.1.1";\n',
    });
    const plan = latest(repo.path);
    expect(plan.bump).toBe("none");
    expect(plan.candidateVersion).toBe("0.1.0");
    expect(plan.action).toBe("prepare");
  });

  it("blocks when the latest release tag disagrees with its committed version source", () => {
    const repo = repository();
    commit(repo.path, "chore: advance version without release metadata", {
      [SITE_VERSION_PATH]: 'export const SITE_VERSION = "0.2.0";' + String.fromCharCode(10),
    });
    git(repo.path, "tag", "website-v0.3.0");
    expect(latest(repo.path)).toMatchObject({
      status: "blocked",
      diagnostics: [
        expect.stringContaining(
          "names version 0.3.0 but its exact commit contains SITE_VERSION 0.2.0",
        ),
      ],
    });
  });

  it("does not use package metadata when an unrelated release boundary lacks SITE_VERSION", () => {
    const repo = repository();
    const missingSource = commit(repo.path, "fix(docs): omit the dedicated version source", {
      [SITE_VERSION_PATH]: null,
    });
    git(repo.path, "tag", "website-v0.2.0", missingSource);
    expect(latest(repo.path)).toMatchObject({
      status: "blocked",
      diagnostics: [
        expect.stringContaining("does not contain a valid website version representation"),
      ],
    });
  });

  it("blocks for a missing release tag", () => {
    const repo = repository();
    git(repo.path, "tag", "-d", "website-v0.1.0");
    expect(latest(repo.path)).toMatchObject({
      status: "blocked",
      diagnostics: [expect.stringContaining("No strict website release tags")],
    });
  });

  it.each([
    ["missing source", null],
    ["invalid source", "export const SITE_VERSION = process.env.VERSION;\n"],
  ])("blocks for a %s", (_name, source) => {
    const repo = repository();
    commit(repo.path, "chore: invalidate version source", {
      [SITE_VERSION_PATH]: source,
    });
    expect(latest(repo.path)).toMatchObject({
      status: "blocked",
      diagnostics: [expect.stringContaining("version source")],
    });
  });

  it("surfaces a blocked history calculation without a candidate", () => {
    const repo = repository();
    commit(repo.path, "update: make an unclassified docs change", {
      "apps/docs/src/app/page.mdx": "# Unclassified\n",
    });
    expect(latest(repo.path)).toMatchObject({
      status: "blocked",
      diagnostics: [expect.any(String)],
    });
    expect(latest(repo.path).candidateVersion).toBeUndefined();
  });

  it("creates a valid Conventional Commit containing only the intended source update", () => {
    const repo = repository();
    commit(repo.path, "feat(docs): add a docs page", {
      "apps/docs/src/app/page.mdx": "# Updated\n",
    });
    const plan = latest(repo.path);
    const prepared = createWebsiteVersionPreparationCommit(repo.path, plan);
    const inspected = inspectWebsiteVersionAutomationCommit(repo.path, prepared);
    expect(inspected).toMatchObject({
      sha: prepared,
      baseCommit: plan.targetCommit,
      candidateVersion: "0.2.0",
      sourceVersion: "0.2.0",
      recognizedAutomationCommit: true,
    });
    expect(git(repo.path, "show", "-s", "--format=%s", prepared)).toBe(
      "chore(website): prepare v0.2.0",
    );
    expect(
      git(
        repo.path,
        "diff-tree",
        "--no-commit-id",
        "-r",
        "--name-only",
        plan.targetCommit!,
        prepared,
      ),
    ).toBe(SITE_VERSION_PATH);
  });

  it("rejects an unexpected human change on the dedicated branch", async () => {
    const repo = repository();
    commit(repo.path, "feat(docs): add a docs page", {
      "apps/docs/src/app/page.mdx": "# Updated\n",
    });
    const plan = latest(repo.path);
    const humanBranch = commit(repo.path, "chore: human branch edit", {
      "apps/docs/app-config.ts": "export const changed = true;\n",
    });
    const snapshot = inspectWebsiteVersionAutomationCommit(repo.path, humanBranch);
    expect(snapshot.recognizedAutomationCommit).toBe(false);
    const remote = mockRemote(plan, snapshot);
    await expect(
      reconcileWebsiteVersionPullRequest({
        plan,
        remote,
        activationEnabled: true,
        releasePat: "test-token",
      }),
    ).rejects.toThrow("unexpected changes");
    expect(remote.pushPreparedBranch).not.toHaveBeenCalled();
    expect(remote.upsertPullRequest).not.toHaveBeenCalled();
  });
});

interface MockRemoteOptions {
  devRevision?: string;
  boundary?: { tag: string; version: string; commit: string };
  branch?: PreparedBranchSnapshot;
  requests?: WebsiteVersionPullRequest[];
}

function mockRemote(
  plan: ReturnType<typeof latest>,
  options: PreparedBranchSnapshot | MockRemoteOptions = {},
): WebsiteVersionRemote & {
  getDevRevision: ReturnType<typeof vi.fn>;
  getReleaseBaseline: ReturnType<typeof vi.fn>;
  inspectPreparedBranch: ReturnType<typeof vi.fn>;
  listOpenPullRequests: ReturnType<typeof vi.fn>;
  pushPreparedBranch: ReturnType<typeof vi.fn>;
  upsertPullRequest: ReturnType<typeof vi.fn>;
  closePullRequest: ReturnType<typeof vi.fn>;
} {
  const config =
    "sha" in options
      ? { branch: options as PreparedBranchSnapshot }
      : (options as MockRemoteOptions);
  const boundary = config.boundary ?? plan.baseline!;
  return {
    getDevRevision: vi.fn(async () => config.devRevision ?? plan.targetCommit!),
    getReleaseBaseline: vi.fn(async () => boundary),
    inspectPreparedBranch: vi.fn(async () => config.branch),
    listOpenPullRequests: vi.fn(async () => config.requests ?? []),
    pushPreparedBranch: vi.fn(async () => "b".repeat(40)),
    upsertPullRequest: vi.fn(async () => undefined),
    closePullRequest: vi.fn(async () => undefined),
  };
}

describe("website version PR reconciliation", () => {
  it("does nothing remotely while activation is disabled", async () => {
    const repo = repository();
    commit(repo.path, "fix(docs): correct the page", {
      "apps/docs/src/app/page.mdx": "# Fixed\n",
    });
    const plan = latest(repo.path);
    const remote = mockRemote(plan);
    await expect(
      reconcileWebsiteVersionPullRequest({ plan, remote, activationEnabled: false }),
    ).resolves.toMatchObject({ action: "disabled" });
    expect(remote.getDevRevision).not.toHaveBeenCalled();
    expect(remote.pushPreparedBranch).not.toHaveBeenCalled();
  });

  it("rejects direct reconciliation activation while Phase 4D provenance approval is disabled", () => {
    const repo = repository();
    commit(repo.path, "fix(docs): correct the page", {
      "apps/docs/src/app/page.mdx": "# Fixed\n",
    });
    const plan = latest(repo.path);
    const result = prepareCli(
      repo.path,
      ["reconcile", "--target", plan.targetCommit!, "--expected-fingerprint", plan.fingerprint!],
      {
        WEBSITE_VERSION_REMOTE_MUTATIONS: "enabled",
        RELEASE_PAT: "test-token",
      },
    );

    expect(WEBSITE_VERSION_PROVENANCE_VERIFICATION_APPROVED).toBe(false);
    expect(result.status).toBe(1);
    expect(JSON.parse(result.stdout).diagnostics.join(" ")).toContain(
      "disabled in version-controlled code until Phase 4D",
    );
  });

  it("succeeds as a no-op without remote access when the committed candidate is current", () => {
    const repo = repository();
    commit(repo.path, "fix(docs): correct the page", {
      "apps/docs/src/app/page.mdx": "# Fixed\n",
    });
    const candidate = latest(repo.path).candidateVersion!;
    commit(repo.path, "chore(website): prepare version", {
      [SITE_VERSION_PATH]: 'export const SITE_VERSION = "' + candidate + '";\n',
    });
    const plan = latest(repo.path);
    expect(plan.action).toBe("current");
    const result = prepareCli(
      repo.path,
      ["reconcile", "--target", plan.targetCommit!, "--expected-fingerprint", plan.fingerprint!],
      { WEBSITE_VERSION_REMOTE_MUTATIONS: "enabled" },
    );

    expect(result.status).toBe(0);
    expect(JSON.parse(result.stdout)).toMatchObject({
      status: "disabled",
      diagnostics: [expect.stringContaining("No website version source change is needed")],
    });
  });

  it("fails authentication without falling back to GITHUB_TOKEN", async () => {
    const repo = repository();
    commit(repo.path, "fix(docs): correct the page", {
      "apps/docs/src/app/page.mdx": "# Fixed\n",
    });
    const plan = latest(repo.path);
    const remote = mockRemote(plan);
    expect(() => requireReleasePat(undefined)).toThrow("GITHUB_TOKEN is not used as a fallback");
    await expect(
      reconcileWebsiteVersionPullRequest({
        plan,
        remote,
        activationEnabled: true,
        releasePat: undefined,
      }),
    ).rejects.toThrow("RELEASE_PAT");
    expect(remote.getDevRevision).not.toHaveBeenCalled();
  });

  it("blocks direct GitHub adapter mutations before Phase 4D approval", async () => {
    const repo = repository();
    const remote = new GitHubWebsiteVersionRemote(repo.path, "test-token");
    await expect(
      remote.closePullRequest(
        { number: 1, baseRefName: "dev", title: "Website version", body: "" },
        "obsolete",
      ),
    ).rejects.toThrow("disabled in version-controlled code until Phase 4D");
  });

  it("includes existing PR bodies in GitHub adapter results", async () => {
    const repo = repository();
    const commandDirectory = mkdtempSync(path.join(os.tmpdir(), "website-version-gh-list-test-"));
    temporaryRepositories.push(commandDirectory);
    const fakeGh = path.join(commandDirectory, "gh");
    writeFileSync(
      fakeGh,
      '#!/bin/sh\nprintf \'%s\\n\' \'[{"number":7,"baseRefName":"dev","title":"Prepare website version","body":"release details"}]\'\n',
    );
    chmodSync(fakeGh, 0o755);
    vi.stubEnv("PATH", commandDirectory + ":" + (process.env.PATH ?? ""));
    const remote = new GitHubWebsiteVersionRemote(repo.path, "test-token");

    await expect(remote.listOpenPullRequests()).resolves.toEqual([
      {
        number: 7,
        baseRefName: "dev",
        title: "Prepare website version",
        body: "release details",
      },
    ]);
  });

  it("fails closed when GitHub rejects RELEASE_PAT", async () => {
    const repo = repository();
    const commandDirectory = mkdtempSync(path.join(os.tmpdir(), "website-version-gh-auth-test-"));
    temporaryRepositories.push(commandDirectory);
    const fakeGh = path.join(commandDirectory, "gh");
    writeFileSync(
      fakeGh,
      "#!/bin/sh" + String.fromCharCode(10) + "exit 1" + String.fromCharCode(10),
    );
    chmodSync(fakeGh, 0o755);
    vi.stubEnv("PATH", commandDirectory + ":" + (process.env.PATH ?? ""));
    const remote = new GitHubWebsiteVersionRemote(repo.path, "invalid-token");
    await expect(remote.authenticate()).rejects.toThrow("RELEASE_PAT authentication failed");
  });

  it("rechecks dev before mutation and rejects stale calculations", async () => {
    const repo = repository();
    commit(repo.path, "fix(docs): correct the page", {
      "apps/docs/src/app/page.mdx": "# Fixed\n",
    });
    const plan = latest(repo.path);
    const remote = mockRemote(plan, { devRevision: "c".repeat(40) });
    await expect(
      reconcileWebsiteVersionPullRequest({
        plan,
        remote,
        activationEnabled: true,
        releasePat: "test-token",
      }),
    ).rejects.toThrow("Stale website version calculation");
    expect(remote.pushPreparedBranch).not.toHaveBeenCalled();
    expect(remote.upsertPullRequest).not.toHaveBeenCalled();
  });

  it("rechecks the exact release boundary before mutation", async () => {
    const repo = repository();
    commit(repo.path, "fix(docs): correct the page", {
      "apps/docs/src/app/page.mdx": "# Fixed\n",
    });
    const plan = latest(repo.path);
    const remote = mockRemote(plan, {
      boundary: { ...plan.baseline!, commit: "d".repeat(40) },
    });
    await expect(
      reconcileWebsiteVersionPullRequest({
        plan,
        remote,
        activationEnabled: true,
        releasePat: "test-token",
      }),
    ).rejects.toThrow("release boundary changed");
    expect(remote.pushPreparedBranch).not.toHaveBeenCalled();
  });

  it("creates or updates the existing PR instead of duplicating it", async () => {
    const repo = repository();
    commit(repo.path, "fix(docs): correct the page", {
      "apps/docs/src/app/page.mdx": "# Fixed\n",
    });
    const plan = latest(repo.path);
    const requests = [
      { number: 20, baseRefName: "main", title: "Old title", body: "stale" },
      { number: 19, baseRefName: "dev", title: "Old title", body: "stale" },
    ];
    const remote = mockRemote(plan, { requests });
    const result = await reconcileWebsiteVersionPullRequest({
      plan,
      remote,
      activationEnabled: true,
      releasePat: "test-token",
    });
    expect(result).toMatchObject({
      action: "prepared",
      branchPushed: true,
      pullRequestUpdated: true,
      pullRequestsClosed: 1,
    });
    expect(remote.upsertPullRequest).toHaveBeenCalledWith(
      requests[1],
      expect.objectContaining({ base: "dev", head: "website-version/dev" }),
    );
    expect(remote.closePullRequest).toHaveBeenCalledWith(
      requests[0],
      expect.stringContaining("single website version"),
    );
  });

  it("closes an existing PR when the candidate returns to the committed released version", async () => {
    const repo = repository();
    commit(repo.path, "chore: leave an obsolete candidate", {
      [SITE_VERSION_PATH]: 'export const SITE_VERSION = "0.1.1";\n',
    });
    const plan = latest(repo.path);
    expect(plan.action).toBe("prepare");
    expect(plan.candidateVersion).toBe("0.1.0");
    const requests = [
      { number: 31, baseRefName: "dev", title: "chore(website): prepare v0.1.1", body: "stale" },
    ];
    const branch: PreparedBranchSnapshot = {
      sha: "a".repeat(40),
      baseCommit: plan.targetCommit!,
      candidateVersion: "0.1.1",
      sourceVersion: "0.1.1",
      recognizedAutomationCommit: true,
    };
    const remote = mockRemote(plan, { branch, requests });
    const result = await reconcileWebsiteVersionPullRequest({
      plan,
      remote,
      activationEnabled: true,
      releasePat: "test-token",
    });
    expect(result.action).toBe("prepared");
    expect(remote.pushPreparedBranch).toHaveBeenCalled();
    expect(remote.upsertPullRequest).toHaveBeenCalled();
  });

  it("closes an obsolete PR when dev already has the calculated version", async () => {
    const repo = repository();
    commit(repo.path, "fix(docs): correct the page", {
      "apps/docs/src/app/page.mdx": "# Fixed\n",
    });
    const candidate = latest(repo.path).candidateVersion!;
    commit(repo.path, "chore: prepare the version", {
      [SITE_VERSION_PATH]: 'export const SITE_VERSION = "' + candidate + '";\n',
    });
    const plan = latest(repo.path);
    const requests = [{ number: 9, baseRefName: "dev", title: "Obsolete PR", body: "stale" }];
    const branch: PreparedBranchSnapshot = {
      sha: "a".repeat(40),
      baseCommit: plan.targetCommit!,
      candidateVersion: candidate,
      sourceVersion: candidate,
      recognizedAutomationCommit: true,
    };
    const remote = mockRemote(plan, { branch, requests });
    await expect(
      reconcileWebsiteVersionPullRequest({
        plan,
        remote,
        activationEnabled: true,
        releasePat: "test-token",
      }),
    ).resolves.toMatchObject({ action: "obsolete", pullRequestsClosed: 1 });
    expect(remote.closePullRequest).toHaveBeenCalledWith(
      requests[0],
      expect.stringContaining("matches the calculation"),
    );
  });

  it("updates an existing PR body when the target SHA changes but the candidate stays the same", async () => {
    const repo = repository();
    commit(repo.path, "fix(docs): correct the first issue", {
      "apps/docs/src/app/page.mdx": "# First fix\n",
    });
    const firstPlan = latest(repo.path);
    const firstDetails = createWebsiteVersionPullRequestDetails(firstPlan);
    commit(repo.path, "fix(docs): correct another issue", {
      "apps/docs/src/app/page.mdx": "# Second fix\n",
    });
    const plan = latest(repo.path);
    const details = createWebsiteVersionPullRequestDetails(plan);
    expect(plan.candidateVersion).toBe(firstPlan.candidateVersion);
    expect(plan.targetCommit).not.toBe(firstPlan.targetCommit);
    const request = {
      number: 15,
      baseRefName: "dev",
      title: firstDetails.title,
      body: firstDetails.body,
    };
    const branch: PreparedBranchSnapshot = {
      sha: "a".repeat(40),
      baseCommit: firstPlan.targetCommit!,
      candidateVersion: plan.candidateVersion!,
      sourceVersion: plan.candidateVersion!,
      recognizedAutomationCommit: true,
    };
    const remote = mockRemote(plan, { branch, requests: [request] });

    const result = await reconcileWebsiteVersionPullRequest({
      plan,
      remote,
      activationEnabled: true,
      releasePat: "test-token",
    });

    expect(result.pullRequestUpdated).toBe(true);
    expect(remote.upsertPullRequest).toHaveBeenCalledWith(request, details);
  });

  it("updates an existing PR body when release boundary metadata changes", async () => {
    const repo = repository();
    commit(repo.path, "fix(docs): correct the page", {
      "apps/docs/src/app/page.mdx": "# Fixed\n",
    });
    const originalPlan = latest(repo.path);
    const originalDetails = createWebsiteVersionPullRequestDetails(originalPlan);
    const plan = {
      ...originalPlan,
      baseline: { ...originalPlan.baseline!, commit: "f".repeat(40) },
    };
    const request = {
      number: 16,
      baseRefName: "dev",
      title: originalDetails.title,
      body: originalDetails.body,
    };
    const branch: PreparedBranchSnapshot = {
      sha: "a".repeat(40),
      baseCommit: plan.targetCommit!,
      candidateVersion: plan.candidateVersion!,
      sourceVersion: plan.candidateVersion!,
      recognizedAutomationCommit: true,
    };
    const remote = mockRemote(plan, { branch, requests: [request] });

    const result = await reconcileWebsiteVersionPullRequest({
      plan,
      remote,
      activationEnabled: true,
      releasePat: "test-token",
    });

    expect(result.pullRequestUpdated).toBe(true);
    expect(remote.upsertPullRequest).toHaveBeenCalledWith(
      request,
      expect.objectContaining({
        body: expect.stringContaining("Release boundary commit: " + "f".repeat(40)),
      }),
    );
  });

  it("succeeds for a safe no-op calculation", async () => {
    const repo = repository();
    commit(repo.path, "fix(docs): correct the page", {
      "apps/docs/src/app/page.mdx": "# Fixed\n",
    });
    const candidate = latest(repo.path).candidateVersion!;
    commit(repo.path, "chore(website): prepare version", {
      [SITE_VERSION_PATH]: 'export const SITE_VERSION = "' + candidate + '";\n',
    });
    const plan = latest(repo.path);
    expect(plan.action).toBe("current");
    const remote = mockRemote(plan);

    await expect(
      reconcileWebsiteVersionPullRequest({
        plan,
        remote,
        activationEnabled: true,
        releasePat: "test-token",
      }),
    ).resolves.toMatchObject({ action: "current", branchPushed: false, pullRequestsClosed: 0 });
    expect(remote.pushPreparedBranch).not.toHaveBeenCalled();
    expect(remote.upsertPullRequest).not.toHaveBeenCalled();
  });

  it("is idempotent for an existing prepared branch and matching PR", async () => {
    const repo = repository();
    commit(repo.path, "fix(docs): correct the page", {
      "apps/docs/src/app/page.mdx": "# Fixed\n",
    });
    const plan = latest(repo.path);
    const branch: PreparedBranchSnapshot = {
      sha: "a".repeat(40),
      baseCommit: plan.targetCommit!,
      candidateVersion: plan.candidateVersion!,
      sourceVersion: plan.candidateVersion!,
      recognizedAutomationCommit: true,
    };
    const details = createWebsiteVersionPullRequestDetails(plan);
    const requests = [
      {
        number: 10,
        baseRefName: details.base,
        title: details.title,
        body: details.body,
      },
    ];
    const remote = mockRemote(plan, { branch, requests });
    const result = await reconcileWebsiteVersionPullRequest({
      plan,
      remote,
      activationEnabled: true,
      releasePat: "test-token",
    });
    expect(result).toMatchObject({
      branchPushed: false,
      pullRequestUpdated: false,
      pullRequestsClosed: 0,
    });
    expect(remote.pushPreparedBranch).not.toHaveBeenCalled();
    expect(remote.upsertPullRequest).not.toHaveBeenCalled();
    expect(remote.closePullRequest).not.toHaveBeenCalled();
  });

  it("does not reconcile a blocked calculation", async () => {
    const plan = { status: "blocked" as const, diagnostics: ["blocked"] };
    const remote = mockRemote(plan as ReturnType<typeof latest>);
    await expect(
      reconcileWebsiteVersionPullRequest({
        plan,
        remote,
        activationEnabled: true,
        releasePat: "test-token",
      }),
    ).rejects.toThrow("calculation is blocked");
    expect(remote.getDevRevision).not.toHaveBeenCalled();
  });
});
