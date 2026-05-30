# WorthyFit v0.1-A Trusted Scoring Kernel Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make WorthyFit's company/founder scoring conservative, evidence-capped, and visibly explainable.

**Architecture:** Add shared evidence-quality schemas and pure scoring cap functions, then make strong workflow steps store capped raw JSON. `opportunity.score` and UI surfaces consume effective scores instead of model raw scores. Existing DB JSON columns carry v0.1-A fields; no SQL migration is required.

**Tech Stack:** TypeScript, Zod, Vitest, Drizzle/SQLite, Next.js App Router.

---

## File Structure

- `packages/shared/src/rubric.ts`: evidence-quality Zod schemas and extended Xinrong/Huawei dimension schemas.
- `packages/scoring/src/evidence_caps.ts`: pure cap matrix, effective-score helpers, rubric normalization by effective score.
- `packages/scoring/src/strong_subscores.ts`: use effective scores and capped confidence.
- `packages/scoring/src/aggregate.ts`: apply overall confidence cap from strong evidence provenance.
- `packages/scoring/src/effort_router.ts`: add evidence-quality caps to effort routing.
- `packages/scoring/src/version.ts`: bump schema version to `v0.1.1-trust`.
- `packages/workflows/src/prompts/company_enrich.ts`: ask for evidence-quality fields.
- `packages/workflows/src/prompts/founder_enrich.ts`: ask for evidence-quality fields.
- `packages/workflows/src/steps/company_enrich_strong.ts`: parse extended schema, cap, store diagnostics.
- `packages/workflows/src/steps/founder_enrich_strong.ts`: parse extended schema, cap, store diagnostics.
- `packages/workflows/src/steps/opportunity_score.ts`: parse capped strong caches, route by effective Xinrong sum.
- `apps/web/src/app/opportunities/[id]/score-panel.tsx`: render source, strength, cap reason, effective score.
- `apps/web/src/app/feed/page.tsx` and `apps/web/src/app/feed/feed-cockpit.tsx`: show demo evidence and capped sums.

---

### Task 1: Shared Evidence-Quality Schema

**Files:**
- Modify: `packages/shared/src/rubric.ts`
- Test: `packages/shared/test/rubric.test.ts`

- [ ] **Step 1: Add failing tests**

Add tests that assert:

```ts
expect(XinrongDimensionScore.parse({
  score: 3,
  effective_score: 2,
  evidence: ["Series B infrastructure company"],
  confidence: 0.6,
  missing_info: [],
  evidence_quality: {
    source_type: "seed",
    strength: "medium",
    specificity: "company_specific",
    citation_url: null,
    notes: "seed demo evidence",
  },
  cap_reason: "medium evidence caps score at 2",
  why_not_higher: "No verified public market-size evidence.",
  why_not_lower: "Company has stage and sector evidence.",
})).toMatchObject({ effective_score: 2 });
```

Also assert old v0 shape still parses by defaulting `effective_score = score`, `source_type = "seed"`, `strength = "medium"`, `specificity = "generic"`, and non-empty explanation defaults. This preserves fixture compatibility.

- [ ] **Step 2: Run RED**

Run: `pnpm --filter @worthyfit/shared test -- rubric`

- [ ] **Step 3: Implement schema**

Add `EvidenceSourceType`, `EvidenceStrength`, `EvidenceSpecificity`, `EvidenceQuality`, and extend `XinrongDimensionScore` / `HuaweiQualityScore` with defaulted v0.1-A fields.

- [ ] **Step 4: Run GREEN**

Run: `pnpm --filter @worthyfit/shared test -- rubric`

- [ ] **Step 5: Commit**

Commit message: `V0.1A: add evidence quality schemas`

### Task 2: Pure Evidence Cap Functions

**Files:**
- Create: `packages/scoring/src/evidence_caps.ts`
- Modify: `packages/scoring/src/index.ts`
- Modify: `packages/scoring/src/strong_subscores.ts`
- Test: `packages/scoring/test/evidence_caps.test.ts`
- Test: `packages/scoring/test/strong_subscores.test.ts`

- [ ] **Step 1: Add failing tests**

Cover:

```ts
expect(capDimensionScore({ score: 3, strength: "weak", source_type: "seed", specificity: "company_specific", evidence: ["x"], confidence: 0.9 }).effective_score).toBe(1);
expect(capDimensionScore({ score: 3, strength: "medium", source_type: "seed", specificity: "company_specific", evidence: ["x"], confidence: 0.9 }).effective_score).toBe(2);
expect(capDimensionScore({ score: 3, strength: "strong", source_type: "seed", specificity: "company_specific", evidence: ["x"], confidence: 0.9 }).effective_score).toBe(3);
expect(capDimensionScore({ score: 3, strength: "strong", source_type: "model_inference", specificity: "company_specific", evidence: ["x"], confidence: 0.9 }).effective_score).toBe(2);
expect(capDimensionScore({ score: 3, strength: "strong", source_type: "seed", specificity: "generic", evidence: ["x"], confidence: 0.9 }).effective_score).toBe(1);
```

Also assert Xinrong/Huawei normalized scores use effective scores.

- [ ] **Step 2: Run RED**

Run: `pnpm --filter @worthyfit/scoring test -- evidence_caps strong_subscores`

- [ ] **Step 3: Implement caps**

Implement `capDimensionScore()`, `capXinrongRubric()`, `capHuaweiRubric()`, `effectiveXinrongSum()`, `effectiveHuaweiSum()`, and source/confidence cap helpers.

- [ ] **Step 4: Run GREEN**

Run: `pnpm --filter @worthyfit/scoring test -- evidence_caps strong_subscores`

- [ ] **Step 5: Commit**

Commit message: `V0.1A: cap rubric scores by evidence quality`

### Task 3: Overall Confidence and Router Caps

**Files:**
- Modify: `packages/scoring/src/aggregate.ts`
- Modify: `packages/scoring/src/effort_router.ts`
- Test: `packages/scoring/test/aggregate.test.ts`
- Test: `packages/scoring/test/effort_router.test.ts`

- [ ] **Step 1: Add failing tests**

Assert:

- all seed-only company evidence caps overall confidence at `0.60`;
- fixture/missing required company evidence caps at `0.50`;
- missing founder evidence caps recommendation at `watch`;
- missing founder evidence with strong company and role fit caps at `low_cost_apply`;
- `deep_apply` requires capped Xinrong sum `>= 12`.

- [ ] **Step 2: Run RED**

Run: `pnpm --filter @worthyfit/scoring test -- aggregate effort_router`

- [ ] **Step 3: Implement**

Add optional router inputs:

```ts
company_evidence_source?: "fixture" | "seed" | "user" | "public_url" | "verified_public" | "model_inference" | "missing";
founder_evidence_source?: "fixture" | "seed" | "user" | "public_url" | "verified_public" | "model_inference" | "missing";
founder_required_evidence_missing?: boolean;
strong_company_and_role_evidence?: boolean;
```

Preserve existing callers by making fields optional with conservative defaults.

- [ ] **Step 4: Run GREEN**

Run: `pnpm --filter @worthyfit/scoring test -- aggregate effort_router`

- [ ] **Step 5: Commit**

Commit message: `V0.1A: route by capped evidence confidence`

### Task 4: Workflow Strong Cache Enforcement

**Files:**
- Modify: `packages/workflows/src/prompts/company_enrich.ts`
- Modify: `packages/workflows/src/prompts/founder_enrich.ts`
- Modify: `packages/workflows/src/steps/company_enrich_strong.ts`
- Modify: `packages/workflows/src/steps/founder_enrich_strong.ts`
- Modify: `packages/workflows/src/steps/opportunity_score.ts`
- Test: `packages/workflows/test/steps/company_enrich_strong.test.ts`
- Test: `packages/workflows/test/steps/founder_enrich_strong.test.ts`
- Test: `packages/workflows/test/steps/opportunity_score.test.ts`
- Test: `packages/workflows/test/safety/trusted_scoring.test.ts`

- [ ] **Step 1: Add failing tests**

Assert strong steps store `effective_score`, `evidence_quality`, and `cap_reason`; weak founder evidence does not yield founder quality `100`; `opportunity.score` stores schema `v0.1.1-trust`; weak company data cannot route to `deep_apply`.

- [ ] **Step 2: Run RED**

Run: `pnpm --filter @worthyfit/workflows test -- company_enrich_strong founder_enrich_strong opportunity_score trusted_scoring`

- [ ] **Step 3: Implement**

Use cap helpers immediately after parsing model output. Store capped raw JSON and diagnostics in caches. Parse Huawei raw JSON with `HuaweiRubric`, not an untyped cache object. Pass capped source metadata into `effortRouter`.

- [ ] **Step 4: Run GREEN**

Run: `pnpm --filter @worthyfit/workflows test -- company_enrich_strong founder_enrich_strong opportunity_score trusted_scoring`

- [ ] **Step 5: Commit**

Commit message: `V0.1A: enforce trusted scoring in workflows`

### Task 5: UI Trust Labels

**Files:**
- Modify: `apps/web/src/app/opportunities/[id]/score-panel.tsx`
- Modify: `apps/web/src/app/feed/page.tsx`
- Modify: `apps/web/src/app/feed/feed-cockpit.tsx`
- Test: `apps/web/src/app/opportunities/[id]/page.test.tsx`
- Test: `apps/web/src/app/feed/page.test.tsx`

- [ ] **Step 1: Add failing tests**

Assert:

- score panel displays `Seed evidence`, `medium`, and a cap reason;
- score panel displays `effective 2/3` when raw score is `3`;
- feed displays `Demo evidence` for seed/fixture strong caches;
- full scores render a source/strength label.

- [ ] **Step 2: Run RED**

Run: `pnpm --filter @worthyfit/web test -- page`

- [ ] **Step 3: Implement**

Render evidence chips beside each Xinrong/Huawei dimension. Use effective score when present; fall back to score for old rows. Add a feed-level trust notice when selected card has seed or fixture evidence.

- [ ] **Step 4: Run GREEN**

Run: `pnpm --filter @worthyfit/web test -- page`

- [ ] **Step 5: Commit**

Commit message: `V0.1A: show scoring trust labels in UI`

### Task 6: Final Verification

**Files:**
- Modify only if verification exposes a defect.

- [ ] **Step 1: Run package verification**

Run:

```bash
pnpm --filter @worthyfit/shared test
pnpm --filter @worthyfit/scoring test
pnpm --filter @worthyfit/workflows test
pnpm --filter @worthyfit/web test
pnpm --filter @worthyfit/web typecheck
pnpm --filter @worthyfit/web build
```

- [ ] **Step 2: Inspect git status**

Run: `git status --short`

Only intended tracked files plus pre-existing untracked fixture files may remain.

- [ ] **Step 3: Commit verification fixes if needed**

Commit message: `V0.1A: close trusted scoring verification`
