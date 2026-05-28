import { createHash } from "node:crypto";
import { z } from "zod";
import { openDb } from "@worthyfit/db";
import type { StepDefinition } from "../step.js";
import { applyPipelineEvent } from "../lib/apply_pipeline_event.js";

const InputSchema = z.object({
  opportunity_id: z.string().min(1),
  kind: z.enum([
    "decision_changed",
    "stage_changed",
    "thesis_generated",
    "outreach_drafted",
    "note_added",
  ]),
  payload: z.record(z.unknown()),
});
const OutputSchema = z.object({
  event_id: z.string(),
});
type PipelineEventLogInput = z.infer<typeof InputSchema>;
type PipelineEventLogOutput = z.infer<typeof OutputSchema>;

function hashPayload(p: unknown): string {
  return createHash("sha256").update(JSON.stringify(p)).digest("hex").slice(0, 16);
}

export function pipelineEventLogStep(): StepDefinition<PipelineEventLogInput, PipelineEventLogOutput> {
  return {
    kind: "pipeline.event.log",
    inputSchema: InputSchema,
    outputSchema: OutputSchema,
    // The pipeline event log is an action ledger — every distinct user action
    // should yield a new event. We include the request_id so consecutive
    // user actions with identical opportunity/kind/payload (toggle back and
    // forth, dedupe-by-payload-only would suppress) each produce a row.
    // The runner's `runStepInline` idempotency cache then dedupes only
    // accidental retries within the SAME request.
    idempotencyKey: ({ opportunity_id, kind, payload }, ctx) =>
      `pipeline.event.log:${opportunity_id}:${kind}:${hashPayload(payload)}:${ctx?.request_id ?? ""}`,
    handler: async ({ input, ctx }) => {
      const db = openDb();
      // Spec §6.3 same-tx invariant is enforced by applyPipelineEvent's two
      // inserts living inside one db.$client.transaction(). The helper is
      // synchronous on purpose — better-sqlite3 transactions cannot await.
      let event_id = "";
      const tx = db.$client.transaction(() => {
        const r = applyPipelineEvent(db.$client, {
          opportunity_id: input.opportunity_id,
          kind: input.kind,
          payload: input.payload,
          request_id: ctx.request_id,
          actor: "workflow",
        });
        event_id = r.event_id;
      });
      tx();

      return { output: { event_id }, cost_usd: 0 };
    },
  };
}
