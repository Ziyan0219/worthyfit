import { z } from "zod";
import { openDb, getFlag, setFlag } from "@worthyfit/db";
import type { StepDefinition } from "../step.js";
import type { StepRegistry } from "../registry.js";
import { runStepInline } from "../run_step_inline.js";

const InputSchema = z.object({});
const OutputSchema = z.object({
  companies_enriched: z.number().int().nonnegative(),
  founders_enriched: z.number().int().nonnegative(),
  already_warmed: z.boolean(),
});
type SeedWarmupInput = z.infer<typeof InputSchema>;
type SeedWarmupOutput = z.infer<typeof OutputSchema>;

export function seedWarmupStep(deps: { registry: StepRegistry }): StepDefinition<SeedWarmupInput, SeedWarmupOutput> {
  return {
    kind: "seed.warmup",
    inputSchema: InputSchema,
    outputSchema: OutputSchema,
    idempotencyKey: () => "seed.warmup:v1",
    handler: async ({ ctx }) => {
      const existing = await getFlag("seed_warmed_at");
      if (existing) {
        return {
          output: { companies_enriched: 0, founders_enriched: 0, already_warmed: true },
          cost_usd: 0,
        };
      }

      const db = openDb();
      const companies = db.$client.prepare("SELECT id FROM companies ORDER BY id").all() as Array<{ id: string }>;
      const founders = db.$client.prepare("SELECT id FROM founders ORDER BY id").all() as Array<{ id: string }>;

      let totalCost = 0;
      let cEn = 0;
      for (const c of companies) {
        const r = await runStepInline(deps.registry, {
          kind: "company.enrich.strong",
          input: { company_id: c.id },
          request_id: ctx.request_id,
          job_id: ctx.job_id ?? null,
        });
        totalCost += r.cost_usd;
        cEn += 1;
      }
      let fEn = 0;
      for (const f of founders) {
        const r = await runStepInline(deps.registry, {
          kind: "founder.enrich.strong",
          input: { founder_id: f.id },
          request_id: ctx.request_id,
          job_id: ctx.job_id ?? null,
        });
        totalCost += r.cost_usd;
        fEn += 1;
      }

      await setFlag("seed_warmed_at", new Date().toISOString());

      return {
        output: { companies_enriched: cEn, founders_enriched: fEn, already_warmed: false },
        cost_usd: totalCost,
      };
    },
  };
}
