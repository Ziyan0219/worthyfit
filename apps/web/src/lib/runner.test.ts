import { describe, it, expect } from "vitest";
import { getRunner } from "./runner.js";

describe("apps/web runner singleton", () => {
  it("returns the same instance on repeat calls (no double-start)", () => {
    const a = getRunner();
    const b = getRunner();
    expect(a).toBe(b);
    expect(a.registry).toBe(b.registry);
  });

  it("registers all 13 v0 step kinds", () => {
    const r = getRunner();
    const kinds = [
      "resume.parse", "resume.normalize", "role.seed.import", "role.parse",
      "company.enrich.strong", "founder.enrich.strong", "seed.warmup",
      "opportunity.score", "feed.generate", "pipeline.event.log",
      "thesis.draft", "connection.suggest", "outreach.draft",
    ];
    for (const k of kinds) expect(r.registry.has(k)).toBe(true);
  });
});
