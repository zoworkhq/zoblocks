import { describe, expect, it } from "vitest";
import {
  classifyWebsiteCommit,
  type WebsiteCommitRecord,
  type WebsiteBump,
} from "../scripts/website-version/classification";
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

const websiteChange = () => detectPaths(["apps/docs/src/app/page.tsx"]);
const testOnlyChange = () => detectPaths(["apps/docs/test/page.test.tsx"]);

function record(message: string, detection = websiteChange()): WebsiteCommitRecord {
  return { commit: "abc123", message, detection };
}

function unresolvedDetection(hasRelevant = false): DetectionResult {
  return {
    classification: hasRelevant ? "relevant" : "indeterminate",
    hasRelevant,
    hasIrrelevant: false,
    hasUnresolved: true,
    safeToProceed: false,
    files: [],
    relevantPackages: [],
    diagnostics: ["baseline lockfile snapshot is unresolved."],
  };
}

describe("classifyWebsiteCommit", () => {
  it.each([
    ["feat: add a component page", "minor"],
    ["fix(docs): correct the page heading", "patch"],
  ] as const)("supports scoped and unscoped headers: %s", (message, bump) => {
    const result = classifyWebsiteCommit(record(message));
    expect(result.disposition).toBe("contributes");
    expect(result.bump).toBe(bump);
  });

  it.each([
    ["feat", "minor"],
    ["fix", "patch"],
    ["docs", "patch"],
    ["style", "patch"],
    ["perf", "patch"],
    ["refactor", "patch"],
    ["revert", "patch"],
    ["chore", "patch"],
    ["build", "patch"],
    ["ci", "patch"],
  ] as const)("maps website-relevant %s commits to %s", (type, bump) => {
    const result = classifyWebsiteCommit(record(type + "(docs): update website output"));
    expect(result.disposition).toBe("contributes");
    expect(result.bump).toBe(bump satisfies WebsiteBump);
  });

  it.each([
    "feat!: remove the old page",
    "fix(docs)!: remove a documented prop",
    "docs: change the public example\n\nBREAKING CHANGE: the old example API is removed",
    "style(docs): replace a public class name\n\nBREAKING-CHANGE: consumers must update selectors",
  ])("classifies breaking notation or footer as major: %s", (message) => {
    const result = classifyWebsiteCommit(record(message));
    expect(result.disposition).toBe("contributes");
    expect(result.breaking).toBe(true);
    expect(result.bump).toBe("major");
  });

  it("retains the detector's per-file findings in the commit result", () => {
    const detection = detectPaths(["apps/docs/src/app/page.tsx", ".changeset/website.md"]);
    const result = classifyWebsiteCommit(record("feat(docs): update the page", detection));
    expect(result.files).toHaveLength(2);
    expect(result.files.map((file) => file.classification)).toEqual(["relevant", "irrelevant"]);
  });

  it("does not treat an ordinary body mention as a breaking footer", () => {
    const result = classifyWebsiteCommit(
      record("fix(docs): clarify the warning\n\nThe phrase BREAKING CHANGE is discussed here."),
    );
    expect(result.bump).toBe("patch");
  });

  it.each(["Refresh the docs", "Feat(docs): uppercase type", "feat(docs):"])(
    "blocks malformed relevant messages with an actionable diagnostic: %s",
    (message) => {
      const result = classifyWebsiteCommit(record(message));
      expect(result.disposition).toBe("blocking");
      expect(result.diagnostics.join(" ")).toContain("valid Conventional Commit header");
    },
  );

  it("blocks unknown relevant types with supported types in the diagnostic", () => {
    const result = classifyWebsiteCommit(record("security(docs): tighten examples"));
    expect(result.disposition).toBe("blocking");
    expect(result.diagnostics.join(" ")).toContain("unsupported website commit type");
    expect(result.diagnostics.join(" ")).toContain("feat");
  });

  it("excludes irrelevant feature and breaking commits before message classification", () => {
    const result = classifyWebsiteCommit(
      record("feat!(npm): update package metadata", testOnlyChange()),
    );
    expect(result.disposition).toBe("excluded");
    expect(result.bump).toBe("none");
    expect(result.diagnostics).toEqual([]);
  });

  it("excludes test-only changes even when their commit type is test", () => {
    const result = classifyWebsiteCommit(
      record("test(docs): add a detector fixture", testOnlyChange()),
    );
    expect(result.disposition).toBe("excluded");
    expect(result.bump).toBe("none");
  });

  it("blocks a test-prefixed commit when the detector confirms website output changes", () => {
    const result = classifyWebsiteCommit(record("test(docs): adjust the page copy"));
    expect(result.disposition).toBe("blocking");
    expect(result.diagnostics.join(" ")).toContain("test-prefixed");
  });

  it("blocks unresolved detector results and preserves the proposed bump when relevance is confirmed", () => {
    const result = classifyWebsiteCommit(
      record("feat(docs): update the page", unresolvedDetection(true)),
    );
    expect(result.disposition).toBe("blocking");
    expect(result.bump).toBe("minor");
    expect(result.diagnostics.join(" ")).toContain("lockfile snapshot is unresolved");
  });

  it("blocks unresolved results even when no website relevance is confirmed", () => {
    const result = classifyWebsiteCommit(
      record("feat(docs): update the page", unresolvedDetection()),
    );
    expect(result.disposition).toBe("blocking");
    expect(result.bump).toBeUndefined();
  });
});
