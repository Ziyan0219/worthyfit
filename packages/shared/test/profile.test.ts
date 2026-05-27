import { describe, it, expect } from "vitest";
import { CareerAssetProfile, redactProfile, isSensitiveLeak } from "../src/profile.js";

describe("CareerAssetProfile schema", () => {
  it("accepts a minimal valid profile", () => {
    const ok = CareerAssetProfile.parse({
      identity: {
        full_name: "Alice Example",
        email: { value: "alice@example.com", sensitive: true },
        phone: { value: "+1 555 0100", sensitive: true },
        address: { value: "Pittsburgh, PA", sensitive: true },
        links: [{ value: "https://github.com/alice", sensitive: false }],
      },
      summary: "Backend engineer with 5 years experience.",
      projects: [{ title: "ProjX", body: "Built a scheduler.", tags: ["go"] }],
      experiences: [
        { employer: "Acme", title: "SWE", start: "2020-01", end: "2024-12", body: "Owned X." },
      ],
      proof_points: ["Open-source maintainer of foo"],
      skills: ["typescript", "postgres"],
      preferences: { remote_only: true, locations: ["Remote-US"] },
      constraints: { visa_required: false },
    });
    expect(ok.identity.email.sensitive).toBe(true);
  });
});

describe("redactProfile", () => {
  it("replaces sensitive scalar values with '[redacted]'", () => {
    const p = {
      identity: {
        full_name: "Alice",
        email: { value: "alice@example.com", sensitive: true },
        phone: { value: "+1 555 0100", sensitive: true },
        address: { value: "Pittsburgh, PA", sensitive: true },
        links: [{ value: "https://github.com/alice", sensitive: false }],
      },
      summary: "Backend engineer",
      projects: [],
      experiences: [],
      proof_points: [],
      skills: [],
      preferences: { remote_only: true, locations: [] },
      constraints: { visa_required: false },
    };
    const redacted = redactProfile(p);
    expect(redacted.identity.email).toBe("[redacted]");
    expect(redacted.identity.phone).toBe("[redacted]");
    expect(redacted.identity.address).toBe("[redacted]");
    // non-sensitive link survives
    expect(redacted.identity.links[0]).toBe("https://github.com/alice");
    // non-identity fields untouched
    expect(redacted.summary).toBe("Backend engineer");
  });
});

describe("isSensitiveLeak", () => {
  it("flags a prompt body containing the raw email", () => {
    const profile = {
      identity: {
        full_name: "Alice",
        email: { value: "alice@example.com", sensitive: true },
        phone: { value: "+1 555 0100", sensitive: true },
        address: { value: "Pittsburgh, PA", sensitive: true },
        links: [],
      },
    } as const;
    const leak = isSensitiveLeak("Please email alice@example.com for X", profile.identity);
    expect(leak.leaked).toBe(true);
    expect(leak.field).toBe("email");
  });

  it("returns leaked=false for clean prompt", () => {
    const profile = {
      identity: {
        full_name: "Alice",
        email: { value: "alice@example.com", sensitive: true },
        phone: { value: "+1 555 0100", sensitive: true },
        address: { value: "Pittsburgh, PA", sensitive: true },
        links: [],
      },
    } as const;
    expect(isSensitiveLeak("Generic prompt body", profile.identity).leaked).toBe(false);
  });
});
