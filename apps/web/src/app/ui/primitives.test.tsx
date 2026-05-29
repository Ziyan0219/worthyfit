import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ConfidenceBadge, EffortBadge, ProvenanceBadge } from "./badges";
import { EvidenceChip, MissingInfoChip } from "./evidence";
import { ScoreTile } from "./score";
import { EmptyState } from "./empty-state";

describe("ui primitives", () => {
  it("renders trust/provenance labels", () => {
    render(
      <>
        <EffortBadge effort="watch" />
        <ConfidenceBadge confidence={0.83} />
        <ProvenanceBadge source="Fixture" />
        <EvidenceChip>Founder evidence</EvidenceChip>
        <MissingInfoChip>external company data</MissingInfoChip>
      </>,
    );
    expect(screen.getByText("Watch")).toBeInTheDocument();
    expect(screen.getByText("Confidence high")).toBeInTheDocument();
    expect(screen.getByText("Fixture")).toBeInTheDocument();
    expect(screen.getByText("Founder evidence")).toBeInTheDocument();
    expect(screen.getByText("external company data")).toBeInTheDocument();
  });

  it("renders rounded score without false precision", () => {
    render(<ScoreTile score={46.95} confidence={0.83} label="final score" />);
    expect(screen.getByText("47")).toBeInTheDocument();
    expect(screen.getByText("final score")).toBeInTheDocument();
    expect(screen.getByText("83% confidence")).toBeInTheDocument();
  });

  it("renders a useful empty state", () => {
    render(<EmptyState title="No deep apply yet" body="Evidence is incomplete." />);
    expect(screen.getByText("No deep apply yet")).toBeInTheDocument();
    expect(screen.getByText("Evidence is incomplete.")).toBeInTheDocument();
  });
});
