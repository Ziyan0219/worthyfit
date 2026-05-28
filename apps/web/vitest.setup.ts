import "@testing-library/jest-dom/vitest";
import { afterEach } from "vitest";
import { cleanup } from "@testing-library/react";

afterEach(() => {
  cleanup();
});

// Default to fixture-mode AI router during unit tests. Individual tests can
// override by setting CHEAP_PROVIDER / STRONG_PROVIDER explicitly before
// importing the modules under test.
process.env.WORTHYFIT_LLM_MODE ??= "fixture";
process.env.CHEAP_PROVIDER ??= "fixture";
process.env.STRONG_PROVIDER ??= "fixture";
