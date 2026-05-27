import { describe, it, expect } from "vitest";
import {
  OpportunityScoreSubsection,
  OpportunityScoreRow,
} from "../src/opportunity_score.js";

describe("OpportunityScore schemas", () => {
  it("subsection requires score + evidence + confidence + missing_info", () => {
    expect(
      OpportunityScoreSubsection.safeParse({
        score_100: 67,
        evidence: ["matches required Go skill"],
        confidence: 0.7,
        missing_info: [],
      }).success,
    ).toBe(true);

    expect(
      OpportunityScoreSubsection.safeParse({
        score_100: 67,
        confidence: 0.7,
        missing_info: [],
      }).success,
    ).toBe(false);
  });

  it("OpportunityScoreRow demands rubric/schema/prompt versions", () => {
    const partial = { rubric_version: "v0.1.0" };
    expect(OpportunityScoreRow.safeParse(partial).success).toBe(false);
  });
});
