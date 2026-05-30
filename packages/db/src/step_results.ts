import { openDb } from "./client.js";

export type PutStepResultInput = {
  idempotency_key: string;
  step_kind: string;
  output: unknown;
  cost_usd: number;
  request_id: string;
};

export type StepResultRow = {
  idempotency_key: string;
  step_kind: string;
  output: unknown;
  cost_usd: number;
  request_id: string;
  created_at: string;
};

export async function putStepResult(i: PutStepResultInput): Promise<void> {
  openDb().$client.prepare(`
    INSERT INTO step_results (idempotency_key, step_kind, output_json, cost_usd, request_id, created_at)
    VALUES (@idempotency_key, @step_kind, @output_json, @cost_usd, @request_id, @created_at)
    ON CONFLICT(idempotency_key) DO NOTHING
  `).run({
    idempotency_key: i.idempotency_key,
    step_kind: i.step_kind,
    output_json: JSON.stringify(i.output),
    cost_usd: i.cost_usd,
    request_id: i.request_id,
    created_at: new Date().toISOString(),
  });
}

export async function getStepResult(idempotency_key: string): Promise<StepResultRow | null> {
  const row = openDb().$client
    .prepare(`
      SELECT idempotency_key, step_kind, output_json, cost_usd, request_id, created_at
        FROM step_results WHERE idempotency_key = ?
    `)
    .get(idempotency_key) as
    | {
        idempotency_key: string;
        step_kind: string;
        output_json: string;
        cost_usd: number;
        request_id: string;
        created_at: string;
      }
    | undefined;
  if (!row) return null;
  return {
    idempotency_key: row.idempotency_key,
    step_kind: row.step_kind,
    output: JSON.parse(row.output_json),
    cost_usd: row.cost_usd,
    request_id: row.request_id,
    created_at: row.created_at,
  };
}
