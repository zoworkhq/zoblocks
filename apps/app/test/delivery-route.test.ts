import { describe, expect, it } from "vitest";
import { GET } from "../src/app/t/[org]/[file]/route";
import { createTheme, publishTheme } from "@/lib/themes";
import { loadTokenSource } from "../../../scripts/gen/tokens/load";
import type { TokenSource } from "@zoblocks/tokens/validate";
import { actingAs, seedOrg } from "./harness";

let base: TokenSource;
const tokens = async () => (base ??= await loadTokenSource());

async function publishedTheme() {
  const auth = await actingAs(await seedOrg("Northwind", "northwind"));
  const { id } = await createTheme(auth, {
    name: "Clinical",
    brandColour: "#1d63c9",
  });
  await publishTheme(auth, await tokens(), id);
  return { auth, id };
}

async function requestFile(file: string) {
  return GET(new Request(`https://customer.example/t/northwind/${file}`), {
    params: Promise.resolve({ org: "northwind", file }),
  });
}

describe("public stylesheet route", () => {
  it("serves CSS with the stylesheet content type", async () => {
    await publishedTheme();

    const response = await requestFile("clinical@1.css");

    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toContain("text/css");
    expect(response.headers.get("Cache-Control")).toContain("immutable");
    expect(await response.text()).toContain("--zb-ref-brand-600: #1d63c9;");
  });

  it("serves the manifest with the JSON content type", async () => {
    await publishedTheme();

    const response = await requestFile("clinical@1.json");

    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toContain("application/json");
    expect(response.headers.get("Cache-Control")).toContain("immutable");
    expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");

    const manifest = await response.json();
    expect(manifest).toBeDefined();
  });

  it("does not serve a snapshot above the live version", async () => {
    const { auth, id } = await publishedTheme();

    await auth.data.themes.updateOne({ _id: id }, { $set: { liveVersion: null } });

    const response = await requestFile("clinical@1.css");

    expect(response.status).toBe(404);
  });
});
