import { describe, it, expect } from "vitest";
import { ClaudeProvider } from "../src/providers/claude.js";

describe("ClaudeProvider", () => {
  it("returns ok on a successful injected call", async () => {
    const fakeCreate = async () => ({
      id: "msg_x",
      model: "claude-sonnet-4-5",
      content: [{ type: "text", text: '{"ok":true}' } as const],
      usage: { input_tokens: 100, output_tokens: 20 },
    });
    const p = new ClaudeProvider({
      apiKey: "test",
      modelByTier: { cheap: "claude-haiku-4-5", strong: "claude-sonnet-4-5" },
      _createMessage: fakeCreate as never,
    });
    const r = await p.invoke({
      purpose: "x",
      input_hash: "h",
      tier: "strong",
      prompt_version: "v1",
      prompt: "Return JSON",
    });
    expect(r.status).toBe("ok");
    expect(r.output).toEqual({ ok: true });
    expect(r.tokens_in).toBe(100);
    expect(r.model).toBe("claude-sonnet-4-5");
  });

  it("returns rate_limited on 429", async () => {
    const fakeCreate = async () => {
      throw Object.assign(new Error("Too Many"), { status: 429 });
    };
    const p = new ClaudeProvider({
      apiKey: "test",
      modelByTier: { cheap: "claude-haiku-4-5", strong: "claude-sonnet-4-5" },
      _createMessage: fakeCreate as never,
    });
    const r = await p.invoke({
      purpose: "x",
      input_hash: "h",
      tier: "strong",
      prompt_version: "v1",
      prompt: "x",
    });
    expect(r.status).toBe("rate_limited");
  });

  it("returns schema_invalid when output isn't JSON", async () => {
    const fakeCreate = async () => ({
      id: "msg_x",
      model: "claude-haiku-4-5",
      content: [{ type: "text", text: "not json here" } as const],
      usage: { input_tokens: 10, output_tokens: 5 },
    });
    const p = new ClaudeProvider({
      apiKey: "test",
      modelByTier: { cheap: "claude-haiku-4-5", strong: "claude-sonnet-4-5" },
      _createMessage: fakeCreate as never,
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
