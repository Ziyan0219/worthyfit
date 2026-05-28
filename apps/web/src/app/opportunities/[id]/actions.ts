"use server";

import { randomUUID } from "node:crypto";
import { openDb } from "@worthyfit/db";
import { applyPipelineEvent } from "@worthyfit/workflows";
import { revalidatePath } from "next/cache";

type Decision = "feed" | "watching" | "low_cost_apply" | "deep_apply" | "skipped";
type Stage =
  | "not_started"
  | "preparing"
  | "applied"
  | "follow_up"
  | "interview"
  | "offer"
  | "rejected"
  | "closed";

// Spec §6.3 invariant: choosing 'Deep Apply' sets decision_status='deep_apply'
// AND pipeline_stage='preparing'. Other decisions leave pipeline_stage alone
// — the user may be deciding *after* the funnel already moved on.
const STAGE_ON_DEEP_APPLY: Stage = "preparing";

export async function setDecision(opts: {
  opportunity_id: string;
  decision: Decision;
}): Promise<void> {
  const db = openDb();
  const request_id = randomUUID();
  const now = new Date().toISOString();

  const current = db.$client
    .prepare("SELECT decision_status, pipeline_stage FROM opportunities WHERE id = ?")
    .get(opts.opportunity_id) as
    | { decision_status: string; pipeline_stage: string }
    | undefined;
  if (!current) throw new Error(`opportunity not found: ${opts.opportunity_id}`);

  // All four writes commit or roll back together. better-sqlite3's
  // transaction MUST stay synchronous — applyPipelineEvent is intentionally
  // sync to match.
  const tx = db.$client.transaction(() => {
    db.$client
      .prepare(
        `UPDATE opportunities
            SET decision_status = @ds,
                pipeline_stage  = CASE WHEN @ds = 'deep_apply' THEN @stage ELSE pipeline_stage END,
                updated_at      = @now
          WHERE id = @id`,
      )
      .run({
        id: opts.opportunity_id,
        ds: opts.decision,
        stage: STAGE_ON_DEEP_APPLY,
        now,
      });

    applyPipelineEvent(db.$client, {
      opportunity_id: opts.opportunity_id,
      kind: "decision_changed",
      payload: { from: current.decision_status, to: opts.decision },
      request_id,
      actor: "user",
    });

    if (
      opts.decision === "deep_apply" &&
      current.pipeline_stage !== STAGE_ON_DEEP_APPLY
    ) {
      applyPipelineEvent(db.$client, {
        opportunity_id: opts.opportunity_id,
        kind: "stage_changed",
        payload: { from: current.pipeline_stage, to: STAGE_ON_DEEP_APPLY },
        request_id,
        actor: "user",
      });
    }
  });
  tx();

  revalidatePath(`/opportunities/${opts.opportunity_id}`);
  revalidatePath("/feed");
  revalidatePath("/pipeline");
}

export async function setStage(opts: {
  opportunity_id: string;
  stage: Stage;
}): Promise<void> {
  const db = openDb();
  const request_id = randomUUID();
  const now = new Date().toISOString();

  const current = db.$client
    .prepare("SELECT pipeline_stage FROM opportunities WHERE id = ?")
    .get(opts.opportunity_id) as { pipeline_stage: string } | undefined;
  if (!current) throw new Error(`opportunity not found: ${opts.opportunity_id}`);
  if (current.pipeline_stage === opts.stage) return;

  const tx = db.$client.transaction(() => {
    db.$client
      .prepare(
        "UPDATE opportunities SET pipeline_stage = ?, updated_at = ? WHERE id = ?",
      )
      .run(opts.stage, now, opts.opportunity_id);

    applyPipelineEvent(db.$client, {
      opportunity_id: opts.opportunity_id,
      kind: "stage_changed",
      payload: { from: current.pipeline_stage, to: opts.stage },
      request_id,
      actor: "user",
    });
  });
  tx();

  revalidatePath("/pipeline");
  revalidatePath(`/opportunities/${opts.opportunity_id}`);
}
