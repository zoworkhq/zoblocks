import { SITE_VERSION } from "../../lib/site-version";

export const dynamic = "force-dynamic";

// Next substitutes this value at build time through next.config.ts.
const commitSha = process.env.WEBSITE_EMBEDDED_BUILD_SHA;
const headers = { "Cache-Control": "no-store" };

export function GET(): Response {
  if (!commitSha)
    return Response.json({ error: "Build identity unavailable" }, { status: 503, headers });
  return Response.json({ version: SITE_VERSION, commitSha }, { headers });
}
