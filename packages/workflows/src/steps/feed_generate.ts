import { z } from "zod";
import { getFlag, openDb } from "@worthyfit/db";
import { RUBRIC_VERSION, WorthyfitError } from "@worthyfit/shared";
import type { StepDefinition } from "../step.js";
import type { StepRegistry } from "../registry.js";
import { runStepInline } from "../run_step_inline.js";

const InputSchema = z.object({
  user_id: z.string().min(1),
  profile_id: z.string().min(1),
  top_n: z.number().int().positive(),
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
    // Key must include every input that can change the result. Without
    // profile_version, a resume edit on the same day would silently return
    // the prior feed from step_results. Without top_n, callers asking for a
    // larger feed would get the cached smaller one. profile_id is included
    // for the same reason (a user might have multiple profiles in v1).
    idempotencyKey: ({ user_id, profile_id, top_n }) => {
      const row = openDb().$client
        .prepare("SELECT profile_version FROM career_profiles WHERE id = ?")
        .get(profile_id) as { profile_version: number } | undefined;
      const v = row?.profile_version ?? 0;
      const seedState = openDb().$client
        .prepare(`
          SELECT
            (SELECT COUNT(*) FROM roles) AS roles,
            (SELECT COUNT(*) FROM roles WHERE jd_parsed_json IS NOT NULL) AS parsed_roles,
            (SELECT COUNT(*) FROM runtime_flags WHERE key = 'seed_warmed_at') AS warmed
        `)
        .get() as { roles: number; parsed_roles: number; warmed: number };
      return `feed.generate:${user_id}:${profile_id}:v${v}:n${top_n}:${utcDate()}:${RUBRIC_VERSION}:seed${seedState.roles}:parsed${seedState.parsed_roles}:warm${seedState.warmed}:bootv2`;
    },
    handler: async ({ input, ctx }) => {
      const db = openDb();
      let roles = db.$client.prepare("SELECT id, jd_parsed_json FROM roles ORDER BY id").all() as Array<{ id: string; jd_parsed_json: string | null }>;

      if (roles.length === 0 && deps.registry.has("role.seed.import")) {
        await runStepInline(deps.registry, {
          kind: "role.seed.import",
          input: {},
          request_id: ctx.request_id,
          job_id: ctx.job_id ?? null,
        });
        roles = db.$client.prepare("SELECT id, jd_parsed_json FROM roles ORDER BY id").all() as Array<{ id: string; jd_parsed_json: string | null }>;
      }

      if (roles.length === 0) {
        throw new WorthyfitError("not_found", "feed.generate cannot score: no roles available after seed bootstrap");
      }

      if (deps.registry.has("role.parse")) {
        for (const r of roles.filter((role) => !role.jd_parsed_json)) {
          await runStepInline(deps.registry, {
            kind: "role.parse",
            input: { role_id: r.id },
            request_id: ctx.request_id,
            job_id: ctx.job_id ?? null,
          });
        }
      }

      const warmedAt = await getFlag("seed_warmed_at");
      if (!warmedAt && deps.registry.has("seed.warmup")) {
        await runStepInline(deps.registry, {
          kind: "seed.warmup",
          input: {},
          request_id: ctx.request_id,
          job_id: ctx.job_id ?? null,
        });
      }

      roles = db.$client.prepare("SELECT id, jd_parsed_json FROM roles ORDER BY id").all() as Array<{ id: string; jd_parsed_json: string | null }>;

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
      const topIds = new Set(top.map((s) => s.opp_id));
      const now = new Date().toISOString();

      // top_n must actually limit what the UI sees as "feed". opportunity.score
      // inserts new rows with the schema default decision_status='feed'; if we
      // only promoted the top N (a no-op), every scored role would still show
      // up in the Daily Worthy Feed. So we explicitly demote non-top scored
      // opportunities to 'watching' and (re-)promote the top N to 'feed'.
      //
      // We only touch rows that are currently 'feed' or 'watching' — those
      // are the system-managed states. User-driven transitions to
      // low_cost_apply/deep_apply/skipped are preserved.
      const tx = db.$client.transaction(() => {
        for (const s of scored) {
          const wantFeed = topIds.has(s.opp_id);
          db.$client.prepare(`
            UPDATE opportunities
            SET decision_status = @target, updated_at = @now
            WHERE id = @id AND decision_status IN ('feed', 'watching')
          `).run({ id: s.opp_id, target: wantFeed ? "feed" : "watching", now });
        }
      });
      tx();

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
