import { describe, it, expect } from "vitest";
import { OutreachDraft, OutreachKind } from "../src/outreach.js";
import { OutreachStatus } from "../src/enums.js";

describe("Outreach schemas", () => {
  it("OutreachKind has three values", () => {
    expect(OutreachKind.options).toEqual([
      "cold_email",
      "linkedin_note",
      "follow_up",
    ]);
  });

  it("OutreachDraft rejects status='sent' (spec §11.3)", () => {
    const bad = OutreachDraft.safeParse({
      kind: "cold_email",
      subject: "Hi",
      body: "Body",
      status: "sent",
    });
    expect(bad.success).toBe(false);
  });

  it("OutreachDraft accepts status='draft'", () => {
    const ok = OutreachDraft.parse({
      kind: "cold_email",
      subject: "Hi",
      body: "Body",
      status: "draft",
    });
    expect(ok.status).toBe("draft");
    expect(OutreachStatus.options.includes(ok.status)).toBe(true);
  });
});
