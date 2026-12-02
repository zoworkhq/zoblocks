import { generateKeyPairSync, sign } from "node:crypto";
import { expect, it } from "vitest";
import { APPROVED_WEBSITE_BOOTSTRAP } from "../scripts/website-version/bootstrap-release";
import {
  evidenceDigest,
  verifyArchivedWebsiteRelease,
  verifyDurablePromotionEvidence,
  type DurableReleaseEvidence,
} from "../scripts/website-version/durable-evidence";

const keys = generateKeyPairSync("ed25519");
const roots = new Map([
  ["fixture", keys.publicKey.export({ format: "pem", type: "spki" }).toString()],
]);
const policy = {
  repository: "example/docs",
  repositoryId: 1,
  workflowId: 2,
  writerId: 3,
  projectId: "prj_fixture",
  teamId: "team_fixture",
  productionDomain: "docs.example.com",
};
const payload: DurableReleaseEvidence = {
  ...policy,
  schema: "zoblocks.website.release.v1",
  tag: "website-v0.2.0",
  version: "0.2.0",
  commitSha: "a".repeat(40),
  deploymentId: "dpl_fixture",
  runId: 4,
  attempt: 1,
  githubDeploymentId: 12,
  githubStatusId: 13,
  origin: "https://artifact.vercel.app",
  verification: {
    kind: "modern",
    artifactSha256: "b".repeat(64),
    registrySha256: "c".repeat(64),
    liveAlias: policy.productionDomain,
  },
};
function signPayload(input: object) {
  const encoded = JSON.stringify(input);
  return {
    keyId: "fixture",
    payload: encoded,
    signature: sign(null, Buffer.from(encoded), keys.privateKey).toString("base64url"),
  };
}
function release(input = payload) {
  const signed = signPayload(input);
  return {
    signed,
    record: {
      tag: input.tag,
      commit: input.commitSha,
      evidence: { ...input, durableDigest: evidenceDigest(signed) },
    },
  };
}

it("verifies the exact archived deployment after transient provider IDs expire", () => {
  const { record, signed } = release();
  // The protected record verifies offline. No GitHub status or workflow lookup is available.
  expect(verifyArchivedWebsiteRelease(record, [signed], roots, policy)).toEqual(payload);
  expect(() =>
    verifyArchivedWebsiteRelease(
      {
        ...record,
        evidence: { ...record.evidence, deploymentId: "dpl_other" },
      },
      [signed],
      roots,
      policy,
    ),
  ).toThrow("different deployment");
});

it("rejects missing, duplicated, tampered, unsigned and untrusted archived evidence", () => {
  const { record, signed } = release();
  expect(() => verifyArchivedWebsiteRelease(record, [], roots, policy)).toThrow("unavailable");
  expect(() => verifyArchivedWebsiteRelease(record, [signed, signed], roots, policy)).toThrow(
    "Conflicting",
  );
  expect(() =>
    verifyArchivedWebsiteRelease(
      record,
      [{ ...signed, payload: signed.payload.replace("dpl_fixture", "dpl_tampered") }],
      roots,
      policy,
    ),
  ).toThrow("signature");
  expect(() =>
    verifyArchivedWebsiteRelease(record, [{ ...signed, signature: "" }], roots, policy),
  ).toThrow("Malformed");
  expect(() => verifyArchivedWebsiteRelease(record, [signed], new Map(), policy)).toThrow(
    "untrusted",
  );
  expect(() =>
    verifyArchivedWebsiteRelease(record, [signed], roots, { ...policy, writerId: 100 }),
  ).toThrow("writerId");
  expect(() =>
    verifyArchivedWebsiteRelease(
      { ...record, evidence: { ...record.evidence, durableDigest: "b".repeat(64) } },
      [signed],
      roots,
      policy,
    ),
  ).toThrow("digest");
});

it("limits signed legacy evidence to the exact independently reviewed bootstrap", () => {
  const verification = { kind: "historical-bootstrap" as const, reviewReference: "fixture-review" };
  const { signed, record } = release({ ...payload, verification });
  expect(() => verifyArchivedWebsiteRelease(record, [signed], roots, policy)).toThrow(
    "exact bootstrap",
  );
  const bootstrap = release({
    ...payload,
    verification,
    tag: APPROVED_WEBSITE_BOOTSTRAP.tag,
    version: APPROVED_WEBSITE_BOOTSTRAP.version,
    commitSha: APPROVED_WEBSITE_BOOTSTRAP.commit,
  });
  expect(
    verifyArchivedWebsiteRelease(bootstrap.record, [bootstrap.signed], roots, policy).verification,
  ).toEqual(verification);
});

it("binds protected promotion approval to the authenticated push and workflow attempt", () => {
  const push = { before: "a".repeat(40), after: "b".repeat(40), runId: 4, attempt: 2 };
  const approvedDev = "c".repeat(40);
  const signed = signPayload({
    ...policy,
    ...push,
    approvedDev,
    schema: "zoblocks.website.promotion.v1",
    approvalReference: "approved-pr",
  });
  expect(verifyDurablePromotionEvidence(signed, roots, policy, push)).toEqual({
    ...push,
    approvedDev,
  });
  expect(() =>
    verifyDurablePromotionEvidence(signed, roots, policy, { ...push, attempt: 3 }),
  ).toThrow("authenticated push");
});
