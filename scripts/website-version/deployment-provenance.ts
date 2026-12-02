import { createHash } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
import type { WebsiteReleaseBaseline } from "./release-baseline";

export interface DeploymentEvidence {
  commitSha: string;
  version: string;
  deploymentId: string;
  runId: number;
  attempt: number;
}

export interface RecordedDeployment extends DeploymentEvidence {
  githubDeploymentId: number;
  githubStatusId: number;
  durableDigest?: string;
}

export interface ProvenancePolicy {
  repository: string;
  repositoryId: number;
  workflowId: number;
  writerId: number;
  teamId: string;
  projectId: string;
  productionDomain: string;
}

interface Credentials {
  githubToken?: string;
  vercelToken?: string;
}

interface NetworkLimits {
  requestMs: number;
  totalMs: number;
  maxBodyBytes: number;
  readinessChecks: number;
  readinessDelayMs: number;
}

const networkDefaults: NetworkLimits = {
  requestMs: 10_000,
  totalMs: 25_000,
  maxBodyBytes: 512 * 1024,
  readinessChecks: 3,
  readinessDelayMs: 500,
};

function object(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function requireMatch(condition: unknown, subject: string): asserts condition {
  if (!condition)
    throw new Error("Deployment evidence is missing or inconsistent for " + subject + ".");
}

export function checkDeploymentIdentity(value: unknown, expected: DeploymentEvidence): void {
  const identity = object(value);
  requireMatch(
    identity.version === expected.version && identity.commitSha === expected.commitSha,
    "public build identity",
  );
}

function checkEvidence(evidence: DeploymentEvidence): void {
  requireMatch(
    /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(evidence.commitSha) &&
      /^[1-9]\d*$/.test(String(evidence.runId)) &&
      Number.isSafeInteger(evidence.runId) &&
      /^[1-9]\d*$/.test(String(evidence.attempt)) &&
      Number.isSafeInteger(evidence.attempt) &&
      /^dpl_[a-zA-Z0-9]+$/.test(evidence.deploymentId) &&
      /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(evidence.version),
    "expected deployment identifiers",
  );
}

/** Read-only API client. Its results are observations and cannot enable mutations. */
export function createDeploymentProvenanceReader(
  policy: ProvenancePolicy,
  credentials: Credentials,
  fetcher: typeof fetch = fetch,
  overrides: Partial<NetworkLimits> = {},
) {
  const { githubToken, vercelToken } = credentials;
  if (!githubToken?.trim() || !vercelToken?.trim())
    throw new Error("GitHub and Vercel read credentials are required for hosted provenance.");
  policy = Object.freeze({ ...policy });
  const limits = { ...networkDefaults, ...overrides };
  for (const field of Object.keys(networkDefaults) as (keyof NetworkLimits)[])
    requireMatch(
      Number.isSafeInteger(limits[field]) &&
        limits[field] > 0 &&
        limits[field] <= networkDefaults[field],
      "network limit " + field,
    );
  requireMatch(
    /^[a-zA-Z0-9_-]+\/[a-zA-Z0-9_.-]+$/.test(policy.repository) &&
      !policy.repository.endsWith("/.") &&
      !policy.repository.endsWith("/..") &&
      [policy.repositoryId, policy.workflowId, policy.writerId].every(
        (id) => Number.isSafeInteger(id) && id > 0,
      ),
    "protected GitHub repository, workflow and writer",
  );
  requireMatch(
    /^team_[a-zA-Z0-9]+$/.test(policy.teamId) && /^prj_[a-zA-Z0-9]+$/.test(policy.projectId),
    "protected Vercel team and project",
  );
  requireMatch(
    /^(?:[a-z0-9-]+\.)+[a-z][a-z0-9-]+$/.test(policy.productionDomain),
    "protected production domain",
  );

  async function get(url: string, deadline: AbortSignal, token?: string): Promise<unknown> {
    const signal = AbortSignal.any([deadline, AbortSignal.timeout(limits.requestMs)]);
    signal.throwIfAborted();
    const response = await fetcher(url, {
      method: "GET",
      redirect: "error",
      cache: "no-store",
      headers: {
        Accept: "application/json",
        "Cache-Control": "no-cache",
        ...(token ? { Authorization: "Bearer " + token } : {}),
      },
      signal,
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error("Evidence request returned HTTP " + response.status + ".");
    }
    if (!response.body) throw new Error("Evidence response has no body.");
    const reader = response.body.getReader();
    const cancel = () => {
      void reader.cancel().catch(() => undefined);
    };
    signal.addEventListener("abort", cancel, { once: true });
    const chunks: Uint8Array[] = [];
    let bytes = 0;
    try {
      if (Number(response.headers.get("content-length")) > limits.maxBodyBytes)
        throw new Error("Evidence response exceeds the configured size limit.");
      for (;;) {
        signal.throwIfAborted();
        const item = await reader.read();
        if (item.done) break;
        bytes += item.value.byteLength;
        if (bytes > limits.maxBodyBytes)
          throw new Error("Evidence response exceeds the configured size limit.");
        chunks.push(item.value);
      }
      signal.throwIfAborted();
      return JSON.parse(
        new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks)),
      ) as unknown;
    } finally {
      signal.removeEventListener("abort", cancel);
      cancel();
      reader.releaseLock();
    }
  }

  const github = (resource: string, deadline: AbortSignal) =>
    get("https://api.github.com/repos/" + policy.repository + resource, deadline, githubToken);
  const vercel = (resource: string, deadline: AbortSignal) =>
    get(
      "https://api.vercel.com" + resource + "?teamId=" + encodeURIComponent(policy.teamId),
      deadline,
      vercelToken,
    );
  const deadline = () => AbortSignal.timeout(limits.totalMs);

  async function readyDeployment(evidence: DeploymentEvidence, signal: AbortSignal, poll: boolean) {
    const count = poll ? limits.readinessChecks : 1;
    for (let attempt = 0; attempt < count; attempt++) {
      const deployment = object(await vercel("/v13/deployments/" + evidence.deploymentId, signal));
      requireMatch(
        deployment.id === evidence.deploymentId &&
          deployment.projectId === policy.projectId &&
          deployment.target === "production",
        "Vercel project, deployment and target",
      );
      if (deployment.readyState === "READY") return deployment;
      if (
        !["QUEUED", "INITIALIZING", "BUILDING"].includes(String(deployment.readyState)) ||
        attempt === count - 1
      )
        break;
      await wait(limits.readinessDelayMs, undefined, { signal });
    }
    throw new Error("Vercel deployment did not reach READY within its verification budget.");
  }

  async function verifyArtifact(
    evidence: DeploymentEvidence,
    historical: boolean,
    signal: AbortSignal,
    artifactSha256?: string,
  ): Promise<string> {
    checkEvidence(evidence);
    const [deploymentData, runData] = await Promise.all([
      readyDeployment(evidence, signal, !historical),
      github("/actions/runs/" + evidence.runId + "/attempts/" + evidence.attempt, signal),
    ]);
    const deployment = object(deploymentData);
    const run = object(runData);
    requireMatch(
      run.id === evidence.runId &&
        run.run_attempt === evidence.attempt &&
        run.workflow_id === policy.workflowId &&
        object(run.repository).id === policy.repositoryId &&
        object(run.head_repository).id === policy.repositoryId &&
        run.head_branch === "main" &&
        run.event === "push" &&
        run.head_sha === evidence.commitSha &&
        (historical
          ? run.status === "completed" && run.conclusion === "success"
          : run.status === "in_progress"),
      "GitHub workflow attempt",
    );
    const meta = object(deployment.meta);
    requireMatch(
      deployment.id === evidence.deploymentId &&
        deployment.projectId === policy.projectId &&
        deployment.readyState === "READY" &&
        deployment.target === "production" &&
        meta.websiteCommitSha === evidence.commitSha &&
        meta.websiteVersion === evidence.version &&
        meta.websiteRunId === String(evidence.runId) &&
        meta.websiteRunAttempt === String(evidence.attempt) &&
        (artifactSha256 === undefined || meta.websiteArtifactSha256 === artifactSha256),
      "Vercel project, deployment and workflow binding",
    );
    const host = deployment.url;
    requireMatch(
      typeof host === "string" && /^[a-z0-9-]+\.vercel\.app$/.test(host),
      "deployment URL",
    );
    const origin = "https://" + host;
    checkDeploymentIdentity(await get(origin + "/version.json", signal), evidence);
    return origin;
  }

  async function stagedOrigin(
    evidence: DeploymentEvidence,
    signal: AbortSignal,
    artifactSha256?: string,
  ): Promise<string> {
    if (artifactSha256 !== undefined)
      requireMatch(/^[a-f0-9]{64}$/.test(artifactSha256), "artifact digest");
    const origin = await verifyArtifact(evidence, false, signal, artifactSha256);
    const latest = object(await github("/actions/runs/" + evidence.runId, signal));
    requireMatch(
      latest.id === evidence.runId &&
        latest.run_attempt === evidence.attempt &&
        latest.status === "in_progress" &&
        latest.head_sha === evidence.commitSha,
      "current workflow attempt",
    );
    return origin;
  }

  async function registryInventory(
    origin: string,
    expectedNames: readonly string[],
    signal: AbortSignal,
  ): Promise<string> {
    requireMatch(/^https:\/\/[a-z0-9-]+\.vercel\.app$/.test(origin), "staged registry origin");
    const registry = object(await get(origin + "/r/index.json", signal));
    const expected = [...expectedNames].sort();
    const names = Array.isArray(registry.items)
      ? registry.items.map((item: unknown) => object(item).name).sort()
      : [];
    requireMatch(
      expected.length > 0 &&
        names.length === expected.length &&
        names.every((name, index) => name === expected[index]),
      "staged registry inventory",
    );
    return createHash("sha256").update(JSON.stringify(expected)).digest("hex");
  }

  return {
    async readMain(): Promise<string> {
      const ref = object(await github("/git/ref/heads/main", deadline()));
      const commit = object(ref.object);
      const sha = commit.sha;
      requireMatch(
        ref.ref === "refs/heads/main" &&
          commit.type === "commit" &&
          typeof sha === "string" &&
          /^[0-9a-f]{40}$/.test(sha),
        "authoritative main tip",
      );
      return sha;
    },

    verifyStaged: (evidence: DeploymentEvidence, artifactSha256?: string) =>
      stagedOrigin(evidence, deadline(), artifactSha256),

    async verifyBoundStage(
      evidence: DeploymentEvidence,
      artifactId: string,
      expectedNames: readonly string[],
    ) {
      const signal = deadline();
      const origin = await stagedOrigin(evidence, signal, artifactId);
      const registrySha256 = await registryInventory(origin, expectedNames, signal);
      return { deployment: { ...evidence }, artifactId, origin, registrySha256 };
    },

    async verifyHistoricalRelease(baseline: WebsiteReleaseBaseline, record: RecordedDeployment) {
      requireMatch(
        baseline.commit === record.commitSha &&
          baseline.version === record.version &&
          baseline.tag === "website-v" + record.version &&
          Number.isSafeInteger(record.githubDeploymentId) &&
          record.githubDeploymentId > 0 &&
          Number.isSafeInteger(record.githubStatusId) &&
          record.githubStatusId > 0,
        "recorded release boundary",
      );
      const signal = deadline();
      const origin = await verifyArtifact(record, true, signal);
      const resource = "/deployments/" + record.githubDeploymentId;
      const [deploymentData, statusData] = await Promise.all([
        github(resource, signal),
        github(resource + "/statuses/" + record.githubStatusId, signal),
      ]);
      const deployment = object(deploymentData);
      const status = object(statusData);
      const payload = object(deployment.payload);
      requireMatch(
        deployment.id === record.githubDeploymentId &&
          deployment.sha === record.commitSha &&
          deployment.environment === "production" &&
          deployment.production_environment === true &&
          object(deployment.creator).id === policy.writerId &&
          payload.deploymentId === record.deploymentId &&
          payload.runId === record.runId &&
          payload.attempt === record.attempt &&
          payload.version === record.version &&
          status.id === record.githubStatusId &&
          status.state === "success" &&
          status.environment === "production" &&
          object(status.creator).id === policy.writerId &&
          status.environment_url === origin &&
          status.deployment_url === "https://api.github.com/repos/" + policy.repository + resource,
        "protected GitHub deployment and success record",
      );
      return origin;
    },

    async verifyRegistry(origin: string, expectedNames: readonly string[]): Promise<void> {
      await registryInventory(origin, expectedNames, deadline());
    },

    async verifyLive(evidence: DeploymentEvidence): Promise<void> {
      checkEvidence(evidence);
      const signal = deadline();
      const aliasResource = "/v4/aliases/" + policy.productionDomain;
      const verifyMapping = async () => {
        const alias = object(await vercel(aliasResource, signal));
        requireMatch(
          alias.alias === policy.productionDomain &&
            alias.projectId === policy.projectId &&
            alias.deploymentId === evidence.deploymentId,
          "live production domain mapping",
        );
      };
      await verifyMapping();
      checkDeploymentIdentity(
        await get("https://" + policy.productionDomain + "/version.json", signal),
        evidence,
      );
      await verifyMapping();
    },
  };
}
