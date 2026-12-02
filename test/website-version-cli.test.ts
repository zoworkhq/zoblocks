import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

const temporaryRepositories: string[] = [];
const cliPath = path.resolve(process.cwd(), "scripts/website-version/cli.ts");
const tsxPath = path.resolve(process.cwd(), "node_modules/tsx/dist/cli.mjs");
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

function write(repository: string, relativePath: string, contents: string): void {
  const filePath = path.join(repository, relativePath);
  mkdirSync(path.dirname(filePath), { recursive: true });
  writeFileSync(filePath, contents);
}

function commit(repository: string, message: string): string {
  git(repository, "add", "-A");
  git(repository, "commit", "-q", "--allow-empty", "-m", message);
  return git(repository, "rev-parse", "HEAD");
}

function fixture(): { repository: string; baseline: string } {
  const repository = mkdtempSync(path.join(os.tmpdir(), "website-version-cli-test-"));
  temporaryRepositories.push(repository);
  git(repository, "init", "-q", "--initial-branch=main");
  git(repository, "config", "user.name", "Website Version CLI Test");
  git(repository, "config", "user.email", "website-version-cli@example.invalid");
  write(repository, "package.json", JSON.stringify({ name: "fixture", private: true }));
  write(repository, "apps/docs/package.json", docsManifest);
  write(repository, "apps/docs/src/app/page.mdx", "# Home\n");
  write(repository, "apps/docs/src/lib/site-version.ts", 'export const SITE_VERSION = "0.1.0";\n');
  return { repository, baseline: commit(repository, "chore: create CLI test baseline") };
}

function cli(repository: string, ...args: string[]) {
  return spawnSync(process.execPath, [tsxPath, cliPath, ...args], {
    cwd: repository,
    encoding: "utf8",
    maxBuffer: 8 * 1024 * 1024,
  });
}

function parseJson(result: ReturnType<typeof cli>): Record<string, unknown> {
  expect(result.stdout).not.toBe("");
  return JSON.parse(result.stdout) as Record<string, unknown>;
}

afterEach(() => {
  for (const repository of temporaryRepositories.splice(0)) {
    const resolved = path.resolve(repository);
    if (
      resolved.startsWith(path.resolve(os.tmpdir()) + path.sep) &&
      path.basename(resolved).startsWith("website-version-cli-test-")
    )
      rmSync(resolved, { recursive: true, force: true });
  }
});

describe("website version CLI", () => {
  it("shows clear help", () => {
    const result = cli(process.cwd(), "--help");
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("--released-version");
    expect(result.stdout).toContain("--read-version");
    expect(result.stdout).toContain("--set-version");
  });

  it.each([
    [[], "requires --released-version"],
    [["--released-version", "0.1.0", "--baseline", "abc"], "requires --released-version"],
    [
      ["--released-version", "0.1.0", "--baseline", "abc", "--target", "HEAD", "--unknown"],
      "Unknown option",
    ],
    [
      ["--released-version", "0.1.0", "--baseline", "abc", "--target", "HEAD", "--format", "yaml"],
      "--format must be",
    ],
    [
      ["--released-version", "0.1.0", "--baseline", "abc", "--target", "HEAD", "--target", "HEAD"],
      "specified more than once",
    ],
  ])("rejects missing or invalid arguments: %s", (args, expected) => {
    const result = cli(process.cwd(), ...args);
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain(expected);
  });

  it("calculates committed history as machine-readable JSON with exact SHAs", () => {
    const { repository, baseline } = fixture();
    write(repository, "apps/docs/src/app/new/page.mdx", "# New page\n");
    const target = commit(repository, "feat(docs): add a page");

    const result = cli(
      os.tmpdir(),
      "--released-version=0.1.0",
      "--baseline",
      baseline,
      "--target",
      target,
      "--repository",
      repository,
      "--format",
      "json",
    );

    expect(result.status).toBe(0);
    expect(result.stderr).toBe("");
    const report = parseJson(result);
    expect(report.safeToProceed).toBe(true);
    expect(report.releasedVersion).toBe("0.1.0");
    expect(report.candidateVersion).toBe("0.2.0");
    expect(report.bump).toBe("minor");
    expect((report.baseline as Record<string, unknown>)["sha"]).toBe(baseline);
    expect((report.target as Record<string, unknown>)["sha"]).toBe(target);
    expect(report.repository).toBe(path.resolve(repository));
    expect((report.classificationStatistics as Record<string, unknown>)["commitsInspected"]).toBe(
      1,
    );
    expect(
      (
        (report.classificationStatistics as Record<string, unknown>)["dispositions"] as Record<
          string,
          unknown
        >
      )["contributing"],
    ).toBe(1);
    expect(report.legacyOverrides).toEqual([]);
    expect((report.commits as Array<Record<string, unknown>>)[0]?.["commit"]).toBe(target);
    expect(report.executionMs).toBeUndefined();
  });

  it("prints clear human-readable calculation results", () => {
    const { repository, baseline } = fixture();
    write(repository, "apps/docs/src/app/page.mdx", "# Fixed copy\n");
    const target = commit(repository, "fix(docs): correct copy");

    const result = cli(
      repository,
      "--released-version",
      "0.1.0",
      "--baseline",
      baseline,
      "--target",
      target,
      "--format",
      "human",
    );

    expect(result.status).toBe(0);
    expect(result.stdout).toContain("Safety: safe");
    expect(result.stdout).toContain("Candidate: 0.1.1");
    expect(result.stdout).toContain("Resolved baseline SHA: " + baseline);
    expect(result.stdout).toContain("contributing bumps:");
  });

  it("blocks unsafe calculations with a nonzero exit and no candidate", () => {
    const { repository, baseline } = fixture();
    write(repository, "apps/docs/src/app/page.mdx", "# Changed\n");
    const target = commit(repository, "Update the docs page");

    const result = cli(
      repository,
      "--released-version",
      "0.1.0",
      "--baseline",
      baseline,
      "--target",
      target,
      "--format",
      "json",
    );

    expect(result.status).toBe(2);
    const report = parseJson(result);
    expect(report.safeToProceed).toBe(false);
    expect(report.candidateVersion).toBeNull();
    expect(
      (
        (report.classificationStatistics as Record<string, unknown>)["dispositions"] as Record<
          string,
          unknown
        >
      )["blocking"],
    ).toBe(1);
    expect((report.diagnostics as string[]).join(" ")).toContain(
      "no valid Conventional Commit header",
    );
  });

  it("keeps repeated calculations deterministic and ignores dirty working-tree changes", () => {
    const { repository, baseline } = fixture();
    write(repository, "apps/docs/src/app/new/page.mdx", "# New page\n");
    const target = commit(repository, "feat(docs): add a page");
    const args = [
      "--released-version",
      "0.1.0",
      "--baseline",
      baseline,
      "--target",
      target,
      "--repository",
      repository,
      "--format",
      "json",
    ];
    const first = cli(os.tmpdir(), ...args);
    write(repository, "apps/docs/src/app/page.mdx", "# Uncommitted change\n");
    const second = cli(os.tmpdir(), ...args);

    expect(first.status).toBe(0);
    expect(second.status).toBe(0);
    expect(second.stdout).toBe(first.stdout);
  });

  it("reads and explicitly updates the source through dedicated operations", () => {
    const { repository } = fixture();
    const read = cli(repository, "--read-version", "--format", "json");
    expect(read.status).toBe(0);
    expect(parseJson(read)).toMatchObject({ operation: "read-version", version: "0.1.0" });

    const updated = cli(repository, "--set-version", "0.2.0", "--format", "json");
    expect(updated.status).toBe(0);
    expect(parseJson(updated)).toMatchObject({
      operation: "update-version",
      version: "0.2.0",
      changed: true,
    });
    expect(cli(repository, "--read-version").stdout).toContain("0.2.0");

    const invalid = cli(repository, "--set-version", "v0.2.0");
    expect(invalid.status).not.toBe(0);
    expect(invalid.stderr).toContain("Invalid stable website version");
  });
});
