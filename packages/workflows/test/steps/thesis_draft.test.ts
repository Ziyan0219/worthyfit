import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { randomUUID, createHash } from "node:crypto";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { existsSync, unlinkSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { openDb, closeDb } from "@worthyfit/db";
import { FixtureProvider, Router } from "@worthyfit/ai";
import { StepRegistry, runStepInline, thesisDraftStep } from "../../src/index.js";
import { buildThesisDraftPrompt, THESIS_DRAFT_PROMPT_VERSION } from "../../src/prompts/thesis_draft.js";

let dbPath: string;
let fixDir: string;

beforeEach(() => {
  dbPath = join(tmpdir(), `wf-th-${Date.now()}-${Math.random()}.db`);
  fixDir = join(tmpdir(), `wf-th-fix-${Date.now()}-${Math.random()}`);
  process.env.DATABASE_URL = `file:${dbPath}`;
  mkdirSync(fixDir, { recursive: true });
  migrate(openDb({ path: dbPath }), { migrationsFolder: "../db/drizzle" });
});
afterEach(() => {
  closeDb();
  if (existsSync(dbPath)) unlinkSync(dbPath);
  rmSync(fixDir, { recursive: true, force: true });
});

function seedOppWithStrongEvidence(companyEvidence: string[]) {
  const db = openDb({ path: dbPath });
  const now = new Date().toISOString();
  db.$client.prepare("INSERT INTO users (id, created_at) VALUES ('u1', ?)").run(now);
  db.$client.prepare("INSERT INTO companies (id, name, future_score_cache_json) VALUES ('co1','Anchor',?)").run(JSON.stringify({
    rubric_version: "v0.1.0", score_100: 100, raw_json: {
      market: { score: 3, evidence: companyEvidence, confidence: 0.8, missing_info: [] },
      team: { score: 3, evidence: ["senior team"], confidence: 0.8, missing_info: [] },
      business_model: { score: 3, evidence: ["platform"], confidence: 0.7, missing_info: [] },
      technical_advancement: { score: 3, evidence: ["intl leader"], confidence: 0.7, missing_info: [] },
      cash_flow: { score: 3, evidence: ["compounding"], confidence: 0.7, missing_info: [] },
    },
    evidence: companyEvidence, confidence: 0.75, missing_info: [],
    prompt_version: "v1", model: "fixture-v1", computed_at: now, ttl_until: now,
  }));
  db.$client.prepare(`
    INSERT INTO roles (id, company_id, title, jd_text, jd_parsed_json, source)
    VALUES ('r1','co1','SWE','build', ?, 'seed')
  `).run(JSON.stringify({
    required_skills: ["typescript", "postgres"], nice_to_have: [], seniority: "senior",
    remote_policy: "remote", visa_sponsorship: "unknown", location: null,
    responsibilities_summary: "build a postgres-backed API", signal_tokens: ["postgres"],
  }));
  db.$client.prepare(`
    INSERT INTO opportunities (id, user_id, role_id, decision_status, pipeline_stage,
                               effort_recommendation, created_at, updated_at)
    VALUES ('opp1','u1','r1','feed','not_started','deep_apply', ?, ?)
  `).run(now, now);
  return "opp1";
}

function makeRouter() {
  return new Router({
    providers: { fixture: new FixtureProvider({ rootDir: fixDir }) },
    tierBinding: { cheap: "fixture", strong: "fixture" },
    mode: "fixture",
  });
}

describe("thesis.draft step", () => {
  it("writes a theses row with 3 sections and cites cached evidence", async () => {
    const evidence = "TAM > $1T per public filings";
    const oppId = seedOppWithStrongEvidence([evidence]);

    const prompt = buildThesisDraftPrompt({
      company_name: "Anchor",
      role_title: "SWE",
      jd_summary: "build a postgres-backed API",
      company_evidence: [evidence],
      founder_evidence: [],
      role_signal_tokens: ["postgres"],
      effort_recommendation: "deep_apply",
    });
    const hash = createHash("sha256").update(prompt).digest("hex");
    writeFileSync(join(fixDir, `thesis.draft__${hash}.json`), JSON.stringify({
      output: {
        why_worthy: `Anchor's company-future story is anchored by ${evidence}; the postgres role matches stated proof points.`,
        risks: "Strong companies hire selectively — expect a long loop.",
        effort_reasoning: "deep_apply because both Xinrong and roleFit are high-confidence with cited evidence.",
      },
      tokens_in: 600, tokens_out: 240,
    }));

    const registry = new StepRegistry();
    registry.register(thesisDraftStep({ router: makeRouter() }));

    await runStepInline(registry, {
      kind: "thesis.draft", input: { opportunity_id: oppId }, request_id: randomUUID(),
    });

    const t = openDb({ path: dbPath }).$client
      .prepare("SELECT sections_json, prompt_version FROM theses WHERE opportunity_id = ?")
      .get(oppId) as { sections_json: string; prompt_version: string } | undefined;
    expect(t).toBeTruthy();
    const sections = JSON.parse(t!.sections_json);
    expect(sections.why_worthy).toContain(evidence);
    expect(sections.risks).toBeTruthy();
    expect(sections.effort_reasoning).toBeTruthy();
    expect(t!.prompt_version).toBe(THESIS_DRAFT_PROMPT_VERSION);
  });

  it("fails closed when the strong cache has no evidence (writes no theses row)", async () => {
    const oppId = seedOppWithStrongEvidence([]);
    // Overwrite the strong cache so top-level evidence is empty.
    openDb({ path: dbPath }).$client
      .prepare("UPDATE companies SET future_score_cache_json = ? WHERE id='co1'")
      .run(JSON.stringify({
        rubric_version: "v0.1.0", score_100: 0, raw_json: null,
        evidence: [], confidence: 0, missing_info: ["no_evidence"],
        prompt_version: "v1", model: "fixture-v1", computed_at: "", ttl_until: "",
      }));

    const registry = new StepRegistry();
    registry.register(thesisDraftStep({ router: makeRouter() }));

    await expect(runStepInline(registry, {
      kind: "thesis.draft", input: { opportunity_id: oppId }, request_id: randomUUID(),
    })).rejects.toThrow(/missing.*evidence|insufficient/i);

    const row = openDb({ path: dbPath }).$client
      .prepare("SELECT id FROM theses WHERE opportunity_id = ?").get(oppId);
    expect(row).toBeUndefined();
  });
});
