import path from "node:path";
import { spawnSync } from "node:child_process";
import type { WebsiteReleaseBaseline } from "./release-baseline";
import { readSiteVersionAtRevision, SITE_VERSION_PATH } from "./site-version-source";

export const APPROVED_WEBSITE_BOOTSTRAP = Object.freeze({
  version: "0.1.0",
  tag: "website-v0.1.0",
  commit: "dde5edd2b5c85353645f2660e432230da2559da6",
});

const HISTORICAL_CHROME_PATH = "apps/docs/src/components/site/chrome.tsx";

export function isApprovedWebsiteBootstrap(baseline: WebsiteReleaseBaseline): boolean {
  return (
    baseline.version === APPROVED_WEBSITE_BOOTSTRAP.version &&
    baseline.tag === APPROVED_WEBSITE_BOOTSTRAP.tag &&
    baseline.commit === APPROVED_WEBSITE_BOOTSTRAP.commit
  );
}

function requireApprovedIdentity(baseline: WebsiteReleaseBaseline): void {
  if (!isApprovedWebsiteBootstrap(baseline))
    throw new Error(
      "Historical website version compatibility is limited to the explicitly approved website-v0.1.0 release at dde5edd2b5c85353645f2660e432230da2559da6.",
    );
}

/** Validate the exact historical header and footer literals without consulting package metadata. */
export function validateApprovedWebsiteBootstrapRepresentation(
  baseline: WebsiteReleaseBaseline,
  chromeSource: string,
): string {
  requireApprovedIdentity(baseline);

  const headerVersions = [
    ...chromeSource.matchAll(
      /<span\b(?=[^>]*\bclassName="[^"]*\bnumeric\b[^"]*")[^>]*>\s*v([^\s<]+)\s*<\/span>/g,
    ),
  ].map((match) => match[1]);
  const footerVersions = [
    ...chromeSource.matchAll(
      /<p\b(?=[^>]*\bclassName="axis-label mt-4")[^>]*>\s*MIT core\s*·\s*v([^\s<]+)\s*<\/p>/g,
    ),
  ].map((match) => match[1]);
  const displayedVersions = [...chromeSource.matchAll(/\bv(\d+\.\d+\.\d+)\b/g)].map(
    (match) => match[1],
  );

  if (headerVersions.length !== 1 || footerVersions.length !== 1 || displayedVersions.length !== 2)
    throw new Error(
      "The approved historical website chrome must contain exactly one unambiguous header and footer version representation.",
    );

  const [headerVersion] = headerVersions;
  const [footerVersion] = footerVersions;
  if (
    headerVersion !== APPROVED_WEBSITE_BOOTSTRAP.version ||
    footerVersion !== APPROVED_WEBSITE_BOOTSTRAP.version ||
    displayedVersions.some((version) => version !== APPROVED_WEBSITE_BOOTSTRAP.version)
  )
    throw new Error(
      "The approved historical website header and footer versions must both match 0.1.0.",
    );

  return APPROVED_WEBSITE_BOOTSTRAP.version;
}

function gitOutput(repositoryPath: string, args: string[]): Buffer {
  const result = spawnSync("git", args, {
    cwd: path.resolve(repositoryPath),
    env: { ...process.env, GIT_NO_LAZY_FETCH: "1" },
    maxBuffer: 2 * 1024 * 1024,
  });
  if (result.error || result.status !== 0) {
    const stderr = Buffer.isBuffer(result.stderr) ? result.stderr.toString("utf8").trim() : "";
    throw new Error(
      "Git " + args[0] + " failed: " + (stderr || result.error?.message || "no diagnostic"),
    );
  }
  return Buffer.isBuffer(result.stdout) ? result.stdout : Buffer.from(result.stdout ?? "");
}

/** Read only the known legacy display file at the approved bootstrap commit. */
export function readApprovedWebsiteBootstrapVersion(
  repositoryPath: string,
  baseline: WebsiteReleaseBaseline,
): string {
  requireApprovedIdentity(baseline);

  const versionSourceEntry = gitOutput(repositoryPath, [
    "ls-tree",
    "--name-only",
    baseline.commit,
    "--",
    SITE_VERSION_PATH,
  ])
    .toString("utf8")
    .trim();
  if (versionSourceEntry)
    throw new Error(
      "The approved bootstrap commit unexpectedly contains SITE_VERSION; its historical representation is ambiguous.",
    );

  const chromeSource = gitOutput(repositoryPath, [
    "show",
    baseline.commit + ":" + HISTORICAL_CHROME_PATH,
  ]).toString("utf8");
  return validateApprovedWebsiteBootstrapRepresentation(baseline, chromeSource);
}

/** Check the committed release representation before using a tag for calculation. */
export function validateWebsiteReleaseSource(
  repositoryPath: string,
  baseline: WebsiteReleaseBaseline,
): void {
  let version: string;
  try {
    version = isApprovedWebsiteBootstrap(baseline)
      ? readApprovedWebsiteBootstrapVersion(repositoryPath, baseline)
      : readSiteVersionAtRevision(repositoryPath, baseline.commit).version;
  } catch (error) {
    throw new Error(
      "The selected release boundary " +
        baseline.tag +
        " does not contain a valid website version representation: " +
        (error instanceof Error ? error.message : String(error)),
      { cause: error },
    );
  }
  if (version !== baseline.version)
    throw new Error(
      "The selected release boundary " +
        baseline.tag +
        " names version " +
        baseline.version +
        " but its exact commit contains SITE_VERSION " +
        version +
        ".",
    );
}
