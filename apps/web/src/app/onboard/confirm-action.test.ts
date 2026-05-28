import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { existsSync, unlinkSync } from "node:fs";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { openDb, closeDb } from "@worthyfit/db";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { confirmAsset } from "./confirm-action.js";

let dbPath: string;

beforeEach(() => {
  dbPath = join(tmpdir(), `web-confirm-${Date.now()}-${Math.random()}.db`);
  process.env.DATABASE_URL = `file:${dbPath}`;
  migrate(openDb({ path: dbPath }), { migrationsFolder: "../../packages/db/drizzle" });
  const db = openDb({ path: dbPath });
  const now = new Date().toISOString();
  db.$client.prepare("INSERT INTO users (id, created_at) VALUES ('u1', ?)").run(now);
  db.$client.prepare(`
    INSERT INTO career_profiles (id, user_id, profile_version, raw_resume_text, parsed_json,
                                 parser_prompt_version, parser_model, parser_cost_usd, created_at, updated_at)
    VALUES ('p1','u1',1,'','{}','v1','fixture-v1',0, ?, ?)
  `).run(now, now);
  db.$client.prepare(`
    INSERT INTO profile_assets (id, profile_id, kind, title, body, normalized_tags, user_confirmed_at, created_at)
    VALUES ('a1','p1','proof_point','Old title','Old body','[]',NULL, ?)
  `).run(now);
});

afterEach(() => {
  closeDb();
  if (existsSync(dbPath)) unlinkSync(dbPath);
});

describe("confirmAsset", () => {
  it("sets user_confirmed_at and applies title/body edits in one transaction", async () => {
    await confirmAsset({ asset_id: "a1", title: "New title", body: "New body" });
    const row = openDb({ path: dbPath }).$client
      .prepare("SELECT title, body, user_confirmed_at FROM profile_assets WHERE id='a1'")
      .get() as { title: string; body: string; user_confirmed_at: string | null };
    expect(row.title).toBe("New title");
    expect(row.body).toBe("New body");
    expect(row.user_confirmed_at).toBeTruthy();
  });

  it("confirms without edits when no fields supplied", async () => {
    await confirmAsset({ asset_id: "a1" });
    const row = openDb({ path: dbPath }).$client
      .prepare("SELECT title, body, user_confirmed_at FROM profile_assets WHERE id='a1'")
      .get() as { title: string; body: string; user_confirmed_at: string | null };
    expect(row.title).toBe("Old title");
    expect(row.body).toBe("Old body");
    expect(row.user_confirmed_at).toBeTruthy();
  });
});
