"use client";

// Placeholder client component — full implementation lands in T7.
// Plan 3 Task 6 only renders the upload entry point; the polling + asset
// review surface arrives in Task 7. This stub lets Task 6 wire the page
// shell without breaking type-check.
export function ParseStatus({
  profileId,
  requestId,
}: {
  profileId: string;
  requestId: string;
}) {
  return (
    <section data-testid="parse-status-placeholder">
      <p>Parsing your resume…</p>
      <p style={{ fontSize: 12, color: "#888" }}>
        profile {profileId} · request {requestId}
      </p>
    </section>
  );
}
