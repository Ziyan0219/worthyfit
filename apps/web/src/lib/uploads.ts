import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync, existsSync } from "node:fs";
import { resolve, join } from "node:path";
import { recordFileAsset, openDb } from "@worthyfit/db";

function storageDir(): string {
  // STORAGE_DIR overrides for tests; default ./storage relative to cwd
  // (apps/web during `next dev`).
  return resolve(process.env.STORAGE_DIR ?? "./storage");
}

export type SavedResume = {
  id: string;
  sha256: string;
  storage_path: string;
};

export async function saveResumePdf(buf: Buffer): Promise<SavedResume> {
  const sha256 = createHash("sha256").update(buf).digest("hex");

  // Dedupe: if we already have this sha256, reuse the existing file_assets row
  // and its on-disk path. Avoids both a redundant disk write and the
  // INSERT-no-op that recordFileAsset would otherwise perform.
  const existing = openDb().$client
    .prepare("SELECT id, storage_path FROM file_assets WHERE sha256 = ?")
    .get(sha256) as { id: string; storage_path: string } | undefined;
  if (existing) {
    return { id: existing.id, sha256, storage_path: existing.storage_path };
  }

  const dir = storageDir();
  mkdirSync(dir, { recursive: true });
  const storage_path = join(dir, `${sha256}.pdf`);
  if (!existsSync(storage_path)) {
    writeFileSync(storage_path, buf);
  }

  const { id } = await recordFileAsset({
    kind: "resume_pdf",
    sha256,
    storage_path,
    bytes_size: buf.length,
  });
  return { id, sha256, storage_path };
}
