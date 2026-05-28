"use server";

import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { enqueueJob, openDb, writeAuditLog } from "@worthyfit/db";
import { saveResumePdf } from "../../lib/uploads.js";

const DEFAULT_USER_ID = "default-user-v0";

export async function getOrCreateDefaultUserId(): Promise<string> {
  const db = openDb();
  const row = db.$client
    .prepare("SELECT id FROM users WHERE id = ?")
    .get(DEFAULT_USER_ID) as { id: string } | undefined;
  if (row) return row.id;
  db.$client
    .prepare("INSERT INTO users (id, created_at) VALUES (?, ?)")
    .run(DEFAULT_USER_ID, new Date().toISOString());
  return DEFAULT_USER_ID;
}

export async function uploadResume(formData: FormData): Promise<void> {
  const file = formData.get("resume");
  if (!(file instanceof File)) throw new Error("no file uploaded");
  if (file.size === 0) throw new Error("uploaded file is empty");
  if (file.size > 10 * 1024 * 1024) throw new Error("file exceeds 10 MB");

  const userId = await getOrCreateDefaultUserId();
  const buf = Buffer.from(await file.arrayBuffer());
  const asset = await saveResumePdf(buf);

  const profileId = randomUUID();
  const now = new Date().toISOString();
  // Plan 2 resume.parse will bump profile_version on success and overwrite
  // parsed_json. Initial row exists so the /onboard polling page can look it
  // up by profileId before the parse job completes.
  openDb().$client.prepare(`
    INSERT INTO career_profiles (
      id, user_id, profile_version, raw_resume_text, parsed_json,
      parser_prompt_version, parser_model, parser_cost_usd,
      created_at, updated_at
    )
    VALUES (?, ?, 0, '', '{}', '', 'pending', 0, ?, ?)
  `).run(profileId, userId, now, now);

  const requestId = randomUUID();
  await enqueueJob({
    kind: "resume.parse",
    input: { profile_id: profileId, user_id: userId, file_asset_id: asset.id },
    idempotency_key: `resume.parse:${profileId}:${asset.sha256}`,
    request_id: requestId,
  });

  await writeAuditLog({
    actor: "user",
    action: "resume_uploaded",
    target_kind: "career_profile",
    target_id: profileId,
    payload: { sha256: asset.sha256, file_asset_id: asset.id },
    request_id: requestId,
  });

  redirect(`/onboard?profile=${profileId}&request=${requestId}`);
}
