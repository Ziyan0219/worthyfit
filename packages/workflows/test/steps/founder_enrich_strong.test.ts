import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { randomUUID, createHash } from "node:crypto";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { existsSync, unlinkSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { openDb, closeDb } from "@worthyfit/db";
import { FixtureProvider, Router } from "@worthyfit/ai";
import { StepRegistry, runStepInline, founderEnrichStrongStep } from "../../src/index.js";
import { buildFounderEnrichPrompt } from "../../src/prompts/founder_enrich.js";

let dbPath: string;
let fixDir: string;
beforeEach(() => {
  dbPath = join(tmpdir(), `wf-fes-${Date.now()}-${Math.random()}.db`);
  fixDir = join(tmpdir(), `wf-fes-fix-${Date.now()}-${Math.random()}`);
  process.env.DATABASE_URL = `file:${dbPath}`;
  mkdirSync(fixDir, { recursive: true });
  migrate(openDb({ path: dbPath }), { migrationsFolder: "../db/drizzle" });
});
afterEach(() => {
  closeDb();
  if (existsSync(dbPath)) unlinkSync(dbPath);
  rmSync(fixDir, { recursive: true, force: true });
});

const q2 = {
  score: 2, evidence: ["e"], confidence: 0.7, missing_info: [],
  reason_higher_not_given: "no public evidence of cross-domain abstraction",
  evidence_quality: {
    source_type: "seed",
    strength: "medium",
    specificity: "founder_specific",
    citation_url: null,
    notes: "seed demo evidence",
  },
  cap_reason: null,
  why_not_higher: "no public evidence of cross-domain abstraction",
  why_not_lower: "founder-specific seed evidence supports the score",
};

describe("founder.enrich.strong step", () => {
  it("writes founders.quality_score_cache_json + score_100", async () => {
    const db = openDb({ path: dbPath });
    db.$client.prepare("INSERT INTO companies (id, name) VALUES ('co1', 'Co1')").run();
    db.$client.prepare(`
      INSERT INTO founders (id, company_id, name, signal_notes)
      VALUES ('fo1', 'co1', 'Renata', 'ex-VP storage; quoted in InfoQ')
    `).run();

    const prompt = buildFounderEnrichPrompt({
      name: "Renata",
      linkedin: null,
      signal_notes: "ex-VP storage; quoted in InfoQ",
      company_name: "Co1",
    });
    const hash = createHash("sha256").update(prompt).digest("hex");
    writeFileSync(join(fixDir, `founder.enrich.strong__${hash}.json`), JSON.stringify({
      output: {
        initiative: q2, conceptual_thinking: q2, influence: q2,
        achievement_orientation: q2, resilience: q2,
      },
      tokens_in: 500, tokens_out: 220,
    }));

    const router = new Router({
      providers: { fixture: new FixtureProvider({ rootDir: fixDir }) },
      tierBinding: { cheap: "fixture", strong: "fixture" },
      mode: "fixture",
    });
    const registry = new StepRegistry();
    registry.register(founderEnrichStrongStep({ router }));

    await runStepInline(registry, {
      kind: "founder.enrich.strong",
      input: { founder_id: "fo1" },
      request_id: randomUUID(),
    });

    const row = openDb({ path: dbPath }).$client
      .prepare("SELECT quality_score_cache_json FROM founders WHERE id = 'fo1'")
      .get() as { quality_score_cache_json: string };
    const cache = JSON.parse(row.quality_score_cache_json);
    expect(cache.score_100).toBe(50);
    expect(cache.rubric_version).toBe("v0.1.0");
    expect(cache.raw_json.initiative.effective_score).toBe(2);
    expect(cache.raw_json.initiative.evidence_quality.specificity).toBe("founder_specific");
  });

  it("weak full-credit founder evidence is capped before cache write", async () => {
    const db = openDb({ path: dbPath });
    db.$client.prepare("INSERT INTO companies (id, name) VALUES ('co1', 'Co1')").run();
    db.$client.prepare(`
      INSERT INTO founders (id, company_id, name, signal_notes)
      VALUES ('fo1', 'co1', 'Renata', 'thin public evidence')
    `).run();

    const prompt = buildFounderEnrichPrompt({
      name: "Renata",
      linkedin: null,
      signal_notes: "thin public evidence",
      company_name: "Co1",
    });
    const hash = createHash("sha256").update(prompt).digest("hex");
    const weakFull = {
      ...q2,
      score: 3,
      evidence_quality: { ...q2.evidence_quality, strength: "weak" },
    };
    writeFileSync(join(fixDir, `founder.enrich.strong__${hash}.json`), JSON.stringify({
      output: {
        initiative: weakFull, conceptual_thinking: weakFull, influence: weakFull,
        achievement_orientation: weakFull, resilience: weakFull,
      },
      tokens_in: 500, tokens_out: 220,
    }));

    const router = new Router({
      providers: { fixture: new FixtureProvider({ rootDir: fixDir }) },
      tierBinding: { cheap: "fixture", strong: "fixture" },
      mode: "fixture",
    });
    const registry = new StepRegistry();
    registry.register(founderEnrichStrongStep({ router }));

    await runStepInline(registry, {
      kind: "founder.enrich.strong",
      input: { founder_id: "fo1" },
      request_id: randomUUID(),
    });

    const row = openDb({ path: dbPath }).$client
      .prepare("SELECT quality_score_cache_json FROM founders WHERE id = 'fo1'")
      .get() as { quality_score_cache_json: string };
    const cache = JSON.parse(row.quality_score_cache_json);
    expect(cache.score_100).toBe(0);
    expect(cache.raw_json.initiative.score).toBe(3);
    expect(cache.raw_json.initiative.effective_score).toBe(1);
    expect(cache.raw_json.initiative.cap_reason).toContain("weak evidence caps score at 1");
  });
});
