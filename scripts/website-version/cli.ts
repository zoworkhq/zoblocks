import path from "node:path";
import { calculateWebsiteHistory, type WebsiteHistoryCalculation } from "./history";
import {
  readSiteVersionAtRevision,
  readSiteVersionFile,
  SITE_VERSION_PATH,
  updateSiteVersionFile,
} from "./site-version-source";

const USAGE = `Website version CLI

Calculate a candidate from committed Git history:
  pnpm website-version --released-version 0.1.0 --baseline <sha-or-ref> --target <sha-or-ref>
    [--repository <path>] [--format json|human]

Read the current working-tree version source:
  pnpm website-version --read-version [--repository <path>] [--format json|human]

Read the version source from an exact committed revision:
  pnpm website-version --read-version --revision <sha-or-ref>
    [--repository <path>] [--format json|human]

Explicitly update the existing version source:
  pnpm website-version --set-version <stable-semver>
    [--repository <path>] [--format json|human]

Options:
  --released-version <version>  Previously released stable website version
  --baseline <revision>         Released boundary commit
  --target <revision>           Exact candidate commit
  --repository <path>           Git repository or project root (default: current directory)
  --format json|human           Output format (default: human)
  --read-version                Read SITE_VERSION without evaluating source code
  --revision <revision>         Read SITE_VERSION from a committed tree
  --set-version <version>       Explicitly write SITE_VERSION in the working tree
  --help                        Show this help

Calculation reads committed Git trees only. A blocked calculation exits nonzero and has no candidate.
Reading a version does not write it. Updating is separate and requires --set-version.`;

interface ParsedOptions {
  help: boolean;
  readVersion: boolean;
  releasedVersion?: string;
  baseline?: string;
  target?: string;
  repository?: string;
  format: "json" | "human";
  revision?: string;
  setVersion?: string;
}

class CliInputError extends Error {}

function parseOptions(args: string[]): ParsedOptions {
  const values = new Map<string, string>();
  const flags = new Set<string>();
  const valued = new Set([
    "--released-version",
    "--baseline",
    "--target",
    "--repository",
    "--format",
    "--revision",
    "--set-version",
  ]);
  const boolean = new Set(["--read-version", "--help"]);

  for (let index = 0; index < args.length; index++) {
    const token = args[index]!;
    if (!token.startsWith("--"))
      throw new CliInputError('Unexpected positional argument "' + token + '".');

    const equals = token.indexOf("=");
    const name = equals < 0 ? token : token.slice(0, equals);
    const inlineValue = equals < 0 ? undefined : token.slice(equals + 1);
    if (boolean.has(name)) {
      if (inlineValue !== undefined) throw new CliInputError(name + " does not accept a value.");
      if (flags.has(name)) throw new CliInputError(name + " was specified more than once.");
      flags.add(name);
      continue;
    }
    if (!valued.has(name)) throw new CliInputError('Unknown option "' + name + '".');
    if (values.has(name)) throw new CliInputError(name + " was specified more than once.");

    let value = inlineValue;
    if (value === undefined) {
      const next = args[index + 1];
      if (!next || next.startsWith("--"))
        throw new CliInputError("Missing value for " + name + ".");
      value = next;
      index++;
    }
    if (!value.trim()) throw new CliInputError(name + " must not be empty.");
    values.set(name, value);
  }

  const format = values.get("--format") ?? "human";
  if (format !== "json" && format !== "human")
    throw new CliInputError('--format must be either "json" or "human".');

  const result: ParsedOptions = {
    help: flags.has("--help"),
    readVersion: flags.has("--read-version"),
    format,
  };
  const releasedVersion = values.get("--released-version");
  const baseline = values.get("--baseline");
  const target = values.get("--target");
  const repository = values.get("--repository");
  const revision = values.get("--revision");
  const setVersion = values.get("--set-version");
  if (releasedVersion !== undefined) result.releasedVersion = releasedVersion;
  if (baseline !== undefined) result.baseline = baseline;
  if (target !== undefined) result.target = target;
  if (repository !== undefined) result.repository = repository;
  if (revision !== undefined) result.revision = revision;
  if (setVersion !== undefined) result.setVersion = setVersion;
  return result;
}

function jsonRequested(args: string[]): boolean {
  return args.some((argument, index) => {
    if (argument === "--format=json") return true;
    return argument === "--format" && args[index + 1] === "json";
  });
}

function legacyOverrides(result: WebsiteHistoryCalculation) {
  return result.commits.flatMap((commit) => {
    const diagnostic = commit.diagnostics.find((item) =>
      item.startsWith("Applied reviewed legacy website version override for "),
    );
    return diagnostic ? [{ commit: commit.commit, bump: commit.bump ?? null, diagnostic }] : [];
  });
}

function calculationReport(
  options: ParsedOptions,
  repository: string,
  result: WebsiteHistoryCalculation,
) {
  const safeToProceed = result.safeToProceed && result.candidateVersion !== undefined;
  return {
    operation: "calculate",
    safeToProceed,
    releasedVersion: result.releasedVersion,
    candidateVersion: safeToProceed ? result.candidateVersion : null,
    bump: result.bump,
    baseline: { requested: options.baseline ?? "", sha: result.baselineCommit ?? null },
    target: { requested: options.target ?? "", sha: result.targetCommit ?? null },
    repository,
    classificationStatistics: {
      ...result.history,
      dispositions: {
        contributing: result.commits.filter((commit) => commit.disposition === "contributes")
          .length,
        excluded: result.commits.filter((commit) => commit.disposition === "excluded").length,
        blocking: result.commits.filter((commit) => commit.disposition === "blocking").length,
      },
    },
    legacyOverrides: legacyOverrides(result),
    endpointDetection: result.endpointDetection ?? null,
    commits: result.commits,
    diagnostics: result.diagnostics,
  };
}

function writeJson(output: NodeJS.WriteStream, value: unknown): void {
  output.write(JSON.stringify(value, null, 2) + "\n");
}

function printCalculationHuman(
  output: NodeJS.WriteStream,
  report: ReturnType<typeof calculationReport>,
): void {
  output.write("Website version calculation\n");
  output.write("Released version: " + report.releasedVersion + "\n");
  output.write("Baseline requested: " + report.baseline.requested + "\n");
  output.write("Resolved baseline SHA: " + (report.baseline.sha ?? "unresolved") + "\n");
  output.write("Target requested: " + report.target.requested + "\n");
  output.write("Resolved target SHA: " + (report.target.sha ?? "unresolved") + "\n");
  output.write("Bump: " + report.bump + "\n");
  output.write("Safety: " + (report.safeToProceed ? "safe" : "blocked") + "\n");
  output.write(
    "Candidate: " +
      (report.safeToProceed ? report.candidateVersion : "unavailable (calculation blocked)") +
      "\n",
  );

  const stats = report.classificationStatistics;
  output.write("\nClassification statistics:\n");
  output.write("  commits inspected: " + stats.commitsInspected + "\n");
  output.write("  ordinary commits: " + stats.ordinaryCommits + "\n");
  output.write("  merge commits: " + stats.mergeCommits + "\n");
  output.write("  merge resolution commits: " + stats.mergeResolutionCommits + "\n");
  output.write(
    "  classified / relevant: " + stats.classifiedCommits + " / " + stats.relevantCommits + "\n",
  );
  output.write(
    "  contributing / excluded / blocking: " +
      stats.dispositions.contributing +
      " / " +
      stats.dispositions.excluded +
      " / " +
      stats.dispositions.blocking +
      "\n",
  );
  output.write("  contributing bumps: " + JSON.stringify(stats.contributingBumpCounts) + "\n");
  output.write(
    "  recognized unsafe classifications: " + stats.recognizedUnsafeClassifications + "\n",
  );
  output.write(
    "  recognized unsafe bumps: " + JSON.stringify(stats.recognizedUnsafeBumpCounts) + "\n",
  );

  if (report.legacyOverrides.length === 0) output.write("Legacy overrides: none\n");
  else {
    output.write("Legacy overrides:\n");
    for (const override of report.legacyOverrides)
      output.write(
        "  " +
          override.commit +
          " (" +
          (override.bump ?? "unknown") +
          "): " +
          override.diagnostic +
          "\n",
      );
  }
  if (report.diagnostics.length === 0) output.write("\nDiagnostics: none\n");
  else {
    output.write("\nDiagnostics:\n");
    for (const diagnostic of report.diagnostics) output.write("  - " + diagnostic + "\n");
  }
}

function errorReport(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  return {
    operation: "error",
    safeToProceed: false,
    candidateVersion: null,
    diagnostics: [message],
  };
}

function run(args: string[]): number {
  const jsonMode = jsonRequested(args);
  let options: ParsedOptions | undefined;
  try {
    options = parseOptions(args);
    if (options.help) {
      process.stdout.write(USAGE + "\n");
      return 0;
    }

    const calculationOptionsPresent =
      options.releasedVersion !== undefined ||
      options.baseline !== undefined ||
      options.target !== undefined;
    const repository = path.resolve(options.repository ?? process.cwd());

    if (options.readVersion) {
      if (options.setVersion !== undefined || calculationOptionsPresent)
        throw new CliInputError(
          "--read-version cannot be combined with --set-version or calculation options.",
        );
      const version = options.revision
        ? readSiteVersionAtRevision(repository, options.revision)
        : readSiteVersionFile(repository);
      const resolvedCommit = "commit" in version ? version.commit : undefined;
      const report = {
        operation: "read-version",
        version: version.version,
        source: SITE_VERSION_PATH,
        ...(resolvedCommit ? { revision: resolvedCommit } : {}),
      };
      if (options.format === "json") writeJson(process.stdout, report);
      else {
        process.stdout.write("Website source version: " + version.version + "\n");
        process.stdout.write("Source: " + SITE_VERSION_PATH + "\n");
        if (resolvedCommit) process.stdout.write("Resolved commit SHA: " + resolvedCommit + "\n");
      }
      return 0;
    }

    if (options.setVersion !== undefined) {
      if (calculationOptionsPresent || options.revision !== undefined)
        throw new CliInputError(
          "--set-version cannot be combined with calculation options or --revision.",
        );
      const updated = updateSiteVersionFile(repository, options.setVersion);
      const report = {
        operation: "update-version",
        version: updated.version,
        changed: updated.changed,
        source: SITE_VERSION_PATH,
      };
      if (options.format === "json") writeJson(process.stdout, report);
      else {
        process.stdout.write("Website source version: " + updated.version + "\n");
        process.stdout.write("Source: " + SITE_VERSION_PATH + "\n");
        process.stdout.write(
          "Updated: " + (updated.changed ? "yes" : "no (already current)") + "\n",
        );
      }
      return 0;
    }

    if (options.revision !== undefined)
      throw new CliInputError("--revision is only valid with --read-version.");
    if (
      options.releasedVersion === undefined ||
      options.baseline === undefined ||
      options.target === undefined
    )
      throw new CliInputError(
        "Calculation requires --released-version, --baseline, and --target. Use --help for examples.",
      );

    const result = calculateWebsiteHistory({
      repositoryPath: repository,
      releasedVersion: options.releasedVersion,
      baseline: options.baseline,
      target: options.target,
    });
    const report = calculationReport(options, repository, result);
    if (options.format === "json") writeJson(process.stdout, report);
    else printCalculationHuman(process.stdout, report);
    return report.safeToProceed ? 0 : 2;
  } catch (error) {
    const report = errorReport(error);
    if (options?.format === "json" || jsonMode) writeJson(process.stdout, report);
    else {
      process.stderr.write("Error: " + report.diagnostics[0] + "\n");
      process.stderr.write("Use --help for usage.\n");
    }
    return 1;
  }
}

process.exitCode = run(process.argv.slice(2));
