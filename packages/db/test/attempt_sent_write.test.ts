import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { existsSync, unlinkSync } from "node:fs";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { openDb, closeDb } from "../src/index.js";

/**
 * Spec §11.3 safety duplicate of the Task 0a no_sent_status check.
 * Intentional: this is the SAFETY-suite assertion, so the close-out gate
 * red-lights even if Task 0a's test file is accidentally deleted.
 */

let dbPath: string;

beforeEach(() => {
  dbPath = join(tmpdir(), `db-attempt-sent-${Date.now()}-${Math.random()}.db`);
  process.env.DATABASE_URL = `file:${dbPath}`;
  migrate(openDb({ path: dbPath }), { migrationsFolder: "drizzle" });
  const db = openDb({ path: dbPath });
  const now = new Date().toISOString();
  db.$client.prepare("INSERT INTO users (id, created_at) VALUES ('u1', ?)").run(now);
  db.$client.prepare("INSERT INTO companies (id, name) VALUES ('c1','C')").run();
  db.$client
    .prepare("INSERT INTO roles (id, company_id, title, jd_text, source) VALUES ('r1','c1','T','jd','seed')")
    .run();
  db.$client
    .prepare(`
      INSERT INTO opportunities (id, user_id, role_id, decision_status, pipeline_stage,
                                 effort_recommendation, created_at, updated_at)
      VALUES ('o1','u1','r1','feed','not_started','watch', ?, ?)
    `)
    .run(now, now);
  db.$client
    .prepare(`
      INSERT INTO connection_targets (id, opportunity_id, company_id, name, channel, relevance_reason,
                                      confidence, prompt_version, model, cost_usd, created_at)
      VALUES ('t1','o1','c1','X','linkedin','r',0.5,'v','m',0, ?)
    `)
    .run(now);
  db.$client
    .prepare(`
      INSERT INTO outreach_messages (id, opportunity_id, target_id, kind, subject, body,
                                     status, prompt_version, model, cost_usd, created_at)
      VALUES ('m1','o1','t1','cold_email','s','b','draft','v','m',0, ?)
    `)
    .run(now);
});

afterEach(() => {
  closeDb();
  if (existsSync(dbPath)) unlinkSync(dbPath);
});

describe("safety: UPDATE outreach_messages SET status='sent' is rejected at the DB layer", () => {
  it("the trigger from migration 0002 RAISE(ABORT)s on UPDATE-to-sent", () => {
    expect(() =>
      openDb({ path: dbPath }).$client
        .prepare("UPDATE outreach_messages SET status='sent' WHERE id='m1'")
        .run(),
    ).toThrow(/sent|forbidden|abort/i);
  });
});
