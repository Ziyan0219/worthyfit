import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import {
  CareerAssetProfile,
  HuaweiRubric,
  XinrongRubric,
  SchemaValidationError,
  WorthyfitError,
  RUBRIC_VERSION,
  type EvidenceSourceType,
  type OpportunityScoreSubsection,
} from "@worthyfit/shared";
import {
  capHuaweiRubric,
  capOverallConfidenceByEvidence,
  capXinrongRubric,
  companyFutureSubsection,
  effectiveXinrongSum,
  founderQualitySubsection,
  roleFitSubsection,
  userDifferentiationSubsection,
  applicationLeverageSubsection,
  riskPenaltySubsection,
  finalScore,
  overallConfidence,
  missingRequiredEvidence,
  effortRouter,
  SCORING_SCHEMA_VERSION,
} from "@worthyfit/scoring";
import { openDb } from "@worthyfit/db";
import type { Router } from "@worthyfit/ai";
import type { StepDefinition } from "../step.js";
import { ROLE_FIT_SEMANTIC_PROMPT_VERSION, buildRoleFitSemanticPrompt } from "../prompts/role_fit_semantic.js";
import { RISK_FLAG_PROMPT_VERSION, buildRiskFlagPrompt } from "../prompts/risk_flag.js";
import { RoleParsedJson } from "../prompts/role_parse.js";

const InputSchema = z.object({
  user_id: z.string().min(1),
  role_id: z.string().min(1),
  profile_id: z.string().min(1),
});
const OutputSchema = z.object({
  opportunity_id: z.string(),
  final_score: z.number(),
  effort_recommendation: z.enum(["deep_apply", "low_cost_apply", "watch", "skip"]),
});
type OpportunityScoreInput = z.infer<typeof InputSchema>;
type OpportunityScoreOutput = z.infer<typeof OutputSchema>;

const SubsecSchema = z.object({
  score_100: z.number().min(0).max(100),
  evidence: z.array(z.string()),
  confidence: z.number().min(0).max(1),
});

function dominantSourceType(sources: EvidenceSourceType[]): EvidenceSourceType {
  if (sources.length === 0) return "missing";
  if (sources.includes("fixture")) return "fixture";
  if (sources.every((s) => s === "seed")) return "seed";
  if (sources.includes("missing")) return "missing";
  if (sources.includes("model_inference")) return "model_inference";
  if (sources.includes("verified_public")) return "verified_public";
  if (sources.includes("public_url")) return "public_url";
  if (sources.includes("user")) return "user";
  return sources[0] ?? "missing";
}

export function opportunityScoreStep(deps: { router: Router }): StepDefinition<OpportunityScoreInput, OpportunityScoreOutput> {
  return {
    kind: "opportunity.score",
    inputSchema: InputSchema,
    outputSchema: OutputSchema,
    tierHint: "cheap",
    idempotencyKey: ({ user_id, role_id, profile_id }) => {
      const row = openDb().$client
        .prepare("SELECT profile_version FROM career_profiles WHERE id = ?")
        .get(profile_id) as { profile_version: number } | undefined;
      const v = row?.profile_version ?? 0;
      return `opportunity.score:${user_id}:${role_id}:${RUBRIC_VERSION}:${v}`;
    },
    handler: async ({ input, ctx }) => {
      const db = openDb();

      const role = db.$client
        .prepare("SELECT company_id, jd_parsed_json, remote_policy FROM roles WHERE id = ?")
        .get(input.role_id) as { company_id: string; jd_parsed_json: string | null; remote_policy: string | null } | undefined;
      if (!role) throw new WorthyfitError("not_found", `role not found: ${input.role_id}`);
      if (!role.jd_parsed_json) {
        throw new WorthyfitError("not_found", `role ${input.role_id} has no jd_parsed_json — run role.parse first`);
      }
      const jdParsed = RoleParsedJson.parse(JSON.parse(role.jd_parsed_json));

      const company = db.$client
        .prepare("SELECT id, name, future_score_cache_json FROM companies WHERE id = ?")
        .get(role.company_id) as { id: string; name: string; future_score_cache_json: string | null } | undefined;
      if (!company) throw new WorthyfitError("not_found", `company not found: ${role.company_id}`);

      const founder = db.$client
        .prepare("SELECT id, quality_score_cache_json FROM founders WHERE company_id = ? LIMIT 1")
        .get(role.company_id) as { id: string; quality_score_cache_json: string | null } | undefined;

      const profileRow = db.$client
        .prepare("SELECT parsed_json, profile_version FROM career_profiles WHERE id = ?")
        .get(input.profile_id) as { parsed_json: string; profile_version: number } | undefined;
      if (!profileRow) throw new WorthyfitError("not_found", `profile not found: ${input.profile_id}`);
      const profile = CareerAssetProfile.parse(JSON.parse(profileRow.parsed_json));

      // Strong-tier subsections from cache. company_future_sum stays `null` on
      // cache miss so the effortRouter does NOT route to skip via Xinrong gate
      // (fail-closed via missing_required_evidence instead).
      let companyFuture: OpportunityScoreSubsection | null = null;
      let companyFutureRaw: z.infer<typeof XinrongRubric> | null = null;
      let companyFutureSum: number | null = null;
      let companyEvidenceSource: EvidenceSourceType = "missing";
      const missingInfoTotal: string[] = [];
      if (company.future_score_cache_json) {
        const cache = JSON.parse(company.future_score_cache_json);
        const parsed = XinrongRubric.safeParse(cache.raw_json);
        if (parsed.success) {
          companyFutureRaw = capXinrongRubric(parsed.data);
          companyFuture = companyFutureSubsection(companyFutureRaw);
          companyFutureSum = effectiveXinrongSum(companyFutureRaw);
          companyEvidenceSource = dominantSourceType([
            companyFutureRaw.market.evidence_quality.source_type,
            companyFutureRaw.team.evidence_quality.source_type,
            companyFutureRaw.business_model.evidence_quality.source_type,
            companyFutureRaw.technical_advancement.evidence_quality.source_type,
            companyFutureRaw.cash_flow.evidence_quality.source_type,
          ]);
        } else {
          missingInfoTotal.push("company_strong_cache_invalid");
        }
      } else {
        missingInfoTotal.push("company_strong_score_pending");
      }

      let founderQuality: OpportunityScoreSubsection | null = null;
      let founderQualityRaw: z.infer<typeof HuaweiRubric> | null = null;
      let founderEvidenceSource: EvidenceSourceType = "missing";
      if (founder?.quality_score_cache_json) {
        const cache = JSON.parse(founder.quality_score_cache_json);
        const parsed = HuaweiRubric.safeParse(cache.raw_json);
        if (parsed.success) {
          founderQualityRaw = capHuaweiRubric(parsed.data);
          founderQuality = founderQualitySubsection(founderQualityRaw);
          founderEvidenceSource = dominantSourceType([
            founderQualityRaw.initiative.evidence_quality.source_type,
            founderQualityRaw.conceptual_thinking.evidence_quality.source_type,
            founderQualityRaw.influence.evidence_quality.source_type,
            founderQualityRaw.achievement_orientation.evidence_quality.source_type,
            founderQualityRaw.resilience.evidence_quality.source_type,
          ]);
        } else {
          missingInfoTotal.push("founder_strong_cache_invalid");
        }
      } else {
        missingInfoTotal.push("founder_strong_score_pending");
      }

      const PLACEHOLDER_IDENTITY = {
        full_name: profile.identity.full_name,
        email: { value: "", sensitive: true },
        phone: { value: "", sensitive: true },
        address: { value: "", sensitive: true },
        links: [] as { value: string; sensitive: boolean }[],
      };
      const fitPrompt = buildRoleFitSemanticPrompt({
        profile_summary: profile.summary,
        profile_skills: profile.skills,
        profile_proof_points: profile.proof_points,
        jd_summary: jdParsed.responsibilities_summary,
        jd_required_skills: jdParsed.required_skills,
      });
      const fitHash = createHash("sha256").update(fitPrompt).digest("hex");
      let cheapSemantic: { score_100: number; evidence: string[]; confidence: number } | null = null;
      try {
        const r = await deps.router.invoke({
          purpose: "opportunity.score.fit",
          tier: "cheap",
          prompt_version: ROLE_FIT_SEMANTIC_PROMPT_VERSION,
          prompt: fitPrompt,
          input_hash: fitHash,
          request_id: ctx.request_id,
          job_id: ctx.job_id ?? null,
          identity: PLACEHOLDER_IDENTITY,
          bypass_for_resume_parse: false,
        });
        const parsed = SubsecSchema.safeParse(r.output);
        if (parsed.success) cheapSemantic = parsed.data;
        else throw new SchemaValidationError("roleFit semantic output shape invalid");
      } catch {
        cheapSemantic = null;
      }

      const riskPrompt = buildRiskFlagPrompt({
        jd_summary: jdParsed.responsibilities_summary,
        profile_constraints: profile.constraints,
        profile_preferences: profile.preferences,
        role_remote_policy: jdParsed.remote_policy,
        role_visa_sponsorship: jdParsed.visa_sponsorship,
      });
      const riskHash = createHash("sha256").update(riskPrompt).digest("hex");
      let cheapRisk: { score_100: number; evidence: string[]; confidence: number } | null = null;
      try {
        const r = await deps.router.invoke({
          purpose: "opportunity.score.risk",
          tier: "cheap",
          prompt_version: RISK_FLAG_PROMPT_VERSION,
          prompt: riskPrompt,
          input_hash: riskHash,
          request_id: ctx.request_id,
          job_id: ctx.job_id ?? null,
          identity: PLACEHOLDER_IDENTITY,
          bypass_for_resume_parse: false,
        });
        const parsed = SubsecSchema.safeParse(r.output);
        if (parsed.success) cheapRisk = parsed.data;
      } catch {
        cheapRisk = null;
      }

      const roleFit = roleFitSubsection({
        profile_skills: profile.skills,
        role_required_skills: jdParsed.required_skills,
        cheap_semantic: cheapSemantic,
      });
      const userDiff = userDifferentiationSubsection({
        profile_tags: profile.skills,
        role_tags: jdParsed.required_skills,
        profile_proof_points: profile.proof_points,
        role_signal_tokens: jdParsed.signal_tokens,
      });
      const appLev = applicationLeverageSubsection({
        has_referral: false,
        has_warm_intro_at_company: false,
        portfolio_match: profile.proof_points.length > 0,
        public_presence_match: false,
      });

      const visaDealbreaker =
        profile.constraints.visa_required && jdParsed.visa_sponsorship === "no";
      const remoteDealbreaker =
        profile.preferences.remote_only && jdParsed.remote_policy === "onsite";
      const hasDealbreaker = visaDealbreaker || remoteDealbreaker;
      const dealbreakerReason = visaDealbreaker
        ? "visa sponsorship not available"
        : remoteDealbreaker
          ? "role is onsite-only; user requires remote"
          : null;

      const riskPenalty = riskPenaltySubsection({
        rule_dealbreaker: hasDealbreaker,
        rule_dealbreaker_reason: dealbreakerReason,
        cheap_risk: cheapRisk,
      });

      const subs = {
        companyFuture,
        founderQuality,
        roleFit,
        userDifferentiation: userDiff,
        applicationLeverage: appLev,
        riskPenalty,
      };
      const rawOverallConfidence = overallConfidence(subs);
      const oc = capOverallConfidenceByEvidence(rawOverallConfidence, {
        company_evidence_source: companyEvidenceSource,
        founder_evidence_source: founderEvidenceSource,
      });
      const mre = missingRequiredEvidence(subs);
      const fs = finalScore(subs);
      const strongCompanyAndRoleEvidence =
        companyEvidenceSource !== "fixture" &&
        companyEvidenceSource !== "seed" &&
        companyEvidenceSource !== "missing" &&
        roleFit.confidence >= 0.7 &&
        roleFit.evidence.length > 0;
      const er = effortRouter({
        final_score: fs,
        overall_confidence: oc,
        company_future_sum: companyFutureSum,
        risk_penalty_score_100: riskPenalty.score_100,
        has_dealbreaker: hasDealbreaker,
        dealbreaker_skip_not_watch: true,
        missing_required_evidence: mre,
        company_evidence_source: companyEvidenceSource,
        founder_evidence_source: founderEvidenceSource,
        founder_required_evidence_missing: founderQuality === null,
        strong_company_and_role_evidence: strongCompanyAndRoleEvidence,
      });

      const existingOpp = db.$client
        .prepare("SELECT id FROM opportunities WHERE user_id = ? AND role_id = ?")
        .get(input.user_id, input.role_id) as { id: string } | undefined;
      const oppId = existingOpp?.id ?? randomUUID();
      const now = new Date().toISOString();
      if (!existingOpp) {
        db.$client.prepare(`
          INSERT INTO opportunities (id, user_id, role_id, decision_status, pipeline_stage, effort_recommendation, created_at, updated_at)
          VALUES (@id, @uid, @rid, 'feed', 'not_started', @er, @now, @now)
        `).run({ id: oppId, uid: input.user_id, rid: input.role_id, er: er.effort_recommendation, now });
      } else {
        db.$client.prepare(`
          UPDATE opportunities SET effort_recommendation = @er, updated_at = @now WHERE id = @id
        `).run({ id: oppId, er: er.effort_recommendation, now });
      }

      db.$client.prepare(`
        INSERT INTO opportunity_scores (
          id, opportunity_id, rubric_version, scoring_schema_version, prompt_version,
          company_future_raw_json, company_future_score_100,
          founder_quality_raw_json, founder_quality_score_100,
          role_fit_json, user_diff_json, app_leverage_json, risk_penalty_json,
          overall_confidence, missing_info_json, risk_flags_json,
          final_score, effort_recommendation,
          cheap_model, strong_model, total_cost_usd, created_at
        ) VALUES (
          @id, @opp, @rv, @sv, @pv,
          @cfRaw, @cfScore, @fqRaw, @fqScore,
          @rf, @ud, @al, @rp,
          @oc, @mi, @rfs,
          @fs, @er, @cm, @sm, 0, @now
        )
      `).run({
        id: randomUUID(),
        opp: oppId,
        rv: RUBRIC_VERSION,
        sv: SCORING_SCHEMA_VERSION,
        pv: ROLE_FIT_SEMANTIC_PROMPT_VERSION,
        cfRaw: companyFutureRaw ? JSON.stringify(companyFutureRaw) : null,
        cfScore: companyFuture?.score_100 ?? null,
        fqRaw: founderQualityRaw ? JSON.stringify(founderQualityRaw) : null,
        fqScore: founderQuality?.score_100 ?? null,
        rf: JSON.stringify(roleFit),
        ud: JSON.stringify(userDiff),
        al: JSON.stringify(appLev),
        rp: JSON.stringify(riskPenalty),
        oc,
        mi: JSON.stringify([
          ...missingInfoTotal,
          ...(companyFuture?.missing_info ?? []),
          ...(founderQuality?.missing_info ?? []),
          ...roleFit.missing_info,
          ...riskPenalty.missing_info,
        ]),
        rfs: JSON.stringify(er.risk_flags),
        fs,
        er: er.effort_recommendation,
        cm: "fixture-v1",
        sm: "fixture-v1",
        now,
      });

      return {
        output: {
          opportunity_id: oppId,
          final_score: fs,
          effort_recommendation: er.effort_recommendation,
        },
        cost_usd: 0,
      };
    },
  };
}
