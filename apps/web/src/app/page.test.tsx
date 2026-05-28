import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { existsSync, unlinkSync } from "node:fs";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { openDb, closeDb } from "@worthyfit/db";

const { redirectMock } = vi.hoisted(() => ({
  redirectMock: vi.fn((url: string) => {
    // next/navigation.redirect throws to halt rendering; mirror that.
    throw new Error(`__REDIRECT__:${url}`);
  }),
}));
vi.mock("next/navigation", () => ({ redirect: redirectMock }));

import Home from "./page.js";

let dbPath: string;

beforeEach(() => {
  dbPath = join(tmpdir(), `web-home-${Date.now()}-${Math.random()}.db`);
  process.env.DATABASE_URL = `file:${dbPath}`;
  migrate(openDb({ path: dbPath }), { migrationsFolder: "../../packages/db/drizzle" });
  redirectMock.mockClear();
});

afterEach(() => {
  closeDb();
  if (existsSync(dbPath)) unlinkSync(dbPath);
});

describe("/ redirect", () => {
  it("redirects to /onboard when no career_profile (version > 0) exists", async () => {
    await expect(Home()).rejects.toThrow("__REDIRECT__:/onboard");
    expect(redirectMock).toHaveBeenCalledWith("/onboard");
  });

  it("treats a v0 pending profile as 'no profile' and still goes to /onboard", async () => {
    const db = openDb({ path: dbPath });
    const now = new Date().toISOString();
    db.$client.prepare("INSERT INTO users (id, created_at) VALUES ('default-user-v0', ?)").run(now);
    db.$client.prepare(`
      INSERT INTO career_profiles (id, user_id, profile_version, raw_resume_text, parsed_json,
                                   parser_prompt_version, parser_model, parser_cost_usd, created_at, updated_at)
      VALUES ('p1','default-user-v0',0,'','{}','','pending',0, ?, ?)
    `).run(now, now);
    await expect(Home()).rejects.toThrow("__REDIRECT__:/onboard");
  });

  it("redirects to /feed when a parsed career_profile (version > 0) exists", async () => {
    const db = openDb({ path: dbPath });
    const now = new Date().toISOString();
    db.$client.prepare("INSERT INTO users (id, created_at) VALUES ('default-user-v0', ?)").run(now);
    db.$client.prepare(`
      INSERT INTO career_profiles (id, user_id, profile_version, raw_resume_text, parsed_json,
                                   parser_prompt_version, parser_model, parser_cost_usd, created_at, updated_at)
      VALUES ('p2','default-user-v0',1,'r','{}','v1','fixture-v1',0, ?, ?)
    `).run(now, now);
    await expect(Home()).rejects.toThrow("__REDIRECT__:/feed");
  });
});
