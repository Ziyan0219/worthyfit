import { describe, expect, it } from "vitest";
import {
  capDimensionScore,
  capHuaweiRubric,
  capXinrongRubric,
  effectiveHuaweiSum,
  effectiveXinrongSum,
} from "../src/evidence_caps.js";

const base = {
  score: 3 as const,
  effective_score: 3 as const,
  evidence: ["specific evidence"],
  confidence: 0.9,
  missing_info: [] as string[],
  evidence_quality: {
    source_type: "seed" as const,
    strength: "strong" as const,
    specificity: "company_specific" as const,
    citation_url: null,
    notes: "seed demo evidence",
  },
  cap_reason: null,
  why_not_higher: "No verified citation.",
  why_not_lower: "Specific evidence supports the score.",
};

describe("capDimensionScore", () => {
  it("caps by evidence strength", () => {
    expect(capDimensionScore({ ...base, evidence_quality: { ...base.evidence_quality, strength: "weak" } }).effective_score).toBe(1);
    expect(capDimensionScore({ ...base, evidence_quality: { ...base.evidence_quality, strength: "medium" } }).effective_score).toBe(2);
    expect(capDimensionScore(base).effective_score).toBe(3);
  });

  it("caps model inference and generic evidence even when raw score is 3", () => {
    expect(
      capDimensionScore({
        ...base,
        evidence_quality: { ...base.evidence_quality, source_type: "model_inference" },
      }).effective_score,
    ).toBe(2);
    expect(
      capDimensionScore({
        ...base,
        evidence_quality: { ...base.evidence_quality, specificity: "generic" },
      }).effective_score,
    ).toBe(1);
  });

  it("caps confidence for seed and fixture sources", () => {
    expect(capDimensionScore(base).confidence).toBe(0.6);
    expect(
      capDimensionScore({
        ...base,
        evidence_quality: { ...base.evidence_quality, source_type: "fixture" },
      }).confidence,
    ).toBe(0.5);
  });
});

describe("effective rubric sums", () => {
  it("uses effective Xinrong scores after caps", () => {
    const capped = capXinrongRubric({
      market: { ...base, evidence_quality: { ...base.evidence_quality, strength: "weak" } },
      team: base,
      business_model: base,
      technical_advancement: base,
      cash_flow: base,
    });

    expect(capped.market.score).toBe(3);
    expect(capped.market.effective_score).toBe(1);
    expect(effectiveXinrongSum(capped)).toBe(13);
  });

  it("uses effective Huawei scores after caps", () => {
    const h = {
      ...base,
      reason_higher_not_given: "No verified public ceiling evidence.",
      evidence_quality: { ...base.evidence_quality, specificity: "founder_specific" as const },
    };
    const capped = capHuaweiRubric({
      initiative: { ...h, evidence_quality: { ...h.evidence_quality, strength: "medium" as const } },
      conceptual_thinking: h,
      influence: h,
      achievement_orientation: h,
      resilience: h,
    });

    expect(capped.initiative.score).toBe(3);
    expect(capped.initiative.effective_score).toBe(2);
    expect(effectiveHuaweiSum(capped)).toBe(14);
  });
});
