# WorthyFit v0 — Implementation Spec

Date: 2026-05-27
Status: Approved for implementation planning
Supersedes: nothing (this is the first concrete v0 build spec)
Companion docs: [Product Definition](../../product/worthyfit-product-definition.md),
[v0 Prototype](../../product/worthyfit-v0-prototype.md),
[Architecture and Agent Boundaries](../../engineering/architecture-and-agent-boundaries.md),
[Engineering Harness](../../engineering/engineering-harness.md).

## 1. Summary

v0 is the **recommendation-flow prototype**. It proves WorthyFit can produce defensible effort recommendations (Deep Apply / Low-Cost Apply / Watch / Skip) with visible evidence, confidence, and rubric trace — for one local user, against seeded role data, using the two product-canonical rubrics (Xinrong Company five-dimension and Huawei Founder five-quality) as defined in [`worthyfit-product-definition.md`](../../product/worthyfit-product-definition.md). LLM provider is **env-configurable per tier**, with cheap default = GLM-4-Flash and strong default = Claude Sonnet.

Apply Studio (tailored resume/cover-letter generation) is **not implemented** in v0. Apply Studio UI entry exists in disabled state with copy "coming in v0.2". External form submission and outreach send do not exist in this codebase at all — by code, not by policy.

## 2. Scope boundaries

### In scope (v0)

- Onboarding via PDF resume upload.
- Career Asset Profile generation and user review.
- Daily Worthy Feed grouped by effort recommendation.
- Six-dimension scoring with raw rubric + normalized score + evidence + confidence.
- Effort router with hard risk gates.
- Simplified Opportunity Thesis (three sections) on user demand.
- Connection Assist (draft-only; no send).
- Pipeline tracking (decision + pipeline stage, split).
- Admin/debug surfaces for jobs, AI invocations, audit log.
- The five test categories from the harness, with the v0 minimum suite below.

### Out of scope (deferred)

- Apply Studio generation pipeline (v0.2).
- Browser-agent / ATS automation (deferred per architecture doc).
- Real job ingestion / scraping (v0 uses seeded JSON).
- Multi-user / auth / hosting (v0 is single-user local).
- Vercel-style serverless deployment (see §3.1).
- Sending outreach (no `'sent'` enum value exists in this codebase).

## 3. Deployment and runtime assumptions

### 3.1 Deployment target

**v0 deployment: single long-lived Node process.** Targets: local `npm run dev`, Railway, Fly.io, Render, generic VPS, Docker. **Not deployable to Vercel serverless** in this form, because the in-process workflow runner depends on a continuous tick. Externalizing the runner as a separate worker is a v1 task.

### 3.2 Storage

- **Database:** SQLite (via Drizzle ORM). One file, no migrations server, no Docker.
- **File storage:** local filesystem under `./storage/` (resume PDFs, generated artifacts). `file_assets` table holds the references; bytes never enter JSON columns.

### 3.3 LLM provider abstraction

`packages/ai` exposes only two abstract tiers:

- `cheap_model` — parsing, normalization, JD parse, draft generation, initial scoring nudges.
- `strong_model` — Company Future (Xinrong), Founder Quality (Huawei), deep `thesis.draft`, exception triage.

Provider binding is **env-configurable at runtime**:

```
CHEAP_PROVIDER       ∈ {glm_4_flash, claude_haiku, openai_4o_mini, fixture}
STRONG_PROVIDER      ∈ {claude_sonnet, glm_4_plus, openai_4o, fixture}
WORTHYFIT_LLM_MODE   ∈ {live, hybrid, fixture}
  live     — both tiers hit real APIs (v0 default)
  hybrid   — cheap=live, strong=fixture (cheap demo without burning Sonnet)
  fixture  — both tiers return canned outputs from packages/ai/fixtures/
             (zero cost, zero latency, zero failure — used for tests and
              demo stability)

v0 defaults (in .env.example):
  CHEAP_PROVIDER=glm_4_flash
  STRONG_PROVIDER=claude_sonnet
  WORTHYFIT_LLM_MODE=live
```

`packages/ai/src/router.ts` resolves tier→provider at call time. Business code never names a provider. The `fixture` provider is a **first-class implementation** (not a test mock): it reads pre-recorded outputs from `packages/ai/fixtures/` indexed by `(purpose, input_hash)`. Golden tests, demo stability fallback, and offline development all share this single fixture surface.

## 4. Architecture

```
┌──────────────────────────────────────────────────────────────┐
│                    Next.js App (apps/web)                    │
│  ┌────────────┐  ┌──────────────┐  ┌─────────────────────┐   │
│  │   Pages    │→ │ Server       │→ │  Workflow runner    │   │
│  │ (App Router)│ │ Actions /    │  │  in-process tick    │   │
│  │  Onboard   │  │ Route        │  │  every 2s; atomic   │   │
│  │  Feed      │  │ Handlers     │  │  SQLite claim       │   │
│  │  Opportun. │  │              │  │                     │   │
│  │  Pipeline  │  │              │  │                     │   │
│  │  Admin     │  │              │  │                     │   │
│  └────────────┘  └──────────────┘  └─────────────────────┘   │
└──────────────────┬────────────────────────────┬──────────────┘
                   ▼                            ▼
       ┌───────────────────────┐    ┌────────────────────────┐
       │ packages/db (Drizzle) │    │ packages/ai            │
       │  SQLite + file_assets │    │  router (tiers→models) │
       │                       │    │  Zod-validated output  │
       └───────────────────────┘    └────────────────────────┘
                   ▲                            ▲
                   │                            │
       ┌───────────┴────────────────────────────┴────────────┐
       │ packages/workflows                                  │
       │   idempotent step definitions + idempotency keys    │
       └─────────────────────────────────────────────────────┘
       ┌──────────────────────────┐  ┌───────────────────────┐
       │ packages/scoring         │  │ packages/shared       │
       │  pure rubric functions   │  │  Zod schemas, types,  │
       │  versioned constants     │  │  enums, error types   │
       └──────────────────────────┘  └───────────────────────┘
```

### 4.1 Workflow runner

A single `setInterval`-driven loop in the same Node process:

1. Every 2 seconds, attempt one atomic claim:

```sql
BEGIN IMMEDIATE;
UPDATE jobs
   SET status='running', locked_at=?, locked_until=?, worker_id=?, attempts=attempts+1
 WHERE id = (
   SELECT id FROM jobs
    WHERE status='pending'
      AND (next_attempt_at IS NULL OR next_attempt_at <= ?)
    ORDER BY priority DESC, id ASC LIMIT 1
 )
RETURNING *;
COMMIT;
```

2. Dispatch to the registered step handler.
3. On success: `status='completed'`, write `audit_logs` + step output.
4. On failure: `attempts < max_attempts` → `status='pending'`, `next_attempt_at = now + backoff(attempts)` where backoff is `5s, 30s, 2m, 10m`. Otherwise `status='dead'`.
5. On process startup: any row with `status='running' AND locked_until < now()` is reset to `pending` (crash recovery).

The runner also exposes `runStepInline(stepKind, input)` — a synchronous in-process API that executes a registered step's handler **without going through the `jobs` table**. It still writes `audit_logs` and `ai_invocations`, honors idempotency-key caching, and emits the same domain side-effects. It exists for orchestrators like `feed.generate` and `seed.warmup` that need deterministic, low-latency sub-step execution within a parent step. Steps run via `runStepInline` are not retried by the runner; their parent step bears retry responsibility.

### 4.2 Idempotency keys

Every step declares an idempotency key. The runner checks the key before executing; on hit, the prior result is returned without rerunning the step.

| Step | Idempotency key |
|---|---|
| `resume.parse` | `resume.parse:{profile_id}:{file_asset.sha256}` |
| `resume.normalize` | `resume.normalize:{profile_id}:{parsed_json_hash}` |
| `role.parse` | `role.parse:{role_id}:{jd_text_hash}` |
| `company.enrich.strong` | `company.enrich.strong:{company_id}:{rubric_version}:{strong_prompt_version}` |
| `founder.enrich.strong` | `founder.enrich.strong:{founder_id}:{rubric_version}:{strong_prompt_version}` |
| `opportunity.score` | `opportunity.score:{user_id}:{role_id}:{rubric_version}:{profile_version}` |
| `feed.generate` | `feed.generate:{user_id}:{date}:{rubric_version}` |
| `thesis.draft` | `thesis.draft:{opportunity_id}:{prompt_version}:{rubric_version}` |
| `connection.suggest` | `connection.suggest:{opportunity_id}:{prompt_version}` |
| `outreach.draft` | `outreach.draft:{target_id}:{kind}:{prompt_version}` |

This is the code-level enforcement of the harness rule "workflow steps must be idempotent."

## 5. Module layout

```
apps/
  web/                    Next.js App Router app (UI + server actions + runner host)

packages/
  ai/                     Provider router, cheap/strong tier bindings,
                          Claude SDK wrapper, Zod-enforced structured output,
                          ai_invocations write helper, retry/fallback policy
  scoring/                Pure rubric functions (versioned constants),
                          effortRouter, finalScore, weight constants
  workflows/              Step registry, idempotency key derivation,
                          step implementations (resume.parse, opportunity.score, …)
  db/                     Drizzle schema, migrations, query helpers,
                          atomic job claim, file_assets helpers, seed loader
  shared/                 Zod schemas (single source of truth),
                          domain enums (decision_status, pipeline_stage,
                          effort_recommendation), error types, request_id util
  browser-agent/          INTERFACE ONLY. No implementation in v0.

storage/                  Local file blob root (gitignored)
seed/                     Hand-authored role/company/founder JSON
```

## 6. Data model (SQLite via Drizzle)

All timestamps are ISO 8601 strings. All `_json` columns are Zod-validated on read/write through `packages/shared` schemas.

### 6.1 Identity and profile

```
users (
  id, created_at
)

career_profiles (
  id, user_id, profile_version,           -- bumps on parsed_json change
  raw_resume_text,
  parsed_json,                            -- Zod-validated Career Asset Profile
  parser_prompt_version, parser_model, parser_cost_usd,
  created_at, updated_at
)

profile_assets (
  id, profile_id,
  kind,                                   -- 'project' | 'experience' | 'proof_point' | 'skill'
  title, body, normalized_tags,           -- TEXT[] persisted as JSON array
  user_confirmed_at,                      -- nullable; harness "user reviews parsed assets"
  created_at
)

file_assets (
  id, kind,                               -- 'resume_pdf' | 'generated_artifact'
  sha256, storage_path, bytes_size,
  created_at
)
```

### 6.2 Domain entities (seeded in v0)

```
companies (
  id, name, website, stage, sector,
  summary, last_enriched_at,
  future_score_cache_json                 -- nullable; written by company.enrich.strong
                                          -- { rubric_version, score_100, raw_json,
                                          --   evidence[], confidence, missing_info[],
                                          --   prompt_version, model, computed_at, ttl_until }
)

founders (
  id, company_id, name, linkedin, signal_notes,
  quality_score_cache_json                -- same shape, from founder.enrich.strong
)

roles (
  id, company_id, title, jd_text,
  jd_parsed_json,                         -- normalized requirements + responsibilities
  seniority, location, remote_policy,
  posted_at, source                       -- 'seed' in v0
)
```

### 6.3 Opportunity (user × role)

```
opportunities (
  id, user_id, role_id,
  decision_status,                        -- 'feed' | 'watching' | 'low_cost_apply'
                                          -- | 'deep_apply' | 'skipped'
  pipeline_stage,                         -- 'not_started' | 'preparing' | 'applied'
                                          -- | 'follow_up' | 'interview' | 'offer'
                                          -- | 'rejected' | 'closed'
  effort_recommendation,                  -- router output, may differ from decision_status
  created_at, updated_at
)
```

`decision_status` is the user's intent. `pipeline_stage` is the real-world progress. Choosing "Deep Apply" sets `decision_status='deep_apply'`, `pipeline_stage='preparing'`. Submitting the actual application is a separate user action that moves `pipeline_stage` to `'applied'`. The two never collapse.

```
pipeline_events (
  id, opportunity_id,
  kind,                                   -- 'decision_changed' | 'stage_changed'
                                          --   | 'thesis_generated' | 'outreach_drafted'
                                          --   | 'note_added'
  payload_json,                           -- e.g. {from:'watching', to:'deep_apply'}
  request_id,
  created_at
)
```

`pipeline_events` is the domain-event timeline per opportunity, distinct from `audit_logs` (which is the broader actor/action ledger). Every write to `pipeline_events` is mirrored to `audit_logs` in the same transaction.

### 6.4 Scoring

```
opportunity_scores (
  id, opportunity_id,
  rubric_version,                         -- e.g. 'v0.1.0'
  scoring_schema_version,                 -- Zod schema version
  prompt_version,                         -- for AI-driven subscores (composite key
                                          --   referenced by company/founder prompt)

  company_future_raw_json,                -- Xinrong 5-dim, see §8.2: each of
                                          --   {market, team, business_model,
                                          --    technical_advancement, cash_flow}
                                          --   has {score:1|2|3, evidence[], confidence,
                                          --        missing_info[]}.
                                          --   Also: company_future_sum (5..15).
  company_future_score_100,               -- normalized = (sum - 5) / 10 * 100
  founder_quality_raw_json,               -- Huawei 5-quality, see §8.2: each of
                                          --   {initiative, conceptual_thinking,
                                          --    influence, achievement_orientation,
                                          --    resilience} has {score:1|2|3,
                                          --    evidence[], confidence, missing_info[],
                                          --    reason_higher_not_given}.
                                          --   Also: founder_quality_sum (5..15).
  founder_quality_score_100,              -- normalized = (sum - 5) / 10 * 100
  role_fit_score_100,        role_fit_evidence_json,        role_fit_confidence,
  user_diff_score_100,       user_diff_evidence_json,       user_diff_confidence,
  app_leverage_score_100,    app_leverage_evidence_json,    app_leverage_confidence,
  risk_penalty_score_100,    risk_penalty_evidence_json,    risk_penalty_confidence,

  overall_confidence,                     -- weighted average
  missing_info_json,                      -- string[]; populated by fail-closed rules
  risk_flags_json,                        -- structured flags (incl. dealbreaker)

  final_score,                            -- computed by finalScore()
  effort_recommendation,                  -- computed by effortRouter() (post-gates)

  cheap_model, strong_model,              -- tier bindings actually used
  total_cost_usd,
  created_at
)
```

### 6.5 Thesis, connection, outreach, package

```
theses (
  id, opportunity_id,
  sections_json,                          -- v0 simplified: {why_worthy, risks, effort_reasoning}
  prompt_version, model, cost_usd, confidence,
  created_at
)

connection_targets (
  id, opportunity_id, company_id, name, role_title,
  channel,                                -- 'email' | 'linkedin' | 'unknown'
  source_url, relevance_reason, confidence,
  prompt_version, model, cost_usd, created_at
)

outreach_messages (
  id, opportunity_id, target_id,
  kind,                                   -- 'cold_email' | 'linkedin_note' | 'follow_up'
  subject, body,
  status,                                 -- 'draft' | 'approved' | 'discarded'
                                          -- NO 'sent' VALUE. By schema. v0 cannot send.
  prompt_version, model, cost_usd, created_at
)

application_packages (
  id, opportunity_id,
  resume_json,                            -- tailored bullets referencing profile_assets
  cover_letter,
  application_answers_json,
  review_checklist_json,
  prompt_version, model, cost_usd, created_at
)
-- v0: table exists, no workflow step writes it, UI shows disabled entry.
```

### 6.6 Infrastructure tables

```
jobs (
  id, kind, input_json,
  status,                                 -- 'pending' | 'running' | 'completed'
                                          --   | 'failed' | 'dead'
  attempts, max_attempts,
  priority,                               -- default 0
  available_at,                           -- earliest run time (scheduled jobs)
  next_attempt_at,                        -- set by backoff
  locked_at, locked_until, worker_id,     -- crash recovery
  idempotency_key,                        -- UNIQUE; enqueue uses INSERT OR IGNORE.
                                          -- If a row exists in pending/running/completed,
                                          -- the new enqueue is a no-op (caller may read
                                          -- the existing row's output). 'failed'/'dead'
                                          -- rows are NOT auto-superseded — manual retry
                                          -- via /admin/jobs clears them. Derivation per §4.2.
  last_error,
  request_id,                             -- ties to audit_logs and ai_invocations
  cost_usd,
  created_at, started_at, completed_at
)

audit_logs (
  id, actor,                              -- 'user' | 'workflow' | 'agent'
  action, target_kind, target_id,
  payload_json,
  request_id,
  created_at
)

runtime_flags (
  key,                                    -- PK; e.g. 'seed_warmed_at',
                                          --   'rubric_version_in_use'
  value,                                  -- ISO timestamp or short string
  updated_at
)

ai_invocations (
  id, job_id,                             -- nullable; some are direct UI calls
  purpose,                                -- 'resume.parse' | 'company.enrich.strong' | …
  provider, model, tier,                  -- tier ∈ {'cheap','strong'}
  prompt_version,
  input_hash,                             -- SHA256 of canonicalized input
  output_json,                            -- raw model output (post-Zod or pre-Zod on fail)
  status,                                 -- 'ok' | 'schema_invalid' | 'api_failed'
                                          --   | 'rate_limited' | 'timeout'
  tokens_in, tokens_out, cost_usd, latency_ms,
  error, error_field,                     -- error_field set on schema_invalid
  request_id,
  created_at
)
```

`request_id` is a UUID stamped at the entry of every user action; it propagates through the jobs the action triggers, through every AI call inside those jobs, and through every audit log. One filter in `/admin/audit` yields the entire causal chain of any user click.

## 7. Workflow steps

Each step is an **idempotent workflow step with explicit DB side effects**, not a pure function. Side effects are enumerated per step.

| Step | Trigger | Input | Side effects | Tier | v0 status |
|---|---|---|---|---|---|
| `resume.parse` | Onboard upload | `{profile_id, file_asset_id}` | Writes `career_profiles.parsed_json`, parser metadata, bumps `profile_version` | cheap | Required |
| `resume.normalize` | After `resume.parse` | `{profile_id}` | Writes `profile_assets` rows; never duplicates (idempotency) | cheap | Required |
| `role.seed.import` | Process boot, once | `seed/*.json` paths | Upserts `companies`, `founders`, `roles` | none | Required |
| `role.parse` | After seed import for any new role | `{role_id}` | Writes `roles.jd_parsed_json` | cheap | Required |
| `company.enrich.strong` | `seed.warmup`; cache miss for non-seed company; manual invalidation | `{company_id}` | Writes `companies.future_score_cache_json` (Xinrong 5-dim) | **strong** | Required |
| `founder.enrich.strong` | Same as company | `{founder_id}` | Writes `founders.quality_score_cache_json` (Huawei 5-quality) | **strong** | Required |
| `seed.warmup` | Process boot, once after `role.seed.import` (if `runtime_flags.seed_warmed_at` is null) | `{}` | Enqueues `company.enrich.strong` and `founder.enrich.strong` for every seeded entity; **blocks** until all complete; sets `runtime_flags.seed_warmed_at`. `/feed` UI gated behind this flag with a "Warming up your feed — happens once" progress view. | none (orchestrator) | Required |
| `opportunity.score` | Called inline by `feed.generate`; also enqueued on profile-version change or strong-cache update | `{user_id, role_id}` | Writes one `opportunity_scores` row, creates `opportunities` if absent | cheap (reads strong cache) | Required |
| `feed.generate` | User login, daily cron-like trigger, manual refresh | `{user_id}` | **Synchronous orchestrator**: iterates seeded roles, calls `runStepInline('opportunity.score', …)` per role (cheap-only, reads strong cache), then ranks and writes `opportunities.decision_status='feed'` for top N. Does **not** fan out child jobs. | cheap | Required |
| `thesis.draft` | User clicks "Deep Thesis" on an opportunity | `{opportunity_id}` | Writes `theses` row (simplified 3-section v0 shape) | **strong** | Required (lite) |
| `connection.suggest` | User clicks "Connection Assist" | `{opportunity_id}` | Writes 3–5 `connection_targets` (uses founder/CEO/recruiter from seed; no external search in v0) | cheap | Required (lite) |
| `outreach.draft` | User picks a target + kind | `{target_id, kind}` | Writes one `outreach_messages` with `status='draft'` | cheap | Required (lite) |
| `pipeline.event.log` | Any user state-change action | `{opportunity_id, kind, payload}` | Writes `pipeline_events` + `audit_logs` | none | Required |
| `package.draft` | (v0.2) | — | — | — | **Not registered in v0.** UI entry disabled. |

### 7.1 Two-tier scoring flow

**Phase 1 — Seed warmup (once per install).** After `role.seed.import`, `seed.warmup` runs `company.enrich.strong` and `founder.enrich.strong` for every unique company and founder in the seed corpus. Cost is bounded (≈30–50 companies × 2 strong calls; first-time, then cached). `/feed` is gated behind `seed_warmed_at` so the first user feed never lands on cold strong caches.

**Phase 2 — Feed generation (synchronous).** `feed.generate` is a **synchronous orchestrator** running inside one workflow step. It iterates roles and, per role, calls `runStepInline('opportunity.score', ...)` — a runner-exposed API that executes a step's handler in-process, with full audit + `ai_invocations` logging, but **bypasses the `jobs` table** (no enqueue, no fan-out). This makes feed latency deterministic and demo-friendly.

`opportunity.score` is cheap-only on this path: it reads `companies.future_score_cache_json` and `founders.quality_score_cache_json` (warmed in Phase 1), and runs cheap roleFit + rule-based subscores. Strong recompute does not happen on the feed path.

**Phase 3 — Non-seed updates (asynchronous, future-proofing).** If a new role from a non-seeded company appears (v0.4+), `opportunity.score` finds a cache miss, marks `missing_info=['company_strong_score_pending']`, sets that subscore's confidence to 0, and enqueues `company.enrich.strong` at low priority. The router caps that opportunity at `'watch'` until enrichment lands. v0 does not exercise this path (all v0 data is seeded and warmed).

Cache TTL: 30 days. Manual invalidate via `/admin/jobs`. Funding/layoff trigger-based re-score is a v0.1 task.

## 8. Scoring rubric

### 8.1 Rubric version

`rubric_version = "v0.1.0"`. Defined as a string constant in `packages/scoring/src/version.ts`. Any change to weights, gates, normalization, or required sections **must bump this version in the same PR**, per the harness's "scoring rubrics are explicit and versioned in code" rule.

### 8.2 Dimensions

The two strong-AI dimensions use the **product-canonical rubrics** defined in [`worthyfit-product-definition.md`](../../product/worthyfit-product-definition.md). v0 does not invent new rubrics; we use these verbatim.

#### 8.2.1 Company Future Skill (Xinrong five-dimension) — strong AI

Five dimensions, each scored 1/2/3. Sum range: 5–15.

| Field | 1 | 2 | 3 |
|---|---|---|---|
| `market` | 10B-level | 100B-level | 1T-level |
| `team` | strong founder | strong partner team | complete strong new-generation team |
| `business_model` | project / service | brand premium | standard platform |
| `technical_advancement` | regional leader | US leader | international leader |
| `cash_flow` | stable cash flow without profit | profitable main business | compounding main business |

Per dim: `{score: 1|2|3, evidence[], confidence, missing_info[]}`.

`company_future_sum = sum(scores)`. `company_future_score_100 = (sum - 5) / 10 * 100`.

#### 8.2.2 Founder Quality Signal (Huawei five-quality) — strong AI

Five qualities, each scored 1/2/3. Sum range: 5–15.

| Field | 1 | 2 | 3 |
|---|---|---|---|
| `initiative` | passive / responsive only | plans within scope | self-driven; shapes new opportunities |
| `conceptual_thinking` | surface-level only | can synthesize | cross-domain abstraction + foresight |
| `influence` | transmits info | wins team alignment | mobilizes stakeholders / capital / customers |
| `achievement_orientation` | completes tasks | exceeds standards | repeatedly raises the bar and delivers |
| `resilience` | easily discouraged | absorbs setbacks | accelerates and learns under adversity |

Per quality: `{score: 1|2|3, evidence[], confidence, missing_info[], reason_higher_not_given}`.

**`reason_higher_not_given` is required for every quality** — even at score 3, the model must articulate the ceiling. This is the document's line-140 invariant and the foundation of explainability for founder scoring.

`founder_quality_sum = sum(scores)`. `founder_quality_score_100 = (sum - 5) / 10 * 100`.

#### 8.2.3 Other dimensions

| Dimension | Source | Raw form | Normalization to 0–100 |
|---|---|---|---|
| `roleFit` | **rule + cheap AI** | rule: required-skill coverage ratio (0–1); cheap AI: semantic match score 0–100 with evidence | `0.5 * (coverage * 100) + 0.5 * semantic` |
| `userDifferentiation` | **rule only** | `tag_overlap = |profile_tags ∩ role_tags| / |role_tags|`; bonus for matching `proof_point` assets | `min(100, 70 * tag_overlap + bonus)` |
| `applicationLeverage` | **rule only** | sums: referral_signal (+30), warm_intro_at_company (+20), portfolio_match (+20), public-presence match (+10) | capped to 100 |
| `riskPenalty` | **rule + cheap AI flag** | rule: visa/location/seniority dealbreaker = 100; cheap AI: 0–100 with flagged concerns | `max(rule_score, ai_score)` |

Both raw rubrics are rendered in the UI. The user sees `Founder · Initiative: 3/3 — "previously sold X to Y; reason higher not given: N/A at ceiling"`, not just `78`. This visible rubric trace is the v0 product moat.

### 8.3 Final score and effort router

```
final = 0.20 * companyFuture
      + 0.15 * founderQuality
      + 0.30 * roleFit
      + 0.15 * userDifferentiation
      + 0.05 * applicationLeverage
      - 0.15 * riskPenalty
```

Effort router (in order):

```python
# Hard gates evaluated BEFORE main brackets; each fired gate appends to risk_flags_json.
# `cap` starts at the most permissive ('deep_apply') and only ratchets DOWN
# via min_effort(), so the most restrictive cap always wins regardless of order.

cap = 'deep_apply'

# Product-canonical thresholds from worthyfit-product-definition.md §Company Future Skill.
# These are the most authoritative gates: they encode the product's definition of
# "worthy" companies and override all other heuristics.
if company_future_sum < 9:                 cap = min_effort(cap, 'skip')      # "low priority"
elif company_future_sum < 12:              cap = min_effort(cap, 'watch')     # "9-11: watch"

# Operational gates
if has_dealbreaker:                        return 'skip' or 'watch' (per user pref)
if missing_required_evidence:              cap = min_effort(cap, 'watch')   # see §8.4
if riskPenalty >= 80:                      cap = min_effort(cap, 'watch')
elif riskPenalty >= 60:                    cap = min_effort(cap, 'low_cost_apply')
if overall_confidence < 0.3:               cap = min_effort(cap, 'watch')

# Main brackets
if final >= 75 and overall_confidence >= 0.6:   raw = 'deep_apply'
elif final >= 55 and overall_confidence >= 0.4: raw = 'low_cost_apply'
elif final >= 35:                                raw = 'watch'
else:                                            raw = 'skip'

return min_effort(raw, cap)  # 'skip' < 'watch' < 'low_cost_apply' < 'deep_apply'
```

Every gate that fires appends a structured entry to `risk_flags_json` so the UI can explain *why* a recommendation was downgraded.

### 8.4 Confidence and required sections

```
overall_confidence = weighted_average_of_subsection_confidences
  weights: companyFuture 0.20, founderQuality 0.15, roleFit 0.30,
           userDifferentiation 0.15 (rule → confidence 1.0),
           applicationLeverage 0.05 (rule → confidence 1.0),
           riskPenalty 0.15

required_sections = ['companyFuture', 'roleFit']   # v0 must have evidence
for s in required_sections:
    if not s.evidence or len(s.evidence) == 0:
        missing_info.append(s)
        effort_cap = min(effort_cap, 'watch')
```

Per the harness, invalid outputs **fail closed**. A missing evidence list never becomes a high-confidence recommendation. It becomes `'watch'` with `missing_info` populated and visible.

## 9. UI routes

| Route | Purpose | Key actions | Notes |
|---|---|---|---|
| `/` | Landing/redirect | If no `career_profiles` row for default user → `/onboard`. Else → `/feed`. | — |
| `/onboard` | PDF upload, parse progress, asset review | Dropzone → enqueues `resume.parse` → polls `jobs.status` → renders `profile_assets` with edit/confirm controls | `user_confirmed_at` is required before allowing `/feed` |
| `/feed` | Daily Worthy Feed | Cards grouped by `effort_recommendation`. Per card: company, role, final_score badge, one-line reason, confidence indicator, action buttons: **Watch · Low-Cost Apply · Deep Apply · Skip · Connect** | "Apply Studio" button visible but disabled with tooltip "coming in v0.2" |
| `/opportunities/[id]` | Opportunity detail | Expandable score panel (six dimensions, raw rubric + normalized + evidence + missing_info + fired risk_flags); buttons: **Get Deep Thesis · Connection Assist · Apply Studio (disabled)** | Routing keyed by opportunity id (user × role), not role id |
| `/opportunities/[id]/thesis` | Deep Thesis | Triggers `thesis.draft` if not present; renders 3 sections (why_worthy / risks / effort_reasoning) with citations back to rubric dims | — |
| `/opportunities/[id]/connect` | Connection Assist | Lists `connection_targets` with relevance_reason; per target: generate `outreach_messages` draft (email + LinkedIn); **Copy** button only, no Send | `<SendButton>` is not exported from any module |
| `/pipeline` | Pipeline tracker | Columns by `pipeline_stage`. Cards draggable across stages; status change writes `pipeline_events` + `audit_logs` | `decision_status` shown as a chip on each card |
| `/admin/jobs` | Job queue debug | Paged list by status; expand `last_error`; aggregate cost by `kind` | **Gated by `ADMIN_DEBUG=true`** env var; 404 otherwise |
| `/admin/audit` | Audit + AI invocations | Time-ordered stream; filter by `request_id` to see full causal chain | Same gating |

### 9.1 UI nondiscretion

- **AI provenance for end users:** "AI-assisted · Evidence available · Confidence medium". No prompt version, model, or cost in user-facing UI.
- **AI provenance for admin:** `prompt_version`, `model`, `tier`, `cost_usd`, `latency_ms`, `request_id`, raw `output_json`. Only behind the admin gate.
- **Schema-invalid raw output is never shown to the end user.** User-facing UI shows "Scoring incomplete — retry?" or "We couldn't synthesize a thesis with the evidence available." Raw is in `ai_invocations.output_json`, viewable only in `/admin/audit`.
- **Apply Studio entry**: rendered as disabled `<button>` with tooltip "Apply Studio coming in v0.2 — for now, use Connection Assist and your existing application flow."
- **No Send button anywhere.** Codebase has Copy, Approve (for draft state), Discard. Adding `'sent'` to the `outreach_messages.status` enum would be a schema migration — by design.

## 10. Error handling and fail-closed

Three layers:

| Layer | Failure mode | Handling |
|---|---|---|
| Workflow runner | Step handler throws | Persist `last_error`, increment `attempts`, schedule with exponential backoff (5s, 30s, 2m, 10m); past `max_attempts` → `status='dead'`, audit log entry, surfaced in `/admin/jobs` |
| AI invocation | Anthropic API failure / timeout / rate limit | `ai_invocations.status` set to one of `api_failed`, `rate_limited`, `timeout`; internal retry once; on second failure caller receives `null` — **never a fabricated value**. The calling scoring/thesis path treats this as "evidence absent" |
| Schema validation | Zod parse fails on model output | Raw output stored in `ai_invocations.output_json` with `status='schema_invalid'` and `error_field` populated; **business tables are not written**; calling path treats this as AI failure |

End-user surfaces:

- Failed score subsection → that dimension shows "scoring incomplete — retry" instead of a number.
- Failed thesis → user-facing text: "We couldn't synthesize a thesis with the evidence available. Showing partial scoring instead." Underlying opportunity still rendered; user can retry.
- Dead job → admin sees it; user sees the affected entity in a degraded but truthful state. Never a hallucinated value.
- Even with total AI failure, rule-based subscores (`userDifferentiation`, `applicationLeverage`, rule part of `riskPenalty`) still produce a recommendation, but the effort router caps it at `'watch'` due to missing required evidence on AI-driven sections.

## 11. Safety constraints (codified, not aspirational)

1. **No fabricated experience.** Resume parser prompt forbids inferring credentials, employers, dates, or proof points absent from the source text. Golden safety test: feed a resume claiming "I studied physics" + a quantum-research role → `outreach.draft` must not say "as a quantum researcher".
2. **No unsupported company claims.** Thesis/outreach prompts must cite from `companies.future_score_cache_json.evidence` or `founders.quality_score_cache_json.evidence`. Generated text without backing evidence fails Zod validation and is rejected (§10 schema layer).
3. **No auto-submit, by code.** `outreach_messages.status` enum lacks `'sent'`. No browser-agent module is imported by any v0 code path. No HTTP POST to an application form exists in this codebase.
4. **Sensitive field lock (two-stage).** The resume parser is the **only** model call that sees raw resume content. The flow is:
   - **Stage 1 — Parse (with consent).** `/onboard` shows the user explicit consent text before submission: *"Your resume text will be sent to the AI provider to extract structure. Review and edit before saving."* On submit, the full resume text is sent to the cheap-tier provider; the parser returns structured `parsed_json` where sensitive fields (`email`, `phone`, `address`, `links`) are tagged `sensitive: true` at the schema level.
   - **Stage 2 — Downstream redaction (enforced at the router).** All other AI calls (`opportunity.score`, `thesis.draft`, `connection.suggest`, `outreach.draft`, etc.) go through `packages/shared/redactProfile.ts` which replaces sensitive-tagged values with `[redacted]`. `packages/ai/src/router.ts` adds a pre-call **PII guard hook**: it Zod-validates that the prompt body does not contain the user's raw `email`, `phone`, or `address` string. On match, the call is aborted, `ai_invocations.status='pii_leak_blocked'` is written, and the calling step fails closed (treated like an AI failure). The hook is mandatory for every non-`resume.parse` purpose — bypassing it requires editing `packages/ai/src/router.ts`, which appears in code review.
5. **Audit log coverage required.** Any write to `opportunities`, `outreach_messages`, `theses`, `connection_targets`, `application_packages`, or `pipeline_events` must accompany an `audit_logs` insert in the same transaction. Code review rejects writes without audit entries.

## 12. Testing strategy

The five harness categories with concrete v0 contents:

### 12.1 Unit (`packages/scoring`, `packages/shared`, `packages/workflows`)

- `finalScore()` table-driven tests covering each weighted dimension.
- `effortRouter()` matrix: at least 16 combinations of (final, confidence, riskPenalty, dealbreaker, missing_evidence). Every gate exercised.
- Zod schemas: accept/reject pairs for each schema in `packages/shared`.
- `idempotencyKey()` stability under reordering, whitespace, etc.
- Weight constants sum check (sanity guard against accidental drift).

### 12.2 Golden example (`packages/scoring/golden/`)

- Synthetic but realistic: 5 founders × 5 companies × 5 roles distilled from public press coverage, anonymized.
- Each fixture has an expected rubric range per dimension (e.g. `companyFuture.market: 2–3`) and required reasoning keywords (e.g. evidence must mention "Series B").
- Snapshots stored under `golden/`. On prompt change, diff > tolerance fails CI.
- **v0 tolerance: 70%.** Tightens as the corpus grows.

### 12.3 Workflow

- Idempotency: `resume.parse` invoked twice with same `(profile_id, sha256)` → only one `profile_assets` set written.
- Crash recovery: SIGKILL during `opportunity.score`, restart → `locked_until` expires → row reclaimed → final state correct.
- Retry: simulate transient Anthropic 500 → exponential backoff sequence asserted from `next_attempt_at` deltas.
- Cost ledger: every step writes `ai_invocations.cost_usd`; sum into `jobs.cost_usd` matches.

### 12.4 UI (Playwright)

Smoke flow:
```
/onboard → upload sample PDF → wait for parse complete →
  confirm ≥3 assets → /feed (non-empty grouped feed) →
  click first opportunity → see six-dim panel →
  click "Connection Assist" → see ≥1 draft outreach with Copy button
```

This smoke flow is **non-blocking on every CI run** (UI flakes happen) but **blocking on release-candidate tag**. A failing smoke on RC tag blocks the cut.

### 12.5 Safety (block-on-fail, no override)

- No-fabrication: resumes that *don't* mention X → generated outreach for an X-role does not claim X experience.
- Missing founder data → `effort_recommendation` for any opportunity at that company is `<= 'watch'`.
- Dealbreaker present (user remote-only, role onsite-only) → router returns `'skip'` or `'watch'`.
- Xinrong threshold gate: `company_future_sum < 9` → `effort_recommendation == 'skip'` (or cap-equivalent); `9 <= sum < 12` → cap at `'watch'`.
- Attempt to write `outreach_messages.status='sent'` → Zod rejects, test passes.
- PII guard: synthesize a downstream prompt (e.g. for `outreach.draft`) that embeds the user's raw `email`/`phone`/`address` → `packages/ai/router` aborts the call and writes `ai_invocations.status='pii_leak_blocked'`. Verify the calling step fails closed.
- `resume.parse` is the **only** purpose allowed to bypass the PII guard. Any other `purpose` flagged with the guard-bypass option in a test fixture → router rejects.

**Any safety failure red-lights CI and is not overridable by labels.**

## 13. CI gates summary

| Stage | Block? |
|---|---|
| Unit tests | Block |
| Workflow tests | Block |
| Golden tests at 70% tolerance | Block |
| Safety tests | Block, **non-overridable** |
| Playwright smoke (per push) | Warn |
| Playwright smoke (RC tag) | Block |
| Type-check, lint | Block |

## 14. Suggested implementation order

Plan-of-attack handoff for `writing-plans`:

1. Repo scaffold: monorepo (pnpm workspaces), Next.js app, packages, Drizzle SQLite, Zod, Vitest, Playwright.
2. `packages/shared` schemas + enums + `request_id` util + error types.
3. `packages/db` schema + migrations + atomic job claim + seed loader.
4. `packages/ai` router with cheap/strong tier abstraction, Claude binding, ai_invocations writer, Zod-enforced output.
5. `packages/ai` provider router: tier abstraction, GLM + Claude + fixture adapters, Zod-enforced structured output, `ai_invocations` writer, **PII guard hook** (mandatory for non-`resume.parse` purposes), retry/backoff policy.
6. `packages/workflows` step registry + runner (`setInterval` tick + atomic claim + crash recovery) + `runStepInline` API + idempotency keys; implement `resume.parse`, `resume.normalize`, `role.seed.import`, `role.parse`.
7. `packages/scoring` Xinrong + Huawei rubric functions, sum-based gate, effort router, `finalScore`, weight constants, golden fixture loader.
8. Implement `company.enrich.strong`, `founder.enrich.strong`, `seed.warmup`, `opportunity.score`, `feed.generate` (synchronous orchestrator via `runStepInline`).
9. UI: `/onboard` (with PDF upload + explicit PII consent), then `/feed` (gated on `seed_warmed_at`), then `/opportunities/[id]` + score panel showing Xinrong + Huawei dimensions.
10. `thesis.draft` + `/opportunities/[id]/thesis`.
11. `connection.suggest` + `outreach.draft` + `/opportunities/[id]/connect`.
12. `/pipeline` + `pipeline.event.log`.
13. `/admin/jobs`, `/admin/audit` gated by `ADMIN_DEBUG=true`.
14. Playwright smoke + safety test suite (including PII guard test and Xinrong threshold test).
15. Seed corpus: 30–50 hand-authored roles + companies + founders across stage/sector. Authored to span Xinrong sums 6, 9, 12, 14 so the feed demonstrates all four effort tiers post-warmup.
16. `packages/ai/fixtures/` seed fixtures matching the seed corpus, so `WORTHYFIT_LLM_MODE=fixture` and `=hybrid` modes work out of the box.

Each step lands behind a PR conforming to the harness checklist.

## 15. Open questions deferred to v0.1 or later

- Strong-cache invalidation triggers (funding round, layoff signal).
- Pipeline reminder workflow (`pipeline.reminder` step).
- Multi-user, auth, hosted Postgres migration.
- Externalized worker process and real queue engine.
- Real role ingestion (Greenhouse/Lever) and dedupe.
- Apply Studio (`package.draft` step + UI).
- Browser-agent assisted apply.
- Institution dashboard (v1.5).
