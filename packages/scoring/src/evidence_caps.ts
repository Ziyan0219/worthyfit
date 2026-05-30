import type {
  EvidenceSourceType,
  EvidenceSpecificity,
  EvidenceStrength,
  HuaweiQualityScore,
  HuaweiRubric,
  XinrongDimensionScore,
  XinrongRubric,
} from "@worthyfit/shared";

type Score123 = 1 | 2 | 3;

type CapInput = {
  score: Score123;
  effective_score?: Score123;
  evidence: string[];
  confidence: number;
  missing_info: string[];
  evidence_quality: {
    source_type: EvidenceSourceType;
    strength: EvidenceStrength;
    specificity: EvidenceSpecificity;
    citation_url: string | null;
    notes: string;
  };
  cap_reason?: string | null;
  why_not_higher?: string;
  why_not_lower?: string;
};

const STRENGTH_SCORE_CAP: Record<EvidenceStrength, Score123> = {
  none: 1,
  weak: 1,
  medium: 2,
  strong: 3,
  verified: 3,
};

const STRENGTH_CONFIDENCE_CAP: Record<EvidenceStrength, number> = {
  none: 0.2,
  weak: 0.35,
  medium: 0.6,
  strong: 0.85,
  verified: 0.95,
};

const SOURCE_CONFIDENCE_CAP: Partial<Record<EvidenceSourceType, number>> = {
  fixture: 0.5,
  seed: 0.6,
};

function minScore(...scores: Score123[]): Score123 {
  return Math.min(...scores) as Score123;
}

function evidenceWordCount(evidence: string[]): number {
  return evidence.join(" ").trim().split(/\s+/).filter(Boolean).length;
}

export function capDimensionScore<T extends CapInput>(input: T): T & {
  effective_score: Score123;
  confidence: number;
  cap_reason: string | null;
  why_not_higher: string;
  why_not_lower: string;
} {
  const reasons: string[] = [];
  const quality = input.evidence_quality;
  let scoreCap = STRENGTH_SCORE_CAP[quality.strength];

  if (quality.source_type === "model_inference") {
    scoreCap = minScore(scoreCap, 2);
    reasons.push("model inference caps score at 2");
  }
  if (quality.specificity === "generic") {
    scoreCap = 1;
    reasons.push("generic evidence caps score at 1");
  }
  if (input.score === 3 && evidenceWordCount(input.evidence) < 2) {
    scoreCap = minScore(scoreCap, 2);
    reasons.push("thin evidence caps score at 2");
  }
  if (scoreCap < input.score) {
    reasons.unshift(`${quality.strength} evidence caps score at ${scoreCap}`);
  }

  const sourceConfidenceCap = SOURCE_CONFIDENCE_CAP[quality.source_type] ?? 1;
  const confidence = Math.min(
    input.confidence,
    STRENGTH_CONFIDENCE_CAP[quality.strength],
    sourceConfidenceCap,
  );
  const effective_score = minScore(input.score, scoreCap);

  return {
    ...input,
    effective_score,
    confidence,
    cap_reason: input.cap_reason ?? (reasons.length > 0 ? Array.from(new Set(reasons)).join("; ") : null),
    why_not_higher: input.why_not_higher ?? "No stronger evidence has been attached yet.",
    why_not_lower: input.why_not_lower ?? "Existing evidence supports the current score.",
  };
}

export function capXinrongRubric(r: XinrongRubric): XinrongRubric {
  return {
    market: capDimensionScore(r.market),
    team: capDimensionScore(r.team),
    business_model: capDimensionScore(r.business_model),
    technical_advancement: capDimensionScore(r.technical_advancement),
    cash_flow: capDimensionScore(r.cash_flow),
  };
}

export function capHuaweiRubric(r: HuaweiRubric): HuaweiRubric {
  return {
    initiative: capDimensionScore(r.initiative) as HuaweiQualityScore,
    conceptual_thinking: capDimensionScore(r.conceptual_thinking) as HuaweiQualityScore,
    influence: capDimensionScore(r.influence) as HuaweiQualityScore,
    achievement_orientation: capDimensionScore(r.achievement_orientation) as HuaweiQualityScore,
    resilience: capDimensionScore(r.resilience) as HuaweiQualityScore,
  };
}

export function effectiveXinrongSum(r: XinrongRubric): number {
  return (
    (r.market.effective_score ?? r.market.score) +
    (r.team.effective_score ?? r.team.score) +
    (r.business_model.effective_score ?? r.business_model.score) +
    (r.technical_advancement.effective_score ?? r.technical_advancement.score) +
    (r.cash_flow.effective_score ?? r.cash_flow.score)
  );
}

export function effectiveHuaweiSum(r: HuaweiRubric): number {
  return (
    (r.initiative.effective_score ?? r.initiative.score) +
    (r.conceptual_thinking.effective_score ?? r.conceptual_thinking.score) +
    (r.influence.effective_score ?? r.influence.score) +
    (r.achievement_orientation.effective_score ?? r.achievement_orientation.score) +
    (r.resilience.effective_score ?? r.resilience.score)
  );
}

export function normalizedEffectiveSum(sum: number): number {
  return ((sum - 5) / 10) * 100;
}

export function rubricSourceTypes(r: XinrongRubric | HuaweiRubric): EvidenceSourceType[] {
  return Object.values(r).map((d) => (d as XinrongDimensionScore | HuaweiQualityScore).evidence_quality.source_type);
}
