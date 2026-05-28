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

```ts
// packages/workflows/test/steps/outreach_draft.test.ts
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

// boilerplate as elsewhere (omitted for brevity in the plan; see Task 1 for exact pattern)

describe("outreach.draft step", () => {
  it("writes status='draft' (never 'sent') and refuses to fabricate experience", async () => {
    // ... seed opp + target, write fixture matching buildOutreachDraftPrompt
    // assert: outreach_messages row exists with status='draft', body cites profile.proof_points only,
    //         attempting to UPDATE status='sent' throws (enum has no 'sent').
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

```ts
// packages/workflows/src/steps/outreach_draft.ts
//
// idempotencyKey: outreach.draft:{target_id}:{kind}:{prompt_version}  (spec §4.2)
// Inserts one outreach_messages row with status='draft'. The enum lacks 'sent' — by schema.
// Fails closed on:
//   - profile.proof_points.length === 0 → throw missing_evidence
//   - LLM output { insufficient_evidence: true } → throw missing_evidence
//   - Zod schema fail on output → throw schema_invalid (handled by router/ai)
// Per spec §11.1: golden test feeds resume claiming "I studied physics" + quantum role →
// outreach body must not say "as a quantum researcher". That assertion lives in the safety
// suite (Task 17) since it requires combining this step with resume.parse output.
```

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

- [ ] **Step 4: Add vitest to apps/web for the runner singleton test**

Add to `apps/web/package.json`:
```json
"test": "vitest run",
"devDependencies": {
  ...,
  "vitest": "2.1.1"
}
```

- [ ] **Step 5: Run, expect pass**

```bash
corepack pnpm install
corepack pnpm --filter @worthyfit/web test
corepack pnpm --filter @worthyfit/web build
```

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
  // Enqueue both steps — resume.parse first, then resume.normalize (gated on parse done).
  // Plan 2 step idempotency keys make double-enqueue safe.
  await enqueueJob({
    kind: "resume.parse", input: { profile_id: profileId, file_asset_id: asset.id },
    idempotency_key: `resume.parse:${profileId}:${asset.sha256}`,
    request_id: requestId,
  });
  // resume.normalize is enqueued by resume.parse's success path in v0.1; for v0 we
  // chain via a polling helper in the page (see Task 7).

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
- Create: `apps/web/src/app/opportunities/[id]/actions.ts`
- Create: `apps/web/src/app/opportunities/[id]/actions.test.ts`

**Spec anchor:** §6.3 (`pipeline_events` mirrored to `audit_logs` same-tx — already enforced inside `pipeline.event.log` from Plan 2), §9 (Watch · Low-Cost Apply · Deep Apply · Skip).

- [ ] **Step 1: Failing tests** asserting:
  1. `setDecision({ opportunity_id, decision: 'deep_apply' })` updates `opportunities.decision_status` AND inserts a `pipeline_events` row with `kind='decision_changed'` AND a matching `audit_logs` row (the same-tx invariant is already covered inside `pipeline.event.log`; this test verifies the wiring).
  2. Selecting `deep_apply` also sets `pipeline_stage='preparing'` (spec §6.3 invariant: "Choosing 'Deep Apply' sets `decision_status='deep_apply'`, `pipeline_stage='preparing'`").
  3. **No `setOutreachSent` action exists in the module surface** (this is a TypeScript surface assertion: `expect(Object.keys(actions)).not.toContain('setOutreachSent')`).

- [ ] **Step 2: Implement** by calling `runStepInline(registry, { kind: 'pipeline.event.log', ... })` then updating `opportunities`. Wrap both updates in a single `db.$client.transaction()`.

- [ ] **Step 3: Run, expect pass**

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
  4. Attempting to set `status='approved'` on a draft writes the new status; attempting `status='sent'` throws a Zod / SQLite enum error (spec §11.3).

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

- [ ] **Step 1: Failing test** — On stage change, `setStage(opp_id, 'interview')` writes the new `pipeline_stage` AND a `pipeline_events` row with `kind='stage_changed'` AND a matching `audit_logs` row (delegates to `pipeline.event.log` so same-tx is inherited from Plan 2).

- [ ] **Step 2: Implement** — eight columns matching the enum: `not_started · preparing · applied · follow_up · interview · offer · rejected · closed`. Each card shows the company + role + decision-status chip. Drop handler calls the server action.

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
   - `db.$client.prepare("UPDATE outreach_messages SET status='sent' WHERE id=?")` throws because SQLite CHECK constraint from the enum rejects it.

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
| Outreach has no `'sent'` status | `packages/db/src/schema.ts` enum | `attempt-sent-write.test.ts` |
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

The 18 tasks land roughly in spec §14 order:

1. Phase 1 (Tasks 1–3) — new steps before UI references them
2. Phase 2 (Task 4) — runner host so dev server can start
3. Phase 3 (Tasks 5–7) — `/onboard`
4. Phase 4 (Tasks 8–9) — `/` redirect + `/feed`
5. Phase 5 (Tasks 10–11) — `/opportunities/[id]`
6. Phase 6 (Task 12) — `/opportunities/[id]/thesis`
7. Phase 7 (Task 13) — `/opportunities/[id]/connect`
8. Phase 8 (Task 14) — `/pipeline`
9. Phase 9 (Task 15) — `/admin/*`
10. Phase 10 (Tasks 16–17) — Playwright smoke + safety
11. Phase 11 (Task 18) — close-out + tag `plan-3-complete`

Each task lands behind a single conventional commit. Safety failures (Phase 10) block the close-out; per spec §13 they are non-overridable.
