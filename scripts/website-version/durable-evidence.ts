import { createHash, createPublicKey, verify } from "node:crypto";
import { isApprovedWebsiteBootstrap } from "./bootstrap-release";
import type { ProvenancePolicy, RecordedDeployment } from "./deployment-provenance";
import type { PromotionLineage, ReleaseRecord } from "./production-lifecycle";
import type { WebsiteReleaseBaseline } from "./release-baseline";

export interface EvidenceEnvelope {
  keyId: string;
  payload: string;
  signature: string;
}

export type EvidenceRoots = ReadonlyMap<string, string>;

interface EvidenceScope {
  repository: string;
  repositoryId: number;
  workflowId: number;
  writerId: number;
  teamId: string;
  projectId: string;
  productionDomain: string;
}

export interface DurableReleaseEvidence extends EvidenceScope, RecordedDeployment {
  schema: "zoblocks.website.release.v1";
  tag: string;
  origin: string;
  verification:
    | { kind: "modern"; artifactSha256: string; registrySha256: string; liveAlias: string }
    | { kind: "historical-bootstrap"; reviewReference: string };
}

export interface DurablePromotionEvidence extends EvidenceScope, PromotionLineage {
  schema: "zoblocks.website.promotion.v1";
  approvalReference: string;
}

function check(value: unknown, message: string): asserts value {
  if (!value) throw new Error(message);
}

function object(value: unknown): Record<string, unknown> {
  check(
    typeof value === "object" && value !== null && !Array.isArray(value),
    "Malformed signed evidence.",
  );
  return value as Record<string, unknown>;
}

function scope(raw: Record<string, unknown>, policy: ProvenancePolicy): void {
  for (const field of [
    "repository",
    "repositoryId",
    "workflowId",
    "writerId",
    "teamId",
    "projectId",
    "productionDomain",
  ] as const)
    check(raw[field] === policy[field], "Signed evidence disagrees with protected " + field + ".");
}

function decode(envelope: EvidenceEnvelope, roots: EvidenceRoots): Record<string, unknown> {
  check(
    envelope &&
      typeof envelope.keyId === "string" &&
      typeof envelope.payload === "string" &&
      typeof envelope.signature === "string" &&
      Buffer.byteLength(envelope.payload, "utf8") <= 32_768 &&
      /^[A-Za-z0-9_-]{86}$/.test(envelope.signature),
    "Malformed signed evidence envelope.",
  );
  const pem = roots.get(envelope.keyId);
  check(pem, "Evidence signing key is unavailable or untrusted.");
  const key = createPublicKey(pem);
  const signature = Buffer.from(envelope.signature, "base64url");
  check(
    key.asymmetricKeyType === "ed25519" &&
      signature.toString("base64url") === envelope.signature &&
      verify(null, Buffer.from(envelope.payload, "utf8"), key, signature),
    "Evidence signature is invalid.",
  );
  return object(JSON.parse(envelope.payload) as unknown);
}

function positive(value: unknown): boolean {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

function sha(value: unknown): boolean {
  return typeof value === "string" && /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(value);
}

function digest(value: unknown): boolean {
  return typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
}

export function evidenceDigest(envelope: EvidenceEnvelope): string {
  return createHash("sha256")
    .update(JSON.stringify([envelope.keyId, envelope.payload, envelope.signature]))
    .digest("hex");
}

/** Verify archived bytes without querying short-lived provider history. */
export function verifyDurableReleaseEvidence(
  records: readonly EvidenceEnvelope[],
  roots: EvidenceRoots,
  policy: ProvenancePolicy,
  baseline: WebsiteReleaseBaseline,
  expected: RecordedDeployment,
  expectedDigest: string,
): DurableReleaseEvidence {
  check(
    records.length === 1,
    records.length ? "Conflicting durable evidence." : "Durable evidence unavailable.",
  );
  const envelope = records[0]!;
  const raw = decode(envelope, roots);
  check(
    digest(expectedDigest) && evidenceDigest(envelope) === expectedDigest,
    "Durable evidence digest differs from the protected release record.",
  );
  scope(raw, policy);
  check(
    raw.schema === "zoblocks.website.release.v1" &&
      raw.tag === baseline.tag &&
      baseline.tag === "website-v" + baseline.version &&
      raw.commitSha === baseline.commit &&
      sha(raw.commitSha) &&
      raw.version === baseline.version &&
      /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(baseline.version) &&
      typeof raw.deploymentId === "string" &&
      /^dpl_[A-Za-z0-9]+$/.test(raw.deploymentId) &&
      typeof raw.origin === "string" &&
      /^https:\/\/[a-z0-9-]+\.vercel\.app$/.test(raw.origin),
    "Signed release evidence does not match the release boundary.",
  );
  for (const field of [
    "commitSha",
    "version",
    "deploymentId",
    "runId",
    "attempt",
    "githubDeploymentId",
    "githubStatusId",
  ] as const)
    check(
      raw[field] === expected[field],
      "Signed release evidence identifies a different deployment.",
    );
  for (const field of ["runId", "attempt", "githubDeploymentId", "githubStatusId"] as const)
    check(positive(raw[field]), "Signed release evidence has an invalid provider ID.");
  const verification = object(raw.verification);
  if (verification.kind === "historical-bootstrap") {
    check(
      isApprovedWebsiteBootstrap(baseline) &&
        typeof verification.reviewReference === "string" &&
        verification.reviewReference.trim(),
      "Historical evidence requires the exact bootstrap and a protected review reference.",
    );
  } else {
    check(
      verification.kind === "modern" &&
        digest(verification.artifactSha256) &&
        digest(verification.registrySha256) &&
        verification.liveAlias === policy.productionDomain,
      "Signed release evidence lacks verified artifact, registry or live alias binding.",
    );
  }
  return raw as unknown as DurableReleaseEvidence;
}

/** Verify an independent approval from the configured protected writer. */
export function verifyDurablePromotionEvidence(
  envelope: EvidenceEnvelope,
  roots: EvidenceRoots,
  policy: ProvenancePolicy,
  push: Pick<PromotionLineage, "before" | "after" | "runId" | "attempt">,
): PromotionLineage {
  const raw = decode(envelope, roots);
  scope(raw, policy);
  check(
    raw.schema === "zoblocks.website.promotion.v1" &&
      typeof raw.approvalReference === "string" &&
      raw.approvalReference.trim() &&
      sha(raw.before) &&
      sha(raw.after) &&
      sha(raw.approvedDev) &&
      positive(raw.runId) &&
      positive(raw.attempt) &&
      raw.before === push.before &&
      raw.after === push.after &&
      raw.runId === push.runId &&
      raw.attempt === push.attempt,
    "Signed approval disagrees with the authenticated push or attempt.",
  );
  return {
    before: push.before,
    after: push.after,
    approvedDev: raw.approvedDev as string,
    runId: push.runId,
    attempt: push.attempt,
  };
}

export function verifyArchivedWebsiteRelease(
  release: ReleaseRecord,
  records: readonly EvidenceEnvelope[],
  roots: EvidenceRoots,
  policy: ProvenancePolicy,
): DurableReleaseEvidence {
  check(release.evidence.durableDigest, "Release tag lacks a protected durable evidence digest.");
  return verifyDurableReleaseEvidence(
    records,
    roots,
    policy,
    { tag: release.tag, commit: release.commit, version: release.evidence.version },
    release.evidence,
    release.evidence.durableDigest,
  );
}
