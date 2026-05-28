"use server";

import { randomUUID } from "node:crypto";
import { enqueueJob, openDb } from "@worthyfit/db";
import { revalidatePath } from "next/cache";

const CONNECTION_SUGGEST_PROMPT_VERSION = "connection_suggest_v1" as const;
const OUTREACH_DRAFT_PROMPT_VERSION = "outreach_draft_v1" as const;

export async function suggestConnections(opts: {
  opportunity_id: string;
}): Promise<void> {
  await enqueueJob({
    kind: "connection.suggest",
    input: { opportunity_id: opts.opportunity_id },
    idempotency_key: `connection.suggest:${opts.opportunity_id}:${CONNECTION_SUGGEST_PROMPT_VERSION}`,
    request_id: randomUUID(),
  });
  revalidatePath(`/opportunities/${opts.opportunity_id}/connect`);
}

export async function draftOutreach(opts: {
  opportunity_id: string;
  target_id: string;
  kind: "cold_email" | "linkedin_note" | "follow_up";
}): Promise<void> {
  const profile = openDb().$client
    .prepare(
      `SELECT cp.id FROM career_profiles cp
         JOIN opportunities o ON o.user_id = cp.user_id
        WHERE o.id = ? AND cp.profile_version > 0
        ORDER BY cp.profile_version DESC LIMIT 1`,
    )
    .get(opts.opportunity_id) as { id: string } | undefined;
  if (!profile) throw new Error("no parsed profile available");
  await enqueueJob({
    kind: "outreach.draft",
    input: {
      target_id: opts.target_id,
      kind: opts.kind,
      opportunity_id: opts.opportunity_id,
      profile_id: profile.id,
    },
    idempotency_key: `outreach.draft:${opts.target_id}:${opts.kind}:${OUTREACH_DRAFT_PROMPT_VERSION}`,
    request_id: randomUUID(),
  });
  revalidatePath(`/opportunities/${opts.opportunity_id}/connect`);
}

/**
 * Sets outreach_messages.status to 'approved' or 'discarded'. The 'sent'
 * status is REJECTED at the DB layer by triggers added in Plan 3 Task 0a —
 * this action has no path to it, and the DB rejects it even if a future
 * regression tried.
 */
export async function setOutreachStatus(opts: {
  message_id: string;
  status: "approved" | "discarded";
  opportunity_id: string;
}): Promise<void> {
  openDb().$client
    .prepare("UPDATE outreach_messages SET status = ? WHERE id = ?")
    .run(opts.status, opts.message_id);
  revalidatePath(`/opportunities/${opts.opportunity_id}/connect`);
}
