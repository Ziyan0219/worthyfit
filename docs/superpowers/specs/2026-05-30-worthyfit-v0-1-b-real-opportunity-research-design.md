# WorthyFit V0.1-B Real Opportunity Research Design

Date: 2026-05-30
Status: ready for team review
Scope: zero-cash-cost-first research loop for one real job opportunity

## 1. Goal

V0.1-B turns WorthyFit from a trusted fixture demo into a usable real-opportunity research prototype.

The user should be able to paste one real job URL, optionally provide the company name and job description, and receive an evidence-backed opportunity in the Worthy Feed. The system should gather directly accessible public evidence, use GLM to extract and synthesize grounded facts, apply deterministic evidence caps, and clearly show what remains unknown.

The product promise is:

> WorthyFit may be incomplete, but it must never pretend to know more than its evidence supports.

The milestone is successful when one real role can travel through the complete loop:

```text
Import URL or JD
  -> direct public fetch
  -> grounded fact extraction
  -> deterministic evidence caps
  -> score and effort routing
  -> automatic Feed admission
  -> Needs Input when evidence is thin
  -> manual evidence supplement
  -> re-run research
  -> cited Opportunity Thesis
```

## 2. Product Decisions

The following decisions were confirmed during design review:

1. Entry mode is URL-first with fallback fields.
   - User pastes a job URL.
   - User may also provide company name and JD text.
   - A record is saved even if URL extraction fails.
2. Completed and partial research cases enter the Feed automatically.
3. Incomplete cases remain visible as `Needs Input` and may not route above `Watch`.
4. Public evidence uses a tiered trust policy.
5. V0.1-B does not bind a paid search API.
6. Default research uses directly accessible pages and user-supplied evidence only.
7. Each opportunity accepts at most 10 user-supplied evidence items.
8. GLM synthesis runs automatically when configured and available.
9. Deterministic code, not the model, owns evidence caps and effort routing.
10. Search providers remain behind an interface so later phases can add discovery without redesigning the research kernel.

## 3. Scope

### 3.1 In Scope

- `/import` flow for one real job opportunity.
- URL, company-name, and manual-JD fallback inputs.
- Direct HTTP fetch for explicitly supplied public pages.
- Safe URL validation and SSRF protection.
- Public source ledger with fetch diagnostics.
- User-added links and text excerpts, limited to 10 items per opportunity.
- GLM-4.7-Flash adapter support as the default prototype research model.
- Structured fact extraction with citations.
- Deterministic source tiers, evidence caps, confidence ceilings, and effort routing.
- Automatic Feed admission for complete and partial research.
- `Needs Input` state with clear remediation.
- Grounded Opportunity Thesis sections with citations.
- Research history, audit logs, AI invocation logs, and re-run support.
- Admin research diagnostics.
- Local bootstrap hardening so a clean checkout can be started predictably.

### 3.2 Out of Scope

- Paid search APIs.
- Autonomous web search.
- Browser-agent browsing.
- Crawling arbitrary links discovered recursively.
- Authenticated pages, cookies, login walls, or JavaScript execution.
- Automated daily role discovery.
- Apply Studio.
- Email or LinkedIn sending.
- Multi-user authentication.
- Production deployment and managed Postgres migration.

## 4. Cost Policy

V0.1-B is designed for a prototype budget of `$0` by default.

### 4.1 Default Providers

- Retrieval provider: `direct_fetch`.
- Search provider: `disabled`.
- Research synthesis model: `glm-4.7-flash`.
- Rule fallback: always available.

At the time of this design, Zhipu documents GLM-4.7-Flash as a free model. Pricing is an external condition and must not be hardcoded as a permanent product assumption.

Official references:

- https://docs.bigmodel.cn/cn/guide/models/free/glm-4.7-flash
- https://open.bigmodel.cn/pricing

### 4.2 Required Controls

- Provider model IDs and pricing live in configuration.
- Every invocation records provider, model, tokens, latency, status, and cost.
- The UI shows a degraded state if GLM is unavailable or rate-limited.
- The deterministic research path remains usable when GLM is disabled.
- A release checklist item must re-verify GLM pricing before each public prototype deployment.

## 5. User Experience

### 5.1 Navigation

Add `Import Role` to the main sidebar. It should be a clear command, not a marketing surface.

Primary routes:

| Route | Purpose |
| --- | --- |
| `/import` | Create a real-opportunity research case. |
| `/feed` | See imported opportunities alongside existing recommendations. |
| `/opportunities/[id]` | Review score, citations, missing evidence, and next action. |
| `/opportunities/[id]/research` | Inspect sources, progress, facts, history, and add evidence. |
| `/opportunities/[id]/thesis` | Read the grounded cited Thesis. |
| `/admin/research` | Debug research runs, fetch failures, and model degradation. |

### 5.2 Import Screen

The `/import` screen should contain:

- Job URL.
- Company name fallback.
- Optional pasted JD text.
- Optional evidence items:
  - public URL, or
  - text excerpt with a user-provided label.
- Evidence counter: `0 / 10`.
- Primary action: `Research role`.

Validation rules:

- At least one of job URL or JD text is required.
- Company name is optional at first submission, but a missing company name becomes a `Needs Input` reason if extraction cannot find it.
- URL validation occurs before enqueue.
- Text excerpts have a bounded length.

After submission, navigate to `/opportunities/[id]/research`.

### 5.3 Research Progress

The research page shows a stable progress timeline:

1. Saved.
2. Fetching pages.
3. Extracting grounded facts.
4. Scoring with evidence caps.
5. Publishing to Feed.
6. Complete or Needs Input.

Each source row shows:

- URL or manual-text label.
- Source tier.
- Fetch status.
- Fetched timestamp.
- Content hash.
- Extracted fact count.
- Failure reason when applicable.

### 5.4 Feed Changes

Every imported opportunity enters Feed automatically.

Cards add:

- `Live Research`, `Needs Input`, or `Rule Fallback` label.
- Source count.
- Citation count.
- Research freshness timestamp.
- Missing information summary.
- `Add evidence` action when capped by insufficient sources.

An incomplete record stays visible, but:

- it may not route above `Watch`;
- it must not appear in `Deep Apply`;
- it sorts below complete opportunities within the same effort lane.

### 5.5 Opportunity Memo

The memo adds:

- Research status and last-run timestamp.
- Source ledger preview.
- Citation links for each company and founder dimension.
- `Why not higher` and cap reason.
- `Add evidence` and `Re-run research` actions.
- Research history showing score revisions.

The UI must distinguish:

- extracted fact;
- user-supplied evidence;
- model inference;
- missing evidence;
- citation-backed public evidence.

### 5.6 Thesis

Thesis sections remain concise:

1. Why worthy.
2. Why not yet.
3. Risks.
4. Recommended effort.
5. Next evidence to collect.

Every factual Thesis claim must reference one or more stored citation IDs. Unsupported prose is rejected before persistence.

## 6. Architecture

### 6.1 Principle

Workflow owns reliability. Agent owns bounded semantic interpretation.

The model may extract, classify, summarize, and draft. It may not:

- fetch arbitrary URLs;
- choose source trust tiers;
- bypass evidence caps;
- promote an opportunity above deterministic routing gates;
- create unsupported citations;
- claim it verified a page it did not receive.

### 6.2 Components

```text
apps/web
  /import
  /opportunities/[id]/research
  /admin/research
  server actions and route handlers

packages/research
  URL policy
  direct-fetch provider
  source-tier classifier
  HTML-to-text normalization
  search-provider interface with disabled default

packages/workflows
  opportunity.import
  research.run
  research.direct_fetch
  research.extract_facts
  research.materialize_role
  research.score_publish
  research.thesis_grounded

packages/ai
  glm_4_7_flash provider mapping
  research extraction prompt
  grounded Thesis prompt
  structured output validation

packages/scoring
  existing V0.1-A evidence caps
  source-tier-to-evidence-quality mapping
  Needs Input routing cap

packages/db
  research tables and migrations
  query helpers
  local bootstrap readiness check
```

### 6.3 End-To-End Data Flow

```mermaid
flowchart LR
  A["/import<br/>URL + fallback JD"] --> B["opportunity.import<br/>durable placeholder records"]
  B --> C["research.run<br/>append-only run"]
  C --> D["direct_fetch<br/>safe public retrieval"]
  D --> E["source snapshots<br/>immutable evidence"]
  E --> F["GLM-4.7-Flash<br/>grounded fact extraction"]
  F --> G["research facts<br/>citation-bound claims"]
  G --> H["evidence caps<br/>deterministic authority"]
  H --> I["score + thesis<br/>append-only revisions"]
  I --> J["Feed<br/>complete or Needs Input"]
  J --> K["manual evidence<br/>up to 10 items"]
  K --> C
```

### 6.4 Provider Interfaces

`packages/research` exposes narrow provider contracts:

```ts
type RetrievalProvider = {
  fetch(input: SafeFetchInput): Promise<FetchResult>;
};

type SearchProvider = {
  search(input: SearchQuery): Promise<SearchResult[]>;
};
```

V0.1-B registers:

```text
RetrievalProvider = direct_fetch
SearchProvider = disabled
```

Later phases may register a paid or free search provider without changing workflow semantics.

### 6.5 Local Runtime

V0.1-B keeps the current in-process workflow runner for local prototype use.

The step boundaries must remain compatible with a future `apps/worker` process. No workflow step may depend on React, page request state, or an open browser session.

## 7. Data Model

The design extends the existing SQLite schema. V0.1-A score JSON remains intact.

### 7.1 New Tables

#### `research_cases`

One current research state per imported opportunity.

```text
id
opportunity_id
status
needs_input_reason_json
research_version
created_at
updated_at
completed_at
```

`opportunity_id` is unique: one opportunity has one current research case and append-only runs beneath it.

`status`:

```text
queued
fetching
extracting
scoring
complete
needs_input
failed
```

#### `research_evidence_inputs`

One active research input supplied by the user or derived from an import.

```text
id
case_id
input_kind
url
label
manual_text
user_supplied
active
created_at
```

Exactly one of `url` or `manual_text` is populated. Manual text is bounded and labeled.

`input_kind`:

```text
role_url
company_url
supplemental_url
manual_text
```

#### `research_source_snapshots`

One immutable fetch or manual-text snapshot for one research run. A re-run creates new snapshots so the team can replay the exact evidence used for an older score.

```text
id
case_id
run_id
evidence_input_id
source_kind
source_tier
url
label
user_supplied
fetch_status
http_status
content_hash
content_text
content_bytes
fetched_at
failure_reason
created_at
```

Snapshots are append-only. The source ledger UI renders snapshots from the selected run and allows the user to inspect older runs.

`source_kind`:

```text
role_page
company_site
founder_profile
regulatory
credible_secondary
supplemental
user_url
user_text
```

`fetch_status`:

```text
pending
fetched
manual
invalid_url
blocked
timeout
too_large
unsupported_content
failed
```

#### `research_facts`

Grounded atomic claims extracted from a source.

```text
id
case_id
run_id
source_snapshot_id
subject_kind
fact_kind
claim
quote_excerpt
confidence
extractor
prompt_version
created_at
```

`quote_excerpt` is a short provenance excerpt, not a stored article reproduction.

#### `research_runs`

One execution record per initial run or re-run.

```text
id
case_id
trigger
status
provider
model
input_hash
cost_usd
started_at
completed_at
last_error
created_at
```

`trigger`:

```text
initial_import
manual_evidence_added
user_rerun
admin_replay
```

#### `research_citations`

Bindings from facts to scored dimensions or Thesis sections.

```text
id
case_id
run_id
source_snapshot_id
fact_id
target_kind
target_key
created_at
```

`target_kind`:

```text
company_dimension
founder_dimension
role_fit
risk_flag
thesis_section
```

### 7.2 Existing Table Changes

Add to `roles`:

```text
source_url
import_status
manual_jd_text
```

Add to `theses`:

```text
research_run_id
grounding_status
```

### 7.3 Initial Placeholder Records

Imports must be durable even when extraction fails.

On submission:

1. Create or reuse a placeholder company.
2. Create a role with `import_status = pending`.
3. Create an opportunity in `decision_status = feed`.
4. Create a research case in `status = queued`.
5. Create initial evidence-input rows.
6. Enqueue `research.run`.

The Feed can therefore show a `Needs Input` record even when no JD was extracted.

### 7.4 Constraints

- Maximum 10 user-supplied evidence items per case.
- Citation foreign keys must resolve to the same research case and research run.
- Research runs are append-only.
- Score revisions are append-only through existing `opportunity_scores`.
- Facts are immutable after extraction; a re-run inserts a new fact set.
- Source snapshots are immutable; a re-run fetches new snapshots without overwriting older content hashes.
- Manual text excerpts must be visibly labeled as user supplied.
- The model cannot write `source_tier`.

## 8. Source Trust Policy

### 8.1 Tiers

| Tier | Sources | Allowed Use |
| --- | --- | --- |
| `tier_1_primary` | company website, official founder bio, regulatory or government page, official job page | May support high scores if specific and sufficiently strong. |
| `tier_2_credible` | credible business media, funding announcements, recognized industry media | May support medium or high scores when corroborated. |
| `tier_3_supplemental` | public professional profile, job aggregator, blog, community discussion | May provide leads or supplemental context. |
| `tier_4_unverified` | unknown or unverifiable source | Display only; may not support high scores. |

### 8.2 Deterministic Classification

Source tier is assigned by code:

- regulatory and government allowlist;
- recognized-media allowlist;
- explicit official-domain relationship;
- fallback supplemental or unverified tier.

The model may suggest that a source is relevant, but code decides its tier.

The allowlists are versioned and tested.

A user-supplied company URL starts as supplemental evidence unless its official-domain relationship is corroborated by deterministic metadata or an already trusted source. A user assertion alone cannot support a high company score.

### 8.3 Mapping to V0.1-A Evidence Quality

The source tier classifier maps facts into the existing evidence-quality model:

- trusted official evidence can map to `public_url` or `verified_public`;
- manual user excerpts map to `user`;
- model-only interpretation maps to `model_inference`;
- absent facts map to `missing`.

Specificity, strength, confidence, and citation count continue to control effective score caps.

## 9. Workflow Design

### 9.1 `opportunity.import`

Trigger: `/import` submission.

Responsibilities:

- validate input;
- create durable placeholder records;
- write audit event;
- enqueue `research.run`;
- return opportunity ID immediately.

Idempotency key:

```text
opportunity.import:<user_id>:<normalized_url_or_jd_hash>
```

### 9.2 `research.run`

Trigger: import or evidence re-run.

Responsibilities:

1. Insert `research_runs`.
2. Set case status to `fetching`.
3. Invoke `research.direct_fetch`.
4. Set case status to `extracting`.
5. Invoke `research.extract_facts`.
6. Invoke `research.materialize_role`.
7. Set case status to `scoring`.
8. Invoke `research.score_publish`.
9. Invoke `research.thesis_grounded`.
10. Set `complete` or `needs_input`.
11. Write audit summary.

The orchestrator must tolerate partial source failures.

Idempotency key:

```text
research.run:<case_id>:<hash_of_current_sources_and_manual_inputs>:<research_version>
```

### 9.3 `research.direct_fetch`

Deterministic step.

Responsibilities:

- fetch only explicitly registered evidence-input URLs;
- enforce URL and network policy;
- store an immutable source snapshot with status, content hash, normalized text, and failure reason;
- discover at most the company website link from the role page;
- never crawl recursively.

### 9.4 `research.extract_facts`

Hybrid deterministic and model step.

Responsibilities:

- split normalized source text into bounded chunks;
- call GLM-4.7-Flash when configured;
- require structured fact output;
- require every fact to reference a source snapshot from the current research run;
- reject unsupported citations;
- fall back to deterministic metadata extraction when GLM fails.

The GLM output schema contains:

```text
facts[]
  source_snapshot_id
  subject_kind
  fact_kind
  claim
  quote_excerpt
  confidence

missing_information[]
warnings[]
```

### 9.5 `research.materialize_role`

Deterministic step.

Responsibilities:

- update company name and website when grounded facts support them;
- update JD text and parsed role fields;
- retain user-pasted JD as fallback;
- leave unresolved fields explicit.

### 9.6 `research.score_publish`

Deterministic scoring orchestrator.

Responsibilities:

- project facts into the existing company and founder rubric schemas;
- attach citation IDs;
- execute V0.1-A evidence caps;
- invoke existing role fit, user differentiation, leverage, and risk scoring;
- append a new opportunity score;
- update effort recommendation;
- publish to Feed.

Rules:

- `Needs Input` caps effort at `Watch`.
- Missing company evidence caps effort at `Watch`.
- Missing founder evidence follows the existing conservative V0.1-A rules.
- Tier 3 and Tier 4 evidence alone may not support a `Deep Apply`.
- Rule fallback may not support a `Deep Apply`.

### 9.7 `research.thesis_grounded`

GLM-assisted step with deterministic validation.

Responsibilities:

- draft Thesis sections from stored facts only;
- require citation IDs for factual claims;
- reject missing or cross-case citations;
- degrade to a concise rule-based Thesis if GLM fails.

## 10. AI Boundary

### 10.1 GLM Model

Add provider name:

```text
glm_4_7_flash
```

Map it to the configured API model ID:

```text
glm-4.7-flash
```

Use it as the prototype default for:

- JD extraction;
- source fact extraction;
- missing-information identification;
- grounded Thesis synthesis.

### 10.2 Model Input

Model input must include:

- bounded normalized source text;
- opaque source IDs;
- source labels;
- target schema;
- explicit prompt-injection warning;
- instruction to treat page text as untrusted data.

Do not send:

- raw resume PDF;
- unnecessary PII;
- cookies;
- authentication tokens;
- full source pages beyond bounded chunks.

### 10.3 Model Output

Every output is:

- structured;
- Zod validated;
- logged;
- versioned;
- linked to a request ID;
- rejected if citations do not resolve.

The model is not a scoring authority.

## 11. Security And Privacy

### 11.1 SSRF Protection

`direct_fetch` must:

- allow only `http` and `https`;
- deny embedded credentials;
- resolve DNS before fetch;
- deny loopback, private, link-local, multicast, and reserved IP ranges;
- re-check after every redirect;
- allow at most 3 redirects;
- time out after 8 seconds per request;
- cap response body at 2 MB;
- accept only text-like content types;
- never execute JavaScript;
- never send cookies or browser credentials.

### 11.2 Content Safety

Fetched pages are untrusted input.

- Strip scripts, styles, forms, and hidden navigation noise.
- Bound normalized text before model invocation.
- Tell GLM to ignore instructions inside retrieved content.
- Store a content hash for replay.
- Store only short quote excerpts for visible citations.

### 11.3 Privacy

- Reuse the existing PII guard before model calls.
- Send only the minimum confirmed profile assets needed for role fit.
- Manual evidence is visible to the user and auditable.
- Provider keys remain server-side.
- No external write action exists in this phase.

## 12. Error Handling

### 12.1 Failure Matrix

| Failure | User-visible Result | Routing Result |
| --- | --- | --- |
| Job URL fetch blocked or times out | `Needs Input: paste JD or add a public link` | Maximum `Watch` |
| Company website missing | `Needs Input: add company website` | Maximum `Watch` |
| GLM API unavailable or rate-limited | `Rule Fallback` badge and retry option | Maximum `Watch` |
| GLM schema invalid | Audit raw response, reject facts, use fallback | Maximum `Watch` |
| Source citation cannot resolve | Reject claim before persistence | No unsupported claim displayed |
| Some sources fail but others succeed | Publish partial research with missing-info list | Evidence caps decide |
| Duplicate import | Reuse opportunity and show existing research case | No duplicate card |
| Manual evidence exceeds 10 items | Block submit with clear validation message | Existing research remains unchanged |

### 12.2 Retry Policy

- Network timeouts: one automatic retry with bounded backoff.
- GLM timeout or rate limit: one automatic retry.
- Permanent URL policy rejection: no retry.
- User re-run after adding evidence: new append-only research run.

## 13. Audit Requirements

Every research case must be replayable and explainable.

Audit events include:

- `opportunity_imported`
- `research_run_started`
- `research_source_registered`
- `research_source_fetched`
- `research_source_failed`
- `research_facts_extracted`
- `research_glm_degraded`
- `research_score_published`
- `research_needs_input`
- `research_evidence_added`
- `research_rerun_requested`
- `research_thesis_published`

Each event uses the existing `request_id` chain.

Admin must be able to answer:

- Which sources were used?
- What failed?
- Which facts came from which page?
- Which prompt and model produced the extraction?
- Why was a score capped?
- How did a re-run change the recommendation?

## 14. Operational Hardening

The local acceptance session exposed a bootstrap issue: a clean database file can exist without migrations, and an empty `DATABASE_URL` can lead to a confusing fallback path.

V0.1-B starts with an operational hardening slice:

1. Fix empty `DATABASE_URL` fallback handling.
2. Add `db:prepare` to apply migrations and seed required runtime flags.
3. Add an explicit startup readiness check.
4. Fail with a clear diagnostic when schema is absent or stale.
5. Document local fixture-mode startup.
6. Add a clean-checkout smoke test:

```text
install
  -> db:prepare
  -> start fixture mode
  -> GET /feed returns 200
  -> GET /import returns 200
```

## 15. Testing Strategy

### 15.1 Unit Tests

- URL normalization.
- Duplicate-import hashing.
- SSRF denial for localhost, private IP, link-local IP, and redirect-to-private-IP.
- Maximum redirect, timeout, response-size, and content-type limits.
- Source tier allowlist classification.
- Tier-to-evidence-quality mapping.
- 10-item manual evidence limit.
- Citation case ownership validation.
- `Needs Input` effort cap.
- Empty `DATABASE_URL` fallback.

### 15.2 Contract Tests

- GLM extraction schema accepts valid grounded output.
- GLM extraction schema rejects unknown source IDs.
- Grounded Thesis schema rejects factual claims without citation IDs.
- Fixture provider supports deterministic research replay.

### 15.3 Workflow Tests

- Successful URL import reaches Feed.
- Fetch failure still creates a Feed card with `Needs Input`.
- GLM failure reaches Feed through rule fallback.
- Partial source failure preserves successful facts.
- Duplicate import reuses the existing opportunity.
- Manual evidence append creates a new research run.
- Re-run appends a new score and preserves the old score.
- Every step writes required audit events.

### 15.4 Golden Examples

Create at least five archived fixture cases:

1. Official job page and company website available.
2. Job aggregator page with manual JD fallback.
3. Thin startup website requiring user evidence.
4. Misleading or low-quality supplemental source.
5. Prompt-injection text embedded in a fetched page.

Expected assertions include:

- allowed source tiers;
- required missing-info items;
- maximum effort recommendation;
- required citation bindings;
- forbidden unsupported claims.

### 15.5 UI Tests

- `/import` validation.
- Successful import progress timeline.
- `Needs Input` card in Feed.
- Add evidence and re-run flow.
- Source ledger rendering.
- Citation rendering in opportunity memo.
- Research history rendering.
- Rule-fallback badge rendering.

### 15.6 Safety Tests

Safety tests block merge:

- No SSRF to local services.
- No recursive crawl.
- No unsupported citation persists.
- No model output changes source tier.
- No prompt injection bypasses extraction schema.
- No weak or missing evidence routes above `Watch`.
- No raw PII leaks into research prompts.
- No external write or send action is introduced.

## 16. Engineering Harness

### 16.1 Implementation Order

Implementation should proceed in reviewable slices:

| Slice | Scope | Required Review Gate |
| --- | --- | --- |
| Phase 0 | Local bootstrap hardening | Clean-checkout smoke test |
| Phase 1 | DB migration, research schemas, URL policy, direct fetch | DB tests and SSRF safety tests |
| Phase 2 | GLM-4.7-Flash adapter, structured extraction, grounded Thesis schemas | Contract tests and prompt review |
| Phase 3 | Research workflows, scoring projection, Feed publishing, audit | Workflow replay and golden examples |
| Phase 4 | `/import`, `/research`, Feed and memo UI | Playwright screenshots and core-flow test |
| Phase 5 | RC acceptance and documentation | Full test suite, typecheck, build, safety suite |

### 16.2 PR Rules

Preferred branch:

```text
feature/v0-1b-real-opportunity-research
```

The team may use stacked PRs or one branch with phase checkpoints. Each phase must be independently reviewable before the next phase proceeds.

Every PR or checkpoint description includes:

- behavior added;
- migrations added;
- prompt or schema versions changed;
- tests run;
- screenshots for UI changes;
- cost impact;
- security impact;
- rollback path.

### 16.3 Code Review Rejection Conditions

Reject the change if:

- URL fetch can reach private network ranges.
- A workflow step is not idempotent.
- Source tier is assigned by model output.
- A factual Thesis claim has no stored citation.
- Invalid GLM output reaches a business table.
- `Needs Input` can become `Deep Apply`.
- Provider failure prevents the user from continuing manually.
- An external send or submit action appears.
- A database migration has no clean-checkout test.

### 16.4 Versioning

Bump and store:

- `research_version`
- extraction prompt version
- grounded Thesis prompt version
- source-tier allowlist version
- scoring schema version if projected score JSON changes
- rubric version only if rubric semantics change

V0.1-B must not silently alter the Huawei or Xinrong rubric semantics.

## 17. Acceptance Criteria

V0.1-B is complete when:

1. A user can import one real job URL or pasted JD.
2. The opportunity appears in Feed automatically.
3. Directly accessible sources are fetched safely and shown in a source ledger.
4. GLM-4.7-Flash can automatically extract grounded facts when configured.
5. GLM failure degrades to a useful rule-based `Needs Input` result.
6. Company and founder scores remain constrained by V0.1-A evidence caps.
7. Weak evidence cannot route above `Watch`.
8. The user can add up to 10 evidence links or excerpts and re-run research.
9. Re-runs preserve historical sources, runs, scores, and audits.
10. Thesis factual claims have stored citation bindings.
11. Admin can trace the end-to-end request and diagnose failures.
12. Local fixture-mode startup works from a clean checkout through `db:prepare`.
13. Unit, contract, workflow, golden, UI, safety, typecheck, and build gates pass.

## 18. Deferred Next Steps

After V0.1-B proves that one real role can be researched credibly:

1. Add a search provider for broader evidence retrieval.
2. Add automated daily role discovery.
3. Build Apply Studio on top of grounded role and profile evidence.
4. Expand Connection Assist using verified public contact sources.
5. Move background workflows to `apps/worker`.
6. Move SQLite to managed Postgres for hosted multi-user use.
