import { describe, it, expect } from "vitest";
import { newRequestId, RequestId } from "../src/request_id.js";

describe("request_id", () => {
  it("generates a UUIDv4-shaped string", () => {
    const id = newRequestId();
    expect(id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
  });

  it("Zod schema accepts only valid UUIDs", () => {
    expect(RequestId.safeParse(newRequestId()).success).toBe(true);
    expect(RequestId.safeParse("not-a-uuid").success).toBe(false);
  });

  it("two calls produce different ids", () => {
    expect(newRequestId()).not.toBe(newRequestId());
  });
});
