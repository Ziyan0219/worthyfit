import { randomUUID } from "node:crypto";
import { openDb } from "./client.js";

export type EnqueueInput = {
  kind: string;
  input: unknown;
  idempotency_key: string;
  request_id: string;
  priority?: number;
  max_attempts?: number;
  available_at?: string | null;
};

export type JobRow = {
  id: string;
  kind: string;
  input_json: string;
  status: string;
  attempts: number;
  max_attempts: number;
  priority: number;
  available_at: string | null;
  next_attempt_at: string | null;
  locked_at: string | null;
  locked_until: string | null;
  worker_id: string | null;
  idempotency_key: string;
  last_error: string | null;
  request_id: string;
  cost_usd: number;
  created_at: string;
  started_at: string | null;
  completed_at: string | null;
};

export async function enqueueJob(input: EnqueueInput): Promise<JobRow> {
  const db = openDb();
  const id = randomUUID();
  const now = new Date().toISOString();
  const stmt = db.$client.prepare(`
    INSERT INTO jobs (
      id, kind, input_json, status, attempts, max_attempts, priority,
      available_at, next_attempt_at, locked_at, locked_until, worker_id,
      idempotency_key, last_error, request_id, cost_usd, created_at,
      started_at, completed_at
    ) VALUES (
      @id, @kind, @input_json, 'pending', 0, @max_attempts, @priority,
      @available_at, NULL, NULL, NULL, NULL,
      @idempotency_key, NULL, @request_id, 0, @created_at, NULL, NULL
    ) ON CONFLICT(idempotency_key) DO NOTHING
  `);
  stmt.run({
    id,
    kind: input.kind,
    input_json: JSON.stringify(input.input),
    max_attempts: input.max_attempts ?? 3,
    priority: input.priority ?? 0,
    available_at: input.available_at ?? null,
    idempotency_key: input.idempotency_key,
    request_id: input.request_id,
    created_at: now,
  });
  const row = db.$client
    .prepare(`SELECT * FROM jobs WHERE idempotency_key = ?`)
    .get(input.idempotency_key) as JobRow;
  return row;
}

export type ClaimInput = { worker_id: string; lock_for_ms: number };

export async function claimNextJob(input: ClaimInput): Promise<JobRow | null> {
  const db = openDb();
  const sqlite = db.$client;
  const now = new Date();
  const nowIso = now.toISOString();
  const lockUntilIso = new Date(now.getTime() + input.lock_for_ms).toISOString();

  const tx = sqlite.transaction(() => {
    const candidate = sqlite
      .prepare(
        `SELECT id FROM jobs
          WHERE status = 'pending'
            AND (next_attempt_at IS NULL OR next_attempt_at <= @now)
            AND (available_at IS NULL OR available_at <= @now)
          ORDER BY priority DESC, id ASC
          LIMIT 1`,
      )
      .get({ now: nowIso }) as { id: string } | undefined;
    if (!candidate) return null;
    sqlite
      .prepare(
        `UPDATE jobs
            SET status = 'running',
                locked_at = @locked_at,
                locked_until = @locked_until,
                worker_id = @worker_id,
                attempts = attempts + 1,
                started_at = COALESCE(started_at, @locked_at)
          WHERE id = @id`,
      )
      .run({
        id: candidate.id,
        locked_at: nowIso,
        locked_until: lockUntilIso,
        worker_id: input.worker_id,
      });
    return candidate.id;
  });
  const id = tx.immediate();
  if (!id) return null;
  return sqlite.prepare(`SELECT * FROM jobs WHERE id = ?`).get(id) as JobRow;
}

export async function recoverStaleJobs(): Promise<number> {
  const db = openDb();
  const now = new Date().toISOString();
  const r = db.$client
    .prepare(
      `UPDATE jobs
          SET status = 'pending',
              locked_at = NULL,
              locked_until = NULL,
              worker_id = NULL
        WHERE status = 'running' AND locked_until < @now`,
    )
    .run({ now });
  return r.changes;
}
