import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, mkdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { calculateWebsiteHistory } from "../scripts/website-version/history";

const temporaryRepositories: string[] = [];
const docsManifest = JSON.stringify({
  name: "@zoblocks/docs",
  version: "0.1.0",
  private: true,
  dependencies: {},
  devDependencies: {},
});

function git(repository: string, ...args: string[]): string {
  return execFileSync("git", args, { cwd: repository, encoding: "utf8" }).trim();
}

function repository(): string {
  const directory = mkdtempSync(path.join(os.tmpdir(), "website-history-test-"));
  temporaryRepositories.push(directory);
  git(directory, "init", "-q", "--initial-branch=main");
  git(directory, "config", "user.name", "Website Version Test");
  git(directory, "config", "user.email", "website-version@example.invalid");
  write(directory, {
    "apps/docs/package.json": docsManifest,
    "apps/docs/src/app/page.mdx": "# Home\n",
    "package.json": JSON.stringify({ name: "fixture", private: true, devDependencies: {} }),
  });
  return commit(directory, "chore: create test baseline");
}

function write(repositoryPath: string, files: Record<string, string | null>): void {
  for (const [relativePath, contents] of Object.entries(files)) {
    const absolutePath = path.join(repositoryPath, relativePath);
    if (contents === null) {
      rmSync(absolutePath, { force: true });
      continue;
    }
    mkdirSync(path.dirname(absolutePath), { recursive: true });
    writeFileSync(absolutePath, contents);
  }
}

function commit(repositoryPath: string, message: string): string {
  git(repositoryPath, "add", "-A");
  git(repositoryPath, "commit", "-q", "--allow-empty", "-m", message);
  return git(repositoryPath, "rev-parse", "HEAD");
}

function calculate(repositoryPath: string, baseline: string, target = "HEAD") {
  return calculateWebsiteHistory({
    repositoryPath,
    releasedVersion: "0.1.0",
    baseline,
    target,
  });
}

function resolveConflict(repositoryPath: string, mergeMessage: string): void {
  const merge = spawnSync("git", ["merge", "--no-ff", "feature", "-m", mergeMessage], {
    cwd: repositoryPath,
    encoding: "utf8",
  });
  expect(merge.status).not.toBe(0);
  writeFileSync(path.join(repositoryPath, "apps/docs/src/app/page.mdx"), "# Combined resolution\n");
  git(repositoryPath, "add", "-A");
  git(repositoryPath, "commit", "-q", "-m", mergeMessage);
}

function mergeEnvironmentFixture(committedDriver?: string) {
  const baseline = repository();
  const repo = inferRepository(baseline);
  const page = "apps/docs/src/app/page.mdx";
  git(repo, "switch", "-qc", "feature");
  write(repo, { [page]: "# Feature\n" });
  commit(repo, "fix(docs): update feature page");
  git(repo, "switch", "-q", "main");
  write(repo, { [page]: "# Main\n" });
  if (committedDriver) write(repo, { ".gitattributes": page + " merge=" + committedDriver + "\n" });
  commit(repo, "fix(docs): update main page");
  // Force the fixture's initial conflict, then record the same union resolution in each variant.
  write(repo, { ".git/info/attributes": page + " merge=text\n" });
  const merge = spawnSync("git", ["merge", "--no-ff", "feature", "-m", "Merge feature"], {
    cwd: repo,
  });
  expect(merge.status).toBe(1);
  write(repo, {
    [page]: "# Main\n# Feature\n",
    ".git/info/attributes": null,
  });
  const target = commit(repo, "Merge feature");
  return { repo, page, baseline, target };
}

afterEach(() => {
  vi.unstubAllEnvs();
  for (const directory of temporaryRepositories.splice(0)) {
    const resolved = path.resolve(directory);
    if (
      resolved.startsWith(path.resolve(os.tmpdir()) + path.sep) &&
      path.basename(resolved).startsWith("website-history-test-")
    )
      rmSync(resolved, { recursive: true, force: true });
  }
});

describe("calculateWebsiteHistory", () => {
  it("returns the released version without applying legacy overrides outside an empty range", () => {
    const baseline = repository();
    const result = calculate(inferRepository(baseline), baseline, baseline);
    expect(result.safeToProceed).toBe(true);
    expect(result.bump).toBe("none");
    expect(result.candidateVersion).toBe("0.1.0");
    expect(result.history.commitsInspected).toBe(0);
    expect(result.history.classifiedCommits).toBe(0);
    expect(result.diagnostics).toEqual([]);
  });

  it.each([
    ["fix(docs): correct page copy", "patch", "0.1.1"],
    ["feat(docs): add a content page", "minor", "0.2.0"],
    ["feat(docs)!: remove the old content API", "major", "1.0.0"],
  ] as const)("calculates %s as a %s release", (message, bump, candidate) => {
    const baseline = repository();
    const repositoryPath = inferRepository(baseline);
    write(repositoryPath, { "apps/docs/src/app/page.mdx": "# Updated\n" });
    commit(repositoryPath, message);
    const result = calculate(repositoryPath, baseline);
    expect(result.safeToProceed).toBe(true);
    expect(result.bump).toBe(bump);
    expect(result.candidateVersion).toBe(candidate);
  });

  it("selects the highest bump once across the unique release-range commits", () => {
    const baseline = repository();
    const repositoryPath = inferRepository(baseline);
    write(repositoryPath, { "apps/docs/src/app/page.mdx": "# Patched\n" });
    commit(repositoryPath, "fix(docs): correct the home page");
    write(repositoryPath, { "apps/docs/src/app/new/page.mdx": "# New\n" });
    commit(repositoryPath, "feat(docs): add a page");
    write(repositoryPath, { "apps/docs/src/app/new/page.mdx": "# New API\n" });
    commit(repositoryPath, "feat(docs)!: change the page contract");
    const result = calculate(repositoryPath, baseline);
    expect(result.bump).toBe("major");
    expect(result.candidateVersion).toBe("1.0.0");
    expect(result.history.relevantCommits).toBe(3);
    expect(result.history.contributingBumpCounts).toEqual({
      patch: 1,
      minor: 1,
      major: 1,
    });
  });

  it("counts ordinary PR commits once and does not classify a generic merge twice", () => {
    const baseline = repository();
    const repositoryPath = inferRepository(baseline);
    git(repositoryPath, "switch", "-q", "-c", "feature");
    write(repositoryPath, { "apps/docs/src/app/feature.mdx": "# Feature\n" });
    commit(repositoryPath, "feat(docs): add a feature page");
    git(repositoryPath, "switch", "-q", "main");
    write(repositoryPath, { "apps/docs/src/app/page.mdx": "# Fixed\n" });
    commit(repositoryPath, "fix(docs): correct home content");
    git(repositoryPath, "merge", "-q", "--no-ff", "feature", "-m", "Merge pull request #1");
    const result = calculate(repositoryPath, baseline);
    expect(result.safeToProceed).toBe(true);
    expect(result.candidateVersion).toBe("0.2.0");
    expect(result.history.commitsInspected).toBe(3);
    expect(result.history.mergeCommits).toBe(1);
    expect(result.history.relevantCommits).toBe(2);
    expect(result.history.mergeResolutionCommits).toBe(0);
  });

  it("treats a squash merge as its single Conventional Commit", () => {
    const baseline = repository();
    const repositoryPath = inferRepository(baseline);
    git(repositoryPath, "switch", "-q", "-c", "feature");
    write(repositoryPath, { "apps/docs/src/app/feature.mdx": "# Feature\n" });
    commit(repositoryPath, "docs: prepare feature content");
    git(repositoryPath, "switch", "-q", "main");
    git(repositoryPath, "merge", "-q", "--squash", "feature");
    commit(repositoryPath, "feat(docs): add feature content");
    const result = calculate(repositoryPath, baseline);
    expect(result.candidateVersion).toBe("0.2.0");
    expect(result.history.commitsInspected).toBe(1);
    expect(result.history.mergeCommits).toBe(0);
    expect(result.history.relevantCommits).toBe(1);
  });

  it("blocks relevant generic merge conflict resolutions that cannot be classified", () => {
    const baseline = repository();
    const repositoryPath = inferRepository(baseline);
    git(repositoryPath, "switch", "-q", "-c", "feature");
    write(repositoryPath, { "apps/docs/src/app/page.mdx": "# Feature\n" });
    commit(repositoryPath, "feat(docs): change page on feature");
    git(repositoryPath, "switch", "-q", "main");
    write(repositoryPath, { "apps/docs/src/app/page.mdx": "# Main\n" });
    commit(repositoryPath, "fix(docs): update page on main");
    resolveConflict(repositoryPath, "Merge pull request #2");
    const result = calculate(repositoryPath, baseline);
    expect(result.safeToProceed).toBe(false);
    expect(result.candidateVersion).toBeUndefined();
    expect(result.history.mergeResolutionCommits).toBe(1);
    expect(result.diagnostics.join(" ")).toContain("valid Conventional Commit header");
  });

  it.each(["# Main\n", "# Feature\n"])(
    "does not double-count a conflict resolution selecting a parent's exact content: %s",
    (content) => {
      const baseline = repository();
      const repositoryPath = inferRepository(baseline);
      git(repositoryPath, "switch", "-q", "-c", "feature");
      write(repositoryPath, { "apps/docs/src/app/page.mdx": "# Feature\n" });
      commit(repositoryPath, "feat(docs): change page on feature");
      git(repositoryPath, "switch", "-q", "main");
      write(repositoryPath, { "apps/docs/src/app/page.mdx": "# Main\n" });
      commit(repositoryPath, "fix(docs): update page on main");
      const merge = spawnSync(
        "git",
        ["merge", "--no-ff", "feature", "-m", "Merge pull request #3"],
        {
          cwd: repositoryPath,
          encoding: "utf8",
        },
      );
      expect(merge.status).not.toBe(0);
      write(repositoryPath, { "apps/docs/src/app/page.mdx": content });
      git(repositoryPath, "add", "-A");
      git(repositoryPath, "commit", "-q", "-m", "Merge pull request #3");

      const result = calculate(repositoryPath, baseline);
      expect(result.safeToProceed).toBe(true);
      expect(result.bump).toBe("minor");
      expect(result.candidateVersion).toBe("0.2.0");
      expect(result.history.mergeResolutionCommits).toBe(0);
      expect(result.history.relevantCommits).toBe(2);
      expect(result.commits).toHaveLength(2);
      expect(result.diagnostics).toEqual([]);
    },
  );

  it("classifies a relevant conflict resolution when the merge message is Conventional", () => {
    const baseline = repository();
    const repositoryPath = inferRepository(baseline);
    git(repositoryPath, "switch", "-q", "-c", "feature");
    write(repositoryPath, { "apps/docs/src/app/page.mdx": "# Feature\n" });
    commit(repositoryPath, "feat(docs): change page on feature");
    git(repositoryPath, "switch", "-q", "main");
    write(repositoryPath, { "apps/docs/src/app/page.mdx": "# Main\n" });
    commit(repositoryPath, "fix(docs): update page on main");
    resolveConflict(repositoryPath, "fix(docs): combine page revisions");
    const result = calculate(repositoryPath, baseline);
    expect(result.safeToProceed).toBe(true);
    expect(result.bump).toBe("minor");
    expect(result.candidateVersion).toBe("0.2.0");
    expect(result.history.mergeResolutionCommits).toBe(1);
  });

  it("isolates remerge attribution from local, global, and system Git overrides", () => {
    const { repo, page, baseline, target } = mergeEnvironmentFixture();
    const clean = calculate(repo, baseline, target);
    expect(clean.safeToProceed).toBe(false);
    expect(clean.history.mergeResolutionCommits).toBe(1);

    const configPath = (file: string) => path.join(repo, ".git", file);
    const marker = configPath("driver-ran");
    git(
      repo,
      "config",
      "merge.fixture.driver",
      "touch " + JSON.stringify(marker) + " && git merge-file --union %A %O %B",
    );
    const overrides: Record<string, string | null>[] = [
      { ".gitattributes": page + " merge=union\n" },
      { ".git/info/attributes": page + " merge=fixture\n" },
    ];
    for (const override of overrides) {
      write(repo, override);
      const result = calculate(repo, baseline, target);
      expect(result.diagnostics).toEqual(clean.diagnostics);
      expect(result.history).toEqual(clean.history);
      write(repo, Object.fromEntries(Object.keys(override).map((file) => [file, null])));
    }
    git(repo, "config", "merge.default", "union");
    expect(calculate(repo, baseline, target).diagnostics).toEqual(clean.diagnostics);
    git(repo, "config", "--unset", "merge.default");

    write(repo, {
      ".git/isolated-global":
        "[merge]\ndefault = union\n[core]\nattributesFile = " +
        JSON.stringify(configPath("isolated-attributes")) +
        "\n",
      ".git/isolated-system": "[merge]\ndefault = union\n",
      ".git/isolated-attributes": page + " merge=union\n",
    });
    vi.stubEnv("GIT_CONFIG_GLOBAL", configPath("isolated-global"));
    vi.stubEnv("GIT_CONFIG_SYSTEM", configPath("isolated-system"));
    vi.stubEnv("GIT_CONFIG_NOSYSTEM", "0");
    expect(calculate(repo, baseline, target).diagnostics).toEqual(clean.diagnostics);
    expect(existsSync(marker)).toBe(false);
  });

  it("honors the committed first parent's built-in union driver", () => {
    const { repo, page, baseline, target } = mergeEnvironmentFixture("union");
    write(repo, { ".gitattributes": page + " merge=text\n" });
    expect(calculate(repo, baseline, target)).toMatchObject({
      safeToProceed: true,
      candidateVersion: "0.1.1",
      history: { mergeResolutionCommits: 0 },
    });
  });

  it("blocks a committed custom merge driver without executing its command", () => {
    const { repo, baseline, target } = mergeEnvironmentFixture("fixture");
    const marker = path.join(repo, ".git", "driver-ran");
    git(repo, "config", "merge.fixture.driver", "touch " + JSON.stringify(marker));
    const result = calculate(repo, baseline, target);
    expect(result.safeToProceed).toBe(false);
    expect(result.diagnostics.join(" ")).toContain('unsupported custom merge driver "fixture"');
    expect(existsSync(marker)).toBe(false);
  });

  it("returns no bump when a website feature is wholly reverted", () => {
    const baseline = repository();
    const repositoryPath = inferRepository(baseline);
    write(repositoryPath, { "apps/docs/src/app/new/page.mdx": "# New page\n" });
    commit(repositoryPath, "feat(docs): add page");
    write(repositoryPath, { "apps/docs/src/app/new/page.mdx": null });
    commit(repositoryPath, "revert: remove added page");
    const result = calculate(repositoryPath, baseline);
    expect(result.safeToProceed).toBe(true);
    expect(result.endpointDetection?.hasRelevant).toBe(false);
    expect(result.bump).toBe("none");
    expect(result.candidateVersion).toBe("0.1.0");
  });

  it("retains a historical minor bump when a feature is reverted but a website fix remains", () => {
    const baseline = repository();
    const repositoryPath = inferRepository(baseline);
    write(repositoryPath, { "apps/docs/src/app/new/page.mdx": "# New page\n" });
    commit(repositoryPath, "feat(docs): add page");
    write(repositoryPath, { "apps/docs/src/app/new/page.mdx": null });
    commit(repositoryPath, "revert: remove added page");
    write(repositoryPath, { "apps/docs/src/app/page.mdx": "# Corrected\n" });
    commit(repositoryPath, "fix(docs): correct home content");
    const result = calculate(repositoryPath, baseline);
    expect(result.safeToProceed).toBe(true);
    expect(result.bump).toBe("minor");
    expect(result.candidateVersion).toBe("0.2.0");
  });

  it("excludes test-only changes and npm release bookkeeping", () => {
    const baseline = repository();
    const repositoryPath = inferRepository(baseline);
    write(repositoryPath, {
      "apps/docs/test/page.test.tsx": "it('test', () => {});",
      "apps/docs/package.json": JSON.stringify({
        name: "@zoblocks/docs",
        version: "0.1.1",
        private: true,
        dependencies: {},
        devDependencies: {},
      }),
      ".changeset/quiet-dogs.md": "---\n'@zoblocks/docs': patch\n---\nrelease notes\n",
      ".website-version/state.json": '{"prepared":"0.1.1"}',
      "packages/unrelated/package.json": JSON.stringify({ name: "@zoblocks/unrelated" }),
    });
    commit(repositoryPath, "chore(release): update package and website bookkeeping");
    const result = calculate(repositoryPath, baseline);
    expect(result.safeToProceed).toBe(true);
    expect(result.bump).toBe("none");
    expect(result.candidateVersion).toBe("0.1.0");
    expect(result.history.classifiedCommits).toBe(0);
  });

  it("blocks a range whose endpoint detector has unresolved workspace imports", () => {
    const baseline = repository();
    const repositoryPath = inferRepository(baseline);
    write(repositoryPath, {
      "apps/docs/src/app/page.tsx":
        'import "@zoblocks/does-not-exist";\nexport default function Page() {}',
    });
    commit(repositoryPath, "feat(docs): add unresolved dependency");
    const result = calculate(repositoryPath, baseline);
    expect(result.safeToProceed).toBe(false);
    expect(result.candidateVersion).toBeUndefined();
    expect(result.diagnostics.join(" ")).toContain("cannot resolve workspace dependency");
  });

  it("rejects a missing revision, an invalid revision and a non-ancestor baseline", () => {
    const baseline = repository();
    const repositoryPath = inferRepository(baseline);
    const missing = calculateWebsiteHistory({
      repositoryPath,
      releasedVersion: "0.1.0",
      baseline: "not-a-revision",
      target: "HEAD",
    });
    expect(missing.safeToProceed).toBe(false);
    expect(missing.diagnostics.join(" ")).toContain("not-a-revision");

    write(repositoryPath, { "apps/docs/src/app/page.mdx": "# Branch A\n" });
    const branchA = commit(repositoryPath, "fix(docs): update page");
    git(repositoryPath, "switch", "-q", "-c", "other", baseline);
    write(repositoryPath, { "apps/docs/src/app/page.mdx": "# Branch B\n" });
    commit(repositoryPath, "fix(docs): different page update");
    const nonAncestor = calculate(repositoryPath, branchA, "HEAD");
    expect(nonAncestor.safeToProceed).toBe(false);
    expect(nonAncestor.diagnostics.join(" ")).toContain("is not an ancestor");
  });

  it("blocks octopus merges as unsupported history structures", () => {
    const baseline = repository();
    const repositoryPath = inferRepository(baseline);
    git(repositoryPath, "switch", "-q", "-c", "feature-one");
    write(repositoryPath, { "apps/docs/src/app/one.mdx": "# One\n" });
    commit(repositoryPath, "feat(docs): add page one");
    git(repositoryPath, "switch", "-q", "main");
    git(repositoryPath, "switch", "-q", "-c", "feature-two", baseline);
    write(repositoryPath, { "apps/docs/src/app/two.mdx": "# Two\n" });
    commit(repositoryPath, "feat(docs): add page two");
    git(repositoryPath, "switch", "-q", "main");
    git(
      repositoryPath,
      "merge",
      "-q",
      "--no-ff",
      "feature-one",
      "feature-two",
      "-m",
      "Merge feature branches",
    );
    const result = calculate(repositoryPath, baseline);
    expect(result.safeToProceed).toBe(false);
    expect(result.candidateVersion).toBeUndefined();
    expect(result.diagnostics.join(" ")).toContain("octopus merge");
  });

  it("rejects shallow repositories instead of calculating over incomplete history", () => {
    const baseline = repository();
    const repositoryPath = inferRepository(baseline);
    const next = commit(repositoryPath, "docs: no-op nonwebsite change");
    writeFileSync(path.join(repositoryPath, ".git/shallow"), baseline + "\n");
    const result = calculate(repositoryPath, baseline, next);
    expect(result.safeToProceed).toBe(false);
    expect(result.diagnostics.join(" ")).toContain("history is shallow");
  });

  it("handles paths containing spaces, tabs and newlines", () => {
    const baseline = repository();
    const repositoryPath = inferRepository(baseline);
    write(repositoryPath, {
      "apps/docs/content/a page\twith\nline.mdx": "# Unusual filename\n",
    });
    commit(repositoryPath, "docs: add oddly named content");
    const result = calculate(repositoryPath, baseline);
    expect(result.safeToProceed).toBe(true);
    expect(result.bump).toBe("patch");
    expect(result.candidateVersion).toBe("0.1.1");
    expect(result.endpointDetection?.files[0]?.paths[0]).toBe(
      "apps/docs/content/a page\twith\nline.mdx",
    );
  });

  it("detects file renames and deletions as website changes", () => {
    const baseline = repository();
    const repositoryPath = inferRepository(baseline);
    renameSync(
      path.join(repositoryPath, "apps/docs/src/app/page.mdx"),
      path.join(repositoryPath, "apps/docs/src/app/renamed page.mdx"),
    );
    commit(repositoryPath, "fix(docs): rename the home page");
    write(repositoryPath, { "apps/docs/src/app/renamed page.mdx": null });
    commit(repositoryPath, "docs: remove obsolete page");
    const result = calculate(repositoryPath, baseline);
    expect(result.safeToProceed).toBe(true);
    expect(result.bump).toBe("patch");
    expect(result.history.relevantCommits).toBe(2);
    expect(result.commits).toHaveLength(2);
    expect(result.commits[0]?.files[0]?.status).toBe("renamed");
    expect(result.commits[1]?.files[0]?.status).toBe("deleted");
  });

  it("includes website-reachable transitive workspace package changes", () => {
    const baseline = repository();
    const repositoryPath = inferRepository(baseline);
    write(repositoryPath, {
      "apps/docs/package.json": JSON.stringify({
        name: "@zoblocks/docs",
        version: "0.1.0",
        dependencies: {},
        devDependencies: {},
      }),
      "apps/docs/src/app/page.tsx": 'import "@zoblocks/direct";\nexport default function Page() {}',
      "packages/direct/package.json": JSON.stringify({
        name: "@zoblocks/direct",
        dependencies: { "@zoblocks/transitive": "workspace:*" },
      }),
      "packages/direct/src/index.ts": 'import "@zoblocks/transitive";',
      "packages/transitive/package.json": JSON.stringify({ name: "@zoblocks/transitive" }),
      "packages/transitive/src/index.ts": "export const value = 1;",
    });
    const baseWithPackages = commit(repositoryPath, "chore: add website package fixture");
    write(repositoryPath, { "packages/transitive/src/index.ts": "export const value = 2;" });
    commit(repositoryPath, "fix(transitive): correct package source");
    const result = calculate(repositoryPath, baseWithPackages);
    expect(result.safeToProceed).toBe(true);
    expect(result.bump).toBe("patch");
    expect(result.commits[0]?.files[0]?.reason).toContain("transitive docs dependency");
  });

  it("ignores uncommitted working-tree changes when analyzing a committed target", () => {
    const baseline = repository();
    const repositoryPath = inferRepository(baseline);
    write(repositoryPath, { "apps/docs/src/app/page.mdx": "# Committed\n" });
    const target = commit(repositoryPath, "fix(docs): update committed page");
    const clean = calculate(repositoryPath, baseline, target);
    write(repositoryPath, { "apps/docs/src/app/page.mdx": "# Uncommitted\n" });
    write(repositoryPath, { "apps/docs/src/app/uncommitted.mdx": "# Not in target\n" });
    const dirty = calculate(repositoryPath, baseline, target);
    expect(dirty.safeToProceed).toBe(clean.safeToProceed);
    expect(dirty.candidateVersion).toBe(clean.candidateVersion);
    expect(dirty.bump).toBe(clean.bump);
    expect(dirty.commits).toEqual(clean.commits);
    expect(dirty.bump).toBe("patch");
  });

  it("is deterministic for repeated calculations from the same released baseline", () => {
    const baseline = repository();
    const repositoryPath = inferRepository(baseline);
    write(repositoryPath, { "apps/docs/src/app/page.mdx": "# Changed\n" });
    commit(repositoryPath, "feat(docs): change committed content");
    const first = calculate(repositoryPath, baseline);
    const second = calculate(repositoryPath, baseline);
    expect(second.safeToProceed).toBe(first.safeToProceed);
    expect(second.candidateVersion).toBe(first.candidateVersion);
    expect(second.bump).toBe(first.bump);
    expect(second.commits).toEqual(first.commits);
  });
});

function inferRepository(commitOid: string): string {
  for (const directory of temporaryRepositories) {
    try {
      if (git(directory, "cat-file", "-e", commitOid + "^{commit}") === "") return directory;
    } catch {
      // Check the next temporary repository.
    }
  }
  throw new Error("Could not find the temporary repository containing " + commitOid);
}
