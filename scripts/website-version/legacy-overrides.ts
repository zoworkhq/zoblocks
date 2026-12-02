import type { WebsiteBump } from "./classification";

export type LegacyWebsiteOverride = {
  commit: string;
  bump: Exclude<WebsiteBump, "none">;
  reason: string;
};

export const LEGACY_WEBSITE_OVERRIDES = [
  {
    commit: "c32f7316393dbdecc6777e034f6dd375d7b0ce1f",
    bump: "patch",
    reason: "Next.js security and website runtime dependency fixes.",
  },
  {
    commit: "2fd0bcbe117734012c6e844aef6c65b489b72b73",
    bump: "patch",
    reason: "Copilot preview registry and hosted-demo link integration during merge resolution.",
  },
  {
    commit: "379cba3a08d5a2e9b4151211bfda05036c379961",
    bump: "patch",
    reason:
      "ChartAccordion and Trend Indicator documentation preview integration during merge resolution.",
  },
  {
    commit: "f05e15af2610c063ce5e2e6486f401f85caa4369",
    bump: "patch",
    reason:
      "ChartAccordion documentation preview and generated catalog integration during merge resolution.",
  },
  {
    commit: "bb02b69b84c84230c9ba97420ca590f5a9f49764",
    bump: "patch",
    reason:
      "Clinical Note and Safety Plan documentation preview integration during merge resolution.",
  },
] as const satisfies readonly LegacyWebsiteOverride[];

const FULL_COMMIT_SHA = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;
const VALID_BUMPS = new Set<WebsiteBump>(["patch", "minor", "major"]);
const ALLOWED_KEYS = new Set(["commit", "bump", "reason"]);

export function createLegacyWebsiteOverrideIndex(
  entries: readonly unknown[],
): ReadonlyMap<string, LegacyWebsiteOverride> {
  const index = new Map<string, LegacyWebsiteOverride>();

  for (const entry of entries) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry))
      throw new Error("Legacy website overrides must be plain objects.");

    const value = entry as Record<string, unknown>;
    const keys = Object.keys(value);
    if (keys.some((key) => !ALLOWED_KEYS.has(key)))
      throw new Error("Legacy website overrides must contain only commit, bump, and reason.");
    if (!keys.includes("reason"))
      throw new Error(
        'Legacy website override "' + String(value.commit ?? "") + '" requires a non-empty reason.',
      );
    if (!keys.includes("commit") || !keys.includes("bump") || keys.length !== ALLOWED_KEYS.size)
      throw new Error("Legacy website overrides must contain commit, bump, and reason.");
    if (typeof value.commit !== "string" || !FULL_COMMIT_SHA.test(value.commit))
      throw new Error("Legacy website override commits must use a complete lowercase Git SHA.");
    if (typeof value.bump !== "string" || !VALID_BUMPS.has(value.bump as WebsiteBump))
      throw new Error(
        'Legacy website override "' + value.commit + '": bump must be patch, minor, or major.',
      );
    if (typeof value.reason !== "string" || value.reason.trim().length === 0)
      throw new Error(
        'Legacy website override "' + value.commit + '" requires a non-empty reason.',
      );
    if (index.has(value.commit))
      throw new Error('Duplicate legacy website override for commit "' + value.commit + '".');

    index.set(value.commit, {
      commit: value.commit,
      bump: value.bump as LegacyWebsiteOverride["bump"],
      reason: value.reason.trim(),
    });
  }

  return index;
}

const LEGACY_WEBSITE_OVERRIDE_INDEX = createLegacyWebsiteOverrideIndex(LEGACY_WEBSITE_OVERRIDES);

export function getLegacyWebsiteOverride(commit: string): LegacyWebsiteOverride | undefined {
  return LEGACY_WEBSITE_OVERRIDE_INDEX.get(commit);
}
