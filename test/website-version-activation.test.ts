import { describe, expect, it } from "vitest";
import {
  assertWebsiteVersionRemoteMutationsApproved,
  WEBSITE_VERSION_PROVENANCE_VERIFICATION_APPROVED,
} from "../scripts/website-version/remote-activation";

describe("website version remote activation safeguard", () => {
  it("remains disabled in version-controlled code pending Phase 4D provenance validation", () => {
    expect(WEBSITE_VERSION_PROVENANCE_VERIFICATION_APPROVED).toBe(false);
    expect(() => assertWebsiteVersionRemoteMutationsApproved()).toThrow(
      "disabled in version-controlled code until Phase 4D",
    );
  });
});
