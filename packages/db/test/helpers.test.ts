import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { existsSync, unlinkSync } from "node:fs";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { openDb, closeDb } from "../src/client.js";
import { writeAuditLog } from "../src/audit.js";
import { writeAiInvocation } from "../src/ai_invocations.js";
import { setFlag, getFlag } from "../src/runtime_flags.js";
import { recordFileAsset } from "../src/file_assets.js";

let path: string;
beforeEach(() => {
  path = join(tmpdir(), `wf-helpers-${Date.now()}-${Math.random()}.db`);
  migrate(openDb({ path }), { migrationsFolder: "./drizzle" });
});
afterEach(() => {
  closeDb();
  if (existsSync(path)) unlinkSync(path);
});

describe("writeAuditLog", () => {
  it("inserts and returns id", async () => {
    const r = await writeAuditLog({
      actor: "workflow",
      action: "test.action",
      target_kind: "job",
      target_id: "j1",
      payload: { ok: true },
      request_id: randomUUID(),
    });
    expect(r.id).toBeTruthy();
  });
});

describe("writeAiInvocation", () => {
  it("persists status + cost", async () => {
    const r = await writeAiInvocation({
      purpose: "resume.parse",
      provider: "fixture",
      model: "fixture-v1",
      tier: "cheap",
      prompt_version: "v1",
      input_hash: "abc",
      output: { ok: true },
      status: "ok",
      tokens_in: 100,
      tokens_out: 50,
      cost_usd: 0.001,
      latency_ms: 12,
      request_id: randomUUID(),
    });
    expect(r.id).toBeTruthy();
  });
});

describe("runtime_flags", () => {
  it("setFlag + getFlag round-trip", async () => {
    await setFlag("seed_warmed_at", "2026-05-27T00:00:00Z");
    expect(await getFlag("seed_warmed_at")).toBe("2026-05-27T00:00:00Z");
  });

  it("getFlag returns null if absent", async () => {
    expect(await getFlag("nonexistent")).toBeNull();
  });
});

describe("file_assets", () => {
  it("recordFileAsset returns id and is idempotent on sha256", async () => {
    const a = await recordFileAsset({
      kind: "resume_pdf",
      sha256: "0".repeat(64),
      storage_path: "./storage/foo.pdf",
      bytes_size: 100,
    });
    const b = await recordFileAsset({
      kind: "resume_pdf",
      sha256: "0".repeat(64),
      storage_path: "./storage/foo.pdf",
      bytes_size: 100,
    });
    expect(b.id).toBe(a.id);
  });
});
