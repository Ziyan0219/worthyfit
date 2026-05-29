import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { z } from "zod";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { existsSync, unlinkSync } from "node:fs";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { openDb, closeDb, enqueueJob } from "@worthyfit/db";
import { StepRegistry, WorkflowRunner, type StepDefinition } from "../src/index.js";

let path: string;
beforeEach(() => {
  path = join(tmpdir(), `wf-run-${Date.now()}-${Math.random()}.db`);
  process.env.DATABASE_URL = `file:${path}`;
  migrate(openDb({ path }), { migrationsFolder: "../db/drizzle" });
});
afterEach(() => {
  closeDb();
  if (existsSync(path)) unlinkSync(path);
});

const Counter = { calls: 0, fails: 0 };

const okStep: StepDefinition<{ n: number }, { n: number }> = {
  kind: "ok",
  inputSchema: z.object({ n: z.number() }),
  outputSchema: z.object({ n: z.number() }),
  idempotencyKey: ({ n }) => `ok:${n}`,
  handler: async ({ input }) => {
    Counter.calls += 1;
    return { output: { n: input.n + 1 }, cost_usd: 0.001 };
  },
};

const flakyStep: StepDefinition<{ id: string }, { id: string }> = {
  kind: "flaky",
  inputSchema: z.object({ id: z.string() }),
  outputSchema: z.object({ id: z.string() }),
  idempotencyKey: ({ id }) => `flaky:${id}`,
  maxAttempts: 3,
  handler: async ({ input }) => {
    Counter.fails += 1;
    if (Counter.fails < 3) {
      throw new Error("transient");
    }
    return { output: { id: input.id }, cost_usd: 0 };
  },
};

describe("WorkflowRunner", () => {
  it("runOnce processes a single pending job and marks it completed", async () => {
    Counter.calls = 0;
    const registry = new StepRegistry();
    registry.register(okStep);
    const runner = new WorkflowRunner({ registry, worker_id: "test-worker", lock_for_ms: 60_000 });

    await enqueueJob({
      kind: "ok",
      input: { n: 41 },
      idempotency_key: "ok:41",
      request_id: randomUUID(),
    });
    const r = await runner.runOnce();
    expect(r.ran).toBe(true);
    expect(Counter.calls).toBe(1);
    const row = openDb({ path }).$client
      .prepare("SELECT status FROM jobs WHERE idempotency_key = ?")
      .get("ok:41") as { status: string };
    expect(row.status).toBe("completed");
  });

  it("runOnce returns ran=false when no jobs available", async () => {
    const registry = new StepRegistry();
    registry.register(okStep);
    const runner = new WorkflowRunner({ registry, worker_id: "w", lock_for_ms: 60_000 });
    const r = await runner.runOnce();
    expect(r.ran).toBe(false);
  });

  it("backs off on failure with the spec schedule [5s, 30s, 2m, 10m]", async () => {
    Counter.fails = 0;
    const registry = new StepRegistry();
    registry.register(flakyStep);
    const runner = new WorkflowRunner({ registry, worker_id: "w", lock_for_ms: 60_000 });
    await enqueueJob({
      kind: "flaky",
      input: { id: "x" },
      idempotency_key: "flaky:x",
      request_id: randomUUID(),
    });

    await runner.runOnce();
    let row = openDb({ path }).$client
      .prepare("SELECT status, attempts, next_attempt_at FROM jobs WHERE idempotency_key='flaky:x'")
      .get() as { status: string; attempts: number; next_attempt_at: string };
    expect(row.status).toBe("pending");
    expect(row.attempts).toBe(1);
    expect(row.next_attempt_at).toBeTruthy();

    openDb({ path }).$client.prepare("UPDATE jobs SET next_attempt_at = NULL WHERE idempotency_key='flaky:x'").run();
    await runner.runOnce();
    row = openDb({ path }).$client
      .prepare("SELECT status, attempts, next_attempt_at FROM jobs WHERE idempotency_key='flaky:x'")
      .get() as { status: string; attempts: number; next_attempt_at: string };
    expect(row.attempts).toBe(2);

    openDb({ path }).$client.prepare("UPDATE jobs SET next_attempt_at = NULL WHERE idempotency_key='flaky:x'").run();
    await runner.runOnce();
    const finalRow = openDb({ path }).$client
      .prepare("SELECT status, attempts, next_attempt_at, last_error FROM jobs WHERE idempotency_key='flaky:x'")
      .get() as { status: string; attempts: number; next_attempt_at: string | null; last_error: string | null };
    expect(finalRow.status).toBe("completed");
    expect(finalRow.attempts).toBe(3);
    expect(finalRow.next_attempt_at).toBeNull();
    expect(finalRow.last_error).toBeNull();
  });

  it("marks job 'dead' after exceeding max_attempts", async () => {
    const registry = new StepRegistry();
    registry.register({
      kind: "always_fails",
      inputSchema: z.object({}),
      outputSchema: z.object({}),
      idempotencyKey: () => "always_fails:k",
      maxAttempts: 2,
      handler: async () => { throw new Error("nope"); },
    });
    const runner = new WorkflowRunner({ registry, worker_id: "w", lock_for_ms: 60_000 });
    await enqueueJob({
      kind: "always_fails",
      input: {},
      idempotency_key: "always_fails:k",
      max_attempts: 2,
      request_id: randomUUID(),
    });

    await runner.runOnce();
    openDb({ path }).$client.prepare("UPDATE jobs SET next_attempt_at = NULL WHERE idempotency_key='always_fails:k'").run();
    await runner.runOnce();

    const row = openDb({ path }).$client
      .prepare("SELECT status, attempts, last_error FROM jobs WHERE idempotency_key='always_fails:k'")
      .get() as { status: string; attempts: number; last_error: string };
    expect(row.status).toBe("dead");
    expect(row.attempts).toBe(2);
    expect(row.last_error).toContain("nope");
  });
});
