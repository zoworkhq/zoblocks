import * as ts from "typescript";

export interface ImportDiscovery {
  packages: Set<string>;
  workspacePackagesByPath: Map<string, Set<string>>;
  externalPackagesByPath: Map<string, Set<string>>;
}

const workspacePackage = (specifier: string): string | undefined => {
  const match = /^(@zoblocks\/[a-z\d][\w.-]*)(?:\/.*)?$/i.exec(specifier);
  return match?.[1];
};

const NODE_BUILTINS = new Set([
  "assert",
  "buffer",
  "child_process",
  "crypto",
  "events",
  "fs",
  "http",
  "https",
  "module",
  "net",
  "os",
  "path",
  "process",
  "querystring",
  "readline",
  "stream",
  "string_decoder",
  "timers",
  "tty",
  "url",
  "util",
  "vm",
  "zlib",
]);

function externalPackage(specifier: string): string | undefined {
  if (
    /^(?:node:|[.#/])/.test(specifier) ||
    specifier.startsWith("@/") ||
    specifier.startsWith("@examples/")
  )
    return undefined;
  const parts = specifier.split("/");
  const name = specifier.startsWith("@") ? parts.slice(0, 2).join("/") : parts[0];
  if (!name || name.startsWith("@zoblocks/") || NODE_BUILTINS.has(name)) return undefined;
  return name;
}

function propertyName(name: ts.PropertyName | undefined): string | undefined {
  if (!name) return undefined;
  if (ts.isIdentifier(name) || ts.isStringLiteralLike(name) || ts.isNumericLiteral(name))
    return name.text;
  return undefined;
}

function literal(node: ts.Expression | undefined): string | undefined {
  if (!node) return undefined;
  if (ts.isStringLiteralLike(node)) return node.text;
  if (ts.isTemplateExpression(node) && node.templateSpans.length === 0) return node.head.text;
  return undefined;
}

function addAliasTarget(
  value: string,
  packagesByDirectory: ReadonlyMap<string, string>,
  packages: Set<string>,
): void {
  const direct = workspacePackage(value);
  if (direct) packages.add(direct);
  const normalized = value.replaceAll(String.fromCharCode(92), "/");
  const match = /(?:^|\/)packages\/([^/]+)(?:\/|$)/.exec(normalized);
  const directory = match?.[1];
  const name = directory ? packagesByDirectory.get(directory) : undefined;
  if (name) packages.add(name);
}

function inspectNextAliases(
  source: ts.SourceFile,
  packagesByDirectory: ReadonlyMap<string, string>,
  packages: Set<string>,
): void {
  const inspectAliasObject = (node: ts.Expression): void => {
    if (!ts.isObjectLiteralExpression(node)) return;
    for (const entry of node.properties) {
      if (!ts.isPropertyAssignment(entry)) continue;
      const name = propertyName(entry.name);
      if (!name) continue;
      const packageName = workspacePackage(name);
      if (packageName) packages.add(packageName);
      addAliasTarget(literal(entry.initializer) ?? "", packagesByDirectory, packages);
    }
  };

  const visit = (node: ts.Node): void => {
    if (ts.isPropertyAssignment(node)) {
      const name = propertyName(node.name);
      if (name === "transpilePackages" && ts.isArrayLiteralExpression(node.initializer)) {
        for (const entry of node.initializer.elements) {
          if (ts.isStringLiteralLike(entry)) {
            const packageName = workspacePackage(entry.text);
            if (packageName) packages.add(packageName);
          }
        }
      }
      if (name === "resolveAlias" || name === "alias") inspectAliasObject(node.initializer);
    }

    // Webpack configurations commonly assign config.resolve.alias after the
    // initial config object has been created. Read only literal property keys
    // and literal targets so comments and unrelated strings cannot add edges.
    if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken) {
      const left = node.left;
      const key = ts.isElementAccessExpression(left) ? literal(left.argumentExpression) : undefined;
      const value = literal(node.right);
      if (key && value && (key.startsWith("@zoblocks/") || value.includes("packages/"))) {
        addAliasTarget(key, packagesByDirectory, packages);
        addAliasTarget(value, packagesByDirectory, packages);
      }
    }
    ts.forEachChild(node, visit);
  };

  visit(source);
}

/** Discover runtime and type-level package dependencies in executable source. */
export function discoverWorkspaceImports(
  files: ReadonlyMap<string, string>,
  packagesByDirectory: ReadonlyMap<string, string>,
  shouldInspect: (path: string) => boolean,
): ImportDiscovery {
  const packages = new Set<string>();
  const workspacePackagesByPath = new Map<string, Set<string>>();
  const externalPackagesByPath = new Map<string, Set<string>>();
  for (const [path, text] of files) {
    if (!shouldInspect(path) || !/\.[cm]?[jt]sx?$/.test(path)) continue;
    const kind = /\.[jt]sx$/.test(path)
      ? ts.ScriptKind.TSX
      : /\.jsx?$/.test(path)
        ? ts.ScriptKind.JS
        : ts.ScriptKind.TS;
    const source = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true, kind);
    const visit = (node: ts.Node): void => {
      let specifier: string | undefined;
      if (
        (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
        node.moduleSpecifier &&
        ts.isStringLiteralLike(node.moduleSpecifier)
      ) {
        specifier = node.moduleSpecifier.text;
      } else if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) {
        const argument = node.argument.literal;
        if (ts.isStringLiteralLike(argument)) specifier = argument.text;
      } else if (ts.isCallExpression(node)) {
        const isDynamicImport = node.expression.kind === ts.SyntaxKind.ImportKeyword;
        const isRequire = ts.isIdentifier(node.expression) && node.expression.text === "require";
        const first = node.arguments[0];
        if ((isDynamicImport || isRequire) && first && ts.isStringLiteralLike(first))
          specifier = first.text;
      }
      if (specifier) {
        const packageName = workspacePackage(specifier);
        if (packageName) {
          packages.add(packageName);
          const entries = workspacePackagesByPath.get(path) ?? new Set<string>();
          entries.add(packageName);
          workspacePackagesByPath.set(path, entries);
        }
        const external = externalPackage(specifier);
        if (external) {
          const entries = externalPackagesByPath.get(path) ?? new Set<string>();
          entries.add(external);
          externalPackagesByPath.set(path, entries);
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
    if (path === "apps/docs/next.config.ts") {
      const aliases = new Set<string>();
      inspectNextAliases(source, packagesByDirectory, aliases);
      for (const name of aliases) {
        packages.add(name);
        const entries = workspacePackagesByPath.get(path) ?? new Set<string>();
        entries.add(name);
        workspacePackagesByPath.set(path, entries);
      }
    }
  }
  return { packages, workspacePackagesByPath, externalPackagesByPath };
}
