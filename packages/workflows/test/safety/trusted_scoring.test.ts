import { describe, expect, it } from "vitest";
import { effortRouter } from "@worthyfit/scoring";

describe("trusted scoring safety", () => {
  it("missing founder evidence cannot produce deep_apply", () => {
    const routed = effortRouter({
      final_score: 95,
      overall_confidence: 0.9,
      company_future_sum: 15,
      risk_penalty_score_100: 0,
      has_dealbreaker: false,
      dealbreaker_skip_not_watch: true,
      missing_required_evidence: false,
      founder_evidence_source: "missing",
      founder_required_evidence_missing: true,
    });

    expect(routed.effort_recommendation).toBe("watch");
    expect(routed.risk_flags.map((f) => f.kind)).toContain("founder_required_evidence_missing");
  });
});
