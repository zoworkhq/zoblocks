import { describe, expect, it, vi } from "vitest";
import { createGithubWebsiteReader } from "../scripts/website-version/github-read";

const repository = "zoworkhq/zoblocks";
const base = "https://api.github.com/repos/" + repository;
const scope = { repository, repositoryId: 42 };
const main = "a".repeat(40);
const dev = "b".repeat(40);
const previous = "c".repeat(40);
const tagObject = "d".repeat(40);
const ref = (name: string, sha: string, type = "commit") => ({ ref: name, object: { type, sha } });
const deploymentUrl = base + "/deployments/21";

function fixture() {
  const mocks = new Map<string, unknown>([
    ["", { full_name: repository, id: 42, permissions: { pull: true } }],
    ["/git/ref/heads/main", ref("refs/heads/main", main)],
    ["/git/ref/heads/dev", ref("refs/heads/dev", dev)],
    ["/git/commits/" + main, { sha: main, parents: [{ sha: previous }, { sha: dev }] }],
    [
      "/actions/runs/8/attempts/2",
      {
        id: 8,
        run_attempt: 2,
        workflow_id: 10,
        status: "completed",
        conclusion: "success",
        head_sha: main,
        head_branch: "main",
        event: "push",
        repository: { id: 42 },
        head_repository: { id: 42 },
      },
    ],
    [
      "/pulls/12",
      {
        number: 12,
        merged: true,
        merge_commit_sha: main,
        merged_at: "2026-12-01T02:00:00Z",
        base: { ref: "main", repo: { id: 42 } },
        head: { ref: "dev", repo: { id: 42 }, sha: dev },
      },
    ],
    [
      "/pulls/12/reviews?per_page=100&page=1",
      [
        {
          id: 51,
          user: { id: 19 },
          state: "APPROVED",
          commit_id: dev,
          submitted_at: "2026-12-01T01:00:00Z",
        },
      ],
    ],
    [
      "/deployments/21",
      {
        id: 21,
        sha: main,
        environment: "production",
        ref: "main",
        repository_url: base,
        url: deploymentUrl,
        creator: { id: 19 },
        production_environment: false,
      },
    ],
    [
      "/deployments/21/statuses/29",
      {
        id: 29,
        state: "success",
        environment: "production",
        environment_url: "https://zoblocks.design",
        log_url: "https://github.com/job",
        url: deploymentUrl + "/statuses/29",
        deployment_url: deploymentUrl,
        creator: { id: 19 },
      },
    ],
  ]);
  const requests: string[] = [];
  const fetcher = vi.fn<typeof fetch>(async (url, options) => {
    expect(String(url)).toMatch(/^https:\/\/api\.github\.com\/repos\/zoworkhq\/zoblocks(?:[/?]|$)/);
    expect(options).toMatchObject({ method: "GET", redirect: "error", cache: "no-store" });
    expect(new Headers(options?.headers).get("authorization")).toBe("Bearer fixture-token");
    const resource = String(url).slice(base.length);
    requests.push(resource);
    const value = mocks.get(resource);
    if (value instanceof Response) return value.clone();
    if (value === undefined) return new Response(null, { status: 404 });
    return Response.json(value);
  });
  return {
    mocks,
    requests,
    fetcher,
    reader: createGithubWebsiteReader(scope, "fixture-token", fetcher),
  };
}

describe("read-only GitHub website integration", () => {
  it("binds refs to the numeric repository and rejects a fork as upstream", async () => {
    const { mocks, reader, requests } = fixture();
    expect(await reader.readBranches()).toEqual({ main, dev });
    mocks.set("", { full_name: repository, id: 77, fork: true });
    await expect(reader.readBranches()).rejects.toThrow("repository identity");
    expect(requests.filter((entry) => entry.includes("/git/ref/"))).toHaveLength(2);
  });

  it("cross-checks paged tags with direct annotated objects and the exact commit", async () => {
    const { mocks, reader } = fixture();
    const tag = "website-v0.1.0";
    const annotated = ref("refs/tags/" + tag, tagObject, "tag");
    mocks.set("/git/matching-refs/tags/website-v?per_page=100&page=1", [annotated]);
    mocks.set(
      "/tags?per_page=100&page=1",
      Response.json([{ name: "pkg@5" }], {
        headers: { link: '<https://api.github.com/repositories/42/tags?page=2>; rel="next"' },
      }),
    );
    mocks.set("/tags?per_page=100&page=2", [{ name: tag, commit: { sha: main } }]);
    mocks.set("/git/ref/tags/" + tag, annotated);
    mocks.set("/git/tags/" + tagObject, {
      sha: tagObject,
      tag,
      object: { type: "commit", sha: main },
      message: "release",
    });
    expect(await reader.readWebsiteTags()).toEqual([
      { tag, version: "0.1.0", commit: main, objectSha: tagObject, annotation: "release" },
    ]);
    mocks.set("/git/ref/tags/" + tag, ref("refs/tags/" + tag, main));
    await expect(reader.readWebsiteTags()).rejects.toThrow("changed during discovery");
  });

  it("rejects hostile pagination and missing tag records", async () => {
    const { mocks, reader } = fixture();
    mocks.set("/git/matching-refs/tags/website-v?per_page=100&page=1", []);
    mocks.set(
      "/tags?per_page=100&page=1",
      Response.json([{ name: "pkg@5" }], {
        headers: { link: '<https://not-github.example/tags?page=2>; rel="next"' },
      }),
    );
    await expect(reader.readWebsiteTags()).rejects.toThrow("pagination left");
    mocks.set("/tags?per_page=100&page=1", [{ name: "website-v0.1.0", commit: { sha: main } }]);
    await expect(reader.readWebsiteTags()).rejects.toThrow("listings disagree");
  });

  it("checks exact workflow and deployment identities without granting authorization", async () => {
    const { mocks, reader } = fixture();
    const expectedRun = {
      runId: 8,
      attempt: 2,
      workflowId: 10,
      commitSha: main,
      state: "success" as const,
    };
    expect(await reader.readWorkflowAttempt(expectedRun)).toEqual({
      runId: 8,
      attempt: 2,
      workflowId: 10,
      commitSha: main,
    });
    await expect(reader.readWorkflowAttempt({ ...expectedRun, workflowId: 11 })).rejects.toThrow(
      "workflow attempt",
    );
    expect(await reader.readDeployment(21, 29)).toMatchObject({
      record: { id: 21, commitSha: main, productionEnvironment: false },
      statuses: [{ id: 29, state: "success" }],
    });
    mocks.set("/deployments/21/statuses/29", { id: 29, deployment_url: base + "/deployments/77" });
    await expect(reader.readDeployment(21, 29)).rejects.toThrow("another deployment");
  });

  it("requires same-repository lineage, both merge parents, and current exact-head approvals", async () => {
    const { mocks, reader } = fixture();
    const input = {
      before: previous,
      after: main,
      approvedDev: dev,
      runId: 8,
      attempt: 2,
      pullRequest: 12,
      workflowId: 10,
      approvedReviewerIds: [19],
      minimumApprovals: 1,
    };
    expect(await reader.verifyPromotion(input, "success")).toEqual({
      before: previous,
      after: main,
      approvedDev: dev,
      runId: 8,
      attempt: 2,
    });
    await expect(reader.verifyPromotion({ ...input, before: dev }, "success")).rejects.toThrow(
      "merge parents",
    );
    mocks.set("/pulls/12/reviews?per_page=100&page=1", [
      {
        id: 51,
        user: { id: 19 },
        state: "APPROVED",
        commit_id: dev,
        submitted_at: "2026-12-01T01:00:00Z",
      },
      {
        id: 52,
        user: { id: 19 },
        state: "DISMISSED",
        commit_id: dev,
        submitted_at: "2026-12-01T01:30:00Z",
      },
    ]);
    await expect(reader.verifyPromotion(input, "success")).rejects.toThrow("allowlisted approvals");
    mocks.set("/pulls/12", {
      ...(mocks.get("/pulls/12") as object),
      head: { ref: "dev", repo: { id: 77 }, sha: dev },
    });
    await expect(reader.verifyPromotion(input, "success")).rejects.toThrow("same-repository");
  });

  it("reads paged workflow jobs and rejects inconsistent totals", async () => {
    const { mocks, reader } = fixture();
    const resource = "/actions/runs/8/attempts/2/jobs";
    const job = {
      id: 1,
      run_id: 8,
      run_attempt: 2,
      name: "Deploy",
      conclusion: "success",
      steps: [],
    };
    mocks.set(
      resource + "?per_page=100&page=1",
      Response.json(
        { total_count: 2, jobs: [job] },
        {
          headers: { link: "<" + base + resource + '?page=2>; rel="next"' },
        },
      ),
    );
    mocks.set(resource + "?per_page=100&page=2", { total_count: 2, jobs: [{ ...job, id: 2 }] });
    expect(await reader.readWorkflowJobs(8, 2)).toHaveLength(2);
    mocks.set(resource + "?per_page=100&page=2", { total_count: 2, jobs: [] });
    await expect(reader.readWorkflowJobs(8, 2)).rejects.toThrow("incomplete");
  });

  it("discovers a matching fork PR without presenting its head as an upstream branch", async () => {
    const { mocks, reader } = fixture();
    const name = "website-sync/" + main;
    const candidate = {
      number: 13,
      state: "open",
      head: { ref: name, sha: main, repo: { id: 77 } },
      base: { ref: "dev", repo: { id: 42 } },
      mergeable: true,
    };
    mocks.set("/git/matching-refs/heads/" + name + "?per_page=100&page=1", []);
    mocks.set("/pulls?state=open&per_page=100&page=1", [candidate]);
    mocks.set("/pulls/13", candidate);
    expect(await reader.readSynchronization(main)).toMatchObject({
      complete: true,
      repositoryId: 42,
      requests: [{ headRepositoryId: 77, head: name }],
    });
    mocks.set("/pulls/13", { ...candidate, state: "closed" });
    await expect(reader.readSynchronization(main)).rejects.toThrow("changed during discovery");
  });

  it("reports inaccessible policy endpoints separately from visible rules", async () => {
    const { mocks, reader } = fixture();
    mocks.set("/branches/main", { protected: false });
    mocks.set("/branches/dev", { protected: false });
    mocks.set("/branches/main/protection", new Response(null, { status: 403 }));
    mocks.set("/rules/branches/main?per_page=100&page=1", []);
    mocks.set("/rules/branches/dev?per_page=100&page=1", []);
    mocks.set("/rulesets?includes_parents=true&per_page=100&page=1", [
      { id: 17, enforcement: "disabled" },
    ]);
    mocks.set("/environments/production", { protection_rules: [] });
    expect(await reader.readPolicies()).toMatchObject({
      mainProtection: { available: false, status: 403 },
      devProtection: { available: false, status: 404 },
      rulesets: [{ id: 17, enforcement: "disabled" }],
      environment: { available: true },
    });
  });

  it("rejects oversized bodies and upstream provider errors", async () => {
    const { mocks, reader } = fixture();
    mocks.set("", new Response("x".repeat(2 * 1024 * 1024 + 1)));
    await expect(reader.readBranches()).rejects.toThrow("size limit");
    mocks.set("", new Response(null, { status: 503 }));
    await expect(reader.readBranches()).rejects.toThrow("HTTP 503");
  });
});
