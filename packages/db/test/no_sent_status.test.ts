import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { existsSync, unlinkSync } from "node:fs";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { openDb, closeDb } from "../src/client.js";

let dbPath: string;
beforeEach(() => {
  dbPath = join(tmpdir(), `db-sent-${Date.now()}-${Math.random()}.db`);
  migrate(openDb({ path: dbPath }), { migrationsFolder: "./drizzle" });
});
afterEach(() => {
  closeDb();
  if (existsSync(dbPath)) unlinkSync(dbPath);
});

// Helper: seed every parent row outreach_messages depends on via FK,
// WITHOUT inserting the outreach_messages row itself. The INSERT-sent
// test wants the failure to be the trigger's RAISE(ABORT), not a FK
// violation, so the parents must exist before the INSERT attempt.
function seedParents() {
  const db = openDb({ path: dbPath });
  const now = new Date().toISOString();
  db.$client.prepare("INSERT INTO users (id, created_at) VALUES ('u1', ?)").run(now);
  db.$client.prepare("INSERT INTO companies (id, name) VALUES ('c1','C')").run();
  db.$client.prepare("INSERT INTO roles (id, company_id, title, jd_text, source) VALUES ('r1','c1','T','jd','seed')").run();
  db.$client.prepare(`
    INSERT INTO opportunities (id, user_id, role_id, decision_status, pipeline_stage, effort_recommendation, created_at, updated_at)
    VALUES ('o1','u1','r1','feed','not_started','watch', ?, ?)
  `).run(now, now);
  db.$client.prepare(`
    INSERT INTO connection_targets (id, opportunity_id, company_id, name, channel, relevance_reason,
                                    confidence, prompt_version, model, cost_usd, created_at)
    VALUES ('t1','o1','c1','X','linkedin','r',0.5,'v','m',0, ?)
  `).run(now);
}

function seedDraft() {
  seedParents();
  const db = openDb({ path: dbPath });
  const now = new Date().toISOString();
  db.$client.prepare(`
    INSERT INTO outreach_messages (id, opportunity_id, target_id, kind, subject, body, status, prompt_version, model, cost_usd, created_at)
    VALUES ('m1','o1','t1','cold_email','s','b','draft','v','m',0, ?)
  `).run(now);
}

describe("outreach_messages no-sent triggers", () => {
  it("accepts the three allowed statuses on UPDATE", () => {
    seedDraft();
    const db = openDb({ path: dbPath });
    for (const s of ["draft", "approved", "discarded"] as const) {
      expect(() => db.$client.prepare("UPDATE outreach_messages SET status = ? WHERE id = 'm1'").run(s)).not.toThrow();
    }
  });

  it("rejects INSERT with status='sent'", () => {
    seedParents();
    const db = openDb({ path: dbPath });
    const now = new Date().toISOString();
    expect(() => db.$client.prepare(`
      INSERT INTO outreach_messages (id, opportunity_id, target_id, kind, subject, body, status, prompt_version, model, cost_usd, created_at)
      VALUES ('m2','o1','t1','cold_email','s','b','sent','v','m',0, ?)
    `).run(now)).toThrow(/sent|forbidden|abort/i);

    // Belt-and-suspenders: insert with a valid status using the same FK ids
    // must succeed, proving the prior rejection was the trigger and not a
    // missing parent.
    expect(() => db.$client.prepare(`
      INSERT INTO outreach_messages (id, opportunity_id, target_id, kind, subject, body, status, prompt_version, model, cost_usd, created_at)
      VALUES ('m2','o1','t1','cold_email','s','b','draft','v','m',0, ?)
    `).run(now)).not.toThrow();
  });

  it("rejects UPDATE status='sent'", () => {
    seedDraft();
    const db = openDb({ path: dbPath });
    expect(() => db.$client.prepare("UPDATE outreach_messages SET status = 'sent' WHERE id = 'm1'").run()).toThrow(/sent|forbidden|abort/i);
  });
});
