import { describe, it, expect } from "vitest";
import {
  overallConfidence,
  missingRequiredEvidence,
  REQUIRED_SECTIONS,
} from "../src/aggregate.js";

const sub = (s: number, c: number, ev: string[] = ["e"]) => ({
  score_100: s,
  evidence: ev,
  confidence: c,
  missing_info: [],
});

describe("overallConfidence", () => {
  it("weights by spec §8.4 — rule-only sections contribute 1.0", () => {
    const c = overallConfidence({
      companyFuture: sub(80, 0.5),
      founderQuality: sub(60, 0.5),
      roleFit: sub(70, 0.4),
      userDifferentiation: sub(50, 1.0),
      applicationLeverage: sub(40, 1.0),
      riskPenalty: sub(30, 0.6),
    });
    expect(c).toBeCloseTo(0.585, 3);
  });

  it("null section contributes 0 confidence at its weight", () => {
    const c = overallConfidence({
      companyFuture: null,
      founderQuality: sub(60, 1.0),
      roleFit: sub(70, 1.0),
      userDifferentiation: sub(50, 1.0),
      applicationLeverage: sub(40, 1.0),
      riskPenalty: sub(30, 1.0),
    });
    expect(c).toBeCloseTo(0.80, 3);
  });
});

describe("missingRequiredEvidence", () => {
  it("REQUIRED_SECTIONS lists companyFuture + roleFit", () => {
    expect(REQUIRED_SECTIONS).toEqual(["companyFuture", "roleFit"]);
  });

  it("true when a required section has empty evidence", () => {
    expect(
      missingRequiredEvidence({
        companyFuture: { ...sub(80, 0.5), evidence: [] },
        founderQuality: sub(60, 0.5),
        roleFit: sub(70, 0.5),
        userDifferentiation: sub(50, 1.0),
        applicationLeverage: sub(40, 1.0),
        riskPenalty: sub(30, 0.5),
      }),
    ).toBe(true);
  });

  it("true when a required section is null", () => {
    expect(
      missingRequiredEvidence({
        companyFuture: sub(80, 0.5),
        founderQuality: sub(60, 0.5),
        roleFit: null,
        userDifferentiation: sub(50, 1.0),
        applicationLeverage: sub(40, 1.0),
        riskPenalty: sub(30, 0.5),
      }),
    ).toBe(true);
  });

  it("false when all required sections have evidence", () => {
    expect(
      missingRequiredEvidence({
        companyFuture: sub(80, 0.5),
        founderQuality: sub(60, 0.5),
        roleFit: sub(70, 0.5),
        userDifferentiation: sub(50, 1.0),
        applicationLeverage: sub(40, 1.0),
        riskPenalty: sub(30, 0.5),
      }),
    ).toBe(false);
  });
});
