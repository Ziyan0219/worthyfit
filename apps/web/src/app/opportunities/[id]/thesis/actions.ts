"use server";

import { randomUUID } from "node:crypto";
import { enqueueJob } from "@worthyfit/db";
import { revalidatePath } from "next/cache";

const THESIS_DRAFT_PROMPT_VERSION = "thesis_draft_v1" as const;
const RUBRIC_VERSION = "v0.1.0" as const;

/**
 * Enqueues thesis.draft if not already enqueued/completed for this opportunity
 * at the current prompt + rubric version. The step's own idempotency key
 * (in packages/workflows) absorbs duplicate requests.
 */
export async function enqueueThesisDraft(opts: {
  opportunity_id: string;
}): Promise<{ request_id: string }> {
  const request_id = randomUUID();
  await enqueueJob({
    kind: "thesis.draft",
    input: { opportunity_id: opts.opportunity_id },
    idempotency_key: `thesis.draft:${opts.opportunity_id}:${THESIS_DRAFT_PROMPT_VERSION}:${RUBRIC_VERSION}`,
    request_id,
  });
  revalidatePath(`/opportunities/${opts.opportunity_id}/thesis`);
  return { request_id };
}
