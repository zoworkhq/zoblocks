import { execFileSync } from "node:child_process";
import type { DeploymentEvidence, RecordedDeployment } from "./deployment-provenance";
import { validateWebsiteProductionVersion } from "./production-validation";
import type { WebsiteReleaseBaseline } from "./release-baseline";

export const WEBSITE_PRODUCTION_MUTATIONS_APPROVED = false;

export function assertWebsiteProductionMutationsApproved(): void {
  if (!WEBSITE_PRODUCTION_MUTATIONS_APPROVED)
    throw new Error("Hosted production mutations require separately approved activation.");
}

export interface BuiltWebsiteArtifact {
  commitSha: string;
  version: string;
  artifactId: string;
}

export interface ReleaseRecord {
  tag: string;
  commit: string;
  evidence: RecordedDeployment;
}

export interface PromotionLineage {
  before: string;
  after: string;
  approvedDev: string;
  runId: number;
  attempt: number;
}

export interface VerifiedStage {
  deployment: DeploymentEvidence;
  artifactId: string;
  origin: string;
}

export interface VerifiedRegistry extends VerifiedStage {
  registrySha256: string;
}

export type LiveDeploymentState =
  | { promotion: "unknown" }
  | {
      promotion: "confirmed";
      deployment: DeploymentEvidence;
      liveVerification: "pending" | "verified";
      evidence?: RecordedDeployment;
      releaseTag: "required" | "not-required";
      synchronization: "pending" | "complete" | "not-required";
    };

export interface SimulationServices {
  verifyRelease(baseline: WebsiteReleaseBaseline): Promise<DeploymentEvidence>;
  readPromotion(): Promise<PromotionLineage>;
  readMain(): Promise<string>;
  readBoundary(): Promise<WebsiteReleaseBaseline>;
  readLive(): Promise<LiveDeploymentState>;
  build(commitSha: string, version: string): Promise<BuiltWebsiteArtifact>;
  stage(artifact: BuiltWebsiteArtifact): Promise<DeploymentEvidence>;
  verifyStaged(deployment: DeploymentEvidence): Promise<VerifiedStage>;
  verifyRegistry(stage: VerifiedStage): Promise<VerifiedRegistry>;
  beginPromotion(intent: {
    stage: VerifiedRegistry;
    lineage: PromotionLineage;
    baseline: WebsiteReleaseBaseline;
    previousLive: DeploymentEvidence;
  }): Promise<void>;
  promote(deploymentId: string): Promise<void>;
  verifyLive(deployment: DeploymentEvidence): Promise<void>;
  recordDeployment(deployment: DeploymentEvidence): Promise<RecordedDeployment>;
  verifyPublishedEvidence(evidence: RecordedDeployment): Promise<void>;
  readTag(tag: string): Promise<ReleaseRecord | undefined>;
  createTagIfAbsent(record: ReleaseRecord): Promise<void>;
  verifyTag(record: ReleaseRecord): Promise<void>;
  synchronize(boundary: WebsiteReleaseBaseline): Promise<"pending" | "complete">;
}

export function formatWebsiteReleaseAnnotation(record: ReleaseRecord): string {
  const { evidence } = record;
  if (record.tag !== "website-v" + evidence.version || record.commit !== evidence.commitSha)
    throw new Error("Cannot annotate a tag with mismatched deployment evidence.");
  return [
    "Website release " + evidence.version,
    "",
    "Commit: " + record.commit,
    "Vercel deployment: " + evidence.deploymentId,
    "GitHub workflow run: " + evidence.runId,
    "GitHub workflow attempt: " + evidence.attempt,
    "GitHub deployment: " + evidence.githubDeploymentId,
    "GitHub deployment status: " + evidence.githubStatusId,
    ...(evidence.durableDigest ? ["Durable evidence SHA-256: " + evidence.durableDigest] : []),
  ].join("\n");
}

export function readWebsiteReleaseRecord(
  repository: string,
  boundary: WebsiteReleaseBaseline,
): ReleaseRecord {
  const raw = execFileSync("git", ["cat-file", "tag", "refs/tags/" + boundary.tag], {
    cwd: repository,
    encoding: "utf8",
    env: { ...process.env, GIT_NO_LAZY_FETCH: "1", GIT_NO_REPLACE_OBJECTS: "1" },
  });
  const separator = raw.indexOf("\n\n");
  const header = raw.slice(0, separator).split("\n");
  if (
    separator < 0 ||
    header[0] !== "object " + boundary.commit ||
    header[1] !== "type commit" ||
    header[2] !== "tag " + boundary.tag
  )
    throw new Error("Website release tag annotation does not identify the exact boundary.");
  const message = raw.slice(separator + 2).trimEnd();
  const match =
    /^Website release [^\n]+\n\nCommit: [^\n]+\nVercel deployment: (dpl_[a-zA-Z0-9]+)\nGitHub workflow run: ([1-9]\d*)\nGitHub workflow attempt: ([1-9]\d*)\nGitHub deployment: ([1-9]\d*)\nGitHub deployment status: ([1-9]\d*)(?:\nDurable evidence SHA-256: ([a-f0-9]{64}))?$/.exec(
      message,
    );
  if (!match || match.slice(2, 6).some((value) => !Number.isSafeInteger(Number(value))))
    throw new Error("Website release tag lacks supported durable deployment references.");
  const record = {
    tag: boundary.tag,
    commit: boundary.commit,
    evidence: {
      commitSha: boundary.commit,
      version: boundary.version,
      deploymentId: match[1]!,
      runId: Number(match[2]),
      attempt: Number(match[3]),
      githubDeploymentId: Number(match[4]),
      githubStatusId: Number(match[5]),
      ...(match[6] ? { durableDigest: match[6] } : {}),
    },
  };
  if (formatWebsiteReleaseAnnotation(record) !== message)
    throw new Error("Website release tag annotation disagrees with the release boundary.");
  return record;
}

type LifecyclePhase =
  | "validation"
  | "provenance"
  | "freshness"
  | "build"
  | "staging"
  | "staged-verification"
  | "registry-verification"
  | "promotion"
  | "live-verification"
  | "recording"
  | "synchronization"
  | "complete";

function sameBoundary(a: WebsiteReleaseBaseline, b: WebsiteReleaseBaseline): boolean {
  return a.tag === b.tag && a.commit === b.commit && a.version === b.version;
}

function sameDeployment(a: DeploymentEvidence, b: DeploymentEvidence): boolean {
  return (
    a.commitSha === b.commitSha &&
    a.version === b.version &&
    a.deploymentId === b.deploymentId &&
    a.runId === b.runId &&
    a.attempt === b.attempt
  );
}

function parents(repository: string, sha: string): string[] {
  return execFileSync("git", ["show", "-s", "--format=%P", sha], {
    cwd: repository,
    encoding: "utf8",
  })
    .trim()
    .split(" ");
}

function sameRecord(a: RecordedDeployment, b: RecordedDeployment): boolean {
  return (
    sameDeployment(a, b) &&
    a.githubDeploymentId === b.githubDeploymentId &&
    a.githubStatusId === b.githubStatusId &&
    a.durableDigest === b.durableDigest
  );
}

function sameStage(a: VerifiedStage, b: VerifiedStage): boolean {
  return (
    sameDeployment(a.deployment, b.deployment) &&
    a.artifactId === b.artifactId &&
    a.origin === b.origin
  );
}

/** Simulation only. Real mutation entry points must independently enforce protected authorization. */
export async function simulateProductionLifecycle(
  input: { repository: string; target: string; previousMain?: string },
  services: SimulationServices,
) {
  let phase: LifecyclePhase = "validation";
  let deployment: DeploymentEvidence | undefined;
  let releaseRecorded = false;
  let releaseTag: "unknown" | "not-required" | "pending" | "recorded" = "unknown";
  let liveVerified = false;
  let evidencePublished = false;
  let promotion: "not-attempted" | "unknown" | "confirmed" = "not-attempted";
  let synchronization: "not-required" | "pending" | "complete" = "not-required";
  try {
    const validation = validateWebsiteProductionVersion(input.repository, input.target);
    const { targetCommit, baseline, expectedVersion } = validation;
    if (!validation.versionCorrect || !targetCommit || !baseline || !expectedVersion)
      throw new Error(validation.diagnostics.join(" "));
    const lineage = await services.readPromotion();
    const ancestry = parents(input.repository, targetCommit);
    if (
      ancestry.length !== 2 ||
      lineage.after !== targetCommit ||
      ancestry[0] !== lineage.before ||
      ancestry[1] !== lineage.approvedDev ||
      !Number.isSafeInteger(lineage.runId) ||
      lineage.runId < 1 ||
      !Number.isSafeInteger(lineage.attempt) ||
      lineage.attempt < 1
    )
      throw new Error(
        "Production promotion requires trusted push, dev parent and workflow attempt evidence.",
      );

    const tag = "website-v" + expectedVersion;
    const required = expectedVersion !== baseline.version;
    releaseTag = required ? "pending" : "not-required";
    const boundary = required ? { tag, version: expectedVersion, commit: targetCommit } : baseline;
    const currentMain = async () => {
      if ((await services.readMain()) !== targetCommit)
        throw new Error("Production revision was superseded by authoritative main.");
    };
    const currentBoundary = async () => {
      await currentMain();
      if (!sameBoundary(await services.readBoundary(), baseline))
        throw new Error("Verified release boundary changed after version validation.");
    };
    const checkTag = async (name: string, commit: string, evidence: RecordedDeployment) => {
      const record = await services.readTag(name);
      if (!record) return false;
      if (record.tag !== name || record.commit !== commit || !sameRecord(record.evidence, evidence))
        throw new Error("Existing release tag conflicts with the verified deployment.");
      await services.verifyTag(record);
      return true;
    };

    phase = "provenance";
    const historical = await services.verifyRelease(baseline);
    if (historical.commitSha !== baseline.commit || historical.version !== baseline.version)
      throw new Error("Historical deployment does not match the verified release boundary.");
    phase = "freshness";
    await currentMain();
    const live = await services.readLive();
    if (live.promotion === "unknown") {
      promotion = "unknown";
      throw new Error("Live production is unrecorded or unexpected. Reconcile it before staging.");
    }
    const exact =
      live.deployment.commitSha === targetCommit && live.deployment.version === expectedVersion;
    const liveTag = "website-v" + live.deployment.version;
    const historicalMatch = sameDeployment(live.deployment, historical);
    const published =
      live.evidence !== undefined &&
      sameDeployment(live.evidence, live.deployment) &&
      /^[a-f0-9]{64}$/.test(live.evidence.durableDigest ?? "");
    if (live.evidence) {
      if (!published)
        throw new Error("Durable evidence disagrees with the live deployment identity.");
      await services.verifyPublishedEvidence(live.evidence);
    }
    if (live.deployment.commitSha === historical.commitSha && !historicalMatch)
      throw new Error(
        "Live production has an unexpected deployment ID for the recorded release SHA.",
      );
    if (live.deployment.commitSha === targetCommit && !exact)
      throw new Error("Live production version disagrees with the exact candidate SHA.");

    if (!exact) {
      await currentBoundary();
      if (
        live.liveVerification !== "verified" ||
        (!historicalMatch && !published) ||
        (live.deployment.version !== baseline.version && live.releaseTag !== "required") ||
        (live.releaseTag === "required" &&
          (!live.evidence ||
            !(await checkTag(liveTag, live.deployment.commitSha, live.evidence)))) ||
        live.synchronization === "pending"
      )
        throw new Error(
          "Live production has an unresolved release or synchronization; recover it before staging.",
        );
      phase = "build";
      const artifact = await services.build(targetCommit, expectedVersion);
      if (
        !/^[a-f0-9]{64}$/.test(artifact.artifactId) ||
        artifact.commitSha !== targetCommit ||
        artifact.version !== expectedVersion
      )
        throw new Error("Build produced an artifact for a different revision or version.");
      phase = "staging";
      deployment = await services.stage(artifact);
      if (
        deployment.commitSha !== targetCommit ||
        deployment.version !== expectedVersion ||
        deployment.runId !== lineage.runId ||
        deployment.attempt !== lineage.attempt
      )
        throw new Error(
          "Staging produced an artifact for a different revision, version or attempt.",
        );
      phase = "staged-verification";
      const staged = await services.verifyStaged(deployment);
      if (
        !sameDeployment(staged.deployment, deployment) ||
        staged.artifactId !== artifact.artifactId ||
        !/^https:\/\/[a-z0-9-]+\.vercel\.app$/.test(staged.origin)
      )
        throw new Error(
          "Staged identity does not bind the built artifact and its deployment origin.",
        );
      phase = "registry-verification";
      const registry = await services.verifyRegistry(staged);
      if (!sameStage(staged, registry) || !/^[a-f0-9]{64}$/.test(registry.registrySha256))
        throw new Error("Registry verification belongs to a different staged artifact or origin.");
      phase = "freshness";
      if (!sameStage(staged, await services.verifyStaged(deployment)))
        throw new Error("Staged evidence changed before promotion.");
      const currentLineage = await services.readPromotion();
      if (
        currentLineage.before !== lineage.before ||
        currentLineage.after !== lineage.after ||
        currentLineage.approvedDev !== lineage.approvedDev ||
        currentLineage.runId !== lineage.runId ||
        currentLineage.attempt !== lineage.attempt
      )
        throw new Error("Authenticated promotion lineage changed before promotion.");
      const liveBeforePromotion = await services.readLive();
      if (
        liveBeforePromotion.promotion !== "confirmed" ||
        !sameDeployment(liveBeforePromotion.deployment, live.deployment) ||
        liveBeforePromotion.liveVerification !== live.liveVerification ||
        liveBeforePromotion.releaseTag !== live.releaseTag ||
        liveBeforePromotion.synchronization !== live.synchronization ||
        (live.evidence
          ? !liveBeforePromotion.evidence ||
            !sameRecord(liveBeforePromotion.evidence, live.evidence)
          : liveBeforePromotion.evidence !== undefined)
      )
        throw new Error("Live deployment changed before promotion.");
      await currentBoundary();
      phase = "promotion";
      promotion = "unknown";
      await services.beginPromotion({
        stage: registry,
        lineage,
        baseline,
        previousLive: live.deployment,
      });
      await currentBoundary();
      await services.promote(staged.deployment.deploymentId);
      promotion = "confirmed";
    } else {
      promotion = "confirmed";
      deployment = live.deployment;
    }

    phase = "live-verification";
    await services.verifyLive(deployment);
    liveVerified = true;
    synchronization = exact && live.synchronization === "complete" ? "complete" : "pending";
    phase = "recording";
    await currentMain();
    const beforePublication = await services.readBoundary();
    if (
      !sameBoundary(beforePublication, baseline) &&
      (!exact ||
        !live.evidence ||
        !sameBoundary(beforePublication, boundary) ||
        !(await checkTag(tag, targetCommit, live.evidence)))
    )
      throw new Error("Verified release boundary changed before evidence publication.");
    const evidence =
      exact && live.evidence ? live.evidence : await services.recordDeployment(deployment);
    if (
      !sameDeployment(evidence, deployment) ||
      !Number.isSafeInteger(evidence.githubDeploymentId) ||
      evidence.githubDeploymentId <= 0 ||
      !Number.isSafeInteger(evidence.githubStatusId) ||
      evidence.githubStatusId <= 0 ||
      !/^[a-f0-9]{64}$/.test(evidence.durableDigest ?? "")
    )
      throw new Error("Durable production evidence does not bind the verified deployment.");
    await services.verifyPublishedEvidence(evidence);
    evidencePublished = true;
    if (required) {
      const recorded = () => checkTag(tag, targetCommit, evidence);
      if (!(await recorded())) {
        await services.verifyLive(deployment);
        try {
          await currentBoundary();
          await services.createTagIfAbsent({ tag, commit: targetCommit, evidence });
        } catch (error) {
          if (!(await recorded())) throw error;
        }
        if (!(await recorded())) throw new Error("Release tag creation was not confirmed.");
      }
      await currentMain();
      const current = await services.readBoundary();
      if (!sameBoundary(current, boundary))
        throw new Error("Verified release boundary changed during tag recording.");
      releaseRecorded = true;
      releaseTag = "recorded";
    } else {
      await currentBoundary();
      releaseRecorded = baseline.commit === targetCommit && sameDeployment(historical, deployment);
      if (releaseRecorded) releaseTag = "recorded";
    }

    phase = "synchronization";
    if (synchronization === "pending") synchronization = await services.synchronize(boundary);
    if (synchronization !== "complete")
      throw new Error("Release synchronization is pending authoritative dev ancestry.");
    return {
      status: "simulated" as const,
      phase: "complete" as const,
      deployment,
      releaseRecorded,
      releaseTag,
      liveVerified,
      evidencePublished,
      synchronization,
      promotion,
    };
  } catch (error) {
    return {
      status: "blocked" as const,
      phase,
      deployment,
      releaseRecorded,
      releaseTag,
      liveVerified,
      evidencePublished,
      synchronization,
      promotion,
      diagnostic: error instanceof Error ? error.message : String(error),
    };
  }
}

export function planWebsiteSynchronization(
  boundary: WebsiteReleaseBaseline,
  dev: string,
  main: string,
  isAncestor: (ancestor: string, descendant: string) => boolean,
  openRequests: readonly { base: string; head: string; commit: string }[],
) {
  if (!isAncestor(boundary.commit, main))
    return {
      status: "blocked",
      reason: "Verified boundary is absent from authoritative main.",
    } as const;
  if (isAncestor(boundary.commit, dev)) return { status: "current" } as const;
  const head = "website-sync/" + boundary.commit;
  const matching = openRequests.filter(
    (request) => request.base === "dev" && request.head === head,
  );
  if (matching.length > 1 || matching.some((request) => request.commit !== boundary.commit))
    return {
      status: "blocked",
      reason: "Conflicting synchronization requests require review.",
    } as const;
  return {
    status: matching.length ? "reuse-review" : "open-review",
    base: "dev",
    head,
    commit: boundary.commit,
  } as const;
}

export interface SyncDiscovery {
  repositoryId: number;
  complete: boolean;
  dev: string;
  main: string;
  branch?: { name: string; commit: string };
  requests: readonly { base: string; head: string; commit: string; headRepositoryId: number }[];
  mergeability: "clean" | "conflict" | "unknown";
}

/** Plan from complete authoritative discovery. The caller still rechecks immediately before a write. */
export function planAuthoritativeSynchronization(
  boundary: WebsiteReleaseBaseline,
  discovery: SyncDiscovery,
  expectedRepositoryId: number,
  expectedDev: string,
  isAncestor: (ancestor: string, descendant: string) => boolean,
) {
  const blocked = (reason: string) => ({ status: "blocked", reason }) as const;
  if (!discovery.complete || discovery.repositoryId !== expectedRepositoryId)
    return blocked(
      "Synchronization branch and PR discovery is incomplete or from another repository.",
    );
  if (discovery.dev !== expectedDev)
    return blocked("Authoritative dev changed after synchronization discovery.");
  if (!isAncestor(boundary.commit, discovery.main))
    return blocked("Verified boundary is absent from authoritative main.");
  if (isAncestor(boundary.commit, discovery.dev)) return { status: "current" } as const;
  const name = "website-sync/" + boundary.commit;
  const requests = discovery.requests.filter((item) => item.head === name);
  if (
    requests.some((item) => item.headRepositoryId !== expectedRepositoryId || item.base !== "dev")
  )
    return blocked("Synchronization PR head ownership or target is ambiguous.");
  if (
    discovery.branch &&
    (discovery.branch.name !== name || discovery.branch.commit !== boundary.commit)
  )
    return blocked("Synchronization branch has an unexpected identity.");
  if (Boolean(discovery.branch) !== Boolean(requests.length))
    return blocked(
      "Synchronization branch and PR state disagree; recover the orphan before continuing.",
    );
  if (discovery.mergeability !== "clean")
    return blocked("Synchronization mergeability is conflicting or unverified.");
  return planWebsiteSynchronization(boundary, discovery.dev, discovery.main, isAncestor, requests);
}
