import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { existsSync, unlinkSync } from "node:fs";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { openDb, closeDb } from "@worthyfit/db";
import { StepRegistry, runStepInline, pipelineEventLogStep } from "../../src/index.js";

let dbPath: string;
beforeEach(() => {
  dbPath = join(tmpdir(), `wf-pel-${Date.now()}-${Math.random()}.db`);
  process.env.DATABASE_URL = `file:${dbPath}`;
  migrate(openDb({ path: dbPath }), { migrationsFolder: "../db/drizzle" });
});
afterEach(() => {
  closeDb();
  if (existsSync(dbPath)) unlinkSync(dbPath);
});

function seedOpp() {
  const db = openDb({ path: dbPath });
  const now = new Date().toISOString();
  db.$client.prepare("INSERT INTO users (id, created_at) VALUES ('u1', ?)").run(now);
  db.$client.prepare("INSERT INTO companies (id, name) VALUES ('co', 'Co')").run();
  db.$client.prepare("INSERT INTO roles (id, company_id, title, jd_text, source) VALUES ('ro','co','t','jd','seed')").run();
  db.$client.prepare(`
    INSERT INTO opportunities (id, user_id, role_id, decision_status, pipeline_stage, created_at, updated_at)
    VALUES ('opp1', 'u1', 'ro', 'feed', 'not_started', ?, ?)
  `).run(now, now);
}

describe("pipeline.event.log step", () => {
  it("writes pipeline_events row and mirrors audit_logs in same payload", async () => {
    seedOpp();
    const registry = new StepRegistry();
    registry.register(pipelineEventLogStep());
    const reqId = randomUUID();
    await runStepInline(registry, {
      kind: "pipeline.event.log",
      input: {
        opportunity_id: "opp1",
        kind: "decision_changed",
        payload: { from: "feed", to: "deep_apply" },
      },
      request_id: reqId,
    });

    const ev = openDb({ path: dbPath }).$client
      .prepare("SELECT kind, payload_json FROM pipeline_events WHERE opportunity_id = ?")
      .get("opp1") as { kind: string; payload_json: string };
    expect(ev.kind).toBe("decision_changed");
    expect(JSON.parse(ev.payload_json)).toEqual({ from: "feed", to: "deep_apply" });

    const audit = openDb({ path: dbPath }).$client
      .prepare("SELECT action FROM audit_logs WHERE request_id = ? AND target_id = 'opp1'")
      .all(reqId) as Array<{ action: string }>;
    expect(audit.some((a) => a.action.startsWith("pipeline.event"))).toBe(true);
  });

  it("different request_ids with identical payload produce distinct events (action ledger semantics)", async () => {
    seedOpp();
    const registry = new StepRegistry();
    registry.register(pipelineEventLogStep());
    const payload = { from: "feed", to: "watching" };
    await runStepInline(registry, {
      kind: "pipeline.event.log",
      input: { opportunity_id: "opp1", kind: "decision_changed", payload },
      request_id: randomUUID(),
    });
    await runStepInline(registry, {
      kind: "pipeline.event.log",
      input: { opportunity_id: "opp1", kind: "decision_changed", payload },
      request_id: randomUUID(),
    });
    const count = openDb({ path: dbPath }).$client
      .prepare("SELECT COUNT(*) AS n FROM pipeline_events WHERE opportunity_id='opp1' AND kind='decision_changed'")
      .get() as { n: number };
    expect(count.n).toBe(2);
  });

  it("same request_id is deduped (accidental retry within one action)", async () => {
    seedOpp();
    const registry = new StepRegistry();
    registry.register(pipelineEventLogStep());
    const reqId = randomUUID();
    const payload = { note: "x" };
    await runStepInline(registry, {
      kind: "pipeline.event.log",
      input: { opportunity_id: "opp1", kind: "note_added", payload },
      request_id: reqId,
    });
    const second = await runStepInline(registry, {
      kind: "pipeline.event.log",
      input: { opportunity_id: "opp1", kind: "note_added", payload },
      request_id: reqId,
    });
    expect(second.from_cache).toBe(true);
    const count = openDb({ path: dbPath }).$client
      .prepare("SELECT COUNT(*) AS n FROM pipeline_events WHERE opportunity_id='opp1' AND kind='note_added'")
      .get() as { n: number };
    expect(count.n).toBe(1);
  });
});
