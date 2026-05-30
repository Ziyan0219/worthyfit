import { PiiLeakError, AiProviderError, SchemaValidationError } from "@worthyfit/shared";
import type {
  AiTier,
  ProviderName,
  WorthyfitLlmMode,
  ProfileIdentity,
} from "@worthyfit/shared";
import { writeAiInvocation } from "@worthyfit/db";
import type { AiProvider } from "./provider.js";
import { piiGuard } from "./pii_guard.js";

export type RouterOptions = {
  providers: Partial<Record<ProviderName, AiProvider>>;
  tierBinding: Record<AiTier, ProviderName>;
  mode: WorthyfitLlmMode;
};

export type RouterInvokeInput = {
  purpose: string;
  tier: AiTier;
  prompt_version: string;
  prompt: string;
  input_hash: string;
  request_id: string;
  job_id?: string | null;
  /** For downstream calls, identity is required so the PII guard can scan. */
  identity: ProfileIdentity;
  /** Only honored when purpose === 'resume.parse'. */
  bypass_for_resume_parse: boolean;
};

export type RouterInvokeResult = {
  output: unknown;
  cost_usd: number;
  tokens_in: number;
  tokens_out: number;
  model: string;
  provider: ProviderName;
};

export class Router {
  constructor(private readonly opts: RouterOptions) {}

  resolveProvider(tier: AiTier): { provider: AiProvider; name: ProviderName } {
    const desired = this.opts.tierBinding[tier];
    if (this.opts.mode === "fixture") {
      const fx = this.opts.providers["fixture"];
      if (!fx) {
        throw new AiProviderError(
          "api_failed",
          "fixture mode requested but fixture provider not configured",
        );
      }
      return { provider: fx, name: "fixture" };
    }
    if (this.opts.mode === "hybrid" && tier === "strong") {
      const fx = this.opts.providers["fixture"];
      if (!fx) {
        throw new AiProviderError(
          "api_failed",
          "hybrid mode requested but fixture provider not configured",
        );
      }
      return { provider: fx, name: "fixture" };
    }
    const p = this.opts.providers[desired];
    if (!p) {
      throw new AiProviderError("api_failed", `provider ${desired} not configured`);
    }
    return { provider: p, name: desired };
  }

  async invoke(input: RouterInvokeInput): Promise<RouterInvokeResult> {
    const guard = piiGuard(input.prompt, input.identity, {
      bypass_for_resume_parse: input.bypass_for_resume_parse,
      purpose: input.purpose,
    });
    if (!guard.ok) {
      await writeAiInvocation({
        job_id: input.job_id ?? null,
        purpose: input.purpose,
        provider: "guard",
        model: "none",
        tier: input.tier,
        prompt_version: input.prompt_version,
        input_hash: input.input_hash,
        output: null,
        status: "pii_leak_blocked",
        error: `leaked field: ${guard.field}`,
        error_field: guard.field,
        request_id: input.request_id,
      });
      throw new PiiLeakError(
        `pii_leak_blocked: ${guard.field} present in prompt for purpose '${input.purpose}'`,
        guard.field,
      );
    }

    const { provider, name } = this.resolveProvider(input.tier);
    const r = await provider.invoke({
      purpose: input.purpose,
      input_hash: input.input_hash,
      tier: input.tier,
      prompt_version: input.prompt_version,
      prompt: input.prompt,
    });
    await writeAiInvocation({
      job_id: input.job_id ?? null,
      purpose: input.purpose,
      provider: name,
      model: r.model,
      tier: input.tier,
      prompt_version: input.prompt_version,
      input_hash: input.input_hash,
      output: r.output,
      status: r.status,
      tokens_in: r.tokens_in,
      tokens_out: r.tokens_out,
      cost_usd: r.cost_usd,
      latency_ms: r.latency_ms,
      error: r.error ?? null,
      error_field: r.error_field ?? null,
      request_id: input.request_id,
    });
    if (r.status === "ok") {
      return {
        output: r.output,
        cost_usd: r.cost_usd,
        tokens_in: r.tokens_in,
        tokens_out: r.tokens_out,
        model: r.model,
        provider: name,
      };
    }
    if (r.status === "schema_invalid") {
      throw new SchemaValidationError(
        r.error ?? "schema invalid",
        r.error_field,
      );
    }
    throw new AiProviderError(
      r.status as "api_failed" | "rate_limited" | "timeout",
      r.error ?? r.status,
    );
  }
}
