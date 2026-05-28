import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { existsSync, unlinkSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { openDb, closeDb } from "@worthyfit/db";
import { StepRegistry, runStepInline, roleSeedImportStep } from "../../src/index.js";

let dbPath: string;
let seedDir: string;

beforeEach(() => {
  dbPath = join(tmpdir(), `wf-rsi-${Date.now()}-${Math.random()}.db`);
  seedDir = join(tmpdir(), `wf-rsi-seed-${Date.now()}-${Math.random()}`);
  process.env.DATABASE_URL = `file:${dbPath}`;
  mkdirSync(seedDir, { recursive: true });
  migrate(openDb({ path: dbPath }), { migrationsFolder: "../db/drizzle" });
});
afterEach(() => {
  closeDb();
  if (existsSync(dbPath)) unlinkSync(dbPath);
  rmSync(seedDir, { recursive: true, force: true });
});

function writeSeed() {
  writeFileSync(join(seedDir, "companies.json"), JSON.stringify([
    { id: "co-1", name: "Co1", website: null, stage: "Seed", sector: "x", summary: "s" },
  ]));
  writeFileSync(join(seedDir, "founders.json"), JSON.stringify([
    { id: "fo-1", company_id: "co-1", name: "Alice", linkedin: null, signal_notes: "n" },
  ]));
  writeFileSync(join(seedDir, "roles.json"), JSON.stringify([
    { id: "ro-1", company_id: "co-1", title: "SWE", jd_text: "build" },
  ]));
}

describe("role.seed.import step", () => {
  it("upserts companies, founders, and roles from JSON files", async () => {
    writeSeed();
    const registry = new StepRegistry();
    registry.register(roleSeedImportStep({ seedDir }));
    const r = await runStepInline(registry, {
      kind: "role.seed.import",
      input: {},
      request_id: randomUUID(),
    });
    expect((r.output as { companies: number }).companies).toBe(1);
    expect((r.output as { founders: number }).founders).toBe(1);
    expect((r.output as { roles: number }).roles).toBe(1);
    const co = openDb({ path: dbPath }).$client.prepare("SELECT name FROM companies WHERE id = ?").get("co-1") as { name: string };
    expect(co.name).toBe("Co1");
  });

  it("is idempotent — re-running does not duplicate rows", async () => {
    writeSeed();
    const registry = new StepRegistry();
    registry.register(roleSeedImportStep({ seedDir }));
    await runStepInline(registry, { kind: "role.seed.import", input: {}, request_id: randomUUID() });
    const second = await runStepInline(registry, { kind: "role.seed.import", input: {}, request_id: randomUUID() });
    expect(second.from_cache).toBe(true);
    const count = openDb({ path: dbPath }).$client.prepare("SELECT COUNT(*) AS n FROM roles").get() as { n: number };
    expect(count.n).toBe(1);
  });
});
