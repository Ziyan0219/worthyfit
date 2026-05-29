import { describe, expect, it } from "vitest";
import { shouldStartWorkflowRunner } from "../../instrumentation";

describe("instrumentation runner guard", () => {
  it("starts in local Next dev where NEXT_RUNTIME can be undefined", () => {
    expect(shouldStartWorkflowRunner(undefined)).toBe(true);
  });

  it("starts in the Node runtime and skips Edge", () => {
    expect(shouldStartWorkflowRunner("nodejs")).toBe(true);
    expect(shouldStartWorkflowRunner("edge")).toBe(false);
  });
});
