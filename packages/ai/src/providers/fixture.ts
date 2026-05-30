import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import type { AiProvider, ProviderInvokeInput, ProviderInvokeResult } from "../provider.js";

export type FixtureProviderOptions = { rootDir: string };

export class FixtureProvider implements AiProvider {
  readonly name = "fixture" as const;
  constructor(private readonly opts: FixtureProviderOptions) {}

  async invoke(input: ProviderInvokeInput): Promise<ProviderInvokeResult> {
    const path = join(
      this.opts.rootDir,
      `${input.purpose}__${input.input_hash}.json`,
    );
    if (!existsSync(path)) {
      return {
        status: "api_failed",
        output: null,
        tokens_in: 0,
        tokens_out: 0,
        cost_usd: 0,
        latency_ms: 0,
        model: "fixture-v1",
        error: `fixture not found: ${path}`,
      };
    }
    const t0 = Date.now();
    const raw = JSON.parse(readFileSync(path, "utf-8")) as {
      output: unknown;
      tokens_in?: number;
      tokens_out?: number;
    };
    return {
      status: "ok",
      output: raw.output,
      tokens_in: raw.tokens_in ?? 0,
      tokens_out: raw.tokens_out ?? 0,
      cost_usd: 0,
      latency_ms: Date.now() - t0,
      model: "fixture-v1",
    };
  }
}
