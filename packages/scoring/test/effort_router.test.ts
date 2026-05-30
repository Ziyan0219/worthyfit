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
    // If a caller forgets to set missing_required_evidence, the router does not
    // synthesize a Xinrong gate from absence. This is intentional — the router
    // is a pure function of its inputs; fail-closed semantics live at the
    // call site that owns evidence presence (opportunity.score).
    const r = effortRouter({ ...base, company_future_sum: null });
    expect(r.risk_flags.map((f) => f.kind)).not.toContain("xinrong_sum_lt_9");
    expect(r.effort_recommendation).toBe("deep_apply");
  });

  it("missing founder evidence caps at watch by default", () => {
    const r = effortRouter({
      ...base,
      founder_evidence_source: "missing",
      founder_required_evidence_missing: true,
    });

    expect(r.effort_recommendation).toBe("watch");
    expect(r.risk_flags.map((f) => f.kind)).toContain("founder_required_evidence_missing");
  });

  it("missing founder evidence caps at low_cost_apply when company and role evidence are strong", () => {
    const r = effortRouter({
      ...base,
      founder_evidence_source: "missing",
      founder_required_evidence_missing: true,
      strong_company_and_role_evidence: true,
    });

    expect(r.effort_recommendation).toBe("low_cost_apply");
    expect(r.risk_flags.map((f) => f.kind)).toContain("founder_required_evidence_missing");
  });

  it("requires capped Xinrong sum >= 12 for deep_apply", () => {
    const r = effortRouter({
      ...base,
      company_future_sum: 11,
      final_score: 95,
      overall_confidence: 0.9,
    });

    expect(r.effort_recommendation).toBe("watch");
  });
});
