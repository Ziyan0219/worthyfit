import { test, expect } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { closeDb, openDb } from "@worthyfit/db";

/**
 * Browser-level safety smoke. The deeper invariants live in
 * packages/workflows/test/safety; this test ensures the visible app shell does
 * not expose a Send affordance while users move through v0 review surfaces.
 */

test("review and admin surfaces expose no Send button", async ({ page }) => {
  const dbPath = resolve(process.cwd(), ".playwright", "worthyfit.db");
  mkdirSync(dirname(dbPath), { recursive: true });
  process.env.DATABASE_URL = `file:${dbPath}`;
  migrate(openDb({ path: dbPath }), { migrationsFolder: "../../packages/db/drizzle" });
  closeDb();

  for (const path of ["/onboard", "/admin/jobs", "/admin/audit"]) {
    const response = await page.goto(path);
    expect(response?.status()).toBeLessThan(400);
    await expect(page.getByRole("button", { name: /send/i })).toHaveCount(0);
    await expect(page.locator("[data-testid^=send]")).toHaveCount(0);
  }
});
