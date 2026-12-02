import { validateWebsiteReleaseSource } from "./bootstrap-release";
import { calculateWebsiteHistory } from "./history";
import {
  discoverWebsiteReleaseBaseline,
  resolveWebsiteRevision,
  UnreachableWebsiteReleaseBoundaryError,
  type WebsiteReleaseBaseline,
} from "./release-baseline";
import { readSiteVersionAtRevision, SITE_VERSION_PATH } from "./site-version-source";

export interface VerifiedWebsiteRelease {
  readonly release: Readonly<WebsiteReleaseBaseline>;
  readonly deploymentId: string;
}

/** In-process verifier contract for trusted integration code. Phase 4D.2 wires no provider. */
export interface WebsiteReleaseProvenanceProvider {
  verifyRelease(release: Readonly<WebsiteReleaseBaseline>): VerifiedWebsiteRelease | undefined;
}

export interface WebsiteProductionValidation {
  status: "valid" | "blocked";
  targetCommit: string | null;
  baseline: WebsiteReleaseBaseline | null;
  releasedVersion: string | null;
  expectedVersion: string | null;
  committedVersion: string | null;
  versionCorrect: boolean;
  releaseProvenanceVerified: boolean;
  revisionFreshness: "unchecked";
  productionAuthorizationBlocked: true;
  diagnostics: string[];
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Validate version correctness for a pinned Git commit. Production authorization is disabled. */
export function validateWebsiteProductionVersion(
  repositoryPath: string,
  target: string,
  provenanceProvider?: WebsiteReleaseProvenanceProvider,
): WebsiteProductionValidation {
  const result: WebsiteProductionValidation = {
    status: "blocked",
    targetCommit: null,
    baseline: null,
    releasedVersion: null,
    expectedVersion: null,
    committedVersion: null,
    versionCorrect: false,
    releaseProvenanceVerified: false,
    revisionFreshness: "unchecked",
    productionAuthorizationBlocked: true,
    diagnostics: [],
  };

  try {
    result.targetCommit = resolveWebsiteRevision(repositoryPath, target);
  } catch (error) {
    result.diagnostics.push("Could not resolve the exact target revision: " + message(error));
  }

  if (result.targetCommit) {
    try {
      result.committedVersion = readSiteVersionAtRevision(
        repositoryPath,
        result.targetCommit,
      ).version;
    } catch (error) {
      result.diagnostics.push(
        "Read " + SITE_VERSION_PATH + " from target " + result.targetCommit + ": " + message(error),
      );
    }

    try {
      const baseline = discoverWebsiteReleaseBaseline(repositoryPath, result.targetCommit);
      result.baseline = baseline;
      result.releasedVersion = baseline.version;
      validateWebsiteReleaseSource(repositoryPath, baseline);
      const calculation = calculateWebsiteHistory({
        repositoryPath,
        target: result.targetCommit,
        baseline: baseline.commit,
        releasedVersion: baseline.version,
      });
      result.diagnostics.push(...calculation.diagnostics);
      if (calculation.safeToProceed && calculation.candidateVersion !== undefined)
        result.expectedVersion = calculation.candidateVersion;
      else
        result.diagnostics.push(
          "Resolve the blocked website version calculation before promotion.",
        );

      if (provenanceProvider) {
        try {
          const verified = provenanceProvider.verifyRelease(Object.freeze({ ...baseline }));
          result.releaseProvenanceVerified =
            !!verified?.deploymentId &&
            verified.release.tag === baseline.tag &&
            verified.release.commit === baseline.commit &&
            verified.release.version === baseline.version;
        } catch (error) {
          result.diagnostics.push("Release provenance verification failed: " + message(error));
        }
      }
    } catch (error) {
      if (error instanceof UnreachableWebsiteReleaseBoundaryError) {
        result.baseline = error.baseline;
        result.releasedVersion = error.baseline.version;
      }
      result.diagnostics.push(message(error));
    }
  }

  if (result.expectedVersion !== null && result.committedVersion !== null) {
    result.versionCorrect = result.committedVersion === result.expectedVersion;
    if (result.versionCorrect) result.status = "valid";
    else
      result.diagnostics.push(
        "Target commits SITE_VERSION " +
          result.committedVersion +
          ", but release history requires " +
          result.expectedVersion +
          ". Correct the source on dev and validate the new promotion revision.",
      );
  }
  if (!result.releaseProvenanceVerified)
    result.diagnostics.push(
      "Release provenance is unverified. Local Git tags are calculation evidence only.",
    );
  result.diagnostics.push(
    "Production authorization is disabled. Production revision freshness was not checked.",
  );
  return result;
}
