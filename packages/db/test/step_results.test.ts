import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { existsSync, unlinkSync } from "node:fs";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { openDb, closeDb } from "../src/client.js";
import { getStepResult, putStepResult } from "../src/step_results.js";

let path: string;
beforeEach(() => {
  path = join(tmpdir(), `wf-sr-${Date.now()}-${Math.random()}.db`);
  migrate(openDb({ path }), { migrationsFolder: "./drizzle" });
});
afterEach(() => {
  closeDb();
  if (existsSync(path)) unlinkSync(path);
});

describe("step_results cache", () => {
  it("getStepResult returns null when absent", async () => {
    expect(await getStepResult("missing.key")).toBeNull();
  });

  it("putStepResult + getStepResult round-trip", async () => {
    const key = "resume.parse:p1:sha";
    await putStepResult({
      idempotency_key: key,
      step_kind: "resume.parse",
      output: { ok: true, n: 7 },
      cost_usd: 0.001,
      request_id: randomUUID(),
    });
    const r = await getStepResult(key);
    expect(r).not.toBeNull();
    expect(r!.output).toEqual({ ok: true, n: 7 });
    expect(r!.cost_usd).toBeCloseTo(0.001);
  });

  it("putStepResult is idempotent under same key (first-writer wins)", async () => {
    const key = "k1";
    await putStepResult({
      idempotency_key: key,
      step_kind: "x",
      output: { v: 1 },
      cost_usd: 0.01,
      request_id: randomUUID(),
    });
    await putStepResult({
      idempotency_key: key,
      step_kind: "x",
      output: { v: 2 },
      cost_usd: 0.02,
      request_id: randomUUID(),
    });
    const r = await getStepResult(key);
    expect(r!.output).toEqual({ v: 1 });
  });
});
