import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { randomUUID, createHash } from "node:crypto";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { existsSync, unlinkSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { openDb, closeDb } from "@worthyfit/db";
import { FixtureProvider, Router } from "@worthyfit/ai";
import { StepRegistry, runStepInline, roleParseStep } from "../../src/index.js";

let dbPath: string;
let fixDir: string;
beforeEach(() => {
  dbPath = join(tmpdir(), `wf-rp2-${Date.now()}-${Math.random()}.db`);
  fixDir = join(tmpdir(), `wf-rp2-fix-${Date.now()}-${Math.random()}`);
  process.env.DATABASE_URL = `file:${dbPath}`;
  mkdirSync(fixDir, { recursive: true });
  migrate(openDb({ path: dbPath }), { migrationsFolder: "../db/drizzle" });
});
afterEach(() => {
  closeDb();
  if (existsSync(dbPath)) unlinkSync(dbPath);
  rmSync(fixDir, { recursive: true, force: true });
});

function seedRole(id: string, jd: string) {
  openDb({ path: dbPath }).$client
    .prepare("INSERT INTO companies (id, name) VALUES (?, ?)")
    .run("co", "Co");
  openDb({ path: dbPath }).$client
    .prepare("INSERT INTO roles (id, company_id, title, jd_text, source) VALUES (?, ?, ?, ?, 'seed')")
    .run(id, "co", "Title", jd);
}

function writeFixture(jd: string) {
  const hash = createHash("sha256").update(jd).digest("hex");
  writeFileSync(join(fixDir, `role.parse__${hash}.json`), JSON.stringify({
    output: {
      required_skills: ["typescript", "postgres"],
      nice_to_have: ["redis"],
      seniority: "senior",
      remote_policy: "remote",
      visa_sponsorship: "unknown",
      location: null,
      responsibilities_summary: "Build and ship features.",
      signal_tokens: ["postgres", "remote"],
    },
    tokens_in: 200,
    tokens_out: 80,
  }));
}

function buildRouter() {
  return new Router({
    providers: { fixture: new FixtureProvider({ rootDir: fixDir }) },
    tierBinding: { cheap: "fixture", strong: "fixture" },
    mode: "fixture",
  });
}

describe("role.parse step", () => {
  it("parses jd_text into jd_parsed_json and writes it back", async () => {
    const jd = "We need TypeScript and Postgres. Remote ok.";
    seedRole("r1", jd);
    writeFixture(jd);

    const registry = new StepRegistry();
    registry.register(roleParseStep({ router: buildRouter() }));

    await runStepInline(registry, {
      kind: "role.parse",
      input: { role_id: "r1" },
      request_id: randomUUID(),
    });

    const row = openDb({ path: dbPath }).$client
      .prepare("SELECT jd_parsed_json FROM roles WHERE id = ?")
      .get("r1") as { jd_parsed_json: string };
    const parsed = JSON.parse(row.jd_parsed_json);
    expect(parsed.required_skills).toContain("typescript");
    expect(parsed.remote_policy).toBe("remote");
  });
});
