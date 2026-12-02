import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { APPROVED_WEBSITE_BOOTSTRAP } from "../scripts/website-version/bootstrap-release";
import { validateWebsiteProductionVersion } from "../scripts/website-version/production-validation";
import { SITE_VERSION_PATH } from "../scripts/website-version/site-version-source";

const temporaryRepositories: string[] = [];
const project = process.cwd();
const page = "apps/docs/src/app/page.mdx";
const versionSource = (version: string) => 'export const SITE_VERSION = "' + version + '";\n';

function git(repository: string, ...args: string[]): string {
  return execFileSync("git", args, { cwd: repository, encoding: "utf8" }).trim();
}

function write(repository: string, relative: string, contents: string): void {
  const file = path.join(repository, relative);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, contents);
}

function commit(repository: string, message: string): string {
  git(repository, "commit", "-qm", message, "--allow-empty");
  return git(repository, "rev-parse", "HEAD");
}

function repository(tag = true): string {
  const repo = mkdtempSync(path.join(os.tmpdir(), "website-version-production-"));
  temporaryRepositories.push(repo);
  git(repo, "init", "-q", "--initial-branch=main");
  git(repo, "config", "user.name", "Website Version Test");
  git(repo, "config", "user.email", "website-version@example.invalid");
  write(repo, "package.json", '{"name":"fixture","private":true}');
  write(repo, "apps/docs/package.json", '{"name":"@zoblocks/docs","private":true}');
  write(repo, page, "# Home\n");
  write(repo, SITE_VERSION_PATH, versionSource("0.1.0"));
  git(repo, "add", "-A");
  commit(repo, "chore: initialize website");
  if (tag) git(repo, "tag", "website-v0.1.0");
  return repo;
}

function change(repo: string, message: string, version: string): string {
  write(repo, page, message + "\n");
  git(repo, "add", page);
  commit(repo, message);
  write(repo, SITE_VERSION_PATH, versionSource(version));
  git(repo, "add", SITE_VERSION_PATH);
  return commit(repo, "chore: record prepared website version");
}

function cli(repo: string, target: string, ...args: string[]) {
  return spawnSync(
    process.execPath,
    [
      path.join(project, "node_modules/tsx/dist/cli.mjs"),
      path.join(project, "scripts/website-version/validate-production.ts"),
      "--target",
      target,
      ...args,
    ],
    { cwd: repo, encoding: "utf8" },
  );
}

afterEach(() => {
  for (const repo of temporaryRepositories.splice(0))
    rmSync(repo, { recursive: true, force: true });
});

describe("production website version validation", () => {
  it.each([
    ["fix(docs): correct a page", "0.1.1"],
    ["feat(docs): add a page", "0.2.0"],
    ["feat(docs)!: replace the docs contract", "1.0.0"],
  ])("validates %s at %s", (message, version) => {
    const repo = repository();
    const target = change(repo, message, version);
    expect(validateWebsiteProductionVersion(repo, target)).toMatchObject({
      status: "valid",
      targetCommit: target,
      releasedVersion: "0.1.0",
      expectedVersion: version,
      committedVersion: version,
      versionCorrect: true,
      releaseProvenanceVerified: false,
      revisionFreshness: "unchecked",
      productionAuthorizationBlocked: true,
    });
  });

  it.each(["0.1.0", "0.1.1", "9.0.0"])("rejects an incorrect prepared version %s", (version) => {
    const repo = repository();
    const target = change(repo, "feat(docs): add a page", version);
    expect(validateWebsiteProductionVersion(repo, target)).toMatchObject({
      status: "blocked",
      expectedVersion: "0.2.0",
      committedVersion: version,
      versionCorrect: false,
    });
  });

  it("accepts the recorded release SHA and an unchanged-version successor", () => {
    const repo = repository();
    const boundary = git(repo, "rev-parse", "HEAD");
    const next = commit(repo, "chore: track release operations");
    for (const target of [boundary, next]) {
      expect(validateWebsiteProductionVersion(repo, target)).toMatchObject({
        status: "valid",
        targetCommit: target,
        baseline: { tag: "website-v0.1.0", commit: boundary },
        expectedVersion: "0.1.0",
        committedVersion: "0.1.0",
      });
    }
  });

  it.each(["missing", "invalid"])("rejects a %s target version source", (kind) => {
    const repo = repository();
    if (kind === "missing") rmSync(path.join(repo, SITE_VERSION_PATH));
    else write(repo, SITE_VERSION_PATH, versionSource("0.1"));
    git(repo, "add", "-A");
    const target = commit(repo, "chore: alter the version source");
    const blocked = validateWebsiteProductionVersion(repo, target);
    expect(blocked).toMatchObject({
      status: "blocked",
      targetCommit: target,
      committedVersion: null,
      expectedVersion: "0.1.0",
    });
    write(repo, SITE_VERSION_PATH, versionSource("0.1.0"));
    expect(validateWebsiteProductionVersion(repo, target)).toEqual(blocked);
  });

  it("rejects a committed version-source symlink even when its blob parses as TypeScript", () => {
    const repo = repository();
    const source = path.join(repo, SITE_VERSION_PATH);
    rmSync(source);
    symlinkSync(versionSource("0.1.0"), source);
    git(repo, "add", SITE_VERSION_PATH);
    const target = commit(repo, "chore: replace the version source with a symlink");
    expect(validateWebsiteProductionVersion(repo, target)).toMatchObject({
      status: "blocked",
      expectedVersion: null,
      committedVersion: null,
      diagnostics: expect.arrayContaining([expect.stringContaining("must be a regular file")]),
    });
  });

  it("uses the approved historical release only as baseline evidence", ({ skip }) => {
    const baseline = APPROVED_WEBSITE_BOOTSTRAP;
    const historicalCommit = spawnSync("git", ["cat-file", "-e", baseline.commit + "^{commit}"], {
      cwd: project,
      env: { ...process.env, GIT_NO_LAZY_FETCH: "1" },
    });
    if (historicalCommit.status !== 0)
      skip("The approved historical commit is unavailable in this checkout.");
    const repo = repository(false);
    const objects = git(project, "rev-parse", "--path-format=absolute", "--git-path", "objects");
    write(repo, ".git/objects/info/alternates", objects + "\n");
    git(repo, "tag", baseline.tag, baseline.commit);

    const legacy = validateWebsiteProductionVersion(repo, baseline.commit);
    expect(legacy).toMatchObject({
      baseline,
      releasedVersion: baseline.version,
      expectedVersion: baseline.version,
      committedVersion: null,
      status: "blocked",
    });

    git(repo, "update-ref", "refs/heads/main", baseline.commit);
    git(repo, "read-tree", baseline.commit);
    write(repo, SITE_VERSION_PATH, versionSource(baseline.version));
    git(repo, "add", SITE_VERSION_PATH);
    const target = commit(repo, "chore: add the dedicated website version source");
    expect(validateWebsiteProductionVersion(repo, target)).toMatchObject({
      baseline,
      expectedVersion: baseline.version,
      committedVersion: baseline.version,
      releaseProvenanceVerified: false,
      status: "valid",
    });
  });

  it.each([
    [null, "No strict website release tags"],
    ["website-vbroken", "Invalid website release tag version"],
    ["website-v0.2.0", "but its exact commit contains SITE_VERSION 0.1.0"],
  ])("blocks missing or invalid release evidence (%s)", (tag, diagnostic) => {
    const repo = repository(false);
    const target = git(repo, "rev-parse", "HEAD");
    if (tag) git(repo, "tag", tag);
    expect(validateWebsiteProductionVersion(repo, target)).toMatchObject({
      status: "blocked",
      targetCommit: target,
      expectedVersion: null,
      committedVersion: "0.1.0",
      diagnostics: expect.arrayContaining([expect.stringContaining(diagnostic)]),
    });
  });

  it("reports an unresolved target without selecting a fallback revision", () => {
    const repo = repository();
    expect(validateWebsiteProductionVersion(repo, "missing-revision")).toMatchObject({
      status: "blocked",
      targetCommit: null,
      baseline: null,
      committedVersion: null,
    });
  });

  it("blocks an older target and a divergent target after the release boundary advances", () => {
    const repo = repository();
    const old = git(repo, "rev-parse", "HEAD");
    git(repo, "branch", "divergent");
    const latest = change(repo, "fix(docs): correct a page", "0.1.1");
    git(repo, "tag", "website-v0.1.1");
    git(repo, "switch", "-q", "divergent");
    const divergent = commit(repo, "chore: divergent work");
    for (const target of [old, divergent]) {
      expect(validateWebsiteProductionVersion(repo, target)).toMatchObject({
        status: "blocked",
        targetCommit: target,
        baseline: { tag: "website-v0.1.1", commit: latest },
        releasedVersion: "0.1.1",
        expectedVersion: null,
        diagnostics: expect.arrayContaining([expect.stringContaining("is not an ancestor")]),
      });
    }
  });

  it("blocks an unclassifiable website commit even when the source is readable", () => {
    const repo = repository();
    const target = change(repo, "Update the website", "0.1.1");
    expect(validateWebsiteProductionVersion(repo, target)).toMatchObject({
      status: "blocked",
      expectedVersion: null,
      committedVersion: "0.1.1",
      diagnostics: expect.arrayContaining([expect.stringContaining("blocked website version")]),
    });
  });

  it("validates the synthetic PR merge and final main merge independently", () => {
    const repo = repository();
    git(repo, "switch", "-qc", "dev");
    change(repo, "feat(docs): add a page", "0.2.0");
    git(repo, "switch", "-qc", "synthetic-pr", "main");
    git(repo, "merge", "-q", "--no-ff", "dev", "-m", "Merge synthetic pull request");
    const pr = validateWebsiteProductionVersion(repo, "synthetic-pr");
    expect(pr).toMatchObject({ status: "valid", expectedVersion: "0.2.0" });

    git(repo, "switch", "-q", "main");
    git(repo, "merge", "-q", "--no-ff", "dev", "-m", "Merge dev into main");
    const main = git(repo, "rev-parse", "HEAD");
    expect(main).not.toBe(pr.targetCommit);
    expect(git(repo, "diff", "--name-only", "synthetic-pr", main)).toBe("");
    const final = validateWebsiteProductionVersion(repo, main);
    expect(final).toMatchObject({ status: "valid", targetCommit: main, expectedVersion: "0.2.0" });

    const advancedMain = commit(repo, "chore: advance main");
    expect(validateWebsiteProductionVersion(repo, main)).toEqual(final);
    expect(validateWebsiteProductionVersion(repo, "main").targetCommit).toBe(advancedMain);
    git(repo, "tag", "website-v0.2.0");
    expect(validateWebsiteProductionVersion(repo, main)).toMatchObject({
      status: "blocked",
      baseline: { commit: advancedMain, version: "0.2.0" },
    });
    expect(final.baseline?.commit).not.toBe(advancedMain);
  });

  it("rejects the final main merge when new production changes invalidate the passing PR version", () => {
    const repo = repository();
    git(repo, "switch", "-qc", "dev");
    change(repo, "feat(docs): add a page", "0.2.0");
    git(repo, "switch", "-qc", "synthetic-pr", "main");
    git(repo, "merge", "-q", "--no-ff", "dev", "-m", "Merge synthetic pull request");
    const pr = git(repo, "rev-parse", "HEAD");
    expect(validateWebsiteProductionVersion(repo, pr)).toMatchObject({
      status: "valid",
      committedVersion: "0.2.0",
      expectedVersion: "0.2.0",
    });

    git(repo, "switch", "-q", "main");
    const breakingPage = "apps/docs/src/app/migration.mdx";
    write(repo, breakingPage, "# Breaking migration\n");
    git(repo, "add", breakingPage);
    commit(repo, "feat(docs)!: replace the docs contract");
    git(repo, "merge", "-q", "--no-ff", "dev", "-m", "Merge dev into main");
    const main = git(repo, "rev-parse", "HEAD");
    expect(git(repo, "diff", "--name-only", pr, main)).toBe(breakingPage);
    expect(validateWebsiteProductionVersion(repo, main)).toMatchObject({
      status: "blocked",
      targetCommit: main,
      versionCorrect: false,
      committedVersion: "0.2.0",
      expectedVersion: "1.0.0",
    });
  });

  it("reports version correctness and blocked authorization separately in human output", () => {
    const repo = repository();
    const result = cli(repo, git(repo, "rev-parse", "HEAD"));
    expect(result.status).toBe(0);
    expect(result.stdout.split("\n").slice(0, 4)).toEqual([
      "Version correctness: established",
      "Release provenance: unverified",
      "Revision freshness: unchecked",
      "Deployment authorization: blocked",
    ]);
  });

  it.each(["--force", "--bypass"])("rejects unsupported CLI argument %s", (argument) => {
    const repo = repository();
    const result = cli(repo, git(repo, "rev-parse", "HEAD"), argument);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("Unknown option");
    expect(result.stdout).toBe("");
  });

  it("keeps provenance separate from correctness, freshness, and authorization", () => {
    const repo = repository();
    const target = change(repo, "fix(docs): correct a page", "0.1.1");
    const unverified = validateWebsiteProductionVersion(repo, target);
    const unavailable = vi.fn(() => undefined);
    expect(validateWebsiteProductionVersion(repo, target, { verifyRelease: unavailable })).toEqual(
      unverified,
    );
    expect(unavailable).toHaveBeenCalledWith(unverified.baseline);

    const mismatch = vi.fn(() => ({
      release: { ...unverified.baseline!, commit: target },
      deploymentId: "mock-deployment",
    }));
    expect(validateWebsiteProductionVersion(repo, target, { verifyRelease: mismatch })).toEqual(
      unverified,
    );

    const verifyRelease = vi.fn(() => ({
      release: unverified.baseline!,
      deploymentId: "mock-deployment",
    }));
    expect(validateWebsiteProductionVersion(repo, target, { verifyRelease })).toMatchObject({
      status: "valid",
      versionCorrect: true,
      releaseProvenanceVerified: true,
      revisionFreshness: "unchecked",
      productionAuthorizationBlocked: true,
    });
  });

  it("has deterministic output and leaves dirty files, index, branches, and tags unchanged", () => {
    const repo = repository();
    const target = change(repo, "fix(docs): correct a page", "0.1.1");
    write(repo, SITE_VERSION_PATH, versionSource("9.9.9"));
    git(repo, "add", SITE_VERSION_PATH);
    write(repo, SITE_VERSION_PATH, "uncommitted invalid source");
    write(repo, "untracked.txt", "keep this file");
    const before = {
      refs: git(repo, "show-ref"),
      head: git(repo, "symbolic-ref", "HEAD"),
      status: git(repo, "status", "--porcelain"),
      index: git(repo, "diff", "--cached"),
    };
    const first = cli(repo, target, "--format", "json");
    const second = cli(repo, target, "--format", "json");
    expect(first.status).toBe(0);
    expect(first.stderr).toBe("");
    expect(second.stdout).toBe(first.stdout);
    expect(JSON.parse(first.stdout)).toMatchObject({
      committedVersion: "0.1.1",
      status: "valid",
      versionCorrect: true,
      revisionFreshness: "unchecked",
      releaseProvenanceVerified: false,
      productionAuthorizationBlocked: true,
    });
    const blocked = cli(repo, "missing-revision", "--format", "json");
    expect(blocked.status).toBe(2);
    expect(JSON.parse(blocked.stdout)).toMatchObject({ status: "blocked" });
    expect(git(repo, "show-ref")).toBe(before.refs);
    expect(git(repo, "symbolic-ref", "HEAD")).toBe(before.head);
    expect(git(repo, "status", "--porcelain")).toBe(before.status);
    expect(git(repo, "diff", "--cached")).toBe(before.index);
    expect(readFileSync(path.join(repo, SITE_VERSION_PATH), "utf8")).toBe(
      "uncommitted invalid source",
    );
    expect(readFileSync(path.join(repo, "untracked.txt"), "utf8")).toBe("keep this file");
  });
});
