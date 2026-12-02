import type { PromotionLineage, SyncDiscovery } from "./production-lifecycle";
import { compareWebsiteVersions, parseWebsiteReleaseTag } from "./release-baseline";

type JsonObject = Record<string, unknown>;
interface RepositoryIdentity {
  repository: string;
  repositoryId: number;
}
interface Ref {
  ref: string;
  sha: string;
  type: string;
}
interface PromotionRequest extends PromotionLineage {
  pullRequest: number;
  workflowId: number;
  approvedReviewerIds: readonly number[];
  minimumApprovals: number;
}

const host = "https://api.github.com";
const shaPattern = /^[0-9a-f]{40}$/;
const pageSize = 100;
const pageLimit = 10;
const bodyLimit = 2 * 1024 * 1024;

function requireRead(value: unknown, message: string): asserts value {
  if (!value) throw new Error(message);
}

function object(value: unknown): JsonObject {
  requireRead(
    value && typeof value === "object" && !Array.isArray(value),
    "Malformed GitHub object.",
  );
  return value as JsonObject;
}

function array(value: unknown): unknown[] {
  requireRead(Array.isArray(value), "Malformed GitHub collection.");
  return value;
}

function sha(value: unknown): string {
  requireRead(
    typeof value === "string" && shaPattern.test(value),
    "GitHub did not return a full commit or object SHA.",
  );
  return value;
}

function id(value: unknown): number {
  requireRead(
    typeof value === "number" && Number.isSafeInteger(value) && value > 0,
    "Invalid GitHub numeric identity.",
  );
  return value;
}

function string(value: unknown): string {
  requireRead(typeof value === "string", "Malformed GitHub text field.");
  return value;
}

function ref(value: unknown): Ref {
  const data = object(value);
  const target = object(data.object);
  return { ref: string(data.ref), sha: sha(target.sha), type: string(target.type) };
}

class GithubReadError extends Error {
  constructor(readonly status: number) {
    super("GitHub read failed with HTTP " + status + ".");
  }
}

async function readJson(response: Response, signal: AbortSignal): Promise<unknown> {
  const body = response.body?.getReader();
  requireRead(body, "GitHub response has no body.");
  const cancel = () => {
    void body.cancel().catch(() => undefined);
  };
  const chunks: Uint8Array[] = [];
  let length = 0;
  signal.addEventListener("abort", cancel, { once: true });
  try {
    requireRead(
      Number(response.headers.get("content-length")) <= bodyLimit ||
        !response.headers.has("content-length"),
      "GitHub response exceeds size limit.",
    );
    for (;;) {
      signal.throwIfAborted();
      const chunk = await body.read();
      if (chunk.done) break;
      length += chunk.value.length;
      requireRead(length <= bodyLimit, "GitHub response exceeds size limit.");
      chunks.push(chunk.value);
    }
    signal.throwIfAborted();
    return JSON.parse(
      new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks)),
    ) as unknown;
  } finally {
    signal.removeEventListener("abort", cancel);
    cancel();
    body.releaseLock();
  }
}

function distinct<T>(items: T[], key: (item: T) => string | number): T[] {
  requireRead(
    new Set(items.map(key)).size === items.length,
    "Duplicate GitHub results make discovery ambiguous.",
  );
  return items;
}

/** Authenticated observations only. No factory input or result grants production authorization. */
export function createGithubWebsiteReader(
  expected: RepositoryIdentity,
  token: string,
  fetcher: typeof fetch = fetch,
) {
  requireRead(token.trim(), "GitHub read credentials are required.");
  requireRead(
    /^[\w-]+\/[\w.-]+$/.test(expected.repository) && !/\/\.{1,2}$/.test(expected.repository),
    "Invalid GitHub repository name.",
  );
  const repoId = id(expected.repositoryId);
  const repository = expected.repository.toLowerCase();
  const path = "/repos/" + repository;

  async function get(resource: string, deadline: AbortSignal) {
    const signal = AbortSignal.any([deadline, AbortSignal.timeout(10_000)]);
    signal.throwIfAborted();
    const response = await fetcher(host + path + resource, {
      method: "GET",
      redirect: "error",
      cache: "no-store",
      signal,
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: "Bearer " + token,
        "X-GitHub-Api-Version": "2022-11-28",
      },
    });
    if (!response.ok) {
      void response.body?.cancel().catch(() => undefined);
      throw new GithubReadError(response.status);
    }
    return { value: await readJson(response, signal), link: response.headers.get("link") };
  }

  async function data(resource: string, deadline: AbortSignal): Promise<JsonObject> {
    return object((await get(resource, deadline)).value);
  }

  async function scope() {
    const signal = AbortSignal.timeout(30_000);
    const actual = await data("", signal);
    requireRead(
      actual.id === repoId && string(actual.full_name).toLowerCase() === repository,
      "GitHub repository identity disagrees with the configured repository.",
    );
    return { signal, actual };
  }

  async function pages(
    resource: string,
    signal: AbortSignal,
    collection?: "jobs",
  ): Promise<JsonObject[]> {
    const output: JsonObject[] = [];
    let total: number | undefined;
    const separator = resource.includes("?") ? "&" : "?";
    for (let page = 1; page <= pageLimit; page++) {
      const { value, link } = await get(
        resource + separator + "per_page=" + pageSize + "&page=" + page,
        signal,
      );
      const wrapper = collection ? object(value) : undefined;
      if (wrapper) {
        const count = wrapper.total_count;
        requireRead(
          typeof count === "number" &&
            Number.isSafeInteger(count) &&
            count >= 0 &&
            (total === undefined || count === total),
          "GitHub collection changed its total during pagination.",
        );
        total = count;
      }
      const items = array(wrapper && collection ? wrapper[collection] : value).map(object);
      const entries = link?.split(/,\s*(?=<)/) ?? [];
      requireRead(
        entries.every((entry) => /^<[^>]+>;\s*rel="[a-z]+"$/.test(entry)),
        "Malformed GitHub pagination links.",
      );
      const next = entries.filter((entry) => /;\s*rel="next"/.test(entry));
      requireRead(next.length <= 1, "Ambiguous GitHub pagination links.");
      if (next.length) {
        const match = /^<([^>]+)>/.exec(next[0]!);
        requireRead(match, "Malformed GitHub pagination link.");
        const url = new URL(match[1]!);
        const endpoint = resource.split("?")[0]!;
        requireRead(
          url.origin === host &&
            !url.username &&
            !url.password &&
            [path + endpoint, "/repositories/" + repoId + endpoint].includes(
              url.pathname.toLowerCase(),
            ) &&
            url.searchParams.get("page") === String(page + 1) &&
            items.length > 0,
          "GitHub pagination left the expected repository or page sequence.",
        );
      }
      requireRead(
        items.length <= pageSize || (page === 1 && !link && resource.includes("/matching-refs/")),
        "GitHub returned an inconsistent page size.",
      );
      output.push(...items);
      if (
        !next.length &&
        (total !== undefined || items.length !== pageSize || resource.includes("/matching-refs/"))
      ) {
        requireRead(
          total === undefined || output.length === total,
          "GitHub collection is incomplete.",
        );
        return output;
      }
    }
    throw new Error("GitHub discovery exceeded its pagination budget; results are incomplete.");
  }

  async function branch(name: "main" | "dev", signal: AbortSignal) {
    const result = ref(await data("/git/ref/heads/" + name, signal));
    requireRead(
      result.ref === "refs/heads/" + name && result.type === "commit",
      "Unexpected GitHub branch reference.",
    );
    return result.sha;
  }

  async function branches(signal: AbortSignal) {
    const [main, dev] = await Promise.all([branch("main", signal), branch("dev", signal)]);
    return { main, dev };
  }

  async function commit(expectedSha: string, signal: AbortSignal) {
    const result = await data("/git/commits/" + sha(expectedSha), signal);
    requireRead(result.sha === expectedSha, "GitHub returned a different commit object.");
    return {
      sha: expectedSha,
      parents: array(result.parents).map((parent) => sha(object(parent).sha)),
    };
  }

  async function websiteRefs(signal: AbortSignal) {
    const refs = distinct(
      (await pages("/git/matching-refs/tags/website-v", signal)).map(ref),
      (item) => item.ref,
    );
    return refs
      .map((item) => {
        const parsed = item.ref.startsWith("refs/tags/")
          ? parseWebsiteReleaseTag(item.ref.slice(10))
          : undefined;
        requireRead(
          parsed && (item.type === "tag" || item.type === "commit"),
          "Unexpected website release ref or object type.",
        );
        return { ...item, ...parsed };
      })
      .sort((left, right) => compareWebsiteVersions(left.version, right.version));
  }

  async function exactTag(item: Ref & { tag: string; version: string }, signal: AbortSignal) {
    const exact = ref(await data("/git/ref/tags/" + item.tag, signal));
    requireRead(
      exact.ref === item.ref && exact.sha === item.sha && exact.type === item.type,
      "Website release reference changed during discovery.",
    );
    if (item.type === "commit") {
      await commit(item.sha, signal);
      return {
        tag: item.tag,
        version: item.version,
        commit: item.sha,
        objectSha: item.sha,
        annotation: null,
      };
    }
    const annotated = await data("/git/tags/" + item.sha, signal);
    const target = object(annotated.object);
    requireRead(
      annotated.sha === item.sha && annotated.tag === item.tag && target.type === "commit",
      "Annotated release tag does not point directly to the expected commit.",
    );
    const resolved = await commit(sha(target.sha), signal);
    return {
      tag: item.tag,
      version: item.version,
      commit: resolved.sha,
      objectSha: item.sha,
      annotation: string(annotated.message),
    };
  }

  async function workflow(
    expectedRun: {
      runId: number;
      attempt: number;
      workflowId: number;
      commitSha: string;
      state: "success" | "in_progress";
    },
    signal: AbortSignal,
  ) {
    const resource = "/actions/runs/" + id(expectedRun.runId);
    const run = await data(resource + "/attempts/" + id(expectedRun.attempt), signal);
    const commitSha = sha(expectedRun.commitSha);
    requireRead(
      run.id === expectedRun.runId &&
        run.run_attempt === expectedRun.attempt &&
        run.workflow_id === id(expectedRun.workflowId) &&
        run.head_sha === commitSha &&
        object(run.repository).id === repoId &&
        object(run.head_repository).id === repoId &&
        run.head_branch === "main" &&
        run.event === "push" &&
        (expectedRun.state === "success"
          ? run.status === "completed" && run.conclusion === "success"
          : run.status === "in_progress"),
      "GitHub workflow attempt does not match the expected upstream main run.",
    );
    if (expectedRun.state === "in_progress") {
      const latest = await data(resource, signal);
      requireRead(
        latest.id === expectedRun.runId &&
          latest.run_attempt === expectedRun.attempt &&
          latest.head_sha === commitSha &&
          latest.status === "in_progress",
        "GitHub workflow attempt was superseded.",
      );
    }
    return {
      runId: expectedRun.runId,
      attempt: expectedRun.attempt,
      workflowId: expectedRun.workflowId,
      commitSha,
    };
  }

  function deployment(value: unknown) {
    const record = object(value);
    const deploymentId = id(record.id);
    requireRead(
      record.repository_url === host + path &&
        record.url === host + path + "/deployments/" + deploymentId,
      "GitHub deployment belongs to another repository.",
    );
    return {
      id: deploymentId,
      commitSha: sha(record.sha),
      environment: string(record.environment),
      productionEnvironment: record.production_environment === true,
      ref: string(record.ref),
      creatorId: id(object(record.creator).id),
    };
  }

  function status(value: unknown, deploymentId: number) {
    const record = object(value);
    const statusId = id(record.id);
    const deploymentUrl = host + path + "/deployments/" + deploymentId;
    requireRead(
      record.deployment_url === deploymentUrl &&
        record.url === deploymentUrl + "/statuses/" + statusId,
      "GitHub status belongs to another deployment.",
    );
    const environmentUrl = string(record.environment_url);
    const logUrl = string(record.log_url);
    return {
      id: statusId,
      state: string(record.state),
      environment: string(record.environment),
      creatorId: id(object(record.creator).id),
      environmentUrl,
      logUrl,
    };
  }

  async function pullRequest(number: number, signal: AbortSignal) {
    const pr = await data("/pulls/" + id(number), signal);
    const base = object(pr.base);
    const head = object(pr.head);
    requireRead(
      pr.number === number && object(base.repo).id === repoId,
      "GitHub pull request belongs to another base repository.",
    );
    return { pr, base, head };
  }

  return {
    async readBranches() {
      return branches((await scope()).signal);
    },

    async readCommit(commitSha: string) {
      return commit(commitSha, (await scope()).signal);
    },

    async readWebsiteTags() {
      const { signal } = await scope();
      const refs = await websiteRefs(signal);
      const tags = distinct(await pages("/tags", signal), (tag) => string(tag.name)).filter((tag) =>
        string(tag.name).startsWith("website-v"),
      );
      requireRead(refs.length === tags.length, "GitHub tag and reference listings disagree.");
      const resolved = [];
      for (const item of refs) {
        const tag = tags.find((candidate) => candidate.name === item.tag);
        const exact = await exactTag(item, signal);
        requireRead(
          tag && sha(object(tag.commit).sha) === exact.commit,
          "GitHub tag listing disagrees with the exact release commit.",
        );
        resolved.push(exact);
      }
      requireRead(
        JSON.stringify(await websiteRefs(signal)) === JSON.stringify(refs),
        "Website release references changed during discovery.",
      );
      return resolved;
    },

    async readWorkflowAttempt(expectedRun: Parameters<typeof workflow>[0]) {
      return workflow(expectedRun, (await scope()).signal);
    },

    async readWorkflowJobs(runId: number, attempt: number) {
      const { signal } = await scope();
      const jobs = distinct(
        await pages(
          "/actions/runs/" + id(runId) + "/attempts/" + id(attempt) + "/jobs",
          signal,
          "jobs",
        ),
        (job) => id(job.id),
      );
      return jobs.map((job) => {
        requireRead(
          job.run_id === runId && job.run_attempt === attempt,
          "GitHub job belongs to another run attempt.",
        );
        return {
          id: id(job.id),
          name: string(job.name),
          conclusion: job.conclusion,
          steps: array(job.steps),
        };
      });
    },

    async readDeployments(commitSha: string) {
      const { signal } = await scope();
      return distinct(
        (await pages("/deployments?sha=" + sha(commitSha), signal)).map(deployment),
        (item) => item.id,
      ).map((item) => {
        requireRead(
          item.commitSha === commitSha,
          "GitHub deployment does not match the requested SHA.",
        );
        return item;
      });
    },

    async readDeployment(deploymentId: number, statusId?: number) {
      const { signal } = await scope();
      const resource = "/deployments/" + id(deploymentId);
      const record = deployment(await data(resource, signal));
      requireRead(record.id === deploymentId, "GitHub returned a different deployment.");
      const statuses =
        statusId === undefined
          ? distinct(
              (await pages(resource + "/statuses", signal)).map((item) =>
                status(item, deploymentId),
              ),
              (item) => item.id,
            )
          : [status(await data(resource + "/statuses/" + id(statusId), signal), deploymentId)];
      requireRead(
        statusId === undefined || statuses[0]?.id === statusId,
        "GitHub returned a different deployment status.",
      );
      return { record, statuses };
    },

    async readPromotionPullRequest(number: number) {
      const { signal } = await scope();
      const { pr, base, head } = await pullRequest(number, signal);
      return {
        number,
        merged: pr.merged === true,
        mergeCommit: pr.merge_commit_sha,
        base: string(base.ref),
        head: string(head.ref),
        headSha: sha(head.sha),
        headRepositoryId: head.repo ? id(object(head.repo).id) : null,
      };
    },

    async verifyPromotion(
      input: PromotionRequest,
      state: "success" | "in_progress" = "in_progress",
    ): Promise<PromotionLineage> {
      const { signal } = await scope();
      const { pr, base, head } = await pullRequest(input.pullRequest, signal);
      requireRead(
        pr.merged === true &&
          pr.merge_commit_sha === sha(input.after) &&
          base.ref === "main" &&
          head.ref === "dev" &&
          object(head.repo).id === repoId &&
          head.sha === sha(input.approvedDev),
        "GitHub PR does not establish a same-repository dev promotion.",
      );
      const merge = await commit(input.after, signal);
      requireRead(
        merge.parents.length === 2 &&
          merge.parents[0] === sha(input.before) &&
          merge.parents[1] === input.approvedDev,
        "Promotion merge parents disagree with the expected push and approved dev revision.",
      );
      const allowlist = new Set(input.approvedReviewerIds.map(id));
      requireRead(
        id(input.minimumApprovals) <= allowlist.size,
        "Protected promotion reviewer policy is missing.",
      );
      const reviews = distinct(
        await pages("/pulls/" + input.pullRequest + "/reviews", signal),
        (review) => id(review.id),
      );
      const decisive = new Map<number, JsonObject>();
      const approvalAt = new Map<number, number>();
      for (const review of reviews.sort((a, b) => id(a.id) - id(b.id))) {
        if (!review.user) continue;
        const reviewer = id(object(review.user).id);
        if (
          allowlist.has(reviewer) &&
          ["APPROVED", "CHANGES_REQUESTED", "DISMISSED"].includes(string(review.state))
        ) {
          decisive.set(reviewer, review);
          approvalAt.set(reviewer, Date.parse(string(review.submitted_at)));
        }
      }
      const merged = Date.parse(string(pr.merged_at));
      requireRead(
        Number.isFinite(merged) &&
          [...decisive].filter(
            ([reviewer, review]) =>
              review.state === "APPROVED" &&
              review.commit_id === input.approvedDev &&
              (approvalAt.get(reviewer) ?? Infinity) <= merged,
          ).length >= input.minimumApprovals,
        "GitHub PR lacks enough allowlisted approvals for the exact dev revision before merge.",
      );
      await workflow({ ...input, commitSha: input.after, state }, signal);
      return {
        before: input.before,
        after: input.after,
        approvedDev: input.approvedDev,
        runId: input.runId,
        attempt: input.attempt,
      };
    },

    async readSynchronization(releaseCommit: string): Promise<SyncDiscovery> {
      const { signal } = await scope();
      await commit(releaseCommit, signal);
      const initial = await branches(signal);
      const name = "website-sync/" + releaseCommit;
      const refs = (await pages("/git/matching-refs/heads/" + name, signal))
        .map(ref)
        .filter((item) => item.ref === "refs/heads/" + name);
      requireRead(
        refs.length <= 1 && refs.every((item) => item.type === "commit"),
        "Synchronization branch identity is ambiguous.",
      );
      const candidates = distinct(await pages("/pulls?state=open", signal), (pr) =>
        id(pr.number),
      ).filter((pr) => object(pr.head).ref === name);
      const requests = [];
      let mergeability: SyncDiscovery["mergeability"] = "unknown";
      for (const candidate of candidates) {
        const number = id(candidate.number);
        const { pr, head, base } = await pullRequest(number, signal);
        requireRead(
          pr.state === "open" &&
            head.ref === name &&
            head.sha === object(candidate.head).sha &&
            base.ref === object(candidate.base).ref,
          "Synchronization PR changed during discovery.",
        );
        requests.push({
          base: string(base.ref),
          head: name,
          commit: sha(head.sha),
          headRepositoryId: id(object(head.repo).id),
        });
        if (requests.length === 1 && typeof pr.mergeable === "boolean")
          mergeability = pr.mergeable ? "clean" : "conflict";
      }
      if (requests.length === 0) {
        const compare = await data("/compare/" + initial.dev + "..." + releaseCommit, signal);
        if (
          (compare.status === "ahead" || compare.status === "identical") &&
          object(compare.merge_base_commit).sha === initial.dev
        )
          mergeability = "clean";
      }
      const reread = await branches(signal);
      requireRead(
        initial.main === reread.main && initial.dev === reread.dev,
        "Main or dev changed during synchronization discovery.",
      );
      return {
        ...initial,
        repositoryId: repoId,
        complete: true,
        requests,
        mergeability,
        ...(refs[0] ? { branch: { name, commit: refs[0].sha } } : {}),
      };
    },

    async readPolicies(environment = "production") {
      requireRead(/^[\w-]+$/.test(environment), "Invalid GitHub environment name.");
      const { signal, actual } = await scope();
      const optional = async (resource: string) => {
        try {
          return { available: true as const, value: await data(resource, signal) };
        } catch (error) {
          if (error instanceof GithubReadError && [403, 404].includes(error.status))
            return { available: false as const, status: error.status };
          throw error;
        }
      };
      const [
        main,
        dev,
        mainRules,
        devRules,
        mainProtection,
        devProtection,
        rulesets,
        environmentPolicy,
      ] = await Promise.all([
        data("/branches/main", signal),
        data("/branches/dev", signal),
        pages("/rules/branches/main", signal),
        pages("/rules/branches/dev", signal),
        optional("/branches/main/protection"),
        optional("/branches/dev/protection"),
        pages("/rulesets?includes_parents=true", signal),
        optional("/environments/" + environment),
      ]);
      return {
        main,
        dev,
        mainRules,
        devRules,
        mainProtection,
        devProtection,
        rulesets,
        environment: environmentPolicy,
        permissions: actual.permissions,
        mergeMethods: {
          merge: actual.allow_merge_commit,
          squash: actual.allow_squash_merge,
          rebase: actual.allow_rebase_merge,
        },
      };
    },
  };
}
