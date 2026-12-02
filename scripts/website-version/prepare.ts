import path from "node:path";
import { GitHubWebsiteVersionRemote } from "./github-remote";
import { planWebsiteVersionPreparation } from "./preparation";
import { assertWebsiteVersionRemoteMutationsApproved } from "./remote-activation";
import { reconcileWebsiteVersionPullRequest } from "./remote-reconciliation";

function usage(): never {
  throw new Error(
    "Usage: prepare.ts plan --target <revision> [--repository <path>] | reconcile --target <revision> --expected-fingerprint <sha256> [--repository <path>]",
  );
}

function parseArguments(args: string[]): {
  operation: "plan" | "reconcile";
  target: string;
  repositoryPath: string;
  expectedFingerprint?: string;
} {
  const [operation, ...rest] = args;
  if (operation !== "plan" && operation !== "reconcile") usage();
  const values = new Map<string, string>();
  for (let index = 0; index < rest.length; index++) {
    const key = rest[index]!;
    if (key !== "--target" && key !== "--repository" && key !== "--expected-fingerprint") usage();
    if (values.has(key)) throw new Error("Option " + key + " was specified more than once.");
    const value = rest[index + 1];
    if (!value || value.startsWith("--")) throw new Error("Missing value for " + key + ".");
    values.set(key, value);
    index++;
  }
  const target = values.get("--target");
  if (!target) throw new Error("A target revision is required.");
  const expectedFingerprint = values.get("--expected-fingerprint");
  if (operation === "reconcile" && !expectedFingerprint)
    throw new Error("Reconciliation requires the plan fingerprint from the read-only plan job.");
  if (operation === "plan" && expectedFingerprint)
    throw new Error("A plan operation does not accept an expected fingerprint.");
  return {
    operation,
    target,
    repositoryPath: path.resolve(values.get("--repository") ?? process.cwd()),
    ...(expectedFingerprint ? { expectedFingerprint } : {}),
  };
}

async function run(args: string[]): Promise<number> {
  try {
    const options = parseArguments(args);
    const plan = planWebsiteVersionPreparation(options.repositoryPath, options.target);
    if (plan.status === "blocked") {
      process.stdout.write(JSON.stringify({ status: "blocked", plan }, null, 2) + "\n");
      return 2;
    }
    if (options.operation === "plan") {
      process.stdout.write(JSON.stringify({ status: "ready", plan }, null, 2) + "\n");
      return 0;
    }
    if (plan.fingerprint !== options.expectedFingerprint) {
      process.stdout.write(
        JSON.stringify(
          {
            status: "blocked",
            plan,
            diagnostics: [
              "The calculation no longer matches the plan approved by the preceding job. No remote operation was attempted.",
            ],
          },
          null,
          2,
        ) + "\n",
      );
      return 2;
    }

    const activationEnabled = process.env.WEBSITE_VERSION_REMOTE_MUTATIONS === "enabled";
    if (!activationEnabled) {
      process.stdout.write(
        JSON.stringify(
          {
            status: "disabled",
            plan,
            diagnostics: ["Remote website version mutations are disabled."],
          },
          null,
          2,
        ) + "\n",
      );
      return 0;
    }

    if (plan.action === "current") {
      process.stdout.write(
        JSON.stringify(
          {
            status: "disabled",
            plan,
            diagnostics: [
              "No website version source change is needed. Remote PR reconciliation remains disabled until Phase 4D production provenance validation is implemented and approved.",
            ],
          },
          null,
          2,
        ) + "\n",
      );
      return 0;
    }

    assertWebsiteVersionRemoteMutationsApproved();
    const remote = new GitHubWebsiteVersionRemote(options.repositoryPath, process.env.RELEASE_PAT);
    await remote.authenticate();
    const reconciliation = await reconcileWebsiteVersionPullRequest({
      plan,
      remote,
      activationEnabled,
      releasePat: process.env.RELEASE_PAT,
    });
    process.stdout.write(JSON.stringify({ status: "ready", plan, reconciliation }, null, 2) + "\n");
    return 0;
  } catch (error) {
    process.stdout.write(
      JSON.stringify(
        {
          status: "blocked",
          diagnostics: [error instanceof Error ? error.message : String(error)],
        },
        null,
        2,
      ) + "\n",
    );
    return 1;
  }
}

void run(process.argv.slice(2)).then((code) => {
  process.exitCode = code;
});
