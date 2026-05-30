"use server";

import { randomUUID } from "node:crypto";
import { enqueueJob, openDb } from "@worthyfit/db";
import { revalidatePath } from "next/cache";
import { RUBRIC_VERSION } from "@worthyfit/shared";

export async function refreshFeed(opts: {
  user_id: string;
  profile_id: string | null;
}): Promise<void> {
  if (!opts.profile_id) {
    // Nothing to feed-generate against yet — no-op.
    revalidatePath("/feed");
    return;
  }
  const profileVersion = openDb().$client
    .prepare("SELECT profile_version FROM career_profiles WHERE id = ?")
    .get(opts.profile_id) as { profile_version: number } | undefined;
  if (!profileVersion) {
    revalidatePath("/feed");
    return;
  }
  const TOP_N = 10;
  const today = new Date().toISOString().slice(0, 10);
  // feed.generate idempotency key embeds profile_version + top_n
  // (Plan 2 P2 fix). Re-enqueueing while a previous run is still pending
  // is a no-op via INSERT OR IGNORE.
  await enqueueJob({
    kind: "feed.generate",
    input: { user_id: opts.user_id, profile_id: opts.profile_id, top_n: TOP_N },
    idempotency_key: `feed.generate:${opts.user_id}:${opts.profile_id}:v${profileVersion.profile_version}:n${TOP_N}:${today}:${RUBRIC_VERSION}:bootstrap-v2`,
    request_id: randomUUID(),
  });
  revalidatePath("/feed");
}
