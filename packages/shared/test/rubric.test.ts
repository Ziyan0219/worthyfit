import { describe, it, expect } from "vitest";
import {
  XinrongDimensionScore,
  XinrongRubric,
  HuaweiQualityScore,
  HuaweiRubric,
  RUBRIC_VERSION,
} from "../src/rubric.js";

describe("Xinrong rubric (Company Future)", () => {
  it("RUBRIC_VERSION is the canonical v0.1.0 string", () => {
    expect(RUBRIC_VERSION).toBe("v0.1.0");
  });

  it("accepts a fully populated rubric and computes 5..15 range conceptually", () => {
    const dim: XinrongDimensionScore = {
      score: 3,
      evidence: ["Public S-1 indicates 1T-level TAM"],
      confidence: 0.8,
      missing_info: [],
    };
    const r = XinrongRubric.parse({
      market: dim,
      team: dim,
      business_model: dim,
      technical_advancement: dim,
      cash_flow: dim,
    });
    const sum =
      r.market.score +
      r.team.score +
      r.business_model.score +
      r.technical_advancement.score +
      r.cash_flow.score;
    expect(sum).toBe(15);
  });

  it("rejects score of 0 or 4", () => {
    const bad = { score: 0, evidence: [], confidence: 0.5, missing_info: [] };
    expect(XinrongDimensionScore.safeParse(bad).success).toBe(false);
    expect(
      XinrongDimensionScore.safeParse({ ...bad, score: 4 }).success,
    ).toBe(false);
  });

  it("requires a score of 1, 2, or 3 only", () => {
    for (const s of [1, 2, 3] as const) {
      expect(
        XinrongDimensionScore.safeParse({
          score: s,
          evidence: ["x"],
          confidence: 0.5,
          missing_info: [],
        }).success,
      ).toBe(true);
    }
  });
});

describe("Huawei rubric (Founder Quality)", () => {
  it("requires reason_higher_not_given on every quality (spec §8.2.2)", () => {
    const baseOk = {
      score: 2,
      evidence: ["evidence string"],
      confidence: 0.7,
      missing_info: [],
      reason_higher_not_given: "no public evidence of cross-domain abstraction",
    } as const;
    const ok = HuaweiRubric.parse({
      initiative: baseOk,
      conceptual_thinking: baseOk,
      influence: baseOk,
      achievement_orientation: baseOk,
      resilience: baseOk,
    });
    expect(ok.initiative.reason_higher_not_given).toBeTypeOf("string");
  });

  it("rejects Huawei quality missing reason_higher_not_given", () => {
    const missing = {
      score: 2,
      evidence: ["x"],
      confidence: 0.5,
      missing_info: [],
    };
    expect(HuaweiQualityScore.safeParse(missing).success).toBe(false);
  });
});
