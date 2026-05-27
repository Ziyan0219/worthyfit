import { randomUUID } from "node:crypto";
import { openDb } from "./client.js";

export type AiInvocationInput = {
  job_id?: string | null;
  purpose: string;
  provider: string;
  model: string;
  tier: "cheap" | "strong";
  prompt_version: string;
  input_hash: string;
  output: unknown;
  status:
    | "ok"
    | "schema_invalid"
    | "api_failed"
    | "rate_limited"
    | "timeout"
    | "pii_leak_blocked";
  tokens_in?: number;
  tokens_out?: number;
  cost_usd?: number;
  latency_ms?: number;
  error?: string | null;
  error_field?: string | null;
  request_id: string;
};

export async function writeAiInvocation(i: AiInvocationInput): Promise<{ id: string }> {
  const id = randomUUID();
  openDb().$client.prepare(`
    INSERT INTO ai_invocations
      (id, job_id, purpose, provider, model, tier, prompt_version, input_hash,
       output_json, status, tokens_in, tokens_out, cost_usd, latency_ms,
       error, error_field, request_id, created_at)
    VALUES
      (@id, @job_id, @purpose, @provider, @model, @tier, @prompt_version, @input_hash,
       @output_json, @status, @tokens_in, @tokens_out, @cost_usd, @latency_ms,
       @error, @error_field, @request_id, @created_at)
  `).run({
    id,
    job_id: i.job_id ?? null,
    purpose: i.purpose,
    provider: i.provider,
    model: i.model,
    tier: i.tier,
    prompt_version: i.prompt_version,
    input_hash: i.input_hash,
    output_json: i.output == null ? null : JSON.stringify(i.output),
    status: i.status,
    tokens_in: i.tokens_in ?? 0,
    tokens_out: i.tokens_out ?? 0,
    cost_usd: i.cost_usd ?? 0,
    latency_ms: i.latency_ms ?? 0,
    error: i.error ?? null,
    error_field: i.error_field ?? null,
    request_id: i.request_id,
    created_at: new Date().toISOString(),
  });
  return { id };
}
