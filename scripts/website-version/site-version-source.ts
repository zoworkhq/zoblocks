import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import ts from "typescript";
import { applyWebsiteVersionBump } from "./calculation";

export const SITE_VERSION_PATH = "apps/docs/src/lib/site-version.ts";
const SITE_VERSION_NAME = "SITE_VERSION";

export interface SiteVersionSourceResult {
  version: string;
  source: string;
}

export interface SiteVersionUpdateResult extends SiteVersionSourceResult {
  changed: boolean;
}

export interface CommittedSiteVersion extends SiteVersionSourceResult {
  commit: string;
}

function validateVersion(version: string): string {
  try {
    return applyWebsiteVersionBump(version, "none");
  } catch (error) {
    throw new Error(
      "Invalid stable website version: " + (error instanceof Error ? error.message : String(error)),
      { cause: error },
    );
  }
}

function bindingContainsName(binding: ts.BindingName, expected: string): boolean {
  if (ts.isIdentifier(binding)) return binding.text === expected;
  return binding.elements.some(
    (element) => !ts.isOmittedExpression(element) && bindingContainsName(element.name, expected),
  );
}

function declarationUsesName(node: ts.Node, expected: string): boolean {
  if (ts.isVariableDeclaration(node) || ts.isParameter(node))
    return bindingContainsName(node.name, expected);
  if (ts.isModuleDeclaration(node))
    return ts.isIdentifier(node.name) && node.name.text === expected;
  if (
    ts.isFunctionDeclaration(node) ||
    ts.isClassDeclaration(node) ||
    ts.isEnumDeclaration(node) ||
    ts.isInterfaceDeclaration(node) ||
    ts.isTypeAliasDeclaration(node) ||
    ts.isImportClause(node) ||
    ts.isImportSpecifier(node) ||
    ts.isNamespaceImport(node) ||
    ts.isImportEqualsDeclaration(node) ||
    ts.isTypeParameterDeclaration(node)
  )
    return node.name?.text === expected;
  return false;
}

function fail(message: string): never {
  throw new Error("Invalid website version source: " + message);
}

function findVersionLiteral(source: string): {
  version: string;
  start: number;
  end: number;
} {
  const sourceFile = ts.createSourceFile(
    SITE_VERSION_PATH,
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  );
  const parseDiagnostics = (
    sourceFile as ts.SourceFile & { parseDiagnostics: readonly ts.Diagnostic[] }
  ).parseDiagnostics;
  if (parseDiagnostics.length > 0) {
    const message = parseDiagnostics
      .map((diagnostic) => ts.flattenDiagnosticMessageText(diagnostic.messageText, " "))
      .join(" ");
    return fail("TypeScript parsing failed: " + message);
  }

  const declarations: ts.Node[] = [];
  let aliasedExports = 0;
  const visit = (node: ts.Node): void => {
    if (declarationUsesName(node, SITE_VERSION_NAME)) declarations.push(node);
    if (
      ts.isExportSpecifier(node) &&
      (node.name.text === SITE_VERSION_NAME || node.propertyName?.text === SITE_VERSION_NAME)
    )
      aliasedExports++;
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);

  if (declarations.length !== 1 || aliasedExports > 0)
    return fail(
      "expected exactly one SITE_VERSION declaration and no additional imports or exports for that name.",
    );

  const declaration = declarations[0];
  if (!declaration || !ts.isVariableDeclaration(declaration))
    return fail("SITE_VERSION must be declared as an exported const.");
  if (!ts.isIdentifier(declaration.name) || declaration.name.text !== SITE_VERSION_NAME)
    return fail("SITE_VERSION must use a single identifier declaration.");

  const declarationList = declaration.parent;
  const statement = declarationList.parent;
  if (
    !ts.isVariableDeclarationList(declarationList) ||
    !ts.isVariableStatement(statement) ||
    statement.parent !== sourceFile ||
    declarationList.declarations.length !== 1 ||
    (declarationList.flags & ts.NodeFlags.Const) === 0
  )
    return fail("SITE_VERSION must be a single top-level const declaration.");

  const modifiers = ts.canHaveModifiers(statement) ? (ts.getModifiers(statement) ?? []) : [];
  if (modifiers.length !== 1 || modifiers[0]?.kind !== ts.SyntaxKind.ExportKeyword)
    return fail("SITE_VERSION must be exported directly from the source file.");

  if (!declaration.initializer || !ts.isStringLiteral(declaration.initializer))
    return fail("SITE_VERSION must have a quoted string literal initializer.");

  const version = validateVersion(declaration.initializer.text);
  if (version !== declaration.initializer.text)
    return fail("SITE_VERSION must use its canonical stable SemVer spelling.");

  return {
    version,
    start: declaration.initializer.getStart(sourceFile),
    end: declaration.initializer.getEnd(),
  };
}

/** Parse one unambiguous exported stable version without evaluating source code. */
export function readSiteVersionSource(source: string): SiteVersionSourceResult {
  return { version: findVersionLiteral(source).version, source };
}

/** Replace only the existing string literal, leaving all other source bytes alone. */
export function updateSiteVersionSource(source: string, version: string): SiteVersionUpdateResult {
  const canonical = validateVersion(version);
  const current = findVersionLiteral(source);
  if (current.version === canonical) return { version: canonical, source, changed: false };
  const updatedSource =
    source.slice(0, current.start) + JSON.stringify(canonical) + source.slice(current.end);
  return { version: canonical, source: updatedSource, changed: true };
}

export function readSiteVersionFile(repositoryPath: string): SiteVersionSourceResult {
  const filePath = path.join(path.resolve(repositoryPath), SITE_VERSION_PATH);
  return readSiteVersionSource(readFileSync(filePath, "utf8"));
}

export function updateSiteVersionFile(
  repositoryPath: string,
  version: string,
): SiteVersionUpdateResult {
  const filePath = path.join(path.resolve(repositoryPath), SITE_VERSION_PATH);
  const current = readFileSync(filePath, "utf8");
  const result = updateSiteVersionSource(current, version);
  if (result.changed) writeFileSync(filePath, result.source, "utf8");
  return result;
}

function runGit(repositoryPath: string, args: string[]): Buffer {
  const result = spawnSync("git", args, {
    cwd: path.resolve(repositoryPath),
    env: { ...process.env, GIT_NO_LAZY_FETCH: "1", GIT_NO_REPLACE_OBJECTS: "1" },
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

/** Read the source blob from an exact committed tree, never from the working tree. */
export function readSiteVersionAtRevision(
  repositoryPath: string,
  revision: string,
): CommittedSiteVersion {
  if (!revision.trim()) throw new Error("A Git revision is required to read a committed version.");
  const resolved = runGit(repositoryPath, [
    "rev-parse",
    "--verify",
    "--end-of-options",
    revision + "^{commit}",
  ])
    .toString("ascii")
    .trim();
  if (!/^[0-9a-f]{40,64}$/i.test(resolved))
    throw new Error('Git revision "' + revision + '" did not resolve to a full commit SHA.');

  const entry = runGit(repositoryPath, [
    "ls-tree",
    "--full-tree",
    resolved,
    "--",
    SITE_VERSION_PATH,
  ])
    .toString("ascii")
    .trim();
  if (!entry) throw new Error("The committed website version source is missing.");
  const objectId = /^100(?:644|755) blob ([0-9a-f]{40,64})\t/.exec(entry)?.[1];
  if (!objectId) throw new Error("The committed website version source must be a regular file.");

  const contents = runGit(repositoryPath, ["cat-file", "blob", objectId]);
  let source: string;
  try {
    source = new TextDecoder("utf-8", { fatal: true }).decode(contents);
  } catch {
    throw new Error("The committed website version source is not valid UTF-8.");
  }
  return { ...readSiteVersionSource(source), commit: resolved };
}
