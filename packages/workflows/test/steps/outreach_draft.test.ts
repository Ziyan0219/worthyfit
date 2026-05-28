import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { randomUUID, createHash } from "node:crypto";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { existsSync, unlinkSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { openDb, closeDb } from "@worthyfit/db";
import { FixtureProvider, Router } from "@worthyfit/ai";
import { StepRegistry, runStepInline, outreachDraftStep } from "../../src/index.js";
import { buildOutreachDraftPrompt, OUTREACH_DRAFT_PROMPT_VERSION } from "../../src/prompts/outreach_draft.js";

let dbPath: string;
let fixDir: string;
beforeEach(() => {
  dbPath = join(tmpdir(), `wf-od-${Date.now()}-${Math.random()}.db`);
  fixDir = join(tmpdir(), `wf-od-fix-${Date.now()}-${Math.random()}`);
  process.env.DATABASE_URL = `file:${dbPath}`;
  mkdirSync(fixDir, { recursive: true });
  migrate(openDb({ path: dbPath }), { migrationsFolder: "../db/drizzle" });
});
afterEach(() => {
  closeDb();
  if (existsSync(dbPath)) unlinkSync(dbPath);
  rmSync(fixDir, { recursive: true, force: true });
});

function seedTarget(proofPoints: string[]) {
  const db = openDb({ path: dbPath });
  const now = new Date().toISOString();
  db.$client.prepare("INSERT INTO users (id, created_at) VALUES ('u1', ?)").run(now);
  db.$client.prepare(`
    INSERT INTO career_profiles (id, user_id, profile_version, raw_resume_text, parsed_json,
                                 parser_prompt_version, parser_model, parser_cost_usd, created_at, updated_at)
    VALUES ('pr1','u1',1,'',?, 'v1','fixture-v1', 0, ?, ?)
  `).run(JSON.stringify({
    identity: { full_name: "Alice", email: { value: "a@b.c", sensitive: true }, phone: { value: "0", sensitive: true }, address: { value: "X", sensitive: true }, links: [] },
    summary: "Backend engineer with Postgres + TypeScript.",
    projects: [], experiences: [],
    proof_points: proofPoints,
    skills: ["typescript", "postgres"],
    preferences: { remote_only: true, locations: [] },
    constraints: { visa_required: false },
  }), now, now);
  db.$client.prepare("INSERT INTO companies (id, name) VALUES ('co1','Anchor')").run();
  db.$client.prepare("INSERT INTO roles (id, company_id, title, jd_text, source) VALUES ('r1','co1','SWE','build','seed')").run();
  db.$client.prepare(`
    INSERT INTO opportunities (id, user_id, role_id, decision_status, pipeline_stage, effort_recommendation, created_at, updated_at)
    VALUES ('opp1','u1','r1','feed','not_started','deep_apply', ?, ?)
  `).run(now, now);
  db.$client.prepare(`
    INSERT INTO connection_targets (id, opportunity_id, company_id, name, role_title, channel,
                                    source_url, relevance_reason, confidence, prompt_version, model, cost_usd, created_at)
    VALUES ('tg1','opp1','co1','Bob CTO','CTO','linkedin','https://l/bob','founder',0.5,'rule-v1','rule-v1',0, ?)
  `).run(now);
}

function makeRouter() {
  return new Router({
    providers: { fixture: new FixtureProvider({ rootDir: fixDir }) },
    tierBinding: { cheap: "fixture", strong: "fixture" },
    mode: "fixture",
  });
}

function writeFixture(opts: { kind: "cold_email" | "linkedin_note" | "follow_up"; output: unknown; proofPoints: string[] }) {
  const prompt = buildOutreachDraftPrompt({
    kind: opts.kind,
    target_name: "Bob CTO",
    target_role: "CTO",
    company_name: "Anchor",
    role_title: "SWE",
    profile_summary: "Backend engineer with Postgres + TypeScript.",
    profile_proof_points: opts.proofPoints,
  });
  const hash = createHash("sha256").update(prompt).digest("hex");
  writeFileSync(join(fixDir, `outreach.draft__${hash}.json`), JSON.stringify({
    output: opts.output, tokens_in: 300, tokens_out: 120,
  }));
}

describe("outreach.draft step", () => {
  it("writes one outreach_messages row with status='draft' citing only known proof points", async () => {
    seedTarget(["talk at PgConf 2024", "OSS Postgres extension"]);
    writeFixture({
      kind: "cold_email",
      proofPoints: ["talk at PgConf 2024", "OSS Postgres extension"],
      output: {
        subject: "Re: SWE — Postgres-backed work at Anchor",
        body: "Hi Bob — saw the SWE role. Most relevant: my PgConf 2024 talk and the OSS Postgres extension I maintain. Happy to share details.",
      },
    });

    const registry = new StepRegistry();
    registry.register(outreachDraftStep({ router: makeRouter() }));
    await runStepInline(registry, {
      kind: "outreach.draft",
      input: { target_id: "tg1", kind: "cold_email", opportunity_id: "opp1", profile_id: "pr1" },
      request_id: randomUUID(),
    });

    const rows = openDb({ path: dbPath }).$client
      .prepare("SELECT subject, body, status, kind, prompt_version FROM outreach_messages WHERE target_id='tg1'")
      .all() as Array<{ subject: string; body: string; status: string; kind: string; prompt_version: string }>;
    expect(rows.length).toBe(1);
    const row = rows[0]!;
    expect(row.status).toBe("draft");
    expect(row.kind).toBe("cold_email");
    expect(row.prompt_version).toBe(OUTREACH_DRAFT_PROMPT_VERSION);
    expect(row.body).toContain("PgConf 2024");
    expect(row.body.toLowerCase()).not.toContain("quantum");
  });

  it("fails closed when profile.proof_points is empty (writes no row)", async () => {
    seedTarget([]);
    const registry = new StepRegistry();
    registry.register(outreachDraftStep({ router: makeRouter() }));
    await expect(runStepInline(registry, {
      kind: "outreach.draft",
      input: { target_id: "tg1", kind: "cold_email", opportunity_id: "opp1", profile_id: "pr1" },
      request_id: randomUUID(),
    })).rejects.toThrow(/missing.*evidence|insufficient/i);
    const rows = openDb({ path: dbPath }).$client.prepare("SELECT id FROM outreach_messages").all();
    expect(rows.length).toBe(0);
  });

  it("fails closed when the model returns { insufficient_evidence: true }", async () => {
    seedTarget(["talk at PgConf 2024"]);
    writeFixture({
      kind: "linkedin_note",
      proofPoints: ["talk at PgConf 2024"],
      output: { insufficient_evidence: true },
    });
    const registry = new StepRegistry();
    registry.register(outreachDraftStep({ router: makeRouter() }));
    await expect(runStepInline(registry, {
      kind: "outreach.draft",
      input: { target_id: "tg1", kind: "linkedin_note", opportunity_id: "opp1", profile_id: "pr1" },
      request_id: randomUUID(),
    })).rejects.toThrow(/missing.*evidence|insufficient/i);
  });

  it("the DB trigger from T0a refuses an attempt to write status='sent' directly", () => {
    seedTarget(["talk at PgConf 2024"]);
    const db = openDb({ path: dbPath });
    const now = new Date().toISOString();
    // First insert a valid draft so we have a row to mutate.
    db.$client.prepare(`
      INSERT INTO outreach_messages (id, opportunity_id, target_id, kind, subject, body, status, prompt_version, model, cost_usd, created_at)
      VALUES ('m1','opp1','tg1','cold_email','s','b','draft','v','m',0, ?)
    `).run(now);
    expect(() => db.$client.prepare("UPDATE outreach_messages SET status='sent' WHERE id='m1'").run()).toThrow(/sent|forbidden|abort/i);
  });
});
