/** Keep false until Phase 4D verifies production deployment provenance and is approved. */
export const WEBSITE_VERSION_PROVENANCE_VERIFICATION_APPROVED = false;

export function assertWebsiteVersionRemoteMutationsApproved(): void {
  if (!WEBSITE_VERSION_PROVENANCE_VERIFICATION_APPROVED)
    throw new Error(
      "Remote website version mutations are disabled in version-controlled code until Phase 4D production deployment provenance validation is implemented and approved.",
    );
}
