import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { WorthyfitError } from "@worthyfit/shared";
import type { AiTier, ProviderName, WorthyfitLlmMode } from "@worthyfit/shared";
import { Router } from "./router.js";
import { FixtureProvider } from "./providers/fixture.js";
import { ClaudeProvider } from "./providers/claude.js";
import { GlmProvider } from "./providers/glm.js";
import type { AiProvider } from "./provider.js";

function readEnum<T extends string>(envKey: string, allowed: readonly T[], fallback: T): T {
  const v = process.env[envKey];
  if (v == null || v === "") return fallback;
  if ((allowed as readonly string[]).includes(v)) return v as T;
  throw new WorthyfitError("generic_failure", `${envKey} has invalid value: ${v}`);
}

export function resolveFixtureDir(cwd = process.cwd()): string {
  if (process.env.WORTHYFIT_FIXTURE_DIR) return process.env.WORTHYFIT_FIXTURE_DIR;
  const candidates = [
    resolve(cwd, "packages/ai/fixtures"),
    resolve(cwd, "../../packages/ai/fixtures"),
  ] as const;
  return candidates.find((p) => existsSync(p)) ?? candidates[0];
}

export function createRouterFromEnv(): Router {
  const mode = readEnum<WorthyfitLlmMode>(
    "WORTHYFIT_LLM_MODE",
    ["live", "hybrid", "fixture"] as const,
    "live",
  );
  const cheap = readEnum<ProviderName>(
    "CHEAP_PROVIDER",
    [
      "glm_4_flash",
      "glm_4_plus",
      "claude_haiku",
      "claude_sonnet",
      "openai_4o_mini",
      "openai_4o",
      "fixture",
    ] as const,
    "glm_4_flash",
  );
  const strong = readEnum<ProviderName>(
    "STRONG_PROVIDER",
    [
      "glm_4_flash",
      "glm_4_plus",
      "claude_haiku",
      "claude_sonnet",
      "openai_4o_mini",
      "openai_4o",
      "fixture",
    ] as const,
    "claude_sonnet",
  );

  const providers: Partial<Record<ProviderName, AiProvider>> = {};
  const needFixture = mode === "fixture" || mode === "hybrid";
  const wantClaude = mode !== "fixture" && (cheap.startsWith("claude") || strong.startsWith("claude"));
  const wantGlm = mode !== "fixture" && (cheap.startsWith("glm") || (mode === "live" && strong.startsWith("glm")));

  if (needFixture) {
    providers["fixture"] = new FixtureProvider({ rootDir: resolveFixtureDir() });
  }
  if (wantClaude) {
    const k = process.env.ANTHROPIC_API_KEY;
    if (!k) throw new WorthyfitError("generic_failure", "ANTHROPIC_API_KEY required");
    providers["claude_sonnet"] = new ClaudeProvider({
      apiKey: k,
      modelByTier: { cheap: "claude-haiku-4-5", strong: "claude-sonnet-4-5" },
    });
    providers["claude_haiku"] = providers["claude_sonnet"];
  }
  if (wantGlm) {
    const k = process.env.ZHIPU_API_KEY;
    if (!k) throw new WorthyfitError("generic_failure", "ZHIPU_API_KEY required");
    const glm = new GlmProvider({
      apiKey: k,
      modelByTier: { cheap: "glm-4-flash", strong: "glm-4-plus" },
    });
    providers["glm_4_flash"] = glm;
    providers["glm_4_plus"] = glm;
  }

  return new Router({
    providers,
    tierBinding: { cheap, strong } satisfies Record<AiTier, ProviderName>,
    mode,
  });
}
