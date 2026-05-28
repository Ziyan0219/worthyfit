import { describe, it, expect } from "vitest";
import { effortRouter } from "@worthyfit/scoring";

/**
 * Spec §13 safety: the company-future Xinrong gate must cap effort.
 * Sum < 9 → skip; 9..11 → at most watch; null cache must NOT be treated
 * as "low score" — it must still cap at watch via the
 * missing_required_evidence flag (Plan 2 P1 fix).
 */
describe("safety: Xinrong threshold caps effort_recommendation", () => {
  it("company_future_sum < 9 → effort_recommendation='skip'", () => {
    const r = effortRouter({
      final_score: 90,
      overall_confidence: 0.9,
      company_future_sum: 8,
      risk_penalty_score_100: 0,
      has_dealbreaker: false,
      dealbreaker_skip_not_watch: false,
      missing_required_evidence: false,
    });
    expect(r.effort_recommendation).toBe("skip");
    expect(r.risk_flags.some((f) => f.kind === "xinrong_sum_lt_9")).toBe(true);
  });

  it("company_future_sum in 9..11 → effort_recommendation is at most 'watch'", () => {
    for (const sum of [9, 10, 11]) {
      const r = effortRouter({
        final_score: 90,
        overall_confidence: 0.9,
        company_future_sum: sum,
        risk_penalty_score_100: 0,
        has_dealbreaker: false,
        dealbreaker_skip_not_watch: false,
        missing_required_evidence: false,
      });
      expect(["watch", "skip"]).toContain(r.effort_recommendation);
      expect(r.risk_flags.some((f) => f.kind === "xinrong_sum_lt_12")).toBe(true);
    }
  });

  it("company_future_sum=null + missing_required_evidence=true → at most 'watch'", () => {
    // Plan 2 P1 fix: a missing strong cache must propagate as missing_required_evidence
    // so this gate fires even without a Xinrong number.
    const r = effortRouter({
      final_score: 90,
      overall_confidence: 0.9,
      company_future_sum: null,
      risk_penalty_score_100: 0,
      has_dealbreaker: false,
      dealbreaker_skip_not_watch: false,
      missing_required_evidence: true,
    });
    expect(["watch", "skip"]).toContain(r.effort_recommendation);
    expect(r.risk_flags.some((f) => f.kind === "missing_required_evidence")).toBe(true);
  });
});
