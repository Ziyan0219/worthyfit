import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { randomUUID, createHash } from "node:crypto";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { existsSync, unlinkSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { openDb, closeDb } from "@worthyfit/db";
import { FixtureProvider, Router } from "@worthyfit/ai";
import { StepRegistry, runStepInline, companyEnrichStrongStep } from "../../src/index.js";
import { buildCompanyEnrichPrompt } from "../../src/prompts/company_enrich.js";

let dbPath: string;
let fixDir: string;
beforeEach(() => {
  dbPath = join(tmpdir(), `wf-ces-${Date.now()}-${Math.random()}.db`);
  fixDir = join(tmpdir(), `wf-ces-fix-${Date.now()}-${Math.random()}`);
  process.env.DATABASE_URL = `file:${dbPath}`;
  mkdirSync(fixDir, { recursive: true });
  migrate(openDb({ path: dbPath }), { migrationsFolder: "../db/drizzle" });
});
afterEach(() => {
  closeDb();
  if (existsSync(dbPath)) unlinkSync(dbPath);
  rmSync(fixDir, { recursive: true, force: true });
});

const dim3 = {
  score: 3,
  evidence: ["public S-1 signals trillion-scale TAM"],
  confidence: 0.8,
  missing_info: [],
  evidence_quality: {
    source_type: "seed",
    strength: "medium",
    specificity: "company_specific",
    citation_url: null,
    notes: "seed demo evidence",
  },
  cap_reason: null,
  why_not_higher: "No verified public citation.",
  why_not_lower: "Specific seed evidence supports the score.",
};

function seedCompany(id: string) {
  openDb({ path: dbPath }).$client.prepare(`
    INSERT INTO companies (id, name, website, stage, sector, summary)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(id, "Anchor AI", "https://anchor.ai", "Series B", "infrastructure", "Storage for AI.");
}

function writeFixture(args: Parameters<typeof buildCompanyEnrichPrompt>[0]) {
  const prompt = buildCompanyEnrichPrompt(args);
  const hash = createHash("sha256").update(prompt).digest("hex");
  writeFileSync(join(fixDir, `company.enrich.strong__${hash}.json`), JSON.stringify({
    output: {
      market: dim3, team: dim3, business_model: dim3, technical_advancement: dim3, cash_flow: dim3,
    },
    tokens_in: 600, tokens_out: 250,
  }));
  return hash;
}

function buildRouter() {
  return new Router({
    providers: { fixture: new FixtureProvider({ rootDir: fixDir }) },
    tierBinding: { cheap: "fixture", strong: "fixture" },
    mode: "fixture",
  });
}

describe("company.enrich.strong step", () => {
  it("writes companies.future_score_cache_json with capped rubric diagnostics", async () => {
    seedCompany("co-1");
    writeFixture({
      name: "Anchor AI", website: "https://anchor.ai", stage: "Series B",
      sector: "infrastructure", summary: "Storage for AI.",
    });

    const registry = new StepRegistry();
    registry.register(companyEnrichStrongStep({ router: buildRouter() }));
    const r = await runStepInline(registry, {
      kind: "company.enrich.strong",
      input: { company_id: "co-1" },
      request_id: randomUUID(),
    });
    expect((r.output as { score_100: number }).score_100).toBe(50);

    const row = openDb({ path: dbPath }).$client
      .prepare("SELECT future_score_cache_json FROM companies WHERE id = ?")
      .get("co-1") as { future_score_cache_json: string };
    const cache = JSON.parse(row.future_score_cache_json);
    expect(cache.rubric_version).toBe("v0.1.0");
    expect(cache.score_100).toBe(50);
    expect(cache.raw_json.market.score).toBe(3);
    expect(cache.raw_json.market.effective_score).toBe(2);
    expect(cache.raw_json.market.evidence_quality.source_type).toBe("seed");
    expect(cache.raw_json.market.cap_reason).toContain("medium evidence caps score at 2");
    expect(cache.evidence.length).toBeGreaterThan(0);
    expect(cache.prompt_version).toBe("v1");
  });
});
