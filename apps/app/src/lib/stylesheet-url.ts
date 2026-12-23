import { headers } from "next/headers";

/** The canonical origin can be configured when the console is behind a proxy. */
export async function consolePublicOrigin(): Promise<string> {
  const configured = process.env.CONSOLE_PUBLIC_ORIGIN;
  if (configured) {
    const url = new URL(configured);
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      throw new Error("CONSOLE_PUBLIC_ORIGIN must be an HTTP or HTTPS URL.");
    }
    return url.origin;
  }

  const request = await headers();
  const host = request.get("x-forwarded-host") ?? request.get("host") ?? "localhost:6003";
  const forwardedProto = request.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const authority = host.split(",")[0]?.trim() || "localhost:6003";
  const loopback = /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(authority);
  const protocol =
    forwardedProto === "http" || forwardedProto === "https"
      ? forwardedProto
      : loopback
        ? "http"
        : "https";
  return new URL(`${protocol}://${authority}`).origin;
}

/** Keep the public path owned by themeHref; attach the customer's console origin here. */
export function absoluteStylesheetUrl(origin: string, stylesheetPath: string): string {
  return new URL(stylesheetPath, origin).href;
}
