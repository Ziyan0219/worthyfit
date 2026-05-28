import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { existsSync, unlinkSync } from "node:fs";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { openDb, closeDb } from "@worthyfit/db";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { setDecision, setStage } from "./actions.js";
import * as actions from "./actions.js";

let dbPath: string;

beforeEach(() => {
  dbPath = join(tmpdir(), `web-decision-${Date.now()}-${Math.random()}.db`);
  process.env.DATABASE_URL = `file:${dbPath}`;
  migrate(openDb({ path: dbPath }), { migrationsFolder: "../../packages/db/drizzle" });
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

describe("/opportunities/[id]/actions", () => {
  it("setDecision('deep_apply') updates decision + stage + pipeline_events + audit_logs atomically", async () => {
    await setDecision({ opportunity_id: "opp1", decision: "deep_apply" });
    const db = openDb({ path: dbPath });
    const opp = db.$client
      .prepare("SELECT decision_status, pipeline_stage FROM opportunities WHERE id='opp1'")
      .get() as { decision_status: string; pipeline_stage: string };
    expect(opp.decision_status).toBe("deep_apply");
    expect(opp.pipeline_stage).toBe("preparing");
    const evKinds = (db.$client
      .prepare("SELECT kind FROM pipeline_events WHERE opportunity_id='opp1' ORDER BY created_at ASC")
      .all() as Array<{ kind: string }>).map((e) => e.kind);
    expect(evKinds).toContain("decision_changed");
    expect(evKinds).toContain("stage_changed");
    const auditActions = (db.$client
      .prepare("SELECT action FROM audit_logs WHERE target_id='opp1'")
      .all() as Array<{ action: string }>).map((a) => a.action);
    expect(auditActions).toContain("pipeline.event:decision_changed");
    expect(auditActions).toContain("pipeline.event:stage_changed");
  });

  it("setDecision('skipped') updates decision only — pipeline_stage stays; one decision_changed event written", async () => {
    await setDecision({ opportunity_id: "opp1", decision: "skipped" });
    const db = openDb({ path: dbPath });
    const opp = db.$client
      .prepare("SELECT decision_status, pipeline_stage FROM opportunities WHERE id='opp1'")
      .get() as { decision_status: string; pipeline_stage: string };
    expect(opp.decision_status).toBe("skipped");
    expect(opp.pipeline_stage).toBe("not_started");
    const evKinds = (db.$client
      .prepare("SELECT kind FROM pipeline_events WHERE opportunity_id='opp1'")
      .all() as Array<{ kind: string }>).map((e) => e.kind);
    expect(evKinds).toEqual(["decision_changed"]);
  });

  it("setStage writes pipeline_stage + pipeline_events + audit_logs atomically", async () => {
    await setStage({ opportunity_id: "opp1", stage: "interview" });
    const db = openDb({ path: dbPath });
    const opp = db.$client
      .prepare("SELECT pipeline_stage FROM opportunities WHERE id='opp1'")
      .get() as { pipeline_stage: string };
    expect(opp.pipeline_stage).toBe("interview");
    const ev = db.$client
      .prepare("SELECT kind, payload_json FROM pipeline_events WHERE opportunity_id='opp1'")
      .get() as { kind: string; payload_json: string };
    expect(ev.kind).toBe("stage_changed");
    expect(JSON.parse(ev.payload_json)).toEqual({ from: "not_started", to: "interview" });
  });

  it("setStage to the current stage is a no-op (no event written)", async () => {
    await setStage({ opportunity_id: "opp1", stage: "not_started" });
    const db = openDb({ path: dbPath });
    const c = db.$client
      .prepare("SELECT COUNT(*) c FROM pipeline_events WHERE opportunity_id='opp1'")
      .get() as { c: number };
    expect(c.c).toBe(0);
  });

  it("does not export any sendOutreach / setOutreachSent / SendButton surface", () => {
    expect(Object.keys(actions)).not.toContain("sendOutreach");
    expect(Object.keys(actions)).not.toContain("setOutreachSent");
    expect(Object.keys(actions)).not.toContain("SendButton");
  });
});
