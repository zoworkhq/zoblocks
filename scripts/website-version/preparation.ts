import { createHash } from "node:crypto";
import { validateWebsiteReleaseSource } from "./bootstrap-release";
import { calculateWebsiteHistory } from "./history";
import {
  discoverWebsiteReleaseBaseline,
  resolveWebsiteRevision,
  type WebsiteReleaseBaseline,
} from "./release-baseline";
import { readSiteVersionAtRevision, SITE_VERSION_PATH } from "./site-version-source";

export interface WebsiteVersionPreparationPlan {
  status: "ready" | "blocked";
  action?: "prepare" | "current";
  targetCommit?: string;
  baseline?: WebsiteReleaseBaseline;
  releasedVersion?: string;
  candidateVersion?: string;
  committedVersion?: string;
  bump?: string;
  fingerprint?: string;
  diagnostics: string[];
}

function fingerprint(value: object): string {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

/** Calculate only from the highest release tag and read source from the exact target tree. */
export function planWebsiteVersionPreparation(
  repositoryPath: string,
  target: string,
): WebsiteVersionPreparationPlan {
  let targetCommit: string;
  let baseline: WebsiteReleaseBaseline;
  try {
    targetCommit = resolveWebsiteRevision(repositoryPath, target);
    baseline = discoverWebsiteReleaseBaseline(repositoryPath, targetCommit);
  } catch (error) {
    return {
      status: "blocked",
      diagnostics: [error instanceof Error ? error.message : String(error)],
    };
  }

  try {
    validateWebsiteReleaseSource(repositoryPath, baseline);
  } catch (error) {
    return {
      status: "blocked",
      targetCommit,
      baseline,
      releasedVersion: baseline.version,
      diagnostics: [error instanceof Error ? error.message : String(error)],
    };
  }

  const calculation = calculateWebsiteHistory({
    repositoryPath,
    releasedVersion: baseline.version,
    baseline: baseline.commit,
    target: targetCommit,
  });
  if (!calculation.safeToProceed || calculation.candidateVersion === undefined)
    return {
      status: "blocked",
      targetCommit,
      baseline,
      releasedVersion: baseline.version,
      bump: calculation.bump,
      diagnostics: calculation.diagnostics.length
        ? calculation.diagnostics
        : ["Website version calculation did not produce a safe candidate."],
    };

  let committedVersion: string;
  try {
    committedVersion = readSiteVersionAtRevision(repositoryPath, targetCommit).version;
  } catch (error) {
    return {
      status: "blocked",
      targetCommit,
      baseline,
      releasedVersion: baseline.version,
      candidateVersion: calculation.candidateVersion,
      bump: calculation.bump,
      diagnostics: [
        "The website version source at target " +
          targetCommit +
          " is missing or invalid at " +
          SITE_VERSION_PATH +
          ": " +
          (error instanceof Error ? error.message : String(error)),
      ],
    };
  }

  const action: "current" | "prepare" =
    committedVersion === calculation.candidateVersion ? "current" : "prepare";
  const stableInputs = {
    targetCommit,
    baselineTag: baseline.tag,
    baselineVersion: baseline.version,
    baselineCommit: baseline.commit,
    candidateVersion: calculation.candidateVersion,
    committedVersion,
    bump: calculation.bump,
    action,
  };
  return {
    status: "ready",
    ...stableInputs,
    baseline,
    releasedVersion: baseline.version,
    fingerprint: fingerprint(stableInputs),
    diagnostics: calculation.diagnostics,
  };
}
