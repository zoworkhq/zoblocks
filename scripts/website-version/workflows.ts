import { parseDocument } from "yaml";
import type { ChangeClassification, FileSnapshot } from "./detection";

type RecordValue = Record<string, unknown>;

export interface WorkflowImpact {
  classification: ChangeClassification;
  hasUnresolved: boolean;
  reason: string;
  diagnostics: string[];
}

const isRecord = (value: unknown): value is RecordValue =>
  !!value && typeof value === "object" && !Array.isArray(value);
const stable = (value: unknown): string => {
  if (Array.isArray(value)) return "[" + value.map(stable).join(",") + "]";
  if (isRecord(value))
    return (
      "{" +
      Object.entries(value)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, item]) => JSON.stringify(key) + ":" + stable(item))
        .join(",") +
      "}"
    );
  return JSON.stringify(value);
};

function parseYaml(
  text: string | undefined,
  path: string,
): {
  value?: RecordValue;
  diagnostic?: string;
} {
  if (text === undefined) return {};
  try {
    const doc = parseDocument(text);
    if (doc.errors.length || doc.warnings.length)
      return {
        diagnostic:
          path +
          " could not be analyzed: " +
          [...doc.errors, ...doc.warnings].map((error) => error.message).join("; "),
      };
    const value: unknown = doc.toJS();
    return isRecord(value) ? { value } : { diagnostic: path + " must contain a YAML mapping." };
  } catch (error) {
    return {
      diagnostic:
        path +
        " could not be analyzed: " +
        (error instanceof Error ? error.message : String(error)),
    };
  }
}

function localWorkflowPath(value: unknown): string | undefined {
  if (typeof value !== "string" || !value.startsWith("./.github/workflows/")) return undefined;
  const path = value.slice(2);
  return path.endsWith(".yml") || path.endsWith(".yaml") ? path : undefined;
}

function actionDirectory(value: unknown): string | undefined {
  if (typeof value !== "string" || !value.startsWith("./.github/actions/")) return undefined;
  return value.slice(2).replace(/\/$/, "");
}

function actionMetadata(value: RecordValue): RecordValue {
  const result: RecordValue = { ...value };
  delete result.name;
  delete result.description;
  for (const field of ["inputs", "outputs"]) {
    const entries = result[field];
    if (!isRecord(entries)) continue;
    result[field] = Object.fromEntries(
      Object.entries(entries).map(([name, raw]) => {
        if (!isRecord(raw)) return [name, raw];
        const item = { ...raw };
        delete item.description;
        return [name, item];
      }),
    );
  }
  return result;
}

function isDocsDeployJob(id: string, job: unknown): boolean {
  if (id === "deploy-docs" || id === "deploy-preview") return true;
  if (!isRecord(job)) return false;
  if (isRecord(job.env) && job.env.WEBSITE_PRODUCTION_JOB === "docs") return true;
  if (JSON.stringify(job).includes("VERCEL_PROJECT_ID_DOCS")) return true;
  const environment = job.environment;
  if (isRecord(environment) && typeof environment.url === "string") {
    if (environment.url.includes("zoblocks.design")) return true;
  }
  const steps = Array.isArray(job.steps) ? job.steps : [];
  return steps.some((step) => {
    if (!isRecord(step) || !String(step.uses ?? "").includes("vercel-deploy")) return false;
    const withValues = isRecord(step.with) ? step.with : {};
    return String(withValues["project-id"] ?? "").includes("DOCS");
  });
}

function deploymentStep(step: RecordValue): boolean {
  if (typeof step.uses === "string") return true;
  if (typeof step.run !== "string") return false;
  return /\b(?:vercel|next\s+build|pnpm\s+(?:exec\s+)?(?:build|install)|turbo\s+run\s+build)\b/i.test(
    step.run,
  );
}

function jobProjection(job: RecordValue): RecordValue {
  const result: RecordValue = {};
  for (const [key, value] of Object.entries(job)) {
    if (key === "name" || key === "timeout-minutes" || key === "steps") continue;
    result[key] = value;
  }
  const steps = Array.isArray(job.steps) ? job.steps : [];
  result.steps = steps
    .filter(isRecord)
    .filter(
      (step) =>
        (isRecord(job.env) && job.env.WEBSITE_PRODUCTION_JOB === "docs") || deploymentStep(step),
    )
    .map((step) => {
      const projected: RecordValue = {};
      for (const [key, value] of Object.entries(step)) {
        if (key === "name") continue;
        projected[key] = value;
      }
      return projected;
    });
  return result;
}

function actionProjection(
  directory: string,
  files: FileSnapshot,
  diagnostics: string[],
): RecordValue | undefined {
  const prefix = directory + "/";
  const content: RecordValue = {};
  let metadata = false;
  for (const [path, text] of Object.entries(files)) {
    if (!path.startsWith(prefix) || /(^|\/)(?:README|CHANGELOG)(?:\.[^/]*)?$/i.test(path)) continue;
    if (path === prefix + "action.yml" || path === prefix + "action.yaml") {
      const parsed = parseYaml(text, path);
      if (!parsed.value) {
        diagnostics.push(parsed.diagnostic ?? path + " could not be analyzed.");
        continue;
      }
      content[path] = actionMetadata(parsed.value);
      metadata = true;
    } else {
      content[path] = text;
    }
  }
  if (!metadata) diagnostics.push(directory + " is used by docs deployment but has no action.yml.");
  return content;
}

function collectWorkflow(
  path: string,
  files: FileSnapshot,
  diagnostics: string[],
  visited: Set<string>,
  actionDirs: Set<string>,
  reusable: boolean,
): unknown {
  if (visited.has(path)) return { path, cycle: true };
  visited.add(path);
  const parsed = parseYaml(files[path], path);
  if (!parsed.value) {
    diagnostics.push(parsed.diagnostic ?? path + " is missing.");
    return { path, unresolved: true };
  }
  const jobs = parsed.value.jobs;
  if (!isRecord(jobs)) {
    diagnostics.push(path + " has no jobs mapping.");
    return { path, unresolved: true };
  }
  const selected = reusable
    ? Object.entries(jobs)
    : Object.entries(jobs).filter(([id, job]) => isDocsDeployJob(id, job));
  const projectedJobs: RecordValue = {};
  for (const [id, rawJob] of selected) {
    if (!isRecord(rawJob)) {
      diagnostics.push(path + " job " + id + " must be a mapping.");
      projectedJobs[id] = { unresolved: true };
      continue;
    }
    const job = jobProjection(rawJob);
    const workflow = localWorkflowPath(rawJob.uses);
    if (workflow) {
      job.reusableWorkflow = collectWorkflow(
        workflow,
        files,
        diagnostics,
        visited,
        actionDirs,
        true,
      );
    }
    for (const step of Array.isArray(rawJob.steps) ? rawJob.steps : []) {
      if (!isRecord(step)) continue;
      const directory = actionDirectory(step.uses);
      if (directory) actionDirs.add(directory);
    }
    projectedJobs[id] = job;
  }
  visited.delete(path);
  return { path, jobs: projectedJobs };
}

function referencedWorkflowEnv(workflow: unknown, root: RecordValue | undefined): RecordValue {
  const serialized = JSON.stringify(workflow);
  const names = [
    ...new Set(
      [...serialized.matchAll(/\benv\.([A-Za-z_][\w]*)/g)]
        .map((match) => match[1])
        .filter((name): name is string => !!name),
    ),
  ];
  const env = isRecord(root?.env) ? root.env : {};
  return Object.fromEntries(names.sort().map((name) => [name, env[name] ?? null]));
}

function deploymentProjection(files: FileSnapshot): {
  value: unknown;
  actionDirs: Set<string>;
  diagnostics: string[];
} {
  const diagnostics: string[] = [];
  const actionDirs = new Set<string>();
  const workflowFiles = Object.keys(files)
    .filter((path) => /^\.github\/workflows\/[^/]+\.(?:yml|yaml)$/.test(path))
    .sort();
  const projections: unknown[] = [];
  for (const path of workflowFiles) {
    const root = parseYaml(files[path], path);
    if (!root.value) {
      // A malformed unrelated workflow cannot affect the output projection.
      // It is included as unresolved only when this file is a changed entrypoint
      // or is reached as a reusable workflow below.
      continue;
    }
    const hasDocsJob =
      isRecord(root.value.jobs) &&
      Object.entries(root.value.jobs).some(([id, job]) => isDocsDeployJob(id, job));
    if (!hasDocsJob) continue;
    const workflow = collectWorkflow(path, files, diagnostics, new Set(), actionDirs, false);
    projections.push({
      workflow,
      env: referencedWorkflowEnv(workflow, root.value),
    });
  }
  const actions: RecordValue = {};
  for (const directory of [...actionDirs].sort()) {
    actions[directory] = actionProjection(directory, files, diagnostics) ?? null;
  }
  return { value: { projections, actions }, actionDirs, diagnostics };
}

/** Analyze only workflow and local-action paths that feed docs deployment. */
export function analyzeWorkflowChange(
  path: string,
  baselineFiles: FileSnapshot,
  currentFiles: FileSnapshot,
): WorkflowImpact | undefined {
  if (!path.startsWith(".github/workflows/") && !path.startsWith(".github/actions/"))
    return undefined;
  const before = deploymentProjection(baselineFiles);
  const after = deploymentProjection(currentFiles);
  const diagnostics = [...before.diagnostics, ...after.diagnostics];

  if (path.startsWith(".github/workflows/")) {
    const existed = path in baselineFiles || path in currentFiles;
    const directError =
      (path in baselineFiles && parseYaml(baselineFiles[path], path).diagnostic) ||
      (path in currentFiles && parseYaml(currentFiles[path], path).diagnostic);
    if (existed && (directError || diagnostics.some((message) => message.startsWith(path + " ")))) {
      return {
        classification: "indeterminate",
        hasUnresolved: true,
        reason: "Website workflow impact could not be analyzed.",
        diagnostics: [...new Set([...diagnostics, ...(directError ? [directError] : [])])],
      };
    }
  } else {
    const directory = path.slice(0, path.lastIndexOf("/"));
    if (!before.actionDirs.has(directory) && !after.actionDirs.has(directory))
      return {
        classification: "irrelevant",
        hasUnresolved: false,
        reason: "This local action is not used by docs deployment workflows.",
        diagnostics: [],
      };
  }

  const unresolved = diagnostics.length > 0;
  const changed = stable(before.value) !== stable(after.value);
  return {
    classification: changed ? "relevant" : unresolved ? "indeterminate" : "irrelevant",
    hasUnresolved: unresolved,
    reason: changed
      ? "Docs deployment workflow or a referenced local action changed."
      : unresolved
        ? "Could not prove that workflow changes are unrelated to docs deployment."
        : "Docs deployment configuration is unchanged.",
    diagnostics: [...new Set(diagnostics)],
  };
}
