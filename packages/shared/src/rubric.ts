import { z } from "zod";

export const RUBRIC_VERSION = "v0.1.0" as const;

const Score123 = z.union([z.literal(1), z.literal(2), z.literal(3)]);

export const XinrongDimensionScore = z.object({
  score: Score123,
  evidence: z.array(z.string().min(1)),
  confidence: z.number().min(0).max(1),
  missing_info: z.array(z.string()),
});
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

export const HuaweiQualityScore = z.object({
  score: Score123,
  evidence: z.array(z.string().min(1)),
  confidence: z.number().min(0).max(1),
  missing_info: z.array(z.string()),
  reason_higher_not_given: z.string().min(1),
});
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
