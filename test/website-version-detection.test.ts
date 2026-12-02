import { describe, expect, it } from "vitest";
import { parse, stringify } from "yaml";
import {
  detectWebsiteChanges,
  type ChangedPath,
  type FileSnapshot,
} from "../scripts/website-version/detection";

const docsManifest = {
  name: "@zoblocks/docs",
  version: "0.1.0",
  dependencies: { "@zoblocks/tabs": "workspace:*", "@zoblocks/identity": "workspace:*" },
  devDependencies: { vitest: "^4", next: "^16" },
  scripts: { build: "next build", test: "vitest run" },
};
const tabsManifest = {
  name: "@zoblocks/tabs",
  version: "1.0.0",
  dependencies: { "@zoblocks/tabs-core": "workspace:*" },
};
const identityManifest = { name: "@zoblocks/identity", version: "1.0.0", dependencies: {} };
const tabsCoreManifest = { name: "@zoblocks/tabs-core", version: "1.0.0", dependencies: {} };
const unrelatedManifest = { name: "@zoblocks/unrelated", version: "1.0.0", dependencies: {} };
const packageJson = (value: unknown) => JSON.stringify(value);

function snapshot(extra: Record<string, string> = {}): Record<string, string> {
  return {
    "apps/docs/package.json": packageJson(docsManifest),
    "apps/docs/src/app/page.tsx": 'import { Tabs } from "@zoblocks/tabs"; export default Tabs;',
    "packages/tabs/package.json": packageJson(tabsManifest),
    "packages/tabs/src/index.ts": "export const tabs = true;",
    "packages/tabs-core/package.json": packageJson(tabsCoreManifest),
    "packages/tabs-core/src/index.ts": "export const tabsCore = true;",
    "packages/identity/package.json": packageJson(identityManifest),
    "packages/identity/component.meta.ts":
      'export default { name: "identity", title: "Identity" };',
    "packages/identity/src/Identity.tsx": "export interface IdentityProps { label: string }",
    "packages/unrelated/package.json": packageJson(unrelatedManifest),
    "packages/unrelated/src/index.ts": "export const unrelated = true;",
    ...extra,
  };
}
function detect(change: ChangedPath, before?: FileSnapshot, after?: FileSnapshot) {
  const base: Record<string, string> = { ...(before ?? snapshot()) };
  const current: Record<string, string> = { ...(after ?? base) };
  if (change.status === "modified") {
    if (!(change.path in base)) base[change.path] = "fixture";
    if (!(change.path in current)) current[change.path] = "fixture";
  }
  if (change.status === "added" && !(change.path in current)) current[change.path] = "fixture";
  if (change.status === "deleted" && !(change.path in base)) base[change.path] = "fixture";
  if (change.status === "renamed") {
    if (change.previousPath && !(change.previousPath in base))
      base[change.previousPath] = "fixture";
    if (!(change.path in current)) current[change.path] = "fixture";
  }
  return detectWebsiteChanges([change], base, current);
}

type LockFixtureOptions = {
  nextVersion?: string;
  reactVersion?: string;
  nextDependencies?: Record<string, string>;
  docsDependencies?: Record<string, { specifier: string; version: string }>;
  rootDependencies?: Record<string, { specifier: string; version: string }>;
  peerDocsDependencies?: Record<string, { specifier: string; version: string }>;
  extraImporters?: Record<string, unknown>;
  extraSnapshots?: Record<string, unknown>;
  settings?: Record<string, unknown>;
  overrides?: Record<string, string>;
  patchedDependencies?: Record<string, { hash: string; path: string }>;
  missingNextSnapshot?: boolean;
};

function lockFixture(options: LockFixtureOptions = {}): string {
  const nextVersion = options.nextVersion ?? "16.4.2";
  const reactVersion = options.reactVersion ?? "19.2.8";
  const nextPeerSuffix = nextVersion.indexOf("(");
  const nextMetadataVersion =
    nextPeerSuffix < 0 ? nextVersion : nextVersion.slice(0, nextPeerSuffix);
  const packages: Record<string, unknown> = {
    ["next@" + nextMetadataVersion]: {
      resolution: { integrity: "sha512-next-" + nextMetadataVersion },
    },
    ["react@" + reactVersion]: { resolution: { integrity: "sha512-react-" + reactVersion } },
  };
  const snapshots: Record<string, unknown> = {
    ["react@" + reactVersion]: {},
    ...options.extraSnapshots,
  };
  if (!options.missingNextSnapshot)
    snapshots["next@" + nextVersion] = {
      dependencies: options.nextDependencies ?? { react: reactVersion },
    };
  for (const id of Object.keys(options.extraSnapshots ?? {})) {
    const peerSuffix = id.indexOf("(");
    const metadataId = peerSuffix < 0 ? id : id.slice(0, peerSuffix);
    packages[metadataId] ??= { resolution: { integrity: "sha512-" + metadataId } };
  }
  const data: Record<string, unknown> = {
    lockfileVersion: "9.0",
    settings: options.settings ?? {
      autoInstallPeers: true,
      excludeLinksFromLockfile: false,
    },
    importers: {
      ".": {
        ...(options.rootDependencies ? { dependencies: options.rootDependencies } : {}),
        devDependencies: {
          tsx: { specifier: "^4.23.12", version: "4.23.12" },
          turbo: { specifier: "^2.3.3", version: "2.10.8" },
        },
      },
      "apps/docs": {
        dependencies: {
          "@zoblocks/tabs": {
            specifier: "workspace:*",
            version: "link:../../packages/tabs",
          },
          "@zoblocks/identity": {
            specifier: "workspace:*",
            version: "link:../../packages/identity",
          },
        },
        devDependencies: {
          next: { specifier: "~16.4.1", version: nextVersion },
          ...options.docsDependencies,
        },
        peerDependencies: options.peerDocsDependencies,
      },
      "packages/tabs": {
        dependencies: {
          "@zoblocks/tabs-core": {
            specifier: "workspace:*",
            version: "link:../tabs-core",
          },
        },
      },
      "packages/tabs-core": {},
      "packages/identity": {},
      ...options.extraImporters,
    },
    packages,
    snapshots,
  };
  if (options.overrides) data.overrides = options.overrides;
  if (options.patchedDependencies) data.patchedDependencies = options.patchedDependencies;
  return stringify(data);
}

function workflowFixture(
  options: {
    versionCommand?: string;
    deployProject?: string;
    production?: string;
    reusable?: boolean;
    reusableCommand?: string;
    setupCommand?: string;
  } = {},
): Record<string, string> {
  const docsJob = options.reusable
    ? {
        if: "github.event_name == 'push'",
        uses: "./.github/workflows/docs-release.yml",
      }
    : {
        if: "github.event_name == 'push' && github.ref == 'refs/heads/main'",
        "runs-on": "ubuntu-latest",
        environment: { name: "production", url: "https://zoblocks.design" },
        steps: [
          { uses: "actions/checkout@v4" },
          { uses: "./.github/actions/setup", with: { install: "false" } },
          {
            name: "Deploy docs",
            uses: "./.github/actions/vercel-deploy",
            with: {
              "project-id": options.deployProject ?? "docs-project",
              token: "vercel-token",
              production: options.production ?? "true",
            },
          },
          { name: "Summarise", run: "echo deployed" },
        ],
      };
  const ci = {
    on: { push: { branches: ["dev", "main"] } },
    env: {
      VERCEL_PROJECT_ID_DOCS: "docs-project",
      VERCEL_PROJECT_ID_APP: "app-project",
    },
    jobs: {
      "deploy-docs": docsJob,
      version: { steps: [{ run: options.versionCommand ?? "pnpm changeset version" }] },
    },
  };
  const setupAction = {
    name: "Setup",
    description: "setup docs",
    inputs: { install: { description: "install packages", default: "true" } },
    runs: {
      using: "composite",
      steps: [{ shell: "bash", run: options.setupCommand ?? "echo setup" }],
    },
  };
  const deployAction = {
    name: "Deploy",
    description: "deploy docs",
    inputs: {
      "project-id": { required: true },
      token: { required: true },
      production: { default: "false" },
    },
    runs: { using: "composite", steps: [{ shell: "bash", run: "pnpm dlx vercel@48 build" }] },
  };
  const result: Record<string, string> = {
    ".github/workflows/ci.yml": stringify(ci),
    ".github/actions/setup/action.yml": stringify(setupAction),
    ".github/actions/vercel-deploy/action.yml": stringify(deployAction),
  };
  if (options.reusable) {
    result[".github/workflows/docs-release.yml"] = stringify({
      jobs: {
        build: {
          "runs-on": "ubuntu-latest",
          steps: [
            { uses: "./.github/actions/setup" },
            { run: options.reusableCommand ?? "pnpm exec next build" },
            { uses: "./.github/actions/vercel-deploy", with: { production: "true" } },
          ],
        },
      },
    });
  }
  return result;
}

describe("detectWebsiteChanges", () => {
  it("detects docs source, generated outputs, registry files, examples and generator inputs", () => {
    for (const path of [
      "apps/docs/src/app/page.tsx",
      "apps/docs/src/lib/generated/catalog.ts",
      "apps/docs/public/r/tabs.json",
      "registry/zoblocks/tabs/tabs.tsx",
      "examples/tabs/basic.tsx",
      "scripts/gen/emit/catalog.ts",
      "turbo.json",
    ]) {
      const result = detect({ status: "modified", path });
      expect(result.classification, path).toBe("relevant");
    }
  });

  it("resolves direct and transitive workspace dependencies without including unrelated packages", () => {
    const base = snapshot();
    expect(detect({ status: "modified", path: "packages/tabs/src/index.ts" }).classification).toBe(
      "relevant",
    );
    expect(
      detect({ status: "modified", path: "packages/tabs-core/src/index.ts" }).classification,
    ).toBe("relevant");
    expect(
      detect({ status: "modified", path: "packages/unrelated/src/index.ts" }).classification,
    ).toBe("irrelevant");
    expect(
      detect({ status: "modified", path: "packages/unrelated/package.json" }).classification,
    ).toBe("irrelevant");
    expect(detectWebsiteChanges([], base, base).relevantPackages).toContain("@zoblocks/tabs-core");
    const malformedUnrelated = snapshot({
      "packages/unrelated/package.json": "{ invalid json",
    });
    expect(
      detectWebsiteChanges(
        [{ status: "modified", path: "packages/unrelated/package.json" }],
        malformedUnrelated,
        malformedUnrelated,
      ).classification,
    ).toBe("irrelevant");
  });

  it("includes workspace dependencies imported by docs source even when not in the docs manifest", () => {
    const base = snapshot();
    const current = snapshot({
      ...base,
      "apps/docs/src/app/page.tsx": 'import "@zoblocks/import-only";',
      "packages/import-only/package.json": packageJson({
        name: "@zoblocks/import-only",
        dependencies: {},
      }),
      "packages/import-only/src/index.ts": "export const imported = true;",
    });
    const result = detectWebsiteChanges(
      [{ status: "added", path: "packages/import-only/src/index.ts" }],
      base,
      current,
    );
    expect(result.classification).toBe("relevant");
    expect(result.relevantPackages).toContain("@zoblocks/import-only");
  });

  it("includes workspace dependencies imported by registry components and examples", () => {
    const base = snapshot();
    for (const importPath of ["registry/zoblocks/demo.tsx", "examples/demo.tsx"]) {
      const current = snapshot({
        ...base,
        [importPath]: 'import "@zoblocks/import-only";',
        "packages/import-only/package.json": packageJson({
          name: "@zoblocks/import-only",
          dependencies: {},
        }),
        "packages/import-only/src/index.ts": "export const imported = true;",
      });
      const result = detectWebsiteChanges(
        [{ status: "added", path: "packages/import-only/src/index.ts" }],
        base,
        current,
      );
      expect(result.classification, importPath).toBe("relevant");
      expect(result.relevantPackages, importPath).toContain("@zoblocks/import-only");
    }
  });

  it("does not pull test-only imports into the website dependency closure", () => {
    const base = snapshot({
      "apps/docs/src/test-only.test.ts": 'import "@zoblocks/test-only-package";',
      "packages/test-only-package/package.json": packageJson({
        name: "@zoblocks/test-only-package",
        dependencies: {},
      }),
      "packages/test-only-package/src/index.ts": "export const testOnly = true;",
    });
    const result = detectWebsiteChanges(
      [{ status: "modified", path: "packages/test-only-package/src/index.ts" }],
      base,
      base,
    );
    expect(result.classification).toBe("irrelevant");
    expect(result.relevantPackages).not.toContain("@zoblocks/test-only-package");
  });

  it("does not infer a workspace dependency from an example string", () => {
    const base = snapshot({
      "apps/docs/src/app/snippet.tsx": 'const installText = "@zoblocks/mentioned-only";',
      "packages/mentioned-only/package.json": packageJson({
        name: "@zoblocks/mentioned-only",
        dependencies: {},
      }),
      "packages/mentioned-only/src/index.ts": "export const mentionedOnly = true;",
    });
    const result = detectWebsiteChanges(
      [{ status: "modified", path: "packages/mentioned-only/src/index.ts" }],
      base,
      base,
    );
    expect(result.classification).toBe("irrelevant");
    expect(result.relevantPackages).not.toContain("@zoblocks/mentioned-only");
  });

  it("uses the union of baseline and current dependency closures", () => {
    const base = snapshot();
    const current = snapshot({
      ...base,
      "packages/tabs/package.json": packageJson({ ...tabsManifest, dependencies: {} }),
    });
    const result = detectWebsiteChanges(
      [{ status: "modified", path: "packages/tabs-core/src/index.ts" }],
      base,
      current,
    );
    expect(result.classification).toBe("relevant");
    expect(result.relevantPackages).toContain("@zoblocks/tabs-core");
  });

  it("tracks component metadata and the metadata-selected props source", () => {
    expect(
      detect({ status: "modified", path: "packages/identity/component.meta.ts" }).classification,
    ).toBe("relevant");
    expect(
      detect({ status: "modified", path: "packages/identity/src/Identity.tsx" }).classification,
    ).toBe("relevant");
  });

  it("ignores test-only changes, release bookkeeping and docs package version-only edits", () => {
    for (const path of [
      "packages/tabs/test/tabs.test.tsx",
      "packages/tabs/src/tabs.test.tsx",
      "apps/docs/test/page.test.tsx",
      ".changeset/small-cats.md",
      "packages/tabs/CHANGELOG.md",
      "apps/docs/next-env.d.ts",
      "scripts/website-version/detection.ts",
      "apps/docs/src/lib/site-version.ts",
      ".website-version",
      ".website-version/state.json",
    ]) {
      expect(detect({ status: "modified", path }).classification, path).toBe("irrelevant");
    }
    const before = snapshot();
    const updatedManifest = {
      ...docsManifest,
      version: "0.1.1",
      devDependencies: { ...docsManifest.devDependencies, vitest: "^5" },
    };
    const after = snapshot({ ...before, "apps/docs/package.json": packageJson(updatedManifest) });
    expect(
      detectWebsiteChanges([{ status: "modified", path: "apps/docs/package.json" }], before, after)
        .classification,
    ).toBe("irrelevant");
  });

  it("ignores root npm release bookkeeping and audit-only manifest changes", () => {
    const before = snapshot({
      "package.json": packageJson({
        name: "workspace",
        version: "0.0.0",
        scripts: { "version-packages": "changeset version", changeset: "changeset" },
        pnpm: { auditConfig: { ignoreGhsas: ["GHSA-example"] } },
      }),
      "pnpm-lock.yaml": lockFixture(),
    });
    const after = snapshot({
      ...before,
      "package.json": packageJson({
        name: "workspace",
        version: "0.0.1",
        scripts: { "version-packages": "changeset version", changeset: "changeset" },
        pnpm: { auditConfig: { ignoreGhsas: ["GHSA-another"] } },
      }),
    });
    expect(
      detectWebsiteChanges([{ status: "modified", path: "package.json" }], before, after)
        .classification,
    ).toBe("irrelevant");
  });

  it("filters root pnpm overrides to website-reachable dependencies", () => {
    const rootManifest = (overrides: Record<string, string>) =>
      packageJson({ name: "workspace", version: "0.0.0", pnpm: { overrides } });
    const before = snapshot({
      "package.json": rootManifest({}),
      "pnpm-lock.yaml": lockFixture(),
    });
    const unrelated = {
      ...before,
      "package.json": rootManifest({ "vite@<9": "9.0.0" }),
    };
    expect(
      detectWebsiteChanges([{ status: "modified", path: "package.json" }], before, unrelated)
        .classification,
    ).toBe("irrelevant");

    const websiteDependency = {
      ...before,
      "package.json": rootManifest({ "next@<17": "16.4.3" }),
    };
    expect(
      detectWebsiteChanges(
        [{ status: "modified", path: "package.json" }],
        before,
        websiteDependency,
      ).classification,
    ).toBe("relevant");
  });

  it("ignores release-only package fields and changes outside the docs dependency closure", () => {
    const before = snapshot();
    const after = snapshot({
      ...before,
      "packages/tabs/package.json": packageJson({
        ...tabsManifest,
        version: "1.0.1",
        publishConfig: { access: "public" },
      }),
    });
    expect(
      detectWebsiteChanges(
        [{ status: "modified", path: "packages/tabs/package.json" }],
        before,
        after,
      ).classification,
    ).toBe("irrelevant");
  });

  it("does not treat npm-only generator emitters or scaffolding as website inputs", () => {
    expect(
      detect({ status: "modified", path: "scripts/gen/emit/react-package.ts" }).classification,
    ).toBe("irrelevant");
    expect(detect({ status: "modified", path: "scripts/gen/scaffold.ts" }).classification).toBe(
      "irrelevant",
    );
  });

  it("supports added, deleted and renamed paths and considers both rename endpoints", () => {
    const before = snapshot({
      "apps/docs/content/old.mdx": "old docs",
      "apps/docs/src/deleted.ts": "old",
    });
    const after = snapshot({
      ...before,
      "apps/docs/content/old.mdx": undefined as unknown as string,
      "apps/docs/src/deleted.ts": undefined as unknown as string,
      "apps/docs/content/new.mdx": "renamed docs",
    });
    delete after["apps/docs/content/old.mdx"];
    delete after["apps/docs/src/deleted.ts"];
    expect(
      detectWebsiteChanges([{ status: "added", path: "apps/docs/content/new.mdx" }], before, after)
        .classification,
    ).toBe("relevant");
    expect(
      detectWebsiteChanges([{ status: "deleted", path: "apps/docs/src/deleted.ts" }], before, after)
        .classification,
    ).toBe("relevant");
    expect(
      detectWebsiteChanges(
        [
          {
            status: "renamed",
            previousPath: "apps/docs/content/old.mdx",
            path: "apps/docs/content/new.mdx",
          },
        ],
        before,
        after,
      ).classification,
    ).toBe("relevant");
  });

  it("fails closed when a changed-file record disagrees with the snapshots or dependencies are unresolved", () => {
    expect(detect({ status: "renamed", path: "apps/docs/new.ts" }).classification).toBe(
      "indeterminate",
    );
    const incomplete = {
      ...snapshot(),
      "apps/docs/package.json": packageJson({
        dependencies: { "@zoblocks/missing": "workspace:*" },
      }),
    };
    const result = detectWebsiteChanges(
      [{ status: "modified", path: "apps/docs/src/app/page.tsx" }],
      incomplete,
      incomplete,
    );
    expect(result.classification).toBe("relevant");
    expect(result.hasUnresolved).toBe(true);
    expect(result.safeToProceed).toBe(false);
    expect(result.diagnostics.join(" ")).toContain("@zoblocks/missing");
  });
  it("uses TypeScript syntax for imports, re-exports, type imports, and literal dynamic imports", () => {
    const dependencies = ["type-only", "re-export", "dynamic", "import-type"];
    const astSource = [
      'import type { Value } from "@zoblocks/type-only";',
      'export { value } from "@zoblocks/re-export";',
      'const lazy = () => import("@zoblocks/dynamic");',
      'type Shape = import("@zoblocks/import-type").Shape;',
      'const example = "@zoblocks/string-only";',
    ].join("\n");
    const extraFiles = Object.fromEntries(
      dependencies.flatMap((name) => [
        [
          "packages/" + name + "/package.json",
          packageJson({ name: "@zoblocks/" + name, dependencies: {} }),
        ],
        ["packages/" + name + "/src/index.ts", "export const value = true;"],
      ]),
    );
    const before = snapshot({
      "apps/docs/src/app/ast.ts": astSource,
      ...extraFiles,
    });
    const result = detectWebsiteChanges([], before, before);
    for (const name of dependencies) expect(result.relevantPackages).toContain("@zoblocks/" + name);
    expect(result.relevantPackages).not.toContain("@zoblocks/string-only");
  });

  it("does not infer a package dependency from the import-like comment in the registry switch", () => {
    const before = snapshot({
      "registry/zoblocks/switch/switch.tsx": [
        "/*",
        ' * import { Switch } from "antd" becomes from "@zoblocks/react"',
        " */",
        "export function Switch() { return null; }",
      ].join("\n"),
      "packages/react/package.json": packageJson({
        name: "@zoblocks/react",
        dependencies: {},
      }),
      "packages/react/src/index.ts": "export const unrelated = true;",
    });
    const result = detectWebsiteChanges(
      [{ status: "modified", path: "packages/react/src/index.ts" }],
      before,
      before,
    );
    expect(result.classification).toBe("irrelevant");
    expect(result.relevantPackages).not.toContain("@zoblocks/react");
  });

  it("resolves Next transpilePackages and literal Turbopack aliases explicitly", () => {
    const config = [
      "const ignored = \"import { x } from '@zoblocks/string-only'\";",
      "const nextConfig = {",
      '  transpilePackages: ["@zoblocks/transpiled-only"],',
      "  turbopack: { resolveAlias: {",
      '    "@zoblocks/alias-only": "../../packages/alias-only/dist/index.js",',
      "  } },",
      "};",
      "export default nextConfig;",
    ].join("\n");
    const before = snapshot({
      "apps/docs/next.config.ts": config,
      "packages/alias-only/package.json": packageJson({
        name: "@zoblocks/alias-only",
        dependencies: {},
      }),
      "packages/transpiled-only/package.json": packageJson({
        name: "@zoblocks/transpiled-only",
        dependencies: {},
      }),
    });
    const result = detectWebsiteChanges([], before, before);
    expect(result.relevantPackages).toContain("@zoblocks/alias-only");
    expect(result.relevantPackages).toContain("@zoblocks/transpiled-only");
    expect(result.relevantPackages).not.toContain("@zoblocks/string-only");
  });

  it("detects direct dependency additions and removals using both snapshots", () => {
    const before = snapshot({
      "packages/direct-added/package.json": packageJson({
        name: "@zoblocks/direct-added",
        dependencies: {},
      }),
      "packages/direct-added/src/index.ts": "export const direct = true;",
    });
    const withDirect = {
      ...before,
      "apps/docs/package.json": packageJson({
        ...docsManifest,
        dependencies: {
          ...docsManifest.dependencies,
          "@zoblocks/direct-added": "workspace:*",
        },
      }),
    };
    const added = detectWebsiteChanges(
      [
        { status: "modified", path: "apps/docs/package.json" },
        { status: "modified", path: "packages/direct-added/src/index.ts" },
      ],
      before,
      withDirect,
    );
    expect(added.classification).toBe("relevant");
    expect(added.relevantPackages).toContain("@zoblocks/direct-added");

    const removed = detectWebsiteChanges(
      [
        { status: "modified", path: "apps/docs/package.json" },
        { status: "modified", path: "packages/direct-added/src/index.ts" },
      ],
      withDirect,
      before,
    );
    expect(removed.classification).toBe("relevant");
    expect(removed.relevantPackages).toContain("@zoblocks/direct-added");
  });

  it("detects transitive dependency additions and removals using both snapshots", () => {
    const base = snapshot({
      "packages/transitive/package.json": packageJson({
        name: "@zoblocks/transitive",
        dependencies: {},
      }),
      "packages/transitive/src/index.ts": "export const transitive = true;",
    });
    const withDependency = {
      ...base,
      "packages/tabs/package.json": packageJson({
        ...tabsManifest,
        dependencies: {
          ...tabsManifest.dependencies,
          "@zoblocks/transitive": "workspace:*",
        },
      }),
    };
    const added = detectWebsiteChanges(
      [
        { status: "modified", path: "packages/tabs/package.json" },
        { status: "modified", path: "packages/transitive/src/index.ts" },
      ],
      base,
      withDependency,
    );
    expect(added.classification).toBe("relevant");
    expect(added.relevantPackages).toContain("@zoblocks/transitive");

    const removed = detectWebsiteChanges(
      [
        { status: "modified", path: "packages/tabs/package.json" },
        { status: "modified", path: "packages/transitive/src/index.ts" },
      ],
      withDependency,
      base,
    );
    expect(removed.classification).toBe("relevant");
    expect(removed.relevantPackages).toContain("@zoblocks/transitive");
  });

  it("keeps content-only Markdown and MDX edits relevant", () => {
    for (const path of ["apps/docs/src/content/guide.mdx", "apps/docs/content/releases/notes.md"]) {
      const result = detect({ status: "modified", path });
      expect(result.classification, path).toBe("relevant");
    }
  });

  it("preserves confirmed relevance alongside unresolved files and blocks unsafe continuation", () => {
    const base = snapshot({
      "apps/docs/old.tsx": "old route",
      "e2e/navigation.spec.ts": "test-only",
    });
    const current: Record<string, string> = {
      ...base,
      "apps/docs/new.tsx": "merged route content",
    };
    delete current["apps/docs/old.tsx"];
    const result = detectWebsiteChanges(
      [
        { status: "modified", path: "apps/docs/src/app/page.tsx" },
        { status: "modified", path: "e2e/navigation.spec.ts" },
        { status: "renamed", previousPath: "apps/docs/old.tsx", path: "apps/docs/new.tsx" },
        {
          status: "renamed",
          previousPath: "apps/docs/missing-old.tsx",
          path: "apps/docs/missing-new.tsx",
        },
      ],
      base,
      current,
    );
    expect(result.classification).toBe("relevant");
    expect(result.hasRelevant).toBe(true);
    expect(result.hasIrrelevant).toBe(true);
    expect(result.hasUnresolved).toBe(true);
    expect(result.safeToProceed).toBe(false);
    expect(result.files[1]!.classification).toBe("irrelevant");
    expect(result.files[2]!.classification).toBe("relevant");
    expect(result.files[3]!.classification).toBe("indeterminate");
    expect(result.files[3]!.hasUnresolved).toBe(true);
    expect(result.files[2]!.pathFindings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ path: "apps/docs/old.tsx", classification: "relevant" }),
        expect.objectContaining({ path: "apps/docs/new.tsx", classification: "relevant" }),
      ]),
    );
    expect(result.files.some((file) => file.classification === "indeterminate")).toBe(true);
  });

  it("accepts a docs source import through the declared and locked root importer when Vercel installs the workspace root", () => {
    const rootManifest = packageJson({
      name: "zoblocks",
      packageManager: "pnpm@9.15.4",
      dependencies: { "prosemirror-model": "^1.25.1" },
    });
    const common = {
      ...snapshot({
        "package.json": rootManifest,
        "pnpm-workspace.yaml": 'packages:\n  - "apps/*"\n  - "packages/*"\n',
        "apps/docs/vercel.json": JSON.stringify({
          installCommand: "pnpm install --frozen-lockfile",
          buildCommand: "pnpm -w run registry:build && next build",
        }),
        "apps/docs/src/app/page.tsx":
          'import type { Node } from "prosemirror-model"; export default function Page() { return null; }',
      }),
    };
    const before = {
      ...common,
      "pnpm-lock.yaml": lockFixture({
        rootDependencies: {
          "prosemirror-model": { specifier: "^1.25.1", version: "1.25.11" },
        },
        extraSnapshots: { "prosemirror-model@1.25.11": {} },
      }),
    };
    const after = {
      ...common,
      "pnpm-lock.yaml": lockFixture({
        rootDependencies: {
          "prosemirror-model": { specifier: "^1.25.1", version: "1.25.12" },
        },
        extraSnapshots: { "prosemirror-model@1.25.12": {} },
      }),
    };
    const result = detectWebsiteChanges(
      [{ status: "modified", path: "pnpm-lock.yaml" }],
      before,
      after,
    );
    expect(result.safeToProceed).toBe(true);
    expect(result.classification).toBe("relevant");
    expect(result.diagnostics).toEqual([]);
    expect(result.files[0]!.reason).toContain("Website-reachable");
  });

  it("keeps an unresolved docs-import diagnostic when the root manifest does not declare the dependency", () => {
    const files = snapshot({
      "package.json": packageJson({ name: "zoblocks", packageManager: "pnpm@9.15.4" }),
      "pnpm-workspace.yaml": 'packages:\n  - "apps/*"\n',
      "apps/docs/vercel.json": JSON.stringify({
        installCommand: "pnpm install --frozen-lockfile",
        buildCommand: "pnpm -w run registry:build && next build",
      }),
      "apps/docs/src/app/page.tsx": 'import type { Node } from "prosemirror-model";',
      "pnpm-lock.yaml": lockFixture({
        extraSnapshots: { "prosemirror-model@1.25.11": {} },
      }),
    });
    const result = detectWebsiteChanges(
      [{ status: "modified", path: "pnpm-lock.yaml" }],
      files,
      files,
    );
    expect(result.safeToProceed).toBe(false);
    expect(result.diagnostics.join(" ")).toContain(
      "importer apps/docs does not resolve declared dependency prosemirror-model",
    );
  });

  it("keeps an unresolved root-import diagnostic when the declared root dependency has no lock resolution", () => {
    const files = snapshot({
      "package.json": packageJson({
        name: "zoblocks",
        packageManager: "pnpm@9.15.4",
        dependencies: { "prosemirror-model": "^1.25.1" },
      }),
      "pnpm-workspace.yaml": 'packages:\n  - "apps/*"\n',
      "apps/docs/vercel.json": JSON.stringify({
        installCommand: "pnpm install --frozen-lockfile",
        buildCommand: "pnpm -w run registry:build && next build",
      }),
      "apps/docs/src/app/page.tsx": 'import type { Node } from "prosemirror-model";',
      "pnpm-lock.yaml": lockFixture(),
    });
    const result = detectWebsiteChanges(
      [{ status: "modified", path: "pnpm-lock.yaml" }],
      files,
      files,
    );
    expect(result.safeToProceed).toBe(false);
    expect(result.diagnostics.join(" ")).toContain(
      "importer . does not resolve declared dependency prosemirror-model",
    );
  });

  it("keeps an unresolved docs-import diagnostic when Vercel does not install the workspace root", () => {
    const rootVersion = "1.25.11";
    const files = snapshot({
      "package.json": packageJson({
        name: "zoblocks",
        packageManager: "pnpm@9.15.4",
        dependencies: { "prosemirror-model": "^1.25.1" },
      }),
      "pnpm-workspace.yaml": 'packages:\n  - "apps/*"\n',
      "apps/docs/vercel.json": JSON.stringify({
        installCommand: "pnpm install --filter @zoblocks/docs --frozen-lockfile",
        buildCommand: "pnpm -w run registry:build && next build",
      }),
      "apps/docs/src/app/page.tsx": 'import type { Node } from "prosemirror-model";',
      "pnpm-lock.yaml": lockFixture({
        rootDependencies: {
          "prosemirror-model": { specifier: "^1.25.1", version: rootVersion },
        },
        extraSnapshots: { ["prosemirror-model@" + rootVersion]: {} },
      }),
    });
    const result = detectWebsiteChanges(
      [{ status: "modified", path: "pnpm-lock.yaml" }],
      files,
      files,
    );
    expect(result.safeToProceed).toBe(false);
    expect(result.diagnostics.join(" ")).toContain(
      "importer apps/docs does not resolve declared dependency prosemirror-model",
    );
  });

  it("prefers a valid docs importer resolution over any root fallback", () => {
    const files = snapshot({
      "apps/docs/package.json": packageJson({
        ...docsManifest,
        devDependencies: {
          ...docsManifest.devDependencies,
          "prosemirror-model": "^1.25.1",
        },
      }),
      "apps/docs/src/app/page.tsx": 'import type { Node } from "prosemirror-model";',
      "pnpm-lock.yaml": lockFixture({
        docsDependencies: {
          "prosemirror-model": { specifier: "^1.25.1", version: "1.25.11" },
        },
        extraSnapshots: { "prosemirror-model@1.25.11": {} },
      }),
    });
    const result = detectWebsiteChanges(
      [{ status: "modified", path: "pnpm-lock.yaml" }],
      files,
      files,
    );
    expect(result.safeToProceed).toBe(true);
    expect(result.diagnostics).toEqual([]);
    expect(result.files[0]!.classification).toBe("irrelevant");
  });

  it("marks relevant direct and transitive lockfile graph changes", () => {
    const before = snapshot({ "pnpm-lock.yaml": lockFixture() });
    const after = {
      ...before,
      "pnpm-lock.yaml": lockFixture({ reactVersion: "19.3.0" }),
    };
    const result = detectWebsiteChanges(
      [{ status: "modified", path: "pnpm-lock.yaml" }],
      before,
      after,
    );
    expect(result.classification).toBe("relevant");
    expect(result.files[0]!.reason).toContain("Website-reachable");
  });

  it("ignores unrelated importer and npm release-only package graph changes", () => {
    const before = snapshot({
      "pnpm-lock.yaml": lockFixture(),
      "packages/react/package.json": packageJson({ name: "@zoblocks/react", version: "1.0.0" }),
    });
    const after = {
      ...before,
      "pnpm-lock.yaml": lockFixture({
        extraImporters: {
          "apps/app": {
            dependencies: {
              unrelated: { specifier: "^1.0.0", version: "1.1.0" },
            },
          },
          "packages/react": {
            dependencies: {
              unrelated: { specifier: "^1.0.0", version: "1.1.0" },
            },
          },
        },
        extraSnapshots: { "unrelated@1.1.0": {} },
        overrides: { unrelated: "1.1.0" },
      }),
      "packages/react/package.json": packageJson({ name: "@zoblocks/react", version: "1.0.1" }),
    };
    const result = detectWebsiteChanges(
      [
        { status: "modified", path: "pnpm-lock.yaml" },
        { status: "modified", path: "packages/react/package.json" },
      ],
      before,
      after,
    );
    expect(result.classification).toBe("irrelevant");
    expect(result.safeToProceed).toBe(true);
  });

  it("compares peer-qualified dependency snapshots and relevant resolution settings", () => {
    const peerManifest = {
      ...docsManifest,
      peerDependencies: { "peer-demo": "^1" },
    };
    const baseSnapshot = snapshot({
      "apps/docs/package.json": packageJson(peerManifest),
      "pnpm-lock.yaml": lockFixture({
        peerDocsDependencies: {
          "peer-demo": {
            specifier: "^1",
            version: "1.0.0(peer-host@2.0.0)(peer-addon@3.0.0)",
          },
        },
        extraSnapshots: {
          "peer-demo@1.0.0(peer-host@2.0.0)(peer-addon@3.0.0)": {
            dependencies: { "peer-host": "2.0.0", "peer-addon": "3.0.0" },
          },
          "peer-host@2.0.0": {},
          "peer-addon@3.0.0": {},
        },
      }),
    });
    const currentSnapshot = {
      ...baseSnapshot,
      "pnpm-lock.yaml": lockFixture({
        peerDocsDependencies: {
          "peer-demo": {
            specifier: "^1",
            version: "1.0.0(peer-host@2.0.0)(peer-addon@3.1.0)",
          },
        },
        extraSnapshots: {
          "peer-demo@1.0.0(peer-host@2.0.0)(peer-addon@3.1.0)": {
            dependencies: { "peer-host": "2.0.0", "peer-addon": "3.1.0" },
          },
          "peer-host@2.0.0": {},
          "peer-addon@3.1.0": {},
        },
      }),
    };
    const peerResult = detectWebsiteChanges(
      [{ status: "modified", path: "pnpm-lock.yaml" }],
      baseSnapshot,
      currentSnapshot,
    );
    expect(peerResult.classification).toBe("relevant");
    expect(peerResult.hasUnresolved).toBe(false);
    expect(peerResult.safeToProceed).toBe(true);

    const plain = snapshot({ "pnpm-lock.yaml": lockFixture() });
    const settingsResult = detectWebsiteChanges(
      [{ status: "modified", path: "pnpm-lock.yaml" }],
      plain,
      {
        ...plain,
        "pnpm-lock.yaml": lockFixture({
          settings: { autoInstallPeers: false, excludeLinksFromLockfile: false },
        }),
      },
    );
    expect(settingsResult.classification).toBe("relevant");
  });

  it("ignores test-only lock changes and test peers embedded in website snapshots", () => {
    const before = snapshot({
      "pnpm-lock.yaml": lockFixture({
        nextVersion: "16.4.2(@playwright/test@1.62.1)",
      }),
    });
    const peerAfter = {
      ...before,
      "pnpm-lock.yaml": lockFixture({
        nextVersion: "16.4.2(@playwright/test@1.65.1)",
      }),
    };
    const peerResult = detectWebsiteChanges(
      [{ status: "modified", path: "pnpm-lock.yaml" }],
      before,
      peerAfter,
    );
    expect(peerResult.classification).toBe("irrelevant");
    expect(peerResult.hasUnresolved).toBe(false);
    expect(peerResult.safeToProceed).toBe(true);

    const transitiveAfter = {
      ...before,
      "pnpm-lock.yaml": lockFixture({
        nextVersion: "16.4.2(@playwright/test@1.62.1)",
        nextDependencies: { react: "19.2.8", vitest: "5.1.1" },
        extraSnapshots: { "vitest@5.1.1": {} },
      }),
    };
    const transitiveResult = detectWebsiteChanges(
      [{ status: "modified", path: "pnpm-lock.yaml" }],
      before,
      transitiveAfter,
    );
    expect(transitiveResult.classification).toBe("irrelevant");
    expect(transitiveResult.hasUnresolved).toBe(false);
    expect(transitiveResult.safeToProceed).toBe(true);

    const docsWithViteTestHarness = {
      ...docsManifest,
      devDependencies: {
        ...docsManifest.devDependencies,
        "@vitejs/plugin-react": "^5",
      },
    };
    const viteBefore = snapshot({
      "apps/docs/package.json": packageJson(docsWithViteTestHarness),
      "pnpm-lock.yaml": lockFixture({
        docsDependencies: {
          "@vitejs/plugin-react": {
            specifier: "^5",
            version: "5.2.0(vite@8.2.4)",
          },
        },
        extraSnapshots: {
          "@vitejs/plugin-react@5.2.0(vite@8.2.4)": {
            dependencies: { vite: "8.2.4" },
          },
          "vite@8.2.4": {},
        },
      }),
    });
    const viteAfter = {
      ...viteBefore,
      "pnpm-lock.yaml": lockFixture({
        docsDependencies: {
          "@vitejs/plugin-react": {
            specifier: "^5",
            version: "5.2.1(vite@8.3.0)",
          },
        },
        extraSnapshots: {
          "@vitejs/plugin-react@5.2.1(vite@8.3.0)": {
            dependencies: { vite: "8.3.0" },
          },
          "vite@8.3.0": {},
        },
      }),
    };
    const viteResult = detectWebsiteChanges(
      [{ status: "modified", path: "pnpm-lock.yaml" }],
      viteBefore,
      viteAfter,
    );
    expect(viteResult.classification).toBe("irrelevant");
    expect(viteResult.hasUnresolved).toBe(false);
    expect(viteResult.safeToProceed).toBe(true);
  });

  it("classifies changed patch files only when the website dependency graph uses them", () => {
    const before = snapshot({
      "pnpm-lock.yaml": lockFixture({
        patchedDependencies: {
          "next@16.4.2": { hash: "next-patch-hash", path: "patches/next.patch" },
          "unrelated@1.0.0": {
            hash: "unrelated-patch-hash",
            path: "patches/unrelated.patch",
          },
        },
      }),
      "patches/next.patch": "before",
      "patches/unrelated.patch": "before",
    });
    const websitePatch = detectWebsiteChanges(
      [{ status: "modified", path: "patches/next.patch" }],
      before,
      { ...before, "patches/next.patch": "after" },
    );
    expect(websitePatch.classification).toBe("relevant");
    expect(websitePatch.safeToProceed).toBe(true);

    const unrelatedPatch = detectWebsiteChanges(
      [{ status: "modified", path: "patches/unrelated.patch" }],
      before,
      { ...before, "patches/unrelated.patch": "after" },
    );
    expect(unrelatedPatch.classification).toBe("irrelevant");
    expect(unrelatedPatch.safeToProceed).toBe(true);
  });

  it("returns actionable indeterminate results for incomplete or unsupported lockfiles", () => {
    const before = snapshot({ "pnpm-lock.yaml": lockFixture() });
    const incomplete = {
      ...before,
      "pnpm-lock.yaml": lockFixture({ missingNextSnapshot: true }),
    };
    const unresolved = detectWebsiteChanges(
      [{ status: "modified", path: "pnpm-lock.yaml" }],
      before,
      incomplete,
    );
    expect(unresolved.classification).toBe("relevant");
    expect(unresolved.hasUnresolved).toBe(true);
    expect(unresolved.safeToProceed).toBe(false);
    expect(unresolved.diagnostics.join(" ")).toContain(
      "cannot resolve lockfile snapshot next@16.4.2",
    );

    const unsupportedLock = parse(before["pnpm-lock.yaml"]!) as Record<string, unknown>;
    unsupportedLock.lockfileVersion = "10.0";
    const unsupported = {
      ...before,
      "pnpm-lock.yaml": stringify(unsupportedLock),
    };
    const unsupportedResult = detectWebsiteChanges(
      [{ status: "modified", path: "pnpm-lock.yaml" }],
      before,
      unsupported,
    );
    expect(unsupportedResult.classification).toBe("indeterminate");
    expect(unsupportedResult.diagnostics.join(" ")).toContain("unsupported");
  });

  it("ignores npm version-job and trigger changes in the shared CI workflow", () => {
    const before = snapshot(workflowFixture());
    const parsed = parse(before[".github/workflows/ci.yml"]!) as Record<string, unknown>;
    const jobs = parsed.jobs as Record<string, unknown>;
    const changedWorkflow = {
      ...before,
      ".github/workflows/ci.yml": stringify({
        on: { push: { branches: ["dev", "main", "release"] } },
        env: {
          VERCEL_PROJECT_ID_DOCS: "docs-project",
          VERCEL_PROJECT_ID_APP: "app-project",
        },
        jobs: {
          ...jobs,
          version: { steps: [{ run: "pnpm changeset version --snapshot npm-preview" }] },
        },
      }),
    };
    const result = detectWebsiteChanges(
      [{ status: "modified", path: ".github/workflows/ci.yml" }],
      before,
      changedWorkflow,
    );
    expect(result.classification).toBe("irrelevant");
    expect(result.safeToProceed).toBe(true);
  });

  it("detects docs deployment inputs and referenced shared action changes", () => {
    const before = snapshot(workflowFixture());
    const deployment = {
      ...before,
      ...workflowFixture({ production: "false" }),
    };
    const deploymentResult = detectWebsiteChanges(
      [{ status: "modified", path: ".github/workflows/ci.yml" }],
      before,
      deployment,
    );
    expect(deploymentResult.classification).toBe("relevant");

    const actionChange = {
      ...before,
      ...workflowFixture({ setupCommand: "echo changed build environment" }),
    };
    const actionResult = detectWebsiteChanges(
      [{ status: "modified", path: ".github/actions/setup/action.yml" }],
      before,
      actionChange,
    );
    expect(actionResult.classification).toBe("relevant");
  });

  it("follows reusable docs workflows and ignores unrelated workflow and action paths", () => {
    const before = snapshot(workflowFixture({ reusable: true }));
    const after = {
      ...before,
      ...workflowFixture({ reusable: true, reusableCommand: "pnpm exec next build --no-lint" }),
    };
    const withUnrelated = {
      ...before,
      ".github/workflows/verify.yml": stringify({
        jobs: { tests: { steps: [{ run: "pnpm test" }] } },
      }),
      ".github/actions/unrelated/action.yml": stringify({
        runs: { using: "composite", steps: [] },
      }),
    };
    const reusableResult = detectWebsiteChanges(
      [{ status: "modified", path: ".github/workflows/docs-release.yml" }],
      before,
      after,
    );
    expect(reusableResult.classification).toBe("relevant");

    const unrelatedWorkflow = detectWebsiteChanges(
      [{ status: "added", path: ".github/workflows/verify.yml" }],
      before,
      withUnrelated,
    );
    expect(unrelatedWorkflow.classification).toBe("irrelevant");
    const unrelatedAction = detectWebsiteChanges(
      [{ status: "added", path: ".github/actions/unrelated/action.yml" }],
      before,
      withUnrelated,
    );
    expect(unrelatedAction.classification).toBe("irrelevant");
  });

  it("returns indeterminate with diagnostics for an invalid changed deployment workflow", () => {
    const before = snapshot(workflowFixture());
    const after = {
      ...before,
      ".github/workflows/ci.yml": "jobs: [invalid",
    };
    const result = detectWebsiteChanges(
      [{ status: "modified", path: ".github/workflows/ci.yml" }],
      before,
      after,
    );
    expect(result.classification).toBe("indeterminate");
    expect(result.safeToProceed).toBe(false);
    expect(result.diagnostics.join(" ")).toContain(".github/workflows/ci.yml");
  });

  it("classifies the final tree content of a merge conflict-resolution change", () => {
    const baseline = snapshot({
      "registry/zoblocks/tabs/tabs.tsx": "export const label = 'baseline';",
    });
    const mergedTree = {
      ...baseline,
      "registry/zoblocks/tabs/tabs.tsx": "export const label = 'conflict-resolved';",
    };
    const result = detectWebsiteChanges(
      [{ status: "modified", path: "registry/zoblocks/tabs/tabs.tsx" }],
      baseline,
      mergedTree,
    );
    expect(result.classification).toBe("relevant");
    expect(result.files[0]!.pathFindings[0]!.reason).toContain("Registry components");
  });

  it("detects direct lockfile dependency additions and removals", () => {
    const before = snapshot({ "pnpm-lock.yaml": lockFixture() });
    const withDirect = {
      ...before,
      "apps/docs/package.json": packageJson({
        ...docsManifest,
        dependencies: { ...docsManifest.dependencies, added: "^1.0.0" },
      }),
      "pnpm-lock.yaml": lockFixture({
        docsDependencies: { added: { specifier: "^1.0.0", version: "1.0.0" } },
        extraSnapshots: { "added@1.0.0": {} },
      }),
    };
    const added = detectWebsiteChanges(
      [
        { status: "modified", path: "apps/docs/package.json" },
        { status: "modified", path: "pnpm-lock.yaml" },
      ],
      before,
      withDirect,
    );
    expect(added.classification).toBe("relevant");
    expect(added.files.every((file) => file.classification === "relevant")).toBe(true);

    const removed = detectWebsiteChanges(
      [
        { status: "modified", path: "apps/docs/package.json" },
        { status: "modified", path: "pnpm-lock.yaml" },
      ],
      withDirect,
      before,
    );
    expect(removed.classification).toBe("relevant");
  });

  it("detects reachable transitive dependency edge additions and removals", () => {
    const withReact = snapshot({ "pnpm-lock.yaml": lockFixture() });
    const withoutReact = {
      ...withReact,
      "pnpm-lock.yaml": lockFixture({ nextDependencies: {} }),
    };
    const directions: Array<[FileSnapshot, FileSnapshot]> = [
      [withoutReact, withReact],
      [withReact, withoutReact],
    ];
    for (const [baseline, current] of directions) {
      const result = detectWebsiteChanges(
        [{ status: "modified", path: "pnpm-lock.yaml" }],
        baseline,
        current,
      );
      expect(result.classification).toBe("relevant");
      expect(result.files[0]!.hasUnresolved).toBe(false);
    }
  });
});
