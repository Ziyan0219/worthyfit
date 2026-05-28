import { randomUUID } from "node:crypto";
import type { DrizzleClient } from "@worthyfit/db";

// The better-sqlite3 Database type — exposed via the drizzle client's $client.
// Importing it this way avoids needing @types/better-sqlite3 in workflows.
type SqliteClient = DrizzleClient["$client"];

export type PipelineEventKind =
  | "decision_changed"
  | "stage_changed"
  | "thesis_generated"
  | "outreach_drafted"
  | "note_added";

export type ApplyPipelineEventOpts = {
  opportunity_id: string;
  kind: PipelineEventKind;
  payload: Record<string, unknown>;
  request_id: string;
  actor?: "user" | "workflow" | "agent";
};

/**
 * Synchronous helper that performs the spec §6.3 same-tx invariant
 * (pipeline_events insert + audit_logs insert in one transaction).
 *
 * MUST stay synchronous: it is called from inside better-sqlite3
 * transactions, which cannot await. Caller is expected to be inside
 * (or to wrap) a db.$client.transaction().
 */
export function applyPipelineEvent(
  client: SqliteClient,
  opts: ApplyPipelineEventOpts,
): { event_id: string; audit_id: string } {
  const event_id = randomUUID();
  const audit_id = randomUUID();
  const now = new Date().toISOString();
  const payloadJson = JSON.stringify(opts.payload);

  client
    .prepare(
      `INSERT INTO pipeline_events (id, opportunity_id, kind, payload_json, request_id, created_at)
       VALUES (@id, @opp, @kind, @payload, @req, @now)`,
    )
    .run({
      id: event_id,
      opp: opts.opportunity_id,
      kind: opts.kind,
      payload: payloadJson,
      req: opts.request_id,
      now,
    });

  client
    .prepare(
      `INSERT INTO audit_logs
         (id, actor, action, target_kind, target_id, payload_json, request_id, created_at)
       VALUES (@id, @actor, @action, 'opportunity', @target, @payload, @req, @now)`,
    )
    .run({
      id: audit_id,
      actor: opts.actor ?? "workflow",
      action: `pipeline.event:${opts.kind}`,
      target: opts.opportunity_id,
      payload: payloadJson,
      req: opts.request_id,
      now,
    });

  return { event_id, audit_id };
}
