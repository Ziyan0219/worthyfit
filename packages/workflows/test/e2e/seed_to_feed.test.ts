import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { randomUUID } from "node:crypto";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";
import { existsSync, unlinkSync, mkdirSync, rmSync, readFileSync } from "node:fs";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { openDb, closeDb, getFlag } from "@worthyfit/db";
import { FixtureProvider, Router } from "@worthyfit/ai";
import {
  StepRegistry, runStepInline,
  roleSeedImportStep, roleParseStep,
  companyEnrichStrongStep, founderEnrichStrongStep,
  seedWarmupStep, opportunityScoreStep, feedGenerateStep,
} from "../../src/index.js";
import { writeAllFixtures } from "./fixtures.js";

// ESM: no __dirname; derive it from import.meta.url.
const __dirname = dirname(fileURLToPath(import.meta.url));

let dbPath: string;
let fixDir: string;
const seedDir = resolve(__dirname, "../../../../seed");

beforeEach(() => {
  dbPath = join(tmpdir(), `wf-e2e-${Date.now()}-${Math.random()}.db`);
  fixDir = join(tmpdir(), `wf-e2e-fix-${Date.now()}-${Math.random()}`);
  process.env.DATABASE_URL = `file:${dbPath}`;
  mkdirSync(fixDir, { recursive: true });
  migrate(openDb({ path: dbPath }), { migrationsFolder: "../db/drizzle" });
});
afterEach(() => {
  closeDb();
  if (existsSync(dbPath)) unlinkSync(dbPath);
  rmSync(fixDir, { recursive: true, force: true });
});

describe("seed → warmup → feed end-to-end (fixture mode)", () => {
  it("produces opportunities spanning multiple effort tiers", async () => {
    const seedCorpus = {
      companies: JSON.parse(readFileSync(join(seedDir, "companies.json"), "utf-8")),
      founders: JSON.parse(readFileSync(join(seedDir, "founders.json"), "utf-8")),
      roles: JSON.parse(readFileSync(join(seedDir, "roles.json"), "utf-8")),
    };

    writeAllFixtures({
      fixDir,
      seed: seedCorpus,
      xinrongByCompany: {
        "co-anchor":   { market: 3, team: 3, business_model: 3, technical_advancement: 3, cash_flow: 3 }, // sum=15
        "co-mosaic":   { market: 3, team: 2, business_model: 3, technical_advancement: 2, cash_flow: 2 }, // sum=12
        "co-leverage": { market: 2, team: 2, business_model: 2, technical_advancement: 2, cash_flow: 2 }, // sum=10
        "co-tinker":   { market: 2, team: 1, business_model: 2, technical_advancement: 2, cash_flow: 1 }, // sum=8
      },
      huaweiScoreByFounder: {
        "fo-anchor-ceo": 3, "fo-mosaic-cto": 2, "fo-leverage-ceo": 2, "fo-tinker-ceo": 1,
      },
      profileSummary: "Backend engineer. Postgres + TypeScript.",
      profileSkills: ["typescript", "postgres", "go"],
      profileProofPoints: ["talk at PgConf 2024"],
      fitScoreByRole: { "ro-anchor-senior": 85, "ro-anchor-junior": 75, "ro-mosaic-srep": 80, "ro-leverage-be": 50, "ro-tinker-fs": 70 },
      riskScoreByRole: { "ro-anchor-senior": 5, "ro-anchor-junior": 5, "ro-mosaic-srep": 5, "ro-leverage-be": 60, "ro-tinker-fs": 10 },
    });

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
      summary: "Backend engineer. Postgres + TypeScript.",
      projects: [], experiences: [],
      proof_points: ["talk at PgConf 2024"],
      skills: ["typescript", "postgres", "go"],
      preferences: { remote_only: true, locations: [] },
      constraints: { visa_required: false },
    }), now, now);

    const reqId = randomUUID();

    await runStepInline(registry, { kind: "role.seed.import", input: {}, request_id: reqId });

    const roles = db.$client.prepare("SELECT id FROM roles").all() as Array<{ id: string }>;
    for (const r of roles) {
      await runStepInline(registry, { kind: "role.parse", input: { role_id: r.id }, request_id: reqId });
    }

    await runStepInline(registry, { kind: "seed.warmup", input: {}, request_id: reqId });
    expect(await getFlag("seed_warmed_at")).toBeTruthy();

    const feed = await runStepInline(registry, {
      kind: "feed.generate",
      input: { user_id: "u1", profile_id: "pr1", top_n: 50 },
      request_id: reqId,
    });
    expect((feed.output as { roles_scored: number }).roles_scored).toBe(roles.length);

    const tiers = db.$client
      .prepare("SELECT effort_recommendation, COUNT(*) AS n FROM opportunities GROUP BY effort_recommendation")
      .all() as Array<{ effort_recommendation: string; n: number }>;
    const tierMap = Object.fromEntries(tiers.map((t) => [t.effort_recommendation, t.n]));
    expect(tierMap["skip"] ?? 0).toBeGreaterThan(0);
    expect(tierMap["watch"] ?? 0).toBeGreaterThan(0);
    expect((tierMap["deep_apply"] ?? 0) + (tierMap["low_cost_apply"] ?? 0)).toBeGreaterThan(0);
  });
});
