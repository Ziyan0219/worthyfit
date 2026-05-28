import { randomUUID, createHash } from "node:crypto";
import { z } from "zod";
import { openDb } from "@worthyfit/db";
import { WorthyfitError, SchemaValidationError, RUBRIC_VERSION } from "@worthyfit/shared";
import type { Router } from "@worthyfit/ai";
import type { StepDefinition } from "../step.js";
import { buildThesisDraftPrompt, THESIS_DRAFT_PROMPT_VERSION } from "../prompts/thesis_draft.js";

const InputSchema = z.object({ opportunity_id: z.string().min(1) });
const OutputSchema = z.object({ thesis_id: z.string() });
type ThesisDraftInput = z.infer<typeof InputSchema>;
type ThesisDraftOutput = z.infer<typeof OutputSchema>;

// v0 simplified 3-section shape — per spec §6.5.
const ThesisSections = z.object({
  why_worthy: z.string().min(20),
  risks: z.string().min(10),
  effort_reasoning: z.string().min(10),
});

export function thesisDraftStep(deps: { router: Router }): StepDefinition<ThesisDraftInput, ThesisDraftOutput> {
  return {
    kind: "thesis.draft",
    inputSchema: InputSchema,
    outputSchema: OutputSchema,
    tierHint: "strong",
    idempotencyKey: ({ opportunity_id }) =>
      `thesis.draft:${opportunity_id}:${THESIS_DRAFT_PROMPT_VERSION}:${RUBRIC_VERSION}`,
    handler: async ({ input, ctx }) => {
      const db = openDb();
      const opp = db.$client.prepare(`
        SELECT o.id, o.effort_recommendation,
               r.title AS role_title, r.jd_parsed_json,
               c.name AS company_name, c.future_score_cache_json,
               f.quality_score_cache_json AS founder_cache_json
        FROM opportunities o
        JOIN roles r ON r.id = o.role_id
        JOIN companies c ON c.id = r.company_id
        LEFT JOIN founders f ON f.company_id = c.id
        WHERE o.id = ?
      `).get(input.opportunity_id) as {
        id: string; effort_recommendation: string;
        role_title: string; jd_parsed_json: string | null;
        company_name: string; future_score_cache_json: string | null;
        founder_cache_json: string | null;
      } | undefined;

      if (!opp) throw new WorthyfitError("not_found", `opportunity not found: ${input.opportunity_id}`);

      const companyEvidence = opp.future_score_cache_json
        ? (JSON.parse(opp.future_score_cache_json) as { evidence?: string[] }).evidence ?? []
        : [];
      const founderEvidence = opp.founder_cache_json
        ? (JSON.parse(opp.founder_cache_json) as { evidence?: string[] }).evidence ?? []
        : [];

      // Fail closed: thesis is the most-cited surface in the product. With no
      // company evidence, we will not generate a thesis at all (spec §11.2).
      if (companyEvidence.length === 0) {
        throw new WorthyfitError("missing_evidence",
          `thesis.draft refusing to generate: missing required evidence (company strong cache is empty)`);
      }

      const jdParsed = opp.jd_parsed_json
        ? (JSON.parse(opp.jd_parsed_json) as { responsibilities_summary?: string; signal_tokens?: string[] })
        : { responsibilities_summary: opp.role_title, signal_tokens: [] };

      const prompt = buildThesisDraftPrompt({
        company_name: opp.company_name,
        role_title: opp.role_title,
        jd_summary: jdParsed.responsibilities_summary ?? "",
        company_evidence: companyEvidence,
        founder_evidence: founderEvidence,
        role_signal_tokens: jdParsed.signal_tokens ?? [],
        effort_recommendation: opp.effort_recommendation as "deep_apply" | "low_cost_apply" | "watch" | "skip",
      });
      const inputHash = createHash("sha256").update(prompt).digest("hex");

      // PII guard active (resume.parse is the only allowed bypass).
      const r = await deps.router.invoke({
        purpose: "thesis.draft",
        tier: "strong",
        prompt_version: THESIS_DRAFT_PROMPT_VERSION,
        prompt,
        input_hash: inputHash,
        request_id: ctx.request_id,
        job_id: ctx.job_id ?? null,
        // Thesis prompt has no PII by construction (it's company/role/evidence text only).
        identity: {
          full_name: "",
          email: { value: "", sensitive: true },
          phone: { value: "", sensitive: true },
          address: { value: "", sensitive: true },
          links: [],
        },
        bypass_for_resume_parse: false,
      });

      const parsed = ThesisSections.safeParse(r.output);
      if (!parsed.success) {
        throw new SchemaValidationError(
          `thesis.draft output failed schema: ${parsed.error.message}`,
        );
      }

      const id = randomUUID();
      const now = new Date().toISOString();
      db.$client.prepare(`
        INSERT INTO theses (id, opportunity_id, sections_json, prompt_version, model, cost_usd, confidence, created_at)
        VALUES (@id, @opp, @sj, @pv, @m, @c, @cf, @now)
      `).run({
        id,
        opp: input.opportunity_id,
        sj: JSON.stringify(parsed.data),
        pv: THESIS_DRAFT_PROMPT_VERSION,
        m: r.model,
        c: r.cost_usd,
        cf: 0.7,
        now,
      });

      return { output: { thesis_id: id }, cost_usd: r.cost_usd };
    },
  };
}
