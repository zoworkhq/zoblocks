import { expect, it, vi } from "vitest";
import { createDeploymentProvenanceReader } from "../scripts/website-version/deployment-provenance";

const policy = {
  repository: "example/docs",
  repositoryId: 10,
  workflowId: 22,
  writerId: 33,
  teamId: "team_example",
  projectId: "prj_example",
  productionDomain: "docs.example.com",
};
const record = {
  commitSha: "a".repeat(40),
  version: "0.2.0",
  deploymentId: "dpl_example",
  runId: 44,
  attempt: 2,
  githubDeploymentId: 55,
  githubStatusId: 66,
};
const baseline = { commit: record.commitSha, tag: "website-v0.2.0", version: record.version };
const origin = "https://immutable.vercel.app";
const api = "https://api.github.com/repos/example/docs";

function fixture() {
  const identity = { version: record.version, commitSha: record.commitSha };
  const responses = new Map<string, unknown>([
    [
      api + "/actions/runs/44/attempts/2",
      {
        id: 44,
        run_attempt: 2,
        workflow_id: 22,
        repository: { id: 10 },
        head_repository: { id: 10 },
        head_sha: record.commitSha,
        head_branch: "main",
        event: "push",
        status: "completed",
        conclusion: "success",
      },
    ],
    [
      api + "/deployments/55",
      {
        id: 55,
        sha: record.commitSha,
        environment: "production",
        production_environment: true,
        creator: { id: 33 },
        payload: {
          deploymentId: record.deploymentId,
          runId: 44,
          attempt: 2,
          version: record.version,
        },
      },
    ],
    [
      api + "/deployments/55/statuses/66",
      {
        id: 66,
        state: "success",
        environment: "production",
        creator: { id: 33 },
        environment_url: origin,
        deployment_url: api + "/deployments/55",
      },
    ],
    [
      api + "/git/ref/heads/main",
      { ref: "refs/heads/main", object: { type: "commit", sha: record.commitSha } },
    ],
    [
      "https://api.vercel.com/v13/deployments/dpl_example?teamId=team_example",
      {
        id: record.deploymentId,
        projectId: policy.projectId,
        readyState: "READY",
        target: "production",
        url: "immutable.vercel.app",
        meta: {
          websiteCommitSha: record.commitSha,
          websiteVersion: record.version,
          websiteRunId: "44",
          websiteRunAttempt: "2",
        },
      },
    ],
    [
      "https://api.vercel.com/v4/aliases/docs.example.com?teamId=team_example",
      {
        alias: policy.productionDomain,
        projectId: policy.projectId,
        deploymentId: record.deploymentId,
      },
    ],
    [origin + "/version.json", identity],
    ["https://docs.example.com/version.json", identity],
  ]);
  const fetcher = vi.fn<typeof fetch>(async (url, options) => {
    expect(options).toMatchObject({ method: "GET", redirect: "error", cache: "no-store" });
    const headers = new Headers(options?.headers);
    if (String(url).startsWith("https://api.github.com/"))
      expect(headers.get("Authorization")).toBe("Bearer github-fixture");
    else if (String(url).startsWith("https://api.vercel.com/"))
      expect(headers.get("Authorization")).toBe("Bearer vercel-fixture");
    else expect(headers.has("Authorization")).toBe(false);
    return responses.has(String(url))
      ? Response.json(responses.get(String(url)))
      : new Response(null, { status: 404 });
  });
  const reader = createDeploymentProvenanceReader(
    policy,
    {
      githubToken: "github-fixture",
      vercelToken: "vercel-fixture",
    },
    fetcher,
  );
  return { responses, reader, fetcher };
}

it("corroborates a historical release, staged attempt and live mapping independently", async () => {
  const { responses, reader } = fixture();
  expect(await reader.verifyHistoricalRelease(baseline, record)).toBe(origin);
  expect(await reader.readMain()).toBe(record.commitSha);
  await expect(reader.verifyLive(record)).resolves.toBeUndefined();
  const runUrl = api + "/actions/runs/44/attempts/2";
  responses.set(runUrl, { ...(responses.get(runUrl) as object), status: "in_progress" });
  const latest = { id: 44, run_attempt: 2, status: "in_progress", head_sha: record.commitSha };
  responses.set(api + "/actions/runs/44", latest);
  expect(await reader.verifyStaged(record)).toBe(origin);
  responses.set(api + "/actions/runs/44", { ...latest, run_attempt: 3 });
  await expect(reader.verifyStaged(record)).rejects.toThrow("current workflow attempt");
  await expect(reader.verifyHistoricalRelease(baseline, record)).rejects.toThrow(
    "workflow attempt",
  );
});

it.each([
  [
    "https://api.vercel.com/v13/deployments/dpl_example?teamId=team_example",
    "projectId",
    "prj_wrong",
    "Vercel",
  ],
  [
    "https://api.vercel.com/v13/deployments/dpl_example?teamId=team_example",
    "id",
    "dpl_wrong",
    "Vercel",
  ],
  [api + "/actions/runs/44/attempts/2", "head_sha", "b".repeat(40), "workflow attempt"],
  [origin + "/version.json", "version", "0.1.0", "public build identity"],
  [api + "/deployments/55/statuses/66", "creator", { id: 1 }, "protected GitHub"],
] as const)("rejects inconsistent %s evidence in %s", async (url, field, value, diagnostic) => {
  const { reader, responses } = fixture();
  responses.set(url, { ...(responses.get(url) as object), [field]: value });
  await expect(reader.verifyHistoricalRelease(baseline, record)).rejects.toThrow(diagnostic);
});

it("fails closed on missing credentials, missing API evidence and unexpected production mapping", async () => {
  expect(() => createDeploymentProvenanceReader(policy, {})).toThrow("credentials");
  const { reader, responses } = fixture();
  const alias = "https://api.vercel.com/v4/aliases/docs.example.com?teamId=team_example";
  responses.set(alias, {
    alias: policy.productionDomain,
    projectId: policy.projectId,
    deploymentId: "dpl_other",
  });
  await expect(reader.verifyLive(record)).rejects.toThrow("domain mapping");
  responses.delete(api + "/deployments/55");
  await expect(reader.verifyHistoricalRelease(baseline, record)).rejects.toThrow("HTTP 404");
});

it("checks the immutable staged registry against the checkout inventory", async () => {
  const { responses, reader } = fixture();
  responses.set(origin + "/r/index.json", { items: [{ name: "tabs" }, { name: "accordion" }] });
  await expect(reader.verifyRegistry(origin, ["accordion", "tabs"])).resolves.toBeUndefined();
  await expect(reader.verifyRegistry(origin, ["tabs"])).rejects.toThrow("registry inventory");
  await expect(reader.verifyRegistry("https://docs.example.com", ["tabs"])).rejects.toThrow(
    "registry origin",
  );
});

it("rejects oversized streamed bodies, malformed JSON, and absent providers", async () => {
  const { fetcher } = fixture();
  const limited = createDeploymentProvenanceReader(
    policy,
    { githubToken: "g", vercelToken: "v" },
    fetcher,
    {
      maxBodyBytes: 128,
    },
  );
  fetcher.mockResolvedValueOnce(new Response("x".repeat(129)));
  await expect(limited.readMain()).rejects.toThrow("size limit");
  fetcher.mockResolvedValueOnce(new Response("{invalid"));
  await expect(limited.readMain()).rejects.toThrow(SyntaxError);
  fetcher.mockRejectedValueOnce(new Error("provider unavailable"));
  await expect(limited.readMain()).rejects.toThrow("provider unavailable");
  expect(() =>
    createDeploymentProvenanceReader(
      { ...policy, productionDomain: "169.254.169.254" },
      { githubToken: "g", vercelToken: "v" },
      fetcher,
    ),
  ).toThrow("protected production domain");
});

it("aborts a stalled response body and applies a total budget across requests", async () => {
  const { reader, fetcher } = fixture();
  const limited = (requestMs: number, totalMs: number) =>
    createDeploymentProvenanceReader(
      policy,
      { githubToken: "github-fixture", vercelToken: "vercel-fixture" },
      fetcher,
      {
        requestMs,
        totalMs,
      },
    );
  const original = fetcher.getMockImplementation()!;
  fetcher.mockResolvedValueOnce(new Response(new ReadableStream({ start() {} })));
  await expect(limited(7, 100).readMain()).rejects.toThrow(/timeout|aborted/i);
  fetcher.mockImplementation(async (...args) => {
    await new Promise((resolve) => setTimeout(resolve, 20));
    return original(...args);
  });
  await expect(limited(200, 35).verifyLive(record)).rejects.toThrow(/timeout|aborted/i);
  fetcher.mockImplementation(original);
  await expect(reader.verifyLive(record)).resolves.toBeUndefined();
});

it("binds artifact metadata and registry inventory to the exact verified staged origin", async () => {
  const { responses, reader, fetcher } = fixture();
  const run = api + "/actions/runs/44/attempts/2";
  const deployment = "https://api.vercel.com/v13/deployments/dpl_example?teamId=team_example";
  const digest = "a".repeat(64);
  const data = responses.get(deployment) as { meta: object };
  responses.set(deployment, { ...data, meta: { ...data.meta, websiteArtifactSha256: digest } });
  responses.set(run, { ...(responses.get(run) as object), status: "in_progress" });
  responses.set(api + "/actions/runs/44", {
    id: 44,
    run_attempt: 2,
    status: "in_progress",
    head_sha: record.commitSha,
  });
  responses.set(origin + "/r/index.json", { items: [{ name: "tabs" }] });
  await expect(reader.verifyBoundStage(record, digest, ["tabs"])).resolves.toMatchObject({
    origin,
    deployment: record,
    artifactId: digest,
    registrySha256: expect.stringMatching(/^[a-f0-9]{64}$/),
  });
  await expect(reader.verifyBoundStage(record, "b".repeat(64), ["tabs"])).rejects.toThrow("Vercel");
  responses.set(deployment, { ...data, readyState: "BUILDING" });
  const bounded = createDeploymentProvenanceReader(
    policy,
    { githubToken: "github-fixture", vercelToken: "vercel-fixture" },
    fetcher,
    {
      readinessChecks: 2,
      readinessDelayMs: 1,
    },
  );
  fetcher.mockClear();
  await expect(bounded.verifyBoundStage(record, digest, ["tabs"])).rejects.toThrow("READY");
  expect(fetcher.mock.calls.filter(([url]) => url === deployment)).toHaveLength(2);
});
