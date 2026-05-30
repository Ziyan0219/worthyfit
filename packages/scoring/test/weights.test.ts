import { describe, it, expect } from "vitest";
import { SCORING_SCHEMA_VERSION, RUBRIC_VERSION_IN_USE } from "../src/version.js";
import { WEIGHTS, weightsSumIsOne } from "../src/weights.js";

describe("scoring constants", () => {
  it("RUBRIC_VERSION_IN_USE is v0.1.0 (matches shared)", () => {
    expect(RUBRIC_VERSION_IN_USE).toBe("v0.1.0");
  });

  it("SCORING_SCHEMA_VERSION is v0.1.1-trust", () => {
    expect(SCORING_SCHEMA_VERSION).toBe("v0.1.1-trust");
  });

  it("WEIGHTS positive coefficients sum to 1.0", () => {
    expect(weightsSumIsOne()).toBe(true);
  });

  it("WEIGHTS expose every dimension with the spec §8.3 coefficients", () => {
    expect(WEIGHTS.companyFuture).toBeCloseTo(0.20);
    expect(WEIGHTS.founderQuality).toBeCloseTo(0.15);
    expect(WEIGHTS.roleFit).toBeCloseTo(0.30);
    expect(WEIGHTS.userDifferentiation).toBeCloseTo(0.15);
    expect(WEIGHTS.applicationLeverage).toBeCloseTo(0.05);
    expect(WEIGHTS.riskPenalty).toBeCloseTo(0.15);
  });
});
