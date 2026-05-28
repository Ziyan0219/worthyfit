import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { z } from "zod";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { existsSync, unlinkSync } from "node:fs";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { openDb, closeDb, enqueueJob, claimNextJob } from "@worthyfit/db";
import { StepRegistry, WorkflowRunner, type StepDefinition } from "../src/index.js";

let path: string;
beforeEach(() => {
  path = join(tmpdir(), `wf-rec-${Date.now()}-${Math.random()}.db`);
  process.env.DATABASE_URL = `file:${path}`;
  migrate(openDb({ path }), { migrationsFolder: "../db/drizzle" });
});
afterEach(() => {
  closeDb();
  if (existsSync(path)) unlinkSync(path);
});

const step: StepDefinition<Record<string, never>, Record<string, never>> = {
  kind: "x",
  inputSchema: z.object({}),
  outputSchema: z.object({}),
  idempotencyKey: () => "x:1",
  handler: async () => ({ output: {}, cost_usd: 0 }),
};

describe("WorkflowRunner.recoverOnStartup", () => {
  it("resets crashed running jobs whose locks expired", async () => {
    const registry = new StepRegistry();
    registry.register(step);

    await enqueueJob({
      kind: "x",
      input: {},
      idempotency_key: "x:1",
      request_id: randomUUID(),
    });
    // claim with negative lock — immediately expired
    const claimed = await claimNextJob({ worker_id: "crashed", lock_for_ms: -1 });
    expect(claimed?.status).toBe("running");

    const runner = new WorkflowRunner({ registry, worker_id: "fresh", lock_for_ms: 60_000 });
    const n = await runner.recoverOnStartup();
    expect(n).toBe(1);

    const r = await runner.runOnce();
    expect(r.ran).toBe(true);
    expect(r.status).toBe("completed");
  });
});
