import { describe, it, expect } from "vitest";
import { existsSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { closeDb, openDb } from "@worthyfit/db";
import { ensureRunnerStarted, getRunner } from "./runner";

describe("apps/web runner singleton", () => {
  it("returns the same instance on repeat calls (no double-start)", () => {
    const a = getRunner();
    const b = getRunner();
    expect(a).toBe(b);
    expect(a.registry).toBe(b.registry);
  });

  it("registers all 13 v0 step kinds", () => {
    const r = getRunner();
    const kinds = [
      "resume.parse", "resume.normalize", "role.seed.import", "role.parse",
      "company.enrich.strong", "founder.enrich.strong", "seed.warmup",
      "opportunity.score", "feed.generate", "pipeline.event.log",
      "thesis.draft", "connection.suggest", "outreach.draft",
    ];
    for (const k of kinds) expect(r.registry.has(k)).toBe(true);
  });

  it("can lazily start the singleton runner for local polling routes", async () => {
    const dbPath = join(tmpdir(), `web-runner-${Date.now()}-${Math.random()}.db`);
    process.env.DATABASE_URL = `file:${dbPath}`;
    migrate(openDb({ path: dbPath }), { migrationsFolder: "../../packages/db/drizzle" });
    try {
      const r = await ensureRunnerStarted(60_000);
      expect(r).toBe(getRunner());
      r.stop();
    } finally {
      closeDb();
      if (existsSync(dbPath)) unlinkSync(dbPath);
    }
  });
});
