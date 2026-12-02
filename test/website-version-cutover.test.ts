import { expect, it } from "vitest";
import {
  currentDocsCutover,
  projectDocsCutover,
} from "../scripts/website-version/production-cutover";
import { planAuthoritativeSynchronization } from "../scripts/website-version/production-lifecycle";
import { analyzeWorkflowChange } from "../scripts/website-version/workflows";

const context = { event: "push", ref: "refs/heads/main", gate: "passed", requested: true } as const;
it("keeps legacy and guarded production mutually exclusive and fails closed after cutover", () => {
  expect(currentDocsCutover(context)).toBe("legacy-docs");
  expect(projectDocsCutover(true, context)).toBe("guarded-docs");
  for (const gate of ["blocked", "skipped", "unavailable"] as const) {
    expect(projectDocsCutover(true, { ...context, gate })).toBe("none");
    expect(projectDocsCutover(false, { ...context, gate })).toBe("legacy-docs");
  }
  expect(projectDocsCutover(true, { ...context, requested: false })).toBe("none");
  expect(currentDocsCutover({ ...context, event: "pull_request" })).toBe("none");
  expect(currentDocsCutover({ ...context, ref: "refs/heads/dev" })).toBe("none");
});

it("includes a renamed or replacement production job in the website workflow projection", () => {
  const path = ".github/workflows/ci.yml";
  const legacy = `on: push
jobs:
  deploy-docs:
    steps:
      - run: vercel deploy --prod
`;
  const replacement = `on: push
jobs:
  promote-docs-next:
    env:
      WEBSITE_PRODUCTION_JOB: docs
    steps:
      - run: pnpm website:promote
`;
  expect(
    analyzeWorkflowChange(path, { [path]: legacy }, { [path]: replacement })?.classification,
  ).toBe("relevant");
  expect(
    analyzeWorkflowChange(
      path,
      { [path]: replacement },
      {
        [path]: replacement.replace("website:promote", "website:recover"),
      },
    )?.classification,
  ).toBe("relevant");
});

it("fails closed on incomplete, forked, orphaned, stale, duplicate or conflicting sync state", () => {
  const boundary = { tag: "website-v0.1.0", version: "0.1.0", commit: "release-sha" };
  const head = "website-sync/" + boundary.commit;
  const initial = {
    complete: true,
    repositoryId: 8,
    dev: "dev",
    main: "main",
    requests: [],
    mergeability: "clean",
  } as const;
  const ancestor = (a: string, b: string) => a === b || (a === boundary.commit && b === "main");
  const plan = (overrides: Partial<Parameters<typeof planAuthoritativeSynchronization>[1]> = {}) =>
    planAuthoritativeSynchronization(boundary, { ...initial, ...overrides }, 8, "dev", ancestor);
  const branch = { name: head, commit: boundary.commit };
  const request = { base: "dev", head, commit: boundary.commit, headRepositoryId: 8 };
  expect(plan().status).toBe("open-review");
  expect(plan({ branch, requests: [request] }).status).toBe("reuse-review");
  for (const scenario of [
    { complete: false },
    { dev: "advanced" },
    { mergeability: "conflict" },
    { mergeability: "unknown" },
    { branch },
    { branch, requests: [request, request] },
    { branch, requests: [{ ...request, headRepositoryId: 9 }] },
  ] as const)
    expect(plan(scenario).status).toBe("blocked");
});
