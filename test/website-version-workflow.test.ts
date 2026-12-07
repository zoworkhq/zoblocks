import { readFileSync } from "node:fs";
import path from "node:path";
import { parseDocument } from "yaml";
import { describe, expect, it } from "vitest";

const workflowPath = path.resolve(".github/workflows/ci.yml");
const source = readFileSync(workflowPath, "utf8");
const document = parseDocument(source, { uniqueKeys: true });
interface WorkflowStep {
  uses?: string;
  with?: Record<string, unknown>;
  env?: Record<string, string>;
  run?: string;
}

interface WorkflowJob {
  needs?: string[];
  "continue-on-error"?: boolean;
  if?: string;
  permissions?: Record<string, string>;
  outputs?: Record<string, string>;
  steps?: WorkflowStep[];
  concurrency?: { group: string; "cancel-in-progress": boolean };
}

const workflow = document.toJS() as {
  on: { push: { branches: string[] } };
  jobs: Record<string, WorkflowJob>;
};

describe("website version CI workflow", () => {
  it("parses as valid YAML", () => {
    expect(document.errors).toEqual([]);
  });

  it("pauses planning and preserves the dev-push gate for reactivation", () => {
    const plan = workflow.jobs["website-version-plan"]!;
    expect(plan.needs).toEqual(["gates"]);
    expect(plan.outputs?.status).toBeDefined();
    expect(plan.if).toContain("github.event_name == 'push'");
    expect(plan.if).toContain("github.ref == 'refs/heads/dev'");
    expect(plan.if).toMatch(/&& false$/);
    expect(plan.permissions).toEqual({ contents: "read" });
    const checkout = plan.steps?.find((step: WorkflowStep) =>
      step.uses?.startsWith("actions/checkout@"),
    );
    expect(checkout?.with).toMatchObject({ "fetch-depth": 0, "fetch-tags": true });
  });

  it("keeps remote writes behind the disabled Phase 4D provenance gate", () => {
    const remote = workflow.jobs["website-version-remote"]!;
    expect(remote.needs).toEqual(["gates", "website-version-plan"]);
    expect(remote.if).toContain("github.event_name == 'push'");
    expect(remote.if).toContain("github.ref == 'refs/heads/dev'");
    expect(remote.if).toContain("vars.WEBSITE_VERSION_REMOTE_MUTATIONS == 'enabled'");
    expect(remote.if).toContain("&& false");
    expect(remote.permissions).toEqual({ contents: "write", "pull-requests": "write" });
    expect(remote.concurrency).toEqual({
      group: "website-version-preparation",
      "cancel-in-progress": false,
    });
    expect(remote.concurrency?.group).not.toBe(workflow.jobs.version!.concurrency?.group);
  });

  it("keeps blocked planning diagnostic-only before activation and failing when activation is requested", () => {
    const plan = workflow.jobs["website-version-plan"]!;
    const planStep = plan.steps?.find((step: WorkflowStep) =>
      step.run?.includes("prepare.ts plan"),
    );
    expect(planStep?.env?.WEBSITE_VERSION_REMOTE_MUTATIONS).toBe(
      "${{ vars.WEBSITE_VERSION_REMOTE_MUTATIONS }}",
    );
    expect(planStep?.run).toContain('if [[ "$WEBSITE_VERSION_REMOTE_MUTATIONS" == "enabled" ]]');
    expect(planStep?.run).toContain("::error::Website version preparation is blocked");
    expect(planStep?.run).toContain("::warning::Website version preparation is blocked");
    expect(planStep?.run).toContain("exit 1");
    expect(planStep?.run).toContain("exit 0");
    expect(planStep?.run).toContain('if [[ "$action" == "current" ]]');
    expect(planStep?.run).toContain("No website version change is needed");
    expect(planStep?.run).toContain(
      "Remote website version mutations are disabled in version-controlled code",
    );
  });

  it("pauses read-only promotion diagnostics and preserves the deployment gate", () => {
    const job = workflow.jobs["website-promotion-diagnostics"]!;
    expect(job["continue-on-error"]).toBe(true);
    expect(job.permissions).toEqual({ contents: "read" });
    expect(job.if).toContain("github.event.pull_request.base.ref == 'main'");
    expect(job.if).toContain("github.ref == 'refs/heads/main'");
    expect(job.if).toMatch(/&& false$/);
    expect(job.steps?.[0]?.with).toMatchObject({
      ref: "${{ github.sha }}",
      "fetch-depth": 0,
      "fetch-tags": true,
      "persist-credentials": false,
    });
    expect(job.steps?.at(-1)?.run).toContain('validate-production.ts --target "$GITHUB_SHA"');
    expect(JSON.stringify(job)).not.toMatch(/secrets\.|vercel-deploy|reconcile/);
    const deploy = workflow.jobs["deploy-docs"]!;
    expect(deploy.needs).toEqual(["gates"]);
    expect(
      deploy.steps?.find((step) => step.uses === "./.github/actions/vercel-deploy"),
    ).toMatchObject({
      with: { production: "true" },
      env: { WEBSITE_BUILD_SHA: "${{ github.sha }}" },
    });
  });

  it("rechecks the planned target, consumes the fingerprint, and does not add CI skip markers", () => {
    expect(source).toContain("--expected-fingerprint");
    expect(source).toContain("EXPECTED_FINGERPRINT");
    expect(source).toContain("needs.website-version-plan.outputs.status ==");
    expect(source).toContain("Website version preparation is blocked");
    expect(source).toContain("fetch-depth: 0");
    expect(source).not.toMatch(/skip[- ]ci/i);
    expect(workflow.on.push.branches).toEqual(["dev", "main"]);
  });
});
