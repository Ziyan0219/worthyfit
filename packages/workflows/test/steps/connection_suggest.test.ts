import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { existsSync, unlinkSync } from "node:fs";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { openDb, closeDb } from "@worthyfit/db";
import { StepRegistry, runStepInline, connectionSuggestStep } from "../../src/index.js";

let dbPath: string;
beforeEach(() => {
  dbPath = join(tmpdir(), `wf-cs-${Date.now()}-${Math.random()}.db`);
  process.env.DATABASE_URL = `file:${dbPath}`;
  migrate(openDb({ path: dbPath }), { migrationsFolder: "../db/drizzle" });
});
afterEach(() => {
  closeDb();
  if (existsSync(dbPath)) unlinkSync(dbPath);
});

describe("connection.suggest step", () => {
  it("emits founder targets + recruiter (from JD email) with relevance reasons", async () => {
    const db = openDb({ path: dbPath });
    const now = new Date().toISOString();
    db.$client.prepare("INSERT INTO users (id, created_at) VALUES ('u1', ?)").run(now);
    db.$client.prepare("INSERT INTO companies (id, name) VALUES ('co1', 'Anchor')").run();
    db.$client.prepare("INSERT INTO founders (id, company_id, name, linkedin) VALUES ('fo1','co1','Alice CEO','https://l/alice')").run();
    db.$client.prepare("INSERT INTO founders (id, company_id, name, linkedin) VALUES ('fo2','co1','Bob CTO','https://l/bob')").run();
    db.$client.prepare("INSERT INTO roles (id, company_id, title, jd_text, source) VALUES ('r1','co1','SWE','contact recruiter at jobs@anchor.com', 'seed')").run();
    db.$client.prepare(`
      INSERT INTO opportunities (id, user_id, role_id, decision_status, pipeline_stage, effort_recommendation, created_at, updated_at)
      VALUES ('opp1','u1','r1','feed','not_started','deep_apply', ?, ?)
    `).run(now, now);

    const registry = new StepRegistry();
    registry.register(connectionSuggestStep());
    await runStepInline(registry, {
      kind: "connection.suggest", input: { opportunity_id: "opp1" }, request_id: randomUUID(),
    });

    const targets = openDb({ path: dbPath }).$client
      .prepare("SELECT name, channel, relevance_reason, source_url FROM connection_targets WHERE opportunity_id = 'opp1'")
      .all() as Array<{ name: string; channel: string; relevance_reason: string; source_url: string | null }>;

    expect(targets.length).toBeGreaterThanOrEqual(2);
    expect(targets.length).toBeLessThanOrEqual(5);

    const names = targets.map((t) => t.name);
    expect(names).toContain("Alice CEO");
    expect(names).toContain("Bob CTO");
    // Recruiter row sourced from the JD email.
    const recruiter = targets.find((t) => t.name === "Recruiter (from JD)");
    expect(recruiter).toBeTruthy();
    expect(recruiter!.channel).toBe("email");
    expect(recruiter!.source_url).toBe("mailto:jobs@anchor.com");

    expect(targets.every((t) => t.relevance_reason && t.relevance_reason.length > 0)).toBe(true);
  });

  it("fails closed when no founders and no recruiter email are findable", async () => {
    const db = openDb({ path: dbPath });
    const now = new Date().toISOString();
    db.$client.prepare("INSERT INTO users (id, created_at) VALUES ('u1', ?)").run(now);
    db.$client.prepare("INSERT INTO companies (id, name) VALUES ('co1', 'Anchor')").run();
    db.$client.prepare("INSERT INTO roles (id, company_id, title, jd_text, source) VALUES ('r1','co1','SWE','apply via our website', 'seed')").run();
    db.$client.prepare(`
      INSERT INTO opportunities (id, user_id, role_id, decision_status, pipeline_stage, effort_recommendation, created_at, updated_at)
      VALUES ('opp1','u1','r1','feed','not_started','watch', ?, ?)
    `).run(now, now);

    const registry = new StepRegistry();
    registry.register(connectionSuggestStep());
    await expect(runStepInline(registry, {
      kind: "connection.suggest", input: { opportunity_id: "opp1" }, request_id: randomUUID(),
    })).rejects.toThrow(/missing|no connection|insufficient/i);
  });
});
