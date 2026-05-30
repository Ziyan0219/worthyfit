import { describe, it, expect } from "vitest";
import {
  companyFutureSubsection,
  founderQualitySubsection,
} from "../src/strong_subscores.js";

const xinrongDim = (score: 1 | 2 | 3) => ({
  score,
  effective_score: score,
  evidence: [`evidence for ${score}`],
  confidence: 0.8,
  missing_info: [],
  evidence_quality: {
    source_type: "seed" as const,
    strength: score === 3 ? "strong" as const : score === 2 ? "medium" as const : "weak" as const,
    specificity: "company_specific" as const,
    citation_url: null,
    notes: "seed demo evidence",
  },
  cap_reason: null,
  why_not_higher: "No verified public evidence.",
  why_not_lower: "Seed evidence supports this score.",
});

const huaweiDim = (score: 1 | 2 | 3) => ({
  score,
  effective_score: score,
  evidence: [`evidence for ${score}`],
  confidence: 0.7,
  missing_info: [],
  reason_higher_not_given: "ceiling rationale",
  evidence_quality: {
    source_type: "seed" as const,
    strength: score === 3 ? "strong" as const : score === 2 ? "medium" as const : "weak" as const,
    specificity: "founder_specific" as const,
    citation_url: null,
    notes: "seed demo founder evidence",
  },
  cap_reason: null,
  why_not_higher: "ceiling rationale",
  why_not_lower: "Seed evidence supports this score.",
});

describe("companyFutureSubsection", () => {
  it("normalizes sum=15 (all 3s) to 100", () => {
    const r = companyFutureSubsection({
      market: xinrongDim(3),
      team: xinrongDim(3),
      business_model: xinrongDim(3),
      technical_advancement: xinrongDim(3),
      cash_flow: xinrongDim(3),
    });
    expect(r.score_100).toBe(100);
    expect(r.evidence.length).toBeGreaterThan(0);
    expect(r.confidence).toBeCloseTo(0.8);
  });

  it("normalizes sum=5 (all 1s) to 0", () => {
    const r = companyFutureSubsection({
      market: xinrongDim(1),
      team: xinrongDim(1),
      business_model: xinrongDim(1),
      technical_advancement: xinrongDim(1),
      cash_flow: xinrongDim(1),
    });
    expect(r.score_100).toBe(0);
  });

  it("aggregates missing_info across all five dimensions", () => {
    const r = companyFutureSubsection({
      market: { ...xinrongDim(2), missing_info: ["unclear TAM"] },
      team: xinrongDim(2),
      business_model: { ...xinrongDim(2), missing_info: ["no founder bios"] },
      technical_advancement: xinrongDim(2),
      cash_flow: xinrongDim(2),
    });
    expect(r.missing_info).toEqual(["unclear TAM", "no founder bios"]);
  });

  it("normalizes using effective Xinrong score after evidence caps", () => {
    const r = companyFutureSubsection({
      market: { ...xinrongDim(3), effective_score: 1 },
      team: xinrongDim(3),
      business_model: xinrongDim(3),
      technical_advancement: xinrongDim(3),
      cash_flow: xinrongDim(3),
    });

    expect(r.score_100).toBe(80);
  });
});

describe("founderQualitySubsection", () => {
  it("preserves reason_higher_not_given via evidence string when score < 3", () => {
    const r = founderQualitySubsection({
      initiative: huaweiDim(2),
      conceptual_thinking: huaweiDim(2),
      influence: huaweiDim(2),
      achievement_orientation: huaweiDim(2),
      resilience: huaweiDim(2),
    });
    expect(r.score_100).toBe(50);
    expect(r.evidence.length).toBeGreaterThanOrEqual(5);
    expect(r.confidence).toBeCloseTo(0.7);
  });

  it("normalizes using effective Huawei score after evidence caps", () => {
    const r = founderQualitySubsection({
      initiative: { ...huaweiDim(3), effective_score: 1 },
      conceptual_thinking: huaweiDim(3),
      influence: huaweiDim(3),
      achievement_orientation: huaweiDim(3),
      resilience: huaweiDim(3),
    });

    expect(r.score_100).toBe(80);
  });
});
