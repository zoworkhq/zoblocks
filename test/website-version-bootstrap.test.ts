import { describe, expect, it } from "vitest";
import {
  APPROVED_WEBSITE_BOOTSTRAP,
  isApprovedWebsiteBootstrap,
  validateApprovedWebsiteBootstrapRepresentation,
} from "../scripts/website-version/bootstrap-release";

const baseline = { ...APPROVED_WEBSITE_BOOTSTRAP };
const header = (version: string) =>
  '<span className="numeric hidden rounded border border-rule px-1.5 py-0.5 text-[0.625rem] text-graphite-soft sm:inline">\n' +
  "  v" +
  version +
  "\n</span>";
const footer = (version: string) =>
  '<p className="axis-label mt-4">MIT core · v' + version + "</p>";
const chrome = (headerVersion = "0.1.0", footerVersion = "0.1.0") =>
  [header(headerVersion), footer(footerVersion)].join("\n");

describe("approved historical website bootstrap", () => {
  it("recognizes only the approved version, tag, and full commit identity", () => {
    expect(isApprovedWebsiteBootstrap(baseline)).toBe(true);
    expect(isApprovedWebsiteBootstrap({ ...baseline, commit: "0".repeat(40) })).toBe(false);
    expect(isApprovedWebsiteBootstrap({ ...baseline, tag: "website-v0.2.0" })).toBe(false);
    expect(isApprovedWebsiteBootstrap({ ...baseline, version: "0.2.0" })).toBe(false);
  });

  it("accepts the matching historical header and footer representation", () => {
    expect(validateApprovedWebsiteBootstrapRepresentation(baseline, chrome())).toBe("0.1.0");
  });

  it.each([
    ["header", chrome("0.2.0", "0.1.0")],
    ["footer", chrome("0.1.0", "0.2.0")],
  ])("rejects a mismatched historical %s version", (_name, source) => {
    expect(() => validateApprovedWebsiteBootstrapRepresentation(baseline, source)).toThrow(
      "header and footer versions must both match 0.1.0",
    );
  });

  it("rejects missing or ambiguous historical version representations", () => {
    expect(() => validateApprovedWebsiteBootstrapRepresentation(baseline, footer("0.1.0"))).toThrow(
      "exactly one unambiguous header and footer",
    );
    expect(() =>
      validateApprovedWebsiteBootstrapRepresentation(baseline, chrome() + " v0.1.0"),
    ).toThrow("exactly one unambiguous header and footer");
  });

  it.each([
    { ...baseline, commit: "1".repeat(40) },
    { ...baseline, tag: "website-v0.1.1" },
    { ...baseline, version: "0.1.1" },
  ])("refuses the bootstrap exception for an unapproved identity: %s", (identity) => {
    expect(() => validateApprovedWebsiteBootstrapRepresentation(identity, chrome())).toThrow(
      "explicitly approved website-v0.1.0 release",
    );
  });
});
