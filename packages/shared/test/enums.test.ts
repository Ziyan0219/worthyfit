import { describe, it, expect } from "vitest";
import {
  DecisionStatus,
  PipelineStage,
  EffortRecommendation,
  effortRank,
  minEffort,
  JobStatus,
  AiInvocationStatus,
  OutreachStatus,
} from "../src/enums.js";

describe("enums", () => {
  it("DecisionStatus contains every spec-required value", () => {
    expect(DecisionStatus.options).toEqual([
      "feed",
      "watching",
      "low_cost_apply",
      "deep_apply",
      "skipped",
    ]);
  });

  it("EffortRecommendation contains four imperative values", () => {
    expect(EffortRecommendation.options).toEqual([
      "deep_apply",
      "low_cost_apply",
      "watch",
      "skip",
    ]);
  });

  it("PipelineStage contains eight progression values", () => {
    expect(PipelineStage.options).toEqual([
      "not_started",
      "preparing",
      "applied",
      "follow_up",
      "interview",
      "offer",
      "rejected",
      "closed",
    ]);
  });

  it("effortRank orders skip < watch < low_cost_apply < deep_apply", () => {
    expect(effortRank("skip")).toBeLessThan(effortRank("watch"));
    expect(effortRank("watch")).toBeLessThan(effortRank("low_cost_apply"));
    expect(effortRank("low_cost_apply")).toBeLessThan(effortRank("deep_apply"));
  });

  it("minEffort returns the more restrictive of two efforts", () => {
    expect(minEffort("deep_apply", "watch")).toBe("watch");
    expect(minEffort("watch", "low_cost_apply")).toBe("watch");
    expect(minEffort("low_cost_apply", "deep_apply")).toBe("low_cost_apply");
  });

  it("OutreachStatus has no 'sent' value (spec §11.3, §9.1)", () => {
    expect(OutreachStatus.options).toEqual(["draft", "approved", "discarded"]);
    expect(OutreachStatus.safeParse("sent").success).toBe(false);
  });

  it("JobStatus is the five-state machine", () => {
    expect(JobStatus.options).toEqual([
      "pending",
      "running",
      "completed",
      "failed",
      "dead",
    ]);
  });

  it("AiInvocationStatus includes pii_leak_blocked and schema_invalid", () => {
    expect(AiInvocationStatus.options).toContain("pii_leak_blocked");
    expect(AiInvocationStatus.options).toContain("schema_invalid");
  });
});
