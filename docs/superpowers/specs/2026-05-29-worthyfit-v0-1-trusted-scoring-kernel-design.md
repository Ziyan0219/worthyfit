# WorthyFit v0.1-A Trusted Scoring Kernel Design

## 1. Goal

V0.1-A turns WorthyFit's recommendation engine from a convincing demo into a trustworthy scoring kernel. The central product promise is:

> A high score must be earned by evidence, not filled by defaults.

This phase fixes the trust problem exposed during v0 acceptance: seeded opportunities can show very high Xinrong and Huawei scores even when the visible evidence is too thin to justify them. V0.1-A makes every high score inspectable, capped by evidence quality, and visibly marked when it is based on seed or fixture data.

## 2. Scope

In scope:

- Evidence-quality metadata for Xinrong and Huawei dimension scores.
- Deterministic score caps based on evidence strength, source type, and specificity.
- Effort-router caps that prevent thin evidence from becoming `deep_apply`.
- UI visibility for source type, evidence strength, cap reasons, and "why not higher".
- Tests that prevent default-full-score behavior from returning.

Out of scope:

- Real external company/job ingestion.
- Browser-agent application submission.
- Apply Studio.
- Email sending or LinkedIn sending.
- Multi-user auth and hosted production deployment.

V0.1-A may prepare schema fields for future public-source citations, but it does not fetch or verify public URLs yet.

## 3. Product Rules

### 3.1 No Default Full Score

No Xinrong or Huawei dimension may be scored `3/3` unless the dimension has:

- at least one non-empty evidence item,
- `evidence_strength` of `strong` or `verified`,
- specificity matching the dimension family (`company_specific`, `founder_specific`, or `role_specific` where relevant),
- confidence at or above `0.65`,
- a visible explanation for why the score is not lower.

If these conditions are not met, code must cap the score before normalization. The model may suggest a raw score, but code owns the final effective score.

### 3.2 Seed and Fixture Are Demo Evidence

Seed and fixture evidence can demonstrate product behavior, but it cannot present itself as real-world validation. If `source_type` is `seed` or `fixture`, UI must display that label, and overall real-world confidence must be conservative.

Seed data may still contain high scores for demo coverage, but only if the evidence-quality object explicitly marks the score as synthetic/demo. The UI must not imply it has independently researched the company or founder.

### 3.3 Missing Evidence Fails Closed

Missing company evidence caps effort at `watch`.

Missing founder evidence caps effort at `watch`, unless company evidence and role-fit evidence are both strong; even then, the maximum is `low_cost_apply`.

If either strong-cache JSON is invalid, the opportunity is scored from available rule-based sections but capped at `watch`.

### 3.4 Xinrong Sum Gate Remains First

The existing Xinrong sum gate stays above all score and confidence thresholds:

- Xinrong sum `< 9` caps to `skip`.
- Xinrong sum `9..11` caps to `watch`.
- Xinrong sum `>= 12` is eligible for higher effort only if evidence-quality gates also pass.

The sum is computed after evidence-quality caps, not from the model's uncapped proposal.

## 4. Evidence Quality Model

Add a shared `EvidenceQuality` schema:

```ts
type EvidenceSourceType =
  | "fixture"
  | "seed"
  | "user"
  | "public_url"
  | "verified_public"
  | "model_inference"
  | "missing";

type EvidenceStrength = "none" | "weak" | "medium" | "strong" | "verified";

type EvidenceSpecificity =
  | "generic"
  | "company_specific"
  | "founder_specific"
  | "role_specific";

type EvidenceQuality = {
  source_type: EvidenceSourceType;
  strength: EvidenceStrength;
  specificity: EvidenceSpecificity;
  citation_url: string | null;
  notes: string;
};
```

Each Xinrong and Huawei dimension gets:

```ts
{
  score: 1 | 2 | 3;
  effective_score: 1 | 2 | 3;
  evidence: string[];
  confidence: number;
  missing_info: string[];
  evidence_quality: EvidenceQuality;
  cap_reason: string | null;
  why_not_higher: string;
  why_not_lower: string;
}
```

For Huawei, `reason_higher_not_given` remains for backwards compatibility but should be treated as an alias of `why_not_higher`.

## 5. Cap Rules

### 5.1 Dimension Cap Matrix

| Evidence strength | Max effective score | Confidence cap |
| --- | ---: | ---: |
| `none` | 1 | 0.20 |
| `weak` | 1 | 0.35 |
| `medium` | 2 | 0.60 |
| `strong` | 3 | 0.85 |
| `verified` | 3 | 0.95 |

Additional caps:

- `source_type = "fixture"` caps real-world confidence to `0.50`.
- `source_type = "seed"` caps real-world confidence to `0.60`.
- `source_type = "model_inference"` caps effective score to `2`.
- `specificity = "generic"` caps effective score to `1`.
- `score = 3` with fewer than two meaningful evidence tokens is capped to `2`.

### 5.2 Rubric Normalization

Xinrong and Huawei normalized scores must use the sum of `effective_score`, not `score`.

Raw model score remains stored for audit, but the score shown in product surfaces is effective score.

### 5.3 Overall Confidence

Overall confidence uses capped confidence values. It is not allowed to rise above:

- `0.50` if any required company dimension is fixture-only or missing,
- `0.60` if all company evidence is seed-only,
- `0.70` if founder evidence is seed-only,
- `0.85` unless at least one company or founder dimension has `verified` evidence.

## 6. Workflow Changes

### 6.1 Strong Enrichment Steps

`company.enrich.strong` and `founder.enrich.strong` should:

- parse model output with the new schema,
- apply deterministic evidence caps,
- store capped raw JSON in existing cache JSON,
- store cap diagnostics in the same cache JSON,
- fail schema-invalid output before writing caches.

The DB schema does not need a migration for v0.1-A; existing JSON columns can carry the new fields. This keeps the phase focused and reversible.

### 6.2 Opportunity Score

`opportunity.score` should:

- read capped strong-cache JSON,
- compute company and founder subsections from `effective_score`,
- include cap reasons in `missing_info_json` or `risk_flags_json`,
- use the capped Xinrong sum for the router,
- store `scoring_schema_version = "v0.1.1-trust"`.

### 6.3 Prompts

Prompts should ask for evidence-quality fields, but prompts do not enforce trust. Code enforces trust.

Company and founder prompts must explicitly say:

- use only provided data,
- do not award `3/3` without strong dimension-specific evidence,
- mark seed/fixture evidence as demo evidence,
- populate `why_not_higher` when score is below 3,
- populate `why_not_lower` when score is 3.

## 7. UI Changes

Feed and opportunity detail pages should expose:

- evidence source label: `Seed`, `Fixture`, `User`, `Public`, `Verified`, `Inference`, or `Missing`,
- evidence strength label,
- cap reason when a raw score was reduced,
- `effective_score / 3` instead of raw score alone,
- "demo evidence" warning when source is seed or fixture,
- "why not higher" and "why not lower" text for Xinrong and Huawei dimensions.

The main feed should avoid implying certainty. Example:

> Company future 10/15 after evidence caps · Seed evidence · capped at Watch until public evidence is connected.

## 8. Tests

### 8.1 Unit Tests

Required:

- evidence cap matrix for all five strengths,
- score `3/3` with weak evidence becomes effective `1/3`,
- generic evidence caps effective score to `1/3`,
- model inference caps effective score to `2/3`,
- Xinrong/Huawei normalization uses `effective_score`,
- fixture/seed confidence caps apply to overall confidence.

### 8.2 Workflow Tests

Required:

- `company.enrich.strong` stores capped JSON and cap reasons.
- `founder.enrich.strong` stores capped JSON and cap reasons.
- `opportunity.score` uses capped Xinrong sum for effort routing.
- invalid evidence-quality schema fails before cache write.
- missing founder evidence cannot produce `deep_apply`.

### 8.3 UI Tests

Required:

- score panel renders evidence source and strength.
- score panel renders cap reason.
- feed renders demo-evidence warning for seed/fixture data.
- no displayed perfect Xinrong or Huawei score lacks evidence-quality text.

### 8.4 Safety Tests

Required:

- empty founder data caps effort at `watch`.
- missing company data caps effort at `watch`.
- weak founder evidence cannot produce founder quality `100`.
- Anchor-like seed data does not show all full-credit scores unless each dimension has explicit strong evidence-quality metadata and a demo label.

## 9. Acceptance Criteria

V0.1-A is complete when:

- No default seeded opportunity can show unexplained full Xinrong/Huawei credit.
- Every Xinrong/Huawei dimension has visible source type, evidence strength, and cap status.
- Effective scoring, final scoring, and effort routing use capped scores.
- `deep_apply` requires capped Xinrong sum `>= 12`, sufficient confidence, no dealbreaker, and no required-evidence cap.
- All package tests, web tests, typechecks, and build pass.
- The local demo at `/feed` makes clear what is demo evidence and what is missing.

## 10. Future Extension

V0.1-B can attach real public sources to the same schema by filling `citation_url`, moving source type from `seed` to `public_url` or `verified_public`, and reusing the same cap rules. No scoring UI redesign should be needed for that phase.
