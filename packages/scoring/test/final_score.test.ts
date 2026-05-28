import { describe, it, expect } from "vitest";
import { finalScore } from "../src/final_score.js";

const sub = (s: number, c = 0.8) => ({
  score_100: s,
  evidence: [`evidence ${s}`],
  confidence: c,
  missing_info: [],
});

describe("finalScore", () => {
  it("computes the spec §8.3 weighted sum (positive contributions minus risk)", () => {
    const f = finalScore({
      companyFuture: sub(80),
      founderQuality: sub(60),
      roleFit: sub(70),
      userDifferentiation: sub(50),
      applicationLeverage: sub(40),
      riskPenalty: sub(30),
    });
    expect(f).toBeCloseTo(51, 5);
  });

  it("returns 85 (positive weights sum to 0.85) when all positive subs are 100 and risk is 0", () => {
    const f = finalScore({
      companyFuture: sub(100),
      founderQuality: sub(100),
      roleFit: sub(100),
      userDifferentiation: sub(100),
      applicationLeverage: sub(100),
      riskPenalty: sub(0),
    });
    expect(f).toBeCloseTo(85, 5);
  });

  it("can go negative when risk dominates", () => {
    const f = finalScore({
      companyFuture: sub(0),
      founderQuality: sub(0),
      roleFit: sub(0),
      userDifferentiation: sub(0),
      applicationLeverage: sub(0),
      riskPenalty: sub(100),
    });
    expect(f).toBeCloseTo(-15, 5);
  });

  it("treats a null subsection as score 0 (fail-closed)", () => {
    const f = finalScore({
      companyFuture: null,
      founderQuality: sub(80),
      roleFit: sub(80),
      userDifferentiation: sub(80),
      applicationLeverage: sub(80),
      riskPenalty: sub(0),
    });
    expect(f).toBeCloseTo(52, 5);
  });
});
