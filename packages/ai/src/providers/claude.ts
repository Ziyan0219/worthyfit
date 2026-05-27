import Anthropic from "@anthropic-ai/sdk";
import type { AiProvider, ProviderInvokeInput, ProviderInvokeResult } from "../provider.js";

type CreateFn = NonNullable<Anthropic["messages"]["create"]>;

export type ClaudeProviderOptions = {
  apiKey: string;
  modelByTier: { cheap: string; strong: string };
  /** Test seam: inject a fake `messages.create`. Real code passes Anthropic SDK's bound method. */
  _createMessage?: CreateFn;
};

// Approximate per-million-token USD pricing (update as Anthropic prices change).
const PRICING: Record<string, { in: number; out: number }> = {
  "claude-haiku-4-5": { in: 0.8, out: 4.0 },
  "claude-sonnet-4-5": { in: 3.0, out: 15.0 },
};

export class ClaudeProvider implements AiProvider {
  readonly name = "claude_sonnet" as const;
  private readonly create: CreateFn;
  constructor(private readonly opts: ClaudeProviderOptions) {
    if (opts._createMessage) {
      this.create = opts._createMessage;
    } else {
      const client = new Anthropic({ apiKey: opts.apiKey });
      this.create = client.messages.create.bind(client.messages);
    }
  }

  async invoke(input: ProviderInvokeInput): Promise<ProviderInvokeResult> {
    const model = this.opts.modelByTier[input.tier];
    const t0 = Date.now();
    let resp: Awaited<ReturnType<CreateFn>>;
    try {
      resp = await this.create({
        model,
        max_tokens: 4096,
        messages: [{ role: "user", content: input.prompt }],
      });
    } catch (err: unknown) {
      const status = (err as { status?: number }).status;
      const msg = (err as Error).message ?? "claude error";
      if (status === 429) {
        return errResult(model, "rate_limited", msg, t0);
      }
      if (status === 408 || /timeout/i.test(msg)) {
        return errResult(model, "timeout", msg, t0);
      }
      return errResult(model, "api_failed", msg, t0);
    }
    const text = resp.content
      .map((b) => (b.type === "text" ? b.text : ""))
      .join("");
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      return {
        status: "schema_invalid",
        output: text,
        tokens_in: resp.usage.input_tokens,
        tokens_out: resp.usage.output_tokens,
        cost_usd: priceUsd(model, resp.usage.input_tokens, resp.usage.output_tokens),
        latency_ms: Date.now() - t0,
        model,
        error: "response was not valid JSON",
        error_field: undefined,
      };
    }
    return {
      status: "ok",
      output: parsed,
      tokens_in: resp.usage.input_tokens,
      tokens_out: resp.usage.output_tokens,
      cost_usd: priceUsd(model, resp.usage.input_tokens, resp.usage.output_tokens),
      latency_ms: Date.now() - t0,
      model,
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
