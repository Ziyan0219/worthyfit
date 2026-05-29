import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { existsSync, unlinkSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { openDb, closeDb } from "@worthyfit/db";
import { createRouterFromEnv, resolveFixtureDir } from "../src/router_factory.js";

let dbPath: string;
let fixDir: string;

beforeEach(() => {
  dbPath = join(tmpdir(), `wf-rf-${Date.now()}-${Math.random()}.db`);
  fixDir = join(tmpdir(), `wf-rf-fix-${Date.now()}-${Math.random()}`);
  mkdirSync(fixDir, { recursive: true });
  process.env.DATABASE_URL = `file:${dbPath}`;
  process.env.WORTHYFIT_LLM_MODE = "fixture";
  process.env.CHEAP_PROVIDER = "fixture";
  process.env.STRONG_PROVIDER = "fixture";
  process.env.WORTHYFIT_FIXTURE_DIR = fixDir;
  migrate(openDb({ path: dbPath }), { migrationsFolder: "../db/drizzle" });
  writeFileSync(
    join(fixDir, "x__h1.json"),
    JSON.stringify({ output: { ok: 1 }, tokens_in: 1, tokens_out: 1 }),
  );
});

afterEach(() => {
  closeDb();
  if (existsSync(dbPath)) unlinkSync(dbPath);
  rmSync(fixDir, { recursive: true, force: true });
});

describe("createRouterFromEnv", () => {
  it("resolves the default fixture directory from both repo root and apps/web cwd", () => {
    delete process.env.WORTHYFIT_FIXTURE_DIR;
    const repoRoot = join(process.cwd(), "../..");
    const webCwd = join(repoRoot, "apps/web");
    expect(resolveFixtureDir(repoRoot).endsWith(join("packages", "ai", "fixtures"))).toBe(true);
    expect(resolveFixtureDir(webCwd).endsWith(join("packages", "ai", "fixtures"))).toBe(true);
  });

  it("builds a router that resolves fixture mode end-to-end", async () => {
    const router = createRouterFromEnv();
    const result = await router.invoke({
      purpose: "x",
      tier: "cheap",
      prompt_version: "v1",
      prompt: "hi",
      input_hash: "h1",
      request_id: randomUUID(),
      identity: {
        full_name: "A",
        email: { value: "a@b.c", sensitive: true },
        phone: { value: "0", sensitive: true },
        address: { value: "X", sensitive: true },
        links: [],
      },
      bypass_for_resume_parse: false,
    });
    expect(result.output).toEqual({ ok: 1 });
    expect(result.provider).toBe("fixture");
  });
});
