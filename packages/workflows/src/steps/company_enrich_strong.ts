import { createHash } from "node:crypto";
import { z } from "zod";
import {
  XinrongRubric,
  RUBRIC_VERSION,
  SchemaValidationError,
  WorthyfitError,
} from "@worthyfit/shared";
import { capXinrongRubric, companyFutureSubsection } from "@worthyfit/scoring";
import { openDb } from "@worthyfit/db";
import type { Router } from "@worthyfit/ai";
import type { StepDefinition } from "../step.js";
import { COMPANY_ENRICH_PROMPT_VERSION, buildCompanyEnrichPrompt } from "../prompts/company_enrich.js";

const InputSchema = z.object({ company_id: z.string().min(1) });
const OutputSchema = z.object({
  company_id: z.string(),
  score_100: z.number().min(0).max(100),
  rubric_version: z.string(),
  prompt_version: z.string(),
});
type CompanyEnrichInput = z.infer<typeof InputSchema>;
type CompanyEnrichOutput = z.infer<typeof OutputSchema>;

const PLACEHOLDER_IDENTITY = {
  full_name: "",
  email: { value: "", sensitive: true },
  phone: { value: "", sensitive: true },
  address: { value: "", sensitive: true },
  links: [] as { value: string; sensitive: boolean }[],
};

const CACHE_TTL_DAYS = 30;

export function companyEnrichStrongStep(deps: { router: Router }): StepDefinition<CompanyEnrichInput, CompanyEnrichOutput> {
  return {
    kind: "company.enrich.strong",
    inputSchema: InputSchema,
    outputSchema: OutputSchema,
    tierHint: "strong",
    idempotencyKey: ({ company_id }) =>
      `company.enrich.strong:${company_id}:${RUBRIC_VERSION}:${COMPANY_ENRICH_PROMPT_VERSION}`,
    handler: async ({ input, ctx }) => {
      const db = openDb();
      const row = db.$client
        .prepare("SELECT name, website, stage, sector, summary FROM companies WHERE id = ?")
        .get(input.company_id) as
        | { name: string; website: string | null; stage: string | null; sector: string | null; summary: string | null }
        | undefined;
      if (!row) throw new WorthyfitError("not_found", `company not found: ${input.company_id}`);

      const prompt = buildCompanyEnrichPrompt(row);
      const input_hash = createHash("sha256").update(prompt).digest("hex");

      const r = await deps.router.invoke({
        purpose: "company.enrich.strong",
        tier: "strong",
        prompt_version: COMPANY_ENRICH_PROMPT_VERSION,
        prompt,
        input_hash,
        request_id: ctx.request_id,
        job_id: ctx.job_id ?? null,
        identity: PLACEHOLDER_IDENTITY,
        bypass_for_resume_parse: false,
      });

      const parsed = XinrongRubric.safeParse(r.output);
      if (!parsed.success) {
        throw new SchemaValidationError(`company.enrich.strong output not Xinrong: ${parsed.error.message}`);
      }
      const capped = capXinrongRubric(parsed.data);
      const subsec = companyFutureSubsection(capped);

      const now = new Date();
      const ttl = new Date(now.getTime() + CACHE_TTL_DAYS * 86_400_000);
      const cache = {
        rubric_version: RUBRIC_VERSION,
        score_100: subsec.score_100,
        raw_json: capped,
        evidence: subsec.evidence,
        confidence: subsec.confidence,
        missing_info: subsec.missing_info,
        prompt_version: COMPANY_ENRICH_PROMPT_VERSION,
        model: r.model,
        computed_at: now.toISOString(),
        ttl_until: ttl.toISOString(),
      };

      db.$client.prepare(
        "UPDATE companies SET future_score_cache_json = ?, last_enriched_at = ? WHERE id = ?",
      ).run(JSON.stringify(cache), now.toISOString(), input.company_id);

      return {
        output: {
          company_id: input.company_id,
          score_100: subsec.score_100,
          rubric_version: RUBRIC_VERSION,
          prompt_version: COMPANY_ENRICH_PROMPT_VERSION,
        },
        cost_usd: r.cost_usd,
      };
    },
  };
}
