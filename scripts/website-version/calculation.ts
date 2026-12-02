import {
  classifyWebsiteCommit,
  type CommitClassification,
  type WebsiteBump,
  type WebsiteCommitRecord,
} from "./classification";

export interface WebsiteVersionCalculation {
  releasedVersion: string;
  bump: WebsiteBump;
  /** Omitted whenever an invalid version or blocking commit makes calculation unsafe. */
  candidateVersion?: string;
  safeToProceed: boolean;
  commits: CommitClassification[];
  diagnostics: string[];
}

interface StableVersion {
  major: bigint;
  minor: bigint;
  patch: bigint;
}

const VERSION = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const BUMP_PRIORITY: Readonly<Record<WebsiteBump, number>> = {
  none: 0,
  patch: 1,
  minor: 2,
  major: 3,
};

function parseStableVersion(value: string): StableVersion {
  const match = VERSION.exec(value);
  if (!match) {
    throw new Error(
      'Invalid website version "' +
        value +
        '". Expected stable SemVer major.minor.patch (for example 0.1.0); leading zeroes, prefixes, prereleases and build metadata are unsupported.',
    );
  }
  return {
    major: BigInt(match[1]!),
    minor: BigInt(match[2]!),
    patch: BigInt(match[3]!),
  };
}

function formatVersion(version: StableVersion): string {
  return version.major + "." + version.minor + "." + version.patch;
}

/** Apply one stable SemVer bump without mutating or incrementing a prepared candidate. */
export function applyWebsiteVersionBump(version: string, bump: WebsiteBump): string {
  const parsed = parseStableVersion(version);
  switch (bump) {
    case "none":
      return formatVersion(parsed);
    case "patch":
      return formatVersion({ ...parsed, patch: parsed.patch + 1n });
    case "minor":
      return formatVersion({ major: parsed.major, minor: parsed.minor + 1n, patch: 0n });
    case "major":
      return formatVersion({ major: parsed.major + 1n, minor: 0n, patch: 0n });
    default:
      throw new Error('Unsupported website version bump "' + String(bump) + '".');
  }
}

function highestBump(classifications: readonly CommitClassification[]): WebsiteBump {
  return classifications.reduce<WebsiteBump>((highest, commit) => {
    if (!commit.bump) return highest;
    return BUMP_PRIORITY[commit.bump] > BUMP_PRIORITY[highest] ? commit.bump : highest;
  }, "none");
}

/**
 * Aggregate explicit commit records from the released version each time.
 * This function performs no Git traversal and does not consume prepared candidates.
 */
export function calculateWebsiteVersion(
  releasedVersion: string,
  records: readonly WebsiteCommitRecord[],
): WebsiteVersionCalculation {
  const commits = records.map(classifyWebsiteCommit);
  const diagnostics = commits.flatMap((commit) => commit.diagnostics);
  let versionValid = true;
  try {
    parseStableVersion(releasedVersion);
  } catch (error) {
    versionValid = false;
    diagnostics.push(error instanceof Error ? error.message : String(error));
  }

  const safeToProceed =
    versionValid && commits.every((commit) => commit.disposition !== "blocking");
  const bump = highestBump(commits);
  let candidateVersion: string | undefined;
  if (safeToProceed) candidateVersion = applyWebsiteVersionBump(releasedVersion, bump);

  return {
    releasedVersion,
    bump,
    ...(candidateVersion ? { candidateVersion } : {}),
    safeToProceed,
    commits,
    diagnostics,
  };
}
