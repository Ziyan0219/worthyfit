import { describe, it, expect } from "vitest";
import {
  roleFitSubsection,
  userDifferentiationSubsection,
  applicationLeverageSubsection,
  riskPenaltySubsection,
} from "../src/rule_subscores.js";

describe("roleFitSubsection", () => {
  it("blends required-skill coverage and semantic match 50/50", () => {
    const r = roleFitSubsection({
      profile_skills: ["typescript", "postgres", "go"],
      role_required_skills: ["typescript", "postgres"],
      cheap_semantic: { score_100: 80, evidence: ["good narrative fit"], confidence: 0.7 },
    });
    expect(r.score_100).toBe(90);
    expect(r.evidence.length).toBeGreaterThan(0);
    expect(r.confidence).toBeGreaterThan(0);
  });

  it("missing semantic still produces a coverage-only score with reduced confidence", () => {
    const r = roleFitSubsection({
      profile_skills: ["typescript"],
      role_required_skills: ["typescript", "go"],
      cheap_semantic: null,
    });
    expect(r.score_100).toBe(50);
    expect(r.missing_info).toContain("cheap_semantic_unavailable");
    expect(r.confidence).toBeLessThan(0.6);
  });
});

describe("userDifferentiationSubsection", () => {
  it("computes tag_overlap and bonus from matching proof_points", () => {
    const r = userDifferentiationSubsection({
      profile_tags: ["typescript", "postgres", "distributed_systems"],
      role_tags: ["typescript", "distributed_systems"],
      profile_proof_points: ["spoke at PgConf 2024"],
      role_signal_tokens: ["pgconf"],
    });
    expect(r.score_100).toBe(80);
    expect(r.confidence).toBe(1.0);
  });

  it("returns 0 when no overlap and no proof_points", () => {
    const r = userDifferentiationSubsection({
      profile_tags: ["typescript"],
      role_tags: ["rust"],
      profile_proof_points: [],
      role_signal_tokens: [],
    });
    expect(r.score_100).toBe(0);
  });
});

describe("applicationLeverageSubsection", () => {
  it("sums referral + warm-intro + portfolio + public-presence, capped at 100", () => {
    const r = applicationLeverageSubsection({
      has_referral: true,
      has_warm_intro_at_company: true,
      portfolio_match: true,
      public_presence_match: true,
    });
    expect(r.score_100).toBe(80);
    expect(r.confidence).toBe(1.0);
  });

  it("caps at 100", () => {
    const r = applicationLeverageSubsection({
      has_referral: true,
      has_warm_intro_at_company: true,
      portfolio_match: true,
      public_presence_match: true,
    });
    expect(r.score_100).toBeLessThanOrEqual(100);
  });
});

describe("riskPenaltySubsection", () => {
  it("dealbreaker forces score_100=100 regardless of AI input", () => {
    const r = riskPenaltySubsection({
      rule_dealbreaker: true,
      rule_dealbreaker_reason: "visa not sponsored",
      cheap_risk: { score_100: 20, evidence: ["mild flag"], confidence: 0.6 },
    });
    expect(r.score_100).toBe(100);
    expect(r.evidence).toContain("visa not sponsored");
  });

  it("takes max(rule, ai) when no dealbreaker", () => {
    const r = riskPenaltySubsection({
      rule_dealbreaker: false,
      rule_dealbreaker_reason: null,
      cheap_risk: { score_100: 65, evidence: ["seniority gap"], confidence: 0.7 },
    });
    expect(r.score_100).toBe(65);
  });

  it("returns 0 when nothing flagged", () => {
    const r = riskPenaltySubsection({
      rule_dealbreaker: false,
      rule_dealbreaker_reason: null,
      cheap_risk: null,
    });
    expect(r.score_100).toBe(0);
  });
});
