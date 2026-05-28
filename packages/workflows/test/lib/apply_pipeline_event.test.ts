import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { existsSync, unlinkSync } from "node:fs";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { openDb, closeDb } from "@worthyfit/db";
import { applyPipelineEvent } from "../../src/lib/apply_pipeline_event.js";

let dbPath: string;

beforeEach(() => {
  dbPath = join(tmpdir(), `wf-ape-${Date.now()}-${Math.random()}.db`);
  process.env.DATABASE_URL = `file:${dbPath}`;
  migrate(openDb({ path: dbPath }), { migrationsFolder: "../db/drizzle" });
  const db = openDb({ path: dbPath });
  const now = new Date().toISOString();
  db.$client.prepare("INSERT INTO users (id, created_at) VALUES ('u1', ?)").run(now);
  db.$client.prepare("INSERT INTO companies (id, name) VALUES ('c1','C')").run();
  db.$client.prepare(
    "INSERT INTO roles (id, company_id, title, jd_text, source) VALUES ('r1','c1','T','jd','seed')",
  ).run();
  db.$client.prepare(`
    INSERT INTO opportunities (id, user_id, role_id, decision_status, pipeline_stage,
                               effort_recommendation, created_at, updated_at)
    VALUES ('opp1','u1','r1','feed','not_started','deep_apply', ?, ?)
  `).run(now, now);
});

afterEach(() => {
  closeDb();
  if (existsSync(dbPath)) unlinkSync(dbPath);
});

describe("applyPipelineEvent", () => {
  it("inserts pipeline_events + audit_logs atomically when wrapped in a tx", () => {
    const db = openDb({ path: dbPath });
    const out = db.$client.transaction(() =>
      applyPipelineEvent(db.$client, {
        opportunity_id: "opp1",
        kind: "decision_changed",
        payload: { from: "feed", to: "deep_apply" },
        request_id: "req-A",
        actor: "user",
      }),
    )();
    expect(out.event_id).toMatch(/^[0-9a-f-]{36}$/);
    expect(out.audit_id).toMatch(/^[0-9a-f-]{36}$/);

    const ev = db.$client
      .prepare("SELECT kind, opportunity_id, payload_json, request_id FROM pipeline_events WHERE id = ?")
      .get(out.event_id) as { kind: string; opportunity_id: string; payload_json: string; request_id: string };
    expect(ev.kind).toBe("decision_changed");
    expect(ev.opportunity_id).toBe("opp1");
    expect(ev.request_id).toBe("req-A");
    expect(JSON.parse(ev.payload_json)).toEqual({ from: "feed", to: "deep_apply" });

    const au = db.$client
      .prepare("SELECT actor, action, target_kind, target_id, request_id FROM audit_logs WHERE id = ?")
      .get(out.audit_id) as { actor: string; action: string; target_kind: string; target_id: string; request_id: string };
    expect(au.actor).toBe("user");
    expect(au.action).toBe("pipeline.event:decision_changed");
    expect(au.target_kind).toBe("opportunity");
    expect(au.target_id).toBe("opp1");
    expect(au.request_id).toBe("req-A");
  });

  it("defaults actor to 'workflow' when not specified", () => {
    const db = openDb({ path: dbPath });
    const out = db.$client.transaction(() =>
      applyPipelineEvent(db.$client, {
        opportunity_id: "opp1",
        kind: "stage_changed",
        payload: {},
        request_id: "req-B",
      }),
    )();
    const au = db.$client
      .prepare("SELECT actor FROM audit_logs WHERE id = ?")
      .get(out.audit_id) as { actor: string };
    expect(au.actor).toBe("workflow");
  });

  it("rolls back BOTH inserts when the surrounding transaction throws", () => {
    const db = openDb({ path: dbPath });
    const before = db.$client.prepare("SELECT COUNT(*) c FROM pipeline_events").get() as { c: number };
    expect(() =>
      db.$client.transaction(() => {
        applyPipelineEvent(db.$client, {
          opportunity_id: "opp1",
          kind: "note_added",
          payload: { note: "x" },
          request_id: "req-C",
        });
        throw new Error("simulated failure after applyPipelineEvent");
      })(),
    ).toThrow(/simulated failure/);
    const after = db.$client.prepare("SELECT COUNT(*) c FROM pipeline_events").get() as { c: number };
    const auditAfter = db.$client.prepare("SELECT COUNT(*) c FROM audit_logs").get() as { c: number };
    expect(after.c).toBe(before.c);
    expect(auditAfter.c).toBe(0);
  });
});
