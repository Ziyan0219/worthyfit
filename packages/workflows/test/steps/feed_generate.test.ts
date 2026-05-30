import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { randomUUID, createHash } from "node:crypto";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { existsSync, unlinkSync, mkdirSync, writeFileSync, rmSync, readFileSync } from "node:fs";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { openDb, closeDb } from "@worthyfit/db";
import { FixtureProvider, Router } from "@worthyfit/ai";
import {
  StepRegistry, runStepInline,
  opportunityScoreStep, feedGenerateStep, roleSeedImportStep, roleParseStep,
  companyEnrichStrongStep, founderEnrichStrongStep, seedWarmupStep,
} from "../../src/index.js";
import { buildRoleFitSemanticPrompt } from "../../src/prompts/role_fit_semantic.js";
import { buildRiskFlagPrompt } from "../../src/prompts/risk_flag.js";
import { writeAllFixtures } from "../e2e/fixtures.js";

let dbPath: string;
let fixDir: string;

beforeEach(() => {
  dbPath = join(tmpdir(), `wf-fg-${Date.now()}-${Math.random()}.db`);
  fixDir = join(tmpdir(), `wf-fg-fix-${Date.now()}-${Math.random()}`);
  process.env.DATABASE_URL = `file:${dbPath}`;
  mkdirSync(fixDir, { recursive: true });
  migrate(openDb({ path: dbPath }), { migrationsFolder: "../db/drizzle" });
});
afterEach(() => {
  closeDb();
  if (existsSync(dbPath)) unlinkSync(dbPath);
  rmSync(fixDir, { recursive: true, force: true });
});

function makeCompanyCache(score100: number, marketScore: 1 | 2 | 3) {
  const strength = marketScore === 3 ? "strong" : marketScore === 2 ? "medium" : "weak";
  const dim = {
    score: marketScore,
    effective_score: marketScore,
    evidence: ["e"],
    confidence: 0.7,
    missing_info: [],
    evidence_quality: {
      source_type: "seed",
      strength,
      specificity: "company_specific",
      citation_url: null,
      notes: "seed demo evidence",
    },
    cap_reason: null,
    why_not_higher: "No verified public evidence attached.",
    why_not_lower: "Seed corpus contains dimension-specific evidence.",
  };
  return JSON.stringify({
    rubric_version: "v0.1.0",
    score_100: score100,
    raw_json: {
      market: dim,
      team: dim,
      business_model: dim,
      technical_advancement: dim,
      cash_flow: dim,
    },
    evidence: ["e"], confidence: 0.7, missing_info: [],
    prompt_version: "v1", model: "fixture-v1",
    computed_at: new Date().toISOString(), ttl_until: new Date().toISOString(),
  });
}

function makeFounderCache() {
  const q = {
    score: 2,
    effective_score: 2,
    evidence: ["founder evidence"],
    confidence: 0.7,
    missing_info: [],
    reason_higher_not_given: "limited public ceiling evidence",
    evidence_quality: {
      source_type: "seed",
      strength: "medium",
      specificity: "founder_specific",
      citation_url: null,
      notes: "seed demo founder evidence",
    },
    cap_reason: null,
    why_not_higher: "limited public ceiling evidence",
    why_not_lower: "Seed corpus contains founder-specific evidence.",
  };
  const now = new Date().toISOString();
  return JSON.stringify({
    rubric_version: "v0.1.0", score_100: 50,
    raw_json: {
      initiative: q,
      conceptual_thinking: q,
      influence: q,
      achievement_orientation: q,
      resilience: q,
    },
    evidence: ["x"], confidence: 0.7, missing_info: [],
    prompt_version: "v1", model: "fixture-v1",
    computed_at: now, ttl_until: now,
  });
}

function seedAll() {
  const db = openDb({ path: dbPath });
  const now = new Date().toISOString();
  db.$client.prepare("INSERT INTO users (id, created_at) VALUES ('u1', ?)").run(now);
  db.$client.prepare(`
    INSERT INTO career_profiles (id, user_id, profile_version, raw_resume_text, parsed_json,
                                 parser_prompt_version, parser_model, parser_cost_usd, created_at, updated_at)
    VALUES ('pr1', 'u1', 1, 'r', ?, 'v1', 'fixture-v1', 0, ?, ?)
  `).run(JSON.stringify({
    identity: {
      full_name: "Alice", email: { value: "a@b.c", sensitive: true },
      phone: { value: "0", sensitive: true }, address: { value: "X", sensitive: true }, links: [],
    },
    summary: "Backend engineer.",
    projects: [], experiences: [], proof_points: [],
    skills: ["typescript", "postgres"],
    preferences: { remote_only: true, locations: [] },
    constraints: { visa_required: false },
  }), now, now);

  // co-hi: sum=15, score_100=100 → high tier
  // co-mid: sum=10, score_100=50 → watch cap (xinrong_sum_lt_12)
  db.$client.prepare("INSERT INTO companies (id, name, future_score_cache_json) VALUES (?, ?, ?)")
    .run("co-hi", "Hi", makeCompanyCache(100, 3));
  db.$client.prepare("INSERT INTO companies (id, name, future_score_cache_json) VALUES (?, ?, ?)")
    .run("co-mid", "Mid", makeCompanyCache(50, 2));
  for (const cid of ["co-hi", "co-mid"]) {
    db.$client.prepare(`
      INSERT INTO founders (id, company_id, name, quality_score_cache_json)
      VALUES (?, ?, ?, ?)
    `).run(`fo-${cid}`, cid, `Founder ${cid}`, makeFounderCache());
  }

  const jdParsed = {
    required_skills: ["typescript", "postgres"],
    nice_to_have: [], seniority: "senior",
    remote_policy: "remote", visa_sponsorship: "unknown", location: null,
    responsibilities_summary: "Build features.",
    signal_tokens: ["typescript", "postgres"],
  };
  db.$client.prepare(`
    INSERT INTO roles (id, company_id, title, jd_text, jd_parsed_json, source)
    VALUES ('ro-hi', 'co-hi', 'SWE', 'jd', ?, 'seed')
  `).run(JSON.stringify(jdParsed));
  db.$client.prepare(`
    INSERT INTO roles (id, company_id, title, jd_text, jd_parsed_json, source)
    VALUES ('ro-mid', 'co-mid', 'SWE', 'jd', ?, 'seed')
  `).run(JSON.stringify(jdParsed));
}

function writeFitFixtures() {
  const profileSummary = "Backend engineer.";
  const skills = ["typescript", "postgres"];
  const profilePP: string[] = [];
  const jdSummary = "Build features.";
  const required = ["typescript", "postgres"];

  const fitPrompt = buildRoleFitSemanticPrompt({
    profile_summary: profileSummary, profile_skills: skills,
    profile_proof_points: profilePP, jd_summary: jdSummary,
    jd_required_skills: required,
  });
  const fitHash = createHash("sha256").update(fitPrompt).digest("hex");
  writeFileSync(join(fixDir, `opportunity.score.fit__${fitHash}.json`), JSON.stringify({
    output: { score_100: 85, evidence: ["match"], confidence: 0.8 },
    tokens_in: 100, tokens_out: 40,
  }));

  const riskPrompt = buildRiskFlagPrompt({
    jd_summary: jdSummary,
    profile_constraints: { visa_required: false },
    profile_preferences: { remote_only: true },
    role_remote_policy: "remote",
    role_visa_sponsorship: "unknown",
  });
  const riskHash = createHash("sha256").update(riskPrompt).digest("hex");
  writeFileSync(join(fixDir, `opportunity.score.risk__${riskHash}.json`), JSON.stringify({
    output: { score_100: 5, evidence: ["clear"], confidence: 0.8 },
    tokens_in: 100, tokens_out: 30,
  }));
}

function makeRunner() {
  const router = new Router({
    providers: { fixture: new FixtureProvider({ rootDir: fixDir }) },
    tierBinding: { cheap: "fixture", strong: "fixture" },
    mode: "fixture",
  });
  const registry = new StepRegistry();
  registry.register(opportunityScoreStep({ router }));
  registry.register(feedGenerateStep({ registry }));
  return registry;
}

function makeBootstrapRunner(seedDir: string) {
  const router = new Router({
    providers: { fixture: new FixtureProvider({ rootDir: fixDir }) },
    tierBinding: { cheap: "fixture", strong: "fixture" },
    mode: "fixture",
  });
  const registry = new StepRegistry();
  registry.register(roleSeedImportStep({ seedDir }));
  registry.register(roleParseStep({ router }));
  registry.register(companyEnrichStrongStep({ router }));
  registry.register(founderEnrichStrongStep({ router }));
  registry.register(seedWarmupStep({ registry }));
  registry.register(opportunityScoreStep({ router }));
  registry.register(feedGenerateStep({ registry }));
  return registry;
}

describe("feed.generate step", () => {
  it("bootstraps seed import, role parse, and warmup before scoring an empty DB", async () => {
    const seedDir = resolve(process.cwd(), "../../seed");
    const seedCorpus = {
      companies: JSON.parse(readFileSync(join(seedDir, "companies.json"), "utf-8")),
      founders: JSON.parse(readFileSync(join(seedDir, "founders.json"), "utf-8")),
      roles: JSON.parse(readFileSync(join(seedDir, "roles.json"), "utf-8")),
    };
    writeAllFixtures({
      fixDir,
      seed: seedCorpus,
      xinrongByCompany: {
        "co-anchor": { market: 3, team: 3, business_model: 3, technical_advancement: 3, cash_flow: 3 },
        "co-mosaic": { market: 3, team: 2, business_model: 3, technical_advancement: 2, cash_flow: 2 },
        "co-leverage": { market: 2, team: 2, business_model: 2, technical_advancement: 2, cash_flow: 2 },
        "co-tinker": { market: 2, team: 1, business_model: 2, technical_advancement: 2, cash_flow: 1 },
      },
      huaweiScoreByFounder: {
        "fo-anchor-ceo": 3, "fo-mosaic-cto": 2, "fo-leverage-ceo": 2, "fo-tinker-ceo": 1,
      },
      profileSummary: "Backend engineer.",
      profileSkills: ["typescript", "postgres"],
      profileProofPoints: [],
      fitScoreByRole: {
        "ro-anchor-senior": 70, "ro-anchor-junior": 72, "ro-mosaic-srep": 78,
        "ro-leverage-be": 45, "ro-tinker-fs": 75,
      },
      riskScoreByRole: {
        "ro-anchor-senior": 5, "ro-anchor-junior": 5, "ro-mosaic-srep": 5,
        "ro-leverage-be": 70, "ro-tinker-fs": 5,
      },
    });
    seedAll();
    openDb({ path: dbPath }).$client.prepare("DELETE FROM roles").run();
    openDb({ path: dbPath }).$client.prepare("DELETE FROM founders").run();
    openDb({ path: dbPath }).$client.prepare("DELETE FROM companies").run();
    const registry = makeBootstrapRunner(seedDir);

    const r = await runStepInline(registry, {
      kind: "feed.generate",
      input: { user_id: "u1", profile_id: "pr1", top_n: 10 },
      request_id: randomUUID(),
    });

    expect((r.output as { roles_scored: number }).roles_scored).toBe(seedCorpus.roles.length);
    const db = openDb({ path: dbPath });
    expect((db.$client.prepare("SELECT COUNT(*) AS n FROM companies").get() as { n: number }).n).toBe(seedCorpus.companies.length);
    expect((db.$client.prepare("SELECT COUNT(*) AS n FROM roles WHERE jd_parsed_json IS NOT NULL").get() as { n: number }).n).toBe(seedCorpus.roles.length);
    expect((db.$client.prepare("SELECT COUNT(*) AS n FROM opportunities").get() as { n: number }).n).toBeGreaterThan(0);
  });

  it("scores every role and writes opportunities with decision_status='feed'", async () => {
    seedAll();
    writeFitFixtures();
    const registry = makeRunner();

    const r = await runStepInline(registry, {
      kind: "feed.generate",
      input: { user_id: "u1", profile_id: "pr1", top_n: 10 },
      request_id: randomUUID(),
    });

    expect((r.output as { roles_scored: number }).roles_scored).toBe(2);
    const opps = openDb({ path: dbPath }).$client
      .prepare("SELECT decision_status, effort_recommendation FROM opportunities ORDER BY id")
      .all() as Array<{ decision_status: string; effort_recommendation: string }>;
    expect(opps.length).toBe(2);
    expect(opps.every((o) => o.decision_status === "feed")).toBe(true);
    const midOpp = openDb({ path: dbPath }).$client
      .prepare("SELECT effort_recommendation FROM opportunities WHERE role_id = 'ro-mid'")
      .get() as { effort_recommendation: string };
    expect(midOpp.effort_recommendation).toBe("watch");
  });

  it("top_n limits how many opportunities end up with decision_status='feed' — the rest go to 'watching'", async () => {
    seedAll();
    writeFitFixtures();
    const registry = makeRunner();

    const r = await runStepInline(registry, {
      kind: "feed.generate",
      input: { user_id: "u1", profile_id: "pr1", top_n: 1 },
      request_id: randomUUID(),
    });

    // top_n=1 → exactly one 'feed', one 'watching'.
    expect((r.output as { top_opportunity_ids: string[] }).top_opportunity_ids.length).toBe(1);
    const counts = openDb({ path: dbPath }).$client
      .prepare("SELECT decision_status, COUNT(*) AS n FROM opportunities GROUP BY decision_status")
      .all() as Array<{ decision_status: string; n: number }>;
    const cmap = Object.fromEntries(counts.map((c) => [c.decision_status, c.n]));
    expect(cmap["feed"]).toBe(1);
    expect(cmap["watching"]).toBe(1);

    // The 'feed' winner must be the higher-scored role (ro-hi: Xinrong sum=15).
    const feedRoleRow = openDb({ path: dbPath }).$client
      .prepare("SELECT role_id FROM opportunities WHERE decision_status='feed'")
      .get() as { role_id: string };
    expect(feedRoleRow.role_id).toBe("ro-hi");
  });

  it("idempotency key includes profile_version and top_n so cache does not stale-share results", async () => {
    seedAll();
    writeFitFixtures();
    const registry = makeRunner();
    const def = registry.get("feed.generate");

    const base = { user_id: "u1", profile_id: "pr1", top_n: 10 } as const;
    const k1 = def.idempotencyKey(base);
    const k2 = def.idempotencyKey({ ...base, top_n: 1 });
    expect(k1).not.toBe(k2);

    // bumping profile_version must change the key.
    openDb({ path: dbPath }).$client
      .prepare("UPDATE career_profiles SET profile_version = profile_version + 1 WHERE id = 'pr1'")
      .run();
    const k3 = def.idempotencyKey(base);
    expect(k3).not.toBe(k1);

    // profile_id must appear in the key.
    expect(k1).toContain("pr1");
  });
});
