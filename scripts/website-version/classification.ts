import type { DetectionResult } from "./detection";
import { getLegacyWebsiteOverride } from "./legacy-overrides";

import type { WebsiteBump } from "./types";
export type { WebsiteBump } from "./types";
export type CommitDisposition = "contributes" | "excluded" | "blocking";

export interface WebsiteCommitRecord {
  /** Stable identifier for diagnostics; history traversal is owned by a later phase. */
  commit: string;
  /** Complete Conventional Commit message, including its body and footers. */
  message: string;
  /** Result from detectWebsiteChanges for this commit's explicit tree delta. */
  detection: DetectionResult;
}

export interface CommitClassification {
  commit: string;
  disposition: CommitDisposition;
  type?: string;
  scope?: string;
  breaking?: boolean;
  bump?: WebsiteBump;
  reason: string;
  diagnostics: string[];
  files: DetectionResult["files"];
}

interface ParsedHeader {
  type: string;
  scope?: string;
  breaking: boolean;
}

const HEADER = /^([a-z][a-z0-9-]*)(?:\(([^()\r\n]+)\))?(!)?: (\S.*)$/;

const TYPE_BUMPS: Readonly<Record<string, Exclude<WebsiteBump, "none" | "major">>> = {
  feat: "minor",
  fix: "patch",
  docs: "patch",
  style: "patch",
  perf: "patch",
  refactor: "patch",
  revert: "patch",
  chore: "patch",
  build: "patch",
  ci: "patch",
};

function parseHeader(message: string): ParsedHeader | undefined {
  const firstLine = message.replaceAll("\r\n", "\n").split("\n", 1)[0] ?? "";
  const match = HEADER.exec(firstLine);
  if (!match) return undefined;
  const [, type, scope, breaking] = match;
  if (!type) return undefined;
  return { type, ...(scope ? { scope } : {}), breaking: breaking === "!" };
}

function hasBreakingFooter(message: string): boolean {
  const lines = message.replaceAll("\r\n", "\n").trimEnd().split("\n");
  let footerStart = -1;
  for (let index = lines.length - 1; index > 0; index--) {
    if (lines[index]?.trim() === "") {
      footerStart = index + 1;
      break;
    }
  }
  if (footerStart < 0) return false;
  return lines
    .slice(footerStart)
    .some((line) => /^(?:BREAKING CHANGE|BREAKING-CHANGE):[ \t]*\S/.test(line));
}

function detectorBlockers(record: WebsiteCommitRecord): string[] {
  const { detection } = record;
  if (
    !detection.hasUnresolved &&
    detection.safeToProceed &&
    detection.classification !== "indeterminate"
  )
    return [];
  const diagnostics = ["Website detection is unsafe for commit " + record.commit + "."];
  diagnostics.push(...detection.diagnostics);
  return diagnostics;
}

function result(
  record: WebsiteCommitRecord,
  values: Omit<CommitClassification, "commit" | "files">,
): CommitClassification {
  return { commit: record.commit, files: record.detection.files, ...values };
}

/** Classify a complete commit message only after the detector confirms website impact. */
export function classifyWebsiteCommit(record: WebsiteCommitRecord): CommitClassification {
  const detectionIssues = detectorBlockers(record);
  if (!record.detection.hasRelevant && detectionIssues.length === 0) {
    return result(record, {
      disposition: "excluded",
      bump: "none",
      reason: "The detector confirmed no website-relevant change.",
      diagnostics: [],
    });
  }
  if (!record.detection.hasRelevant) {
    return result(record, {
      disposition: "blocking",
      reason: "Website relevance is unresolved; calculation cannot safely exclude this commit.",
      diagnostics: detectionIssues,
    });
  }

  const header = parseHeader(record.message);
  const diagnostics: string[] = [];
  if (!header) {
    diagnostics.push(
      "Commit " +
        record.commit +
        " has website impact but no valid Conventional Commit header. Expected <type>[(scope)][!]: <description>.",
    );
  }
  if (header?.type === "test") {
    diagnostics.push(
      "Commit " +
        record.commit +
        " is test-prefixed, but the detector confirms website-affecting changes. Use a website change type or separate the website change.",
    );
  }

  let bump: Exclude<WebsiteBump, "none"> | undefined;
  if (header && header.type !== "test") {
    const normalBump = TYPE_BUMPS[header.type];
    if (!normalBump) {
      diagnostics.push(
        "Commit " +
          record.commit +
          ' uses unsupported website commit type "' +
          header.type +
          '". Supported types: ' +
          Object.keys(TYPE_BUMPS).join(", ") +
          "; breaking changes may use any supported type.",
      );
    } else {
      bump = header.breaking || hasBreakingFooter(record.message) ? "major" : normalBump;
    }
  }
  diagnostics.push(...detectionIssues);

  if (diagnostics.length > 0) {
    const override =
      !header && detectionIssues.length === 0 ? getLegacyWebsiteOverride(record.commit) : undefined;
    if (override) {
      const diagnostic =
        "Applied reviewed legacy website version override for " +
        record.commit +
        ": " +
        override.bump +
        ". Reason: " +
        override.reason;
      return result(record, {
        disposition: "contributes",
        bump: override.bump,
        breaking: false,
        reason: diagnostic,
        diagnostics: [diagnostic],
      });
    }
    return result(record, {
      disposition: "blocking",
      ...(header ? { type: header.type, ...(header.scope ? { scope: header.scope } : {}) } : {}),
      ...(header ? { breaking: header.breaking || hasBreakingFooter(record.message) } : {}),
      ...(bump ? { bump } : {}),
      reason: diagnostics.join(" "),
      diagnostics,
    });
  }

  // A valid, supported header is guaranteed here because all other cases add diagnostics.
  const parsed = header!;
  return result(record, {
    disposition: "contributes",
    type: parsed.type,
    ...(parsed.scope ? { scope: parsed.scope } : {}),
    breaking: parsed.breaking || hasBreakingFooter(record.message),
    bump: bump!,
    reason: "Website impact classified as " + bump + ".",
    diagnostics: [],
  });
}
