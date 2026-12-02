import { parseArgs } from "node:util";
import { validateWebsiteProductionVersion } from "./production-validation";

const usage = `Validate the committed website version for an exact proposed production revision.

pnpm --silent exec tsx scripts/website-version/validate-production.ts --target <revision>
  [--repository <path>] [--format human|json]

Exit 0 means the committed version is correct. Deployment authorization is always blocked.
Exit 2 means version validation was blocked. Exit 1 means invalid CLI arguments.`;

function run(args: string[]): number {
  try {
    const { values } = parseArgs({
      args,
      options: {
        target: { type: "string" },
        repository: { type: "string" },
        format: { type: "string", default: "human" },
        help: { type: "boolean" },
      },
    });
    if (values.help) {
      process.stdout.write(usage + "\n");
      return 0;
    }
    if (!values.target?.trim()) throw new Error("--target requires a Git revision.");
    if (values.format !== "human" && values.format !== "json")
      throw new Error("--format must be human or json.");

    const result = validateWebsiteProductionVersion(
      values.repository ?? process.cwd(),
      values.target,
    );
    if (values.format === "json") process.stdout.write(JSON.stringify(result, null, 2) + "\n");
    else {
      process.stdout.write(
        [
          "Version correctness: " + (result.versionCorrect ? "established" : "blocked"),
          "Release provenance: " + (result.releaseProvenanceVerified ? "verified" : "unverified"),
          "Revision freshness: " + result.revisionFreshness,
          "Deployment authorization: " +
            (result.productionAuthorizationBlocked ? "blocked" : "authorized"),
          "Target SHA: " + (result.targetCommit ?? "unresolved"),
          "Release tag: " + (result.baseline?.tag ?? "unavailable"),
          "Release boundary SHA: " + (result.baseline?.commit ?? "unavailable"),
          "Released version: " + (result.releasedVersion ?? "unavailable"),
          "Expected version: " + (result.expectedVersion ?? "unavailable"),
          "Committed version: " + (result.committedVersion ?? "unavailable"),
          ...result.diagnostics.map((diagnostic) => "  - " + diagnostic),
        ].join("\n") + "\n",
      );
    }
    return result.status === "valid" ? 0 : 2;
  } catch (error) {
    process.stderr.write(
      "Error: " + (error instanceof Error ? error.message : String(error)) + "\n",
    );
    return 1;
  }
}

process.exitCode = run(process.argv.slice(2));
