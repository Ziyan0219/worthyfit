import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

const { notFoundMock } = vi.hoisted(() => ({
  notFoundMock: vi.fn(() => {
    throw new Error("__NOT_FOUND__");
  }),
}));
vi.mock("next/navigation", () => ({ notFound: notFoundMock }));

import AdminLayout from "./layout.js";

let saved: string | undefined;

beforeEach(() => {
  saved = process.env.ADMIN_DEBUG;
  notFoundMock.mockClear();
});

afterEach(() => {
  if (saved === undefined) delete process.env.ADMIN_DEBUG;
  else process.env.ADMIN_DEBUG = saved;
});

describe("/admin gating", () => {
  it("calls notFound() when ADMIN_DEBUG is unset", () => {
    delete process.env.ADMIN_DEBUG;
    expect(() => AdminLayout({ children: null })).toThrow("__NOT_FOUND__");
    expect(notFoundMock).toHaveBeenCalledTimes(1);
  });

  it("calls notFound() when ADMIN_DEBUG is any value other than 'true'", () => {
    process.env.ADMIN_DEBUG = "1";
    expect(() => AdminLayout({ children: null })).toThrow("__NOT_FOUND__");
    process.env.ADMIN_DEBUG = "true ";
    expect(() => AdminLayout({ children: null })).toThrow("__NOT_FOUND__");
  });

  it("renders when ADMIN_DEBUG=true", () => {
    process.env.ADMIN_DEBUG = "true";
    const out = AdminLayout({ children: "ok" });
    expect(out).toBeTruthy();
    expect(notFoundMock).not.toHaveBeenCalled();
  });
});
