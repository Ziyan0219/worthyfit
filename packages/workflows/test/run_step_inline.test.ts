import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { z } from "zod";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { existsSync, unlinkSync } from "node:fs";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { openDb, closeDb } from "@worthyfit/db";
import { StepRegistry, runStepInline, type StepDefinition } from "../src/index.js";

let path: string;
beforeEach(() => {
  path = join(tmpdir(), `wf-inline-${Date.now()}-${Math.random()}.db`);
  process.env.DATABASE_URL = `file:${path}`;
  migrate(openDb({ path }), { migrationsFolder: "../db/drizzle" });
});
afterEach(() => {
  closeDb();
  if (existsSync(path)) unlinkSync(path);
});

const Counter = { calls: 0 };

const doubler: StepDefinition<{ n: number }, { n: number }> = {
  kind: "math.double",
  inputSchema: z.object({ n: z.number() }),
  outputSchema: z.object({ n: z.number() }),
  idempotencyKey: ({ n }) => `math.double:${n}`,
  handler: async ({ input }) => {
    Counter.calls += 1;
    return { output: { n: input.n * 2 }, cost_usd: 0.0001 };
  },
};

describe("runStepInline", () => {
  it("invokes the handler and returns its output", async () => {
    Counter.calls = 0;
    const r = new StepRegistry();
    r.register(doubler);
    const out = await runStepInline(r, {
      kind: "math.double",
      input: { n: 4 },
      request_id: randomUUID(),
    });
    expect(out.output).toEqual({ n: 8 });
    expect(out.cost_usd).toBeCloseTo(0.0001);
    expect(out.from_cache).toBe(false);
    expect(Counter.calls).toBe(1);
  });

  it("second call with same input hits the idempotency cache", async () => {
    Counter.calls = 0;
    const r = new StepRegistry();
    r.register(doubler);
    const reqId = randomUUID();
    await runStepInline(r, { kind: "math.double", input: { n: 5 }, request_id: reqId });
    const second = await runStepInline(r, { kind: "math.double", input: { n: 5 }, request_id: reqId });
    expect(second.from_cache).toBe(true);
    expect(second.output).toEqual({ n: 10 });
    expect(Counter.calls).toBe(1);
  });

  it("rejects input that fails the Zod schema", async () => {
    const r = new StepRegistry();
    r.register(doubler);
    await expect(
      runStepInline(r, {
        kind: "math.double",
        input: { n: "nope" } as never,
        request_id: randomUUID(),
      }),
    ).rejects.toThrowError(/schema_invalid|invalid|expected number/i);
  });

  it("rejects output that fails the Zod schema (handler returns wrong shape)", async () => {
    const r = new StepRegistry();
    r.register({
      ...doubler,
      kind: "math.bad",
      idempotencyKey: ({ n }) => `math.bad:${n}`,
      handler: async () => ({ output: { wrong: 1 } as never, cost_usd: 0 }),
    });
    await expect(
      runStepInline(r, { kind: "math.bad", input: { n: 1 }, request_id: randomUUID() }),
    ).rejects.toThrowError(/schema_invalid|invalid|expected/i);
  });

  it("writes audit_logs row tagged with the step kind", async () => {
    const r = new StepRegistry();
    r.register(doubler);
    const reqId = randomUUID();
    await runStepInline(r, { kind: "math.double", input: { n: 7 }, request_id: reqId });
    const rows = openDb({ path }).$client
      .prepare("SELECT action, payload_json FROM audit_logs WHERE request_id = ?")
      .all(reqId) as Array<{ action: string; payload_json: string }>;
    expect(rows.some((r) => r.action === "step.run:math.double")).toBe(true);
  });

  it("propagates ctx into idempotencyKey so request-scoped keys work", async () => {
    let count = 0;
    const ledger: StepDefinition<{ kind: string }, { ok: boolean }> = {
      kind: "ledger.test",
      inputSchema: z.object({ kind: z.string() }),
      outputSchema: z.object({ ok: z.boolean() }),
      idempotencyKey: ({ kind }, ctx) => `ledger.test:${kind}:${ctx?.request_id ?? ""}`,
      handler: async () => {
        count += 1;
        return { output: { ok: true }, cost_usd: 0 };
      },
    };
    const reg = new StepRegistry();
    reg.register(ledger);

    // Same input, different request_id → distinct keys → handler runs twice.
    await runStepInline(reg, { kind: "ledger.test", input: { kind: "a" }, request_id: randomUUID() });
    await runStepInline(reg, { kind: "ledger.test", input: { kind: "a" }, request_id: randomUUID() });
    expect(count).toBe(2);
  });
});
