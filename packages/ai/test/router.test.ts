import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { existsSync, unlinkSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { openDb, closeDb } from "@worthyfit/db";
import { Router } from "../src/router.js";
import { FixtureProvider } from "../src/providers/fixture.js";

let dbPath: string;
let fixDir: string;

beforeEach(() => {
  dbPath = join(tmpdir(), `wf-router-${Date.now()}-${Math.random()}.db`);
  fixDir = join(tmpdir(), `wf-router-fix-${Date.now()}-${Math.random()}`);
  mkdirSync(fixDir, { recursive: true });
  process.env.DATABASE_URL = `file:${dbPath}`;
  migrate(openDb({ path: dbPath }), {
    migrationsFolder: "../db/drizzle",
  });
  writeFileSync(
    join(fixDir, "resume.parse__h1.json"),
    JSON.stringify({ output: { parsed: true }, tokens_in: 10, tokens_out: 4 }),
  );
});

afterEach(() => {
  closeDb();
  if (existsSync(dbPath)) unlinkSync(dbPath);
  rmSync(fixDir, { recursive: true, force: true });
});

const identity = {
  full_name: "Alice",
  email: { value: "alice@example.com", sensitive: true },
  phone: { value: "+1 555 0100", sensitive: true },
  address: { value: "Pittsburgh, PA", sensitive: true },
  links: [],
};

describe("Router", () => {
  it("routes cheap tier to fixture provider, writes ai_invocations row", async () => {
    const router = new Router({
      providers: { fixture: new FixtureProvider({ rootDir: fixDir }) },
      tierBinding: { cheap: "fixture", strong: "fixture" },
      mode: "fixture",
    });
    const reqId = randomUUID();
    const r = await router.invoke({
      purpose: "resume.parse",
      tier: "cheap",
      prompt_version: "v1",
      prompt: "resume content",
      input_hash: "h1",
      request_id: reqId,
      bypass_for_resume_parse: true,
      identity,
    });
    expect(r.output).toEqual({ parsed: true });
    const rows = openDb({ path: dbPath }).$client
      .prepare("SELECT * FROM ai_invocations WHERE request_id = ?")
      .all(reqId);
    expect(rows.length).toBe(1);
  });

  it("PII guard blocks downstream prompt with raw email; writes pii_leak_blocked row", async () => {
    const router = new Router({
      providers: { fixture: new FixtureProvider({ rootDir: fixDir }) },
      tierBinding: { cheap: "fixture", strong: "fixture" },
      mode: "fixture",
    });
    const reqId = randomUUID();
    await expect(
      router.invoke({
        purpose: "outreach.draft",
        tier: "cheap",
        prompt_version: "v1",
        prompt: "Email alice@example.com",
        input_hash: "x",
        request_id: reqId,
        bypass_for_resume_parse: false,
        identity,
      }),
    ).rejects.toThrowError(/pii_leak_blocked/);
    const row = openDb({ path: dbPath }).$client
      .prepare("SELECT status FROM ai_invocations WHERE request_id = ?")
      .get(reqId) as { status: string };
    expect(row.status).toBe("pii_leak_blocked");
  });
});
