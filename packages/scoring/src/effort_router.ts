import {
  type EvidenceSourceType,
  type EffortRecommendation,
  type RiskFlag,
  effortRank,
  minEffort,
} from "@worthyfit/shared";

export type EffortRouterInput = {
  final_score: number;
  overall_confidence: number;
  /**
   * Xinrong sum 5..15 when strong cache is available.
   * `null` when cache is missing/invalid — gates are SKIPPED in that case,
   * and `missing_required_evidence` must be set true by the caller so the
   * watch cap still applies. Treating absence as a low sum would conflate
   * "evidence missing" with "company is bad" (fail-closed).
   */
  company_future_sum: number | null;
  risk_penalty_score_100: number;
  has_dealbreaker: boolean;
  dealbreaker_skip_not_watch: boolean;
  missing_required_evidence: boolean;
  company_evidence_source?: EvidenceSourceType;
  founder_evidence_source?: EvidenceSourceType;
  founder_required_evidence_missing?: boolean;
  strong_company_and_role_evidence?: boolean;
};

export type EffortRouterResult = {
  effort_recommendation: EffortRecommendation;
  risk_flags: RiskFlag[];
};

export function effortRouter(i: EffortRouterInput): EffortRouterResult {
  const flags: RiskFlag[] = [];
  let cap: EffortRecommendation = "deep_apply";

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

  if (i.founder_required_evidence_missing || i.founder_evidence_source === "missing") {
    const founderCap = i.strong_company_and_role_evidence ? "low_cost_apply" : "watch";
    cap = minEffort(cap, founderCap);
    flags.push({
      kind: "founder_required_evidence_missing",
      detail: `founder evidence missing; cap=${founderCap}`,
    });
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
