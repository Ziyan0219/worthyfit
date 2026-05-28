import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { FeedBoard, type FeedCard } from "./feed-board.js";
import { Warming, WARMING_COPY } from "./warming.js";

describe("/feed warming view", () => {
  it("renders the spec §7 warming copy", () => {
    render(<Warming userId="u1" profileId={null} />);
    expect(screen.getByTestId("feed-warming").textContent).toContain(WARMING_COPY);
  });

  it("disables Refresh when there is no profile yet", () => {
    render(<Warming userId="u1" profileId={null} />);
    expect((screen.getByTestId("warming-refresh") as HTMLButtonElement).disabled).toBe(true);
  });
});

describe("/feed board", () => {
  const sample: FeedCard[] = [
    {
      opportunity_id: "o-deep",
      company_name: "Anchor",
      role_title: "SWE",
      final_score: 88,
      effort_recommendation: "deep_apply",
      overall_confidence: 0.75,
      one_line_reason: "Strong evidence: Postgres + TS overlap.",
    },
    {
      opportunity_id: "o-low",
      company_name: "Beta",
      role_title: "Backend",
      final_score: 60,
      effort_recommendation: "low_cost_apply",
      overall_confidence: 0.55,
      one_line_reason: "Some overlap; effort-bounded.",
    },
    {
      opportunity_id: "o-watch",
      company_name: "Gamma",
      role_title: "Eng",
      final_score: 40,
      effort_recommendation: "watch",
      overall_confidence: 0.3,
      one_line_reason: "Watching for stronger signal.",
    },
    {
      opportunity_id: "o-skip",
      company_name: "Delta",
      role_title: "Eng",
      final_score: 20,
      effort_recommendation: "skip",
      overall_confidence: 0.2,
      one_line_reason: "Skipping — low fit.",
    },
  ];

  it("renders four effort groups", () => {
    render(<FeedBoard cards={sample} />);
    for (const k of ["deep_apply", "low_cost_apply", "watch", "skip"] as const) {
      expect(screen.getByTestId(`feed-group-${k}`)).toBeInTheDocument();
    }
  });

  it("each card shows company · role · score badge · one-line reason · provenance label", () => {
    render(<FeedBoard cards={sample} />);
    const card = screen.getByTestId("feed-card-o-deep");
    expect(card.textContent).toContain("Anchor");
    expect(card.textContent).toContain("SWE");
    expect(card.textContent).toContain("88");
    expect(card.textContent).toContain("Strong evidence");
    const provenance = card.querySelector('[data-testid="ai-provenance"]')!;
    expect(provenance.textContent).toBe("AI-assisted · Evidence available · Confidence high");
  });

  it("renders the Apply Studio button disabled with the v0.2 tooltip", () => {
    render(<FeedBoard cards={sample} />);
    const buttons = screen.getAllByTestId("apply-studio-disabled") as HTMLButtonElement[];
    expect(buttons.length).toBe(sample.length);
    for (const b of buttons) {
      expect(b.disabled).toBe(true);
      expect(b.title).toBe("coming in v0.2");
    }
  });
});
