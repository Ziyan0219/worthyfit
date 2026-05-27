import type { AiProvider, ProviderInvokeInput, ProviderInvokeResult } from "../provider.js";

const GLM_ENDPOINT = "https://open.bigmodel.cn/api/paas/v4/chat/completions";

const PRICING: Record<string, { in: number; out: number }> = {
  "glm-4-flash": { in: 0.0, out: 0.0 },
  "glm-4-plus": { in: 0.5, out: 1.5 },
};

type GlmResponse = {
  model: string;
  choices: Array<{ message: { role: string; content: string }; finish_reason?: string }>;
  usage: { prompt_tokens: number; completion_tokens: number; total_tokens: number };
};

export type GlmProviderOptions = {
  apiKey: string;
  modelByTier: { cheap: string; strong: string };
  _fetch?: typeof fetch;
  endpoint?: string;
};

export class GlmProvider implements AiProvider {
  readonly name = "glm_4_flash" as const;
  private readonly fetchFn: typeof fetch;
  private readonly endpoint: string;
  constructor(private readonly opts: GlmProviderOptions) {
    this.fetchFn = opts._fetch ?? fetch;
    this.endpoint = opts.endpoint ?? GLM_ENDPOINT;
  }

  async invoke(input: ProviderInvokeInput): Promise<ProviderInvokeResult> {
    const model = this.opts.modelByTier[input.tier];
    const t0 = Date.now();
    let resp: Response;
    try {
      resp = await this.fetchFn(this.endpoint, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${this.opts.apiKey}`,
        },
        body: JSON.stringify({
          model,
          messages: [{ role: "user", content: input.prompt }],
          response_format: { type: "json_object" },
          max_tokens: 4096,
        }),
      });
    } catch (e: unknown) {
      return errResult(model, "api_failed", (e as Error).message, t0);
    }
    if (resp.status === 429) return errResult(model, "rate_limited", "429", t0);
    if (resp.status === 408) return errResult(model, "timeout", "408", t0);
    if (!resp.ok) {
      const text = await resp.text();
      return errResult(model, "api_failed", `${resp.status} ${text}`, t0);
    }
    const json = (await resp.json()) as GlmResponse;
    const text = json.choices[0]?.message.content ?? "";
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      return {
        status: "schema_invalid",
        output: text,
        tokens_in: json.usage.prompt_tokens,
        tokens_out: json.usage.completion_tokens,
        cost_usd: priceUsd(model, json.usage.prompt_tokens, json.usage.completion_tokens),
        latency_ms: Date.now() - t0,
        model: json.model,
        error: "response was not valid JSON",
      };
    }
    return {
      status: "ok",
      output: parsed,
      tokens_in: json.usage.prompt_tokens,
      tokens_out: json.usage.completion_tokens,
      cost_usd: priceUsd(model, json.usage.prompt_tokens, json.usage.completion_tokens),
      latency_ms: Date.now() - t0,
      model: json.model,
    };
  }
}

function errResult(
  model: string,
  status: ProviderInvokeResult["status"],
  message: string,
  t0: number,
): ProviderInvokeResult {
  return {
    status,
    output: null,
    tokens_in: 0,
    tokens_out: 0,
    cost_usd: 0,
    latency_ms: Date.now() - t0,
    model,
    error: message,
  };
}

function priceUsd(model: string, tIn: number, tOut: number): number {
  const p = PRICING[model] ?? { in: 0, out: 0 };
  return (tIn * p.in + tOut * p.out) / 1_000_000;
}
