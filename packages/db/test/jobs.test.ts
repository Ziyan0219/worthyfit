import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { existsSync, unlinkSync } from "node:fs";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { openDb, closeDb } from "../src/client.js";
import { enqueueJob, claimNextJob, recoverStaleJobs } from "../src/jobs.js";

let path: string;

beforeEach(() => {
  path = join(tmpdir(), `wf-jobs-test-${Date.now()}-${Math.random()}.db`);
  const db = openDb({ path });
  migrate(db, { migrationsFolder: "./drizzle" });
});

afterEach(() => {
  closeDb();
  if (existsSync(path)) unlinkSync(path);
});

describe("enqueueJob + claimNextJob", () => {
  it("enqueue then claim returns the same row", async () => {
    const job = await enqueueJob({
      kind: "resume.parse",
      input: { profile_id: "p1", file_asset_id: "fa1" },
      idempotency_key: "resume.parse:p1:hash1",
      request_id: randomUUID(),
    });
    const claimed = await claimNextJob({ worker_id: "w1", lock_for_ms: 60_000 });
    expect(claimed?.id).toBe(job.id);
    expect(claimed?.status).toBe("running");
  });

  it("INSERT OR IGNORE makes second enqueue a no-op", async () => {
    const a = await enqueueJob({
      kind: "x", input: {}, idempotency_key: "k1", request_id: randomUUID(),
    });
    const b = await enqueueJob({
      kind: "x", input: {}, idempotency_key: "k1", request_id: randomUUID(),
    });
    expect(b.id).toBe(a.id);
  });

  it("claim respects priority DESC then id ASC", async () => {
    await enqueueJob({ kind: "a", input: {}, idempotency_key: "ka", priority: 0, request_id: randomUUID() });
    const hi = await enqueueJob({
      kind: "b", input: {}, idempotency_key: "kb", priority: 5, request_id: randomUUID(),
    });
    const claimed = await claimNextJob({ worker_id: "w1", lock_for_ms: 60_000 });
    expect(claimed?.id).toBe(hi.id);
  });

  it("no pending job → claim returns null", async () => {
    const c = await claimNextJob({ worker_id: "w1", lock_for_ms: 60_000 });
    expect(c).toBeNull();
  });

  it("recoverStaleJobs resets jobs whose lock has expired", async () => {
    await enqueueJob({
      kind: "x", input: {}, idempotency_key: "k1", request_id: randomUUID(),
    });
    const claimed = await claimNextJob({ worker_id: "w1", lock_for_ms: -1 });
    expect(claimed?.status).toBe("running");
    const n = await recoverStaleJobs();
    expect(n).toBe(1);
    const back = await claimNextJob({ worker_id: "w2", lock_for_ms: 60_000 });
    expect(back?.id).toBe(claimed?.id);
  });
});
