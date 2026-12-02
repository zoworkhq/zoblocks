import { WEBSITE_PRODUCTION_MUTATIONS_APPROVED } from "./production-lifecycle";

export type CutoverPath = "legacy-docs" | "guarded-docs" | "none";

export interface CutoverContext {
  event: string;
  ref: string;
  gate: "passed" | "blocked" | "skipped" | "unavailable";
  requested: boolean;
}

/** Workflow projection for review/tests. Returning a path never grants mutation authority. */
export function projectDocsCutover(sourceApproved: boolean, context: CutoverContext): CutoverPath {
  if (context.event !== "push" || context.ref !== "refs/heads/main") return "none";
  if (!sourceApproved) return "legacy-docs";
  return context.requested && context.gate === "passed" ? "guarded-docs" : "none";
}

export function currentDocsCutover(context: CutoverContext): CutoverPath {
  return projectDocsCutover(WEBSITE_PRODUCTION_MUTATIONS_APPROVED, context);
}
