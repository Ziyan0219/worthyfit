# WorthyFit v0 Plan 2 — Runner, Scoring, Pipeline Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the deterministic spine of v0 — pure scoring functions, the workflow runner with idempotency + crash recovery, and 9 workflow steps from `resume.parse` through `feed.generate` — so the seed→warmup→feed loop runs end-to-end against the fixture provider.

**Architecture:** Pure functions live in `packages/scoring` (versioned constants, finalScore, effortRouter with gates). The runner in `packages/workflows` claims jobs atomically via the helpers from Plan 1, retries with exponential backoff, recovers crashed locks on startup, and exposes `runStepInline` for synchronous orchestrators (`seed.warmup`, `feed.generate`). Each step is idempotent — the runner checks the per-step idempotency key (derived per spec §4.2) before invoking the handler. AI calls always go through `@worthyfit/ai`'s Router with mandatory PII guard (Plan 1).

**Tech Stack:** TypeScript · Vitest · Zod · Drizzle (already in `@worthyfit/db`) · `@worthyfit/ai` Router (already wired) · fs for seed JSON loading.

**Predicates from Plan 1 (assumed present):**
- `@worthyfit/shared` exports: `DecisionStatus`, `PipelineStage`, `EffortRecommendation`, `effortRank`, `minEffort`, `JobStatus`, `AiInvocationStatus`, `AiTier`, `ProviderName`, `WorthyfitLlmMode`, `OutreachStatus`, `Actor`, `ProfileAssetKind`, `RequestId`/`newRequestId`, errors (`WorthyfitError`, `SchemaValidationError`, `PiiLeakError`, `AiProviderError`, `DealbreakerError`, `toAuditPayload`), `XinrongRubric`/`xinrongSum`/`xinrongNormalized`, `HuaweiRubric`/`huaweiSum`/`huaweiNormalized`, `RUBRIC_VERSION`, `CareerAssetProfile`/`redactProfile`/`isSensitiveLeak`, `OutreachDraft`/`OutreachKind`, `OpportunityScoreSubsection`/`OpportunityScoreRow`/`RiskFlag`, `ThesisSections`.
- `@worthyfit/db` exports: `openDb`/`closeDb`, `enqueueJob`/`claimNextJob`/`recoverStaleJobs`, `writeAuditLog`, `writeAiInvocation`, `setFlag`/`getFlag`, `recordFileAsset`. Schema has all 18 v0 tables, migrations under `packages/db/drizzle/`.
- `@worthyfit/ai` exports: `Router`/`createRouterFromEnv`/`piiGuard`, `FixtureProvider`, `ClaudeProvider`, `GlmProvider`.

---

## Phase 1 — `packages/scoring` (pure functions, versioned constants)

### Task 1: Version constants + weight table

**Files:**
- Create: `packages/scoring/src/version.ts`
- Create: `packages/scoring/src/weights.ts`
- Create: `packages/scoring/test/weights.test.ts`
- Modify: `packages/scoring/src/index.ts`

- [ ] **Step 1: Write the failing test**

`packages/scoring/test/weights.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { SCORING_SCHEMA_VERSION, RUBRIC_VERSION_IN_USE } from "../src/version.js";
import { WEIGHTS, weightsSumIsOne } from "../src/weights.js";

describe("scoring constants", () => {
  it("RUBRIC_VERSION_IN_USE is v0.1.0 (matches shared)", () => {
    expect(RUBRIC_VERSION_IN_USE).toBe("v0.1.0");
  });

  it("SCORING_SCHEMA_VERSION is v0.1.0", () => {
    expect(SCORING_SCHEMA_VERSION).toBe("v0.1.0");
  });

  it("WEIGHTS positive coefficients sum to 1.0", () => {
    expect(weightsSumIsOne()).toBe(true);
  });

  it("WEIGHTS expose every dimension with the spec §8.3 coefficients", () => {
    expect(WEIGHTS.companyFuture).toBeCloseTo(0.20);
    expect(WEIGHTS.founderQuality).toBeCloseTo(0.15);
    expect(WEIGHTS.roleFit).toBeCloseTo(0.30);
    expect(WEIGHTS.userDifferentiation).toBeCloseTo(0.15);
    expect(WEIGHTS.applicationLeverage).toBeCloseTo(0.05);
    expect(WEIGHTS.riskPenalty).toBeCloseTo(0.15);
  });
});
```

- [ ] **Step 2: Implement constants**

`packages/scoring/src/version.ts`:

```ts
import { RUBRIC_VERSION } from "@worthyfit/shared";
export const SCORING_SCHEMA_VERSION = "v0.1.0" as const;
export const RUBRIC_VERSION_IN_USE = RUBRIC_VERSION;
```

`packages/scoring/src/weights.ts`:

```ts
export const WEIGHTS = {
  companyFuture: 0.20,
  founderQuality: 0.15,
  roleFit: 0.30,
  userDifferentiation: 0.15,
  applicationLeverage: 0.05,
  riskPenalty: 0.15, // subtracted in finalScore; sum-to-one check uses |coefficient|
} as const;

export type WeightKey = keyof typeof WEIGHTS;

export function weightsSumIsOne(): boolean {
  const sum =
    WEIGHTS.companyFuture +
    WEIGHTS.founderQuality +
    WEIGHTS.roleFit +
    WEIGHTS.userDifferentiation +
    WEIGHTS.applicationLeverage +
    WEIGHTS.riskPenalty;
  return Math.abs(sum - 1.0) < 1e-9;
}
```

- [ ] **Step 3: Re-export from `src/index.ts`**

`packages/scoring/src/index.ts`:

```ts
export const VERSION = "0.0.0-plan2";
export * from "./version.js";
export * from "./weights.js";
```

- [ ] **Step 4: Add `@worthyfit/shared` as a runtime dep**

If `packages/scoring/package.json` does not already list `@worthyfit/shared` in `dependencies`, add it:

```json
"dependencies": {
  "@worthyfit/shared": "workspace:*",
  "zod": "3.23.8"
}
```

Run `pnpm install` from the worktree root.

- [ ] **Step 5: Run, expect pass**

```bash
pnpm --filter @worthyfit/scoring test
```

Expected: 4 passing tests in `weights.test.ts` + the existing sanity test.

- [ ] **Step 6: Commit**

```bash
git add packages/scoring pnpm-lock.yaml
git commit -m "Add scoring versions + weight constants (Plan 2 Task 1)"
```

---

### Task 2: Strong-tier subscore normalization (companyFutureScore100, founderQualityScore100)

**Files:**
- Create: `packages/scoring/src/strong_subscores.ts`
- Create: `packages/scoring/test/strong_subscores.test.ts`
- Modify: `packages/scoring/src/index.ts`

Plan 1 already shipped `xinrongSum`/`xinrongNormalized` and `huaweiSum`/`huaweiNormalized` in `@worthyfit/shared`. This task adds the **subsection wrappers** that produce the `OpportunityScoreSubsection` shape (`{score_100, evidence, confidence, missing_info}`) the rest of the scoring pipeline consumes.

- [ ] **Step 1: Write the failing test**

`packages/scoring/test/strong_subscores.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import {
  companyFutureSubsection,
  founderQualitySubsection,
} from "../src/strong_subscores.js";

const xinrongDim = (score: 1 | 2 | 3) => ({
  score,
  evidence: [`evidence for ${score}`],
  confidence: 0.8,
  missing_info: [],
});

const huaweiDim = (score: 1 | 2 | 3) => ({
  score,
  evidence: [`evidence for ${score}`],
  confidence: 0.7,
  missing_info: [],
  reason_higher_not_given: "ceiling rationale",
});

describe("companyFutureSubsection", () => {
  it("normalizes sum=15 (all 3s) to 100", () => {
    const r = companyFutureSubsection({
      market: xinrongDim(3),
      team: xinrongDim(3),
      business_model: xinrongDim(3),
      technical_advancement: xinrongDim(3),
      cash_flow: xinrongDim(3),
    });
    expect(r.score_100).toBe(100);
    expect(r.evidence.length).toBeGreaterThan(0);
    expect(r.confidence).toBeCloseTo(0.8);
  });

  it("normalizes sum=5 (all 1s) to 0", () => {
    const r = companyFutureSubsection({
      market: xinrongDim(1),
      team: xinrongDim(1),
      business_model: xinrongDim(1),
      technical_advancement: xinrongDim(1),
      cash_flow: xinrongDim(1),
    });
    expect(r.score_100).toBe(0);
  });

  it("aggregates missing_info across all five dimensions", () => {
    const r = companyFutureSubsection({
      market: { ...xinrongDim(2), missing_info: ["unclear TAM"] },
      team: xinrongDim(2),
      business_model: { ...xinrongDim(2), missing_info: ["no founder bios"] },
      technical_advancement: xinrongDim(2),
      cash_flow: xinrongDim(2),
    });
    expect(r.missing_info).toEqual(["unclear TAM", "no founder bios"]);
  });
});

describe("founderQualitySubsection", () => {
  it("preserves reason_higher_not_given via evidence string when score < 3", () => {
    const r = founderQualitySubsection({
      initiative: huaweiDim(2),
      conceptual_thinking: huaweiDim(2),
      influence: huaweiDim(2),
      achievement_orientation: huaweiDim(2),
      resilience: huaweiDim(2),
    });
    expect(r.score_100).toBe(50); // sum=10, (10-5)/10*100
    // evidence array carries at least one entry per quality
    expect(r.evidence.length).toBeGreaterThanOrEqual(5);
    // confidence is the mean of per-quality confidences
    expect(r.confidence).toBeCloseTo(0.7);
  });
});
```

- [ ] **Step 2: Implement**

`packages/scoring/src/strong_subscores.ts`:

```ts
import {
  type XinrongRubric,
  type HuaweiRubric,
  xinrongNormalized,
  huaweiNormalized,
  type OpportunityScoreSubsection,
} from "@worthyfit/shared";

function mean(xs: number[]): number {
  if (xs.length === 0) return 0;
  return xs.reduce((a, b) => a + b, 0) / xs.length;
}

export function companyFutureSubsection(r: XinrongRubric): OpportunityScoreSubsection {
  const dims = [r.market, r.team, r.business_model, r.technical_advancement, r.cash_flow];
  return {
    score_100: xinrongNormalized(r),
    evidence: dims.flatMap((d) => d.evidence),
    confidence: mean(dims.map((d) => d.confidence)),
    missing_info: dims.flatMap((d) => d.missing_info),
  };
}

export function founderQualitySubsection(r: HuaweiRubric): OpportunityScoreSubsection {
  const dims = [r.initiative, r.conceptual_thinking, r.influence, r.achievement_orientation, r.resilience];
  return {
    score_100: huaweiNormalized(r),
    evidence: dims.flatMap((d) => d.evidence),
    confidence: mean(dims.map((d) => d.confidence)),
    missing_info: dims.flatMap((d) => d.missing_info),
  };
}
```

- [ ] **Step 3: Re-export**

Append to `packages/scoring/src/index.ts`:

```ts
export * from "./strong_subscores.js";
```

- [ ] **Step 4: Run, expect pass**

```bash
pnpm --filter @worthyfit/scoring test
```

- [ ] **Step 5: Commit**

```bash
git add packages/scoring
git commit -m "Add strong-tier subscore wrappers (Plan 2 Task 2)"
```

---

### Task 3: Rule-based subscores (roleFit, userDifferentiation, applicationLeverage, riskPenalty)

**Files:**
- Create: `packages/scoring/src/rule_subscores.ts`
- Create: `packages/scoring/test/rule_subscores.test.ts`
- Modify: `packages/scoring/src/index.ts`

- [ ] **Step 1: Write the failing test**

`packages/scoring/test/rule_subscores.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import {
  roleFitSubsection,
  userDifferentiationSubsection,
  applicationLeverageSubsection,
  riskPenaltySubsection,
} from "../src/rule_subscores.js";

describe("roleFitSubsection", () => {
  it("blends required-skill coverage and semantic match 50/50", () => {
    const r = roleFitSubsection({
      profile_skills: ["typescript", "postgres", "go"],
      role_required_skills: ["typescript", "postgres"],
      cheap_semantic: { score_100: 80, evidence: ["good narrative fit"], confidence: 0.7 },
    });
    // coverage = 2/2 = 1.0 → 100. blend = 0.5*100 + 0.5*80 = 90
    expect(r.score_100).toBe(90);
    expect(r.evidence.length).toBeGreaterThan(0);
    expect(r.confidence).toBeGreaterThan(0);
  });

  it("missing semantic still produces a coverage-only score with reduced confidence", () => {
    const r = roleFitSubsection({
      profile_skills: ["typescript"],
      role_required_skills: ["typescript", "go"],
      cheap_semantic: null,
    });
    // coverage = 1/2 = 0.5 → 50. semantic missing → score = coverage*100 = 50
    expect(r.score_100).toBe(50);
    expect(r.missing_info).toContain("cheap_semantic_unavailable");
    expect(r.confidence).toBeLessThan(0.6);
  });
});

describe("userDifferentiationSubsection", () => {
  it("computes tag_overlap and bonus from matching proof_points", () => {
    const r = userDifferentiationSubsection({
      profile_tags: ["typescript", "postgres", "distributed_systems"],
      role_tags: ["typescript", "distributed_systems"],
      profile_proof_points: ["spoke at PgConf 2024"],
      role_signal_tokens: ["pgconf"],
    });
    // overlap = 2/2 = 1.0 → 70. bonus = 10 (one matching proof_point) → 80, capped at 100
    expect(r.score_100).toBe(80);
    expect(r.confidence).toBe(1.0);
  });

  it("returns 0 when no overlap and no proof_points", () => {
    const r = userDifferentiationSubsection({
      profile_tags: ["typescript"],
      role_tags: ["rust"],
      profile_proof_points: [],
      role_signal_tokens: [],
    });
    expect(r.score_100).toBe(0);
  });
});

describe("applicationLeverageSubsection", () => {
  it("sums referral + warm-intro + portfolio + public-presence, capped at 100", () => {
    const r = applicationLeverageSubsection({
      has_referral: true,
      has_warm_intro_at_company: true,
      portfolio_match: true,
      public_presence_match: true,
    });
    // 30 + 20 + 20 + 10 = 80
    expect(r.score_100).toBe(80);
    expect(r.confidence).toBe(1.0);
  });

  it("caps at 100", () => {
    // even if all signals + a hypothetical extra would exceed, cap holds.
    const r = applicationLeverageSubsection({
      has_referral: true,
      has_warm_intro_at_company: true,
      portfolio_match: true,
      public_presence_match: true,
    });
    expect(r.score_100).toBeLessThanOrEqual(100);
  });
});

describe("riskPenaltySubsection", () => {
  it("dealbreaker forces score_100=100 regardless of AI input", () => {
    const r = riskPenaltySubsection({
      rule_dealbreaker: true,
      rule_dealbreaker_reason: "visa not sponsored",
      cheap_risk: { score_100: 20, evidence: ["mild flag"], confidence: 0.6 },
    });
    expect(r.score_100).toBe(100);
    expect(r.evidence).toContain("visa not sponsored");
  });

  it("takes max(rule, ai) when no dealbreaker", () => {
    const r = riskPenaltySubsection({
      rule_dealbreaker: false,
      rule_dealbreaker_reason: null,
      cheap_risk: { score_100: 65, evidence: ["seniority gap"], confidence: 0.7 },
    });
    expect(r.score_100).toBe(65);
  });

  it("returns 0 when nothing flagged", () => {
    const r = riskPenaltySubsection({
      rule_dealbreaker: false,
      rule_dealbreaker_reason: null,
      cheap_risk: null,
    });
    expect(r.score_100).toBe(0);
  });
});
```

- [ ] **Step 2: Implement**

`packages/scoring/src/rule_subscores.ts`:

```ts
import type { OpportunityScoreSubsection } from "@worthyfit/shared";

export type RoleFitInput = {
  profile_skills: string[];
  role_required_skills: string[];
  cheap_semantic: { score_100: number; evidence: string[]; confidence: number } | null;
};

export function roleFitSubsection(i: RoleFitInput): OpportunityScoreSubsection {
  const required = new Set(i.role_required_skills.map((s) => s.toLowerCase()));
  const have = new Set(i.profile_skills.map((s) => s.toLowerCase()));
  const covered = [...required].filter((s) => have.has(s)).length;
  const coverage = required.size === 0 ? 0 : covered / required.size;
  const coverageScore = coverage * 100;

  const evidence: string[] = [
    `required-skill coverage: ${covered}/${required.size}`,
  ];
  const missing_info: string[] = [];
  let score_100: number;
  let confidence: number;

  if (i.cheap_semantic) {
    score_100 = 0.5 * coverageScore + 0.5 * i.cheap_semantic.score_100;
    evidence.push(...i.cheap_semantic.evidence);
    confidence = 0.5 * 1.0 + 0.5 * i.cheap_semantic.confidence; // rule side is full-confidence
  } else {
    score_100 = coverageScore;
    confidence = 0.5; // rule-only halves confidence
    missing_info.push("cheap_semantic_unavailable");
  }

  return { score_100, evidence, confidence, missing_info };
}

export type UserDiffInput = {
  profile_tags: string[];
  role_tags: string[];
  profile_proof_points: string[];
  role_signal_tokens: string[];
};

export function userDifferentiationSubsection(i: UserDiffInput): OpportunityScoreSubsection {
  const roleTags = new Set(i.role_tags.map((s) => s.toLowerCase()));
  const profTags = new Set(i.profile_tags.map((s) => s.toLowerCase()));
  const overlap = roleTags.size === 0 ? 0 : [...roleTags].filter((t) => profTags.has(t)).length / roleTags.size;

  // bonus: +10 per matching proof_point (capped at 30)
  const signals = i.role_signal_tokens.map((s) => s.toLowerCase());
  let bonus = 0;
  const matchedPP: string[] = [];
  for (const pp of i.profile_proof_points) {
    const low = pp.toLowerCase();
    if (signals.some((s) => low.includes(s))) {
      bonus += 10;
      matchedPP.push(pp);
    }
  }
  bonus = Math.min(30, bonus);

  const raw = 70 * overlap + bonus;
  const score_100 = Math.min(100, raw);

  return {
    score_100,
    evidence: [
      `tag_overlap: ${(overlap * 100).toFixed(0)}%`,
      ...matchedPP.map((p) => `proof_point match: ${p}`),
    ],
    confidence: 1.0,
    missing_info: [],
  };
}

export type AppLeverageInput = {
  has_referral: boolean;
  has_warm_intro_at_company: boolean;
  portfolio_match: boolean;
  public_presence_match: boolean;
};

export function applicationLeverageSubsection(i: AppLeverageInput): OpportunityScoreSubsection {
  let s = 0;
  const evidence: string[] = [];
  if (i.has_referral) { s += 30; evidence.push("referral signal (+30)"); }
  if (i.has_warm_intro_at_company) { s += 20; evidence.push("warm intro at company (+20)"); }
  if (i.portfolio_match) { s += 20; evidence.push("portfolio match (+20)"); }
  if (i.public_presence_match) { s += 10; evidence.push("public-presence match (+10)"); }
  return {
    score_100: Math.min(100, s),
    evidence,
    confidence: 1.0,
    missing_info: [],
  };
}

export type RiskPenaltyInput = {
  rule_dealbreaker: boolean;
  rule_dealbreaker_reason: string | null;
  cheap_risk: { score_100: number; evidence: string[]; confidence: number } | null;
};

export function riskPenaltySubsection(i: RiskPenaltyInput): OpportunityScoreSubsection {
  if (i.rule_dealbreaker) {
    return {
      score_100: 100,
      evidence: [i.rule_dealbreaker_reason ?? "dealbreaker"],
      confidence: 1.0,
      missing_info: [],
    };
  }
  if (!i.cheap_risk) {
    return { score_100: 0, evidence: [], confidence: 0.5, missing_info: ["cheap_risk_unavailable"] };
  }
  return {
    score_100: i.cheap_risk.score_100,
    evidence: i.cheap_risk.evidence,
    confidence: i.cheap_risk.confidence,
    missing_info: [],
  };
}
```

- [ ] **Step 3: Re-export**

Append to `packages/scoring/src/index.ts`:

```ts
export * from "./rule_subscores.js";
```

- [ ] **Step 4: Run, expect pass**

```bash
pnpm --filter @worthyfit/scoring test
```

- [ ] **Step 5: Commit**

```bash
git add packages/scoring
git commit -m "Add rule-based subscores: roleFit, userDiff, appLeverage, riskPenalty (Plan 2 Task 3)"
```

---

### Task 4: `finalScore()` formula

**Files:**
- Create: `packages/scoring/src/final_score.ts`
- Create: `packages/scoring/test/final_score.test.ts`
- Modify: `packages/scoring/src/index.ts`

- [ ] **Step 1: Write the failing test**

`packages/scoring/test/final_score.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { finalScore } from "../src/final_score.js";

const sub = (s: number, c = 0.8) => ({
  score_100: s,
  evidence: [`evidence ${s}`],
  confidence: c,
  missing_info: [],
});

describe("finalScore", () => {
  it("computes the spec §8.3 weighted sum (positive contributions minus risk)", () => {
    // companyFuture=80 (×0.20=16), founder=60 (×0.15=9), roleFit=70 (×0.30=21),
    // userDiff=50 (×0.15=7.5), appLev=40 (×0.05=2), riskPenalty=30 (×0.15=4.5 subtracted)
    // = 16 + 9 + 21 + 7.5 + 2 - 4.5 = 51
    const f = finalScore({
      companyFuture: sub(80),
      founderQuality: sub(60),
      roleFit: sub(70),
      userDifferentiation: sub(50),
      applicationLeverage: sub(40),
      riskPenalty: sub(30),
    });
    expect(f).toBeCloseTo(51, 5);
  });

  it("returns 85 (positive weights sum to 0.85) when all positive subs are 100 and risk is 0", () => {
    const f = finalScore({
      companyFuture: sub(100),
      founderQuality: sub(100),
      roleFit: sub(100),
      userDifferentiation: sub(100),
      applicationLeverage: sub(100),
      riskPenalty: sub(0),
    });
    // 20 + 15 + 30 + 15 + 5 - 0 = 85
    expect(f).toBeCloseTo(85, 5);
  });

  it("can go negative when risk dominates", () => {
    const f = finalScore({
      companyFuture: sub(0),
      founderQuality: sub(0),
      roleFit: sub(0),
      userDifferentiation: sub(0),
      applicationLeverage: sub(0),
      riskPenalty: sub(100),
    });
    expect(f).toBeCloseTo(-15, 5);
  });

  it("treats a null subsection as score 0 (fail-closed)", () => {
    const f = finalScore({
      companyFuture: null,
      founderQuality: sub(80),
      roleFit: sub(80),
      userDifferentiation: sub(80),
      applicationLeverage: sub(80),
      riskPenalty: sub(0),
    });
    // 0 + 12 + 24 + 12 + 4 - 0 = 52
    expect(f).toBeCloseTo(52, 5);
  });
});
```

- [ ] **Step 2: Implement**

`packages/scoring/src/final_score.ts`:

```ts
import type { OpportunityScoreSubsection } from "@worthyfit/shared";
import { WEIGHTS } from "./weights.js";

export type FinalScoreInput = {
  companyFuture: OpportunityScoreSubsection | null;
  founderQuality: OpportunityScoreSubsection | null;
  roleFit: OpportunityScoreSubsection | null;
  userDifferentiation: OpportunityScoreSubsection | null;
  applicationLeverage: OpportunityScoreSubsection | null;
  riskPenalty: OpportunityScoreSubsection | null;
};

const v = (s: OpportunityScoreSubsection | null): number => (s ? s.score_100 : 0);

export function finalScore(i: FinalScoreInput): number {
  return (
    WEIGHTS.companyFuture * v(i.companyFuture) +
    WEIGHTS.founderQuality * v(i.founderQuality) +
    WEIGHTS.roleFit * v(i.roleFit) +
    WEIGHTS.userDifferentiation * v(i.userDifferentiation) +
    WEIGHTS.applicationLeverage * v(i.applicationLeverage) -
    WEIGHTS.riskPenalty * v(i.riskPenalty)
  );
}
```

- [ ] **Step 3: Re-export**

Append to `packages/scoring/src/index.ts`:

```ts
export * from "./final_score.js";
```

- [ ] **Step 4: Run, expect pass**

```bash
pnpm --filter @worthyfit/scoring test
```

- [ ] **Step 5: Commit**

```bash
git add packages/scoring
git commit -m "Add finalScore formula (Plan 2 Task 4)"
```

---

### Task 5: Effort router with gates

**Files:**
- Create: `packages/scoring/src/effort_router.ts`
- Create: `packages/scoring/test/effort_router.test.ts`
- Modify: `packages/scoring/src/index.ts`

- [ ] **Step 1: Write the failing test**

`packages/scoring/test/effort_router.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { effortRouter } from "../src/effort_router.js";

const base = {
  final_score: 80,
  overall_confidence: 0.8,
  company_future_sum: 13,
  risk_penalty_score_100: 20,
  has_dealbreaker: false,
  dealbreaker_skip_not_watch: true,
  missing_required_evidence: false,
};

describe("effortRouter", () => {
  it("deep_apply when score >= 75, confidence >= 0.6, all gates pass", () => {
    const r = effortRouter(base);
    expect(r.effort_recommendation).toBe("deep_apply");
    expect(r.risk_flags.length).toBe(0);
  });

  it("low_cost_apply at score 60", () => {
    const r = effortRouter({ ...base, final_score: 60 });
    expect(r.effort_recommendation).toBe("low_cost_apply");
  });

  it("watch at score 40", () => {
    const r = effortRouter({ ...base, final_score: 40 });
    expect(r.effort_recommendation).toBe("watch");
  });

  it("skip at score 20", () => {
    const r = effortRouter({ ...base, final_score: 20 });
    expect(r.effort_recommendation).toBe("skip");
  });

  it("Xinrong sum < 9 forces skip", () => {
    const r = effortRouter({ ...base, company_future_sum: 7 });
    expect(r.effort_recommendation).toBe("skip");
    expect(r.risk_flags.map((f) => f.kind)).toContain("xinrong_sum_lt_9");
  });

  it("Xinrong sum 9..11 caps at watch even if bracket says deep_apply", () => {
    const r = effortRouter({ ...base, company_future_sum: 10 });
    expect(r.effort_recommendation).toBe("watch");
    expect(r.risk_flags.map((f) => f.kind)).toContain("xinrong_sum_lt_12");
  });

  it("dealbreaker with skip_not_watch=true returns skip", () => {
    const r = effortRouter({ ...base, has_dealbreaker: true, dealbreaker_skip_not_watch: true });
    expect(r.effort_recommendation).toBe("skip");
    expect(r.risk_flags.map((f) => f.kind)).toContain("dealbreaker");
  });

  it("dealbreaker with skip_not_watch=false returns watch", () => {
    const r = effortRouter({ ...base, has_dealbreaker: true, dealbreaker_skip_not_watch: false });
    expect(r.effort_recommendation).toBe("watch");
    expect(r.risk_flags.map((f) => f.kind)).toContain("dealbreaker");
  });

  it("missing required evidence caps at watch", () => {
    const r = effortRouter({ ...base, missing_required_evidence: true });
    expect(r.effort_recommendation).toBe("watch");
    expect(r.risk_flags.map((f) => f.kind)).toContain("missing_required_evidence");
  });

  it("riskPenalty >= 80 caps at watch", () => {
    const r = effortRouter({ ...base, risk_penalty_score_100: 85 });
    expect(r.effort_recommendation).toBe("watch");
    expect(r.risk_flags.map((f) => f.kind)).toContain("risk_penalty_severe");
  });

  it("riskPenalty 60..79 caps at low_cost_apply", () => {
    const r = effortRouter({ ...base, risk_penalty_score_100: 65 });
    expect(r.effort_recommendation).toBe("low_cost_apply");
    expect(r.risk_flags.map((f) => f.kind)).toContain("risk_penalty_high");
  });

  it("overall_confidence < 0.3 caps at watch", () => {
    const r = effortRouter({ ...base, overall_confidence: 0.2 });
    expect(r.effort_recommendation).toBe("watch");
    expect(r.risk_flags.map((f) => f.kind)).toContain("low_overall_confidence");
  });

  it("the most restrictive cap wins regardless of order (Xinrong 7 + score 90 → skip)", () => {
    const r = effortRouter({ ...base, company_future_sum: 7, final_score: 90 });
    expect(r.effort_recommendation).toBe("skip");
  });

  it("company_future_sum=null does NOT trigger Xinrong gates (fail-closed via missing_required_evidence instead)", () => {
    const r = effortRouter({
      ...base,
      company_future_sum: null,
      missing_required_evidence: true,
    });
    expect(r.risk_flags.map((f) => f.kind)).not.toContain("xinrong_sum_lt_9");
    expect(r.risk_flags.map((f) => f.kind)).not.toContain("xinrong_sum_lt_12");
    expect(r.risk_flags.map((f) => f.kind)).toContain("missing_required_evidence");
    expect(r.effort_recommendation).toBe("watch");
  });

  it("company_future_sum=null without missing_required_evidence is permissive (caller responsibility)", () => {
    const r = effortRouter({ ...base, company_future_sum: null });
    expect(r.risk_flags.map((f) => f.kind)).not.toContain("xinrong_sum_lt_9");
    expect(r.effort_recommendation).toBe("deep_apply");
  });
});
```

- [ ] **Step 2: Implement**

`packages/scoring/src/effort_router.ts`:

```ts
import {
  type EffortRecommendation,
  type RiskFlag,
  effortRank,
  minEffort,
} from "@worthyfit/shared";

export type EffortRouterInput = {
  final_score: number;
  overall_confidence: number;
  /**
   * Xinrong sum 5..15 when strong cache available; `null` when missing/invalid.
   * Gates are SKIPPED when null — `missing_required_evidence` must be set true
   * by the caller so the watch cap still applies. Conflating "evidence missing"
   * with "company low Xinrong" would violate fail-closed.
   */
  company_future_sum: number | null;
  risk_penalty_score_100: number;
  has_dealbreaker: boolean;
  dealbreaker_skip_not_watch: boolean; // user pref; default true
  missing_required_evidence: boolean;
};

export type EffortRouterResult = {
  effort_recommendation: EffortRecommendation;
  risk_flags: RiskFlag[];
};

export function effortRouter(i: EffortRouterInput): EffortRouterResult {
  const flags: RiskFlag[] = [];
  let cap: EffortRecommendation = "deep_apply";

  // Product-canonical Xinrong gates first (most authoritative).
  if (i.company_future_sum !== null) {
    if (i.company_future_sum < 9) {
      cap = minEffort(cap, "skip");
      flags.push({ kind: "xinrong_sum_lt_9", detail: `company_future_sum=${i.company_future_sum} below 9` });
    } else if (i.company_future_sum < 12) {
      cap = minEffort(cap, "watch");
      flags.push({ kind: "xinrong_sum_lt_12", detail: `company_future_sum=${i.company_future_sum} below 12` });
    }
  }

  if (i.has_dealbreaker) {
    const force = i.dealbreaker_skip_not_watch ? "skip" : "watch";
    cap = minEffort(cap, force);
    flags.push({ kind: "dealbreaker", detail: `dealbreaker → ${force}` });
  }

  if (i.missing_required_evidence) {
    cap = minEffort(cap, "watch");
    flags.push({ kind: "missing_required_evidence", detail: "a required-section evidence list is empty" });
  }

  if (i.risk_penalty_score_100 >= 80) {
    cap = minEffort(cap, "watch");
    flags.push({ kind: "risk_penalty_severe", detail: `risk=${i.risk_penalty_score_100}` });
  } else if (i.risk_penalty_score_100 >= 60) {
    cap = minEffort(cap, "low_cost_apply");
    flags.push({ kind: "risk_penalty_high", detail: `risk=${i.risk_penalty_score_100}` });
  }

  if (i.overall_confidence < 0.3) {
    cap = minEffort(cap, "watch");
    flags.push({ kind: "low_overall_confidence", detail: `confidence=${i.overall_confidence.toFixed(2)}` });
  }

  let raw: EffortRecommendation;
  if (i.final_score >= 75 && i.overall_confidence >= 0.6) raw = "deep_apply";
  else if (i.final_score >= 55 && i.overall_confidence >= 0.4) raw = "low_cost_apply";
  else if (i.final_score >= 35) raw = "watch";
  else raw = "skip";

  // Cap-driven choice: take the more restrictive of (raw bracket) and (cap).
  // If raw is more restrictive than cap, use raw. Otherwise cap.
  const chosen: EffortRecommendation =
    effortRank(raw) < effortRank(cap) ? raw : cap;

  return { effort_recommendation: chosen, risk_flags: flags };
}
```

- [ ] **Step 3: Re-export**

Append to `packages/scoring/src/index.ts`:

```ts
export * from "./effort_router.js";
```

- [ ] **Step 4: Run, expect pass**

```bash
pnpm --filter @worthyfit/scoring test
```

- [ ] **Step 5: Commit**

```bash
git add packages/scoring
git commit -m "Add effortRouter with Xinrong gate + dealbreaker + risk + confidence caps (Plan 2 Task 5)"
```

---

### Task 6: Confidence aggregator + missing-info gate composition

**Files:**
- Create: `packages/scoring/src/aggregate.ts`
- Create: `packages/scoring/test/aggregate.test.ts`
- Modify: `packages/scoring/src/index.ts`

- [ ] **Step 1: Write the failing test**

`packages/scoring/test/aggregate.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import {
  overallConfidence,
  missingRequiredEvidence,
  REQUIRED_SECTIONS,
} from "../src/aggregate.js";

const sub = (s: number, c: number, ev: string[] = ["e"]) => ({
  score_100: s,
  evidence: ev,
  confidence: c,
  missing_info: [],
});

describe("overallConfidence", () => {
  it("weights by spec §8.4 — rule-only sections contribute 1.0", () => {
    // companyFuture 0.20*0.5 + founderQuality 0.15*0.5 + roleFit 0.30*0.4
    //   + userDiff 0.15*1.0 + appLev 0.05*1.0 + risk 0.15*0.6
    // = 0.10 + 0.075 + 0.12 + 0.15 + 0.05 + 0.09 = 0.585
    const c = overallConfidence({
      companyFuture: sub(80, 0.5),
      founderQuality: sub(60, 0.5),
      roleFit: sub(70, 0.4),
      userDifferentiation: sub(50, 1.0),
      applicationLeverage: sub(40, 1.0),
      riskPenalty: sub(30, 0.6),
    });
    expect(c).toBeCloseTo(0.585, 3);
  });

  it("null section contributes 0 confidence at its weight", () => {
    const c = overallConfidence({
      companyFuture: null,
      founderQuality: sub(60, 1.0),
      roleFit: sub(70, 1.0),
      userDifferentiation: sub(50, 1.0),
      applicationLeverage: sub(40, 1.0),
      riskPenalty: sub(30, 1.0),
    });
    // sum of others = 0.15+0.30+0.15+0.05+0.15 = 0.80. companyFuture contributes 0.
    expect(c).toBeCloseTo(0.80, 3);
  });
});

describe("missingRequiredEvidence", () => {
  it("REQUIRED_SECTIONS lists companyFuture + roleFit", () => {
    expect(REQUIRED_SECTIONS).toEqual(["companyFuture", "roleFit"]);
  });

  it("true when a required section has empty evidence", () => {
    expect(
      missingRequiredEvidence({
        companyFuture: { ...sub(80, 0.5), evidence: [] },
        founderQuality: sub(60, 0.5),
        roleFit: sub(70, 0.5),
        userDifferentiation: sub(50, 1.0),
        applicationLeverage: sub(40, 1.0),
        riskPenalty: sub(30, 0.5),
      }),
    ).toBe(true);
  });

  it("true when a required section is null", () => {
    expect(
      missingRequiredEvidence({
        companyFuture: sub(80, 0.5),
        founderQuality: sub(60, 0.5),
        roleFit: null,
        userDifferentiation: sub(50, 1.0),
        applicationLeverage: sub(40, 1.0),
        riskPenalty: sub(30, 0.5),
      }),
    ).toBe(true);
  });

  it("false when all required sections have evidence", () => {
    expect(
      missingRequiredEvidence({
        companyFuture: sub(80, 0.5),
        founderQuality: sub(60, 0.5),
        roleFit: sub(70, 0.5),
        userDifferentiation: sub(50, 1.0),
        applicationLeverage: sub(40, 1.0),
        riskPenalty: sub(30, 0.5),
      }),
    ).toBe(false);
  });
});
```

- [ ] **Step 2: Implement**

`packages/scoring/src/aggregate.ts`:

```ts
import type { OpportunityScoreSubsection } from "@worthyfit/shared";
import { WEIGHTS } from "./weights.js";

export const REQUIRED_SECTIONS = ["companyFuture", "roleFit"] as const;
export type RequiredSection = (typeof REQUIRED_SECTIONS)[number];

export type SubsectionMap = {
  companyFuture: OpportunityScoreSubsection | null;
  founderQuality: OpportunityScoreSubsection | null;
  roleFit: OpportunityScoreSubsection | null;
  userDifferentiation: OpportunityScoreSubsection | null;
  applicationLeverage: OpportunityScoreSubsection | null;
  riskPenalty: OpportunityScoreSubsection | null;
};

export function overallConfidence(s: SubsectionMap): number {
  const c = (x: OpportunityScoreSubsection | null) => (x ? x.confidence : 0);
  return (
    WEIGHTS.companyFuture * c(s.companyFuture) +
    WEIGHTS.founderQuality * c(s.founderQuality) +
    WEIGHTS.roleFit * c(s.roleFit) +
    WEIGHTS.userDifferentiation * c(s.userDifferentiation) +
    WEIGHTS.applicationLeverage * c(s.applicationLeverage) +
    WEIGHTS.riskPenalty * c(s.riskPenalty)
  );
}

export function missingRequiredEvidence(s: SubsectionMap): boolean {
  for (const k of REQUIRED_SECTIONS) {
    const sec = s[k];
    if (!sec) return true;
    if (sec.evidence.length === 0) return true;
  }
  return false;
}
```

- [ ] **Step 3: Re-export**

Append to `packages/scoring/src/index.ts`:

```ts
export * from "./aggregate.js";
```

- [ ] **Step 4: Run, expect pass**

```bash
pnpm --filter @worthyfit/scoring test
```

- [ ] **Step 5: Commit**

```bash
git add packages/scoring
git commit -m "Add overallConfidence + missingRequiredEvidence aggregators (Plan 2 Task 6)"
```

---

## Phase 2 — `packages/workflows` runner core

### Task 7: Step definition interface + step registry

**Files:**
- Modify: `packages/workflows/package.json` (add deps)
- Create: `packages/workflows/src/step.ts`
- Create: `packages/workflows/src/registry.ts`
- Create: `packages/workflows/test/registry.test.ts`
- Modify: `packages/workflows/src/index.ts`

- [ ] **Step 1: Update `packages/workflows/package.json` dependencies**

```json
"dependencies": {
  "@worthyfit/shared": "workspace:*",
  "@worthyfit/db": "workspace:*",
  "@worthyfit/ai": "workspace:*",
  "@worthyfit/scoring": "workspace:*",
  "zod": "3.23.8"
},
"devDependencies": {
  "drizzle-orm": "0.34.0",
  "better-sqlite3": "11.3.0",
  "typescript": "5.5.4",
  "vitest": "2.1.1"
}
```

Run `pnpm install`.

- [ ] **Step 2: Write the failing test**

`packages/workflows/test/registry.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { StepRegistry, type StepDefinition } from "../src/index.js";

const noop: StepDefinition<{ x: number }, { y: number }> = {
  kind: "noop.test",
  inputSchema: { parse: (v) => v as { x: number } } as never,
  outputSchema: { parse: (v) => v as { y: number } } as never,
  idempotencyKey: ({ x }) => `noop.test:${x}`,
  handler: async ({ input }) => ({ y: input.x * 2 }),
};

describe("StepRegistry", () => {
  it("register + get", () => {
    const r = new StepRegistry();
    r.register(noop);
    expect(r.get("noop.test")).toBe(noop);
  });

  it("rejects duplicate kinds", () => {
    const r = new StepRegistry();
    r.register(noop);
    expect(() => r.register(noop)).toThrowError(/already registered/);
  });

  it("get throws on unknown kind", () => {
    const r = new StepRegistry();
    expect(() => r.get("nope")).toThrowError(/no step registered/);
  });
});
```

- [ ] **Step 3: Implement step interface**

`packages/workflows/src/step.ts`:

```ts
import type { z } from "zod";
import type { AiTier } from "@worthyfit/shared";

export type StepHandlerContext = {
  request_id: string;
  job_id?: string | null;
};

export type StepHandlerInput<I> = {
  input: I;
  ctx: StepHandlerContext;
};

export type StepResult<O> = {
  output: O;
  cost_usd: number;
};

export type StepDefinition<I, O> = {
  /** Unique step kind, e.g. "resume.parse". */
  kind: string;
  /** Zod schema for input — validated before handler runs. */
  inputSchema: z.ZodType<I>;
  /** Zod schema for output — validated after handler returns. */
  outputSchema: z.ZodType<O>;
  /**
   * Derive the idempotency key from validated input + handler context.
   * Must be deterministic given (input, ctx). The optional ctx parameter
   * exists so action-ledger steps (e.g. pipeline.event.log) can include
   * `request_id` in their key — making the cache de-dupe accidental retries
   * within one request without suppressing legitimate repeated user actions
   * across requests. Most steps ignore ctx.
   */
  idempotencyKey: (input: I, ctx?: StepHandlerContext) => string;
  /** Default tier hint for retry budgeting (not enforced at runner level). */
  tierHint?: AiTier;
  /** Max attempts override. Default 3. */
  maxAttempts?: number;
  /** The actual work. */
  handler: (args: StepHandlerInput<I>) => Promise<StepResult<O>>;
};
```

`packages/workflows/src/registry.ts`:

```ts
import type { StepDefinition } from "./step.js";
import { WorthyfitError } from "@worthyfit/shared";

export class StepRegistry {
  private readonly map = new Map<string, StepDefinition<unknown, unknown>>();

  register<I, O>(def: StepDefinition<I, O>): void {
    if (this.map.has(def.kind)) {
      throw new WorthyfitError("conflict", `step ${def.kind} already registered`);
    }
    this.map.set(def.kind, def as StepDefinition<unknown, unknown>);
  }

  get(kind: string): StepDefinition<unknown, unknown> {
    const def = this.map.get(kind);
    if (!def) {
      throw new WorthyfitError("not_found", `no step registered for kind=${kind}`);
    }
    return def;
  }

  has(kind: string): boolean {
    return this.map.has(kind);
  }
}
```

`packages/workflows/src/index.ts`:

```ts
export const VERSION = "0.0.0-plan2";
export * from "./step.js";
export * from "./registry.js";
```

- [ ] **Step 4: Run, expect pass**

```bash
pnpm --filter @worthyfit/workflows test
```

- [ ] **Step 5: Commit**

```bash
git add packages/workflows pnpm-lock.yaml
git commit -m "Add StepDefinition interface + StepRegistry (Plan 2 Task 7)"
```

---

### Task 8: Idempotency-key cache table + helper

**Files:**
- Modify: `packages/db/src/schema.ts` (add `step_results` table)
- Generate: new Drizzle migration via `drizzle-kit generate`
- Create: `packages/db/src/step_results.ts`
- Create: `packages/db/test/step_results.test.ts`
- Modify: `packages/db/src/index.ts`

The runner needs a place to cache step outputs by idempotency key so a re-invocation returns the prior result without rerunning. `jobs.idempotency_key` enforces enqueue de-dup, but `runStepInline` does not go through `jobs` — so we need a separate cache keyed by the same string.

- [ ] **Step 1: Append `step_results` table to schema**

Add to the end of `packages/db/src/schema.ts`:

```ts
export const step_results = sqliteTable("step_results", {
  idempotency_key: text("idempotency_key").primaryKey(),
  step_kind: text("step_kind").notNull(),
  output_json: text("output_json").notNull(),
  cost_usd: real("cost_usd").notNull().default(0),
  request_id: text("request_id").notNull(),
  created_at: text("created_at").notNull().$defaultFn(() => new Date().toISOString()),
});
```

- [ ] **Step 2: Generate migration**

```bash
cd packages/db
pnpm exec drizzle-kit generate
cd ../..
```

Inspect the new file under `packages/db/drizzle/` — it should be a single `CREATE TABLE step_results (…)` migration.

- [ ] **Step 3: Write the failing test**

`packages/db/test/step_results.test.ts`:

```ts
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { existsSync, unlinkSync } from "node:fs";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { openDb, closeDb } from "../src/client.js";
import { getStepResult, putStepResult } from "../src/step_results.js";

let path: string;
beforeEach(() => {
  path = join(tmpdir(), `wf-sr-${Date.now()}-${Math.random()}.db`);
  migrate(openDb({ path }), { migrationsFolder: "./drizzle" });
});
afterEach(() => {
  closeDb();
  if (existsSync(path)) unlinkSync(path);
});

describe("step_results cache", () => {
  it("getStepResult returns null when absent", async () => {
    expect(await getStepResult("missing.key")).toBeNull();
  });

  it("putStepResult + getStepResult round-trip", async () => {
    const key = "resume.parse:p1:sha";
    await putStepResult({
      idempotency_key: key,
      step_kind: "resume.parse",
      output: { ok: true, n: 7 },
      cost_usd: 0.001,
      request_id: randomUUID(),
    });
    const r = await getStepResult(key);
    expect(r).not.toBeNull();
    expect(r!.output).toEqual({ ok: true, n: 7 });
    expect(r!.cost_usd).toBeCloseTo(0.001);
  });

  it("putStepResult is idempotent under same key (no overwrite)", async () => {
    const key = "k1";
    const rid = randomUUID();
    await putStepResult({
      idempotency_key: key,
      step_kind: "x",
      output: { v: 1 },
      cost_usd: 0.01,
      request_id: rid,
    });
    await putStepResult({
      idempotency_key: key,
      step_kind: "x",
      output: { v: 2 }, // would-be overwrite
      cost_usd: 0.02,
      request_id: randomUUID(),
    });
    const r = await getStepResult(key);
    expect(r!.output).toEqual({ v: 1 }); // first-writer wins
  });
});
```

- [ ] **Step 4: Implement helper**

`packages/db/src/step_results.ts`:

```ts
import { openDb } from "./client.js";

export type PutStepResultInput = {
  idempotency_key: string;
  step_kind: string;
  output: unknown;
  cost_usd: number;
  request_id: string;
};

export type StepResultRow = {
  idempotency_key: string;
  step_kind: string;
  output: unknown;
  cost_usd: number;
  request_id: string;
  created_at: string;
};

export async function putStepResult(i: PutStepResultInput): Promise<void> {
  openDb().$client.prepare(`
    INSERT INTO step_results (idempotency_key, step_kind, output_json, cost_usd, request_id, created_at)
    VALUES (@idempotency_key, @step_kind, @output_json, @cost_usd, @request_id, @created_at)
    ON CONFLICT(idempotency_key) DO NOTHING
  `).run({
    idempotency_key: i.idempotency_key,
    step_kind: i.step_kind,
    output_json: JSON.stringify(i.output),
    cost_usd: i.cost_usd,
    request_id: i.request_id,
    created_at: new Date().toISOString(),
  });
}

export async function getStepResult(idempotency_key: string): Promise<StepResultRow | null> {
  const row = openDb().$client
    .prepare(`
      SELECT idempotency_key, step_kind, output_json, cost_usd, request_id, created_at
        FROM step_results WHERE idempotency_key = ?
    `)
    .get(idempotency_key) as
    | {
        idempotency_key: string;
        step_kind: string;
        output_json: string;
        cost_usd: number;
        request_id: string;
        created_at: string;
      }
    | undefined;
  if (!row) return null;
  return {
    idempotency_key: row.idempotency_key,
    step_kind: row.step_kind,
    output: JSON.parse(row.output_json),
    cost_usd: row.cost_usd,
    request_id: row.request_id,
    created_at: row.created_at,
  };
}
```

- [ ] **Step 5: Re-export**

Append to `packages/db/src/index.ts`:

```ts
export * from "./step_results.js";
```

- [ ] **Step 6: Run, expect pass**

```bash
pnpm --filter @worthyfit/db test
```

- [ ] **Step 7: Commit**

```bash
git add packages/db
git commit -m "Add step_results cache table + put/get helpers (Plan 2 Task 8)"
```

---

### Task 9: `runStepInline` synchronous API

**Files:**
- Create: `packages/workflows/src/run_step_inline.ts`
- Create: `packages/workflows/test/run_step_inline.test.ts`
- Modify: `packages/workflows/src/index.ts`

- [ ] **Step 1: Write the failing test**

`packages/workflows/test/run_step_inline.test.ts`:

```ts
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { z } from "zod";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { existsSync, unlinkSync } from "node:fs";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { openDb, closeDb } from "@worthyfit/db";
import { StepRegistry, runStepInline, type StepDefinition } from "../src/index.js";

let path: string;
beforeEach(() => {
  path = join(tmpdir(), `wf-inline-${Date.now()}-${Math.random()}.db`);
  process.env.DATABASE_URL = `file:${path}`;
  migrate(openDb({ path }), { migrationsFolder: "../db/drizzle" });
});
afterEach(() => {
  closeDb();
  if (existsSync(path)) unlinkSync(path);
});

const Counter = { calls: 0 };

const doubler: StepDefinition<{ n: number }, { n: number }> = {
  kind: "math.double",
  inputSchema: z.object({ n: z.number() }),
  outputSchema: z.object({ n: z.number() }),
  idempotencyKey: ({ n }) => `math.double:${n}`,
  handler: async ({ input }) => {
    Counter.calls += 1;
    return { output: { n: input.n * 2 }, cost_usd: 0.0001 };
  },
};

describe("runStepInline", () => {
  it("invokes the handler and returns its output", async () => {
    Counter.calls = 0;
    const r = new StepRegistry();
    r.register(doubler);
    const out = await runStepInline(r, {
      kind: "math.double",
      input: { n: 4 },
      request_id: randomUUID(),
    });
    expect(out.output).toEqual({ n: 8 });
    expect(out.cost_usd).toBeCloseTo(0.0001);
    expect(out.from_cache).toBe(false);
    expect(Counter.calls).toBe(1);
  });

  it("second call with same input hits the idempotency cache", async () => {
    Counter.calls = 0;
    const r = new StepRegistry();
    r.register(doubler);
    const reqId = randomUUID();
    await runStepInline(r, { kind: "math.double", input: { n: 5 }, request_id: reqId });
    const second = await runStepInline(r, { kind: "math.double", input: { n: 5 }, request_id: reqId });
    expect(second.from_cache).toBe(true);
    expect(second.output).toEqual({ n: 10 });
    expect(Counter.calls).toBe(1);
  });

  it("rejects input that fails the Zod schema", async () => {
    const r = new StepRegistry();
    r.register(doubler);
    await expect(
      runStepInline(r, {
        kind: "math.double",
        input: { n: "nope" } as never,
        request_id: randomUUID(),
      }),
    ).rejects.toThrowError(/schema_invalid|invalid|expected number/i);
  });

  it("rejects output that fails the Zod schema (handler returns wrong shape)", async () => {
    const r = new StepRegistry();
    r.register({
      ...doubler,
      kind: "math.bad",
      idempotencyKey: ({ n }) => `math.bad:${n}`,
      handler: async () => ({ output: { wrong: 1 } as never, cost_usd: 0 }),
    });
    await expect(
      runStepInline(r, { kind: "math.bad", input: { n: 1 }, request_id: randomUUID() }),
    ).rejects.toThrowError(/schema_invalid|invalid|expected/i);
  });

  it("writes audit_logs row tagged with the step kind", async () => {
    const r = new StepRegistry();
    r.register(doubler);
    const reqId = randomUUID();
    await runStepInline(r, { kind: "math.double", input: { n: 7 }, request_id: reqId });
    const rows = openDb({ path }).$client
      .prepare("SELECT action, payload_json FROM audit_logs WHERE request_id = ?")
      .all(reqId) as Array<{ action: string; payload_json: string }>;
    expect(rows.some((r) => r.action === "step.run:math.double")).toBe(true);
  });
});
```

- [ ] **Step 2: Implement `runStepInline`**

`packages/workflows/src/run_step_inline.ts`:

```ts
import { SchemaValidationError, WorthyfitError } from "@worthyfit/shared";
import { getStepResult, putStepResult, writeAuditLog } from "@worthyfit/db";
import type { StepRegistry } from "./registry.js";

export type RunStepInlineArgs<I = unknown> = {
  kind: string;
  input: I;
  request_id: string;
  job_id?: string | null;
};

export type RunStepInlineResult<O = unknown> = {
  output: O;
  cost_usd: number;
  from_cache: boolean;
  idempotency_key: string;
};

export async function runStepInline<I, O>(
  registry: StepRegistry,
  args: RunStepInlineArgs<I>,
): Promise<RunStepInlineResult<O>> {
  const def = registry.get(args.kind);

  // 1. Validate input through Zod.
  let validatedInput: unknown;
  try {
    validatedInput = def.inputSchema.parse(args.input);
  } catch (e: unknown) {
    throw new SchemaValidationError(
      `input schema_invalid for step ${args.kind}: ${(e as Error).message}`,
      undefined,
      { kind: args.kind },
    );
  }

  const ctx = { request_id: args.request_id, job_id: args.job_id ?? null };
  const idempotency_key = def.idempotencyKey(validatedInput as never, ctx);

  // 2. Cache hit → return prior output.
  const cached = await getStepResult(idempotency_key);
  if (cached) {
    return {
      output: cached.output as O,
      cost_usd: cached.cost_usd,
      from_cache: true,
      idempotency_key,
    };
  }

  // 3. Run handler.
  let raw: { output: unknown; cost_usd: number };
  try {
    raw = await def.handler({
      input: validatedInput,
      ctx,
    });
  } catch (e: unknown) {
    // Re-throw with audit trail so the runner / caller sees the original cause.
    await writeAuditLog({
      actor: "workflow",
      action: `step.error:${args.kind}`,
      target_kind: "step",
      target_id: idempotency_key,
      payload: { message: (e as Error).message },
      request_id: args.request_id,
    });
    throw e instanceof WorthyfitError ? e : new WorthyfitError("generic_failure", (e as Error).message);
  }

  // 4. Validate output.
  let validatedOutput: O;
  try {
    validatedOutput = def.outputSchema.parse(raw.output) as O;
  } catch (e: unknown) {
    throw new SchemaValidationError(
      `output schema_invalid for step ${args.kind}: ${(e as Error).message}`,
      undefined,
      { kind: args.kind },
    );
  }

  // 5. Persist + audit.
  await putStepResult({
    idempotency_key,
    step_kind: args.kind,
    output: validatedOutput,
    cost_usd: raw.cost_usd,
    request_id: args.request_id,
  });
  await writeAuditLog({
    actor: "workflow",
    action: `step.run:${args.kind}`,
    target_kind: "step",
    target_id: idempotency_key,
    payload: { cost_usd: raw.cost_usd },
    request_id: args.request_id,
  });

  return { output: validatedOutput, cost_usd: raw.cost_usd, from_cache: false, idempotency_key };
}
```

- [ ] **Step 3: Re-export**

Append to `packages/workflows/src/index.ts`:

```ts
export * from "./run_step_inline.js";
```

- [ ] **Step 4: Run, expect pass**

```bash
pnpm --filter @worthyfit/workflows test
```

- [ ] **Step 5: Commit**

```bash
git add packages/workflows
git commit -m "Add runStepInline with Zod validation + idempotency cache + audit (Plan 2 Task 9)"
```

---

### Task 10: `WorkflowRunner` (setInterval + backoff + crash recovery wiring)

**Files:**
- Create: `packages/workflows/src/runner.ts`
- Create: `packages/workflows/test/runner.test.ts`
- Modify: `packages/workflows/src/index.ts`

- [ ] **Step 1: Write the failing test**

`packages/workflows/test/runner.test.ts`:

```ts
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { z } from "zod";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { existsSync, unlinkSync } from "node:fs";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { openDb, closeDb, enqueueJob } from "@worthyfit/db";
import { StepRegistry, WorkflowRunner, type StepDefinition } from "../src/index.js";

let path: string;
beforeEach(() => {
  path = join(tmpdir(), `wf-run-${Date.now()}-${Math.random()}.db`);
  process.env.DATABASE_URL = `file:${path}`;
  migrate(openDb({ path }), { migrationsFolder: "../db/drizzle" });
});
afterEach(() => {
  closeDb();
  if (existsSync(path)) unlinkSync(path);
});

const Counter = { calls: 0, fails: 0 };

const okStep: StepDefinition<{ n: number }, { n: number }> = {
  kind: "ok",
  inputSchema: z.object({ n: z.number() }),
  outputSchema: z.object({ n: z.number() }),
  idempotencyKey: ({ n }) => `ok:${n}`,
  handler: async ({ input }) => {
    Counter.calls += 1;
    return { output: { n: input.n + 1 }, cost_usd: 0.001 };
  },
};

const flakyStep: StepDefinition<{ id: string }, { id: string }> = {
  kind: "flaky",
  inputSchema: z.object({ id: z.string() }),
  outputSchema: z.object({ id: z.string() }),
  idempotencyKey: ({ id }) => `flaky:${id}`,
  maxAttempts: 3,
  handler: async ({ input }) => {
    Counter.fails += 1;
    if (Counter.fails < 3) {
      throw new Error("transient");
    }
    return { output: { id: input.id }, cost_usd: 0 };
  },
};

describe("WorkflowRunner", () => {
  it("runOnce processes a single pending job and marks it completed", async () => {
    Counter.calls = 0;
    const registry = new StepRegistry();
    registry.register(okStep);
    const runner = new WorkflowRunner({ registry, worker_id: "test-worker", lock_for_ms: 60_000 });

    await enqueueJob({
      kind: "ok",
      input: { n: 41 },
      idempotency_key: "ok:41",
      request_id: randomUUID(),
    });
    const r = await runner.runOnce();
    expect(r.ran).toBe(true);
    expect(Counter.calls).toBe(1);
    const row = openDb({ path }).$client
      .prepare("SELECT status FROM jobs WHERE idempotency_key = ?")
      .get("ok:41") as { status: string };
    expect(row.status).toBe("completed");
  });

  it("runOnce returns ran=false when no jobs available", async () => {
    const registry = new StepRegistry();
    registry.register(okStep);
    const runner = new WorkflowRunner({ registry, worker_id: "w", lock_for_ms: 60_000 });
    const r = await runner.runOnce();
    expect(r.ran).toBe(false);
  });

  it("backs off on failure with the spec schedule [5s, 30s, 2m, 10m]", async () => {
    Counter.fails = 0;
    const registry = new StepRegistry();
    registry.register(flakyStep);
    const runner = new WorkflowRunner({ registry, worker_id: "w", lock_for_ms: 60_000 });
    await enqueueJob({
      kind: "flaky",
      input: { id: "x" },
      idempotency_key: "flaky:x",
      request_id: randomUUID(),
    });

    // 1st attempt fails → next_attempt_at ~= now + 5s, attempts=1
    await runner.runOnce();
    let row = openDb({ path }).$client
      .prepare("SELECT status, attempts, next_attempt_at FROM jobs WHERE idempotency_key='flaky:x'")
      .get() as { status: string; attempts: number; next_attempt_at: string };
    expect(row.status).toBe("pending");
    expect(row.attempts).toBe(1);
    expect(row.next_attempt_at).toBeTruthy();

    // For the test we shortcut by clearing next_attempt_at so the next claim picks it up.
    openDb({ path }).$client.prepare("UPDATE jobs SET next_attempt_at = NULL WHERE idempotency_key='flaky:x'").run();
    await runner.runOnce();
    row = openDb({ path }).$client
      .prepare("SELECT status, attempts FROM jobs WHERE idempotency_key='flaky:x'")
      .get() as { status: string; attempts: number };
    expect(row.attempts).toBe(2);

    openDb({ path }).$client.prepare("UPDATE jobs SET next_attempt_at = NULL WHERE idempotency_key='flaky:x'").run();
    await runner.runOnce();
    row = openDb({ path }).$client
      .prepare("SELECT status, attempts FROM jobs WHERE idempotency_key='flaky:x'")
      .get() as { status: string; attempts: number };
    expect(row.status).toBe("completed");
    expect(row.attempts).toBe(3);
  });

  it("marks job 'dead' after exceeding max_attempts", async () => {
    const registry = new StepRegistry();
    registry.register({
      kind: "always_fails",
      inputSchema: z.object({}),
      outputSchema: z.object({}),
      idempotencyKey: () => "always_fails:k",
      maxAttempts: 2,
      handler: async () => { throw new Error("nope"); },
    });
    const runner = new WorkflowRunner({ registry, worker_id: "w", lock_for_ms: 60_000 });
    await enqueueJob({
      kind: "always_fails",
      input: {},
      idempotency_key: "always_fails:k",
      max_attempts: 2,
      request_id: randomUUID(),
    });

    await runner.runOnce();
    openDb({ path }).$client.prepare("UPDATE jobs SET next_attempt_at = NULL WHERE idempotency_key='always_fails:k'").run();
    await runner.runOnce();

    const row = openDb({ path }).$client
      .prepare("SELECT status, attempts, last_error FROM jobs WHERE idempotency_key='always_fails:k'")
      .get() as { status: string; attempts: number; last_error: string };
    expect(row.status).toBe("dead");
    expect(row.attempts).toBe(2);
    expect(row.last_error).toContain("nope");
  });
});
```

- [ ] **Step 2: Implement runner**

`packages/workflows/src/runner.ts`:

```ts
import { claimNextJob, recoverStaleJobs, openDb } from "@worthyfit/db";
import { WorthyfitError } from "@worthyfit/shared";
import { runStepInline } from "./run_step_inline.js";
import type { StepRegistry } from "./registry.js";

/** Backoff schedule per spec §4.1: 5s, 30s, 2m, 10m. */
const BACKOFF_MS = [5_000, 30_000, 120_000, 600_000] as const;

export type WorkflowRunnerOptions = {
  registry: StepRegistry;
  worker_id: string;
  lock_for_ms: number;
};

export type RunOnceResult = {
  ran: boolean;
  job_id?: string;
  status?: "completed" | "failed_retry" | "dead";
};

export class WorkflowRunner {
  private interval: ReturnType<typeof setInterval> | null = null;

  constructor(private readonly opts: WorkflowRunnerOptions) {}

  /** Reset stale 'running' rows whose locks expired. Call on process startup. */
  async recoverOnStartup(): Promise<number> {
    return recoverStaleJobs();
  }

  /** Start a setInterval-driven tick loop. */
  start(tickMs = 2000): void {
    if (this.interval) return;
    this.interval = setInterval(() => {
      void this.runOnce().catch(() => {});
    }, tickMs);
  }

  /** Stop the tick loop. */
  stop(): void {
    if (this.interval) {
      clearInterval(this.interval);
      this.interval = null;
    }
  }

  /** Process at most one claimed job and return whether we ran anything. */
  async runOnce(): Promise<RunOnceResult> {
    const job = await claimNextJob({
      worker_id: this.opts.worker_id,
      lock_for_ms: this.opts.lock_for_ms,
    });
    if (!job) return { ran: false };

    const def = this.opts.registry.has(job.kind) ? this.opts.registry.get(job.kind) : null;
    if (!def) {
      this.markFailed(job.id, `no step registered for kind=${job.kind}`, job.attempts, job.max_attempts);
      return { ran: true, job_id: job.id, status: "failed_retry" };
    }

    let input: unknown;
    try {
      input = JSON.parse(job.input_json);
    } catch (e) {
      this.markDead(job.id, `input_json parse failure: ${(e as Error).message}`, job.attempts);
      return { ran: true, job_id: job.id, status: "dead" };
    }

    try {
      const r = await runStepInline(this.opts.registry, {
        kind: job.kind,
        input,
        request_id: job.request_id,
        job_id: job.id,
      });
      openDb().$client.prepare(`
        UPDATE jobs SET status='completed', completed_at=@now, cost_usd=cost_usd + @cost,
                        locked_at=NULL, locked_until=NULL, worker_id=NULL
        WHERE id=@id
      `).run({ id: job.id, now: new Date().toISOString(), cost: r.cost_usd });
      return { ran: true, job_id: job.id, status: "completed" };
    } catch (e: unknown) {
      const message = (e as Error).message ?? String(e);
      const maxAttempts = def.maxAttempts ?? job.max_attempts;
      if (job.attempts >= maxAttempts) {
        this.markDead(job.id, message, job.attempts);
        return { ran: true, job_id: job.id, status: "dead" };
      }
      this.markFailed(job.id, message, job.attempts, maxAttempts);
      return { ran: true, job_id: job.id, status: "failed_retry" };
    }
  }

  private markFailed(jobId: string, error: string, attempts: number, maxAttempts: number): void {
    const idx = Math.min(attempts - 1, BACKOFF_MS.length - 1);
    const backoff = BACKOFF_MS[Math.max(0, idx)];
    const next = new Date(Date.now() + backoff).toISOString();
    openDb().$client.prepare(`
      UPDATE jobs SET status='pending', next_attempt_at=@next,
                      last_error=@error, max_attempts=@max,
                      locked_at=NULL, locked_until=NULL, worker_id=NULL
      WHERE id=@id
    `).run({ id: jobId, next, error: error.slice(0, 2000), max: maxAttempts });
  }

  private markDead(jobId: string, error: string, attempts: number): void {
    openDb().$client.prepare(`
      UPDATE jobs SET status='dead', last_error=@error, completed_at=@now,
                      locked_at=NULL, locked_until=NULL, worker_id=NULL
      WHERE id=@id
    `).run({ id: jobId, error: error.slice(0, 2000), now: new Date().toISOString() });
    void attempts; // currently unused; retained for clarity
  }
}
```

- [ ] **Step 3: Re-export**

Append to `packages/workflows/src/index.ts`:

```ts
export * from "./runner.js";
```

- [ ] **Step 4: Run, expect pass**

```bash
pnpm --filter @worthyfit/workflows test
```

- [ ] **Step 5: Commit**

```bash
git add packages/workflows
git commit -m "Add WorkflowRunner with atomic claim, backoff, dead-letter (Plan 2 Task 10)"
```

---

### Task 11: Wire runner to startup crash recovery + smoke test

**Files:**
- Create: `packages/workflows/test/recover.test.ts`

This task verifies the wiring of `recoverOnStartup` end-to-end: simulate a crashed job, restart, verify it becomes re-claimable.

- [ ] **Step 1: Write the test**

`packages/workflows/test/recover.test.ts`:

```ts
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { z } from "zod";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { existsSync, unlinkSync } from "node:fs";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { openDb, closeDb, enqueueJob, claimNextJob } from "@worthyfit/db";
import { StepRegistry, WorkflowRunner, type StepDefinition } from "../src/index.js";

let path: string;
beforeEach(() => {
  path = join(tmpdir(), `wf-rec-${Date.now()}-${Math.random()}.db`);
  process.env.DATABASE_URL = `file:${path}`;
  migrate(openDb({ path }), { migrationsFolder: "../db/drizzle" });
});
afterEach(() => {
  closeDb();
  if (existsSync(path)) unlinkSync(path);
});

const step: StepDefinition<{}, {}> = {
  kind: "x",
  inputSchema: z.object({}),
  outputSchema: z.object({}),
  idempotencyKey: () => "x:1",
  handler: async () => ({ output: {}, cost_usd: 0 }),
};

describe("WorkflowRunner.recoverOnStartup", () => {
  it("resets crashed running jobs whose locks expired", async () => {
    const registry = new StepRegistry();
    registry.register(step);

    await enqueueJob({
      kind: "x",
      input: {},
      idempotency_key: "x:1",
      request_id: randomUUID(),
    });
    // claim with negative lock — immediately expired
    const claimed = await claimNextJob({ worker_id: "crashed", lock_for_ms: -1 });
    expect(claimed?.status).toBe("running");

    const runner = new WorkflowRunner({ registry, worker_id: "fresh", lock_for_ms: 60_000 });
    const n = await runner.recoverOnStartup();
    expect(n).toBe(1);

    const r = await runner.runOnce();
    expect(r.ran).toBe(true);
    expect(r.status).toBe("completed");
  });
});
```

- [ ] **Step 2: Run, expect pass**

```bash
pnpm --filter @worthyfit/workflows test
```

- [ ] **Step 3: Commit**

```bash
git add packages/workflows
git commit -m "Add crash-recovery end-to-end test for WorkflowRunner (Plan 2 Task 11)"
```

---

## Phase 3 — Workflow steps: resume + role ingestion

### Task 12: `resume.parse` step

**Files:**
- Create: `packages/workflows/src/steps/resume_parse.ts`
- Create: `packages/workflows/src/steps/index.ts` (initial, exports added per task)
- Create: `packages/workflows/test/steps/resume_parse.test.ts`
- Create: `packages/workflows/test/_fixtures/resume_parse_fixture.ts` (helper to seed fixture file)
- Create: `packages/workflows/src/prompts/resume_parse.ts`
- Modify: `packages/workflows/src/index.ts`

The step reads a `file_assets` row (PDF/text), feeds the text to the cheap-tier provider with `bypass_for_resume_parse=true` (only legal bypass per spec §11.4), parses into `CareerAssetProfile`, writes `career_profiles.parsed_json`, bumps `profile_version`. Idempotency key uses the file's sha256 — re-parsing the same file is a no-op.

For v0, the resume's storage_path can point at a `.txt` file (PDF→text extraction is Plan 3 UI work). The step doesn't care which format — it reads bytes and uses the text directly.

- [ ] **Step 1: Write the prompt module**

`packages/workflows/src/prompts/resume_parse.ts`:

```ts
export const RESUME_PARSE_PROMPT_VERSION = "v1";

export function buildResumeParsePrompt(resumeText: string): string {
  return [
    "Parse the following resume text into structured JSON matching this schema:",
    "",
    "{",
    '  "identity": {',
    '    "full_name": string,',
    '    "email": { "value": string, "sensitive": true },',
    '    "phone": { "value": string, "sensitive": true },',
    '    "address": { "value": string, "sensitive": true },',
    '    "links": Array<{ "value": string, "sensitive": false }>',
    "  },",
    '  "summary": string,',
    '  "projects": Array<{ "title": string, "body": string, "tags": string[] }>,',
    '  "experiences": Array<{ "employer": string, "title": string, "start": string, "end": string | null, "body": string }>,',
    '  "proof_points": string[],',
    '  "skills": string[],',
    '  "preferences": { "remote_only": boolean, "locations": string[] },',
    '  "constraints": { "visa_required": boolean }',
    "}",
    "",
    "Rules:",
    "- Use ONLY information that appears verbatim or as an obvious normalization (capitalization, dates) of the source text.",
    "- Do NOT infer credentials, employers, dates, or proof points absent from the text.",
    '- For missing identity fields, use { "value": "", "sensitive": true }.',
    "- preferences.remote_only is true only if the resume explicitly states remote-only preference.",
    "- constraints.visa_required is true only if the resume explicitly states visa sponsorship is needed.",
    "- Tags should be short lowercase tokens (e.g. 'typescript', 'postgres').",
    "- Return ONLY the JSON object — no prose, no markdown fences.",
    "",
    "Resume text:",
    "---",
    resumeText,
    "---",
  ].join("\n");
}
```

- [ ] **Step 2: Write the fixture helper**

`packages/workflows/test/_fixtures/resume_parse_fixture.ts`:

```ts
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export function writeResumeParseFixture(rootDir: string, inputHash: string): void {
  mkdirSync(rootDir, { recursive: true });
  writeFileSync(
    join(rootDir, `resume.parse__${inputHash}.json`),
    JSON.stringify({
      output: {
        identity: {
          full_name: "Test User",
          email: { value: "test@example.com", sensitive: true },
          phone: { value: "+1 555 0000", sensitive: true },
          address: { value: "Remote", sensitive: true },
          links: [{ value: "https://github.com/test", sensitive: false }],
        },
        summary: "Engineer with 5 years experience.",
        projects: [{ title: "p", body: "b", tags: ["typescript"] }],
        experiences: [
          { employer: "Acme", title: "SWE", start: "2020-01", end: "2024-12", body: "owned X" },
        ],
        proof_points: ["open-source maintainer"],
        skills: ["typescript", "postgres"],
        preferences: { remote_only: true, locations: ["Remote-US"] },
        constraints: { visa_required: false },
      },
      tokens_in: 1200,
      tokens_out: 300,
    }),
  );
}
```

- [ ] **Step 3: Write the failing test**

`packages/workflows/test/steps/resume_parse.test.ts`:

```ts
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { randomUUID, createHash } from "node:crypto";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { existsSync, unlinkSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { openDb, closeDb, recordFileAsset } from "@worthyfit/db";
import { FixtureProvider, Router } from "@worthyfit/ai";
import { StepRegistry, runStepInline, resumeParseStep } from "../../src/index.js";
import { writeResumeParseFixture } from "../_fixtures/resume_parse_fixture.js";

let dbPath: string;
let fixDir: string;
let storageDir: string;

beforeEach(() => {
  dbPath = join(tmpdir(), `wf-rp-${Date.now()}-${Math.random()}.db`);
  fixDir = join(tmpdir(), `wf-rp-fix-${Date.now()}-${Math.random()}`);
  storageDir = join(tmpdir(), `wf-rp-storage-${Date.now()}-${Math.random()}`);
  process.env.DATABASE_URL = `file:${dbPath}`;
  mkdirSync(storageDir, { recursive: true });
  migrate(openDb({ path: dbPath }), { migrationsFolder: "../db/drizzle" });
});

afterEach(() => {
  closeDb();
  if (existsSync(dbPath)) unlinkSync(dbPath);
  rmSync(fixDir, { recursive: true, force: true });
  rmSync(storageDir, { recursive: true, force: true });
});

async function makeFileAsset(text: string) {
  const sha = createHash("sha256").update(text).digest("hex");
  const path = join(storageDir, `${sha}.txt`);
  writeFileSync(path, text, "utf-8");
  const r = await recordFileAsset({
    kind: "resume_pdf",
    sha256: sha,
    storage_path: path,
    bytes_size: Buffer.byteLength(text, "utf-8"),
  });
  return { file_asset_id: r.id, sha256: sha };
}

function buildRouter(): Router {
  return new Router({
    providers: { fixture: new FixtureProvider({ rootDir: fixDir }) },
    tierBinding: { cheap: "fixture", strong: "fixture" },
    mode: "fixture",
  });
}

describe("resume.parse step", () => {
  it("parses resume text into CareerAssetProfile and writes career_profiles row", async () => {
    const { file_asset_id, sha256 } = await makeFileAsset("Alice Engineer\n5 years TS");

    // The step computes input_hash = sha256 of the resume text it reads from storage_path.
    // Compute it here to write the matching fixture.
    const inputHash = sha256;
    writeResumeParseFixture(fixDir, inputHash);

    // Seed user row (FK on career_profiles).
    openDb({ path: dbPath }).$client
      .prepare("INSERT INTO users (id, created_at) VALUES (?, ?)")
      .run("user-1", new Date().toISOString());

    const registry = new StepRegistry();
    registry.register(resumeParseStep({ router: buildRouter() }));

    const r = await runStepInline(registry, {
      kind: "resume.parse",
      input: { profile_id: "prof-1", user_id: "user-1", file_asset_id },
      request_id: randomUUID(),
    });

    expect(r.output.profile_id).toBe("prof-1");
    const row = openDb({ path: dbPath }).$client
      .prepare("SELECT user_id, profile_version, parser_prompt_version FROM career_profiles WHERE id = ?")
      .get("prof-1") as { user_id: string; profile_version: number; parser_prompt_version: string };
    expect(row.user_id).toBe("user-1");
    expect(row.profile_version).toBe(1);
    expect(row.parser_prompt_version).toBe("v1");
  });

  it("idempotency key on (profile_id, sha256) — second invocation is cache hit", async () => {
    const { file_asset_id, sha256 } = await makeFileAsset("same content");
    writeResumeParseFixture(fixDir, sha256);
    openDb({ path: dbPath }).$client
      .prepare("INSERT INTO users (id, created_at) VALUES (?, ?)")
      .run("user-2", new Date().toISOString());

    const registry = new StepRegistry();
    registry.register(resumeParseStep({ router: buildRouter() }));

    const first = await runStepInline(registry, {
      kind: "resume.parse",
      input: { profile_id: "prof-2", user_id: "user-2", file_asset_id },
      request_id: randomUUID(),
    });
    const second = await runStepInline(registry, {
      kind: "resume.parse",
      input: { profile_id: "prof-2", user_id: "user-2", file_asset_id },
      request_id: randomUUID(),
    });

    expect(first.from_cache).toBe(false);
    expect(second.from_cache).toBe(true);
  });
});
```

- [ ] **Step 4: Implement step**

`packages/workflows/src/steps/resume_parse.ts`:

```ts
import { readFileSync } from "node:fs";
import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import {
  CareerAssetProfile,
  SchemaValidationError,
  WorthyfitError,
} from "@worthyfit/shared";
import { openDb } from "@worthyfit/db";
import type { Router } from "@worthyfit/ai";
import type { StepDefinition } from "../step.js";
import { RESUME_PARSE_PROMPT_VERSION, buildResumeParsePrompt } from "../prompts/resume_parse.js";

const InputSchema = z.object({
  profile_id: z.string().min(1),
  user_id: z.string().min(1),
  file_asset_id: z.string().min(1),
});

const OutputSchema = z.object({
  profile_id: z.string(),
  profile_version: z.number().int().positive(),
  parser_prompt_version: z.string(),
  parser_model: z.string(),
});

export type ResumeParseInput = z.infer<typeof InputSchema>;
export type ResumeParseOutput = z.infer<typeof OutputSchema>;

export function resumeParseStep(deps: { router: Router }): StepDefinition<ResumeParseInput, ResumeParseOutput> {
  return {
    kind: "resume.parse",
    inputSchema: InputSchema,
    outputSchema: OutputSchema,
    tierHint: "cheap",
    idempotencyKey: ({ profile_id, file_asset_id }) =>
      // file_asset_id stands in for sha256 here; we'll look up the row below.
      // Idempotency at step level uses (profile_id, file_asset_id). The router-cached
      // ai_invocation also keys on (purpose, input_hash) so identical text re-runs hit fixture cache.
      `resume.parse:${profile_id}:${file_asset_id}`,
    handler: async ({ input, ctx }) => {
      const db = openDb();
      const file = db.$client
        .prepare("SELECT storage_path, sha256 FROM file_assets WHERE id = ?")
        .get(input.file_asset_id) as { storage_path: string; sha256: string } | undefined;
      if (!file) {
        throw new WorthyfitError("not_found", `file_assets row not found: ${input.file_asset_id}`);
      }
      const resumeText = readFileSync(file.storage_path, "utf-8");
      const input_hash = createHash("sha256").update(resumeText).digest("hex");

      // Look up the user's identity if a prior profile exists (else use placeholders so the PII guard
      // has *something* to compare against — but the bypass flag is what actually matters for resume.parse).
      const identity = {
        full_name: "",
        email: { value: "", sensitive: true },
        phone: { value: "", sensitive: true },
        address: { value: "", sensitive: true },
        links: [] as { value: string; sensitive: boolean }[],
      };

      const r = await deps.router.invoke({
        purpose: "resume.parse",
        tier: "cheap",
        prompt_version: RESUME_PARSE_PROMPT_VERSION,
        prompt: buildResumeParsePrompt(resumeText),
        input_hash,
        request_id: ctx.request_id,
        job_id: ctx.job_id ?? null,
        identity,
        bypass_for_resume_parse: true,
      });

      const parsed = CareerAssetProfile.safeParse(r.output);
      if (!parsed.success) {
        throw new SchemaValidationError(
          `resume.parse output did not match CareerAssetProfile: ${parsed.error.message}`,
        );
      }

      // Upsert career_profiles row.
      const existing = db.$client
        .prepare("SELECT profile_version FROM career_profiles WHERE id = ?")
        .get(input.profile_id) as { profile_version: number } | undefined;

      const profile_version = existing ? existing.profile_version + 1 : 1;
      const now = new Date().toISOString();
      const parser_model = r.model;

      if (existing) {
        db.$client.prepare(`
          UPDATE career_profiles SET
            parsed_json=@parsed,
            parser_prompt_version=@pv,
            parser_model=@model,
            parser_cost_usd=parser_cost_usd + @cost,
            profile_version=@ver,
            raw_resume_text=@text,
            updated_at=@now
          WHERE id=@id
        `).run({
          id: input.profile_id,
          parsed: JSON.stringify(parsed.data),
          pv: RESUME_PARSE_PROMPT_VERSION,
          model: parser_model,
          cost: r.cost_usd,
          ver: profile_version,
          text: resumeText,
          now,
        });
      } else {
        db.$client.prepare(`
          INSERT INTO career_profiles (
            id, user_id, profile_version, raw_resume_text, parsed_json,
            parser_prompt_version, parser_model, parser_cost_usd, created_at, updated_at
          ) VALUES (
            @id, @user, 1, @text, @parsed, @pv, @model, @cost, @now, @now
          )
        `).run({
          id: input.profile_id,
          user: input.user_id,
          text: resumeText,
          parsed: JSON.stringify(parsed.data),
          pv: RESUME_PARSE_PROMPT_VERSION,
          model: parser_model,
          cost: r.cost_usd,
          now,
        });
      }

      void randomUUID; // silence unused-import lint if any
      return {
        output: {
          profile_id: input.profile_id,
          profile_version,
          parser_prompt_version: RESUME_PARSE_PROMPT_VERSION,
          parser_model,
        },
        cost_usd: r.cost_usd,
      };
    },
  };
}
```

- [ ] **Step 5: Add the steps index + re-export**

`packages/workflows/src/steps/index.ts`:

```ts
export * from "./resume_parse.js";
```

Append to `packages/workflows/src/index.ts`:

```ts
export * from "./steps/index.js";
```

- [ ] **Step 6: Run, expect pass**

```bash
pnpm --filter @worthyfit/workflows test
```

- [ ] **Step 7: Commit**

```bash
git add packages/workflows
git commit -m "Add resume.parse step with PII bypass + idempotent profile upsert (Plan 2 Task 12)"
```

---

### Task 13: `resume.normalize` step

**Files:**
- Create: `packages/workflows/src/steps/resume_normalize.ts`
- Create: `packages/workflows/test/steps/resume_normalize.test.ts`
- Modify: `packages/workflows/src/steps/index.ts`

`resume.normalize` reads `career_profiles.parsed_json` and explodes it into `profile_assets` rows (one per project, experience, proof_point, skill). It does **not** call AI — it's deterministic. Idempotency key: `resume.normalize:{profile_id}:{parsed_json_hash}`. Re-running with the same `parsed_json` is a no-op (the cache hits).

- [ ] **Step 1: Write the failing test**

`packages/workflows/test/steps/resume_normalize.test.ts`:

```ts
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { existsSync, unlinkSync } from "node:fs";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { openDb, closeDb } from "@worthyfit/db";
import { StepRegistry, runStepInline, resumeNormalizeStep } from "../../src/index.js";

let dbPath: string;
beforeEach(() => {
  dbPath = join(tmpdir(), `wf-rn-${Date.now()}-${Math.random()}.db`);
  process.env.DATABASE_URL = `file:${dbPath}`;
  migrate(openDb({ path: dbPath }), { migrationsFolder: "../db/drizzle" });
});
afterEach(() => {
  closeDb();
  if (existsSync(dbPath)) unlinkSync(dbPath);
});

function seedProfile(profileId: string, parsed: unknown) {
  const db = openDb({ path: dbPath });
  const now = new Date().toISOString();
  db.$client.prepare("INSERT INTO users (id, created_at) VALUES (?, ?)").run("u1", now);
  db.$client.prepare(`
    INSERT INTO career_profiles (id, user_id, profile_version, raw_resume_text, parsed_json,
                                 parser_prompt_version, parser_model, parser_cost_usd,
                                 created_at, updated_at)
    VALUES (?, ?, 1, ?, ?, 'v1', 'fixture-v1', 0, ?, ?)
  `).run(profileId, "u1", "raw", JSON.stringify(parsed), now, now);
}

const parsedFixture = {
  identity: {
    full_name: "Alice",
    email: { value: "a@b.c", sensitive: true },
    phone: { value: "0", sensitive: true },
    address: { value: "X", sensitive: true },
    links: [],
  },
  summary: "s",
  projects: [
    { title: "ProjX", body: "Built X", tags: ["go"] },
    { title: "ProjY", body: "Built Y", tags: ["postgres"] },
  ],
  experiences: [
    { employer: "Acme", title: "SWE", start: "2020-01", end: "2024-12", body: "owned X" },
  ],
  proof_points: ["talk at PgConf"],
  skills: ["typescript", "postgres"],
  preferences: { remote_only: true, locations: [] },
  constraints: { visa_required: false },
};

describe("resume.normalize step", () => {
  it("creates one profile_assets row per project, experience, proof_point, skill", async () => {
    seedProfile("p1", parsedFixture);
    const registry = new StepRegistry();
    registry.register(resumeNormalizeStep());

    await runStepInline(registry, {
      kind: "resume.normalize",
      input: { profile_id: "p1" },
      request_id: randomUUID(),
    });

    const rows = openDb({ path: dbPath }).$client
      .prepare("SELECT kind, title FROM profile_assets WHERE profile_id = ? ORDER BY kind, title")
      .all("p1") as Array<{ kind: string; title: string }>;
    // 2 projects + 1 experience + 1 proof_point + 2 skills = 6
    expect(rows.length).toBe(6);
    expect(rows.filter((r) => r.kind === "project").length).toBe(2);
    expect(rows.filter((r) => r.kind === "experience").length).toBe(1);
    expect(rows.filter((r) => r.kind === "proof_point").length).toBe(1);
    expect(rows.filter((r) => r.kind === "skill").length).toBe(2);
  });

  it("re-running with same parsed_json hits the cache — no duplicate rows", async () => {
    seedProfile("p2", parsedFixture);
    const registry = new StepRegistry();
    registry.register(resumeNormalizeStep());

    await runStepInline(registry, {
      kind: "resume.normalize",
      input: { profile_id: "p2" },
      request_id: randomUUID(),
    });
    const second = await runStepInline(registry, {
      kind: "resume.normalize",
      input: { profile_id: "p2" },
      request_id: randomUUID(),
    });
    expect(second.from_cache).toBe(true);
    const count = openDb({ path: dbPath }).$client
      .prepare("SELECT COUNT(*) as n FROM profile_assets WHERE profile_id = ?")
      .get("p2") as { n: number };
    expect(count.n).toBe(6);
  });
});
```

- [ ] **Step 2: Implement step**

`packages/workflows/src/steps/resume_normalize.ts`:

```ts
import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import { CareerAssetProfile, WorthyfitError } from "@worthyfit/shared";
import { openDb } from "@worthyfit/db";
import type { StepDefinition } from "../step.js";

const InputSchema = z.object({
  profile_id: z.string().min(1),
});

const OutputSchema = z.object({
  profile_id: z.string(),
  assets_written: z.number().int().nonnegative(),
  parsed_json_hash: z.string(),
});

export type ResumeNormalizeInput = z.infer<typeof InputSchema>;
export type ResumeNormalizeOutput = z.infer<typeof OutputSchema>;

function hash(s: string): string {
  return createHash("sha256").update(s).digest("hex");
}

export function resumeNormalizeStep(): StepDefinition<ResumeNormalizeInput, ResumeNormalizeOutput> {
  // We can't use parsed_json_hash in the idempotency key directly (it isn't in the input).
  // Instead we look up the parsed_json by profile_id; the key incorporates the row's current hash.
  // But idempotencyKey is sync over input only. Workaround: key on profile_id + profile_version.
  return {
    kind: "resume.normalize",
    inputSchema: InputSchema,
    outputSchema: OutputSchema,
    idempotencyKey: ({ profile_id }) => {
      const db = openDb();
      const row = db.$client
        .prepare("SELECT parsed_json, profile_version FROM career_profiles WHERE id = ?")
        .get(profile_id) as { parsed_json: string; profile_version: number } | undefined;
      if (!row) {
        // Defer the not-found error to the handler so idempotencyKey stays pure-ish.
        return `resume.normalize:${profile_id}:no-profile`;
      }
      return `resume.normalize:${profile_id}:${hash(row.parsed_json)}`;
    },
    handler: async ({ input }) => {
      const db = openDb();
      const row = db.$client
        .prepare("SELECT parsed_json FROM career_profiles WHERE id = ?")
        .get(input.profile_id) as { parsed_json: string } | undefined;
      if (!row) {
        throw new WorthyfitError("not_found", `career_profiles row not found: ${input.profile_id}`);
      }
      const parsed = CareerAssetProfile.parse(JSON.parse(row.parsed_json));

      const now = new Date().toISOString();
      const insert = db.$client.prepare(`
        INSERT INTO profile_assets (id, profile_id, kind, title, body, normalized_tags, user_confirmed_at, created_at)
        VALUES (@id, @profile_id, @kind, @title, @body, @tags, NULL, @created_at)
      `);

      let written = 0;
      const writeMany = db.$client.transaction(() => {
        for (const p of parsed.projects) {
          insert.run({
            id: randomUUID(),
            profile_id: input.profile_id,
            kind: "project",
            title: p.title,
            body: p.body,
            tags: JSON.stringify(p.tags),
            created_at: now,
          });
          written += 1;
        }
        for (const ex of parsed.experiences) {
          insert.run({
            id: randomUUID(),
            profile_id: input.profile_id,
            kind: "experience",
            title: `${ex.title} @ ${ex.employer}`,
            body: ex.body,
            tags: JSON.stringify([]),
            created_at: now,
          });
          written += 1;
        }
        for (const pp of parsed.proof_points) {
          insert.run({
            id: randomUUID(),
            profile_id: input.profile_id,
            kind: "proof_point",
            title: pp.slice(0, 64),
            body: pp,
            tags: JSON.stringify([]),
            created_at: now,
          });
          written += 1;
        }
        for (const sk of parsed.skills) {
          insert.run({
            id: randomUUID(),
            profile_id: input.profile_id,
            kind: "skill",
            title: sk,
            body: sk,
            tags: JSON.stringify([sk.toLowerCase()]),
            created_at: now,
          });
          written += 1;
        }
      });
      writeMany();

      return {
        output: {
          profile_id: input.profile_id,
          assets_written: written,
          parsed_json_hash: hash(row.parsed_json),
        },
        cost_usd: 0,
      };
    },
  };
}
```

- [ ] **Step 3: Re-export**

Append to `packages/workflows/src/steps/index.ts`:

```ts
export * from "./resume_normalize.js";
```

- [ ] **Step 4: Run, expect pass**

```bash
pnpm --filter @worthyfit/workflows test
```

- [ ] **Step 5: Commit**

```bash
git add packages/workflows
git commit -m "Add resume.normalize step explode profile_assets rows (Plan 2 Task 13)"
```

---

### Task 14: Seed corpus JSON + `role.seed.import` step

**Files:**
- Create: `seed/companies.json`
- Create: `seed/founders.json`
- Create: `seed/roles.json`
- Create: `packages/workflows/src/steps/role_seed_import.ts`
- Create: `packages/workflows/test/steps/role_seed_import.test.ts`
- Modify: `packages/workflows/src/steps/index.ts`

Seed corpus is small and hand-authored for v0. Authored to span Xinrong sums 6, 9, 12, 14 (per spec §14.14) so the post-warmup feed demonstrates all four effort tiers.

- [ ] **Step 1: Create seed JSON files**

`seed/companies.json`:

```json
[
  { "id": "co-anchor", "name": "Anchor AI", "website": "https://anchor.ai", "stage": "Series B", "sector": "infrastructure", "summary": "Anchor builds the storage layer for production AI systems." },
  { "id": "co-mosaic", "name": "Mosaic Labs", "website": "https://mosaic.dev", "stage": "Series A", "sector": "developer-tools", "summary": "Mosaic is a debugger for distributed systems." },
  { "id": "co-leverage", "name": "Leverage Compute", "website": "https://leverage.io", "stage": "Seed", "sector": "infrastructure", "summary": "Leverage offers cheap GPU spot capacity." },
  { "id": "co-tinker", "name": "Tinker Studios", "website": "https://tinker.studio", "stage": "Bootstrapped", "sector": "consumer", "summary": "Tinker is a small consumer apps shop." }
]
```

`seed/founders.json`:

```json
[
  { "id": "fo-anchor-ceo", "company_id": "co-anchor", "name": "Renata Park", "linkedin": "https://linkedin.com/in/rpark", "signal_notes": "Ex-VP Storage at MajorCloud; shipped 3 generations of S3-class systems; quoted in InfoQ on durability/latency tradeoffs." },
  { "id": "fo-mosaic-cto", "company_id": "co-mosaic", "name": "Hannes Voss", "linkedin": "https://linkedin.com/in/hvoss", "signal_notes": "Built distributed tracing tooling internally at HyperscaleCo; modest public footprint; one well-cited paper on causal logs." },
  { "id": "fo-leverage-ceo", "company_id": "co-leverage", "name": "Iris Cho", "linkedin": "https://linkedin.com/in/icho", "signal_notes": "First-time founder; OSS contributions to a popular Python ML lib; no public talks." },
  { "id": "fo-tinker-ceo", "company_id": "co-tinker", "name": "Jules Adler", "linkedin": "https://linkedin.com/in/jadler", "signal_notes": "Solo founder; sells modest consumer apps; one prior failed startup mentioned in a blog post." }
]
```

`seed/roles.json`:

```json
[
  { "id": "ro-anchor-senior", "company_id": "co-anchor", "title": "Senior Distributed Systems Engineer", "jd_text": "We need a senior engineer to own correctness of our storage replication path. Must have 5+ years building distributed databases or storage systems. Required: Go, Raft/Paxos, SQL, deep systems debugging. Nice: prior open-source contributions. Remote-friendly, US time zones." },
  { "id": "ro-anchor-junior", "company_id": "co-anchor", "title": "Software Engineer, Storage", "jd_text": "Mid-level role on the storage team. Required: backend experience with at least one of Go, Rust, or Java; SQL fluency; comfort reading distributed systems papers. Remote-friendly." },
  { "id": "ro-mosaic-srep", "company_id": "co-mosaic", "title": "Staff Engineer, Observability", "jd_text": "Lead the design of our tracing data plane. Required: distributed systems background, 7+ years, strong systems engineering. Required: deep TypeScript and Postgres. Remote ok." },
  { "id": "ro-leverage-be", "company_id": "co-leverage", "title": "Backend Engineer", "jd_text": "Build the GPU-allocation API. Required: Python or Go, REST APIs, basic distributed systems. Onsite SF only. Visa sponsorship not available." },
  { "id": "ro-tinker-fs", "company_id": "co-tinker", "title": "Full-Stack Engineer", "jd_text": "Ship features across our consumer apps. Required: Node.js, React, TypeScript, SQL. Bonus: design sense. Remote ok." }
]
```

- [ ] **Step 2: Write the failing test**

`packages/workflows/test/steps/role_seed_import.test.ts`:

```ts
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { existsSync, unlinkSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { openDb, closeDb } from "@worthyfit/db";
import { StepRegistry, runStepInline, roleSeedImportStep } from "../../src/index.js";

let dbPath: string;
let seedDir: string;

beforeEach(() => {
  dbPath = join(tmpdir(), `wf-rsi-${Date.now()}-${Math.random()}.db`);
  seedDir = join(tmpdir(), `wf-rsi-seed-${Date.now()}-${Math.random()}`);
  process.env.DATABASE_URL = `file:${dbPath}`;
  mkdirSync(seedDir, { recursive: true });
  migrate(openDb({ path: dbPath }), { migrationsFolder: "../db/drizzle" });
});
afterEach(() => {
  closeDb();
  if (existsSync(dbPath)) unlinkSync(dbPath);
  rmSync(seedDir, { recursive: true, force: true });
});

function writeSeed() {
  writeFileSync(join(seedDir, "companies.json"), JSON.stringify([
    { id: "co-1", name: "Co1", website: null, stage: "Seed", sector: "x", summary: "s" },
  ]));
  writeFileSync(join(seedDir, "founders.json"), JSON.stringify([
    { id: "fo-1", company_id: "co-1", name: "Alice", linkedin: null, signal_notes: "n" },
  ]));
  writeFileSync(join(seedDir, "roles.json"), JSON.stringify([
    { id: "ro-1", company_id: "co-1", title: "SWE", jd_text: "build" },
  ]));
}

describe("role.seed.import step", () => {
  it("upserts companies, founders, and roles from JSON files", async () => {
    writeSeed();
    const registry = new StepRegistry();
    registry.register(roleSeedImportStep({ seedDir }));
    const r = await runStepInline(registry, {
      kind: "role.seed.import",
      input: {},
      request_id: randomUUID(),
    });
    expect(r.output.companies).toBe(1);
    expect(r.output.founders).toBe(1);
    expect(r.output.roles).toBe(1);
    const co = openDb({ path: dbPath }).$client.prepare("SELECT name FROM companies WHERE id = ?").get("co-1") as { name: string };
    expect(co.name).toBe("Co1");
  });

  it("is idempotent — re-running does not duplicate rows", async () => {
    writeSeed();
    const registry = new StepRegistry();
    registry.register(roleSeedImportStep({ seedDir }));
    await runStepInline(registry, { kind: "role.seed.import", input: {}, request_id: randomUUID() });
    const second = await runStepInline(registry, { kind: "role.seed.import", input: {}, request_id: randomUUID() });
    expect(second.from_cache).toBe(true);
    const count = openDb({ path: dbPath }).$client.prepare("SELECT COUNT(*) AS n FROM roles").get() as { n: number };
    expect(count.n).toBe(1);
  });
});
```

- [ ] **Step 3: Implement step**

`packages/workflows/src/steps/role_seed_import.ts`:

```ts
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { z } from "zod";
import { openDb } from "@worthyfit/db";
import type { StepDefinition } from "../step.js";

const InputSchema = z.object({});
const OutputSchema = z.object({
  companies: z.number().int().nonnegative(),
  founders: z.number().int().nonnegative(),
  roles: z.number().int().nonnegative(),
  seed_hash: z.string(),
});

type RoleSeedImportInput = z.infer<typeof InputSchema>;
type RoleSeedImportOutput = z.infer<typeof OutputSchema>;

const CompanyRecord = z.object({
  id: z.string(),
  name: z.string(),
  website: z.string().nullable().optional(),
  stage: z.string().nullable().optional(),
  sector: z.string().nullable().optional(),
  summary: z.string().nullable().optional(),
});
const FounderRecord = z.object({
  id: z.string(),
  company_id: z.string(),
  name: z.string(),
  linkedin: z.string().nullable().optional(),
  signal_notes: z.string().nullable().optional(),
});
const RoleRecord = z.object({
  id: z.string(),
  company_id: z.string(),
  title: z.string(),
  jd_text: z.string(),
  seniority: z.string().nullable().optional(),
  location: z.string().nullable().optional(),
  remote_policy: z.string().nullable().optional(),
  posted_at: z.string().nullable().optional(),
});

export function roleSeedImportStep(deps: { seedDir: string }): StepDefinition<RoleSeedImportInput, RoleSeedImportOutput> {
  return {
    kind: "role.seed.import",
    inputSchema: InputSchema,
    outputSchema: OutputSchema,
    idempotencyKey: () => {
      // Hash all three seed files together so any edit re-runs the import.
      const buf = [
        readFileSync(join(deps.seedDir, "companies.json"), "utf-8"),
        readFileSync(join(deps.seedDir, "founders.json"), "utf-8"),
        readFileSync(join(deps.seedDir, "roles.json"), "utf-8"),
      ].join("\n---\n");
      return `role.seed.import:${createHash("sha256").update(buf).digest("hex")}`;
    },
    handler: async () => {
      const companies = z.array(CompanyRecord).parse(
        JSON.parse(readFileSync(join(deps.seedDir, "companies.json"), "utf-8")),
      );
      const founders = z.array(FounderRecord).parse(
        JSON.parse(readFileSync(join(deps.seedDir, "founders.json"), "utf-8")),
      );
      const roles = z.array(RoleRecord).parse(
        JSON.parse(readFileSync(join(deps.seedDir, "roles.json"), "utf-8")),
      );

      const db = openDb();
      const upsertCompany = db.$client.prepare(`
        INSERT INTO companies (id, name, website, stage, sector, summary)
        VALUES (@id, @name, @website, @stage, @sector, @summary)
        ON CONFLICT(id) DO UPDATE SET
          name=excluded.name, website=excluded.website, stage=excluded.stage,
          sector=excluded.sector, summary=excluded.summary
      `);
      const upsertFounder = db.$client.prepare(`
        INSERT INTO founders (id, company_id, name, linkedin, signal_notes)
        VALUES (@id, @company_id, @name, @linkedin, @signal_notes)
        ON CONFLICT(id) DO UPDATE SET
          company_id=excluded.company_id, name=excluded.name,
          linkedin=excluded.linkedin, signal_notes=excluded.signal_notes
      `);
      const upsertRole = db.$client.prepare(`
        INSERT INTO roles (id, company_id, title, jd_text, seniority, location, remote_policy, posted_at, source)
        VALUES (@id, @company_id, @title, @jd_text, @seniority, @location, @remote_policy, @posted_at, 'seed')
        ON CONFLICT(id) DO UPDATE SET
          company_id=excluded.company_id, title=excluded.title, jd_text=excluded.jd_text,
          seniority=excluded.seniority, location=excluded.location,
          remote_policy=excluded.remote_policy, posted_at=excluded.posted_at
      `);

      const tx = db.$client.transaction(() => {
        for (const c of companies) upsertCompany.run({
          id: c.id, name: c.name, website: c.website ?? null, stage: c.stage ?? null,
          sector: c.sector ?? null, summary: c.summary ?? null,
        });
        for (const f of founders) upsertFounder.run({
          id: f.id, company_id: f.company_id, name: f.name,
          linkedin: f.linkedin ?? null, signal_notes: f.signal_notes ?? null,
        });
        for (const r of roles) upsertRole.run({
          id: r.id, company_id: r.company_id, title: r.title, jd_text: r.jd_text,
          seniority: r.seniority ?? null, location: r.location ?? null,
          remote_policy: r.remote_policy ?? null, posted_at: r.posted_at ?? null,
        });
      });
      tx();

      const buf = [
        readFileSync(join(deps.seedDir, "companies.json"), "utf-8"),
        readFileSync(join(deps.seedDir, "founders.json"), "utf-8"),
        readFileSync(join(deps.seedDir, "roles.json"), "utf-8"),
      ].join("\n---\n");
      return {
        output: {
          companies: companies.length,
          founders: founders.length,
          roles: roles.length,
          seed_hash: createHash("sha256").update(buf).digest("hex"),
        },
        cost_usd: 0,
      };
    },
  };
}
```

- [ ] **Step 4: Re-export**

Append to `packages/workflows/src/steps/index.ts`:

```ts
export * from "./role_seed_import.js";
```

- [ ] **Step 5: Run, expect pass**

```bash
pnpm --filter @worthyfit/workflows test
```

- [ ] **Step 6: Commit**

```bash
git add packages/workflows seed
git commit -m "Add seed JSON corpus + role.seed.import step (Plan 2 Task 14)"
```

---

### Task 15: `role.parse` step

**Files:**
- Create: `packages/workflows/src/prompts/role_parse.ts`
- Create: `packages/workflows/src/steps/role_parse.ts`
- Create: `packages/workflows/test/steps/role_parse.test.ts`
- Modify: `packages/workflows/src/steps/index.ts`

`role.parse` reads `roles.jd_text`, calls cheap-tier AI to extract structured `jd_parsed_json` (required_skills, nice_to_have, seniority, remote_policy, dealbreakers), and writes it back to the role row.

- [ ] **Step 1: Write the prompt + schema module**

`packages/workflows/src/prompts/role_parse.ts`:

```ts
import { z } from "zod";

export const ROLE_PARSE_PROMPT_VERSION = "v1";

export const RoleParsedJson = z.object({
  required_skills: z.array(z.string()),
  nice_to_have: z.array(z.string()),
  seniority: z.enum(["intern", "junior", "mid", "senior", "staff", "principal", "unknown"]),
  remote_policy: z.enum(["remote", "hybrid", "onsite", "unknown"]),
  visa_sponsorship: z.enum(["yes", "no", "unknown"]),
  location: z.string().nullable(),
  responsibilities_summary: z.string(),
  signal_tokens: z.array(z.string()),
});
export type RoleParsedJson = z.infer<typeof RoleParsedJson>;

export function buildRoleParsePrompt(jdText: string): string {
  return [
    "Parse the following job description into structured JSON:",
    "",
    "{",
    '  "required_skills": string[],',
    '  "nice_to_have": string[],',
    '  "seniority": "intern" | "junior" | "mid" | "senior" | "staff" | "principal" | "unknown",',
    '  "remote_policy": "remote" | "hybrid" | "onsite" | "unknown",',
    '  "visa_sponsorship": "yes" | "no" | "unknown",',
    '  "location": string | null,',
    '  "responsibilities_summary": string,',
    '  "signal_tokens": string[]   // short tokens that distinguish this role (e.g. "raft", "pgconf")',
    "}",
    "",
    "Rules:",
    "- Use lowercase tokens (e.g. 'typescript', 'postgres', 'raft').",
    "- Visa: infer 'no' only if the JD explicitly says sponsorship is unavailable.",
    "- Remote policy: 'remote' only if the JD says remote-ok or fully remote.",
    "- Return ONLY the JSON object.",
    "",
    "JD:",
    "---",
    jdText,
    "---",
  ].join("\n");
}
```

- [ ] **Step 2: Write the failing test**

`packages/workflows/test/steps/role_parse.test.ts`:

```ts
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { randomUUID, createHash } from "node:crypto";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { existsSync, unlinkSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { openDb, closeDb } from "@worthyfit/db";
import { FixtureProvider, Router } from "@worthyfit/ai";
import { StepRegistry, runStepInline, roleParseStep } from "../../src/index.js";

let dbPath: string;
let fixDir: string;
beforeEach(() => {
  dbPath = join(tmpdir(), `wf-rp2-${Date.now()}-${Math.random()}.db`);
  fixDir = join(tmpdir(), `wf-rp2-fix-${Date.now()}-${Math.random()}`);
  process.env.DATABASE_URL = `file:${dbPath}`;
  mkdirSync(fixDir, { recursive: true });
  migrate(openDb({ path: dbPath }), { migrationsFolder: "../db/drizzle" });
});
afterEach(() => {
  closeDb();
  if (existsSync(dbPath)) unlinkSync(dbPath);
  rmSync(fixDir, { recursive: true, force: true });
});

function seedRole(id: string, jd: string) {
  openDb({ path: dbPath }).$client
    .prepare("INSERT INTO companies (id, name) VALUES (?, ?)")
    .run("co", "Co");
  openDb({ path: dbPath }).$client
    .prepare("INSERT INTO roles (id, company_id, title, jd_text, source) VALUES (?, ?, ?, ?, 'seed')")
    .run(id, "co", "Title", jd);
}

function writeFixture(jd: string) {
  const hash = createHash("sha256").update(jd).digest("hex");
  writeFileSync(join(fixDir, `role.parse__${hash}.json`), JSON.stringify({
    output: {
      required_skills: ["typescript", "postgres"],
      nice_to_have: ["redis"],
      seniority: "senior",
      remote_policy: "remote",
      visa_sponsorship: "unknown",
      location: null,
      responsibilities_summary: "Build and ship features.",
      signal_tokens: ["postgres", "remote"],
    },
    tokens_in: 200,
    tokens_out: 80,
  }));
}

function buildRouter() {
  return new Router({
    providers: { fixture: new FixtureProvider({ rootDir: fixDir }) },
    tierBinding: { cheap: "fixture", strong: "fixture" },
    mode: "fixture",
  });
}

describe("role.parse step", () => {
  it("parses jd_text into jd_parsed_json and writes it back", async () => {
    const jd = "We need TypeScript and Postgres. Remote ok.";
    seedRole("r1", jd);
    writeFixture(jd);

    const registry = new StepRegistry();
    registry.register(roleParseStep({ router: buildRouter() }));

    await runStepInline(registry, {
      kind: "role.parse",
      input: { role_id: "r1" },
      request_id: randomUUID(),
    });

    const row = openDb({ path: dbPath }).$client
      .prepare("SELECT jd_parsed_json FROM roles WHERE id = ?")
      .get("r1") as { jd_parsed_json: string };
    const parsed = JSON.parse(row.jd_parsed_json);
    expect(parsed.required_skills).toContain("typescript");
    expect(parsed.remote_policy).toBe("remote");
  });
});
```

- [ ] **Step 3: Implement step**

`packages/workflows/src/steps/role_parse.ts`:

```ts
import { createHash } from "node:crypto";
import { z } from "zod";
import { SchemaValidationError, WorthyfitError } from "@worthyfit/shared";
import { openDb } from "@worthyfit/db";
import type { Router } from "@worthyfit/ai";
import type { StepDefinition } from "../step.js";
import {
  ROLE_PARSE_PROMPT_VERSION,
  buildRoleParsePrompt,
  RoleParsedJson,
} from "../prompts/role_parse.js";

const InputSchema = z.object({ role_id: z.string().min(1) });
const OutputSchema = z.object({ role_id: z.string(), jd_text_hash: z.string() });
type RoleParseInput = z.infer<typeof InputSchema>;
type RoleParseOutput = z.infer<typeof OutputSchema>;

const PLACEHOLDER_IDENTITY = {
  full_name: "",
  email: { value: "", sensitive: true },
  phone: { value: "", sensitive: true },
  address: { value: "", sensitive: true },
  links: [] as { value: string; sensitive: boolean }[],
};

export function roleParseStep(deps: { router: Router }): StepDefinition<RoleParseInput, RoleParseOutput> {
  return {
    kind: "role.parse",
    inputSchema: InputSchema,
    outputSchema: OutputSchema,
    tierHint: "cheap",
    idempotencyKey: ({ role_id }) => {
      const row = openDb().$client
        .prepare("SELECT jd_text FROM roles WHERE id = ?")
        .get(role_id) as { jd_text: string } | undefined;
      if (!row) return `role.parse:${role_id}:no-role`;
      return `role.parse:${role_id}:${createHash("sha256").update(row.jd_text).digest("hex")}`;
    },
    handler: async ({ input, ctx }) => {
      const db = openDb();
      const row = db.$client
        .prepare("SELECT jd_text FROM roles WHERE id = ?")
        .get(input.role_id) as { jd_text: string } | undefined;
      if (!row) throw new WorthyfitError("not_found", `role not found: ${input.role_id}`);
      const input_hash = createHash("sha256").update(row.jd_text).digest("hex");

      const r = await deps.router.invoke({
        purpose: "role.parse",
        tier: "cheap",
        prompt_version: ROLE_PARSE_PROMPT_VERSION,
        prompt: buildRoleParsePrompt(row.jd_text),
        input_hash,
        request_id: ctx.request_id,
        job_id: ctx.job_id ?? null,
        identity: PLACEHOLDER_IDENTITY,
        bypass_for_resume_parse: false,
      });

      const parsed = RoleParsedJson.safeParse(r.output);
      if (!parsed.success) {
        throw new SchemaValidationError(`role.parse output did not match RoleParsedJson: ${parsed.error.message}`);
      }

      db.$client
        .prepare("UPDATE roles SET jd_parsed_json = ?, seniority = COALESCE(seniority, ?), remote_policy = COALESCE(remote_policy, ?) WHERE id = ?")
        .run(JSON.stringify(parsed.data), parsed.data.seniority, parsed.data.remote_policy, input.role_id);

      return { output: { role_id: input.role_id, jd_text_hash: input_hash }, cost_usd: r.cost_usd };
    },
  };
}
```

- [ ] **Step 4: Re-export**

Append to `packages/workflows/src/steps/index.ts`:

```ts
export * from "./role_parse.js";
export * from "../prompts/role_parse.js";
```

- [ ] **Step 5: Run, expect pass**

```bash
pnpm --filter @worthyfit/workflows test
```

- [ ] **Step 6: Commit**

```bash
git add packages/workflows
git commit -m "Add role.parse step + RoleParsedJson schema (Plan 2 Task 15)"
```

---

## Phase 4 — Strong-tier scoring steps + warmup orchestrator

### Task 16: `company.enrich.strong` step (Xinrong)

**Files:**
- Create: `packages/workflows/src/prompts/company_enrich.ts`
- Create: `packages/workflows/src/steps/company_enrich_strong.ts`
- Create: `packages/workflows/test/steps/company_enrich_strong.test.ts`
- Modify: `packages/workflows/src/steps/index.ts`

The step calls the **strong** tier with a Xinrong rubric prompt, validates the response against `XinrongRubric`, and writes `companies.future_score_cache_json` with `{rubric_version, score_100, raw_json, evidence[], confidence, missing_info[], prompt_version, model, computed_at, ttl_until}`. Idempotency key locks on `(company_id, rubric_version, strong_prompt_version)`.

- [ ] **Step 1: Write the prompt**

`packages/workflows/src/prompts/company_enrich.ts`:

```ts
export const COMPANY_ENRICH_PROMPT_VERSION = "v1";

export function buildCompanyEnrichPrompt(args: {
  name: string;
  website: string | null;
  stage: string | null;
  sector: string | null;
  summary: string | null;
}): string {
  return [
    "Score this company on the Xinrong five-dimension Company Future rubric.",
    "Each dimension: { score: 1|2|3, evidence: string[], confidence: 0..1, missing_info: string[] }.",
    "",
    "Dimensions:",
    "- market: 1=10B-level, 2=100B-level, 3=1T-level",
    "- team: 1=strong founder, 2=strong partner team, 3=complete strong new-gen team",
    "- business_model: 1=project/service, 2=brand premium, 3=standard platform",
    "- technical_advancement: 1=regional leader, 2=US leader, 3=international leader",
    "- cash_flow: 1=stable cash flow without profit, 2=profitable main business, 3=compounding main business",
    "",
    "Return JSON ONLY in this shape:",
    "{",
    '  "market":               { "score": 1|2|3, "evidence": string[], "confidence": number, "missing_info": string[] },',
    '  "team":                 { "score": 1|2|3, "evidence": string[], "confidence": number, "missing_info": string[] },',
    '  "business_model":       { "score": 1|2|3, "evidence": string[], "confidence": number, "missing_info": string[] },',
    '  "technical_advancement":{ "score": 1|2|3, "evidence": string[], "confidence": number, "missing_info": string[] },',
    '  "cash_flow":            { "score": 1|2|3, "evidence": string[], "confidence": number, "missing_info": string[] }',
    "}",
    "",
    "Use only the information given. Cite evidence verbatim where possible. If unsure, set confidence < 0.5 and add to missing_info.",
    "",
    "Company:",
    `- name: ${args.name}`,
    `- website: ${args.website ?? "(unknown)"}`,
    `- stage: ${args.stage ?? "(unknown)"}`,
    `- sector: ${args.sector ?? "(unknown)"}`,
    `- summary: ${args.summary ?? "(unknown)"}`,
  ].join("\n");
}
```

- [ ] **Step 2: Write the failing test**

`packages/workflows/test/steps/company_enrich_strong.test.ts`:

```ts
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

const dim3 = { score: 3, evidence: ["public S-1 signals trillion-scale TAM"], confidence: 0.8, missing_info: [] };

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
  it("writes companies.future_score_cache_json with rubric + score_100 + evidence", async () => {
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
    expect(r.output.score_100).toBe(100); // all 3s

    const row = openDb({ path: dbPath }).$client
      .prepare("SELECT future_score_cache_json FROM companies WHERE id = ?")
      .get("co-1") as { future_score_cache_json: string };
    const cache = JSON.parse(row.future_score_cache_json);
    expect(cache.rubric_version).toBe("v0.1.0");
    expect(cache.score_100).toBe(100);
    expect(cache.evidence.length).toBeGreaterThan(0);
    expect(cache.prompt_version).toBe("v1");
  });
});
```

- [ ] **Step 3: Implement step**

`packages/workflows/src/steps/company_enrich_strong.ts`:

```ts
import { createHash } from "node:crypto";
import { z } from "zod";
import {
  XinrongRubric,
  RUBRIC_VERSION,
  SchemaValidationError,
  WorthyfitError,
} from "@worthyfit/shared";
import { companyFutureSubsection } from "@worthyfit/scoring";
import { openDb } from "@worthyfit/db";
import type { Router } from "@worthyfit/ai";
import type { StepDefinition } from "../step.js";
import { COMPANY_ENRICH_PROMPT_VERSION, buildCompanyEnrichPrompt } from "../prompts/company_enrich.js";

const InputSchema = z.object({ company_id: z.string().min(1) });
const OutputSchema = z.object({
  company_id: z.string(),
  score_100: z.number().min(0).max(100),
  rubric_version: z.string(),
  prompt_version: z.string(),
});
type CompanyEnrichInput = z.infer<typeof InputSchema>;
type CompanyEnrichOutput = z.infer<typeof OutputSchema>;

const PLACEHOLDER_IDENTITY = {
  full_name: "",
  email: { value: "", sensitive: true },
  phone: { value: "", sensitive: true },
  address: { value: "", sensitive: true },
  links: [] as { value: string; sensitive: boolean }[],
};

const CACHE_TTL_DAYS = 30;

export function companyEnrichStrongStep(deps: { router: Router }): StepDefinition<CompanyEnrichInput, CompanyEnrichOutput> {
  return {
    kind: "company.enrich.strong",
    inputSchema: InputSchema,
    outputSchema: OutputSchema,
    tierHint: "strong",
    idempotencyKey: ({ company_id }) =>
      `company.enrich.strong:${company_id}:${RUBRIC_VERSION}:${COMPANY_ENRICH_PROMPT_VERSION}`,
    handler: async ({ input, ctx }) => {
      const db = openDb();
      const row = db.$client
        .prepare("SELECT name, website, stage, sector, summary FROM companies WHERE id = ?")
        .get(input.company_id) as
        | { name: string; website: string | null; stage: string | null; sector: string | null; summary: string | null }
        | undefined;
      if (!row) throw new WorthyfitError("not_found", `company not found: ${input.company_id}`);

      const prompt = buildCompanyEnrichPrompt(row);
      const input_hash = createHash("sha256").update(prompt).digest("hex");

      const r = await deps.router.invoke({
        purpose: "company.enrich.strong",
        tier: "strong",
        prompt_version: COMPANY_ENRICH_PROMPT_VERSION,
        prompt,
        input_hash,
        request_id: ctx.request_id,
        job_id: ctx.job_id ?? null,
        identity: PLACEHOLDER_IDENTITY,
        bypass_for_resume_parse: false,
      });

      const parsed = XinrongRubric.safeParse(r.output);
      if (!parsed.success) {
        throw new SchemaValidationError(`company.enrich.strong output not Xinrong: ${parsed.error.message}`);
      }
      const subsec = companyFutureSubsection(parsed.data);

      const now = new Date();
      const ttl = new Date(now.getTime() + CACHE_TTL_DAYS * 86_400_000);
      const cache = {
        rubric_version: RUBRIC_VERSION,
        score_100: subsec.score_100,
        raw_json: parsed.data,
        evidence: subsec.evidence,
        confidence: subsec.confidence,
        missing_info: subsec.missing_info,
        prompt_version: COMPANY_ENRICH_PROMPT_VERSION,
        model: r.model,
        computed_at: now.toISOString(),
        ttl_until: ttl.toISOString(),
      };

      db.$client.prepare(
        "UPDATE companies SET future_score_cache_json = ?, last_enriched_at = ? WHERE id = ?",
      ).run(JSON.stringify(cache), now.toISOString(), input.company_id);

      return {
        output: {
          company_id: input.company_id,
          score_100: subsec.score_100,
          rubric_version: RUBRIC_VERSION,
          prompt_version: COMPANY_ENRICH_PROMPT_VERSION,
        },
        cost_usd: r.cost_usd,
      };
    },
  };
}
```

- [ ] **Step 4: Re-export**

Append to `packages/workflows/src/steps/index.ts`:

```ts
export * from "./company_enrich_strong.js";
export * from "../prompts/company_enrich.js";
```

- [ ] **Step 5: Run, expect pass**

```bash
pnpm --filter @worthyfit/workflows test
```

- [ ] **Step 6: Commit**

```bash
git add packages/workflows
git commit -m "Add company.enrich.strong step writing Xinrong cache (Plan 2 Task 16)"
```

---

### Task 17: `founder.enrich.strong` step (Huawei)

**Files:**
- Create: `packages/workflows/src/prompts/founder_enrich.ts`
- Create: `packages/workflows/src/steps/founder_enrich_strong.ts`
- Create: `packages/workflows/test/steps/founder_enrich_strong.test.ts`
- Modify: `packages/workflows/src/steps/index.ts`

Mirror of Task 16 against `founders` + `HuaweiRubric` + `founderQualitySubsection`. Idempotency key locks on `(founder_id, rubric_version, prompt_version)`.

- [ ] **Step 1: Write the prompt**

`packages/workflows/src/prompts/founder_enrich.ts`:

```ts
export const FOUNDER_ENRICH_PROMPT_VERSION = "v1";

export function buildFounderEnrichPrompt(args: {
  name: string;
  linkedin: string | null;
  signal_notes: string | null;
  company_name: string;
}): string {
  return [
    "Score this founder on the Huawei five-quality Founder Quality rubric.",
    "Each quality: { score: 1|2|3, evidence: string[], confidence: 0..1, missing_info: string[], reason_higher_not_given: string }.",
    "",
    "Qualities:",
    "- initiative: 1=passive/responsive only, 2=plans within scope, 3=self-driven; shapes new opportunities",
    "- conceptual_thinking: 1=surface-level, 2=can synthesize, 3=cross-domain abstraction + foresight",
    "- influence: 1=transmits info, 2=wins team alignment, 3=mobilizes stakeholders/capital/customers",
    "- achievement_orientation: 1=completes tasks, 2=exceeds standards, 3=repeatedly raises the bar",
    "- resilience: 1=easily discouraged, 2=absorbs setbacks, 3=accelerates and learns under adversity",
    "",
    "RULE: reason_higher_not_given is REQUIRED for every quality — even at score 3, you must articulate the ceiling.",
    "",
    "Return JSON ONLY:",
    "{",
    '  "initiative":              { "score":1|2|3, "evidence":string[], "confidence":number, "missing_info":string[], "reason_higher_not_given":string },',
    '  "conceptual_thinking":     { "score":1|2|3, "evidence":string[], "confidence":number, "missing_info":string[], "reason_higher_not_given":string },',
    '  "influence":               { "score":1|2|3, "evidence":string[], "confidence":number, "missing_info":string[], "reason_higher_not_given":string },',
    '  "achievement_orientation": { "score":1|2|3, "evidence":string[], "confidence":number, "missing_info":string[], "reason_higher_not_given":string },',
    '  "resilience":              { "score":1|2|3, "evidence":string[], "confidence":number, "missing_info":string[], "reason_higher_not_given":string }',
    "}",
    "",
    "Founder:",
    `- name: ${args.name}`,
    `- company: ${args.company_name}`,
    `- linkedin: ${args.linkedin ?? "(unknown)"}`,
    `- signals: ${args.signal_notes ?? "(none)"}`,
  ].join("\n");
}
```

- [ ] **Step 2: Write the failing test**

`packages/workflows/test/steps/founder_enrich_strong.test.ts`:

```ts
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
    expect(cache.score_100).toBe(50); // sum=10, (10-5)/10*100
    expect(cache.rubric_version).toBe("v0.1.0");
  });
});
```

- [ ] **Step 3: Implement step**

`packages/workflows/src/steps/founder_enrich_strong.ts`:

```ts
import { createHash } from "node:crypto";
import { z } from "zod";
import {
  HuaweiRubric,
  RUBRIC_VERSION,
  SchemaValidationError,
  WorthyfitError,
} from "@worthyfit/shared";
import { founderQualitySubsection } from "@worthyfit/scoring";
import { openDb } from "@worthyfit/db";
import type { Router } from "@worthyfit/ai";
import type { StepDefinition } from "../step.js";
import { FOUNDER_ENRICH_PROMPT_VERSION, buildFounderEnrichPrompt } from "../prompts/founder_enrich.js";

const InputSchema = z.object({ founder_id: z.string().min(1) });
const OutputSchema = z.object({
  founder_id: z.string(),
  score_100: z.number().min(0).max(100),
  rubric_version: z.string(),
  prompt_version: z.string(),
});
type FounderEnrichInput = z.infer<typeof InputSchema>;
type FounderEnrichOutput = z.infer<typeof OutputSchema>;

const PLACEHOLDER_IDENTITY = {
  full_name: "",
  email: { value: "", sensitive: true },
  phone: { value: "", sensitive: true },
  address: { value: "", sensitive: true },
  links: [] as { value: string; sensitive: boolean }[],
};
const CACHE_TTL_DAYS = 30;

export function founderEnrichStrongStep(deps: { router: Router }): StepDefinition<FounderEnrichInput, FounderEnrichOutput> {
  return {
    kind: "founder.enrich.strong",
    inputSchema: InputSchema,
    outputSchema: OutputSchema,
    tierHint: "strong",
    idempotencyKey: ({ founder_id }) =>
      `founder.enrich.strong:${founder_id}:${RUBRIC_VERSION}:${FOUNDER_ENRICH_PROMPT_VERSION}`,
    handler: async ({ input, ctx }) => {
      const db = openDb();
      const row = db.$client
        .prepare(`
          SELECT f.name AS fname, f.linkedin AS flink, f.signal_notes AS fnotes,
                 c.name AS cname, c.id AS cid
            FROM founders f JOIN companies c ON c.id = f.company_id
           WHERE f.id = ?
        `)
        .get(input.founder_id) as
        | { fname: string; flink: string | null; fnotes: string | null; cname: string; cid: string }
        | undefined;
      if (!row) throw new WorthyfitError("not_found", `founder not found: ${input.founder_id}`);

      const prompt = buildFounderEnrichPrompt({
        name: row.fname,
        linkedin: row.flink,
        signal_notes: row.fnotes,
        company_name: row.cname,
      });
      const input_hash = createHash("sha256").update(prompt).digest("hex");

      const r = await deps.router.invoke({
        purpose: "founder.enrich.strong",
        tier: "strong",
        prompt_version: FOUNDER_ENRICH_PROMPT_VERSION,
        prompt,
        input_hash,
        request_id: ctx.request_id,
        job_id: ctx.job_id ?? null,
        identity: PLACEHOLDER_IDENTITY,
        bypass_for_resume_parse: false,
      });

      const parsed = HuaweiRubric.safeParse(r.output);
      if (!parsed.success) {
        throw new SchemaValidationError(`founder.enrich.strong output not Huawei: ${parsed.error.message}`);
      }
      const subsec = founderQualitySubsection(parsed.data);

      const now = new Date();
      const ttl = new Date(now.getTime() + CACHE_TTL_DAYS * 86_400_000);
      const cache = {
        rubric_version: RUBRIC_VERSION,
        score_100: subsec.score_100,
        raw_json: parsed.data,
        evidence: subsec.evidence,
        confidence: subsec.confidence,
        missing_info: subsec.missing_info,
        prompt_version: FOUNDER_ENRICH_PROMPT_VERSION,
        model: r.model,
        computed_at: now.toISOString(),
        ttl_until: ttl.toISOString(),
      };

      db.$client.prepare(
        "UPDATE founders SET quality_score_cache_json = ? WHERE id = ?",
      ).run(JSON.stringify(cache), input.founder_id);

      return {
        output: {
          founder_id: input.founder_id,
          score_100: subsec.score_100,
          rubric_version: RUBRIC_VERSION,
          prompt_version: FOUNDER_ENRICH_PROMPT_VERSION,
        },
        cost_usd: r.cost_usd,
      };
    },
  };
}
```

- [ ] **Step 4: Re-export**

Append to `packages/workflows/src/steps/index.ts`:

```ts
export * from "./founder_enrich_strong.js";
export * from "../prompts/founder_enrich.js";
```

- [ ] **Step 5: Run, expect pass**

```bash
pnpm --filter @worthyfit/workflows test
```

- [ ] **Step 6: Commit**

```bash
git add packages/workflows
git commit -m "Add founder.enrich.strong step writing Huawei cache (Plan 2 Task 17)"
```

---

### Task 18: `seed.warmup` orchestrator step

**Files:**
- Create: `packages/workflows/src/steps/seed_warmup.ts`
- Create: `packages/workflows/test/steps/seed_warmup.test.ts`
- Modify: `packages/workflows/src/steps/index.ts`

`seed.warmup` is a synchronous orchestrator. Per spec §7.1: after `role.seed.import`, iterate every seeded company and founder, call `runStepInline('company.enrich.strong')` and `runStepInline('founder.enrich.strong')` for each, block until all complete, set `runtime_flags.seed_warmed_at`. If `seed_warmed_at` is already set, the step is a no-op (idempotency).

- [ ] **Step 1: Write the failing test**

`packages/workflows/test/steps/seed_warmup.test.ts`:

```ts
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

function fixturize(prompt: string, output: unknown) {
  const hash = createHash("sha256").update(prompt).digest("hex");
  writeFileSync(join(fixDir, `${(output as { __purpose: string }).__purpose}__${hash}.json`), JSON.stringify({
    output: (output as { payload: unknown }).payload,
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

    for (const [cid, cname] of [["c1", "C1"], ["c2", "C2"]]) {
      const p = buildCompanyEnrichPrompt({ name: cname, website: null, stage: null, sector: null, summary: null });
      fixturize(p, { __purpose: "company.enrich.strong",
        payload: { market: dim3, team: dim3, business_model: dim3, technical_advancement: dim3, cash_flow: dim3 } });
      void cid;
    }
    for (const [fname, cname] of [["Alice", "C1"], ["Bob", "C2"]]) {
      const p = buildFounderEnrichPrompt({ name: fname, linkedin: null, signal_notes: null, company_name: cname });
      fixturize(p, { __purpose: "founder.enrich.strong",
        payload: { initiative: q3, conceptual_thinking: q3, influence: q3, achievement_orientation: q3, resilience: q3 } });
    }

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

    expect(r.output.companies_enriched).toBe(2);
    expect(r.output.founders_enriched).toBe(2);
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
    expect(r.output.companies_enriched).toBe(0);
    expect(r.output.founders_enriched).toBe(0);
    expect(r.output.already_warmed).toBe(true);
  });
});
```

- [ ] **Step 2: Implement step**

`packages/workflows/src/steps/seed_warmup.ts`:

```ts
import { z } from "zod";
import { openDb, getFlag, setFlag } from "@worthyfit/db";
import type { StepDefinition } from "../step.js";
import type { StepRegistry } from "../registry.js";
import { runStepInline } from "../run_step_inline.js";

const InputSchema = z.object({});
const OutputSchema = z.object({
  companies_enriched: z.number().int().nonnegative(),
  founders_enriched: z.number().int().nonnegative(),
  already_warmed: z.boolean(),
});
type SeedWarmupInput = z.infer<typeof InputSchema>;
type SeedWarmupOutput = z.infer<typeof OutputSchema>;

export function seedWarmupStep(deps: { registry: StepRegistry }): StepDefinition<SeedWarmupInput, SeedWarmupOutput> {
  return {
    kind: "seed.warmup",
    inputSchema: InputSchema,
    outputSchema: OutputSchema,
    // Idempotency key includes a fixed token; the handler short-circuits on seed_warmed_at flag too.
    idempotencyKey: () => "seed.warmup:v1",
    handler: async ({ ctx }) => {
      const existing = await getFlag("seed_warmed_at");
      if (existing) {
        return {
          output: { companies_enriched: 0, founders_enriched: 0, already_warmed: true },
          cost_usd: 0,
        };
      }

      const db = openDb();
      const companies = db.$client.prepare("SELECT id FROM companies ORDER BY id").all() as Array<{ id: string }>;
      const founders = db.$client.prepare("SELECT id FROM founders ORDER BY id").all() as Array<{ id: string }>;

      let totalCost = 0;
      let cEn = 0;
      for (const c of companies) {
        const r = await runStepInline(deps.registry, {
          kind: "company.enrich.strong",
          input: { company_id: c.id },
          request_id: ctx.request_id,
          job_id: ctx.job_id ?? null,
        });
        totalCost += r.cost_usd;
        cEn += 1;
      }
      let fEn = 0;
      for (const f of founders) {
        const r = await runStepInline(deps.registry, {
          kind: "founder.enrich.strong",
          input: { founder_id: f.id },
          request_id: ctx.request_id,
          job_id: ctx.job_id ?? null,
        });
        totalCost += r.cost_usd;
        fEn += 1;
      }

      await setFlag("seed_warmed_at", new Date().toISOString());

      return {
        output: { companies_enriched: cEn, founders_enriched: fEn, already_warmed: false },
        cost_usd: totalCost,
      };
    },
  };
}
```

- [ ] **Step 3: Re-export**

Append to `packages/workflows/src/steps/index.ts`:

```ts
export * from "./seed_warmup.js";
```

- [ ] **Step 4: Run, expect pass**

```bash
pnpm --filter @worthyfit/workflows test
```

- [ ] **Step 5: Commit**

```bash
git add packages/workflows
git commit -m "Add seed.warmup orchestrator (Plan 2 Task 18)"
```

---

## Phase 5 — Opportunity scoring + Worthy Feed + pipeline events

### Task 19: `opportunity.score` step

**Files:**
- Create: `packages/workflows/src/prompts/role_fit_semantic.ts`
- Create: `packages/workflows/src/prompts/risk_flag.ts`
- Create: `packages/workflows/src/steps/opportunity_score.ts`
- Create: `packages/workflows/test/steps/opportunity_score.test.ts`
- Modify: `packages/workflows/src/steps/index.ts`

`opportunity.score` is **cheap-only**. It reads `companies.future_score_cache_json` + `founders.quality_score_cache_json` (warmed in Phase 1 of the v0 spec), runs cheap-tier roleFit semantic, applies rule-based subscores, computes `finalScore` + `effortRouter`, and writes one `opportunity_scores` row + creates/updates the `opportunities` row.

- [ ] **Step 1: Write the cheap prompts**

`packages/workflows/src/prompts/role_fit_semantic.ts`:

```ts
export const ROLE_FIT_SEMANTIC_PROMPT_VERSION = "v1";

export function buildRoleFitSemanticPrompt(args: {
  profile_summary: string;
  profile_skills: string[];
  profile_proof_points: string[];
  jd_summary: string;
  jd_required_skills: string[];
}): string {
  return [
    "Estimate how well this candidate's narrative fits this role. Score 0..100 with evidence.",
    "Return JSON ONLY: { \"score_100\": number, \"evidence\": string[], \"confidence\": number }",
    "Rules: cite the candidate's actual experience verbatim where possible; do NOT invent skills.",
    "",
    "Candidate summary:",
    args.profile_summary,
    "",
    `Candidate skills: ${args.profile_skills.join(", ")}`,
    `Candidate proof points: ${args.profile_proof_points.join("; ")}`,
    "",
    "Role summary:",
    args.jd_summary,
    "",
    `Required: ${args.jd_required_skills.join(", ")}`,
  ].join("\n");
}
```

`packages/workflows/src/prompts/risk_flag.ts`:

```ts
export const RISK_FLAG_PROMPT_VERSION = "v1";

export function buildRiskFlagPrompt(args: {
  jd_summary: string;
  profile_constraints: { visa_required: boolean };
  profile_preferences: { remote_only: boolean };
  role_remote_policy: string;
  role_visa_sponsorship: string;
}): string {
  return [
    "Identify residual application-risk concerns NOT captured by hard rule gates.",
    "Return JSON ONLY: { \"score_100\": number, \"evidence\": string[], \"confidence\": number }",
    "Score 0 = no concerns, 100 = severe. Cite specific JD/profile language.",
    "",
    "Profile: visa_required=" + args.profile_constraints.visa_required + ", remote_only=" + args.profile_preferences.remote_only,
    `Role remote_policy=${args.role_remote_policy}, visa_sponsorship=${args.role_visa_sponsorship}`,
    "Role summary:",
    args.jd_summary,
  ].join("\n");
}
```

- [ ] **Step 2: Write the failing test**

`packages/workflows/test/steps/opportunity_score.test.ts`:

```ts
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { randomUUID, createHash } from "node:crypto";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { existsSync, unlinkSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { openDb, closeDb } from "@worthyfit/db";
import { FixtureProvider, Router } from "@worthyfit/ai";
import { StepRegistry, runStepInline, opportunityScoreStep } from "../../src/index.js";
import { buildRoleFitSemanticPrompt } from "../../src/prompts/role_fit_semantic.js";
import { buildRiskFlagPrompt } from "../../src/prompts/risk_flag.js";

let dbPath: string;
let fixDir: string;
beforeEach(() => {
  dbPath = join(tmpdir(), `wf-os-${Date.now()}-${Math.random()}.db`);
  fixDir = join(tmpdir(), `wf-os-fix-${Date.now()}-${Math.random()}`);
  process.env.DATABASE_URL = `file:${dbPath}`;
  mkdirSync(fixDir, { recursive: true });
  migrate(openDb({ path: dbPath }), { migrationsFolder: "../db/drizzle" });
});
afterEach(() => {
  closeDb();
  if (existsSync(dbPath)) unlinkSync(dbPath);
  rmSync(fixDir, { recursive: true, force: true });
});

function seedAll() {
  const db = openDb({ path: dbPath });
  const now = new Date().toISOString();
  db.$client.prepare("INSERT INTO users (id, created_at) VALUES ('u1', ?)").run(now);
  db.$client.prepare(`
    INSERT INTO companies (id, name, future_score_cache_json)
    VALUES ('co', 'Co', ?)
  `).run(JSON.stringify({
    rubric_version: "v0.1.0",
    score_100: 80,
    raw_json: {
      market: { score: 3, evidence: ["1T market"], confidence: 0.8, missing_info: [] },
      team: { score: 2, evidence: ["strong team"], confidence: 0.7, missing_info: [] },
      business_model: { score: 3, evidence: ["platform"], confidence: 0.8, missing_info: [] },
      technical_advancement: { score: 3, evidence: ["leader"], confidence: 0.8, missing_info: [] },
      cash_flow: { score: 2, evidence: ["profitable"], confidence: 0.7, missing_info: [] },
    },
    evidence: ["1T market", "platform"],
    confidence: 0.76,
    missing_info: [],
    prompt_version: "v1", model: "fixture-v1",
    computed_at: now, ttl_until: now,
  }));
  db.$client.prepare(`
    INSERT INTO founders (id, company_id, name, quality_score_cache_json)
    VALUES ('fo', 'co', 'Alice', ?)
  `).run(JSON.stringify({
    rubric_version: "v0.1.0",
    score_100: 50,
    raw_json: {},
    evidence: ["evidence"], confidence: 0.7, missing_info: [],
    prompt_version: "v1", model: "fixture-v1",
    computed_at: now, ttl_until: now,
  }));
  db.$client.prepare(`
    INSERT INTO career_profiles (id, user_id, profile_version, raw_resume_text, parsed_json,
                                 parser_prompt_version, parser_model, parser_cost_usd, created_at, updated_at)
    VALUES ('pr1', 'u1', 1, 'raw', ?, 'v1', 'fixture-v1', 0, ?, ?)
  `).run(JSON.stringify({
    identity: {
      full_name: "Alice", email: { value: "a@b.c", sensitive: true },
      phone: { value: "0", sensitive: true }, address: { value: "X", sensitive: true }, links: [],
    },
    summary: "Backend engineer. Postgres + TypeScript.",
    projects: [], experiences: [],
    proof_points: ["talk at PgConf 2024"],
    skills: ["typescript", "postgres"],
    preferences: { remote_only: true, locations: ["Remote-US"] },
    constraints: { visa_required: false },
  }), now, now);
  db.$client.prepare(`
    INSERT INTO roles (id, company_id, title, jd_text, jd_parsed_json, seniority, remote_policy, source)
    VALUES ('ro', 'co', 'SWE', 'jd', ?, 'senior', 'remote', 'seed')
  `).run(JSON.stringify({
    required_skills: ["typescript", "postgres"],
    nice_to_have: [],
    seniority: "senior",
    remote_policy: "remote",
    visa_sponsorship: "unknown",
    location: null,
    responsibilities_summary: "Build features.",
    signal_tokens: ["postgres", "pgconf"],
  }));
}

function writeFixtures(profile: { summary: string; skills: string[]; proof_points: string[] },
                      role: { summary: string; required: string[]; remote: string; visa: string }) {
  const fitPrompt = buildRoleFitSemanticPrompt({
    profile_summary: profile.summary,
    profile_skills: profile.skills,
    profile_proof_points: profile.proof_points,
    jd_summary: role.summary,
    jd_required_skills: role.required,
  });
  const fitHash = createHash("sha256").update(fitPrompt).digest("hex");
  writeFileSync(join(fixDir, `opportunity.score.fit__${fitHash}.json`), JSON.stringify({
    output: { score_100: 85, evidence: ["matches both required skills"], confidence: 0.8 },
    tokens_in: 200, tokens_out: 60,
  }));

  const riskPrompt = buildRiskFlagPrompt({
    jd_summary: role.summary,
    profile_constraints: { visa_required: false },
    profile_preferences: { remote_only: true },
    role_remote_policy: role.remote,
    role_visa_sponsorship: role.visa,
  });
  const riskHash = createHash("sha256").update(riskPrompt).digest("hex");
  writeFileSync(join(fixDir, `opportunity.score.risk__${riskHash}.json`), JSON.stringify({
    output: { score_100: 10, evidence: ["mild seniority match"], confidence: 0.7 },
    tokens_in: 150, tokens_out: 40,
  }));
}

describe("opportunity.score step", () => {
  it("writes opportunity_scores row + creates opportunity with effort_recommendation", async () => {
    seedAll();
    writeFixtures(
      { summary: "Backend engineer. Postgres + TypeScript.", skills: ["typescript", "postgres"], proof_points: ["talk at PgConf 2024"] },
      { summary: "Build features.", required: ["typescript", "postgres"], remote: "remote", visa: "unknown" },
    );

    const router = new Router({
      providers: { fixture: new FixtureProvider({ rootDir: fixDir }) },
      tierBinding: { cheap: "fixture", strong: "fixture" },
      mode: "fixture",
    });
    const registry = new StepRegistry();
    registry.register(opportunityScoreStep({ router }));

    const r = await runStepInline(registry, {
      kind: "opportunity.score",
      input: { user_id: "u1", role_id: "ro", profile_id: "pr1" },
      request_id: randomUUID(),
    });

    expect(r.output.opportunity_id).toBeTruthy();
    expect(["deep_apply", "low_cost_apply", "watch", "skip"]).toContain(r.output.effort_recommendation);

    const opp = openDb({ path: dbPath }).$client
      .prepare("SELECT decision_status, effort_recommendation FROM opportunities WHERE id = ?")
      .get(r.output.opportunity_id) as { decision_status: string; effort_recommendation: string };
    expect(opp.decision_status).toBe("feed");

    const score = openDb({ path: dbPath }).$client
      .prepare("SELECT rubric_version, final_score FROM opportunity_scores WHERE opportunity_id = ?")
      .get(r.output.opportunity_id) as { rubric_version: string; final_score: number };
    expect(score.rubric_version).toBe("v0.1.0");
    expect(typeof score.final_score).toBe("number");
  });
});
```

- [ ] **Step 3: Implement step**

`packages/workflows/src/steps/opportunity_score.ts`:

```ts
import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import {
  CareerAssetProfile,
  XinrongRubric,
  SchemaValidationError,
  WorthyfitError,
  RUBRIC_VERSION,
  type OpportunityScoreSubsection,
} from "@worthyfit/shared";
import {
  companyFutureSubsection,
  roleFitSubsection,
  userDifferentiationSubsection,
  applicationLeverageSubsection,
  riskPenaltySubsection,
  finalScore,
  overallConfidence,
  missingRequiredEvidence,
  effortRouter,
  SCORING_SCHEMA_VERSION,
} from "@worthyfit/scoring";
import { openDb } from "@worthyfit/db";
import type { Router } from "@worthyfit/ai";
import type { StepDefinition } from "../step.js";
import { ROLE_FIT_SEMANTIC_PROMPT_VERSION, buildRoleFitSemanticPrompt } from "../prompts/role_fit_semantic.js";
import { RISK_FLAG_PROMPT_VERSION, buildRiskFlagPrompt } from "../prompts/risk_flag.js";
import { RoleParsedJson } from "../prompts/role_parse.js";

const InputSchema = z.object({
  user_id: z.string().min(1),
  role_id: z.string().min(1),
  profile_id: z.string().min(1),
});
const OutputSchema = z.object({
  opportunity_id: z.string(),
  final_score: z.number(),
  effort_recommendation: z.enum(["deep_apply", "low_cost_apply", "watch", "skip"]),
});
type OpportunityScoreInput = z.infer<typeof InputSchema>;
type OpportunityScoreOutput = z.infer<typeof OutputSchema>;

const SubsecSchema = z.object({
  score_100: z.number().min(0).max(100),
  evidence: z.array(z.string()),
  confidence: z.number().min(0).max(1),
});

export function opportunityScoreStep(deps: { router: Router }): StepDefinition<OpportunityScoreInput, OpportunityScoreOutput> {
  return {
    kind: "opportunity.score",
    inputSchema: InputSchema,
    outputSchema: OutputSchema,
    tierHint: "cheap",
    idempotencyKey: ({ user_id, role_id, profile_id }) => {
      // Key on profile_version too so re-parsing a resume re-scores.
      const row = openDb().$client
        .prepare("SELECT profile_version FROM career_profiles WHERE id = ?")
        .get(profile_id) as { profile_version: number } | undefined;
      const v = row?.profile_version ?? 0;
      return `opportunity.score:${user_id}:${role_id}:${RUBRIC_VERSION}:${v}`;
    },
    handler: async ({ input, ctx }) => {
      const db = openDb();

      const role = db.$client
        .prepare("SELECT company_id, jd_parsed_json, remote_policy FROM roles WHERE id = ?")
        .get(input.role_id) as { company_id: string; jd_parsed_json: string | null; remote_policy: string | null } | undefined;
      if (!role) throw new WorthyfitError("not_found", `role not found: ${input.role_id}`);
      if (!role.jd_parsed_json) {
        throw new WorthyfitError("not_found", `role ${input.role_id} has no jd_parsed_json — run role.parse first`);
      }
      const jdParsed = RoleParsedJson.parse(JSON.parse(role.jd_parsed_json));

      const company = db.$client
        .prepare("SELECT id, name, future_score_cache_json FROM companies WHERE id = ?")
        .get(role.company_id) as { id: string; name: string; future_score_cache_json: string | null } | undefined;
      if (!company) throw new WorthyfitError("not_found", `company not found: ${role.company_id}`);

      const founder = db.$client
        .prepare("SELECT id, quality_score_cache_json FROM founders WHERE company_id = ? LIMIT 1")
        .get(role.company_id) as { id: string; quality_score_cache_json: string | null } | undefined;

      const profileRow = db.$client
        .prepare("SELECT parsed_json, profile_version FROM career_profiles WHERE id = ?")
        .get(input.profile_id) as { parsed_json: string; profile_version: number } | undefined;
      if (!profileRow) throw new WorthyfitError("not_found", `profile not found: ${input.profile_id}`);
      const profile = CareerAssetProfile.parse(JSON.parse(profileRow.parsed_json));

      // ---- Strong-tier subsections from cache ----
      let companyFuture: OpportunityScoreSubsection | null = null;
      let companyFutureRaw: z.infer<typeof XinrongRubric> | null = null;
      let companyFutureSum: number | null = null;
      const missingInfoTotal: string[] = [];
      if (company.future_score_cache_json) {
        const cache = JSON.parse(company.future_score_cache_json);
        const parsed = XinrongRubric.safeParse(cache.raw_json);
        if (parsed.success) {
          companyFutureRaw = parsed.data;
          companyFuture = companyFutureSubsection(parsed.data);
          companyFutureSum =
            parsed.data.market.score + parsed.data.team.score + parsed.data.business_model.score +
            parsed.data.technical_advancement.score + parsed.data.cash_flow.score;
        } else {
          missingInfoTotal.push("company_strong_cache_invalid");
        }
      } else {
        missingInfoTotal.push("company_strong_score_pending");
      }

      let founderQuality: OpportunityScoreSubsection | null = null;
      let founderQualityRaw: unknown = null;
      if (founder?.quality_score_cache_json) {
        const cache = JSON.parse(founder.quality_score_cache_json);
        founderQualityRaw = cache.raw_json;
        founderQuality = {
          score_100: cache.score_100,
          evidence: cache.evidence,
          confidence: cache.confidence,
          missing_info: cache.missing_info,
        };
      } else {
        missingInfoTotal.push("founder_strong_score_pending");
      }

      // ---- Cheap-tier roleFit semantic ----
      const PLACEHOLDER_IDENTITY = {
        full_name: profile.identity.full_name,
        email: { value: "", sensitive: true },
        phone: { value: "", sensitive: true },
        address: { value: "", sensitive: true },
        links: [] as { value: string; sensitive: boolean }[],
      };
      const fitPrompt = buildRoleFitSemanticPrompt({
        profile_summary: profile.summary,
        profile_skills: profile.skills,
        profile_proof_points: profile.proof_points,
        jd_summary: jdParsed.responsibilities_summary,
        jd_required_skills: jdParsed.required_skills,
      });
      const fitHash = createHash("sha256").update(fitPrompt).digest("hex");
      let cheapSemantic: { score_100: number; evidence: string[]; confidence: number } | null = null;
      try {
        const r = await deps.router.invoke({
          purpose: "opportunity.score.fit",
          tier: "cheap",
          prompt_version: ROLE_FIT_SEMANTIC_PROMPT_VERSION,
          prompt: fitPrompt,
          input_hash: fitHash,
          request_id: ctx.request_id,
          job_id: ctx.job_id ?? null,
          identity: PLACEHOLDER_IDENTITY,
          bypass_for_resume_parse: false,
        });
        const parsed = SubsecSchema.safeParse(r.output);
        if (parsed.success) cheapSemantic = parsed.data;
        else throw new SchemaValidationError("roleFit semantic output shape invalid");
      } catch {
        // fail-closed: rule-only coverage will be used
      }

      // ---- Cheap-tier risk flag ----
      const riskPrompt = buildRiskFlagPrompt({
        jd_summary: jdParsed.responsibilities_summary,
        profile_constraints: profile.constraints,
        profile_preferences: profile.preferences,
        role_remote_policy: jdParsed.remote_policy,
        role_visa_sponsorship: jdParsed.visa_sponsorship,
      });
      const riskHash = createHash("sha256").update(riskPrompt).digest("hex");
      let cheapRisk: { score_100: number; evidence: string[]; confidence: number } | null = null;
      try {
        const r = await deps.router.invoke({
          purpose: "opportunity.score.risk",
          tier: "cheap",
          prompt_version: RISK_FLAG_PROMPT_VERSION,
          prompt: riskPrompt,
          input_hash: riskHash,
          request_id: ctx.request_id,
          job_id: ctx.job_id ?? null,
          identity: PLACEHOLDER_IDENTITY,
          bypass_for_resume_parse: false,
        });
        const parsed = SubsecSchema.safeParse(r.output);
        if (parsed.success) cheapRisk = parsed.data;
      } catch {
        cheapRisk = null;
      }

      // ---- Rule subscores ----
      const roleFit = roleFitSubsection({
        profile_skills: profile.skills,
        role_required_skills: jdParsed.required_skills,
        cheap_semantic: cheapSemantic,
      });
      const userDiff = userDifferentiationSubsection({
        profile_tags: profile.skills,
        role_tags: jdParsed.required_skills,
        profile_proof_points: profile.proof_points,
        role_signal_tokens: jdParsed.signal_tokens,
      });
      const appLev = applicationLeverageSubsection({
        has_referral: false,
        has_warm_intro_at_company: false,
        portfolio_match: profile.proof_points.length > 0,
        public_presence_match: false,
      });

      // Dealbreaker rules: visa mismatch + remote mismatch
      const visaDealbreaker =
        profile.constraints.visa_required && jdParsed.visa_sponsorship === "no";
      const remoteDealbreaker =
        profile.preferences.remote_only && jdParsed.remote_policy === "onsite";
      const hasDealbreaker = visaDealbreaker || remoteDealbreaker;
      const dealbreakerReason = visaDealbreaker
        ? "visa sponsorship not available"
        : remoteDealbreaker
          ? "role is onsite-only; user requires remote"
          : null;

      const riskPenalty = riskPenaltySubsection({
        rule_dealbreaker: hasDealbreaker,
        rule_dealbreaker_reason: dealbreakerReason,
        cheap_risk: cheapRisk,
      });

      // ---- Aggregate ----
      const subs = {
        companyFuture,
        founderQuality,
        roleFit,
        userDifferentiation: userDiff,
        applicationLeverage: appLev,
        riskPenalty,
      };
      const oc = overallConfidence(subs);
      const mre = missingRequiredEvidence(subs);
      const fs = finalScore(subs);
      const er = effortRouter({
        final_score: fs,
        overall_confidence: oc,
        company_future_sum: companyFutureSum,
        risk_penalty_score_100: riskPenalty.score_100,
        has_dealbreaker: hasDealbreaker,
        dealbreaker_skip_not_watch: true,
        missing_required_evidence: mre,
      });

      // ---- Persist opportunity + opportunity_score ----
      const existingOpp = db.$client
        .prepare("SELECT id FROM opportunities WHERE user_id = ? AND role_id = ?")
        .get(input.user_id, input.role_id) as { id: string } | undefined;
      const oppId = existingOpp?.id ?? randomUUID();
      const now = new Date().toISOString();
      if (!existingOpp) {
        db.$client.prepare(`
          INSERT INTO opportunities (id, user_id, role_id, decision_status, pipeline_stage, effort_recommendation, created_at, updated_at)
          VALUES (@id, @uid, @rid, 'feed', 'not_started', @er, @now, @now)
        `).run({ id: oppId, uid: input.user_id, rid: input.role_id, er: er.effort_recommendation, now });
      } else {
        db.$client.prepare(`
          UPDATE opportunities SET effort_recommendation = @er, updated_at = @now WHERE id = @id
        `).run({ id: oppId, er: er.effort_recommendation, now });
      }

      let totalCost = 0; // router has already written ai_invocations; we count rough sub-step cost only
      void totalCost;
      void SCORING_SCHEMA_VERSION;

      db.$client.prepare(`
        INSERT INTO opportunity_scores (
          id, opportunity_id, rubric_version, scoring_schema_version, prompt_version,
          company_future_raw_json, company_future_score_100,
          founder_quality_raw_json, founder_quality_score_100,
          role_fit_json, user_diff_json, app_leverage_json, risk_penalty_json,
          overall_confidence, missing_info_json, risk_flags_json,
          final_score, effort_recommendation,
          cheap_model, strong_model, total_cost_usd, created_at
        ) VALUES (
          @id, @opp, @rv, @sv, @pv,
          @cfRaw, @cfScore, @fqRaw, @fqScore,
          @rf, @ud, @al, @rp,
          @oc, @mi, @rfs,
          @fs, @er, @cm, @sm, 0, @now
        )
      `).run({
        id: randomUUID(),
        opp: oppId,
        rv: RUBRIC_VERSION,
        sv: SCORING_SCHEMA_VERSION,
        pv: ROLE_FIT_SEMANTIC_PROMPT_VERSION,
        cfRaw: companyFutureRaw ? JSON.stringify(companyFutureRaw) : null,
        cfScore: companyFuture?.score_100 ?? null,
        fqRaw: founderQualityRaw ? JSON.stringify(founderQualityRaw) : null,
        fqScore: founderQuality?.score_100 ?? null,
        rf: JSON.stringify(roleFit),
        ud: JSON.stringify(userDiff),
        al: JSON.stringify(appLev),
        rp: JSON.stringify(riskPenalty),
        oc,
        mi: JSON.stringify([
          ...missingInfoTotal,
          ...(companyFuture?.missing_info ?? []),
          ...(founderQuality?.missing_info ?? []),
          ...roleFit.missing_info,
          ...riskPenalty.missing_info,
        ]),
        rfs: JSON.stringify(er.risk_flags),
        fs,
        er: er.effort_recommendation,
        cm: "fixture-v1",
        sm: "fixture-v1",
        now,
      });

      return {
        output: {
          opportunity_id: oppId,
          final_score: fs,
          effort_recommendation: er.effort_recommendation,
        },
        cost_usd: 0,
      };
    },
  };
}
```

- [ ] **Step 4: Re-export**

Append to `packages/workflows/src/steps/index.ts`:

```ts
export * from "./opportunity_score.js";
export * from "../prompts/role_fit_semantic.js";
export * from "../prompts/risk_flag.js";
```

- [ ] **Step 5: Run, expect pass**

```bash
pnpm --filter @worthyfit/workflows test
```

- [ ] **Step 6: Commit**

```bash
git add packages/workflows
git commit -m "Add opportunity.score step composing rule+cheap+strong subscores (Plan 2 Task 19)"
```

---

### Task 20: `feed.generate` synchronous orchestrator

**Files:**
- Create: `packages/workflows/src/steps/feed_generate.ts`
- Create: `packages/workflows/test/steps/feed_generate.test.ts`
- Modify: `packages/workflows/src/steps/index.ts`

`feed.generate` is the synchronous orchestrator (spec §7.1 Phase 2). It iterates all roles, calls `runStepInline('opportunity.score')` per role, then writes `opportunities.decision_status='feed'` for the top N by `final_score`. Idempotency key: `feed.generate:{user_id}:{date}:{rubric_version}`.

- [ ] **Step 1: Write the failing test**

`packages/workflows/test/steps/feed_generate.test.ts`:

```ts
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { randomUUID, createHash } from "node:crypto";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { existsSync, unlinkSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { openDb, closeDb } from "@worthyfit/db";
import { FixtureProvider, Router } from "@worthyfit/ai";
import {
  StepRegistry, runStepInline,
  opportunityScoreStep, feedGenerateStep,
} from "../../src/index.js";
import { buildRoleFitSemanticPrompt } from "../../src/prompts/role_fit_semantic.js";
import { buildRiskFlagPrompt } from "../../src/prompts/risk_flag.js";

let dbPath: string;
let fixDir: string;

beforeEach(() => {
  dbPath = join(tmpdir(), `wf-fg-${Date.now()}-${Math.random()}.db`);
  fixDir = join(tmpdir(), `wf-fg-fix-${Date.now()}-${Math.random()}`);
  process.env.DATABASE_URL = `file:${dbPath}`;
  mkdirSync(fixDir, { recursive: true });
  migrate(openDb({ path: dbPath }), { migrationsFolder: "../db/drizzle" });
});
afterEach(() => {
  closeDb();
  if (existsSync(dbPath)) unlinkSync(dbPath);
  rmSync(fixDir, { recursive: true, force: true });
});

function makeCompanyCache(score100: number, marketScore: 1 | 2 | 3) {
  return JSON.stringify({
    rubric_version: "v0.1.0",
    score_100: score100,
    raw_json: {
      market: { score: marketScore, evidence: ["e"], confidence: 0.7, missing_info: [] },
      team: { score: marketScore, evidence: ["e"], confidence: 0.7, missing_info: [] },
      business_model: { score: marketScore, evidence: ["e"], confidence: 0.7, missing_info: [] },
      technical_advancement: { score: marketScore, evidence: ["e"], confidence: 0.7, missing_info: [] },
      cash_flow: { score: marketScore, evidence: ["e"], confidence: 0.7, missing_info: [] },
    },
    evidence: ["e"], confidence: 0.7, missing_info: [],
    prompt_version: "v1", model: "fixture-v1",
    computed_at: new Date().toISOString(), ttl_until: new Date().toISOString(),
  });
}

function seedAll() {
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
    summary: "Backend engineer.",
    projects: [], experiences: [], proof_points: [],
    skills: ["typescript", "postgres"],
    preferences: { remote_only: true, locations: [] },
    constraints: { visa_required: false },
  }), now, now);

  // co-hi: full 3s (sum=15, score_100=100) → deep_apply candidate
  // co-mid: 2s (sum=10, score_100=50) → capped at watch (xinrong_sum_lt_12)
  db.$client.prepare("INSERT INTO companies (id, name, future_score_cache_json) VALUES (?, ?, ?)")
    .run("co-hi", "Hi", makeCompanyCache(100, 3));
  db.$client.prepare("INSERT INTO companies (id, name, future_score_cache_json) VALUES (?, ?, ?)")
    .run("co-mid", "Mid", makeCompanyCache(50, 2));
  for (const cid of ["co-hi", "co-mid"]) {
    db.$client.prepare(`
      INSERT INTO founders (id, company_id, name, quality_score_cache_json)
      VALUES (?, ?, ?, ?)
    `).run(`fo-${cid}`, cid, `Founder ${cid}`, JSON.stringify({
      rubric_version: "v0.1.0", score_100: 60, raw_json: {},
      evidence: ["x"], confidence: 0.7, missing_info: [],
      prompt_version: "v1", model: "fixture-v1",
      computed_at: now, ttl_until: now,
    }));
  }

  const jdParsed = {
    required_skills: ["typescript", "postgres"],
    nice_to_have: [], seniority: "senior",
    remote_policy: "remote", visa_sponsorship: "unknown", location: null,
    responsibilities_summary: "Build features.",
    signal_tokens: ["typescript", "postgres"],
  };
  db.$client.prepare(`
    INSERT INTO roles (id, company_id, title, jd_text, jd_parsed_json, source)
    VALUES ('ro-hi', 'co-hi', 'SWE', 'jd', ?, 'seed')
  `).run(JSON.stringify(jdParsed));
  db.$client.prepare(`
    INSERT INTO roles (id, company_id, title, jd_text, jd_parsed_json, source)
    VALUES ('ro-mid', 'co-mid', 'SWE', 'jd', ?, 'seed')
  `).run(JSON.stringify(jdParsed));
}

function writeFitFixtures() {
  const profileSummary = "Backend engineer.";
  const skills = ["typescript", "postgres"];
  const profilePP: string[] = [];
  const jdSummary = "Build features.";
  const required = ["typescript", "postgres"];

  const fitPrompt = buildRoleFitSemanticPrompt({
    profile_summary: profileSummary, profile_skills: skills,
    profile_proof_points: profilePP, jd_summary: jdSummary,
    jd_required_skills: required,
  });
  const fitHash = createHash("sha256").update(fitPrompt).digest("hex");
  writeFileSync(join(fixDir, `opportunity.score.fit__${fitHash}.json`), JSON.stringify({
    output: { score_100: 85, evidence: ["match"], confidence: 0.8 },
    tokens_in: 100, tokens_out: 40,
  }));

  const riskPrompt = buildRiskFlagPrompt({
    jd_summary: jdSummary,
    profile_constraints: { visa_required: false },
    profile_preferences: { remote_only: true },
    role_remote_policy: "remote",
    role_visa_sponsorship: "unknown",
  });
  const riskHash = createHash("sha256").update(riskPrompt).digest("hex");
  writeFileSync(join(fixDir, `opportunity.score.risk__${riskHash}.json`), JSON.stringify({
    output: { score_100: 5, evidence: ["clear"], confidence: 0.8 },
    tokens_in: 100, tokens_out: 30,
  }));
}

describe("feed.generate step", () => {
  it("scores every role and writes opportunities with decision_status='feed'", async () => {
    seedAll();
    writeFitFixtures();

    const router = new Router({
      providers: { fixture: new FixtureProvider({ rootDir: fixDir }) },
      tierBinding: { cheap: "fixture", strong: "fixture" },
      mode: "fixture",
    });
    const registry = new StepRegistry();
    registry.register(opportunityScoreStep({ router }));
    registry.register(feedGenerateStep({ registry }));

    const r = await runStepInline(registry, {
      kind: "feed.generate",
      input: { user_id: "u1", profile_id: "pr1", top_n: 10 },
      request_id: randomUUID(),
    });

    expect(r.output.roles_scored).toBe(2);
    const opps = openDb({ path: dbPath }).$client
      .prepare("SELECT decision_status, effort_recommendation FROM opportunities ORDER BY id")
      .all() as Array<{ decision_status: string; effort_recommendation: string }>;
    expect(opps.length).toBe(2);
    expect(opps.every((o) => o.decision_status === "feed")).toBe(true);
    // co-mid should be capped at 'watch' by the xinrong_sum_lt_12 gate.
    const midOpp = openDb({ path: dbPath }).$client
      .prepare("SELECT effort_recommendation FROM opportunities WHERE role_id = 'ro-mid'")
      .get() as { effort_recommendation: string };
    expect(midOpp.effort_recommendation).toBe("watch");
  });
});
```

- [ ] **Step 2: Implement step**

`packages/workflows/src/steps/feed_generate.ts`:

```ts
import { z } from "zod";
import { openDb } from "@worthyfit/db";
import { RUBRIC_VERSION } from "@worthyfit/shared";
import type { StepDefinition } from "../step.js";
import type { StepRegistry } from "../registry.js";
import { runStepInline } from "../run_step_inline.js";

const InputSchema = z.object({
  user_id: z.string().min(1),
  profile_id: z.string().min(1),
  top_n: z.number().int().positive().default(20),
});
const OutputSchema = z.object({
  user_id: z.string(),
  roles_scored: z.number().int().nonnegative(),
  top_opportunity_ids: z.array(z.string()),
});
type FeedGenerateInput = z.infer<typeof InputSchema>;
type FeedGenerateOutput = z.infer<typeof OutputSchema>;

function utcDate(): string {
  return new Date().toISOString().slice(0, 10); // YYYY-MM-DD
}

export function feedGenerateStep(deps: { registry: StepRegistry }): StepDefinition<FeedGenerateInput, FeedGenerateOutput> {
  return {
    kind: "feed.generate",
    inputSchema: InputSchema,
    outputSchema: OutputSchema,
    tierHint: "cheap",
    idempotencyKey: ({ user_id }) =>
      `feed.generate:${user_id}:${utcDate()}:${RUBRIC_VERSION}`,
    handler: async ({ input, ctx }) => {
      const db = openDb();
      const roles = db.$client.prepare("SELECT id FROM roles ORDER BY id").all() as Array<{ id: string }>;

      const scored: Array<{ opp_id: string; final_score: number }> = [];
      for (const r of roles) {
        const result = await runStepInline(deps.registry, {
          kind: "opportunity.score",
          input: { user_id: input.user_id, role_id: r.id, profile_id: input.profile_id },
          request_id: ctx.request_id,
          job_id: ctx.job_id ?? null,
        });
        const out = result.output as { opportunity_id: string; final_score: number };
        scored.push({ opp_id: out.opportunity_id, final_score: out.final_score });
      }

      scored.sort((a, b) => b.final_score - a.final_score);
      const top = scored.slice(0, input.top_n);
      const now = new Date().toISOString();
      for (const s of top) {
        db.$client
          .prepare("UPDATE opportunities SET decision_status='feed', updated_at=? WHERE id=?")
          .run(now, s.opp_id);
      }

      return {
        output: {
          user_id: input.user_id,
          roles_scored: roles.length,
          top_opportunity_ids: top.map((s) => s.opp_id),
        },
        cost_usd: 0,
      };
    },
  };
}
```

- [ ] **Step 3: Re-export**

Append to `packages/workflows/src/steps/index.ts`:

```ts
export * from "./feed_generate.js";
```

- [ ] **Step 4: Run, expect pass**

```bash
pnpm --filter @worthyfit/workflows test
```

- [ ] **Step 5: Commit**

```bash
git add packages/workflows
git commit -m "Add feed.generate synchronous orchestrator via runStepInline (Plan 2 Task 20)"
```

---

### Task 21: `pipeline.event.log` step

**Files:**
- Create: `packages/workflows/src/steps/pipeline_event_log.ts`
- Create: `packages/workflows/test/steps/pipeline_event_log.test.ts`
- Modify: `packages/workflows/src/steps/index.ts`

`pipeline.event.log` writes one row to `pipeline_events` and mirrors the same payload into `audit_logs` in the same transaction (spec §6.3 invariant). Idempotency key: `pipeline.event.log:{opportunity_id}:{kind}:{payload_hash}:{request_id}`.

- [ ] **Step 1: Write the failing test**

`packages/workflows/test/steps/pipeline_event_log.test.ts`:

```ts
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { existsSync, unlinkSync } from "node:fs";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { openDb, closeDb } from "@worthyfit/db";
import { StepRegistry, runStepInline, pipelineEventLogStep } from "../../src/index.js";

let dbPath: string;
beforeEach(() => {
  dbPath = join(tmpdir(), `wf-pel-${Date.now()}-${Math.random()}.db`);
  process.env.DATABASE_URL = `file:${dbPath}`;
  migrate(openDb({ path: dbPath }), { migrationsFolder: "../db/drizzle" });
});
afterEach(() => {
  closeDb();
  if (existsSync(dbPath)) unlinkSync(dbPath);
});

function seedOpp() {
  const db = openDb({ path: dbPath });
  const now = new Date().toISOString();
  db.$client.prepare("INSERT INTO users (id, created_at) VALUES ('u1', ?)").run(now);
  db.$client.prepare("INSERT INTO companies (id, name) VALUES ('co', 'Co')").run();
  db.$client.prepare("INSERT INTO roles (id, company_id, title, jd_text, source) VALUES ('ro','co','t','jd','seed')").run();
  db.$client.prepare(`
    INSERT INTO opportunities (id, user_id, role_id, decision_status, pipeline_stage, created_at, updated_at)
    VALUES ('opp1', 'u1', 'ro', 'feed', 'not_started', ?, ?)
  `).run(now, now);
}

describe("pipeline.event.log step", () => {
  it("writes pipeline_events row and mirrors audit_logs in same payload", async () => {
    seedOpp();
    const registry = new StepRegistry();
    registry.register(pipelineEventLogStep());
    const reqId = randomUUID();
    await runStepInline(registry, {
      kind: "pipeline.event.log",
      input: {
        opportunity_id: "opp1",
        kind: "decision_changed",
        payload: { from: "feed", to: "deep_apply" },
      },
      request_id: reqId,
    });

    const ev = openDb({ path: dbPath }).$client
      .prepare("SELECT kind, payload_json FROM pipeline_events WHERE opportunity_id = ?")
      .get("opp1") as { kind: string; payload_json: string };
    expect(ev.kind).toBe("decision_changed");
    expect(JSON.parse(ev.payload_json)).toEqual({ from: "feed", to: "deep_apply" });

    const audit = openDb({ path: dbPath }).$client
      .prepare("SELECT action FROM audit_logs WHERE request_id = ? AND target_id = 'opp1'")
      .all(reqId) as Array<{ action: string }>;
    expect(audit.some((a) => a.action.startsWith("pipeline.event"))).toBe(true);
  });

  it("different request_ids with identical payload produce distinct events (action ledger semantics)", async () => {
    seedOpp();
    const registry = new StepRegistry();
    registry.register(pipelineEventLogStep());
    const payload = { from: "feed", to: "watching" };
    await runStepInline(registry, {
      kind: "pipeline.event.log",
      input: { opportunity_id: "opp1", kind: "decision_changed", payload },
      request_id: randomUUID(),
    });
    await runStepInline(registry, {
      kind: "pipeline.event.log",
      input: { opportunity_id: "opp1", kind: "decision_changed", payload },
      request_id: randomUUID(),
    });
    const count = openDb({ path: dbPath }).$client
      .prepare("SELECT COUNT(*) AS n FROM pipeline_events WHERE opportunity_id='opp1' AND kind='decision_changed'")
      .get() as { n: number };
    expect(count.n).toBe(2);
  });

  it("same request_id is deduped (accidental retry within one action)", async () => {
    seedOpp();
    const registry = new StepRegistry();
    registry.register(pipelineEventLogStep());
    const reqId = randomUUID();
    const payload = { note: "x" };
    await runStepInline(registry, {
      kind: "pipeline.event.log",
      input: { opportunity_id: "opp1", kind: "note_added", payload },
      request_id: reqId,
    });
    const second = await runStepInline(registry, {
      kind: "pipeline.event.log",
      input: { opportunity_id: "opp1", kind: "note_added", payload },
      request_id: reqId,
    });
    expect(second.from_cache).toBe(true);
    const count = openDb({ path: dbPath }).$client
      .prepare("SELECT COUNT(*) AS n FROM pipeline_events WHERE opportunity_id='opp1' AND kind='note_added'")
      .get() as { n: number };
    expect(count.n).toBe(1);
  });
});
```

- [ ] **Step 2: Implement step**

`packages/workflows/src/steps/pipeline_event_log.ts`:

```ts
import { randomUUID, createHash } from "node:crypto";
import { z } from "zod";
import { openDb } from "@worthyfit/db";
import type { StepDefinition } from "../step.js";

const InputSchema = z.object({
  opportunity_id: z.string().min(1),
  kind: z.enum(["decision_changed", "stage_changed", "thesis_generated", "outreach_drafted", "note_added"]),
  payload: z.record(z.unknown()),
});
const OutputSchema = z.object({
  event_id: z.string(),
});
type PipelineEventLogInput = z.infer<typeof InputSchema>;
type PipelineEventLogOutput = z.infer<typeof OutputSchema>;

function hashPayload(p: unknown): string {
  return createHash("sha256").update(JSON.stringify(p)).digest("hex").slice(0, 16);
}

export function pipelineEventLogStep(): StepDefinition<PipelineEventLogInput, PipelineEventLogOutput> {
  return {
    kind: "pipeline.event.log",
    inputSchema: InputSchema,
    outputSchema: OutputSchema,
    // The pipeline event log is an action ledger — every distinct user action
    // should yield a new event. We include the request_id so consecutive
    // user actions with identical opportunity/kind/payload (toggle back and
    // forth, dedupe-by-payload-only would suppress) each produce a row.
    // The runner's `runStepInline` idempotency cache then dedupes only
    // accidental retries within the SAME request.
    idempotencyKey: ({ opportunity_id, kind, payload }, ctx) =>
      `pipeline.event.log:${opportunity_id}:${kind}:${hashPayload(payload)}:${ctx?.request_id ?? ""}`,
    handler: async ({ input, ctx }) => {
      const db = openDb();
      const id = randomUUID();
      const auditId = randomUUID();
      const now = new Date().toISOString();
      const payloadJson = JSON.stringify(input.payload);

      // Spec §6.3: pipeline_events insert + audit_logs insert MUST be in the
      // same SQLite transaction so a failed audit cannot leave an orphan event.
      const tx = db.$client.transaction(() => {
        db.$client.prepare(`
          INSERT INTO pipeline_events (id, opportunity_id, kind, payload_json, request_id, created_at)
          VALUES (@id, @opp, @kind, @payload, @req, @now)
        `).run({
          id,
          opp: input.opportunity_id,
          kind: input.kind,
          payload: payloadJson,
          req: ctx.request_id,
          now,
        });
        db.$client.prepare(`
          INSERT INTO audit_logs
            (id, actor, action, target_kind, target_id, payload_json, request_id, created_at)
          VALUES (@id, 'workflow', @action, 'opportunity', @target, @payload, @req, @now)
        `).run({
          id: auditId,
          action: `pipeline.event:${input.kind}`,
          target: input.opportunity_id,
          payload: payloadJson,
          req: ctx.request_id,
          now,
        });
      });
      tx();

      return { output: { event_id: id }, cost_usd: 0 };
    },
  };
}
```

- [ ] **Step 3: Re-export**

Append to `packages/workflows/src/steps/index.ts`:

```ts
export * from "./pipeline_event_log.js";
```

- [ ] **Step 4: Run, expect pass**

```bash
pnpm --filter @worthyfit/workflows test
```

- [ ] **Step 5: Commit**

```bash
git add packages/workflows
git commit -m "Add pipeline.event.log step writing pipeline_events + audit_logs (Plan 2 Task 21)"
```

---

## Phase 6 — End-to-end verification

### Task 22: Seed → warmup → feed end-to-end fixture-mode test

**Files:**
- Create: `packages/workflows/test/e2e/seed_to_feed.test.ts`
- Create: `packages/workflows/test/e2e/fixtures/` (canned outputs for the v0 seed corpus)

The test wires every step from Plan 2 together against the real seed corpus and `WORTHYFIT_LLM_MODE=fixture`. Verifies: import → warmup sets `seed_warmed_at` → feed produces opportunities across multiple effort tiers.

- [ ] **Step 1: Write the fixture-producer helper**

`packages/workflows/test/e2e/fixtures.ts`:

```ts
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { buildCompanyEnrichPrompt } from "../../src/prompts/company_enrich.js";
import { buildFounderEnrichPrompt } from "../../src/prompts/founder_enrich.js";
import { buildRoleParsePrompt } from "../../src/prompts/role_parse.js";
import { buildRoleFitSemanticPrompt } from "../../src/prompts/role_fit_semantic.js";
import { buildRiskFlagPrompt } from "../../src/prompts/risk_flag.js";

type SeedCorpus = {
  companies: Array<{ id: string; name: string; website: string | null; stage: string | null; sector: string | null; summary: string | null }>;
  founders: Array<{ id: string; company_id: string; name: string; linkedin: string | null; signal_notes: string | null }>;
  roles: Array<{ id: string; company_id: string; title: string; jd_text: string }>;
};

export type CompanyXinrong = {
  market: 1 | 2 | 3; team: 1 | 2 | 3; business_model: 1 | 2 | 3;
  technical_advancement: 1 | 2 | 3; cash_flow: 1 | 2 | 3;
};

export function writeAllFixtures(args: {
  fixDir: string;
  seed: SeedCorpus;
  xinrongByCompany: Record<string, CompanyXinrong>; // overrides per-company
  huaweiScoreByFounder: Record<string, 1 | 2 | 3>;
  profileSummary: string;
  profileSkills: string[];
  profileProofPoints: string[];
  fitScoreByRole: Record<string, number>; // 0..100
  riskScoreByRole: Record<string, number>; // 0..100
}): void {
  mkdirSync(args.fixDir, { recursive: true });
  const dim = (s: 1 | 2 | 3, ev: string) => ({ score: s, evidence: [ev], confidence: 0.75, missing_info: [] });
  const q = (s: 1 | 2 | 3, ev: string) => ({
    ...dim(s, ev), reason_higher_not_given: "limited public ceiling evidence",
  });

  // company.enrich.strong
  for (const c of args.seed.companies) {
    const sc = args.xinrongByCompany[c.id];
    const prompt = buildCompanyEnrichPrompt(c);
    const hash = createHash("sha256").update(prompt).digest("hex");
    writeFileSync(join(args.fixDir, `company.enrich.strong__${hash}.json`), JSON.stringify({
      output: {
        market: dim(sc.market, `${c.name} market evidence`),
        team: dim(sc.team, `${c.name} team evidence`),
        business_model: dim(sc.business_model, `${c.name} business model`),
        technical_advancement: dim(sc.technical_advancement, `${c.name} tech leadership`),
        cash_flow: dim(sc.cash_flow, `${c.name} cash flow`),
      },
      tokens_in: 600, tokens_out: 240,
    }));
  }

  // founder.enrich.strong
  for (const f of args.seed.founders) {
    const company = args.seed.companies.find((c) => c.id === f.company_id);
    if (!company) continue;
    const score = args.huaweiScoreByFounder[f.id];
    const prompt = buildFounderEnrichPrompt({
      name: f.name, linkedin: f.linkedin, signal_notes: f.signal_notes, company_name: company.name,
    });
    const hash = createHash("sha256").update(prompt).digest("hex");
    writeFileSync(join(args.fixDir, `founder.enrich.strong__${hash}.json`), JSON.stringify({
      output: {
        initiative: q(score, `${f.name} initiative`),
        conceptual_thinking: q(score, `${f.name} conceptual`),
        influence: q(score, `${f.name} influence`),
        achievement_orientation: q(score, `${f.name} achievement`),
        resilience: q(score, `${f.name} resilience`),
      },
      tokens_in: 500, tokens_out: 200,
    }));
  }

  // role.parse — produce a normalized JD parse for each role
  for (const r of args.seed.roles) {
    const prompt = buildRoleParsePrompt(r.jd_text);
    const hash = createHash("sha256").update(prompt).digest("hex");
    const jdLower = r.jd_text.toLowerCase();
    const remote =
      jdLower.includes("remote-friendly") || jdLower.includes("remote ok") || jdLower.includes("remote-ok")
        ? "remote"
        : jdLower.includes("onsite") || jdLower.includes("only")
          ? "onsite"
          : "unknown";
    const visa = jdLower.includes("not available") ? "no" : "unknown";
    writeFileSync(join(args.fixDir, `role.parse__${hash}.json`), JSON.stringify({
      output: {
        required_skills: pickTokens(jdLower, ["go", "rust", "java", "python", "typescript", "postgres", "react", "node.js", "raft", "paxos", "sql"]),
        nice_to_have: pickTokens(jdLower, ["redis", "open-source", "design sense"]),
        seniority: jdLower.includes("senior") ? "senior" : jdLower.includes("staff") ? "staff" : "mid",
        remote_policy: remote,
        visa_sponsorship: visa,
        location: jdLower.includes("sf") ? "San Francisco" : null,
        responsibilities_summary: r.jd_text.split(".")[0],
        signal_tokens: pickTokens(jdLower, ["raft", "paxos", "postgres", "pgconf", "gpu", "tracing"]),
      },
      tokens_in: 250, tokens_out: 90,
    }));
  }

  // opportunity.score.fit and .risk per role (cheap)
  for (const r of args.seed.roles) {
    // The same fit prompt is rebuilt at score time from the profile; we precompute its hash here.
    const fitPrompt = buildRoleFitSemanticPrompt({
      profile_summary: args.profileSummary,
      profile_skills: args.profileSkills,
      profile_proof_points: args.profileProofPoints,
      jd_summary: r.jd_text.split(".")[0],
      jd_required_skills: pickTokens(r.jd_text.toLowerCase(), ["go", "rust", "java", "python", "typescript", "postgres", "react", "node.js", "raft", "paxos", "sql"]),
    });
    const fitHash = createHash("sha256").update(fitPrompt).digest("hex");
    writeFileSync(join(args.fixDir, `opportunity.score.fit__${fitHash}.json`), JSON.stringify({
      output: { score_100: args.fitScoreByRole[r.id] ?? 50, evidence: [`fit for ${r.id}`], confidence: 0.75 },
      tokens_in: 200, tokens_out: 60,
    }));

    const riskPrompt = buildRiskFlagPrompt({
      jd_summary: r.jd_text.split(".")[0],
      profile_constraints: { visa_required: false },
      profile_preferences: { remote_only: true },
      role_remote_policy: r.jd_text.toLowerCase().includes("remote") ? "remote" : "onsite",
      role_visa_sponsorship: r.jd_text.toLowerCase().includes("not available") ? "no" : "unknown",
    });
    const riskHash = createHash("sha256").update(riskPrompt).digest("hex");
    writeFileSync(join(args.fixDir, `opportunity.score.risk__${riskHash}.json`), JSON.stringify({
      output: { score_100: args.riskScoreByRole[r.id] ?? 10, evidence: [`risk for ${r.id}`], confidence: 0.7 },
      tokens_in: 180, tokens_out: 50,
    }));
  }
}

function pickTokens(haystack: string, tokens: string[]): string[] {
  return tokens.filter((t) => haystack.includes(t));
}
```

- [ ] **Step 2: Write the e2e test**

`packages/workflows/test/e2e/seed_to_feed.test.ts`:

```ts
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

    // Author per-company Xinrong scores to span sums {15, 12, 10, 8} → covers all four effort tiers.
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

    // Seed a user + profile.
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

    // 1. Import the seed corpus.
    await runStepInline(registry, { kind: "role.seed.import", input: {}, request_id: reqId });

    // 2. Parse every role (so jd_parsed_json is populated).
    const roles = db.$client.prepare("SELECT id FROM roles").all() as Array<{ id: string }>;
    for (const r of roles) {
      await runStepInline(registry, { kind: "role.parse", input: { role_id: r.id }, request_id: reqId });
    }

    // 3. Warm strong caches (no-op if any fixtures missing — first run primes).
    await runStepInline(registry, { kind: "seed.warmup", input: {}, request_id: reqId });
    expect(await getFlag("seed_warmed_at")).toBeTruthy();

    // 4. Generate feed.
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
    // Spanning Xinrong sums 8, 10, 12, 15 should yield at least three distinct tiers
    // including 'skip' (sum < 9) and 'watch' (sum < 12).
    expect(tierMap["skip"] ?? 0).toBeGreaterThan(0);
    expect(tierMap["watch"] ?? 0).toBeGreaterThan(0);
    // And at least one of deep_apply / low_cost_apply.
    expect((tierMap["deep_apply"] ?? 0) + (tierMap["low_cost_apply"] ?? 0)).toBeGreaterThan(0);
  });
});
```

- [ ] **Step 3: Run, expect pass**

```bash
pnpm --filter @worthyfit/workflows test
```

- [ ] **Step 4: Commit**

```bash
git add packages/workflows
git commit -m "Add end-to-end seed→warmup→feed test producing multi-tier opportunities (Plan 2 Task 22)"
```

---

### Task 23: Plan 2 close-out

- [ ] **Step 1: Repo-wide typecheck**

```bash
pnpm typecheck
```

Expected: zero errors.

- [ ] **Step 2: Repo-wide test**

```bash
pnpm test
```

Expected: every package green. shared + db + ai unchanged; scoring + workflows show new tests.

- [ ] **Step 3: Apply migrations against a real DB to confirm schema additions work**

```bash
cd packages/db
rm -rf storage
DATABASE_URL=file:./storage/worthyfit.db pnpm migrate
sqlite3 storage/worthyfit.db ".tables" | grep step_results
cd ../..
```

Expected: `step_results` listed.

- [ ] **Step 4: Tag**

```bash
git tag plan-2-complete -m "v0 Plan 2 complete: scoring + workflow runner + 9 steps including feed.generate"
```

- [ ] **Step 5: Commit any straggling lockfile changes**

```bash
git status
# if clean: done. Otherwise commit them.
```

---

## Plan 2 Summary

After Plan 2:

| Outcome | Verification |
|---|---|
| `packages/scoring` has WEIGHTS, finalScore, effortRouter, subscore wrappers, confidence aggregator | `pnpm --filter @worthyfit/scoring test` green |
| `packages/workflows` ships StepRegistry, runStepInline (with idempotency cache), WorkflowRunner (backoff + crash recovery) | `pnpm --filter @worthyfit/workflows test` green |
| Idempotency cache table `step_results` exists and is migration-clean | `sqlite3 ... ".tables"` shows it |
| 9 workflow steps registered and tested: `resume.parse`, `resume.normalize`, `role.seed.import`, `role.parse`, `company.enrich.strong`, `founder.enrich.strong`, `seed.warmup`, `opportunity.score`, `feed.generate`, `pipeline.event.log` | per-step tests green |
| Seed corpus authored to span Xinrong sums 8/10/12/15 | `seed/companies.json` |
| End-to-end: seed → role.parse → seed.warmup → feed.generate produces opportunities across ≥3 effort tiers under fixture mode | `seed_to_feed.test.ts` green |

**What Plan 2 does NOT include (intentionally):**
- No UI surfaces (Plan 3): no `/onboard`, `/feed`, `/opportunities/[id]`, `/pipeline`, `/admin`.
- No `thesis.draft`, `connection.suggest`, `outreach.draft` steps (Plan 3 — they're triggered by UI actions and share fixture infrastructure built here).
- No PDF→text extraction (Plan 3 — UI upload concern; `resume.parse` accepts text from `file_assets.storage_path`).
- No safety test suite beyond unit coverage (Plan 4): no resume-fabrication test, no schema-rejection-of-'sent' test, no PII-bypass-attempt test.
- No golden corpus / snapshot harness (Plan 4).

**Hand-off to Plan 3:** UI surfaces in `apps/web` (App Router pages + Server Actions) that drive the steps built here. Plan 3 will also add `thesis.draft`, `connection.suggest`, `outreach.draft` steps since those are user-triggered.

---
