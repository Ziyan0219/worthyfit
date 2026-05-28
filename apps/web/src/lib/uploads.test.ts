import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { existsSync, readFileSync, rmSync, mkdirSync, unlinkSync } from "node:fs";
import { createHash } from "node:crypto";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { openDb, closeDb } from "@worthyfit/db";
import { saveResumePdf } from "./uploads.js";

let dbPath: string;
let storageDir: string;

beforeEach(() => {
  const seed = `${Date.now()}-${Math.random()}`;
  dbPath = join(tmpdir(), `web-uploads-${seed}.db`);
  storageDir = join(tmpdir(), `web-uploads-storage-${seed}`);
  mkdirSync(storageDir, { recursive: true });
  process.env.DATABASE_URL = `file:${dbPath}`;
  process.env.STORAGE_DIR = storageDir;
  migrate(openDb({ path: dbPath }), {
    migrationsFolder: "../../packages/db/drizzle",
  });
});

afterEach(() => {
  closeDb();
  if (existsSync(dbPath)) unlinkSync(dbPath);
  rmSync(storageDir, { recursive: true, force: true });
  delete process.env.STORAGE_DIR;
});

describe("saveResumePdf", () => {
  it("writes the buffer under STORAGE_DIR, inserts a file_assets row, returns { id, sha256, storage_path }", async () => {
    const buf = Buffer.from("Alice Engineer — Postgres + TypeScript.\n", "utf-8");
    const expectedSha = createHash("sha256").update(buf).digest("hex");

    const res = await saveResumePdf(buf);

    expect(res.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(res.sha256).toBe(expectedSha);
    expect(res.storage_path.startsWith(storageDir)).toBe(true);
    expect(existsSync(res.storage_path)).toBe(true);
    expect(readFileSync(res.storage_path).equals(buf)).toBe(true);

    const row = openDb({ path: dbPath }).$client
      .prepare("SELECT id, kind, sha256, storage_path, bytes_size FROM file_assets WHERE id = ?")
      .get(res.id) as
      | { id: string; kind: string; sha256: string; storage_path: string; bytes_size: number }
      | undefined;
    expect(row).toBeTruthy();
    expect(row!.kind).toBe("resume_pdf");
    expect(row!.sha256).toBe(expectedSha);
    expect(row!.storage_path).toBe(res.storage_path);
    expect(row!.bytes_size).toBe(buf.length);
  });

  it("dedupes by sha256 — two calls with the same bytes return the same id and a single file_assets row", async () => {
    const buf = Buffer.from("identical bytes for dedupe test\n", "utf-8");
    const a = await saveResumePdf(buf);
    const b = await saveResumePdf(buf);
    expect(b.id).toBe(a.id);
    expect(b.sha256).toBe(a.sha256);
    expect(b.storage_path).toBe(a.storage_path);
    const count = openDb({ path: dbPath }).$client
      .prepare("SELECT COUNT(*) AS c FROM file_assets WHERE sha256 = ?")
      .get(a.sha256) as { c: number };
    expect(count.c).toBe(1);
  });
});
