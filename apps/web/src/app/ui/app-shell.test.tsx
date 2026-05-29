import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { AppShell } from "./app-shell";

describe("AppShell", () => {
  it("renders WorthyFit navigation and fixture mode provenance", () => {
    render(
      <AppShell mode="Fixture Demo" summary="5 scored opportunities">
        <main>Page body</main>
      </AppShell>,
    );

    expect(screen.getByText("WorthyFit")).toBeInTheDocument();
    expect(screen.getByText("Feed")).toBeInTheDocument();
    expect(screen.getByText("Pipeline")).toBeInTheDocument();
    expect(screen.getByText("Fixture Demo")).toBeInTheDocument();
    expect(screen.getByText("5 scored opportunities")).toBeInTheDocument();
    expect(screen.getByText("Page body")).toBeInTheDocument();
  });
});
