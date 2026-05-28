import { defineConfig } from "@playwright/test";
import { resolve } from "node:path";

const playwrightDatabaseUrl = `file:${resolve(process.cwd(), ".playwright", "worthyfit.db")}`;

// We run two suite shapes from this config:
// - e2e/smoke.spec.ts          → navigation smoke against `pnpm dev`
// - e2e/safety.spec.ts         → the non-overridable spec §13 safety
//                                checks, also against the dev server.
// Both need ADMIN_DEBUG=true so /admin pages are reachable, and
// WORTHYFIT_LLM_MODE=fixture so no real provider is hit.
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false, // dev server is a single shared process
  retries: 0,
  workers: 1,
  use: {
    baseURL: "http://localhost:3000",
    actionTimeout: 15_000,
    navigationTimeout: 30_000,
  },
  webServer: {
    command: "pnpm dev",
    port: 3000,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    env: {
      ADMIN_DEBUG: "true",
      WORTHYFIT_LLM_MODE: "fixture",
      CHEAP_PROVIDER: "fixture",
      STRONG_PROVIDER: "fixture",
      DATABASE_URL: playwrightDatabaseUrl,
    },
  },
});
