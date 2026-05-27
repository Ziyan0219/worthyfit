import { randomUUID } from "node:crypto";
import { openDb } from "./client.js";

export type RecordFileAssetInput = {
  kind: "resume_pdf" | "generated_artifact";
  sha256: string;
  storage_path: string;
  bytes_size: number;
};

export async function recordFileAsset(
  i: RecordFileAssetInput,
): Promise<{ id: string }> {
  const db = openDb();
  const existing = db.$client
    .prepare(`SELECT id FROM file_assets WHERE sha256 = ?`)
    .get(i.sha256) as { id: string } | undefined;
  if (existing) return { id: existing.id };
  const id = randomUUID();
  db.$client.prepare(`
    INSERT INTO file_assets (id, kind, sha256, storage_path, bytes_size, created_at)
    VALUES (@id, @kind, @sha256, @storage_path, @bytes_size, @created_at)
  `).run({
    id,
    kind: i.kind,
    sha256: i.sha256,
    storage_path: i.storage_path,
    bytes_size: i.bytes_size,
    created_at: new Date().toISOString(),
  });
  return { id };
}
