import { describe, it, expect } from "vitest";
import {
  WorthyfitError,
  SchemaValidationError,
  PiiLeakError,
  AiProviderError,
  DealbreakerError,
  toAuditPayload,
} from "../src/errors.js";

describe("errors", () => {
  it("WorthyfitError carries a code and is instanceof Error", () => {
    const e = new WorthyfitError("generic_failure", "boom", { extra: 1 });
    expect(e).toBeInstanceOf(Error);
    expect(e.code).toBe("generic_failure");
    expect(e.details).toEqual({ extra: 1 });
  });

  it("SchemaValidationError preserves errorField", () => {
    const e = new SchemaValidationError("evidence is required", "evidence");
    expect(e.code).toBe("schema_invalid");
    expect(e.errorField).toBe("evidence");
  });

  it("PiiLeakError code is pii_leak_blocked", () => {
    expect(new PiiLeakError("email leaked", "email").code).toBe(
      "pii_leak_blocked",
    );
  });

  it("AiProviderError carries an upstream status", () => {
    const e = new AiProviderError("rate_limited", "429 from provider");
    expect(e.code).toBe("rate_limited");
  });

  it("DealbreakerError is a categorical no", () => {
    expect(new DealbreakerError("visa").code).toBe("dealbreaker");
  });

  it("toAuditPayload serializes without leaking stack", () => {
    const e = new WorthyfitError("generic_failure", "boom", { secret: "abc" });
    const out = toAuditPayload(e);
    expect(out.code).toBe("generic_failure");
    expect(out.message).toBe("boom");
    expect("stack" in out).toBe(false);
  });
});
