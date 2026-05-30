import type { AiTier, ProviderName, AiInvocationStatus } from "@worthyfit/shared";

export type ProviderInvokeInput = {
  purpose: string;
  prompt_version: string;
  input_hash: string;
  tier: AiTier;
  prompt: string;
  /** Optional structured-output schema hint; providers that support it use it. */
  schema_hint?: unknown;
};

export type ProviderInvokeResult = {
  status: AiInvocationStatus;
  output: unknown;
  tokens_in: number;
  tokens_out: number;
  cost_usd: number;
  latency_ms: number;
  model: string;
  error?: string;
  error_field?: string;
};

export interface AiProvider {
  readonly name: ProviderName;
  invoke(input: ProviderInvokeInput): Promise<ProviderInvokeResult>;
}
