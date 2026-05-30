import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { existsSync, unlinkSync } from "node:fs";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { openDb, closeDb, enqueueJob } from "@worthyfit/db";
import { GET } from "./route";

let dbPath: string;

beforeEach(() => {
  dbPath = join(tmpdir(), `web-jobs-route-${Date.now()}-${Math.random()}.db`);
  process.env.DATABASE_URL = `file:${dbPath}`;
  migrate(openDb({ path: dbPath }), { migrationsFolder: "../../packages/db/drizzle" });
});

afterEach(() => {
  closeDb();
  if (existsSync(dbPath)) unlinkSync(dbPath);
});

describe("GET /api/jobs", () => {
  it("400s without a request_id", async () => {
    const res = await GET(new Request("http://x/api/jobs"));
    expect(res.status).toBe(400);
  });

  it("returns jobs matching the request_id (and excludes others)", async () => {
    const reqMine = "req-mine";
    const reqOther = "req-other";
    await enqueueJob({
      kind: "resume.parse",
      input: {},
      idempotency_key: "k1",
      request_id: reqMine,
    });
    await enqueueJob({
      kind: "resume.normalize",
      input: {},
      idempotency_key: "k2",
      request_id: reqMine,
    });
    await enqueueJob({
      kind: "feed.generate",
      input: {},
      idempotency_key: "k3",
      request_id: reqOther,
    });

    const res = await GET(new Request(`http://x/api/jobs?request_id=${reqMine}`));
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      jobs: Array<{ kind: string; status: string; attempts: number; last_error: string | null }>;
    };
    expect(body.jobs).toHaveLength(2);
    expect(body.jobs.map((j) => j.kind).sort()).toEqual(["resume.normalize", "resume.parse"]);
    for (const j of body.jobs) {
      expect(["pending", "running", "failed", "completed"]).toContain(j.status);
      expect(j.last_error).toBeNull();
    }
  });
});
