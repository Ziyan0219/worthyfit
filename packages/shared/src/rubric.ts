import { z } from "zod";

export const RUBRIC_VERSION = "v0.1.0" as const;

const Score123 = z.union([z.literal(1), z.literal(2), z.literal(3)]);

export const EvidenceSourceType = z.enum([
  "fixture",
  "seed",
  "user",
  "public_url",
  "verified_public",
  "model_inference",
  "missing",
]);
export type EvidenceSourceType = z.infer<typeof EvidenceSourceType>;

export const EvidenceStrength = z.enum(["none", "weak", "medium", "strong", "verified"]);
export type EvidenceStrength = z.infer<typeof EvidenceStrength>;

export const EvidenceSpecificity = z.enum([
  "generic",
  "company_specific",
  "founder_specific",
  "role_specific",
]);
export type EvidenceSpecificity = z.infer<typeof EvidenceSpecificity>;

export const EvidenceQuality = z.object({
  source_type: EvidenceSourceType,
  strength: EvidenceStrength,
  specificity: EvidenceSpecificity,
  citation_url: z.string().url().nullable(),
  notes: z.string().min(1),
});
export type EvidenceQuality = z.infer<typeof EvidenceQuality>;

const LegacyEvidenceQuality: EvidenceQuality = {
  source_type: "seed",
  strength: "medium",
  specificity: "generic",
  citation_url: null,
  notes: "legacy v0 evidence; treated as seed/demo until upgraded",
};

const XinrongDimensionScoreBase = z.object({
  score: Score123,
  effective_score: Score123.optional(),
  evidence: z.array(z.string().min(1)),
  confidence: z.number().min(0).max(1),
  missing_info: z.array(z.string()),
  evidence_quality: EvidenceQuality.optional(),
  cap_reason: z.string().min(1).nullable().optional(),
  why_not_higher: z.string().min(1).optional(),
  why_not_lower: z.string().min(1).optional(),
});

export const XinrongDimensionScore = XinrongDimensionScoreBase.transform((d) => ({
  ...d,
  effective_score: d.effective_score ?? d.score,
  evidence_quality: d.evidence_quality ?? LegacyEvidenceQuality,
  cap_reason: d.cap_reason ?? null,
  why_not_higher: d.why_not_higher ?? "No stronger evidence has been attached yet.",
  why_not_lower: d.why_not_lower ?? "Existing evidence supports the current score.",
}));
export type XinrongDimensionScore = z.infer<typeof XinrongDimensionScore>;

export const XinrongRubric = z.object({
  market: XinrongDimensionScore,
  team: XinrongDimensionScore,
  business_model: XinrongDimensionScore,
  technical_advancement: XinrongDimensionScore,
  cash_flow: XinrongDimensionScore,
});
export type XinrongRubric = z.infer<typeof XinrongRubric>;

export function xinrongSum(r: XinrongRubric): number {
  return (
    r.market.score +
    r.team.score +
    r.business_model.score +
    r.technical_advancement.score +
    r.cash_flow.score
  );
}

/** Normalize Xinrong 5..15 sum to 0..100, monotonic. */
export function xinrongNormalized(r: XinrongRubric): number {
  return ((xinrongSum(r) - 5) / 10) * 100;
}

const HuaweiQualityScoreBase = z.object({
  score: Score123,
  effective_score: Score123.optional(),
  evidence: z.array(z.string().min(1)),
  confidence: z.number().min(0).max(1),
  missing_info: z.array(z.string()),
  reason_higher_not_given: z.string().min(1),
  evidence_quality: EvidenceQuality.optional(),
  cap_reason: z.string().min(1).nullable().optional(),
  why_not_higher: z.string().min(1).optional(),
  why_not_lower: z.string().min(1).optional(),
});

export const HuaweiQualityScore = HuaweiQualityScoreBase.transform((d) => ({
  ...d,
  effective_score: d.effective_score ?? d.score,
  evidence_quality: d.evidence_quality ?? LegacyEvidenceQuality,
  cap_reason: d.cap_reason ?? null,
  why_not_higher: d.why_not_higher ?? d.reason_higher_not_given,
  why_not_lower: d.why_not_lower ?? "Existing evidence supports the current score.",
}));
export type HuaweiQualityScore = z.infer<typeof HuaweiQualityScore>;

export const HuaweiRubric = z.object({
  initiative: HuaweiQualityScore,
  conceptual_thinking: HuaweiQualityScore,
  influence: HuaweiQualityScore,
  achievement_orientation: HuaweiQualityScore,
  resilience: HuaweiQualityScore,
});
export type HuaweiRubric = z.infer<typeof HuaweiRubric>;

export function huaweiSum(r: HuaweiRubric): number {
  return (
    r.initiative.score +
    r.conceptual_thinking.score +
    r.influence.score +
    r.achievement_orientation.score +
    r.resilience.score
  );
}

export function huaweiNormalized(r: HuaweiRubric): number {
  return ((huaweiSum(r) - 5) / 10) * 100;
}
