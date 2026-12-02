import type { WebsiteReleaseBaseline } from "./release-baseline";
import type { WebsiteVersionPreparationPlan } from "./preparation";

export interface PreparedBranchSnapshot {
  sha: string;
  baseCommit: string;
  candidateVersion: string;
  sourceVersion: string;
  recognizedAutomationCommit: boolean;
  diagnostic?: string;
}

export interface WebsiteVersionPullRequest {
  number: number;
  baseRefName: string;
  title: string;
  body: string;
}

export interface WebsiteVersionPullRequestDetails {
  base: "dev";
  head: "website-version/dev";
  title: string;
  body: string;
}

export interface WebsiteVersionRemote {
  getDevRevision(): Promise<string>;
  getReleaseBaseline(target: string): Promise<WebsiteReleaseBaseline>;
  inspectPreparedBranch(): Promise<PreparedBranchSnapshot | undefined>;
  listOpenPullRequests(): Promise<WebsiteVersionPullRequest[]>;
  pushPreparedBranch(
    plan: WebsiteVersionPreparationPlan,
    expectedRemoteSha?: string,
  ): Promise<string>;
  upsertPullRequest(
    existing: WebsiteVersionPullRequest | undefined,
    details: WebsiteVersionPullRequestDetails,
  ): Promise<void>;
  closePullRequest(request: WebsiteVersionPullRequest, reason: string): Promise<void>;
}

export interface ReconciliationResult {
  action: "disabled" | "prepared" | "current" | "obsolete";
  branchPushed: boolean;
  pullRequestUpdated: boolean;
  pullRequestsClosed: number;
}

export function requireReleasePat(token: string | undefined): void {
  if (!token?.trim())
    throw new Error(
      "Remote website version preparation requires RELEASE_PAT. GITHUB_TOKEN is not used as a fallback because it may suppress PR checks and preview deployment.",
    );
}

function sameBoundary(a: WebsiteReleaseBaseline, b: WebsiteReleaseBaseline): boolean {
  return a.tag === b.tag && a.version === b.version && a.commit === b.commit;
}

export function createWebsiteVersionPullRequestDetails(
  plan: WebsiteVersionPreparationPlan,
): WebsiteVersionPullRequestDetails {
  const candidate = plan.candidateVersion!;
  const title = "chore(website): prepare v" + candidate;
  const body = [
    "Prepare the website version calculated from the last selected website release boundary.",
    "",
    "Released website version: " + plan.releasedVersion,
    "Candidate website version: " + candidate,
    "Release tag: " + plan.baseline!.tag,
    "Release boundary commit: " + plan.baseline!.commit,
    "Exact dev target: " + plan.targetCommit,
    "",
    "This PR changes only apps/docs/src/lib/site-version.ts. Phase 4C treats the release tag as a calculation boundary and does not verify production deployment provenance. Phase 4D must verify provenance before remote activation.",
  ].join("\n");
  return { base: "dev", head: "website-version/dev", title, body };
}

async function assertCurrent(
  remote: WebsiteVersionRemote,
  plan: WebsiteVersionPreparationPlan,
): Promise<void> {
  const devRevision = await remote.getDevRevision();
  if (devRevision !== plan.targetCommit)
    throw new Error(
      "Stale website version calculation: remote dev is " +
        devRevision +
        " but the plan targets " +
        plan.targetCommit +
        ". Re-run preparation for the current dev revision.",
    );
  const boundary = await remote.getReleaseBaseline(plan.targetCommit!);
  if (!sameBoundary(boundary, plan.baseline!))
    throw new Error(
      "Website release boundary changed after calculation. Re-run preparation with the current release tags.",
    );
}

function orderedPullRequests(requests: WebsiteVersionPullRequest[]): WebsiteVersionPullRequest[] {
  return [...requests].sort((a, b) => a.number - b.number);
}

/** Reconcile one stable branch and at most one open PR; all writes go through an injected adapter. */
export async function reconcileWebsiteVersionPullRequest(options: {
  plan: WebsiteVersionPreparationPlan;
  remote: WebsiteVersionRemote;
  activationEnabled: boolean;
  releasePat?: string;
}): Promise<ReconciliationResult> {
  if (!options.activationEnabled)
    return {
      action: "disabled",
      branchPushed: false,
      pullRequestUpdated: false,
      pullRequestsClosed: 0,
    };
  requireReleasePat(options.releasePat);
  const { plan, remote } = options;
  if (plan.status !== "ready" || !plan.baseline || !plan.targetCommit)
    throw new Error(
      "Website version calculation is blocked; remote reconciliation was not attempted.",
    );

  await assertCurrent(remote, plan);
  const branch = await remote.inspectPreparedBranch();
  if (branch && !branch.recognizedAutomationCommit)
    throw new Error(
      "The website-version/dev branch contains unexpected changes and will not be overwritten: " +
        (branch.diagnostic ?? branch.sha),
    );
  const requests = orderedPullRequests(await remote.listOpenPullRequests());

  if (plan.action === "current") {
    let closed = 0;
    for (const request of requests) {
      await assertCurrent(remote, plan);
      await remote.closePullRequest(
        request,
        "The dev version source now matches the calculation from the latest website release boundary.",
      );
      closed++;
    }
    return {
      action: closed ? "obsolete" : "current",
      branchPushed: false,
      pullRequestUpdated: false,
      pullRequestsClosed: closed,
    };
  }

  const candidate = plan.candidateVersion;
  if (!candidate) throw new Error("A ready website version plan has no candidate version.");
  let branchPushed = false;
  if (!branch || branch.baseCommit !== plan.targetCommit || branch.candidateVersion !== candidate) {
    await assertCurrent(remote, plan);
    await remote.pushPreparedBranch(plan, branch?.sha);
    branchPushed = true;
  }

  // Recheck after the branch update so an intervening dev or tag change cannot
  // create or retarget a PR from a stale calculation.
  await assertCurrent(remote, plan);
  const currentRequests = orderedPullRequests(await remote.listOpenPullRequests());
  const keep =
    currentRequests.find((request) => request.baseRefName === "dev") ?? currentRequests[0];
  const details = createWebsiteVersionPullRequestDetails(plan);
  const shouldUpdate =
    !keep ||
    keep.baseRefName !== details.base ||
    keep.title !== details.title ||
    keep.body !== details.body ||
    currentRequests.length > 1;
  if (shouldUpdate) await remote.upsertPullRequest(keep, details);
  const reconciledRequests = orderedPullRequests(await remote.listOpenPullRequests());
  const reconciledKeep =
    reconciledRequests.find(
      (request) => request.baseRefName === details.base && request.title === details.title,
    ) ??
    reconciledRequests.find((request) => request.baseRefName === details.base) ??
    reconciledRequests[0];
  if (!reconciledKeep)
    throw new Error("GitHub did not return an open website version PR after reconciliation.");
  let closed = 0;
  for (const request of reconciledRequests) {
    if (request.number === reconciledKeep.number) continue;
    await assertCurrent(remote, plan);
    await remote.closePullRequest(
      request,
      "A single website version preparation PR is maintained for the dev branch.",
    );
    closed++;
  }
  return {
    action: "prepared",
    branchPushed,
    pullRequestUpdated: shouldUpdate,
    pullRequestsClosed: closed,
  };
}
