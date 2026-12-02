import type { NextConfig } from "next";
import { PHASE_PRODUCTION_BUILD } from "next/constants";
import { execFileSync } from "node:child_process";

export function resolveBuildCommit(cwd: string, env: NodeJS.ProcessEnv): string | undefined {
  const production = env.VERCEL_ENV === "production";
  const expected = [env.WEBSITE_BUILD_SHA, env.GITHUB_SHA, env.VERCEL_GIT_COMMIT_SHA].filter(
    (sha): sha is string => sha !== undefined,
  );
  const required = production || env.WEBSITE_BUILD_SHA !== undefined;
  if (production && expected.length === 0)
    throw new Error("Production website builds require an expected full Git SHA.");
  try {
    const gitEnv = { ...process.env };
    for (const key of Object.keys(gitEnv)) if (key.startsWith("GIT_")) delete gitEnv[key];
    const git = (...args: string[]) =>
      execFileSync("git", args, {
        cwd,
        env: { ...gitEnv, GIT_NO_REPLACE_OBJECTS: "1", GIT_NO_LAZY_FETCH: "1" },
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
      }).trim();
    const actual = git("rev-parse", "--verify", "HEAD^{commit}");
    const fullSha = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;
    if (!fullSha.test(actual) || expected.some((sha) => !fullSha.test(sha) || sha !== actual))
      throw new Error("Expected website build SHA is malformed or disagrees with the checkout.");
    if (git("status", "--porcelain", "--untracked-files=all", "--ignore-submodules=none"))
      throw new Error(
        "Website build identity requires a clean checkout, including generated tracked inputs.",
      );
    const indexFlags = git("ls-files", "-v", "--", ":(top)");
    if (/^(?:[a-z]|S) /m.test(indexFlags))
      throw new Error("Website build identity cannot verify hidden or sparse index entries.");
    if (
      git(
        "ls-files",
        "--others",
        "--ignored",
        "--exclude-standard",
        "--",
        ":(top)apps/docs/src",
        ":(top)registry",
      )
    )
      throw new Error(
        "Website build identity found ignored files in committed source directories.",
      );
    return actual;
  } catch (error) {
    if (required) throw error;
    return undefined;
  }
}

export const nextConfig: NextConfig = {
  reactStrictMode: true,
  /*
   * Two ways in, because the packages resolve differently.
   *
   * `fhir`, `fixtures` and the signature packages import without extensions,
   * so Turbopack can follow them straight into `src` — they are transpiled
   * from source and a change shows up here without a build. (Their published
   * output is still valid Node ESM: a post-build pass adds the extensions to
   * `dist` only, which is why the source can stay bundler-friendly.)
   *
   * The tab and copilot packages are NodeNext ESM, so their relative imports
   * carry `.js` extensions that resolve to `.ts`/`.tsx` on disk — correct for
   * Node, and unresolvable to Turbopack, which takes the specifier literally
   * and has no `extensionAlias`. They are aliased to `dist` instead, which is
   * the better answer for them anyway: the docs render the exact artefact
   * published to npm rather than a separately-compiled copy of it, so a build
   * that works here is evidence the package works. Turbo guarantees the order —
   * this app depends on all of them, and `build` declares
   * `dependsOn: ["^build"]`.
   *
   * Every NodeNext workspace package the docs import needs an entry here. A
   * missing one is not a subtle failure — the module simply does not resolve,
   * and the page that imports it 500s — but it is only discovered by importing
   * the package, which is how Copilot reached this app without one.
   */
  transpilePackages: [
    "@zoblocks/component-meta",
    /*
     * `@zoblocks/tokens` publishes `./validate` as TypeScript source, and the
     * Pro page's demo imports `generateRamp` and `contrastBetween` from it so
     * the numbers on that page are the console's own rather than a mock-up.
     * Its relative imports carry no extensions, so it transpiles from source
     * rather than needing an alias to `dist` like the NodeNext packages below.
     */
    "@zoblocks/tokens",
    /*
     * Only for `@zoblocks/theme/vision`, which the Pro demo uses to simulate
     * colour-vision deficiency on the brand ramp. That module is deliberately
     * exported on its own: `@zoblocks/theme` itself pulls a schema library and
     * the whole theme document model, and `vision.ts` imports nothing at all.
     */
    "@zoblocks/theme",
    "@zoblocks/fhir",
    "@zoblocks/fixtures",
    // host-react resolves the two bridges from source as well, because all
    // three publish `main: src/index.ts` for local development and swap to
    // `dist` only in `publishConfig`. A missing entry here does not warn — the
    // module simply fails to resolve and the page 500s.
    "@zoblocks/host-react",
    "@zoblocks/bridge-core",
    "@zoblocks/bridge-antd",
    "@zoblocks/bridge-mui",
    "@zoblocks/signature",
    "@zoblocks/signature-core",
  ],

  turbopack: {
    resolveAlias: {
      "@zoblocks/tabs": "../../packages/tabs/dist/index.js",
      "@zoblocks/tabs-core": "../../packages/tabs-core/dist/index.js",
      "@zoblocks/copilot-core": "../../packages/copilot-core/dist/index.js",
      "@zoblocks/copilot-react": "../../packages/copilot-react/dist/index.js",
      "@zoblocks/clinical-note-core": "../../packages/clinical-note-core/dist/index.js",
      "@zoblocks/identity": "../../packages/identity/dist/index.js",
      "@zoblocks/identity-core": "../../packages/identity-core/dist/index.js",
    },
  },

  /*
   * Marketplace and Pro became one page, Premium, on 16 Sep 2026. The old
   * addresses are indexed and linked from outside, so they move permanently
   * rather than 404. Pack detail pages keep their `/marketplace/<slug>` URLs.
   */
  /*
   * `/install` merged into `/docs` on 28 Sep 2026: one page, so the setup
   * steps exist once. The old address is linked from READMEs and search.
   */
  async redirects() {
    return [
      { source: "/install", destination: "/docs", permanent: true },
      { source: "/pro", destination: "/premium", permanent: true },
      { source: "/marketplace", destination: "/premium#design-packs", permanent: true },
    ];
  },

  async headers() {
    return [
      {
        // Registry JSON is fetched by the ZoBlocks CLI from any origin.
        source: "/r/:path*",
        headers: [
          { key: "Access-Control-Allow-Origin", value: "*" },
          {
            key: "Cache-Control",
            value: "public, max-age=0, s-maxage=3600, stale-while-revalidate=86400",
          },
        ],
      },
    ];
  },
};

export default function config(phase: string): NextConfig {
  const commitSha =
    phase === PHASE_PRODUCTION_BUILD ? resolveBuildCommit(process.cwd(), process.env) : undefined;
  return {
    ...nextConfig,
    env: { WEBSITE_EMBEDDED_BUILD_SHA: commitSha ?? "" },
    experimental: { turbopackFileSystemCacheForBuild: false },
    ...(commitSha ? { generateBuildId: async () => commitSha } : {}),
  };
}
