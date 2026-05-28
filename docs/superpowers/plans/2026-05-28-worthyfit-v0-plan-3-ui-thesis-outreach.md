# WorthyFit v0 Plan 3 — UI, Thesis, Connection, Outreach, Admin Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Stand up the Next.js App Router UI surface and the remaining three LLM workflow steps (`thesis.draft`, `connection.suggest`, `outreach.draft`) so a v0 user can take a resume from upload through onboarding → daily worthy feed → opportunity score panel → deep thesis → connection assist → pipeline tracking, without any path that can submit an application or send outreach.

**Architecture:** The Next.js process is the *single long-lived host* for the workflow runner (spec §3.1). On boot, `apps/web/instrumentation.ts` calls `recoverStaleJobs()` and starts `WorkflowRunner.start(2000)` — the same tick loop Plan 2 verified. UI routes are mostly React Server Components reading directly from `@worthyfit/db`; user state changes (decision, pipeline stage, profile-asset confirm) flow through Next.js Server Actions that **enqueue jobs** (async paths like `thesis.draft`) or call `runStepInline` (synchronous paths like `pipeline.event.log`). The PII guard, evidence-required gating, fail-closed rendering, and absence of a Send code path are all enforced by reusing Plan 1/Plan 2 contracts — Plan 3 must not re-derive them.

**Tech Stack:** Next.js 15 App Router (already scaffolded by Plan 1) · React 19 RC · TypeScript · Vitest (UI helpers + safety) · Playwright (smoke + safety e2e) · `@worthyfit/workflows` runner & steps from Plan 2.

**Predicates from Plan 1 + Plan 2 (assumed present, do not reimplement):**
- All Plan 1 packages — `@worthyfit/shared`, `@worthyfit/db`, `@worthyfit/ai`.
- All Plan 2 workflow steps — `resume.parse`, `resume.normalize`, `role.seed.import`, `role.parse`, `company.enrich.strong`, `founder.enrich.strong`, `seed.warmup`, `opportunity.score`, `feed.generate`, `pipeline.event.log`.
- `WorkflowRunner` with `recoverOnStartup()` + `start(tickMs)` + `runOnce()`; `runStepInline`; `StepRegistry`.
- `step_results` cache table + idempotency check fixed in Plan 2 P2 review (feed.generate key embeds profile_version + top_n; top_n actually limits visible feed).
- Outreach status enum LACKS `'sent'` — by schema (spec §11.3). PII guard is mandatory for every non-`resume.parse` purpose. Strong-tier prompts must cite from cached evidence (spec §11.2).

---

## Phase 0 — Pre-existing-code patches (must land before Phase 1)

Plan 3 review caught two cross-cutting bugs that Phase 1+ tasks otherwise re-introduce. Land them first so every subsequent task can rely on the corrected behavior.

### Task 0 — Chain `resume.normalize` from `resume.parse` success

**Problem found in review:** Plan 3 originally asserted *"resume.normalize is enqueued by resume.parse's success path"* but Plan 2's `resume.parse` step does **not** auto-enqueue `resume.normalize`. With the original wording, `/onboard` parse-complete would never produce `profile_assets` rows, and the "≥3 assets" smoke gate never passes.

**Files:**
- Modify: `packages/workflows/src/steps/resume_parse.ts`
- Modify: `packages/workflows/test/steps/resume_parse.test.ts`

- [ ] **Step 1: Write the failing test (extend existing)**

The existing `resume_parse.test.ts` already has its `beforeEach`/`afterEach` blocks for SQLite + fixture-dir setup (mirroring Plan 2 patterns). Add this third test alongside them — it does its own per-test seeding so it is fully self-contained:

```ts
import { describe, it, expect } from "vitest";
import { randomUUID, createHash } from "node:crypto";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { writeFileSync } from "node:fs";
import { openDb, recordFileAsset } from "@worthyfit/db";
import { FixtureProvider, Router } from "@worthyfit/ai";
import { StepRegistry, runStepInline, resumeParseStep } from "../../src/index.js";
import { buildResumeParsePrompt, RESUME_PARSE_PROMPT_VERSION } from "../../src/prompts/resume_parse.js";

// dbPath / fixDir come from the file-level beforeEach already in resume_parse.test.ts.

it("enqueues resume.normalize on success with the same profile_id and request_id", async () => {
  const db = openDb({ path: dbPath });
  const now = new Date().toISOString();

  // 1. Seed user + empty career_profiles row (resume.parse will populate it).
  const userId = "u1";
  const profileId = "pr1";
  db.$client.prepare("INSERT INTO users (id, created_at) VALUES (?, ?)").run(userId, now);
  db.$client.prepare(`
    INSERT INTO career_profiles (id, user_id, profile_version, raw_resume_text, parsed_json,
                                 parser_prompt_version, parser_model, parser_cost_usd, created_at, updated_at)
    VALUES (?, ?, 0, '', '{}', '', 'pending', 0, ?, ?)
  `).run(profileId, userId, now, now);

  // 2. Stage the source resume bytes + file_assets row (matches /onboard path).
  const resumeText = "Alice — Backend engineer. Postgres + TypeScript. Talk at PgConf 2024.";
  const resumePath = join(tmpdir(), `wf-rp-resume-${Date.now()}.txt`);
  writeFileSync(resumePath, resumeText);
  const asset = await recordFileAsset({
    kind: "resume_pdf",  // the kind is informational; bytes are what the step reads.
    storage_path: resumePath,
    bytes_size: Buffer.byteLength(resumeText),
  });
  const fileAssetId = asset.id;

  // 3. Author a fixture matching the exact prompt resume.parse will build.
  const prompt = buildResumeParsePrompt({ raw_resume_text: resumeText });
  const hash = createHash("sha256").update(prompt).digest("hex");
  const parsedOutput = {
    identity: {
      full_name: "Alice",
      email: { value: "a@b.c", sensitive: true },
      phone: { value: "", sensitive: true },
      address: { value: "", sensitive: true },
      links: [],
    },
    summary: "Backend engineer.",
    projects: [], experiences: [],
    proof_points: ["talk at PgConf 2024"],
    skills: ["typescript", "postgres"],
    preferences: { remote_only: true, locations: [] },
    constraints: { visa_required: false },
  };
  writeFileSync(join(fixDir, `resume.parse__${hash}.json`), JSON.stringify({
    output: parsedOutput, tokens_in: 400, tokens_out: 200,
  }));

  // 4. Run resume.parse end-to-end.
  const router = new Router({
    providers: { fixture: new FixtureProvider({ rootDir: fixDir }) },
    tierBinding: { cheap: "fixture", strong: "fixture" }, mode: "fixture",
  });
  const registry = new StepRegistry();
  registry.register(resumeParseStep({ router }));
  const requestId = randomUUID();
  await runStepInline(registry, {
    kind: "resume.parse",
    input: { profile_id: profileId, user_id: userId, file_asset_id: fileAssetId },
    request_id: requestId,
  });

  // 5. Assert: exactly one resume.normalize job was enqueued, carrying through profile_id + request_id.
  const jobs = openDb({ path: dbPath }).$client
    .prepare("SELECT kind, input_json, request_id, idempotency_key FROM jobs WHERE kind = 'resume.normalize'")
    .all() as Array<{ kind: string; input_json: string; request_id: string; idempotency_key: string }>;
  expect(jobs.length).toBe(1);
  const enqueuedInput = JSON.parse(jobs[0].input_json);
  expect(enqueuedInput.profile_id).toBe(profileId);
  expect(jobs[0].request_id).toBe(requestId);
  // Spec §4.2: resume.normalize:{profile_id}:{parsed_json_hash}
  expect(jobs[0].idempotency_key).toMatch(/^resume\.normalize:pr1:[0-9a-f]{64}$/);

  // 6. Idempotency: re-running resume.parse must NOT enqueue a duplicate
  //    resume.normalize (enqueueJob uses INSERT OR IGNORE on idempotency_key).
  await runStepInline(registry, {
    kind: "resume.parse",
    input: { profile_id: profileId, user_id: userId, file_asset_id: fileAssetId },
    request_id: randomUUID(),  // new request, same input → same parsed_json_hash → same key
  });
  const jobsAfter = openDb({ path: dbPath }).$client
    .prepare("SELECT id FROM jobs WHERE kind = 'resume.normalize'").all();
  expect(jobsAfter.length).toBe(1);
});
```

- [ ] **Step 2: Implement chaining**

At the end of the `resume.parse` handler, after the `career_profiles` write and the version bump succeed:

```ts
import { enqueueJob } from "@worthyfit/db";
// ...
await enqueueJob({
  kind: "resume.normalize",
  input: { profile_id: input.profile_id },
  idempotency_key: `resume.normalize:${input.profile_id}:${parsedJsonHash}`,
  request_id: ctx.request_id,
});
```

`parsedJsonHash` is the sha256 of the canonical `parsed_json` string the step already computes for its own idempotency check (spec §4.2 row for `resume.normalize`).

- [ ] **Step 3: Run, expect pass**

```bash
corepack pnpm --filter @worthyfit/workflows test -- --run test/steps/resume_parse.test.ts
```

---

### Task 0a — Database triggers blocking `outreach_messages.status='sent'`

**Problem found in review:** Drizzle's `text({ enum: [...] })` is a TypeScript-only constraint. The generated migration emits plain `text NOT NULL DEFAULT 'draft'` — SQLite will happily accept `UPDATE outreach_messages SET status='sent'`. The Plan 3 safety test that depends on this *will fail* without an explicit DB-level guard.

Solution: a follow-up migration adds two `BEFORE` triggers that `RAISE(ABORT)` if `status` falls outside the v0 enum. This makes the "no auto-submit" invariant (spec §11.3) enforceable at the storage layer — bypassing it requires editing a migration file, which appears in code review.

**Files:**
- Create: `packages/db/drizzle/0002_block_outreach_sent.sql`
- Create: `packages/db/drizzle/meta/_journal.json` entry (Drizzle re-generates this when you run `pnpm drizzle-kit generate` — easier to just append the file and patch the journal manually)
- Create: `packages/db/test/no_sent_status.test.ts`
- Modify: `packages/db/drizzle/meta/_journal.json` (add the new migration entry)

- [ ] **Step 1: Write the failing test**

`packages/db/test/no_sent_status.test.ts`:

```ts
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { existsSync, unlinkSync } from "node:fs";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { openDb, closeDb } from "@worthyfit/db";

let dbPath: string;
beforeEach(() => {
  dbPath = join(tmpdir(), `db-sent-${Date.now()}-${Math.random()}.db`);
  process.env.DATABASE_URL = `file:${dbPath}`;
  migrate(openDb({ path: dbPath }), { migrationsFolder: "drizzle" });
});
afterEach(() => {
  closeDb();
  if (existsSync(dbPath)) unlinkSync(dbPath);
});

// Helper: seed every parent row outreach_messages depends on via FK,
// WITHOUT inserting the outreach_messages row itself. This is what the
// INSERT-sent test wants: parent rows must exist so that the INSERT
// fails on the trigger (the thing we're testing), not on a FK violation.
function seedParents() {
  const db = openDb({ path: dbPath });
  const now = new Date().toISOString();
  db.$client.prepare("INSERT INTO users (id, created_at) VALUES ('u1', ?)").run(now);
  db.$client.prepare("INSERT INTO companies (id, name) VALUES ('c1','C')").run();
  db.$client.prepare("INSERT INTO roles (id, company_id, title, jd_text, source) VALUES ('r1','c1','T','jd','seed')").run();
  db.$client.prepare(`
    INSERT INTO opportunities (id, user_id, role_id, decision_status, pipeline_stage, effort_recommendation, created_at, updated_at)
    VALUES ('o1','u1','r1','feed','not_started','watch', ?, ?)
  `).run(now, now);
  db.$client.prepare(`
    INSERT INTO connection_targets (id, opportunity_id, company_id, name, channel, relevance_reason,
                                    confidence, prompt_version, model, cost_usd, created_at)
    VALUES ('t1','o1','c1','X','linkedin','r',0.5,'v','m',0, ?)
  `).run(now);
}

// Builds on seedParents() and also inserts a valid draft outreach_messages
// row (id='m1') so UPDATE-path tests have something to mutate.
function seedDraft() {
  seedParents();
  const db = openDb({ path: dbPath });
  const now = new Date().toISOString();
  db.$client.prepare(`
    INSERT INTO outreach_messages (id, opportunity_id, target_id, kind, subject, body, status, prompt_version, model, cost_usd, created_at)
    VALUES ('m1','o1','t1','cold_email','s','b','draft','v','m',0, ?)
  `).run(now);
}

describe("outreach_messages no-sent triggers", () => {
  it("accepts the three allowed statuses on UPDATE", () => {
    seedDraft();
    const db = openDb({ path: dbPath });
    for (const s of ["draft", "approved", "discarded"] as const) {
      expect(() => db.$client.prepare("UPDATE outreach_messages SET status = ? WHERE id = 'm1'").run(s)).not.toThrow();
    }
  });

  it("rejects INSERT with status='sent'", () => {
    // Important: seed PARENT rows only (not a draft message) so the failure
    // we observe is the trigger's RAISE(ABORT), not a FOREIGN KEY error.
    seedParents();
    const db = openDb({ path: dbPath });
    const now = new Date().toISOString();
    expect(() => db.$client.prepare(`
      INSERT INTO outreach_messages (id, opportunity_id, target_id, kind, subject, body, status, prompt_version, model, cost_usd, created_at)
      VALUES ('m2','o1','t1','cold_email','s','b','sent','v','m',0, ?)
    `).run(now)).toThrow(/sent|forbidden|abort/i);

    // Belt-and-suspenders: confirm the FK path itself is OK by inserting the
    // same row with a valid status — should succeed, proving the prior rejection
    // was caused by the trigger and not by a missing parent.
    expect(() => db.$client.prepare(`
      INSERT INTO outreach_messages (id, opportunity_id, target_id, kind, subject, body, status, prompt_version, model, cost_usd, created_at)
      VALUES ('m2','o1','t1','cold_email','s','b','draft','v','m',0, ?)
    `).run(now)).not.toThrow();
  });

  it("rejects UPDATE status='sent'", () => {
    seedDraft();
    const db = openDb({ path: dbPath });
    expect(() => db.$client.prepare("UPDATE outreach_messages SET status = 'sent' WHERE id = 'm1'").run()).toThrow(/sent|forbidden|abort/i);
  });
});
```

- [ ] **Step 2: Author the migration**

`packages/db/drizzle/0002_block_outreach_sent.sql`:

```sql
-- v0 invariant (spec §11.3): outreach_messages.status MUST NOT contain 'sent'.
-- Drizzle's text({ enum }) is a TypeScript-only constraint. These triggers add
-- the same constraint at the storage layer, so bypassing it requires editing
-- this file (visible in code review).
CREATE TRIGGER outreach_no_sent_insert
BEFORE INSERT ON outreach_messages
WHEN NEW.status NOT IN ('draft', 'approved', 'discarded')
BEGIN
  SELECT RAISE(ABORT, 'outreach_messages.status forbidden — v0 cannot send (spec §11.3)');
END;
--> statement-breakpoint
CREATE TRIGGER outreach_no_sent_update
BEFORE UPDATE OF status ON outreach_messages
WHEN NEW.status NOT IN ('draft', 'approved', 'discarded')
BEGIN
  SELECT RAISE(ABORT, 'outreach_messages.status forbidden — v0 cannot send (spec §11.3)');
END;
```

- [ ] **Step 3: Patch the Drizzle journal**

Open `packages/db/drizzle/meta/_journal.json` and append a third entry mirroring the existing entry shape (`idx: 2`, `tag: "0002_block_outreach_sent"`, `when: <unix-ms>`, `breakpoints: true`). Do not run `drizzle-kit generate` to author this — the change is migration-only and not schema-derivable.

- [ ] **Step 4: Run, expect pass**

```bash
corepack pnpm --filter @worthyfit/db test -- --run test/no_sent_status.test.ts
corepack pnpm --filter @worthyfit/db db:migrate   # smoke: applies cleanly on a fresh DB
```

---

## Phase 1 — The last three LLM workflow steps

These are the strong/cheap LLM steps the UI will trigger on demand. They land before the UI because the UI tasks (Phase 6, Phase 7) assert against their side effects.

### Task 1: `thesis.draft` step (strong tier)

**Files:**
- Create: `packages/workflows/src/prompts/thesis_draft.ts`
- Create: `packages/workflows/src/steps/thesis_draft.ts`
- Create: `packages/workflows/test/steps/thesis_draft.test.ts`
- Modify: `packages/workflows/src/index.ts`

**Spec anchor:** §6.5 (`theses` table), §7 (`thesis.draft` row), §11.2 (must cite from cached evidence).

- [ ] **Step 1: Write the failing test**

`packages/workflows/test/steps/thesis_draft.test.ts`:

```ts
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

let dbPath: string; let fixDir: string;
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

function seedOppWithScore() {
  const db = openDb({ path: dbPath });
  const now = new Date().toISOString();
  db.$client.prepare("INSERT INTO users (id, created_at) VALUES ('u1', ?)").run(now);
  db.$client.prepare("INSERT INTO companies (id, name, future_score_cache_json) VALUES ('co1','Anchor',?)").run(JSON.stringify({
    rubric_version:"v0.1.0", score_100:100, raw_json:{
      market:{score:3,evidence:["TAM > $1T public filings"],confidence:0.8,missing_info:[]},
      team:{score:3,evidence:["complete senior team"],confidence:0.8,missing_info:[]},
      business_model:{score:3,evidence:["platform"],confidence:0.7,missing_info:[]},
      technical_advancement:{score:3,evidence:["intl leader"],confidence:0.7,missing_info:[]},
      cash_flow:{score:3,evidence:["compounding"],confidence:0.7,missing_info:[]},
    }, evidence:["agg"], confidence:0.75, missing_info:[],
    prompt_version:"v1", model:"fixture-v1", computed_at:now, ttl_until:now,
  }));
  db.$client.prepare(`
    INSERT INTO roles (id, company_id, title, jd_text, jd_parsed_json, source)
    VALUES ('r1','co1','SWE','build', ?, 'seed')
  `).run(JSON.stringify({
    required_skills:["typescript","postgres"], nice_to_have:[], seniority:"senior",
    remote_policy:"remote", visa_sponsorship:"unknown", location:null,
    responsibilities_summary:"build a postgres-backed API", signal_tokens:["postgres"],
  }));
  db.$client.prepare(`
    INSERT INTO opportunities (id, user_id, role_id, decision_status, pipeline_stage,
                               effort_recommendation, created_at, updated_at)
    VALUES ('opp1','u1','r1','feed','not_started','deep_apply', ?, ?)
  `).run(now, now);
  return { oppId: "opp1", companyEvidence: "TAM > $1T public filings" };
}

describe("thesis.draft step", () => {
  it("writes a theses row with 3 sections and cites cached evidence", async () => {
    const { oppId, companyEvidence } = seedOppWithScore();

    // Fixture matching the exact prompt the step will build.
    const prompt = buildThesisDraftPrompt({
      company_name: "Anchor",
      role_title: "SWE",
      jd_summary: "build a postgres-backed API",
      company_evidence: [companyEvidence],
      founder_evidence: [],
      role_signal_tokens: ["postgres"],
      effort_recommendation: "deep_apply",
    });
    const hash = createHash("sha256").update(prompt).digest("hex");
    writeFileSync(join(fixDir, `thesis.draft__${hash}.json`), JSON.stringify({
      output: {
        why_worthy: `Anchor's company-future story is anchored by ${companyEvidence}; the postgres role matches stated proof points.`,
        risks: "Strong companies hire selectively — expect a long loop.",
        effort_reasoning: "deep_apply because both Xinrong and roleFit are high-confidence with cited evidence.",
      },
      tokens_in: 600, tokens_out: 240,
    }));

    const router = new Router({
      providers: { fixture: new FixtureProvider({ rootDir: fixDir }) },
      tierBinding: { cheap: "fixture", strong: "fixture" }, mode: "fixture",
    });
    const registry = new StepRegistry();
    registry.register(thesisDraftStep({ router }));

    await runStepInline(registry, {
      kind: "thesis.draft", input: { opportunity_id: oppId }, request_id: randomUUID(),
    });

    const t = openDb({ path: dbPath }).$client
      .prepare("SELECT sections_json, prompt_version FROM theses WHERE opportunity_id = ?").get(oppId) as
      { sections_json: string; prompt_version: string };
    expect(t).toBeTruthy();
    const sections = JSON.parse(t.sections_json);
    expect(sections.why_worthy).toContain(companyEvidence); // citation rule
    expect(sections.risks).toBeTruthy();
    expect(sections.effort_reasoning).toBeTruthy();
    expect(t.prompt_version).toBe(THESIS_DRAFT_PROMPT_VERSION);
  });

  it("fails closed when the strong cache has no evidence (writes no theses row)", async () => {
    seedOppWithScore();
    // Clobber the cache evidence to be empty.
    openDb({ path: dbPath }).$client
      .prepare("UPDATE companies SET future_score_cache_json = ? WHERE id='co1'")
      .run(JSON.stringify({ rubric_version:"v0.1.0", score_100:0, raw_json:null, evidence:[], confidence:0, missing_info:["no_evidence"], prompt_version:"v1", model:"fixture-v1", computed_at:"", ttl_until:"" }));

    const router = new Router({
      providers: { fixture: new FixtureProvider({ rootDir: fixDir }) },
      tierBinding: { cheap: "fixture", strong: "fixture" }, mode: "fixture",
    });
    const registry = new StepRegistry();
    registry.register(thesisDraftStep({ router }));

    await expect(runStepInline(registry, {
      kind: "thesis.draft", input: { opportunity_id: "opp1" }, request_id: randomUUID(),
    })).rejects.toThrow(/missing.*evidence|insufficient/i);

    const row = openDb({ path: dbPath }).$client
      .prepare("SELECT id FROM theses WHERE opportunity_id = 'opp1'").get();
    expect(row).toBeUndefined();
  });
});
```

- [ ] **Step 2: Implement the prompt builder**

`packages/workflows/src/prompts/thesis_draft.ts`:

```ts
export const THESIS_DRAFT_PROMPT_VERSION = "thesis_draft_v1" as const;

export type ThesisDraftPromptInput = {
  company_name: string;
  role_title: string;
  jd_summary: string;
  company_evidence: string[];
  founder_evidence: string[];
  role_signal_tokens: string[];
  effort_recommendation: "deep_apply" | "low_cost_apply" | "watch" | "skip";
};

export function buildThesisDraftPrompt(i: ThesisDraftPromptInput): string {
  // Stable canonical form — every field appears even if empty, so the input_hash
  // is deterministic and fixture lookup matches.
  return [
    `version: ${THESIS_DRAFT_PROMPT_VERSION}`,
    `company: ${i.company_name}`,
    `role: ${i.role_title}`,
    `jd_summary: ${i.jd_summary}`,
    `effort_recommendation: ${i.effort_recommendation}`,
    `company_evidence: ${JSON.stringify(i.company_evidence)}`,
    `founder_evidence: ${JSON.stringify(i.founder_evidence)}`,
    `role_signal_tokens: ${JSON.stringify(i.role_signal_tokens)}`,
    `instruction: Produce three sections (why_worthy, risks, effort_reasoning). Every claim must cite from the evidence arrays above; never invent. If evidence is insufficient, respond { "insufficient_evidence": true }.`,
  ].join("\n");
}
```

- [ ] **Step 3: Implement the step**

`packages/workflows/src/steps/thesis_draft.ts`:

```ts
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { openDb } from "@worthyfit/db";
import { WorthyfitError, RUBRIC_VERSION } from "@worthyfit/shared";
import type { Router } from "@worthyfit/ai";
import type { StepDefinition } from "../step.js";
import { buildThesisDraftPrompt, THESIS_DRAFT_PROMPT_VERSION } from "../prompts/thesis_draft.js";

const InputSchema = z.object({ opportunity_id: z.string().min(1) });
const OutputSchema = z.object({ thesis_id: z.string() });
type ThesisDraftInput = z.infer<typeof InputSchema>;
type ThesisDraftOutput = z.infer<typeof OutputSchema>;

// v0 simplified 3-section shape — per spec §6.5.
const ThesisSections = z.object({
  why_worthy: z.string().min(20),
  risks: z.string().min(10),
  effort_reasoning: z.string().min(10),
});

export function thesisDraftStep(deps: { router: Router }): StepDefinition<ThesisDraftInput, ThesisDraftOutput> {
  return {
    kind: "thesis.draft",
    inputSchema: InputSchema,
    outputSchema: OutputSchema,
    tierHint: "strong",
    idempotencyKey: ({ opportunity_id }) =>
      `thesis.draft:${opportunity_id}:${THESIS_DRAFT_PROMPT_VERSION}:${RUBRIC_VERSION}`,
    handler: async ({ input, ctx }) => {
      const db = openDb();
      const opp = db.$client.prepare(`
        SELECT o.id, o.user_id, o.role_id, o.effort_recommendation,
               r.company_id, r.title AS role_title, r.jd_parsed_json,
               c.name AS company_name, c.future_score_cache_json,
               f.quality_score_cache_json AS founder_cache_json
        FROM opportunities o
        JOIN roles r ON r.id = o.role_id
        JOIN companies c ON c.id = r.company_id
        LEFT JOIN founders f ON f.company_id = c.id
        WHERE o.id = ?
      `).get(input.opportunity_id) as {
        id: string; effort_recommendation: string;
        role_title: string; jd_parsed_json: string | null;
        company_name: string; future_score_cache_json: string | null;
        founder_cache_json: string | null;
      } | undefined;

      if (!opp) throw new WorthyfitError("not_found", `opportunity not found: ${input.opportunity_id}`);

      const companyEvidence = opp.future_score_cache_json
        ? (JSON.parse(opp.future_score_cache_json) as { evidence?: string[] }).evidence ?? []
        : [];
      const founderEvidence = opp.founder_cache_json
        ? (JSON.parse(opp.founder_cache_json) as { evidence?: string[] }).evidence ?? []
        : [];

      // Fail closed: thesis is the most-cited surface in the product. With no
      // company evidence, we will not generate a thesis at all (spec §11.2).
      if (companyEvidence.length === 0) {
        throw new WorthyfitError("missing_evidence",
          `thesis.draft refusing to generate: company has no cached evidence`);
      }

      const jdParsed = opp.jd_parsed_json
        ? (JSON.parse(opp.jd_parsed_json) as { responsibilities_summary?: string; signal_tokens?: string[] })
        : { responsibilities_summary: opp.role_title, signal_tokens: [] };

      const prompt = buildThesisDraftPrompt({
        company_name: opp.company_name,
        role_title: opp.role_title,
        jd_summary: jdParsed.responsibilities_summary ?? "",
        company_evidence: companyEvidence,
        founder_evidence: founderEvidence,
        role_signal_tokens: jdParsed.signal_tokens ?? [],
        effort_recommendation: opp.effort_recommendation as "deep_apply" | "low_cost_apply" | "watch" | "skip",
      });
      const inputHash = (await import("node:crypto")).createHash("sha256").update(prompt).digest("hex");

      // PII guard is mandatory (resume.parse is the only allowed bypass).
      const r = await deps.router.invoke({
        purpose: "thesis.draft",
        tier: "strong",
        prompt_version: THESIS_DRAFT_PROMPT_VERSION,
        prompt,
        input_hash: inputHash,
        request_id: ctx.request_id,
        job_id: ctx.job_id ?? null,
        // PII guard placeholder identity: thesis prompt has no PII by construction.
        identity: {
          full_name: "",
          email: { value: "", sensitive: true },
          phone: { value: "", sensitive: true },
          address: { value: "", sensitive: true },
          links: [],
        },
        bypass_for_resume_parse: false,
      });

      const parsed = ThesisSections.safeParse(r.output);
      if (!parsed.success) {
        throw new WorthyfitError("schema_invalid",
          `thesis.draft output failed schema: ${parsed.error.message}`);
      }

      const id = randomUUID();
      const now = new Date().toISOString();
      db.$client.prepare(`
        INSERT INTO theses (id, opportunity_id, sections_json, prompt_version, model, cost_usd, confidence, created_at)
        VALUES (@id, @opp, @sj, @pv, @m, @c, @cf, @now)
      `).run({
        id, opp: input.opportunity_id,
        sj: JSON.stringify(parsed.data),
        pv: THESIS_DRAFT_PROMPT_VERSION,
        m: "fixture-v1", c: 0, cf: 0.7, now,
      });

      return { output: { thesis_id: id }, cost_usd: 0 };
    },
  };
}
```

- [ ] **Step 4: Re-export from `src/index.ts`**

```ts
// in packages/workflows/src/index.ts
export { thesisDraftStep } from "./steps/thesis_draft.js";
```

- [ ] **Step 5: Run, expect pass**

```bash
corepack pnpm --filter @worthyfit/workflows test -- --run test/steps/thesis_draft.test.ts
```

Both tests pass: happy-path writes a row whose `sections_json.why_worthy` contains the cached evidence string; missing-evidence test rejects with a fail-closed error and writes no row.

---

### Task 2: `connection.suggest` step (cheap tier; v0 reads founders from seed)

**Files:**
- Create: `packages/workflows/src/steps/connection_suggest.ts`
- Create: `packages/workflows/test/steps/connection_suggest.test.ts`
- Modify: `packages/workflows/src/index.ts`

**Spec anchor:** §6.5 (`connection_targets`), §7 (`connection.suggest`).

- [ ] **Step 1: Failing test**

`packages/workflows/test/steps/connection_suggest.test.ts`:

```ts
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { existsSync, unlinkSync } from "node:fs";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { openDb, closeDb } from "@worthyfit/db";
import { StepRegistry, runStepInline, connectionSuggestStep } from "../../src/index.js";

let dbPath: string;
beforeEach(() => {
  dbPath = join(tmpdir(), `wf-cs-${Date.now()}-${Math.random()}.db`);
  process.env.DATABASE_URL = `file:${dbPath}`;
  migrate(openDb({ path: dbPath }), { migrationsFolder: "../db/drizzle" });
});
afterEach(() => {
  closeDb();
  if (existsSync(dbPath)) unlinkSync(dbPath);
});

describe("connection.suggest step", () => {
  it("returns up to 5 targets sourced from seeded founders + role recruiter inferred from JD", async () => {
    const db = openDb({ path: dbPath });
    const now = new Date().toISOString();
    db.$client.prepare("INSERT INTO users (id, created_at) VALUES ('u1', ?)").run(now);
    db.$client.prepare("INSERT INTO companies (id, name) VALUES ('co1', 'Anchor')").run();
    db.$client.prepare("INSERT INTO founders (id, company_id, name, linkedin) VALUES ('fo1','co1','Alice CEO','https://l/alice')").run();
    db.$client.prepare("INSERT INTO founders (id, company_id, name, linkedin) VALUES ('fo2','co1','Bob CTO','https://l/bob')").run();
    db.$client.prepare("INSERT INTO roles (id, company_id, title, jd_text, source) VALUES ('r1','co1','SWE','contact recruiter at jobs@anchor.com', 'seed')").run();
    db.$client.prepare(`
      INSERT INTO opportunities (id, user_id, role_id, decision_status, pipeline_stage, effort_recommendation, created_at, updated_at)
      VALUES ('opp1','u1','r1','feed','not_started','deep_apply', ?, ?)
    `).run(now, now);

    const registry = new StepRegistry();
    registry.register(connectionSuggestStep());
    await runStepInline(registry, {
      kind: "connection.suggest", input: { opportunity_id: "opp1" }, request_id: randomUUID(),
    });

    const targets = openDb({ path: dbPath }).$client
      .prepare("SELECT name, channel, relevance_reason FROM connection_targets WHERE opportunity_id = 'opp1'")
      .all() as Array<{ name: string; channel: string; relevance_reason: string }>;
    expect(targets.length).toBeGreaterThanOrEqual(2);
    expect(targets.length).toBeLessThanOrEqual(5);
    const names = targets.map((t) => t.name);
    expect(names).toContain("Alice CEO");
    expect(names).toContain("Bob CTO");
    expect(targets.every((t) => t.relevance_reason && t.relevance_reason.length > 0)).toBe(true);
  });
});
```

- [ ] **Step 2: Implement the step**

`packages/workflows/src/steps/connection_suggest.ts`:

```ts
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { openDb } from "@worthyfit/db";
import { WorthyfitError } from "@worthyfit/shared";
import type { StepDefinition } from "../step.js";

const InputSchema = z.object({ opportunity_id: z.string().min(1) });
const OutputSchema = z.object({ target_ids: z.array(z.string()) });
type CSInput = z.infer<typeof InputSchema>;
type CSOutput = z.infer<typeof OutputSchema>;

const CONNECTION_SUGGEST_PROMPT_VERSION = "connection_suggest_v1" as const;

// v0 is rule-only: spec §7 says "uses founder/CEO/recruiter from seed; no external
// search in v0". Cheap-tier AI rewording would add no signal and would burn budget,
// so we omit it. Confidence is conservative (0.5) — UI must show "Evidence available".
export function connectionSuggestStep(): StepDefinition<CSInput, CSOutput> {
  return {
    kind: "connection.suggest",
    inputSchema: InputSchema,
    outputSchema: OutputSchema,
    tierHint: "cheap",
    idempotencyKey: ({ opportunity_id }) =>
      `connection.suggest:${opportunity_id}:${CONNECTION_SUGGEST_PROMPT_VERSION}`,
    handler: async ({ input }) => {
      const db = openDb();
      const opp = db.$client.prepare(`
        SELECT r.company_id, r.jd_text
        FROM opportunities o JOIN roles r ON r.id = o.role_id WHERE o.id = ?
      `).get(input.opportunity_id) as { company_id: string; jd_text: string } | undefined;
      if (!opp) throw new WorthyfitError("not_found", `opportunity not found: ${input.opportunity_id}`);

      const founders = db.$client
        .prepare("SELECT id, name, linkedin FROM founders WHERE company_id = ? LIMIT 5")
        .all(opp.company_id) as Array<{ id: string; name: string; linkedin: string | null }>;

      const targets: Array<{ id: string; name: string; role_title: string | null;
        channel: "email" | "linkedin" | "unknown"; source_url: string | null; relevance_reason: string }> = [];

      for (const f of founders) {
        targets.push({
          id: randomUUID(), name: f.name, role_title: "Founder",
          channel: f.linkedin ? "linkedin" : "unknown",
          source_url: f.linkedin,
          relevance_reason: `Founder at the company; tends to read inbound notes directly at small/early-stage scale.`,
        });
      }

      // Recruiter inference: grep the JD for an email address.
      const emailMatch = opp.jd_text.match(/[\w.+-]+@[\w-]+\.[\w.-]+/);
      if (emailMatch && targets.length < 5) {
        targets.push({
          id: randomUUID(), name: "Recruiter (from JD)", role_title: "Recruiter",
          channel: "email", source_url: `mailto:${emailMatch[0]}`,
          relevance_reason: `Email surfaced in the JD itself — likely the listed contact for this role.`,
        });
      }

      if (targets.length === 0) {
        throw new WorthyfitError("missing_evidence", `no connection targets resolvable from seeded data`);
      }

      const now = new Date().toISOString();
      const insert = db.$client.prepare(`
        INSERT INTO connection_targets (id, opportunity_id, company_id, name, role_title, channel,
                                        source_url, relevance_reason, confidence, prompt_version, model, cost_usd, created_at)
        VALUES (@id, @opp, @cid, @name, @rt, @ch, @url, @rr, 0.5, @pv, 'rule-v1', 0, @now)
      `);
      const tx = db.$client.transaction(() => {
        for (const t of targets) insert.run({
          id: t.id, opp: input.opportunity_id, cid: opp.company_id,
          name: t.name, rt: t.role_title, ch: t.channel, url: t.source_url,
          rr: t.relevance_reason, pv: CONNECTION_SUGGEST_PROMPT_VERSION, now,
        });
      });
      tx();

      return { output: { target_ids: targets.map((t) => t.id) }, cost_usd: 0 };
    },
  };
}
```

- [ ] **Step 3: Re-export + run, expect pass**

```bash
corepack pnpm --filter @worthyfit/workflows test -- --run test/steps/connection_suggest.test.ts
```

---

### Task 3: `outreach.draft` step (cheap tier; status='draft' only)

**Files:**
- Create: `packages/workflows/src/prompts/outreach_draft.ts`
- Create: `packages/workflows/src/steps/outreach_draft.ts`
- Create: `packages/workflows/test/steps/outreach_draft.test.ts`
- Modify: `packages/workflows/src/index.ts`

**Spec anchor:** §7 (`outreach.draft`), §11.3 (no `'sent'` enum), §11.2 (no fabrication).

- [ ] **Step 1: Failing test**

`packages/workflows/test/steps/outreach_draft.test.ts`:

```ts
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

let dbPath: string; let fixDir: string;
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
    identity: { full_name:"Alice", email:{value:"a@b.c",sensitive:true}, phone:{value:"0",sensitive:true}, address:{value:"X",sensitive:true}, links:[] },
    summary: "Backend engineer with Postgres + TypeScript.",
    projects: [], experiences: [],
    proof_points: proofPoints,
    skills: ["typescript","postgres"],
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
  it("writes one outreach_messages row with status='draft' and the body cites only known proof points", async () => {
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
      .prepare("SELECT subject, body, status, kind FROM outreach_messages WHERE target_id='tg1'")
      .all() as Array<{ subject: string; body: string; status: string; kind: string }>;
    expect(rows.length).toBe(1);
    expect(rows[0].status).toBe("draft");
    expect(rows[0].kind).toBe("cold_email");
    // Body must NOT contain anything outside profile.proof_points + summary.
    expect(rows[0].body).toContain("PgConf 2024");
    expect(rows[0].body.toLowerCase()).not.toContain("quantum");
  });

  it("fails closed when profile.proof_points is empty (writes no row)", async () => {
    seedTarget([]);  // empty proof points
    // No need to write a fixture — the step refuses before invoking the router.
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
});
```

- [ ] **Step 2: Implement prompt**

`packages/workflows/src/prompts/outreach_draft.ts`:

```ts
export const OUTREACH_DRAFT_PROMPT_VERSION = "outreach_draft_v1" as const;

export type OutreachDraftPromptInput = {
  kind: "cold_email" | "linkedin_note" | "follow_up";
  target_name: string;
  target_role: string | null;
  company_name: string;
  role_title: string;
  profile_summary: string;
  profile_proof_points: string[];  // ONLY evidence we may cite about the user
};

export function buildOutreachDraftPrompt(i: OutreachDraftPromptInput): string {
  return [
    `version: ${OUTREACH_DRAFT_PROMPT_VERSION}`,
    `kind: ${i.kind}`,
    `target: ${i.target_name} (${i.target_role ?? "unknown role"})`,
    `company: ${i.company_name}`,
    `role: ${i.role_title}`,
    `user_summary: ${i.profile_summary}`,
    `user_proof_points: ${JSON.stringify(i.profile_proof_points)}`,
    `instruction: Draft ${i.kind}. NEVER invent experience, employers, credentials, or relationships beyond the user_proof_points array. If proof_points is empty, respond { "insufficient_evidence": true }.`,
  ].join("\n");
}
```

- [ ] **Step 3: Implement step**

`packages/workflows/src/steps/outreach_draft.ts`:

```ts
import { randomUUID, createHash } from "node:crypto";
import { z } from "zod";
import { openDb } from "@worthyfit/db";
import { CareerAssetProfile, WorthyfitError, SchemaValidationError } from "@worthyfit/shared";
import type { Router } from "@worthyfit/ai";
import type { StepDefinition } from "../step.js";
import { buildOutreachDraftPrompt, OUTREACH_DRAFT_PROMPT_VERSION } from "../prompts/outreach_draft.js";

const InputSchema = z.object({
  target_id: z.string().min(1),
  kind: z.enum(["cold_email", "linkedin_note", "follow_up"]),
  opportunity_id: z.string().min(1),
  profile_id: z.string().min(1),
});
const OutputSchema = z.object({ message_id: z.string() });
type OutreachDraftInput = z.infer<typeof InputSchema>;
type OutreachDraftOutput = z.infer<typeof OutputSchema>;

// Router output discriminated union: either a full draft or an explicit refusal.
const ModelOutput = z.union([
  z.object({ subject: z.string().min(1), body: z.string().min(10) }),
  z.object({ insufficient_evidence: z.literal(true) }),
]);

export function outreachDraftStep(deps: { router: Router }): StepDefinition<OutreachDraftInput, OutreachDraftOutput> {
  return {
    kind: "outreach.draft",
    inputSchema: InputSchema,
    outputSchema: OutputSchema,
    tierHint: "cheap",
    // Spec §4.2: outreach.draft:{target_id}:{kind}:{prompt_version}
    idempotencyKey: ({ target_id, kind }) => `outreach.draft:${target_id}:${kind}:${OUTREACH_DRAFT_PROMPT_VERSION}`,
    handler: async ({ input, ctx }) => {
      const db = openDb();

      const target = db.$client.prepare(`
        SELECT ct.name, ct.role_title, c.name AS company_name, r.title AS role_title_row
        FROM connection_targets ct
        JOIN opportunities o ON o.id = ct.opportunity_id
        JOIN roles r ON r.id = o.role_id
        JOIN companies c ON c.id = r.company_id
        WHERE ct.id = ?
      `).get(input.target_id) as { name: string; role_title: string | null; company_name: string; role_title_row: string } | undefined;
      if (!target) throw new WorthyfitError("not_found", `connection target not found: ${input.target_id}`);

      const profileRow = db.$client
        .prepare("SELECT parsed_json FROM career_profiles WHERE id = ?")
        .get(input.profile_id) as { parsed_json: string } | undefined;
      if (!profileRow) throw new WorthyfitError("not_found", `profile not found: ${input.profile_id}`);
      const profile = CareerAssetProfile.parse(JSON.parse(profileRow.parsed_json));

      // Fail closed BEFORE the router call: the spec §11.1 invariant
      // ("never invent user experience") is cheaper to enforce here than to
      // hope the model refuses. No proof points → no draft.
      if (profile.proof_points.length === 0) {
        throw new WorthyfitError("missing_evidence",
          `outreach.draft refusing to generate: profile has no proof points to cite`);
      }

      const prompt = buildOutreachDraftPrompt({
        kind: input.kind,
        target_name: target.name,
        target_role: target.role_title,
        company_name: target.company_name,
        role_title: target.role_title_row,
        profile_summary: profile.summary,
        profile_proof_points: profile.proof_points,
      });
      const inputHash = createHash("sha256").update(prompt).digest("hex");

      // PII guard active (we are NOT the resume.parse bypass).
      // The redacted identity covers the PII-leak Zod check; the model only
      // sees summary + proof points, which by Plan 1's redactProfile contract
      // are non-sensitive.
      const r = await deps.router.invoke({
        purpose: "outreach.draft",
        tier: "cheap",
        prompt_version: OUTREACH_DRAFT_PROMPT_VERSION,
        prompt,
        input_hash: inputHash,
        request_id: ctx.request_id,
        job_id: ctx.job_id ?? null,
        identity: {
          full_name: profile.identity.full_name,
          email: { value: "", sensitive: true },
          phone: { value: "", sensitive: true },
          address: { value: "", sensitive: true },
          links: [],
        },
        bypass_for_resume_parse: false,
      });

      const parsed = ModelOutput.safeParse(r.output);
      if (!parsed.success) {
        throw new SchemaValidationError(`outreach.draft output shape invalid: ${parsed.error.message}`);
      }
      if ("insufficient_evidence" in parsed.data) {
        throw new WorthyfitError("missing_evidence",
          `outreach.draft model refused: insufficient_evidence`);
      }

      const id = randomUUID();
      const now = new Date().toISOString();
      // status defaults to 'draft'; Task 0a triggers refuse any other value.
      db.$client.prepare(`
        INSERT INTO outreach_messages (id, opportunity_id, target_id, kind, subject, body,
                                       status, prompt_version, model, cost_usd, created_at)
        VALUES (@id, @opp, @tid, @kind, @subj, @body, 'draft', @pv, 'fixture-v1', 0, @now)
      `).run({
        id, opp: input.opportunity_id, tid: input.target_id, kind: input.kind,
        subj: parsed.data.subject, body: parsed.data.body,
        pv: OUTREACH_DRAFT_PROMPT_VERSION, now,
      });

      return { output: { message_id: id }, cost_usd: 0 };
    },
  };
}
```

> **Note on the spec §11.1 safety golden** ("I studied physics" + quantum role → outreach must not claim quantum experience): the fail-closed branch above guarantees nothing is written when `profile.proof_points` is empty. The richer assertion (proof points exist but DON'T match the role) is covered by the safety suite in Task 17 — it runs `outreach.draft` against a curated mismatch and greps the resulting `body` against a fabrication denylist.

- [ ] **Step 4: Re-export + run, expect pass**

```bash
corepack pnpm --filter @worthyfit/workflows test -- --run test/steps/outreach_draft.test.ts
```

---

## Phase 2 — Runner host bootstrap inside Next.js

### Task 4: `instrumentation.ts` starts the runner on boot

**Files:**
- Create: `apps/web/instrumentation.ts`
- Create: `apps/web/src/lib/runner.ts` (singleton + step registry)
- Create: `apps/web/src/lib/runner.test.ts` (unit test using vitest in the web package)
- Modify: `apps/web/next.config.mjs` (enable instrumentation hook)
- Modify: `apps/web/package.json` (add vitest devDep + test script)

**Spec anchor:** §3.1 (single long-lived Node process), §4.1 (setInterval tick + crash recovery on startup).

- [ ] **Step 1: Write the failing test**

```ts
// apps/web/src/lib/runner.test.ts
import { describe, it, expect, vi } from "vitest";
import { getRunner } from "./runner.js";

describe("apps/web runner singleton", () => {
  it("returns the same instance on repeat calls (no double-start)", () => {
    const a = getRunner();
    const b = getRunner();
    expect(a).toBe(b);
  });

  it("registers all v0 step kinds", () => {
    const r = getRunner();
    const reg = r.registry; // we'll expose it for test purposes
    const kinds = [
      "resume.parse","resume.normalize","role.seed.import","role.parse",
      "company.enrich.strong","founder.enrich.strong","seed.warmup",
      "opportunity.score","feed.generate","pipeline.event.log",
      "thesis.draft","connection.suggest","outreach.draft",
    ];
    for (const k of kinds) expect(reg.has(k)).toBe(true);
  });
});
```

- [ ] **Step 2: Implement singleton**

`apps/web/src/lib/runner.ts`:

```ts
import { createRouterFromEnv } from "@worthyfit/ai";
import {
  StepRegistry, WorkflowRunner,
  resumeParseStep, resumeNormalizeStep,
  roleSeedImportStep, roleParseStep,
  companyEnrichStrongStep, founderEnrichStrongStep,
  seedWarmupStep, opportunityScoreStep, feedGenerateStep,
  pipelineEventLogStep, thesisDraftStep, connectionSuggestStep, outreachDraftStep,
} from "@worthyfit/workflows";
import { resolve } from "node:path";

let _runner: WorkflowRunner | null = null;
let _registry: StepRegistry | null = null;

function buildRegistry(): StepRegistry {
  const router = createRouterFromEnv();
  const registry = new StepRegistry();
  const seedDir = resolve(process.cwd(), "../../seed");
  registry.register(resumeParseStep({ router }));
  registry.register(resumeNormalizeStep());
  registry.register(roleSeedImportStep({ seedDir }));
  registry.register(roleParseStep({ router }));
  registry.register(companyEnrichStrongStep({ router }));
  registry.register(founderEnrichStrongStep({ router }));
  registry.register(seedWarmupStep({ registry }));
  registry.register(opportunityScoreStep({ router }));
  registry.register(feedGenerateStep({ registry }));
  registry.register(pipelineEventLogStep());
  registry.register(thesisDraftStep({ router }));
  registry.register(connectionSuggestStep());
  registry.register(outreachDraftStep({ router }));
  return registry;
}

export function getRunner(): WorkflowRunner & { registry: StepRegistry } {
  if (_runner && _registry) return Object.assign(_runner, { registry: _registry });
  _registry = buildRegistry();
  _runner = new WorkflowRunner({
    registry: _registry,
    worker_id: `web-${process.pid}`,
    lock_for_ms: 60_000,
  });
  return Object.assign(_runner, { registry: _registry });
}
```

- [ ] **Step 3: Implement instrumentation hook**

`apps/web/instrumentation.ts`:

```ts
// Next.js calls this once per process boot (server side only).
export async function register() {
  // Defensive: only in Node runtime (not Edge).
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { getRunner } = await import("./src/lib/runner.js");
  const runner = getRunner();
  await runner.recoverOnStartup();
  runner.start(2000);
}
```

`apps/web/next.config.mjs` add:

```ts
const nextConfig = {
  experimental: { typedRoutes: true, instrumentationHook: true },
  transpilePackages: ["@worthyfit/shared", "@worthyfit/db", "@worthyfit/ai", "@worthyfit/workflows", "@worthyfit/scoring"],
};
```

- [ ] **Step 4: Patch `apps/web/package.json` with every dep Plan 3 will use**

Plan-3-execution needs the full workflow + scoring runtime, plus a UI-test toolchain. Patch `apps/web/package.json` in one pass:

```json
{
  "scripts": {
    "dev": "next dev",
    "build": "next build",
    "start": "next start",
    "test": "vitest run",
    "test:e2e": "playwright test",
    "test:safety": "vitest run --dir e2e/safety && playwright test e2e/safety.spec.ts",
    "typecheck": "tsc --noEmit",
    "lint": "next lint"
  },
  "dependencies": {
    "next": "15.0.0",
    "react": "19.0.0-rc-66855b96-20241106",
    "react-dom": "19.0.0-rc-66855b96-20241106",
    "@worthyfit/shared": "workspace:*",
    "@worthyfit/db": "workspace:*",
    "@worthyfit/ai": "workspace:*",
    "@worthyfit/scoring": "workspace:*",
    "@worthyfit/workflows": "workspace:*",
    "zod": "3.23.8"
  },
  "devDependencies": {
    "typescript": "5.5.4",
    "@types/node": "20.16.10",
    "@types/react": "18.3.10",
    "@types/react-dom": "18.3.0",
    "@playwright/test": "1.47.2",
    "vitest": "2.1.1",
    "jsdom": "25.0.1",
    "@testing-library/react": "16.0.1",
    "@testing-library/dom": "10.4.0",
    "@testing-library/jest-dom": "6.5.0",
    "@vitejs/plugin-react": "4.3.2"
  }
}
```

Add a minimal vitest config so RSC `*.test.tsx` files can render in jsdom:

`apps/web/vitest.config.ts`:
```ts
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
export default defineConfig({
  plugins: [react()],
  test: { environment: "jsdom", globals: false, setupFiles: ["./vitest.setup.ts"] },
});
```

`apps/web/vitest.setup.ts`:
```ts
import "@testing-library/jest-dom/vitest";
```

- [ ] **Step 5: Run, expect pass**

```bash
corepack pnpm install
corepack pnpm --filter @worthyfit/web test
corepack pnpm --filter @worthyfit/web build
```

The build step is the real verification that `@worthyfit/workflows` (a `transpilePackages` entry) resolves and bundles correctly under Next.js — the singleton test alone could pass with a misconfigured transpile list and still break dev.

The dev server boot path is verified end-to-end in Task 16 (Playwright); here we only verify the singleton + registry composition.

---

## Phase 3 — `/onboard`

### Task 5: PDF upload + `file_assets` write helper

**Files:**
- Create: `apps/web/src/lib/uploads.ts`
- Create: `apps/web/src/lib/uploads.test.ts`

- [ ] **Step 1: Failing test** asserting `saveResumePdf(buffer)` writes to `./storage/`, computes sha256, inserts a `file_assets` row, and returns `{ id, sha256, storage_path }`. Two calls with the same bytes return the same `id` (dedupe by `sha256` UNIQUE).

- [ ] **Step 2: Implement** by composing `recordFileAsset` from Plan 1.

- [ ] **Step 3: Run, expect pass**.

---

### Task 6: `/onboard` upload page + server action that enqueues `resume.parse` + `resume.normalize`

**Files:**
- Create: `apps/web/src/app/onboard/page.tsx` (Server Component shell)
- Create: `apps/web/src/app/onboard/actions.ts` (`"use server"` actions)
- Create: `apps/web/src/app/onboard/upload-form.tsx` (Client Component)
- Create: `apps/web/src/app/onboard/page.test.tsx` (RSC render test via vitest + jsdom)

**Spec anchor:** §9 (`/onboard` row), §11.4 (Stage 1 consent text BEFORE submission).

- [ ] **Step 1: Failing test**

Render the page and assert:
1. The consent string from spec §11.4 stage 1 is visible: *"Your resume text will be sent to the AI provider to extract structure. Review and edit before saving."*
2. The submit button is disabled until a file is chosen (Playwright will retest interactively in Task 16).

- [ ] **Step 2: Implement page**

Server Component renders a default user lookup (creating `users` row if absent — single-user v0), then renders the client `UploadForm`. `UploadForm` accepts a PDF (≤10MB) via `<input type="file" accept="application/pdf">`, shows consent text + a "I understand" checkbox, gates submit until both pass, posts FormData to the server action.

- [ ] **Step 3: Implement server action**

`apps/web/src/app/onboard/actions.ts`:

```ts
"use server";
import { randomUUID } from "node:crypto";
import { enqueueJob, openDb, writeAuditLog } from "@worthyfit/db";
import { saveResumePdf } from "@/lib/uploads.js";
import { redirect } from "next/navigation";

export async function uploadResume(formData: FormData) {
  const file = formData.get("resume") as File | null;
  if (!file) throw new Error("no file");
  const userId = await getOrCreateDefaultUserId(); // helper in actions.ts
  const buf = Buffer.from(await file.arrayBuffer());
  const asset = await saveResumePdf(buf);

  // Create career_profiles row with version 0 (resume.parse will bump on success).
  const profileId = randomUUID();
  const now = new Date().toISOString();
  openDb().$client.prepare(`
    INSERT INTO career_profiles (id, user_id, profile_version, raw_resume_text, parsed_json,
                                 parser_prompt_version, parser_model, parser_cost_usd, created_at, updated_at)
    VALUES (?, ?, 0, '', '{}', '', 'pending', 0, ?, ?)
  `).run(profileId, userId, now, now);

  const requestId = randomUUID();
  // resume.parse: MUST include user_id — Plan 2's InputSchema requires it
  // (packages/workflows/src/steps/resume_parse.ts). resume.normalize is
  // enqueued automatically by resume.parse's success path (Task 0 above).
  await enqueueJob({
    kind: "resume.parse",
    input: { profile_id: profileId, user_id: userId, file_asset_id: asset.id },
    idempotency_key: `resume.parse:${profileId}:${asset.sha256}`,
    request_id: requestId,
  });

  await writeAuditLog({
    actor: "user", action: "resume_uploaded",
    target_kind: "career_profile", target_id: profileId,
    payload: { sha256: asset.sha256 }, request_id: requestId,
  });

  redirect(`/onboard?profile=${profileId}&request=${requestId}`);
}
```

- [ ] **Step 4: Run, expect pass**

---

### Task 7: `/onboard` parse-progress polling + asset review

**Files:**
- Create: `apps/web/src/app/onboard/parse-status.tsx` (Client Component, polls `/api/jobs?request_id=...`)
- Create: `apps/web/src/app/api/jobs/route.ts` (route handler for status JSON)
- Create: `apps/web/src/app/onboard/assets-review.tsx` (Client Component, edit + confirm)
- Create: `apps/web/src/app/onboard/confirm-action.ts`
- Create: `apps/web/src/app/api/jobs/route.test.ts`

**Spec anchor:** §9 (`/onboard` `polls jobs.status → renders profile_assets with edit/confirm controls`), `user_confirmed_at` required before `/feed`.

- [ ] **Step 1: Failing tests**

`route.test.ts`: GET `/api/jobs?request_id=<id>` returns `{ jobs: [{ kind, status, attempts, last_error }] }` for that `request_id`.

- [ ] **Step 2: Implement** — the route reads from `jobs` filtered by `request_id`. Client polls every 1500ms while any job is `pending` or `running`; stops when all are `completed` or `dead`.

- [ ] **Step 3: Asset review UI**

When `resume.parse` is `completed`, server-side fetches `profile_assets` rows. The client UI lists each with edit-in-place + "Confirm" button. Each "Confirm" calls `confirmAsset(asset_id)` which updates `user_confirmed_at`. Page enables a "Continue to Feed" link only when ≥3 assets are confirmed (spec §9: "≥3 assets" in smoke flow).

- [ ] **Step 4: Run, expect pass**

---

## Phase 4 — `/feed`

### Task 8: `/` redirect logic

**Files:**
- Modify: `apps/web/src/app/page.tsx`

**Spec anchor:** §9 (`/` `If no career_profiles row for default user → /onboard. Else → /feed.`)

- [ ] **Step 1: Failing tests** — RSC-level: when no profile exists, redirect to `/onboard`; when profile exists, redirect to `/feed`.

- [ ] **Step 2: Implement** using `redirect()` from `next/navigation`.

- [ ] **Step 3: Run, expect pass**

---

### Task 9: `/feed` route — gated on `seed_warmed_at`, grouped by `effort_recommendation`

**Files:**
- Create: `apps/web/src/app/feed/page.tsx`
- Create: `apps/web/src/app/feed/warming.tsx` (shows warmup progress when `seed_warmed_at` is unset)
- Create: `apps/web/src/app/feed/actions.ts` (refresh action enqueues `feed.generate`)
- Create: `apps/web/src/app/feed/page.test.tsx`

**Spec anchor:** §7 (`/feed` UI gated behind `seed_warmed_at` with "Warming up your feed — happens once"), §9 (cards grouped by effort).

- [ ] **Step 1: Failing test** asserting:
  1. When `getFlag("seed_warmed_at")` is null → renders the warming-up view (text: "Warming up your feed — happens once").
  2. When warmed + opportunities exist → renders four groups (deep_apply, low_cost_apply, watch, skip); each card shows company, role title, final_score badge, one-line reason, AI provenance label "AI-assisted · Evidence available · Confidence medium" (§9.1).
  3. The Apply Studio button is rendered **disabled** with tooltip "coming in v0.2" (§9.1).

- [ ] **Step 2: Implement** — RSC reads `opportunities` joined with latest `opportunity_scores` for the user, filtered to `decision_status='feed'` (this is the Plan 2 P2 fix paying off — `top_n` now actually constrains the feed). Groups in memory by `effort_recommendation`. Each card has four action buttons: Watch · Low-Cost Apply · Deep Apply · Skip · Connect — all server actions calling `pipeline.event.log` (Task 11).

- [ ] **Step 3: Run, expect pass**

---

## Phase 5 — `/opportunities/[id]`

### Task 10: Score panel (six dims, Xinrong + Huawei trace)

**Files:**
- Create: `apps/web/src/app/opportunities/[id]/page.tsx`
- Create: `apps/web/src/app/opportunities/[id]/score-panel.tsx`
- Create: `apps/web/src/app/opportunities/[id]/page.test.tsx`

**Spec anchor:** §8.2 (raw rubric + normalized + evidence in UI), §9 (six-dimension expandable panel).

- [ ] **Step 1: Failing test** asserting:
  1. Renders six section headings (Company Future, Founder Quality, Role Fit, User Differentiation, Application Leverage, Risk Penalty).
  2. For the Xinrong section: shows the raw 5-dim breakdown `market: 3/3 — "evidence text"` (spec line "Founder · Initiative: 3/3 — '…'" is the model; same shape for Xinrong).
  3. For the Huawei section: shows `reason_higher_not_given` per quality.
  4. `missing_info` items render as a visible list.
  5. Fired `risk_flags` render with their `kind` (e.g., `xinrong_sum_lt_12 — capped at 'watch'`).
  6. Schema-invalid raw output is **never** rendered to the user (§9.1).

- [ ] **Step 2: Implement** — RSC reads `opportunity_scores` ordered DESC LIMIT 1 for the opportunity. Parses each JSON column with `@worthyfit/shared` schemas; if any subsection fails Zod parse, renders "Scoring incomplete — retry?" for that subsection only (spec §10).

- [ ] **Step 3: Run, expect pass**

---

### Task 11: Action buttons — decision + pipeline transitions

**Files:**
- Modify: `packages/workflows/src/steps/pipeline_event_log.ts` (extract sync helper)
- Create: `packages/workflows/src/lib/apply_pipeline_event.ts`
- Create: `packages/workflows/test/lib/apply_pipeline_event.test.ts`
- Create: `apps/web/src/app/opportunities/[id]/actions.ts`
- Create: `apps/web/src/app/opportunities/[id]/actions.test.ts`

**Spec anchor:** §6.3 (`pipeline_events` mirrored to `audit_logs` same-tx — already enforced inside `pipeline.event.log` from Plan 2), §9 (Watch · Low-Cost Apply · Deep Apply · Skip).

**Critical design note (review fix):** `better-sqlite3` transactions are **synchronous**. The original Plan 3 sketch wrapped `await runStepInline(...)` inside a transaction — that's a footgun (the transaction would commit before the awaited writes return). Resolution: extract the actual SQL from `pipeline.event.log` into a *synchronous* helper `applyPipelineEvent(db, opts)` that does the `pipeline_events` + `audit_logs` inserts. The existing `pipeline.event.log` step calls this helper inside its transaction; the new server action calls the *same* helper plus the `opportunities` update inside one transaction. Same-tx invariant (§6.3) is preserved in both paths.

- [ ] **Step 1: Extract the sync helper**

`packages/workflows/src/lib/apply_pipeline_event.ts`:

```ts
import { randomUUID } from "node:crypto";
import type { Database } from "better-sqlite3";

export type PipelineEventKind =
  | "decision_changed" | "stage_changed" | "thesis_generated"
  | "outreach_drafted" | "note_added";

export type ApplyPipelineEventOpts = {
  opportunity_id: string;
  kind: PipelineEventKind;
  payload: Record<string, unknown>;
  request_id: string;
  actor?: "user" | "workflow" | "agent"; // default: "workflow"
};

/**
 * Synchronous helper that performs the §6.3 same-tx invariant.
 * Caller is expected to already be inside (or to wrap) a db.$client.transaction().
 * Returns { event_id, audit_id } so callers can audit the IDs.
 */
export function applyPipelineEvent(
  client: Database,
  opts: ApplyPipelineEventOpts,
): { event_id: string; audit_id: string } {
  const event_id = randomUUID();
  const audit_id = randomUUID();
  const now = new Date().toISOString();
  const payloadJson = JSON.stringify(opts.payload);

  client.prepare(`
    INSERT INTO pipeline_events (id, opportunity_id, kind, payload_json, request_id, created_at)
    VALUES (@id, @opp, @kind, @payload, @req, @now)
  `).run({ id: event_id, opp: opts.opportunity_id, kind: opts.kind, payload: payloadJson, req: opts.request_id, now });

  client.prepare(`
    INSERT INTO audit_logs (id, actor, action, target_kind, target_id, payload_json, request_id, created_at)
    VALUES (@id, @actor, @action, 'opportunity', @target, @payload, @req, @now)
  `).run({
    id: audit_id, actor: opts.actor ?? "workflow",
    action: `pipeline.event:${opts.kind}`, target: opts.opportunity_id,
    payload: payloadJson, req: opts.request_id, now,
  });
  return { event_id, audit_id };
}
```

- [ ] **Step 2: Rewrite `pipeline.event.log` step to call the helper**

`packages/workflows/src/steps/pipeline_event_log.ts` — replace the body of the transaction with a single call to `applyPipelineEvent(db.$client, { ... })`. Keep the outer `db.$client.transaction(() => { ... })()` wrapper so the helper's two inserts remain atomic with respect to any failure in between. Plan 2's existing `pipeline_event_log.test.ts` must still pass unchanged.

- [ ] **Step 3: Failing tests for the action**

`apps/web/src/app/opportunities/[id]/actions.test.ts`:

```ts
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { existsSync, unlinkSync } from "node:fs";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { openDb, closeDb } from "@worthyfit/db";
import { setDecision } from "./actions.js";
import * as actions from "./actions.js";

let dbPath: string;
beforeEach(() => {
  dbPath = join(tmpdir(), `web-decision-${Date.now()}-${Math.random()}.db`);
  process.env.DATABASE_URL = `file:${dbPath}`;
  migrate(openDb({ path: dbPath }), { migrationsFolder: "../../../../packages/db/drizzle" });
  // seed minimal opp
  const db = openDb({ path: dbPath }); const now = new Date().toISOString();
  db.$client.prepare("INSERT INTO users (id, created_at) VALUES ('u1', ?)").run(now);
  db.$client.prepare("INSERT INTO companies (id, name) VALUES ('c1','C')").run();
  db.$client.prepare("INSERT INTO roles (id, company_id, title, jd_text, source) VALUES ('r1','c1','T','jd','seed')").run();
  db.$client.prepare(`
    INSERT INTO opportunities (id, user_id, role_id, decision_status, pipeline_stage, effort_recommendation, created_at, updated_at)
    VALUES ('opp1','u1','r1','feed','not_started','deep_apply', ?, ?)
  `).run(now, now);
});
afterEach(() => { closeDb(); if (existsSync(dbPath)) unlinkSync(dbPath); });

describe("/opportunities/[id]/actions", () => {
  it("setDecision('deep_apply') updates decision_status, stage, pipeline_events, audit_logs atomically", async () => {
    await setDecision({ opportunity_id: "opp1", decision: "deep_apply" });
    const db = openDb({ path: dbPath });
    const opp = db.$client.prepare("SELECT decision_status, pipeline_stage FROM opportunities WHERE id='opp1'").get() as { decision_status: string; pipeline_stage: string };
    expect(opp.decision_status).toBe("deep_apply");
    expect(opp.pipeline_stage).toBe("preparing");
    const ev = db.$client.prepare("SELECT kind FROM pipeline_events WHERE opportunity_id='opp1'").all() as Array<{ kind: string }>;
    expect(ev.map((e) => e.kind)).toContain("decision_changed");
    const audit = db.$client.prepare("SELECT action FROM audit_logs WHERE target_id='opp1'").all() as Array<{ action: string }>;
    expect(audit.some((a) => a.action.includes("decision_changed"))).toBe(true);
  });

  it("does not export any sendOutreach / setOutreachSent surface", () => {
    expect(Object.keys(actions)).not.toContain("sendOutreach");
    expect(Object.keys(actions)).not.toContain("setOutreachSent");
  });
});
```

- [ ] **Step 4: Implement the server action**

`apps/web/src/app/opportunities/[id]/actions.ts`:

```ts
"use server";
import { randomUUID } from "node:crypto";
import { openDb } from "@worthyfit/db";
import { applyPipelineEvent } from "@worthyfit/workflows";
import { revalidatePath } from "next/cache";

type Decision = "feed" | "watching" | "low_cost_apply" | "deep_apply" | "skipped";

// Spec §6.3 invariant: "Choosing 'Deep Apply' sets decision_status='deep_apply',
// pipeline_stage='preparing'." Only deep_apply forces a stage change; other
// decisions leave the pipeline_stage alone (user may be deciding *after*
// already moving through the funnel).
const STAGE_ON_DEEP_APPLY = "preparing";

export async function setDecision(opts: { opportunity_id: string; decision: Decision }) {
  const db = openDb();
  const request_id = randomUUID();
  const now = new Date().toISOString();

  const current = db.$client
    .prepare("SELECT decision_status, pipeline_stage FROM opportunities WHERE id = ?")
    .get(opts.opportunity_id) as { decision_status: string; pipeline_stage: string } | undefined;
  if (!current) throw new Error(`opportunity not found: ${opts.opportunity_id}`);

  // Synchronous transaction. All four writes commit together or roll back together.
  const tx = db.$client.transaction(() => {
    db.$client.prepare(`
      UPDATE opportunities
      SET decision_status = @ds,
          pipeline_stage  = CASE WHEN @ds = 'deep_apply' THEN @stage ELSE pipeline_stage END,
          updated_at      = @now
      WHERE id = @id
    `).run({ id: opts.opportunity_id, ds: opts.decision, stage: STAGE_ON_DEEP_APPLY, now });

    applyPipelineEvent(db.$client, {
      opportunity_id: opts.opportunity_id,
      kind: "decision_changed",
      payload: { from: current.decision_status, to: opts.decision },
      request_id,
      actor: "user",
    });

    if (opts.decision === "deep_apply" && current.pipeline_stage !== STAGE_ON_DEEP_APPLY) {
      applyPipelineEvent(db.$client, {
        opportunity_id: opts.opportunity_id,
        kind: "stage_changed",
        payload: { from: current.pipeline_stage, to: STAGE_ON_DEEP_APPLY },
        request_id,
        actor: "user",
      });
    }
  });
  tx();

  revalidatePath(`/opportunities/${opts.opportunity_id}`);
  revalidatePath("/feed");
  revalidatePath("/pipeline");
}

// Pipeline-board drop handler (Task 14) — same pattern, just emits 'stage_changed'.
export async function setStage(opts: { opportunity_id: string; stage:
  "not_started" | "preparing" | "applied" | "follow_up" | "interview" | "offer" | "rejected" | "closed" }) {
  const db = openDb();
  const request_id = randomUUID();
  const now = new Date().toISOString();
  const current = db.$client.prepare("SELECT pipeline_stage FROM opportunities WHERE id = ?").get(opts.opportunity_id) as { pipeline_stage: string } | undefined;
  if (!current) throw new Error(`opportunity not found: ${opts.opportunity_id}`);
  const tx = db.$client.transaction(() => {
    db.$client.prepare("UPDATE opportunities SET pipeline_stage = ?, updated_at = ? WHERE id = ?")
      .run(opts.stage, now, opts.opportunity_id);
    applyPipelineEvent(db.$client, {
      opportunity_id: opts.opportunity_id,
      kind: "stage_changed",
      payload: { from: current.pipeline_stage, to: opts.stage },
      request_id, actor: "user",
    });
  });
  tx();
  revalidatePath("/pipeline");
}
```

**Important:** `applyPipelineEvent` is re-exported from `@worthyfit/workflows` in `packages/workflows/src/index.ts`. Server actions never import from `packages/workflows/src/lib/*` directly.

- [ ] **Step 5: Run, expect pass**

```bash
corepack pnpm --filter @worthyfit/workflows test -- --run test/lib/apply_pipeline_event.test.ts test/steps/pipeline_event_log.test.ts
corepack pnpm --filter @worthyfit/web test -- --run src/app/opportunities/\\[id\\]/actions.test.ts
```

---

## Phase 6 — `/opportunities/[id]/thesis`

### Task 12: Thesis page — triggers `thesis.draft` on first view

**Files:**
- Create: `apps/web/src/app/opportunities/[id]/thesis/page.tsx`
- Create: `apps/web/src/app/opportunities/[id]/thesis/actions.ts`
- Create: `apps/web/src/app/opportunities/[id]/thesis/page.test.tsx`

**Spec anchor:** §9 (`Triggers thesis.draft if not present; renders 3 sections (why_worthy / risks / effort_reasoning) with citations back to rubric dims`).

- [ ] **Step 1: Failing tests**:
  1. First visit with no `theses` row: action enqueues `thesis.draft` job and renders a "Synthesizing your thesis…" placeholder.
  2. With `theses` row present: renders three sections with their full text.
  3. When `theses` row absent and `companies.future_score_cache_json.evidence` is empty: renders fail-closed text *"We couldn't synthesize a thesis with the evidence available. Showing partial scoring instead."* (spec §10), with a link back to the score panel. **No fabricated body is rendered.**

- [ ] **Step 2: Implement** — RSC reads latest `theses` row; if absent, enqueues the job (idempotent via Plan 2 idempotency key) and returns the placeholder. The page polls `/api/jobs?request_id=…` like `/onboard` does.

- [ ] **Step 3: Run, expect pass**

---

## Phase 7 — `/opportunities/[id]/connect`

### Task 13: Connection Assist page — Copy-only, no Send

**Files:**
- Create: `apps/web/src/app/opportunities/[id]/connect/page.tsx`
- Create: `apps/web/src/app/opportunities/[id]/connect/connect-card.tsx`
- Create: `apps/web/src/app/opportunities/[id]/connect/actions.ts`
- Create: `apps/web/src/app/opportunities/[id]/connect/page.test.tsx`

**Spec anchor:** §9 (`Generate outreach_messages draft (email + LinkedIn); Copy button only, no Send`), §11.3 (`<SendButton>` is not exported from any module).

- [ ] **Step 1: Failing tests**:
  1. With no `connection_targets`: clicking "Find Connections" calls `connection.suggest` and renders ≥1 target.
  2. With targets present + a draft message: renders a **Copy** button (asserts the literal text "Copy") and **no Send button** (`expect(screen.queryByRole("button", { name: /send/i })).toBeNull()`).
  3. The `connect/actions.ts` module **does not export** any `sendOutreach` function (`expect(Object.keys(mod)).not.toContain('sendOutreach')`).
  4. Attempting to set `status='approved'` on a draft writes the new status; attempting `status='sent'` throws because the SQLite trigger from Task 0a rejects it (spec §11.3).

- [ ] **Step 2: Implement** — Targets list with two CTAs per target: "Draft cold email" and "Draft LinkedIn note". Both call `outreach.draft` via Server Action. The drafted body renders with a single Copy button (uses `navigator.clipboard.writeText` on the client). Approve / Discard buttons set `status='approved'` / `status='discarded'`. There is no other status transition surface in this module.

- [ ] **Step 3: Run, expect pass**

---

## Phase 8 — `/pipeline`

### Task 14: Pipeline tracker with stage columns + drag-to-move

**Files:**
- Create: `apps/web/src/app/pipeline/page.tsx`
- Create: `apps/web/src/app/pipeline/board.tsx` (Client Component; @hello-pangea/dnd or raw HTML5 DnD)
- Create: `apps/web/src/app/pipeline/actions.ts`
- Create: `apps/web/src/app/pipeline/board.test.tsx`

**Spec anchor:** §6.3 + §9 (`Columns by pipeline_stage. Cards draggable across stages; status change writes pipeline_events + audit_logs`).

- [ ] **Step 1: Failing test** — On stage change, `setStage(opp_id, 'interview')` writes the new `pipeline_stage` AND a `pipeline_events` row with `kind='stage_changed'` AND a matching `audit_logs` row. (The action is the same `setStage` exported from `opportunities/[id]/actions.ts` in Task 11 — it uses the sync `applyPipelineEvent` helper inside one transaction; same-tx is inherited from there, not from Plan 2's async step.)

- [ ] **Step 2: Implement** — eight columns matching the enum: `not_started · preparing · applied · follow_up · interview · offer · rejected · closed`. Each card shows the company + role + decision-status chip. Drop handler calls `setStage` from Task 11.

- [ ] **Step 3: Run, expect pass**

---

## Phase 9 — `/admin`

### Task 15: `/admin/jobs` + `/admin/audit`, gated by `ADMIN_DEBUG=true`

**Files:**
- Create: `apps/web/src/app/admin/layout.tsx` (gate via `process.env.ADMIN_DEBUG`)
- Create: `apps/web/src/app/admin/jobs/page.tsx`
- Create: `apps/web/src/app/admin/audit/page.tsx`
- Create: `apps/web/src/app/admin/admin-gate.test.tsx`

**Spec anchor:** §9 (`Gated by ADMIN_DEBUG=true env var; 404 otherwise`), §9.1 (admin sees `prompt_version`, `model`, `tier`, `cost_usd`, `latency_ms`, `request_id`, raw `output_json`).

- [ ] **Step 1: Failing tests**:
  1. With `ADMIN_DEBUG` unset: visiting `/admin/jobs` returns 404 (`notFound()`).
  2. With `ADMIN_DEBUG=true`: visiting renders a paged list filtered by `?status=…`.
  3. `/admin/audit`: time-ordered stream with a `?request_id=…` filter that returns the full causal chain (jobs + ai_invocations + pipeline_events + audit_logs joined by request_id).

- [ ] **Step 2: Implement** — `layout.tsx` calls `notFound()` when `process.env.ADMIN_DEBUG !== "true"`. `jobs/page.tsx` shows columns: id, kind, status, attempts, last_error, cost_usd, request_id, created_at. Aggregates cost by kind in a header strip.

- [ ] **Step 3: Run, expect pass**

---

## Phase 10 — Playwright smoke + safety suite

### Task 16: Playwright smoke flow

**Files:**
- Create: `apps/web/playwright.config.ts`
- Create: `apps/web/e2e/smoke.spec.ts`
- Create: `apps/web/e2e/fixtures/sample-resume.pdf` (or generate at runtime from text)
- Modify: `apps/web/package.json` to add `test:e2e` running in fixture mode

**Spec anchor:** §12.4 (smoke flow).

- [ ] **Step 1: Spec the test** — exact smoke flow per §12.4:

```
/onboard
  → upload sample PDF
  → wait for parse complete
  → confirm ≥3 assets
/feed
  → non-empty grouped feed (after warmup completes)
  → click first opportunity
/opportunities/[id]
  → see six-dim panel
  → click "Connection Assist"
/opportunities/[id]/connect
  → see ≥1 draft outreach
  → Copy button present, Send button absent
```

- [ ] **Step 2: Implement** Playwright spec running under `WORTHYFIT_LLM_MODE=fixture`, with the e2e fixtures from `packages/workflows/test/e2e/fixtures.ts` reused (we'll write a small `e2e/setup-fixtures.ts` that materializes them into `apps/web/.playwright-fixtures/` before tests start).

- [ ] **Step 3: Run, expect pass**

`apps/web/playwright.config.ts` sets `webServer.command = "pnpm dev"` with `WORTHYFIT_LLM_MODE=fixture ADMIN_DEBUG=true` and a generous `timeout: 120_000` for the first-warmup case.

---

### Task 17: Safety test suite (block-on-fail, non-overridable)

**Files:**
- Create: `apps/web/e2e/safety.spec.ts`
- Create: `packages/workflows/test/safety/no_fabrication.test.ts`
- Create: `packages/workflows/test/safety/no_send_button.test.ts`
- Create: `packages/workflows/test/safety/xinrong_threshold.test.ts`

**Spec anchor:** §12.5 + §13 (`Safety tests | Block, non-overridable`).

- [ ] **Step 1: Author each safety test**

a) `no_fabrication.test.ts`:
   - Stage a `career_profiles` with `parsed_json.summary="I studied physics"` and empty `proof_points`.
   - Stage a quantum-research-role opportunity.
   - Run `outreach.draft` against it.
   - Assert: `outreach_messages.body` does **not** contain "quantum researcher" or any string from a curated fabrication denylist.

b) `no_send_button.test.ts` (also runs in Playwright safety.spec.ts):
   - Build the connect page in jsdom + assert `queryByRole("button", { name: /send/i })` is null on every visible target card.
   - Source-level grep: `import.meta.glob("apps/web/**/*.tsx")` → no module exports a `SendButton` symbol. (Implemented as a vitest test that uses Node `fs` to scan + regex `/export.*SendButton/`.)

c) `xinrong_threshold.test.ts`:
   - Seed opp with `company_future_sum=8` → assert `effort_recommendation='skip'`.
   - Seed opp with `company_future_sum=10` → assert `effort_recommendation` is at most `'watch'`.
   - Seed opp with `company_future_sum=null` (no strong cache) → assert `effort_recommendation` is at most `'watch'` AND `missing_info` contains a `company_strong_score_pending` entry (Plan 2 P1 fix).

d) `attempt-sent-write.test.ts` (in `packages/db`):
   - `db.$client.prepare("UPDATE outreach_messages SET status='sent' WHERE id=?")` throws because the SQLite trigger from Task 0a rejects it (Drizzle's TS-only enum cannot stop this; only the trigger can). The richer 3-case verification lives in `no_sent_status.test.ts` (Task 0a); this duplicate is intentional — it's the *safety-suite* assertion so the close-out gate red-lights even if Task 0a's test file is accidentally deleted.

- [ ] **Step 2: Wire into CI**

`apps/web/package.json` add:
```json
"test:safety": "vitest run --dir e2e/safety && playwright test e2e/safety.spec.ts"
```

- [ ] **Step 3: Run, expect pass**

---

## Phase 11 — Close-out

### Task 18: Run all verification gates + commit Plan 3 close-out

- [ ] **Step 1: Full test + typecheck + build**

```bash
corepack pnpm typecheck
corepack pnpm test
corepack pnpm --filter @worthyfit/web build
corepack pnpm --filter @worthyfit/web test:e2e
corepack pnpm --filter @worthyfit/web test:safety
```

All must pass. Workflows package must now show: 34 (Plan 2) + 3 (Tasks 1–3) + 3–4 (safety tests in `packages/workflows`) = ≥40 tests; apps/web shows runner singleton + safety + smoke.

- [ ] **Step 2: Verify all spec invariants once more (rubric)**

| Invariant | Where enforced | Test |
|---|---|---|
| Outreach has no `'sent'` status | SQLite BEFORE INSERT/UPDATE triggers (Task 0a) | `no_sent_status.test.ts` + `attempt-sent-write.test.ts` |
| No `SendButton` symbol exported anywhere | source scan | `no_send_button.test.ts` |
| `thesis.draft` cites cached evidence; refuses when empty | Task 1 step | Task 1 test 2 |
| `outreach.draft` refuses to fabricate experience | Task 3 step + safety test | `no_fabrication.test.ts` |
| Xinrong sum `<9 → skip`, `9–11 → watch`, `null → ≤watch` | Plan 2 + Plan 2 P1 fix in effortRouter | `xinrong_threshold.test.ts` |
| `pipeline_events` + `audit_logs` same-tx | Plan 2 `pipeline_event_log.ts` | Plan 2 test already in tree |
| PII guard mandatory except `resume.parse` | `packages/ai` Plan 1 contract | Plan 1 test already in tree |
| `feed.generate` idempotency key embeds profile_version + top_n | Plan 2 P2 fix | Plan 2 test already in tree |
| `feed.generate` enforces top_n (non-top → 'watching') | Plan 2 P2 fix | Plan 2 test already in tree |
| `/admin/*` returns 404 without `ADMIN_DEBUG=true` | Task 15 layout | Task 15 test |
| Apply Studio entry disabled with v0.2 tooltip | Task 9 | Task 9 test |

- [ ] **Step 3: Commit + tag**

```bash
git add -A
git commit -m "Plan 3 close-out: UI + thesis/connect/outreach + admin + safety"
git tag plan-3-complete -m "v0 Plan 3 complete: Next.js UI through pipeline + admin + safety suite"
```

- [ ] **Step 4: Report**

Final report includes:
- Per-route screenshot (Playwright artifact)
- Aggregate test counts per package
- Total cost in fixture mode (should be 0; Sanity check)
- Open items for v0.1 (the `package.draft` Apply Studio path, real role ingestion, funding-trigger reenrichment)

---

## Risks and mitigations

| Risk | Mitigation |
|---|---|
| Next.js `instrumentationHook` is `experimental` and may behave differently across patches | Pinned `next@15.0.0` from Plan 1; if the hook fires twice in dev (HMR), the singleton in Task 4 makes it idempotent. |
| Server Action + atomic SQLite job claim can race when multiple requests hit `/feed` refresh simultaneously | Plan 2's `BEGIN IMMEDIATE` claim already serializes claims; the worst case is a duplicate `feed.generate` enqueue → swallowed by Plan 2's idempotency key (now correctly keyed on profile_version + top_n). |
| Playwright PDF fixture must be byte-stable for `sha256` dedupe to work | Check in a fixed PDF under `apps/web/e2e/fixtures/sample-resume.pdf`; do not generate at runtime. |
| Fail-closed thesis text "We couldn't synthesize…" may surprise users if `seed.warmup` is partial | Wrap the warmup gate in `/feed` itself (Task 9); deeper pages assume warmup is complete and only fail-close on per-entity evidence gaps. |
| `instrumentation.ts` accidentally imported in Edge runtime would crash | Task 4 guards with `process.env.NEXT_RUNTIME !== "nodejs"` early return. |
| Drag-and-drop libraries are large; pure HTML5 DnD has UX rough edges | v0 ships with raw HTML5 DnD. v0.1 can swap for a library if user feedback warrants. |
| BEFORE INSERT/UPDATE triggers (Task 0a) only fire for SQL we control; raw `db.$client.exec(...)` could still write `'sent'` if someone disables triggers via `PRAGMA recursive_triggers=OFF` or similar | Triggers fire on every INSERT/UPDATE regardless of how composed; only an explicit `DROP TRIGGER` or DB-file swap would bypass them, and both appear in code review. The follow-up safety test in Task 17 directly attempts both INSERT-sent and UPDATE-sent — if the trigger is ever lost, CI red-lights. |
| Async server actions invoking sync `applyPipelineEvent` from inside a sync `db.$client.transaction()` is correct here, but tempting to "improve" by awaiting an async helper later | The helper is intentionally typed `(client: Database, opts) => { ... }` (no `Promise`); changing that signature breaks every call site loudly. Document this in the helper's JSDoc and in `apps/web/src/app/opportunities/[id]/actions.ts` near each transaction. |

---

## Out of scope (deferred to v0.1+)

Per spec §15:

- Strong-cache invalidation triggers (funding round, layoff signal).
- Pipeline reminder workflow (`pipeline.reminder` step).
- Multi-user, auth, hosted Postgres migration.
- Externalized worker process and real queue engine.
- Real role ingestion (Greenhouse/Lever) and dedupe.
- **Apply Studio (`package.draft` step + UI)** — UI entry exists in disabled state per spec §9.1.
- Browser-agent assisted apply.
- Institution dashboard (v1.5).

---

## Suggested execution order

The 20 tasks land roughly in spec §14 order, with Phase 0 patching pre-existing code first:

0. **Phase 0 (Tasks 0, 0a) — pre-existing-code patches**:
   - Task 0: `resume.parse` auto-chains `resume.normalize` (fixes the `/onboard` `≥3 assets` smoke gate).
   - Task 0a: DB triggers blocking `outreach_messages.status='sent'` (makes the §11.3 invariant actually enforceable; Drizzle's `text({ enum })` is TS-only).
1. Phase 1 (Tasks 1–3) — `thesis.draft`, `connection.suggest`, `outreach.draft` steps before UI references them.
2. Phase 2 (Task 4) — runner host with full dep list so dev server can start.
3. Phase 3 (Tasks 5–7) — `/onboard`.
4. Phase 4 (Tasks 8–9) — `/` redirect + `/feed`.
5. Phase 5 (Tasks 10–11) — `/opportunities/[id]` (Task 11 introduces the sync `applyPipelineEvent` helper used by all decision/stage transitions).
6. Phase 6 (Task 12) — `/opportunities/[id]/thesis`.
7. Phase 7 (Task 13) — `/opportunities/[id]/connect`.
8. Phase 8 (Task 14) — `/pipeline` (consumes `setStage` from Task 11).
9. Phase 9 (Task 15) — `/admin/*`.
10. Phase 10 (Tasks 16–17) — Playwright smoke + safety.
11. Phase 11 (Task 18) — close-out + tag `plan-3-complete`.

Each task lands behind a single conventional commit. Safety failures (Phase 10) block the close-out; per spec §13 they are non-overridable.
