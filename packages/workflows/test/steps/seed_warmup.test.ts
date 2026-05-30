import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { randomUUID, createHash } from "node:crypto";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { existsSync, unlinkSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { openDb, closeDb, getFlag } from "@worthyfit/db";
import { FixtureProvider, Router } from "@worthyfit/ai";
import {
  StepRegistry, runStepInline,
  companyEnrichStrongStep, founderEnrichStrongStep, seedWarmupStep,
} from "../../src/index.js";
import { buildCompanyEnrichPrompt } from "../../src/prompts/company_enrich.js";
import { buildFounderEnrichPrompt } from "../../src/prompts/founder_enrich.js";

let dbPath: string;
let fixDir: string;
beforeEach(() => {
  dbPath = join(tmpdir(), `wf-sw-${Date.now()}-${Math.random()}.db`);
  fixDir = join(tmpdir(), `wf-sw-fix-${Date.now()}-${Math.random()}`);
  process.env.DATABASE_URL = `file:${dbPath}`;
  mkdirSync(fixDir, { recursive: true });
  migrate(openDb({ path: dbPath }), { migrationsFolder: "../db/drizzle" });
});
afterEach(() => {
  closeDb();
  if (existsSync(dbPath)) unlinkSync(dbPath);
  rmSync(fixDir, { recursive: true, force: true });
});

const dim3 = { score: 3, evidence: ["e"], confidence: 0.8, missing_info: [] };
const q3 = { ...dim3, reason_higher_not_given: "at ceiling" };

function writeCompanyFixture(name: string) {
  const p = buildCompanyEnrichPrompt({ name, website: null, stage: null, sector: null, summary: null });
  const hash = createHash("sha256").update(p).digest("hex");
  writeFileSync(join(fixDir, `company.enrich.strong__${hash}.json`), JSON.stringify({
    output: { market: dim3, team: dim3, business_model: dim3, technical_advancement: dim3, cash_flow: dim3 },
    tokens_in: 1, tokens_out: 1,
  }));
}
function writeFounderFixture(fname: string, cname: string) {
  const p = buildFounderEnrichPrompt({ name: fname, linkedin: null, signal_notes: null, company_name: cname });
  const hash = createHash("sha256").update(p).digest("hex");
  writeFileSync(join(fixDir, `founder.enrich.strong__${hash}.json`), JSON.stringify({
    output: { initiative: q3, conceptual_thinking: q3, influence: q3, achievement_orientation: q3, resilience: q3 },
    tokens_in: 1, tokens_out: 1,
  }));
}

describe("seed.warmup step", () => {
  it("enriches all seeded companies + founders and sets seed_warmed_at", async () => {
    const db = openDb({ path: dbPath });
    db.$client.prepare("INSERT INTO companies (id, name) VALUES ('c1', 'C1'), ('c2', 'C2')").run();
    db.$client.prepare(`
      INSERT INTO founders (id, company_id, name) VALUES
        ('f1', 'c1', 'Alice'),
        ('f2', 'c2', 'Bob')
    `).run();

    writeCompanyFixture("C1");
    writeCompanyFixture("C2");
    writeFounderFixture("Alice", "C1");
    writeFounderFixture("Bob", "C2");

    const router = new Router({
      providers: { fixture: new FixtureProvider({ rootDir: fixDir }) },
      tierBinding: { cheap: "fixture", strong: "fixture" },
      mode: "fixture",
    });
    const registry = new StepRegistry();
    registry.register(companyEnrichStrongStep({ router }));
    registry.register(founderEnrichStrongStep({ router }));
    registry.register(seedWarmupStep({ registry }));

    const r = await runStepInline(registry, {
      kind: "seed.warmup",
      input: {},
      request_id: randomUUID(),
    });

    expect((r.output as { companies_enriched: number }).companies_enriched).toBe(2);
    expect((r.output as { founders_enriched: number }).founders_enriched).toBe(2);
    const warmedAt = await getFlag("seed_warmed_at");
    expect(warmedAt).toBeTruthy();
  });

  it("no-op when seed_warmed_at is already set", async () => {
    const db = openDb({ path: dbPath });
    db.$client.prepare("INSERT INTO companies (id, name) VALUES ('c1', 'C1')").run();
    db.$client.prepare(
      "INSERT INTO runtime_flags (key, value, updated_at) VALUES ('seed_warmed_at', '2026-05-01T00:00:00Z', '2026-05-01T00:00:00Z')",
    ).run();

    const router = new Router({
      providers: { fixture: new FixtureProvider({ rootDir: fixDir }) },
      tierBinding: { cheap: "fixture", strong: "fixture" },
      mode: "fixture",
    });
    const registry = new StepRegistry();
    registry.register(companyEnrichStrongStep({ router }));
    registry.register(founderEnrichStrongStep({ router }));
    registry.register(seedWarmupStep({ registry }));

    const r = await runStepInline(registry, {
      kind: "seed.warmup",
      input: {},
      request_id: randomUUID(),
    });
    expect((r.output as { companies_enriched: number }).companies_enriched).toBe(0);
    expect((r.output as { founders_enriched: number }).founders_enriched).toBe(0);
    expect((r.output as { already_warmed: boolean }).already_warmed).toBe(true);
  });
});
