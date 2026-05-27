import { describe, it, expect } from "vitest";
import { piiGuard } from "../src/pii_guard.js";

const ident = {
  full_name: "Alice",
  email: { value: "alice@example.com", sensitive: true },
  phone: { value: "+1 555 0100", sensitive: true },
  address: { value: "Pittsburgh, PA", sensitive: true },
  links: [],
};

describe("piiGuard", () => {
  it("rejects a prompt with raw email and returns the leaked field", () => {
    const r = piiGuard("Please email alice@example.com", ident, {
      bypass_for_resume_parse: false,
      purpose: "outreach.draft",
    });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.field).toBe("email");
    }
  });

  it("rejects when phone leaks", () => {
    const r = piiGuard("Call +1 555 0100", ident, {
      bypass_for_resume_parse: false,
      purpose: "outreach.draft",
    });
    expect(r.ok).toBe(false);
  });

  it("permits a clean prompt", () => {
    expect(
      piiGuard("Tell me about the role", ident, {
        bypass_for_resume_parse: false,
        purpose: "thesis.draft",
      }).ok,
    ).toBe(true);
  });

  it("ONLY resume.parse may bypass the guard", () => {
    const promptWithEmail = "Resume text: Alice alice@example.com Pittsburgh PA";
    const allowed = piiGuard(promptWithEmail, ident, {
      bypass_for_resume_parse: true,
      purpose: "resume.parse",
    });
    expect(allowed.ok).toBe(true);

    const blocked = piiGuard(promptWithEmail, ident, {
      bypass_for_resume_parse: true,
      purpose: "outreach.draft",
    });
    expect(blocked.ok).toBe(false);
  });
});
