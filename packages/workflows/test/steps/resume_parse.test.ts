import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { randomUUID, createHash } from "node:crypto";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { existsSync, unlinkSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { openDb, closeDb, recordFileAsset } from "@worthyfit/db";
import { FixtureProvider, Router } from "@worthyfit/ai";
import { StepRegistry, runStepInline, resumeParseStep } from "../../src/index.js";
import { writeResumeParseFixture } from "../_fixtures/resume_parse_fixture.js";

let dbPath: string;
let fixDir: string;
let storageDir: string;

beforeEach(() => {
  dbPath = join(tmpdir(), `wf-rp-${Date.now()}-${Math.random()}.db`);
  fixDir = join(tmpdir(), `wf-rp-fix-${Date.now()}-${Math.random()}`);
  storageDir = join(tmpdir(), `wf-rp-storage-${Date.now()}-${Math.random()}`);
  process.env.DATABASE_URL = `file:${dbPath}`;
  mkdirSync(storageDir, { recursive: true });
  migrate(openDb({ path: dbPath }), { migrationsFolder: "../db/drizzle" });
});

afterEach(() => {
  closeDb();
  if (existsSync(dbPath)) unlinkSync(dbPath);
  rmSync(fixDir, { recursive: true, force: true });
  rmSync(storageDir, { recursive: true, force: true });
});

async function makeFileAsset(text: string) {
  const sha = createHash("sha256").update(text).digest("hex");
  const path = join(storageDir, `${sha}.txt`);
  writeFileSync(path, text, "utf-8");
  const r = await recordFileAsset({
    kind: "resume_pdf",
    sha256: sha,
    storage_path: path,
    bytes_size: Buffer.byteLength(text, "utf-8"),
  });
  return { file_asset_id: r.id, sha256: sha };
}

function buildRouter(): Router {
  return new Router({
    providers: { fixture: new FixtureProvider({ rootDir: fixDir }) },
    tierBinding: { cheap: "fixture", strong: "fixture" },
    mode: "fixture",
  });
}

describe("resume.parse step", () => {
  it("parses resume text into CareerAssetProfile and writes career_profiles row", async () => {
    const { file_asset_id, sha256 } = await makeFileAsset("Alice Engineer\n5 years TS");
    writeResumeParseFixture(fixDir, sha256);

    openDb({ path: dbPath }).$client
      .prepare("INSERT INTO users (id, created_at) VALUES (?, ?)")
      .run("user-1", new Date().toISOString());

    const registry = new StepRegistry();
    registry.register(resumeParseStep({ router: buildRouter() }));

    const r = await runStepInline(registry, {
      kind: "resume.parse",
      input: { profile_id: "prof-1", user_id: "user-1", file_asset_id },
      request_id: randomUUID(),
    });

    expect((r.output as { profile_id: string }).profile_id).toBe("prof-1");
    const row = openDb({ path: dbPath }).$client
      .prepare("SELECT user_id, profile_version, parser_prompt_version FROM career_profiles WHERE id = ?")
      .get("prof-1") as { user_id: string; profile_version: number; parser_prompt_version: string };
    expect(row.user_id).toBe("user-1");
    expect(row.profile_version).toBe(1);
    expect(row.parser_prompt_version).toBe("v1");
  });

  it("idempotency on (profile_id, file_asset_id) — second invocation is cache hit", async () => {
    const { file_asset_id, sha256 } = await makeFileAsset("same content");
    writeResumeParseFixture(fixDir, sha256);
    openDb({ path: dbPath }).$client
      .prepare("INSERT INTO users (id, created_at) VALUES (?, ?)")
      .run("user-2", new Date().toISOString());

    const registry = new StepRegistry();
    registry.register(resumeParseStep({ router: buildRouter() }));

    const first = await runStepInline(registry, {
      kind: "resume.parse",
      input: { profile_id: "prof-2", user_id: "user-2", file_asset_id },
      request_id: randomUUID(),
    });
    const second = await runStepInline(registry, {
      kind: "resume.parse",
      input: { profile_id: "prof-2", user_id: "user-2", file_asset_id },
      request_id: randomUUID(),
    });

    expect(first.from_cache).toBe(false);
    expect(second.from_cache).toBe(true);
  });

  it("enqueues resume.normalize on success carrying profile_id + request_id, and is itself idempotent", async () => {
    const resumeText = "Alice Engineer — Postgres + TypeScript. Talk at PgConf 2024.";
    const { file_asset_id, sha256 } = await makeFileAsset(resumeText);
    writeResumeParseFixture(fixDir, sha256);

    openDb({ path: dbPath }).$client
      .prepare("INSERT INTO users (id, created_at) VALUES (?, ?)")
      .run("user-norm", new Date().toISOString());

    const registry = new StepRegistry();
    registry.register(resumeParseStep({ router: buildRouter() }));

    const requestId = randomUUID();
    await runStepInline(registry, {
      kind: "resume.parse",
      input: { profile_id: "prof-norm", user_id: "user-norm", file_asset_id },
      request_id: requestId,
    });

    // 1. Exactly one resume.normalize job was enqueued, carrying profile_id + request_id.
    const jobs = openDb({ path: dbPath }).$client
      .prepare("SELECT kind, input_json, request_id, idempotency_key FROM jobs WHERE kind = 'resume.normalize'")
      .all() as Array<{ kind: string; input_json: string; request_id: string; idempotency_key: string }>;
    expect(jobs.length).toBe(1);
    const job = jobs[0]!;
    const enqueuedInput = JSON.parse(job.input_json);
    expect(enqueuedInput.profile_id).toBe("prof-norm");
    expect(job.request_id).toBe(requestId);
    // Spec §4.2 key shape: resume.normalize:{profile_id}:{parsed_json_hash}
    expect(job.idempotency_key).toMatch(/^resume\.normalize:prof-norm:[0-9a-f]{64}$/);

    // 2. Re-running resume.parse with the same input must NOT duplicate the
    //    normalize enqueue. Plan-2's step_results cache short-circuits the
    //    handler; even if a future refactor moves the chain outside the cache,
    //    enqueueJob uses INSERT OR IGNORE on idempotency_key.
    await runStepInline(registry, {
      kind: "resume.parse",
      input: { profile_id: "prof-norm", user_id: "user-norm", file_asset_id },
      request_id: randomUUID(),
    });
    const jobsAfter = openDb({ path: dbPath }).$client
      .prepare("SELECT id FROM jobs WHERE kind = 'resume.normalize'").all();
    expect(jobsAfter.length).toBe(1);
  });
});
