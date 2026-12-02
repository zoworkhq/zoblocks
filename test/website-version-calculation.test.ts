import { describe, expect, it } from "vitest";
import {
  calculateWebsiteVersion,
  applyWebsiteVersionBump,
} from "../scripts/website-version/calculation";
import type { WebsiteCommitRecord } from "../scripts/website-version/classification";
import { detectWebsiteChanges, type DetectionResult } from "../scripts/website-version/detection";

const docsManifest = JSON.stringify({
  name: "@zoblocks/docs",
  version: "0.1.0",
  dependencies: {},
  devDependencies: {},
});

function detectPaths(paths: string[]): DetectionResult {
  const baseline: Record<string, string> = { "apps/docs/package.json": docsManifest };
  for (const path of paths) baseline[path] = "before";
  const current = { ...baseline };
  for (const path of paths) current[path] = "after";
  return detectWebsiteChanges(
    paths.map((path) => ({ status: "modified", path })),
    baseline,
    current,
  );
}

const relevant = () => detectPaths(["apps/docs/src/app/page.tsx"]);
const irrelevant = () => detectPaths(["packages/unrelated/src/index.ts"]);

function record(commit: string, message: string, detection = relevant()): WebsiteCommitRecord {
  return { commit, message, detection };
}

function unresolvedDetection(): DetectionResult {
  return {
    classification: "indeterminate",
    hasRelevant: false,
    hasIrrelevant: false,
    hasUnresolved: true,
    safeToProceed: false,
    files: [],
    relevantPackages: [],
    diagnostics: ["pnpm lockfile graph is unresolved."],
  };
}

describe("applyWebsiteVersionBump", () => {
  it.each([
    ["0.1.0", "none", "0.1.0"],
    ["0.1.0", "patch", "0.1.1"],
    ["0.1.0", "minor", "0.2.0"],
    ["0.1.0", "major", "1.0.0"],
    ["1.4.9", "patch", "1.4.10"],
    ["1.4.9", "minor", "1.5.0"],
    ["1.4.9", "major", "2.0.0"],
  ] as const)("calculates %s + %s = %s", (version, bump, expected) => {
    expect(applyWebsiteVersionBump(version, bump)).toBe(expected);
  });

  it.each(["v0.1.0", "01.2.3", "0.1", "0.1.0-beta.1", "1.2.3+build.4", " 0.1.0"])(
    "rejects unsupported version format %s",
    (version) => {
      expect(() => applyWebsiteVersionBump(version, "patch")).toThrow(
        "Expected stable SemVer major.minor.patch",
      );
    },
  );

  it("handles numeric components larger than JavaScript's safe integer range", () => {
    expect(applyWebsiteVersionBump("9007199254740992.0.9", "patch")).toBe("9007199254740992.0.10");
  });
});

describe("calculateWebsiteVersion", () => {
  it("uses the highest bump once across all website-relevant commits", () => {
    const result = calculateWebsiteVersion("0.1.0", [
      record("fix1", "fix(docs): patch copy"),
      record("feat1", "feat(docs): add a page"),
      record("fix2", "fix(tabs): correct an example"),
      record("npm1", "feat(tokens): update package release", irrelevant()),
    ]);
    expect(result.safeToProceed).toBe(true);
    expect(result.bump).toBe("minor");
    expect(result.candidateVersion).toBe("0.2.0");
    expect(result.commits.map((commit) => commit.disposition)).toEqual([
      "contributes",
      "contributes",
      "contributes",
      "excluded",
    ]);
  });

  it("repeats from the released baseline rather than incrementing a previous candidate", () => {
    const changes = [record("feat1", "feat(docs): add a page")];
    const first = calculateWebsiteVersion("0.1.0", changes);
    const second = calculateWebsiteVersion("0.1.0", changes);
    expect(first).toEqual(second);
    expect(second.candidateVersion).toBe("0.2.0");
  });

  it("returns the released version for empty changes", () => {
    const result = calculateWebsiteVersion("0.1.0", []);
    expect(result.safeToProceed).toBe(true);
    expect(result.bump).toBe("none");
    expect(result.candidateVersion).toBe("0.1.0");
  });

  it("withholds the candidate when any detector result is unresolved", () => {
    const result = calculateWebsiteVersion("0.1.0", [
      record("feat1", "feat(docs): add a page"),
      record("unknown1", "fix(docs): inspect lockfile", unresolvedDetection()),
    ]);
    expect(result.safeToProceed).toBe(false);
    expect(result.bump).toBe("minor");
    expect(result.candidateVersion).toBeUndefined();
    expect(result.diagnostics.join(" ")).toContain("pnpm lockfile graph is unresolved");
  });

  it("withholds the candidate for an invalid released version", () => {
    const result = calculateWebsiteVersion("0.1.0-rc.1", [record("fix1", "fix(docs): patch copy")]);
    expect(result.safeToProceed).toBe(false);
    expect(result.candidateVersion).toBeUndefined();
    expect(result.diagnostics.join(" ")).toContain("stable SemVer major.minor.patch");
  });

  it("excludes website-version and npm Changesets bookkeeping", () => {
    const detection = detectPaths([
      "scripts/website-version/calculation.ts",
      "scripts/website-version/legacy-overrides.ts",
      ".website-version/state.json",
      ".changeset/website-release.md",
    ]);
    expect(detection.hasRelevant).toBe(false);
    const result = calculateWebsiteVersion("0.1.0", [
      record("bookkeeping", "feat(docs): prepare website metadata", detection),
    ]);
    expect(result.bump).toBe("none");
    expect(result.candidateVersion).toBe("0.1.0");
    expect(result.commits[0]?.disposition).toBe("excluded");
  });

  it("allows one commit to independently affect website versioning and Changesets bookkeeping", () => {
    const detection = detectPaths(["apps/docs/src/app/page.tsx", ".changeset/website-release.md"]);
    expect(detection.hasRelevant).toBe(true);
    expect(detection.hasIrrelevant).toBe(true);
    const result = calculateWebsiteVersion("0.1.0", [
      record("both", "feat(docs): add a page and npm changeset", detection),
    ]);
    expect(result.bump).toBe("minor");
    expect(result.candidateVersion).toBe("0.2.0");
  });
});
