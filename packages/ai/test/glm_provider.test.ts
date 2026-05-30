import { describe, it, expect } from "vitest";
import { GlmProvider } from "../src/providers/glm.js";

describe("GlmProvider", () => {
  it("returns ok on a successful injected fetch", async () => {
    const fakeFetch = async () =>
      new Response(
        JSON.stringify({
          model: "glm-4-flash",
          choices: [
            { message: { role: "assistant", content: '{"ok":true}' }, finish_reason: "stop" },
          ],
          usage: { prompt_tokens: 50, completion_tokens: 10, total_tokens: 60 },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    const p = new GlmProvider({
      apiKey: "test",
      modelByTier: { cheap: "glm-4-flash", strong: "glm-4-plus" },
      _fetch: fakeFetch,
    });
    const r = await p.invoke({
      purpose: "x",
      input_hash: "h",
      tier: "cheap",
      prompt_version: "v1",
      prompt: "x",
    });
    expect(r.status).toBe("ok");
    expect(r.output).toEqual({ ok: true });
    expect(r.tokens_in).toBe(50);
    expect(r.model).toBe("glm-4-flash");
  });

  it("returns rate_limited on 429", async () => {
    const fakeFetch = async () => new Response("rate limited", { status: 429 });
    const p = new GlmProvider({
      apiKey: "test",
      modelByTier: { cheap: "glm-4-flash", strong: "glm-4-plus" },
      _fetch: fakeFetch,
    });
    const r = await p.invoke({
      purpose: "x",
      input_hash: "h",
      tier: "cheap",
      prompt_version: "v1",
      prompt: "x",
    });
    expect(r.status).toBe("rate_limited");
  });

  it("returns schema_invalid for non-JSON content", async () => {
    const fakeFetch = async () =>
      new Response(
        JSON.stringify({
          model: "glm-4-flash",
          choices: [{ message: { role: "assistant", content: "not json" } }],
          usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
        }),
        { status: 200 },
      );
    const p = new GlmProvider({
      apiKey: "test",
      modelByTier: { cheap: "glm-4-flash", strong: "glm-4-plus" },
      _fetch: fakeFetch,
    });
    const r = await p.invoke({
      purpose: "x",
      input_hash: "h",
      tier: "cheap",
      prompt_version: "v1",
      prompt: "x",
    });
    expect(r.status).toBe("schema_invalid");
  });
});
