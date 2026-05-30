import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { randomUUID, createHash } from "node:crypto";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { existsSync, unlinkSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { openDb, closeDb } from "@worthyfit/db";
import { FixtureProvider, Router } from "@worthyfit/ai";
import { StepRegistry, runStepInline, opportunityScoreStep } from "../../src/index.js";
import { buildRoleFitSemanticPrompt } from "../../src/prompts/role_fit_semantic.js";
import { buildRiskFlagPrompt } from "../../src/prompts/risk_flag.js";

let dbPath: string;
let fixDir: string;
beforeEach(() => {
  dbPath = join(tmpdir(), `wf-os-${Date.now()}-${Math.random()}.db`);
  fixDir = join(tmpdir(), `wf-os-fix-${Date.now()}-${Math.random()}`);
  process.env.DATABASE_URL = `file:${dbPath}`;
  mkdirSync(fixDir, { recursive: true });
  migrate(openDb({ path: dbPath }), { migrationsFolder: "../db/drizzle" });
});
afterEach(() => {
  closeDb();
  if (existsSync(dbPath)) unlinkSync(dbPath);
  rmSync(fixDir, { recursive: true, force: true });
});

function seedAll() {
  const db = openDb({ path: dbPath });
  const now = new Date().toISOString();
  db.$client.prepare("INSERT INTO users (id, created_at) VALUES ('u1', ?)").run(now);
  db.$client.prepare(`
    INSERT INTO companies (id, name, future_score_cache_json)
    VALUES ('co', 'Co', ?)
  `).run(JSON.stringify({
    rubric_version: "v0.1.0",
    score_100: 80,
    raw_json: {
      market: dim(3, "strong", "1T market"),
      team: dim(2, "medium", "strong team"),
      business_model: dim(3, "strong", "platform"),
      technical_advancement: dim(3, "strong", "leader"),
      cash_flow: dim(2, "medium", "profitable"),
    },
    evidence: ["1T market", "platform"],
    confidence: 0.76,
    missing_info: [],
    prompt_version: "v1", model: "fixture-v1",
    computed_at: now, ttl_until: now,
  }));
  db.$client.prepare(`
    INSERT INTO founders (id, company_id, name, quality_score_cache_json)
    VALUES ('fo', 'co', 'Alice', ?)
  `).run(JSON.stringify({
    rubric_version: "v0.1.0",
    score_100: 50,
    raw_json: {
      initiative: q(2),
      conceptual_thinking: q(2),
      influence: q(2),
      achievement_orientation: q(2),
      resilience: q(2),
    },
    evidence: ["evidence"], confidence: 0.7, missing_info: [],
    prompt_version: "v1", model: "fixture-v1",
    computed_at: now, ttl_until: now,
  }));
  db.$client.prepare(`
    INSERT INTO career_profiles (id, user_id, profile_version, raw_resume_text, parsed_json,
                                 parser_prompt_version, parser_model, parser_cost_usd, created_at, updated_at)
    VALUES ('pr1', 'u1', 1, 'raw', ?, 'v1', 'fixture-v1', 0, ?, ?)
  `).run(JSON.stringify({
    identity: {
      full_name: "Alice", email: { value: "a@b.c", sensitive: true },
      phone: { value: "0", sensitive: true }, address: { value: "X", sensitive: true }, links: [],
    },
    summary: "Backend engineer. Postgres + TypeScript.",
    projects: [], experiences: [],
    proof_points: ["talk at PgConf 2024"],
    skills: ["typescript", "postgres"],
    preferences: { remote_only: true, locations: ["Remote-US"] },
    constraints: { visa_required: false },
  }), now, now);
  db.$client.prepare(`
    INSERT INTO roles (id, company_id, title, jd_text, jd_parsed_json, seniority, remote_policy, source)
    VALUES ('ro', 'co', 'SWE', 'jd', ?, 'senior', 'remote', 'seed')
  `).run(JSON.stringify({
    required_skills: ["typescript", "postgres"],
    nice_to_have: [],
    seniority: "senior",
    remote_policy: "remote",
    visa_sponsorship: "unknown",
    location: null,
    responsibilities_summary: "Build features.",
    signal_tokens: ["postgres", "pgconf"],
  }));
}

function dim(score: 1 | 2 | 3, strength: "medium" | "strong", evidence: string) {
  return {
    score,
    effective_score: score,
    evidence: [evidence],
    confidence: 0.75,
    missing_info: [],
    evidence_quality: {
      source_type: "seed",
      strength,
      specificity: "company_specific",
      citation_url: null,
      notes: "seed demo evidence",
    },
    cap_reason: null,
    why_not_higher: "No verified public evidence.",
    why_not_lower: "Specific seed evidence supports this score.",
  };
}

function q(score: 1 | 2 | 3) {
  return {
    score,
    effective_score: score,
    evidence: ["founder evidence"],
    confidence: 0.7,
    missing_info: [],
    reason_higher_not_given: "limited public ceiling evidence",
    evidence_quality: {
      source_type: "seed",
      strength: "medium",
      specificity: "founder_specific",
      citation_url: null,
      notes: "seed demo evidence",
    },
    cap_reason: null,
    why_not_higher: "limited public ceiling evidence",
    why_not_lower: "Founder-specific seed evidence supports this score.",
  };
}

function writeFixtures(profile: { summary: string; skills: string[]; proof_points: string[] },
                      role: { summary: string; required: string[]; remote: string; visa: string }) {
  const fitPrompt = buildRoleFitSemanticPrompt({
    profile_summary: profile.summary,
    profile_skills: profile.skills,
    profile_proof_points: profile.proof_points,
    jd_summary: role.summary,
    jd_required_skills: role.required,
  });
  const fitHash = createHash("sha256").update(fitPrompt).digest("hex");
  writeFileSync(join(fixDir, `opportunity.score.fit__${fitHash}.json`), JSON.stringify({
    output: { score_100: 85, evidence: ["matches both required skills"], confidence: 0.8 },
    tokens_in: 200, tokens_out: 60,
  }));

  const riskPrompt = buildRiskFlagPrompt({
    jd_summary: role.summary,
    profile_constraints: { visa_required: false },
    profile_preferences: { remote_only: true },
    role_remote_policy: role.remote,
    role_visa_sponsorship: role.visa,
  });
  const riskHash = createHash("sha256").update(riskPrompt).digest("hex");
  writeFileSync(join(fixDir, `opportunity.score.risk__${riskHash}.json`), JSON.stringify({
    output: { score_100: 10, evidence: ["mild seniority match"], confidence: 0.7 },
    tokens_in: 150, tokens_out: 40,
  }));
}

describe("opportunity.score step", () => {
  it("writes opportunity_scores row + creates opportunity with effort_recommendation", async () => {
    seedAll();
    writeFixtures(
      { summary: "Backend engineer. Postgres + TypeScript.", skills: ["typescript", "postgres"], proof_points: ["talk at PgConf 2024"] },
      { summary: "Build features.", required: ["typescript", "postgres"], remote: "remote", visa: "unknown" },
    );

    const router = new Router({
      providers: { fixture: new FixtureProvider({ rootDir: fixDir }) },
      tierBinding: { cheap: "fixture", strong: "fixture" },
      mode: "fixture",
    });
    const registry = new StepRegistry();
    registry.register(opportunityScoreStep({ router }));

    const r = await runStepInline(registry, {
      kind: "opportunity.score",
      input: { user_id: "u1", role_id: "ro", profile_id: "pr1" },
      request_id: randomUUID(),
    });

    const out = r.output as { opportunity_id: string; effort_recommendation: string };
    expect(out.opportunity_id).toBeTruthy();
    expect(["deep_apply", "low_cost_apply", "watch", "skip"]).toContain(out.effort_recommendation);

    const opp = openDb({ path: dbPath }).$client
      .prepare("SELECT decision_status, effort_recommendation FROM opportunities WHERE id = ?")
      .get(out.opportunity_id) as { decision_status: string; effort_recommendation: string };
    expect(opp.decision_status).toBe("feed");

    const score = openDb({ path: dbPath }).$client
      .prepare("SELECT rubric_version, scoring_schema_version, final_score FROM opportunity_scores WHERE opportunity_id = ?")
      .get(out.opportunity_id) as { rubric_version: string; scoring_schema_version: string; final_score: number };
    expect(score.rubric_version).toBe("v0.1.0");
    expect(score.scoring_schema_version).toBe("v0.1.1-trust");
    expect(typeof score.final_score).toBe("number");
  });
});
