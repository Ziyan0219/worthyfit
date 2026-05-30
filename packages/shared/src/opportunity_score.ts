import { z } from "zod";
import { XinrongRubric, HuaweiRubric } from "./rubric.js";
import { EffortRecommendation } from "./enums.js";

export const OpportunityScoreSubsection = z.object({
  score_100: z.number().min(0).max(100),
  evidence: z.array(z.string()),
  confidence: z.number().min(0).max(1),
  missing_info: z.array(z.string()),
});
export type OpportunityScoreSubsection = z.infer<typeof OpportunityScoreSubsection>;

export const RiskFlag = z.object({
  kind: z.enum([
    "xinrong_sum_lt_9",
    "xinrong_sum_lt_12",
    "missing_required_evidence",
    "risk_penalty_severe",
    "risk_penalty_high",
    "low_overall_confidence",
    "dealbreaker",
    "ai_failure",
    "founder_required_evidence_missing",
  ]),
  detail: z.string(),
});
export type RiskFlag = z.infer<typeof RiskFlag>;

export const OpportunityScoreRow = z.object({
  rubric_version: z.string(),
  scoring_schema_version: z.string(),
  prompt_version: z.string(),

  company_future_raw: XinrongRubric.nullable(),
  company_future_score_100: z.number().min(0).max(100).nullable(),
  founder_quality_raw: HuaweiRubric.nullable(),
  founder_quality_score_100: z.number().min(0).max(100).nullable(),

  role_fit: OpportunityScoreSubsection,
  user_differentiation: OpportunityScoreSubsection,
  application_leverage: OpportunityScoreSubsection,
  risk_penalty: OpportunityScoreSubsection,

  overall_confidence: z.number().min(0).max(1),
  missing_info: z.array(z.string()),
  risk_flags: z.array(RiskFlag),

  final_score: z.number(),
  effort_recommendation: EffortRecommendation,

  cheap_model: z.string(),
  strong_model: z.string(),
  total_cost_usd: z.number().nonnegative(),
});
export type OpportunityScoreRow = z.infer<typeof OpportunityScoreRow>;
