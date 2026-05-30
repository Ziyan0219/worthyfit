import type { OpportunityScoreSubsection } from "@worthyfit/shared";

export type RoleFitInput = {
  profile_skills: string[];
  role_required_skills: string[];
  cheap_semantic: { score_100: number; evidence: string[]; confidence: number } | null;
};

export function roleFitSubsection(i: RoleFitInput): OpportunityScoreSubsection {
  const required = new Set(i.role_required_skills.map((s) => s.toLowerCase()));
  const have = new Set(i.profile_skills.map((s) => s.toLowerCase()));
  const covered = [...required].filter((s) => have.has(s)).length;
  const coverage = required.size === 0 ? 0 : covered / required.size;
  const coverageScore = coverage * 100;

  const evidence: string[] = [
    `required-skill coverage: ${covered}/${required.size}`,
  ];
  const missing_info: string[] = [];
  let score_100: number;
  let confidence: number;

  if (i.cheap_semantic) {
    score_100 = 0.5 * coverageScore + 0.5 * i.cheap_semantic.score_100;
    evidence.push(...i.cheap_semantic.evidence);
    confidence = 0.5 * 1.0 + 0.5 * i.cheap_semantic.confidence;
  } else {
    score_100 = coverageScore;
    confidence = 0.5;
    missing_info.push("cheap_semantic_unavailable");
  }

  return { score_100, evidence, confidence, missing_info };
}

export type UserDiffInput = {
  profile_tags: string[];
  role_tags: string[];
  profile_proof_points: string[];
  role_signal_tokens: string[];
};

export function userDifferentiationSubsection(i: UserDiffInput): OpportunityScoreSubsection {
  const roleTags = new Set(i.role_tags.map((s) => s.toLowerCase()));
  const profTags = new Set(i.profile_tags.map((s) => s.toLowerCase()));
  const overlap = roleTags.size === 0 ? 0 : [...roleTags].filter((t) => profTags.has(t)).length / roleTags.size;

  const signals = i.role_signal_tokens.map((s) => s.toLowerCase());
  let bonus = 0;
  const matchedPP: string[] = [];
  for (const pp of i.profile_proof_points) {
    const low = pp.toLowerCase();
    if (signals.some((s) => low.includes(s))) {
      bonus += 10;
      matchedPP.push(pp);
    }
  }
  bonus = Math.min(30, bonus);

  const raw = 70 * overlap + bonus;
  const score_100 = Math.min(100, raw);

  return {
    score_100,
    evidence: [
      `tag_overlap: ${(overlap * 100).toFixed(0)}%`,
      ...matchedPP.map((p) => `proof_point match: ${p}`),
    ],
    confidence: 1.0,
    missing_info: [],
  };
}

export type AppLeverageInput = {
  has_referral: boolean;
  has_warm_intro_at_company: boolean;
  portfolio_match: boolean;
  public_presence_match: boolean;
};

export function applicationLeverageSubsection(i: AppLeverageInput): OpportunityScoreSubsection {
  let s = 0;
  const evidence: string[] = [];
  if (i.has_referral) { s += 30; evidence.push("referral signal (+30)"); }
  if (i.has_warm_intro_at_company) { s += 20; evidence.push("warm intro at company (+20)"); }
  if (i.portfolio_match) { s += 20; evidence.push("portfolio match (+20)"); }
  if (i.public_presence_match) { s += 10; evidence.push("public-presence match (+10)"); }
  return {
    score_100: Math.min(100, s),
    evidence,
    confidence: 1.0,
    missing_info: [],
  };
}

export type RiskPenaltyInput = {
  rule_dealbreaker: boolean;
  rule_dealbreaker_reason: string | null;
  cheap_risk: { score_100: number; evidence: string[]; confidence: number } | null;
};

export function riskPenaltySubsection(i: RiskPenaltyInput): OpportunityScoreSubsection {
  if (i.rule_dealbreaker) {
    return {
      score_100: 100,
      evidence: [i.rule_dealbreaker_reason ?? "dealbreaker"],
      confidence: 1.0,
      missing_info: [],
    };
  }
  if (!i.cheap_risk) {
    return { score_100: 0, evidence: [], confidence: 0.5, missing_info: ["cheap_risk_unavailable"] };
  }
  return {
    score_100: i.cheap_risk.score_100,
    evidence: i.cheap_risk.evidence,
    confidence: i.cheap_risk.confidence,
    missing_info: [],
  };
}
