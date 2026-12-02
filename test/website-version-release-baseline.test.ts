import { execFileSync } from "node:child_process";
import { appendFileSync, mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  compareWebsiteVersions,
  discoverWebsiteReleaseBaseline,
  parseWebsiteReleaseTag,
} from "../scripts/website-version/release-baseline";

const temporaryRepositories: string[] = [];

function git(repository: string, ...args: string[]): string {
  return execFileSync("git", args, { cwd: repository, encoding: "utf8" }).trim();
}

function repository(): string {
  const directory = mkdtempSync(path.join(os.tmpdir(), "website-release-baseline-test-"));
  temporaryRepositories.push(directory);
  git(directory, "init", "-q", "--initial-branch=dev");
  git(directory, "config", "user.name", "Website Version Test");
  git(directory, "config", "user.email", "website-version@example.invalid");
  writeFileSync(path.join(directory, "baseline.txt"), "baseline\n");
  git(directory, "add", "-A");
  git(directory, "commit", "-q", "-m", "chore: create baseline");
  return directory;
}

function commit(directory: string, message: string, file = "baseline.txt"): string {
  mkdirSync(path.dirname(path.join(directory, file)), { recursive: true });
  writeFileSync(path.join(directory, file), message + "\n");
  git(directory, "add", "-A");
  git(directory, "commit", "-q", "-m", message);
  return git(directory, "rev-parse", "HEAD");
}

function tag(directory: string, name: string, annotated = false): string {
  if (annotated) git(directory, "tag", "-a", name, "-m", "Release " + name);
  else git(directory, "tag", name);
  return git(directory, "rev-parse", name + "^{commit}");
}

afterEach(() => {
  for (const directory of temporaryRepositories.splice(0))
    rmSync(directory, { recursive: true, force: true });
});

describe("website release tag parsing", () => {
  it("accepts only strict stable website SemVer tags", () => {
    expect(parseWebsiteReleaseTag("website-v0.1.0")).toEqual({
      tag: "website-v0.1.0",
      version: "0.1.0",
    });
    for (const invalid of [
      "website-v01.1.0",
      "website-v1.01.0",
      "website-v1.0.00",
      "website-v1.0",
      "website-v1.0.0-rc.1",
      "website-v1.0.0+build.4",
      "website-vv1.0.0",
    ])
      expect(() => parseWebsiteReleaseTag(invalid), invalid).toThrow();
  });

  it("ignores npm package tags", () => {
    expect(parseWebsiteReleaseTag("v9.0.0")).toBeUndefined();
    expect(parseWebsiteReleaseTag("@zoblocks/tabs@9.0.0")).toBeUndefined();
  });

  it("orders versions numerically by SemVer fields", () => {
    expect(compareWebsiteVersions("0.10.0", "0.9.0")).toBeGreaterThan(0);
    expect(compareWebsiteVersions("2.0.0", "1.99.99")).toBeGreaterThan(0);
    expect(compareWebsiteVersions("1.2.3", "1.2.3")).toBe(0);
  });
});

describe("website release baseline discovery", () => {
  it("selects the semantic latest and resolves lightweight and annotated tags to commits", () => {
    const directory = repository();
    const first = git(directory, "rev-parse", "HEAD");
    tag(directory, "website-v0.9.0");
    commit(directory, "feat: version ten");
    const second = tag(directory, "website-v0.10.0", true);
    commit(directory, "feat: target");
    const target = git(directory, "rev-parse", "HEAD");

    expect(git(directory, "cat-file", "-t", "refs/tags/website-v0.9.0")).toBe("commit");
    expect(git(directory, "cat-file", "-t", "refs/tags/website-v0.10.0")).toBe("tag");
    expect(first).not.toBe(second);
    expect(discoverWebsiteReleaseBaseline(directory, target)).toEqual({
      tag: "website-v0.10.0",
      version: "0.10.0",
      commit: second,
    });
  });

  it("ignores npm tags while selecting the website baseline", () => {
    const directory = repository();
    const baseline = tag(directory, "website-v0.1.0");
    git(directory, "tag", "v99.0.0", baseline);
    commit(directory, "feat: target");
    expect(discoverWebsiteReleaseBaseline(directory, "HEAD").version).toBe("0.1.0");
  });

  it("fails when website release tags are missing", () => {
    const directory = repository();
    expect(() => discoverWebsiteReleaseBaseline(directory, "HEAD")).toThrow(
      "No strict website release tags",
    );
  });

  it("does not fall back to an older reachable tag when the latest is unreachable", () => {
    const directory = repository();
    const older = tag(directory, "website-v0.1.0");
    git(directory, "switch", "-q", "-c", "release-line");
    commit(directory, "release boundary");
    tag(directory, "website-v0.2.0");
    git(directory, "switch", "-q", "dev");
    commit(directory, "dev target");
    expect(() => discoverWebsiteReleaseBaseline(directory, "HEAD")).toThrow(
      "Latest website release boundary website-v0.2.0",
    );
    expect(git(directory, "merge-base", "--is-ancestor", older, "HEAD") || "").toBe("");
  });

  it.each(["malformed loose ref", "loose missing object", "packed missing object"])(
    "blocks a higher website tag with a %s instead of selecting the lower tag",
    (damage) => {
      const directory = repository();
      const lower = tag(directory, "website-v0.1.0");
      const ref = "refs/tags/website-v0.2.0";
      const missing = "1".repeat(lower.length);
      if (damage === "packed missing object") {
        git(directory, "pack-refs", "--all");
        appendFileSync(path.join(directory, ".git/packed-refs"), missing + " " + ref + "\n");
      } else {
        writeFileSync(
          path.join(directory, ".git", ref),
          (damage === "malformed loose ref" ? "invalid" : missing) + "\n",
        );
      }
      expect(() => discoverWebsiteReleaseBaseline(directory, "HEAD")).toThrow(
        /Cannot establish complete website release tag evidence.*website-v0\.2\.0/,
      );
    },
  );

  it("rejects semantically inconsistent release history", () => {
    const directory = repository();
    tag(directory, "website-v0.2.0");
    commit(directory, "later commit");
    tag(directory, "website-v0.1.0");
    expect(() => discoverWebsiteReleaseBaseline(directory, "HEAD")).toThrow(
      "Website release history is inconsistent",
    );
  });

  it("requires complete rather than shallow Git history", () => {
    const source = repository();
    tag(source, "website-v0.1.0");
    commit(source, "later commit");
    const clone = mkdtempSync(path.join(os.tmpdir(), "website-release-shallow-test-"));
    temporaryRepositories.push(clone);
    git(path.dirname(clone), "clone", "--depth", "1", "--no-tags", "file://" + source, clone);
    expect(() => discoverWebsiteReleaseBaseline(clone, "HEAD")).toThrow("history is shallow");
  });
});
