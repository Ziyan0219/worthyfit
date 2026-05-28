import { z } from "zod";
import { openDb } from "@worthyfit/db";
import { RUBRIC_VERSION } from "@worthyfit/shared";
import type { StepDefinition } from "../step.js";
import type { StepRegistry } from "../registry.js";
import { runStepInline } from "../run_step_inline.js";

const InputSchema = z.object({
  user_id: z.string().min(1),
  profile_id: z.string().min(1),
  top_n: z.number().int().positive().default(20),
});
const OutputSchema = z.object({
  user_id: z.string(),
  roles_scored: z.number().int().nonnegative(),
  top_opportunity_ids: z.array(z.string()),
});
type FeedGenerateInput = z.infer<typeof InputSchema>;
type FeedGenerateOutput = z.infer<typeof OutputSchema>;

function utcDate(): string {
  return new Date().toISOString().slice(0, 10);
}

export function feedGenerateStep(deps: { registry: StepRegistry }): StepDefinition<FeedGenerateInput, FeedGenerateOutput> {
  return {
    kind: "feed.generate",
    inputSchema: InputSchema,
    outputSchema: OutputSchema,
    tierHint: "cheap",
    idempotencyKey: ({ user_id }) =>
      `feed.generate:${user_id}:${utcDate()}:${RUBRIC_VERSION}`,
    handler: async ({ input, ctx }) => {
      const db = openDb();
      const roles = db.$client.prepare("SELECT id FROM roles ORDER BY id").all() as Array<{ id: string }>;

      const scored: Array<{ opp_id: string; final_score: number }> = [];
      for (const r of roles) {
        const result = await runStepInline(deps.registry, {
          kind: "opportunity.score",
          input: { user_id: input.user_id, role_id: r.id, profile_id: input.profile_id },
          request_id: ctx.request_id,
          job_id: ctx.job_id ?? null,
        });
        const out = result.output as { opportunity_id: string; final_score: number };
        scored.push({ opp_id: out.opportunity_id, final_score: out.final_score });
      }

      scored.sort((a, b) => b.final_score - a.final_score);
      const top = scored.slice(0, input.top_n);
      const now = new Date().toISOString();
      for (const s of top) {
        db.$client
          .prepare("UPDATE opportunities SET decision_status='feed', updated_at=? WHERE id=?")
          .run(now, s.opp_id);
      }

      return {
        output: {
          user_id: input.user_id,
          roles_scored: roles.length,
          top_opportunity_ids: top.map((s) => s.opp_id),
        },
        cost_usd: 0,
      };
    },
  };
}
