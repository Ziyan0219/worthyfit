import {
  type XinrongRubric,
  type HuaweiRubric,
  type OpportunityScoreSubsection,
} from "@worthyfit/shared";
import {
  effectiveHuaweiSum,
  effectiveXinrongSum,
  normalizedEffectiveSum,
} from "./evidence_caps.js";

function mean(xs: number[]): number {
  if (xs.length === 0) return 0;
  return xs.reduce((a, b) => a + b, 0) / xs.length;
}

export function companyFutureSubsection(r: XinrongRubric): OpportunityScoreSubsection {
  const dims = [r.market, r.team, r.business_model, r.technical_advancement, r.cash_flow];
  return {
    score_100: normalizedEffectiveSum(effectiveXinrongSum(r)),
    evidence: dims.flatMap((d) => d.evidence),
    confidence: mean(dims.map((d) => d.confidence)),
    missing_info: dims.flatMap((d) => d.missing_info),
  };
}

export function founderQualitySubsection(r: HuaweiRubric): OpportunityScoreSubsection {
  const dims = [r.initiative, r.conceptual_thinking, r.influence, r.achievement_orientation, r.resilience];
  return {
    score_100: normalizedEffectiveSum(effectiveHuaweiSum(r)),
    evidence: dims.flatMap((d) => d.evidence),
    confidence: mean(dims.map((d) => d.confidence)),
    missing_info: dims.flatMap((d) => d.missing_info),
  };
}
