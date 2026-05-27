import {
  type EffortRecommendation,
  type RiskFlag,
  effortRank,
  minEffort,
} from "@worthyfit/shared";

export type EffortRouterInput = {
  final_score: number;
  overall_confidence: number;
  company_future_sum: number;
  risk_penalty_score_100: number;
  has_dealbreaker: boolean;
  dealbreaker_skip_not_watch: boolean;
  missing_required_evidence: boolean;
};

export type EffortRouterResult = {
  effort_recommendation: EffortRecommendation;
  risk_flags: RiskFlag[];
};

export function effortRouter(i: EffortRouterInput): EffortRouterResult {
  const flags: RiskFlag[] = [];
  let cap: EffortRecommendation = "deep_apply";

  if (i.company_future_sum < 9) {
    cap = minEffort(cap, "skip");
    flags.push({ kind: "xinrong_sum_lt_9", detail: `company_future_sum=${i.company_future_sum} below 9` });
  } else if (i.company_future_sum < 12) {
    cap = minEffort(cap, "watch");
    flags.push({ kind: "xinrong_sum_lt_12", detail: `company_future_sum=${i.company_future_sum} below 12` });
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

  const chosen: EffortRecommendation =
    effortRank(raw) < effortRank(cap) ? raw : cap;

  return { effort_recommendation: chosen, risk_flags: flags };
}
