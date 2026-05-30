import { describe, it, expect } from "vitest";
import { z } from "zod";
import { StepRegistry, type StepDefinition } from "../src/index.js";

const noop: StepDefinition<{ x: number }, { y: number }> = {
  kind: "noop.test",
  inputSchema: z.object({ x: z.number() }),
  outputSchema: z.object({ y: z.number() }),
  idempotencyKey: ({ x }) => `noop.test:${x}`,
  handler: async ({ input }) => ({ output: { y: input.x * 2 }, cost_usd: 0 }),
};

describe("StepRegistry", () => {
  it("register + get", () => {
    const r = new StepRegistry();
    r.register(noop);
    expect(r.get("noop.test")).toBe(noop as never);
  });

  it("rejects duplicate kinds", () => {
    const r = new StepRegistry();
    r.register(noop);
    expect(() => r.register(noop)).toThrowError(/already registered/);
  });

  it("get throws on unknown kind", () => {
    const r = new StepRegistry();
    expect(() => r.get("nope")).toThrowError(/no step registered/);
  });
});
