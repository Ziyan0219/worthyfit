import { describe, it, expect, beforeAll } from "vitest";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { FixtureProvider } from "../src/providers/fixture.js";

let dir: string;

beforeAll(() => {
  dir = join(tmpdir(), `wf-fix-${Date.now()}`);
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    join(dir, "resume.parse__abc123.json"),
    JSON.stringify({ output: { ok: true }, tokens_in: 10, tokens_out: 5 }),
  );
});

describe("FixtureProvider", () => {
  it("returns the canned output by purpose + input_hash", async () => {
    const p = new FixtureProvider({ rootDir: dir });
    const r = await p.invoke({
      purpose: "resume.parse",
      input_hash: "abc123",
      tier: "cheap",
      prompt_version: "v1",
      prompt: "irrelevant",
    });
    expect(r.status).toBe("ok");
    expect(r.output).toEqual({ ok: true });
    expect(r.cost_usd).toBe(0);
  });

  it("returns api_failed when fixture is absent", async () => {
    const p = new FixtureProvider({ rootDir: dir });
    const r = await p.invoke({
      purpose: "resume.parse",
      input_hash: "missing",
      tier: "cheap",
      prompt_version: "v1",
      prompt: "x",
    });
    expect(r.status).toBe("api_failed");
  });
});
