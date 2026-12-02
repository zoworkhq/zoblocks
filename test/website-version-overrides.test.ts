import { describe, expect, it } from "vitest";
import {
  createLegacyWebsiteOverrideIndex,
  getLegacyWebsiteOverride,
  LEGACY_WEBSITE_OVERRIDES,
} from "../scripts/website-version/legacy-overrides";
import {
  classifyWebsiteCommit,
  type WebsiteCommitRecord,
} from "../scripts/website-version/classification";
import { calculateWebsiteVersion } from "../scripts/website-version/calculation";
import type { DetectionResult } from "../scripts/website-version/detection";

const relevant: DetectionResult = {
  classification: "relevant",
  hasRelevant: true,
  hasIrrelevant: false,
  hasUnresolved: false,
  safeToProceed: true,
  files: [],
  relevantPackages: [],
  diagnostics: [],
};
const irrelevant: DetectionResult = {
  classification: "irrelevant",
  hasRelevant: false,
  hasIrrelevant: true,
  hasUnresolved: false,
  safeToProceed: true,
  files: [],
  relevantPackages: [],
  diagnostics: [],
};
const unsafe: DetectionResult = {
  classification: "relevant",
  hasRelevant: true,
  hasIrrelevant: false,
  hasUnresolved: true,
  safeToProceed: false,
  files: [],
  relevantPackages: [],
  diagnostics: ["lockfile dependency could not be resolved"],
};

function record(
  commit: string,
  message: string,
  detection: DetectionResult = relevant,
): WebsiteCommitRecord {
  return { commit, message, detection };
}

describe("legacy website version overrides", () => {
  it("contains and applies the five reviewed classifications by exact full SHA", () => {
    expect(LEGACY_WEBSITE_OVERRIDES).toHaveLength(5);
    for (const override of LEGACY_WEBSITE_OVERRIDES) {
      const result = classifyWebsiteCommit(
        record(override.commit, "Merge reviewed website change"),
      );
      expect(result.disposition).toBe("contributes");
      expect(result.bump).toBe("patch");
      expect(result.diagnostics.join(" ")).toContain(override.reason);
    }
  });

  it("leaves unrecognized and partial-SHA commits blocked", () => {
    const fullSha = LEGACY_WEBSITE_OVERRIDES[0].commit;
    for (const sha of ["f".repeat(40), fullSha.slice(0, 12)]) {
      const result = classifyWebsiteCommit(record(sha, "Merge reviewed website change"));
      expect(result.disposition).toBe("blocking");
      expect(result.diagnostics.join(" ")).toContain("valid Conventional Commit header");
    }
  });

  it("rejects duplicate entries", () => {
    const entry = { commit: "a".repeat(40), bump: "patch", reason: "Reviewed." };
    expect(() => createLegacyWebsiteOverrideIndex([entry, entry])).toThrow("Duplicate");
  });

  it.each([
    [{ commit: "abc123", bump: "patch", reason: "Reviewed." }, "complete lowercase Git SHA"],
    [{ commit: "a".repeat(40), bump: "none", reason: "Reviewed." }, "bump must be"],
    [{ commit: "a".repeat(40), bump: "patch", reason: " " }, "requires a non-empty reason"],
    [{ commit: "a".repeat(40), bump: "patch" }, "requires a non-empty reason"],
    [
      { commit: "a".repeat(40), bump: "patch", reason: "Reviewed.", extra: true },
      "only commit, bump, and reason",
    ],
  ] as const)("rejects malformed override entries", (entry, diagnostic) => {
    expect(() => createLegacyWebsiteOverrideIndex([entry])).toThrow(diagnostic);
  });

  it("does not override unsafe detector findings", () => {
    const result = classifyWebsiteCommit(
      record(LEGACY_WEBSITE_OVERRIDES[0].commit, "Merge reviewed website change", unsafe),
    );
    expect(result.disposition).toBe("blocking");
    expect(result.diagnostics.join(" ")).toContain("lockfile dependency could not be resolved");
    expect(result.diagnostics.join(" ")).not.toContain("Applied reviewed legacy");
  });

  it("does not make an irrelevant commit contribute", () => {
    const result = classifyWebsiteCommit(
      record(LEGACY_WEBSITE_OVERRIDES[0].commit, "Merge reviewed website change", irrelevant),
    );
    expect(result.disposition).toBe("excluded");
    expect(result.bump).toBe("none");
    expect(result.diagnostics).toEqual([]);
  });

  it("keeps valid Conventional Commit classifications ahead of overrides", () => {
    const result = classifyWebsiteCommit(
      record(LEGACY_WEBSITE_OVERRIDES[0].commit, "feat(docs): add a website capability"),
    );
    expect(result.disposition).toBe("contributes");
    expect(result.bump).toBe("minor");
    expect(result.diagnostics).toEqual([]);
    expect(result.reason).toContain("classified as minor");
  });

  it("includes the approved reason in calculation diagnostics", () => {
    const override = LEGACY_WEBSITE_OVERRIDES[0];
    const result = calculateWebsiteVersion("0.1.0", [
      record(override.commit, "Merge reviewed website change"),
    ]);
    expect(result.safeToProceed).toBe(true);
    expect(result.candidateVersion).toBe("0.1.1");
    expect(result.diagnostics.join(" ")).toContain(override.reason);
    expect(getLegacyWebsiteOverride(override.commit)?.bump).toBe("patch");
  });

  it("does not activate configured overrides unless their commits are in the supplied release range", () => {
    const result = calculateWebsiteVersion("0.1.0", [
      record("f".repeat(40), "fix(docs): update a page"),
    ]);
    expect(result.safeToProceed).toBe(true);
    expect(result.candidateVersion).toBe("0.1.1");
    expect(result.diagnostics).toEqual([]);
  });
});
