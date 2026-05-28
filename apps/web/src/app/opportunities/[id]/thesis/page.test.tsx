import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render } from "@testing-library/react";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { existsSync, unlinkSync } from "node:fs";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { openDb, closeDb } from "@worthyfit/db";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("__NOT_FOUND__");
  },
}));

import ThesisPage from "./page.js";

const USER_ID = "default-user-v0";
let dbPath: string;

function seedOpp(opts: {
  oppId?: string;
  cacheEvidence?: string[] | null;
  thesisSections?: { why_worthy: string; risks: string; effort_reasoning: string } | null;
}) {
  const oppId = opts.oppId ?? "opp1";
  const db = openDb({ path: dbPath });
  const now = new Date().toISOString();
  db.$client.prepare("INSERT INTO users (id, created_at) VALUES (?, ?)").run(USER_ID, now);
  const cache =
    opts.cacheEvidence === null
      ? null
      : JSON.stringify({
          rubric_version: "v0.1.0",
          score_100: 60,
          raw_json: null,
          evidence: opts.cacheEvidence ?? [],
          confidence: 0.5,
          missing_info: [],
          prompt_version: "v1",
          model: "fixture-v1",
          computed_at: now,
          ttl_until: now,
        });
  db.$client
    .prepare("INSERT INTO companies (id, name, future_score_cache_json) VALUES ('co1','Anchor',?)")
    .run(cache);
  db.$client
    .prepare("INSERT INTO roles (id, company_id, title, jd_text, source) VALUES ('r1','co1','SWE','jd','seed')")
    .run();
  db.$client
    .prepare(`
      INSERT INTO opportunities (id, user_id, role_id, decision_status, pipeline_stage,
                                 effort_recommendation, created_at, updated_at)
      VALUES (?, ?, 'r1','feed','not_started','deep_apply', ?, ?)
    `)
    .run(oppId, USER_ID, now, now);
  if (opts.thesisSections) {
    db.$client
      .prepare(`
        INSERT INTO theses (id, opportunity_id, sections_json, prompt_version, model, cost_usd, confidence, created_at)
        VALUES ('th1', ?, ?, 'thesis_draft_v1','fixture-v1',0,0.7, ?)
      `)
      .run(oppId, JSON.stringify(opts.thesisSections), now);
  }
}

beforeEach(() => {
  dbPath = join(tmpdir(), `web-thesis-${Date.now()}-${Math.random()}.db`);
  process.env.DATABASE_URL = `file:${dbPath}`;
  migrate(openDb({ path: dbPath }), { migrationsFolder: "../../packages/db/drizzle" });
});

afterEach(() => {
  closeDb();
  if (existsSync(dbPath)) unlinkSync(dbPath);
});

describe("ThesisPage", () => {
  it("with no theses row + non-empty company evidence: enqueues thesis.draft and renders Synthesizing", async () => {
    seedOpp({ cacheEvidence: ["TAM > $1T"] });
    const jsx = await ThesisPage({ params: Promise.resolve({ id: "opp1" }) });
    const { container } = render(jsx);
    expect(container.querySelector('[data-testid="thesis-pending"]')).toBeTruthy();
    const jobs = openDb({ path: dbPath }).$client
      .prepare("SELECT kind FROM jobs")
      .all() as Array<{ kind: string }>;
    expect(jobs.map((j) => j.kind)).toContain("thesis.draft");
  });

  it("with theses row: renders all three sections", async () => {
    seedOpp({
      cacheEvidence: ["TAM > $1T"],
      thesisSections: {
        why_worthy: "WW evidence: TAM > $1T",
        risks: "RR risk text",
        effort_reasoning: "ER reason text",
      },
    });
    const jsx = await ThesisPage({ params: Promise.resolve({ id: "opp1" }) });
    const { container } = render(jsx);
    const rendered = container.querySelector('[data-testid="thesis-rendered"]')!;
    expect(rendered.textContent).toContain("WW evidence");
    expect(rendered.textContent).toContain("RR risk text");
    expect(rendered.textContent).toContain("ER reason text");
  });

  it("with empty company evidence: renders fail-closed copy and does NOT enqueue a thesis.draft", async () => {
    seedOpp({ cacheEvidence: [] });
    const jsx = await ThesisPage({ params: Promise.resolve({ id: "opp1" }) });
    const { container } = render(jsx);
    const fc = container.querySelector('[data-testid="thesis-fail-closed"]')!;
    expect(fc.textContent).toContain("couldn");
    expect(fc.textContent).toContain("partial scoring");
    const jobs = openDb({ path: dbPath }).$client.prepare("SELECT id FROM jobs").all();
    expect(jobs.length).toBe(0);
  });
});
