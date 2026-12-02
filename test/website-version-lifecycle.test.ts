import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { resolveBuildCommit } from "../apps/docs/next.config";
import { SITE_VERSION } from "../apps/docs/src/lib/site-version";
import { planWebsiteVersionPreparation } from "../scripts/website-version/preparation";
import {
  assertWebsiteProductionMutationsApproved,
  formatWebsiteReleaseAnnotation,
  planWebsiteSynchronization,
  readWebsiteReleaseRecord,
  simulateProductionLifecycle,
  WEBSITE_PRODUCTION_MUTATIONS_APPROVED,
  type LiveDeploymentState,
  type ReleaseRecord,
  type SimulationServices,
} from "../scripts/website-version/production-lifecycle";
import { validateWebsiteProductionVersion } from "../scripts/website-version/production-validation";
import { discoverWebsiteReleaseBaseline } from "../scripts/website-version/release-baseline";
import { SITE_VERSION_PATH } from "../scripts/website-version/site-version-source";

const fixtures: string[] = [];
const page = "apps/docs/src/app/page.mdx";
function git(repo: string, ...args: string[]) {
  return execFileSync("git", args, { cwd: repo, encoding: "utf8" }).trim();
}
function write(repo: string, file: string, content: string) {
  const target = path.join(repo, file);
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, content);
}
function commit(repo: string, message: string) {
  git(repo, "add", "-A");
  git(repo, "commit", "-qm", message, "--allow-empty");
  return git(repo, "rev-parse", "HEAD");
}
function fixture(version = "0.2.0") {
  const repo = mkdtempSync(path.join(os.tmpdir(), "website-lifecycle-"));
  fixtures.push(repo);
  git(repo, "init", "-qb", "main");
  git(repo, "config", "user.name", "Fixture");
  git(repo, "config", "user.email", "fixture@example.invalid");
  write(repo, "package.json", '{"name":"fixture","private":true}');
  write(repo, "apps/docs/package.json", '{"name":"@zoblocks/docs","private":true}');
  write(repo, page, "# Baseline\n");
  write(repo, SITE_VERSION_PATH, `export const SITE_VERSION = "${SITE_VERSION}";\n`);
  const previousMain = commit(repo, "chore: seed release");
  git(repo, "tag", "website-v" + SITE_VERSION);
  git(repo, "switch", "-qc", "dev");
  if (version !== SITE_VERSION) write(repo, page, "# Feature\n");
  const dev = commit(
    repo,
    version === SITE_VERSION ? "chore: maintenance" : "feat(docs): add feature",
  );
  const plan = planWebsiteVersionPreparation(repo, dev);
  expect(plan.candidateVersion).toBe(version);
  if (version !== SITE_VERSION) {
    git(repo, "switch", "-qc", "version-pr");
    write(repo, SITE_VERSION_PATH, `export const SITE_VERSION = "${version}";\n`);
    commit(repo, "chore: prepare website version");
    git(repo, "switch", "-q", "dev");
    git(repo, "merge", "-q", "--no-ff", "version-pr", "-m", "Merge version PR");
  }
  git(repo, "switch", "-qc", "synthetic-pr", "main");
  git(repo, "merge", "-q", "--no-ff", "dev", "-m", "Synthetic promotion");
  expect(validateWebsiteProductionVersion(repo, "HEAD").versionCorrect).toBe(true);
  git(repo, "switch", "-q", "main");
  git(repo, "merge", "-q", "--no-ff", "dev", "-m", "Merge dev");
  const target = git(repo, "rev-parse", "HEAD");
  return { repo, previousMain, target, version, repository: repo };
}

function serviceFixture(input: ReturnType<typeof fixture>) {
  const { repo, previousMain, target } = input;
  let live = {
    commitSha: previousMain,
    version: SITE_VERSION,
    deploymentId: "dpl_old",
    runId: 1,
    attempt: 1,
  };
  const original = live;
  let liveState: LiveDeploymentState = {
    promotion: "confirmed",
    deployment: live,
    liveVerification: "verified",
    releaseTag: "not-required",
    synchronization: "not-required",
  };
  let artifactId = "";
  let staged = live;
  const tags = new Map<string, ReleaseRecord>();
  const services = {
    verifyRelease: vi.fn<SimulationServices["verifyRelease"]>(
      async (baseline) => tags.get(baseline.tag)?.evidence ?? original,
    ),
    readPromotion: vi.fn(async () => ({
      before: previousMain,
      after: target,
      approvedDev: git(repo, "rev-parse", target + "^2"),
      runId: 2,
      attempt: 1,
    })),
    readMain: vi.fn(async () => target),
    readBoundary: vi.fn(async () => discoverWebsiteReleaseBaseline(repo, target)),
    readLive: vi.fn(async () => liveState),
    build: vi.fn(async (commitSha: string, version: string) => {
      expect(
        resolveBuildCommit(repo, { NODE_ENV: "production", WEBSITE_BUILD_SHA: commitSha }),
      ).toBe(commitSha);
      return { commitSha, version, artifactId: commitSha.padEnd(64, "0") };
    }),
    stage: vi.fn(async ({ commitSha, version, artifactId: digest }) => {
      expect(digest).toBe(commitSha.padEnd(64, "0"));
      artifactId = digest;
      staged = { commitSha, version, deploymentId: "dpl_verified", runId: 2, attempt: 1 };
      return staged;
    }),
    verifyStaged: vi.fn<SimulationServices["verifyStaged"]>(async (value) => {
      expect(value).toEqual(staged);
      return { deployment: staged, artifactId, origin: "https://fixture.vercel.app" };
    }),
    verifyRegistry: vi.fn<SimulationServices["verifyRegistry"]>(async (verified) => ({
      ...verified,
      registrySha256: "4".repeat(64),
    })),
    beginPromotion: vi.fn(async () => {
      liveState = { promotion: "unknown" };
    }),
    promote: vi.fn(async (id) => {
      expect(id).toBe(staged.deploymentId);
      live = staged;
      liveState = {
        promotion: "confirmed",
        deployment: live,
        liveVerification: "pending",
        releaseTag: live.version === SITE_VERSION ? "not-required" : "required",
        synchronization: "pending",
      };
    }),
    verifyLive: vi.fn(async (value) => expect(value).toEqual(live)),
    recordDeployment: vi.fn(async (evidence) => {
      const durable = {
        ...evidence,
        githubDeploymentId: 21,
        githubStatusId: 22,
        durableDigest: "e".repeat(64),
      };
      if (liveState.promotion !== "confirmed") throw new Error("Fixture live state unknown");
      liveState = { ...liveState, liveVerification: "verified", evidence: durable };
      return durable;
    }),
    verifyPublishedEvidence: vi.fn(async () => undefined),
    readTag: vi.fn(async (tag) => tags.get(tag)),
    createTagIfAbsent: vi.fn(async (record) => {
      git(
        repo,
        "tag",
        "-a",
        record.tag,
        record.commit,
        "-m",
        formatWebsiteReleaseAnnotation(record),
      );
      tags.set(record.tag, record);
    }),
    verifyTag: vi.fn(async (record) => {
      expect(git(repo, "cat-file", "-t", record.tag)).toBe("tag");
      expect(git(repo, "rev-parse", record.tag + "^{commit}")).toBe(record.commit);
    }),
    synchronize: vi.fn<SimulationServices["synchronize"]>(async () => {
      if (liveState.promotion === "confirmed")
        liveState = { ...liveState, synchronization: "complete" };
      return "complete";
    }),
  } satisfies SimulationServices;
  return { services, tags };
}

afterEach(() => {
  for (const repo of fixtures.splice(0)) rmSync(repo, { recursive: true, force: true });
});

it("simulates preparation through verified release, synchronization and the next patch", async () => {
  const input = fixture();
  const { services } = serviceFixture(input);
  services.synchronize.mockImplementation(async () => {
    git(input.repo, "switch", "-q", "dev");
    git(input.repo, "merge", "-q", "--no-ff", "main", "-m", "Merge production sync");
    return "complete";
  });
  const result = await simulateProductionLifecycle(input, services);
  expect(result).toMatchObject({ status: "simulated", releaseRecorded: true });
  expect(services.promote).toHaveBeenCalledExactlyOnceWith("dpl_verified");
  expect(services.createTagIfAbsent).toHaveBeenCalledOnce();
  const boundary = discoverWebsiteReleaseBaseline(input.repo, input.target);
  expect(readWebsiteReleaseRecord(input.repo, boundary)).toEqual(
    services.createTagIfAbsent.mock.calls[0]?.[0],
  );
  expect(await simulateProductionLifecycle(input, services)).toMatchObject({
    status: "simulated",
    releaseRecorded: true,
  });
  expect(services.promote).toHaveBeenCalledOnce();
  write(input.repo, page, "# Corrected feature\n");
  const patch = commit(input.repo, "fix(docs): correct feature");
  expect(planWebsiteVersionPreparation(input.repo, patch)).toMatchObject({
    releasedVersion: "0.2.0",
    candidateVersion: "0.2.1",
  });
  expect(WEBSITE_PRODUCTION_MUTATIONS_APPROVED).toBe(false);
  expect(() => assertWebsiteProductionMutationsApproved()).toThrow("approved activation");
});

it.each([
  ["build", "build"],
  ["stage", "staging"],
  ["verifyStaged", "staged-verification"],
  ["verifyRegistry", "registry-verification"],
  ["promote", "promotion"],
  ["verifyLive", "live-verification"],
  ["createTagIfAbsent", "recording"],
  ["synchronize", "synchronization"],
] as const)("stops on %s failure at %s", async (method, phase) => {
  const input = fixture();
  const { services } = serviceFixture(input);
  services[method].mockRejectedValue(new Error("fixture failure"));
  expect(await simulateProductionLifecycle(input, services)).toMatchObject({
    status: "blocked",
    phase,
    diagnostic: "fixture failure",
    liveVerified: ["recording", "synchronization"].includes(phase),
    releaseRecorded: phase === "synchronization",
  });
});

it.each(["main", "boundary"] as const)("blocks when %s changes after staging", async (kind) => {
  const input = fixture();
  const { services } = serviceFixture(input);
  if (kind === "main")
    services.readMain.mockResolvedValueOnce(input.target).mockResolvedValue(input.previousMain);
  else
    services.readBoundary.mockResolvedValueOnce(await services.readBoundary()).mockResolvedValue({
      tag: "website-v0.2.0",
      version: "0.2.0",
      commit: input.target,
    });
  expect(await simulateProductionLifecycle(input, services)).toMatchObject({
    status: "blocked",
    phase: "freshness",
  });
  expect(services.promote).not.toHaveBeenCalled();
});

it("records unchanged-version evidence without creating a second tag", async () => {
  const input = fixture(SITE_VERSION);
  const { services } = serviceFixture(input);
  expect(await simulateProductionLifecycle(input, services)).toMatchObject({
    status: "simulated",
    releaseRecorded: false,
  });
  expect(services.recordDeployment).toHaveBeenCalledOnce();
  expect(services.createTagIfAbsent).not.toHaveBeenCalled();
});

it.each(["concurrent", "conflicting"])("handles a %s annotated tag", async (kind) => {
  const input = fixture();
  const { services, tags } = serviceFixture(input);
  const create = services.createTagIfAbsent.getMockImplementation()!;
  services.createTagIfAbsent.mockImplementation(async (record) => {
    if (kind === "concurrent") await create(record);
    else tags.set(record.tag, { ...record, commit: input.previousMain });
    throw new Error("ref already exists");
  });
  const result = await simulateProductionLifecycle(input, services);
  expect(result.status).toBe(kind === "concurrent" ? "simulated" : "blocked");
  if (kind === "conflicting") expect(result).toMatchObject({ phase: "recording" });
});

it("plans reviewable synchronization and blocks duplicates or missing main ancestry", () => {
  const input = fixture();
  const boundary = { tag: "website-v0.2.0", version: "0.2.0", commit: input.target };
  const dev = git(input.repo, "rev-parse", "dev");
  const ancestor = (left: string, right: string) => left === right;
  const plan = planWebsiteSynchronization(boundary, dev, input.target, ancestor, []);
  expect(plan).toMatchObject({ status: "open-review", base: "dev", commit: input.target });
  const request = { base: "dev", head: "website-sync/" + input.target, commit: input.target };
  expect(planWebsiteSynchronization(boundary, dev, input.target, ancestor, [request]).status).toBe(
    "reuse-review",
  );
  expect(
    planWebsiteSynchronization(boundary, dev, input.target, ancestor, [request, request]).status,
  ).toBe("blocked");
  expect(planWebsiteSynchronization(boundary, dev, dev, ancestor, []).status).toBe("blocked");
  expect(
    planWebsiteSynchronization(boundary, input.target, input.target, ancestor, []).status,
  ).toBe("current");
});

it("requires an exact clean production build SHA and distinguishes same-version checkouts", () => {
  const { repo, target, previousMain } = fixture(SITE_VERSION);
  const env = { NODE_ENV: "production" as const, VERCEL_ENV: "production" };
  expect(() => resolveBuildCommit(repo, env)).toThrow("expected full Git SHA");
  expect(() => resolveBuildCommit(repo, { ...env, WEBSITE_BUILD_SHA: "bad" })).toThrow("malformed");
  expect(() => resolveBuildCommit(repo, { ...env, WEBSITE_BUILD_SHA: previousMain })).toThrow(
    "disagrees",
  );
  expect(resolveBuildCommit(repo, { ...env, WEBSITE_BUILD_SHA: target })).toBe(target);
  expect(resolveBuildCommit(repo, { ...env, VERCEL_ENV: "preview" })).toBe(target);
  write(repo, page, "dirty build input");
  expect(() => resolveBuildCommit(repo, { ...env, WEBSITE_BUILD_SHA: target })).toThrow(
    "clean checkout",
  );
  expect(resolveBuildCommit(repo, { ...env, VERCEL_ENV: "preview" })).toBeUndefined();
  git(repo, "restore", page);
  git(repo, "switch", "-q", "--detach", previousMain);
  expect(resolveBuildCommit(repo, { ...env, WEBSITE_BUILD_SHA: previousMain })).toBe(previousMain);
  expect(previousMain).not.toBe(target);
});

it("resumes recording a verified live deployment without staging or promoting it again", async () => {
  const input = fixture();
  const { services } = serviceFixture(input);
  services.createTagIfAbsent.mockRejectedValueOnce(new Error("recording temporarily unavailable"));
  expect(await simulateProductionLifecycle(input, services)).toMatchObject({
    status: "blocked",
    phase: "recording",
    liveVerified: true,
    releaseRecorded: false,
  });
  expect(await simulateProductionLifecycle(input, services)).toMatchObject({
    status: "simulated",
    releaseRecorded: true,
  });
  expect(services.stage).toHaveBeenCalledOnce();
  expect(services.promote).toHaveBeenCalledOnce();
});

it("quarantines an unrecorded production mapping", async () => {
  const input = fixture();
  const { services } = serviceFixture(input);
  services.readLive.mockResolvedValue({ promotion: "unknown" });
  expect(await simulateProductionLifecycle(input, services)).toMatchObject({
    status: "blocked",
    phase: "freshness",
    diagnostic: expect.stringContaining("unrecorded"),
  });
  expect(services.stage).not.toHaveBeenCalled();
});

it("stops a superseded staged attempt before promotion", async () => {
  const input = fixture();
  const { services } = serviceFixture(input);
  const verify = services.verifyStaged.getMockImplementation()!;
  services.verifyStaged
    .mockImplementationOnce(verify)
    .mockRejectedValueOnce(new Error("superseded attempt"));
  expect(await simulateProductionLifecycle(input, services)).toMatchObject({
    status: "blocked",
    phase: "freshness",
    diagnostic: "superseded attempt",
  });
  expect(services.promote).not.toHaveBeenCalled();
});

it("blocks a newer candidate while the promoted increment has no required tag", async () => {
  const input = fixture();
  const { services } = serviceFixture(input);
  services.createTagIfAbsent.mockRejectedValueOnce(new Error("tag write failed"));
  expect(await simulateProductionLifecycle(input, services)).toMatchObject({
    status: "blocked",
    phase: "recording",
    liveVerified: true,
    releaseRecorded: false,
  });

  git(input.repo, "switch", "-qc", "next-dev");
  write(input.repo, page, "# Another change\n");
  commit(input.repo, "fix(docs): adjust the release");
  git(input.repo, "switch", "-q", "main");
  git(input.repo, "merge", "-q", "--no-ff", "next-dev", "-m", "Merge next dev");
  const next = git(input.repo, "rev-parse", "HEAD");
  services.readMain.mockResolvedValue(next);
  services.readPromotion.mockResolvedValue({
    before: input.target,
    after: next,
    approvedDev: git(input.repo, "rev-parse", next + "^2"),
    runId: 3,
    attempt: 1,
  });
  expect(
    await simulateProductionLifecycle(
      { ...input, target: next, previousMain: input.target },
      services,
    ),
  ).toMatchObject({
    status: "blocked",
    phase: "freshness",
  });
  expect(services.promote).toHaveBeenCalledOnce();
  expect(services.stage).toHaveBeenCalledOnce();
});

it("requires the trusted dev parent and rejects a changed workflow attempt", async () => {
  const input = fixture();
  const first = serviceFixture(input).services;
  first.readPromotion.mockResolvedValue({
    ...(await first.readPromotion()),
    approvedDev: input.previousMain,
  });
  expect(await simulateProductionLifecycle(input, first)).toMatchObject({
    status: "blocked",
    phase: "validation",
  });
  expect(first.stage).not.toHaveBeenCalled();
  const second = serviceFixture(input).services;
  const original = await second.readPromotion();
  second.readPromotion
    .mockResolvedValueOnce(original)
    .mockResolvedValue({ ...original, attempt: 2 });
  expect(await simulateProductionLifecycle(input, second)).toMatchObject({
    status: "blocked",
    phase: "freshness",
  });
  expect(second.promote).not.toHaveBeenCalled();
});

it.each(["digest", "origin"])("blocks verification for a different staged %s", async (kind) => {
  const input = fixture();
  const { services } = serviceFixture(input);
  if (kind === "origin")
    services.verifyRegistry.mockImplementation(async (staged) => ({
      ...staged,
      registrySha256: "4".repeat(64),
      origin: "https://other.vercel.app",
    }));
  else {
    const verify = services.verifyStaged.getMockImplementation()!;
    services.verifyStaged.mockImplementation(async (deployment) => ({
      ...(await verify(deployment)),
      artifactId: "f".repeat(64),
    }));
  }
  expect(await simulateProductionLifecycle(input, services)).toMatchObject({
    status: "blocked",
    phase: kind === "origin" ? "registry-verification" : "staged-verification",
  });
  expect(services.promote).not.toHaveBeenCalled();
});

it("quarantines an unknown promotion outcome across retries", async () => {
  const input = fixture();
  const { services } = serviceFixture(input);
  services.promote.mockRejectedValueOnce(new Error("mutation outcome unknown"));
  expect(await simulateProductionLifecycle(input, services)).toMatchObject({
    phase: "promotion",
    status: "blocked",
    promotion: "unknown",
  });
  expect(await simulateProductionLifecycle(input, services)).toMatchObject({
    phase: "freshness",
    status: "blocked",
    promotion: "unknown",
  });
  expect(services.promote).toHaveBeenCalledOnce();
});

it("blocks a different deployment ID at the same tagged SHA and keeps pending sync recoverable", async () => {
  const input = fixture();
  const { services } = serviceFixture(input);
  services.synchronize.mockRejectedValueOnce(new Error("sync pending"));
  expect(await simulateProductionLifecycle(input, services)).toMatchObject({
    status: "blocked",
    synchronization: "pending",
    releaseRecorded: true,
    evidencePublished: true,
  });
  const live = await services.readLive();
  if (live.promotion !== "confirmed") throw new Error("Expected fixture promotion");
  services.readLive.mockResolvedValueOnce({
    ...live,
    deployment: { ...live.deployment, deploymentId: "dpl_intruder" },
  });
  expect(await simulateProductionLifecycle(input, services)).toMatchObject({
    status: "blocked",
    phase: "freshness",
  });
  expect(await simulateProductionLifecycle(input, services)).toMatchObject({
    status: "simulated",
    synchronization: "complete",
  });
  expect(services.promote).toHaveBeenCalledOnce();
});

it("accepts an exact concurrent tag that advances the boundary before the final freshness check", async () => {
  const input = fixture();
  const { services } = serviceFixture(input);
  const verify = services.verifyLive.getMockImplementation()!;
  services.verifyLive.mockImplementationOnce(verify).mockImplementationOnce(async () => {
    const live = await services.readLive();
    if (live.promotion !== "confirmed" || !live.evidence) throw new Error("Evidence required");
    const create = services.createTagIfAbsent.getMockImplementation()!;
    await create({ tag: "website-v0.2.0", commit: input.target, evidence: live.evidence });
  });
  expect(await simulateProductionLifecycle(input, services)).toMatchObject({
    status: "simulated",
    releaseRecorded: true,
  });
  expect(services.createTagIfAbsent).not.toHaveBeenCalled();
});

it.each(["generated", "ignored", "hidden", "sparse", "staged"])(
  "rejects %s checkout inputs",
  (kind) => {
    const { repo } = fixture(SITE_VERSION);
    const generated = "apps/docs/src/generated.ts";
    write(repo, generated, "export {};");
    const expected = commit(repo, "chore: committed generated source");
    if (kind === "ignored") {
      write(repo, ".git/info/exclude", "apps/docs/src/overlay.ts\n");
      write(repo, "apps/docs/src/overlay.ts", "export {};");
    } else if (kind === "hidden" || kind === "sparse") {
      git(
        repo,
        "update-index",
        kind === "hidden" ? "--assume-unchanged" : "--skip-worktree",
        generated,
      );
    } else {
      write(repo, generated, "export const drift = true;");
      if (kind === "staged") git(repo, "add", generated);
    }
    expect(() =>
      resolveBuildCommit(repo, { NODE_ENV: "production", WEBSITE_BUILD_SHA: expected }),
    ).toThrow(/clean checkout|hidden or sparse|ignored files/);
  },
);

it("retries evidence publication and later sync without repeating a verified promotion", async () => {
  const input = fixture();
  const { services } = serviceFixture(input);
  services.recordDeployment.mockRejectedValueOnce(new Error("archive unavailable"));
  expect(await simulateProductionLifecycle(input, services)).toMatchObject({
    phase: "recording",
    status: "blocked",
    liveVerified: true,
    evidencePublished: false,
  });
  expect(services.createTagIfAbsent).not.toHaveBeenCalled();
  services.synchronize.mockResolvedValueOnce("pending");
  expect(await simulateProductionLifecycle(input, services)).toMatchObject({
    phase: "synchronization",
    status: "blocked",
    evidencePublished: true,
    releaseRecorded: true,
    synchronization: "pending",
  });
  expect(await simulateProductionLifecycle(input, services)).toMatchObject({ status: "simulated" });
  expect(services.promote).toHaveBeenCalledOnce();
  expect(services.createTagIfAbsent).toHaveBeenCalledOnce();
  expect(services.beginPromotion).toHaveBeenCalledWith(
    expect.objectContaining({
      stage: expect.objectContaining({
        registrySha256: "4".repeat(64),
        origin: "https://fixture.vercel.app",
      }),
    }),
  );
});
