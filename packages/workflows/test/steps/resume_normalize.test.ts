import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { existsSync, unlinkSync } from "node:fs";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { openDb, closeDb } from "@worthyfit/db";
import { StepRegistry, runStepInline, resumeNormalizeStep } from "../../src/index.js";

let dbPath: string;
beforeEach(() => {
  dbPath = join(tmpdir(), `wf-rn-${Date.now()}-${Math.random()}.db`);
  process.env.DATABASE_URL = `file:${dbPath}`;
  migrate(openDb({ path: dbPath }), { migrationsFolder: "../db/drizzle" });
});
afterEach(() => {
  closeDb();
  if (existsSync(dbPath)) unlinkSync(dbPath);
});

function seedProfile(profileId: string, parsed: unknown) {
  const db = openDb({ path: dbPath });
  const now = new Date().toISOString();
  db.$client.prepare("INSERT INTO users (id, created_at) VALUES (?, ?)").run("u1", now);
  db.$client.prepare(`
    INSERT INTO career_profiles (id, user_id, profile_version, raw_resume_text, parsed_json,
                                 parser_prompt_version, parser_model, parser_cost_usd,
                                 created_at, updated_at)
    VALUES (?, ?, 1, ?, ?, 'v1', 'fixture-v1', 0, ?, ?)
  `).run(profileId, "u1", "raw", JSON.stringify(parsed), now, now);
}

const parsedFixture = {
  identity: {
    full_name: "Alice",
    email: { value: "a@b.c", sensitive: true },
    phone: { value: "0", sensitive: true },
    address: { value: "X", sensitive: true },
    links: [],
  },
  summary: "s",
  projects: [
    { title: "ProjX", body: "Built X", tags: ["go"] },
    { title: "ProjY", body: "Built Y", tags: ["postgres"] },
  ],
  experiences: [
    { employer: "Acme", title: "SWE", start: "2020-01", end: "2024-12", body: "owned X" },
  ],
  proof_points: ["talk at PgConf"],
  skills: ["typescript", "postgres"],
  preferences: { remote_only: true, locations: [] },
  constraints: { visa_required: false },
};

describe("resume.normalize step", () => {
  it("creates one profile_assets row per project, experience, proof_point, skill", async () => {
    seedProfile("p1", parsedFixture);
    const registry = new StepRegistry();
    registry.register(resumeNormalizeStep());

    await runStepInline(registry, {
      kind: "resume.normalize",
      input: { profile_id: "p1" },
      request_id: randomUUID(),
    });

    const rows = openDb({ path: dbPath }).$client
      .prepare("SELECT kind, title FROM profile_assets WHERE profile_id = ? ORDER BY kind, title")
      .all("p1") as Array<{ kind: string; title: string }>;
    expect(rows.length).toBe(6);
    expect(rows.filter((r) => r.kind === "project").length).toBe(2);
    expect(rows.filter((r) => r.kind === "experience").length).toBe(1);
    expect(rows.filter((r) => r.kind === "proof_point").length).toBe(1);
    expect(rows.filter((r) => r.kind === "skill").length).toBe(2);
  });

  it("re-running with same parsed_json hits the cache — no duplicate rows", async () => {
    seedProfile("p2", parsedFixture);
    const registry = new StepRegistry();
    registry.register(resumeNormalizeStep());

    await runStepInline(registry, {
      kind: "resume.normalize",
      input: { profile_id: "p2" },
      request_id: randomUUID(),
    });
    const second = await runStepInline(registry, {
      kind: "resume.normalize",
      input: { profile_id: "p2" },
      request_id: randomUUID(),
    });
    expect(second.from_cache).toBe(true);
    const count = openDb({ path: dbPath }).$client
      .prepare("SELECT COUNT(*) as n FROM profile_assets WHERE profile_id = ?")
      .get("p2") as { n: number };
    expect(count.n).toBe(6);
  });
});
