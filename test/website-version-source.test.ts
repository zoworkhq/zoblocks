import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  readSiteVersionAtRevision,
  readSiteVersionFile,
  readSiteVersionSource,
  SITE_VERSION_PATH,
  updateSiteVersionFile,
  updateSiteVersionSource,
} from "../scripts/website-version/site-version-source";
import { detectWebsiteChanges } from "../scripts/website-version/detection";

const temporaryRepositories: string[] = [];

function git(repository: string, ...args: string[]): string {
  return execFileSync("git", args, { cwd: repository, encoding: "utf8" }).trim();
}

function fixture(): { repository: string; versionPath: string } {
  const repository = mkdtempSync(path.join(os.tmpdir(), "website-version-source-test-"));
  temporaryRepositories.push(repository);
  git(repository, "init", "-q", "--initial-branch=main");
  git(repository, "config", "user.name", "Website Version Source Test");
  git(repository, "config", "user.email", "website-version-source@example.invalid");
  const versionPath = path.join(repository, SITE_VERSION_PATH);
  mkdirSync(path.dirname(versionPath), { recursive: true });
  writeFileSync(versionPath, 'export const SITE_VERSION = "0.1.0";\n');
  return { repository, versionPath };
}

afterEach(() => {
  for (const repository of temporaryRepositories.splice(0)) {
    const resolved = path.resolve(repository);
    if (
      resolved.startsWith(path.resolve(os.tmpdir()) + path.sep) &&
      path.basename(resolved).startsWith("website-version-source-test-")
    )
      rmSync(resolved, { recursive: true, force: true });
  }
});

describe("website version source", () => {
  it("reads the one exported stable version literal", () => {
    expect(readSiteVersionSource('export const SITE_VERSION = "0.1.0";\n').version).toBe("0.1.0");
  });

  it("updates only the existing literal and preserves unrelated content", () => {
    const source = [
      "// Keep this comment.",
      'export const SITE_VERSION = "0.1.0";',
      "export const unrelated = 7;",
      "",
    ].join("\n");
    const result = updateSiteVersionSource(source, "0.2.0");
    expect(result.changed).toBe(true);
    expect(result.source).toBe(
      [
        "// Keep this comment.",
        'export const SITE_VERSION = "0.2.0";',
        "export const unrelated = 7;",
        "",
      ].join("\n"),
    );
    expect(readSiteVersionSource(result.source).version).toBe("0.2.0");
  });

  it("makes same-version updates no-ops", () => {
    const source = 'export const SITE_VERSION = "0.1.0";\n';
    expect(updateSiteVersionSource(source, "0.1.0")).toEqual({
      source,
      version: "0.1.0",
      changed: false,
    });
    const { repository, versionPath } = fixture();
    const before = readFileSync(versionPath, "utf8");
    expect(updateSiteVersionFile(repository, "0.1.0").changed).toBe(false);
    expect(readFileSync(versionPath, "utf8")).toBe(before);
  });

  it.each([
    ['export const OTHER_VERSION = "0.1.0";', "exactly one SITE_VERSION declaration"],
    [
      'export const SITE_VERSION = "0.1.0";\nexport const SITE_VERSION = "0.2.0";',
      "exactly one SITE_VERSION declaration",
    ],
    ['export let SITE_VERSION = "0.1.0";', "single top-level const"],
    ['export const SITE_VERSION = "0.1.0" + ".1";', "quoted string literal initializer"],
    ['export const SITE_VERSION = "v0.1.0";', "Expected stable SemVer"],
    ["export const SITE_VERSION = ;", "TypeScript parsing failed"],
    [
      'export const SITE_VERSION = "0.1.0";\nexport { SITE_VERSION as ALIAS };',
      "no additional imports or exports",
    ],
  ])("rejects malformed or ambiguous source: %s", (source, diagnostic) => {
    expect(() => readSiteVersionSource(source)).toThrow(diagnostic);
  });

  it("validates update versions using stable SemVer", () => {
    expect(() => updateSiteVersionSource('export const SITE_VERSION = "0.1.0";', "01.2.3")).toThrow(
      "Expected stable SemVer",
    );
  });

  it("reads a version from a committed revision instead of the working tree", () => {
    const { repository, versionPath } = fixture();
    git(repository, "add", "-A");
    git(repository, "commit", "-q", "-m", "chore: record version");
    const revision = git(repository, "rev-parse", "HEAD");
    writeFileSync(versionPath, 'export const SITE_VERSION = "0.2.0";\n');

    const committed = readSiteVersionAtRevision(repository, revision);
    expect(committed).toMatchObject({ version: "0.1.0", commit: revision });
    expect(readSiteVersionFile(repository).version).toBe("0.2.0");
  });

  it("classifies changes to the version source as website-irrelevant", () => {
    const result = detectWebsiteChanges(
      [{ status: "modified", path: SITE_VERSION_PATH }],
      {
        "apps/docs/package.json": JSON.stringify({
          name: "@zoblocks/docs",
          dependencies: {},
          devDependencies: {},
        }),
        [SITE_VERSION_PATH]: 'export const SITE_VERSION = "0.1.0";',
      },
      {
        "apps/docs/package.json": JSON.stringify({
          name: "@zoblocks/docs",
          dependencies: {},
          devDependencies: {},
        }),
        [SITE_VERSION_PATH]: 'export const SITE_VERSION = "0.2.0";',
      },
    );
    expect(result.safeToProceed).toBe(true);
    expect(result.hasRelevant).toBe(false);
    expect(result.hasUnresolved).toBe(false);
    expect(result.files[0]?.classification).toBe("irrelevant");
  });
});
