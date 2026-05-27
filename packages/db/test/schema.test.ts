import { describe, it, expect, afterEach } from "vitest";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { existsSync, unlinkSync } from "node:fs";
import { openDb, closeDb } from "../src/client.js";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";

const fresh = () => join(tmpdir(), `wf-schema-test-${Date.now()}-${Math.random()}.db`);

const expectedTables = [
  "users",
  "career_profiles",
  "profile_assets",
  "file_assets",
  "companies",
  "founders",
  "roles",
  "opportunities",
  "opportunity_scores",
  "theses",
  "connection_targets",
  "outreach_messages",
  "application_packages",
  "pipeline_events",
  "jobs",
  "audit_logs",
  "ai_invocations",
  "runtime_flags",
];

describe("schema", () => {
  let path: string;
  afterEach(() => {
    closeDb();
    if (path && existsSync(path)) unlinkSync(path);
  });

  it("applying migrations yields every spec-required table", () => {
    path = fresh();
    const db = openDb({ path });
    migrate(db, { migrationsFolder: "./drizzle" });
    const rows = db.$client
      .prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")
      .all() as Array<{ name: string }>;
    const names = rows.map((r) => r.name).filter((n) => !n.startsWith("__"));
    for (const t of expectedTables) {
      expect(names, `missing table ${t}`).toContain(t);
    }
  });

  it("outreach_messages.status CHECK excludes 'sent'", () => {
    path = fresh();
    const db = openDb({ path });
    migrate(db, { migrationsFolder: "./drizzle" });
    const tableSql = (
      db.$client
        .prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='outreach_messages'")
        .get() as { sql: string }
    ).sql;
    // The CHECK constraint should mention draft/approved/discarded but not 'sent'
    expect(tableSql).not.toMatch(/'sent'/);
    expect(tableSql).toMatch(/'draft'/);
  });
});
