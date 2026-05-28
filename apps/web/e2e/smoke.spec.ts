import { test, expect } from "@playwright/test";

/**
 * Navigation smoke. Verifies the route skeleton boots cleanly under the
 * runner-singleton + instrumentation hook from Plan 3 Task 4, and that the
 * spec §11.4 consent surface is rendered on /onboard. The full data-driven
 * flow (upload PDF → parse → normalize → warmup → feed → opportunity →
 * connect) is verified by:
 *   - the per-step unit tests in packages/workflows/test/steps/
 *   - the seed-to-feed e2e in packages/workflows/test/e2e/seed_to_feed.test.ts
 *   - the apps/web vitest suite for each route
 *   - the safety suite in e2e/safety.spec.ts
 * Wiring a stable PDF fixture whose bytes-as-utf8 sha256 matches an AI
 * fixture is deferred to v0.1 (tracked in Plan 3 close-out notes).
 */

test("/ redirects to /onboard when no parsed profile exists", async ({ page }) => {
  const res = await page.goto("/");
  // Either a redirect to /onboard or the final URL is /onboard.
  expect(page.url().endsWith("/onboard")).toBe(true);
  expect(res?.ok()).toBe(true);
});

test("/onboard shows the spec §11.4 consent text and a disabled submit", async ({ page }) => {
  await page.goto("/onboard");
  await expect(page.getByTestId("consent-text")).toContainText(
    /resume text will be sent to the AI provider/i,
  );
  await expect(page.getByTestId("submit")).toBeDisabled();
});

test("/admin/jobs is reachable with ADMIN_DEBUG=true (the webServer env sets it)", async ({ page }) => {
  const res = await page.goto("/admin/jobs");
  expect(res?.status()).toBeLessThan(400);
  await expect(page.getByRole("heading", { name: /jobs/i })).toBeVisible();
});

test("/admin/audit renders without a request_id (empty state)", async ({ page }) => {
  await page.goto("/admin/audit");
  await expect(page.getByText(/No request_id selected/i)).toBeVisible();
});
