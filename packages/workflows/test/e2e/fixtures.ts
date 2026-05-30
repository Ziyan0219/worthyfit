import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { buildCompanyEnrichPrompt } from "../../src/prompts/company_enrich.js";
import { buildFounderEnrichPrompt } from "../../src/prompts/founder_enrich.js";
import { buildRoleFitSemanticPrompt } from "../../src/prompts/role_fit_semantic.js";
import { buildRiskFlagPrompt } from "../../src/prompts/risk_flag.js";

type SeedCorpus = {
  companies: Array<{ id: string; name: string; website: string | null; stage: string | null; sector: string | null; summary: string | null }>;
  founders: Array<{ id: string; company_id: string; name: string; linkedin: string | null; signal_notes: string | null }>;
  roles: Array<{ id: string; company_id: string; title: string; jd_text: string }>;
};

export type CompanyXinrong = {
  market: 1 | 2 | 3; team: 1 | 2 | 3; business_model: 1 | 2 | 3;
  technical_advancement: 1 | 2 | 3; cash_flow: 1 | 2 | 3;
};

function pickTokens(haystack: string, tokens: string[]): string[] {
  return tokens.filter((t) => haystack.includes(t));
}

export function writeAllFixtures(args: {
  fixDir: string;
  seed: SeedCorpus;
  xinrongByCompany: Record<string, CompanyXinrong>;
  huaweiScoreByFounder: Record<string, 1 | 2 | 3>;
  profileSummary: string;
  profileSkills: string[];
  profileProofPoints: string[];
  fitScoreByRole: Record<string, number>;
  riskScoreByRole: Record<string, number>;
}): void {
  mkdirSync(args.fixDir, { recursive: true });
  const strength = (s: 1 | 2 | 3) => (s === 3 ? "strong" : s === 2 ? "medium" : "weak");
  const dim = (s: 1 | 2 | 3, ev: string) => ({
    score: s,
    effective_score: s,
    evidence: [ev],
    confidence: 0.75,
    missing_info: [],
    evidence_quality: {
      source_type: "seed",
      strength: strength(s),
      specificity: "company_specific",
      citation_url: null,
      notes: "seed demo evidence",
    },
    cap_reason: null,
    why_not_higher: "No verified public evidence attached.",
    why_not_lower: "Seed corpus contains dimension-specific evidence.",
  });
  const q = (s: 1 | 2 | 3, ev: string) => ({
    ...dim(s, ev),
    evidence_quality: {
      source_type: "seed",
      strength: strength(s),
      specificity: "founder_specific",
      citation_url: null,
      notes: "seed demo founder evidence",
    },
    reason_higher_not_given: "limited public ceiling evidence",
    why_not_higher: "limited public ceiling evidence",
  });

  // company.enrich.strong
  for (const c of args.seed.companies) {
    const sc = args.xinrongByCompany[c.id];
    if (!sc) continue;
    const prompt = buildCompanyEnrichPrompt(c);
    const hash = createHash("sha256").update(prompt).digest("hex");
    writeFileSync(join(args.fixDir, `company.enrich.strong__${hash}.json`), JSON.stringify({
      output: {
        market: dim(sc.market, `${c.name} market evidence`),
        team: dim(sc.team, `${c.name} team evidence`),
        business_model: dim(sc.business_model, `${c.name} business model`),
        technical_advancement: dim(sc.technical_advancement, `${c.name} tech leadership`),
        cash_flow: dim(sc.cash_flow, `${c.name} cash flow`),
      },
      tokens_in: 600, tokens_out: 240,
    }));
  }

  // founder.enrich.strong
  for (const f of args.seed.founders) {
    const company = args.seed.companies.find((c) => c.id === f.company_id);
    if (!company) continue;
    const score = args.huaweiScoreByFounder[f.id];
    if (!score) continue;
    const prompt = buildFounderEnrichPrompt({
      name: f.name, linkedin: f.linkedin, signal_notes: f.signal_notes, company_name: company.name,
    });
    const hash = createHash("sha256").update(prompt).digest("hex");
    writeFileSync(join(args.fixDir, `founder.enrich.strong__${hash}.json`), JSON.stringify({
      output: {
        initiative: q(score, `${f.name} initiative`),
        conceptual_thinking: q(score, `${f.name} conceptual`),
        influence: q(score, `${f.name} influence`),
        achievement_orientation: q(score, `${f.name} achievement`),
        resilience: q(score, `${f.name} resilience`),
      },
      tokens_in: 500, tokens_out: 200,
    }));
  }

  // role.parse — the step hashes jd_text (not the full prompt) for input_hash;
  // mirror that here so fixture lookup matches.
  const skillTokens = ["go", "rust", "java", "python", "typescript", "postgres", "react", "node.js", "raft", "paxos", "sql"];
  for (const r of args.seed.roles) {
    const hash = createHash("sha256").update(r.jd_text).digest("hex");
    const jdLower = r.jd_text.toLowerCase();
    const remote =
      jdLower.includes("remote-friendly") || jdLower.includes("remote ok") || jdLower.includes("remote-ok")
        ? "remote"
        : jdLower.includes("onsite") || jdLower.includes("only")
          ? "onsite"
          : "unknown";
    const visa = jdLower.includes("not available") ? "no" : "unknown";
    writeFileSync(join(args.fixDir, `role.parse__${hash}.json`), JSON.stringify({
      output: {
        required_skills: pickTokens(jdLower, skillTokens),
        nice_to_have: pickTokens(jdLower, ["redis", "open-source", "design sense"]),
        seniority: jdLower.includes("senior") ? "senior" : jdLower.includes("staff") ? "staff" : "mid",
        remote_policy: remote,
        visa_sponsorship: visa,
        location: jdLower.includes("sf") ? "San Francisco" : null,
        responsibilities_summary: r.jd_text.split(".")[0],
        signal_tokens: pickTokens(jdLower, ["raft", "paxos", "postgres", "pgconf", "gpu", "tracing"]),
      },
      tokens_in: 250, tokens_out: 90,
    }));
  }

  // opportunity.score.fit + .risk
  for (const r of args.seed.roles) {
    const required = pickTokens(r.jd_text.toLowerCase(), skillTokens);
    const fitPrompt = buildRoleFitSemanticPrompt({
      profile_summary: args.profileSummary,
      profile_skills: args.profileSkills,
      profile_proof_points: args.profileProofPoints,
      jd_summary: r.jd_text.split(".")[0] ?? r.jd_text,
      jd_required_skills: required,
    });
    const fitHash = createHash("sha256").update(fitPrompt).digest("hex");
    writeFileSync(join(args.fixDir, `opportunity.score.fit__${fitHash}.json`), JSON.stringify({
      output: { score_100: args.fitScoreByRole[r.id] ?? 50, evidence: [`fit for ${r.id}`], confidence: 0.75 },
      tokens_in: 200, tokens_out: 60,
    }));

    const riskPrompt = buildRiskFlagPrompt({
      jd_summary: r.jd_text.split(".")[0] ?? r.jd_text,
      profile_constraints: { visa_required: false },
      profile_preferences: { remote_only: true },
      role_remote_policy: r.jd_text.toLowerCase().includes("remote") ? "remote" : "onsite",
      role_visa_sponsorship: r.jd_text.toLowerCase().includes("not available") ? "no" : "unknown",
    });
    const riskHash = createHash("sha256").update(riskPrompt).digest("hex");
    writeFileSync(join(args.fixDir, `opportunity.score.risk__${riskHash}.json`), JSON.stringify({
      output: { score_100: args.riskScoreByRole[r.id] ?? 10, evidence: [`risk for ${r.id}`], confidence: 0.7 },
      tokens_in: 180, tokens_out: 50,
    }));
  }
}
