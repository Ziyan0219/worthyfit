import { randomUUID, createHash } from "node:crypto";
import { z } from "zod";
import { openDb } from "@worthyfit/db";
import type { StepDefinition } from "../step.js";

const InputSchema = z.object({
  opportunity_id: z.string().min(1),
  kind: z.enum(["decision_changed", "stage_changed", "thesis_generated", "outreach_drafted", "note_added"]),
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
      const id = randomUUID();
      const auditId = randomUUID();
      const now = new Date().toISOString();
      const payloadJson = JSON.stringify(input.payload);

      // Spec §6.3: pipeline_events insert + audit_logs insert MUST be in the
      // same SQLite transaction so a failed audit cannot leave an orphan event.
      const tx = db.$client.transaction(() => {
        db.$client.prepare(`
          INSERT INTO pipeline_events (id, opportunity_id, kind, payload_json, request_id, created_at)
          VALUES (@id, @opp, @kind, @payload, @req, @now)
        `).run({
          id,
          opp: input.opportunity_id,
          kind: input.kind,
          payload: payloadJson,
          req: ctx.request_id,
          now,
        });
        db.$client.prepare(`
          INSERT INTO audit_logs
            (id, actor, action, target_kind, target_id, payload_json, request_id, created_at)
          VALUES (@id, 'workflow', @action, 'opportunity', @target, @payload, @req, @now)
        `).run({
          id: auditId,
          action: `pipeline.event:${input.kind}`,
          target: input.opportunity_id,
          payload: payloadJson,
          req: ctx.request_id,
          now,
        });
      });
      tx();

      return { output: { event_id: id }, cost_usd: 0 };
    },
  };
}
