import { createHash } from "node:crypto";
import { z } from "zod";
import {
  HuaweiRubric,
  RUBRIC_VERSION,
  SchemaValidationError,
  WorthyfitError,
} from "@worthyfit/shared";
import { capHuaweiRubric, founderQualitySubsection } from "@worthyfit/scoring";
import { openDb } from "@worthyfit/db";
import type { Router } from "@worthyfit/ai";
import type { StepDefinition } from "../step.js";
import { FOUNDER_ENRICH_PROMPT_VERSION, buildFounderEnrichPrompt } from "../prompts/founder_enrich.js";

const InputSchema = z.object({ founder_id: z.string().min(1) });
const OutputSchema = z.object({
  founder_id: z.string(),
  score_100: z.number().min(0).max(100),
  rubric_version: z.string(),
  prompt_version: z.string(),
});
type FounderEnrichInput = z.infer<typeof InputSchema>;
type FounderEnrichOutput = z.infer<typeof OutputSchema>;

const PLACEHOLDER_IDENTITY = {
  full_name: "",
  email: { value: "", sensitive: true },
  phone: { value: "", sensitive: true },
  address: { value: "", sensitive: true },
  links: [] as { value: string; sensitive: boolean }[],
};
const CACHE_TTL_DAYS = 30;

export function founderEnrichStrongStep(deps: { router: Router }): StepDefinition<FounderEnrichInput, FounderEnrichOutput> {
  return {
    kind: "founder.enrich.strong",
    inputSchema: InputSchema,
    outputSchema: OutputSchema,
    tierHint: "strong",
    idempotencyKey: ({ founder_id }) =>
      `founder.enrich.strong:${founder_id}:${RUBRIC_VERSION}:${FOUNDER_ENRICH_PROMPT_VERSION}`,
    handler: async ({ input, ctx }) => {
      const db = openDb();
      const row = db.$client
        .prepare(`
          SELECT f.name AS fname, f.linkedin AS flink, f.signal_notes AS fnotes,
                 c.name AS cname, c.id AS cid
            FROM founders f JOIN companies c ON c.id = f.company_id
           WHERE f.id = ?
        `)
        .get(input.founder_id) as
        | { fname: string; flink: string | null; fnotes: string | null; cname: string; cid: string }
        | undefined;
      if (!row) throw new WorthyfitError("not_found", `founder not found: ${input.founder_id}`);

      const prompt = buildFounderEnrichPrompt({
        name: row.fname,
        linkedin: row.flink,
        signal_notes: row.fnotes,
        company_name: row.cname,
      });
      const input_hash = createHash("sha256").update(prompt).digest("hex");

      const r = await deps.router.invoke({
        purpose: "founder.enrich.strong",
        tier: "strong",
        prompt_version: FOUNDER_ENRICH_PROMPT_VERSION,
        prompt,
        input_hash,
        request_id: ctx.request_id,
        job_id: ctx.job_id ?? null,
        identity: PLACEHOLDER_IDENTITY,
        bypass_for_resume_parse: false,
      });

      const parsed = HuaweiRubric.safeParse(r.output);
      if (!parsed.success) {
        throw new SchemaValidationError(`founder.enrich.strong output not Huawei: ${parsed.error.message}`);
      }
      const capped = capHuaweiRubric(parsed.data);
      const subsec = founderQualitySubsection(capped);

      const now = new Date();
      const ttl = new Date(now.getTime() + CACHE_TTL_DAYS * 86_400_000);
      const cache = {
        rubric_version: RUBRIC_VERSION,
        score_100: subsec.score_100,
        raw_json: capped,
        evidence: subsec.evidence,
        confidence: subsec.confidence,
        missing_info: subsec.missing_info,
        prompt_version: FOUNDER_ENRICH_PROMPT_VERSION,
        model: r.model,
        computed_at: now.toISOString(),
        ttl_until: ttl.toISOString(),
      };

      db.$client.prepare(
        "UPDATE founders SET quality_score_cache_json = ? WHERE id = ?",
      ).run(JSON.stringify(cache), input.founder_id);

      return {
        output: {
          founder_id: input.founder_id,
          score_100: subsec.score_100,
          rubric_version: RUBRIC_VERSION,
          prompt_version: FOUNDER_ENRICH_PROMPT_VERSION,
        },
        cost_usd: r.cost_usd,
      };
    },
  };
}
