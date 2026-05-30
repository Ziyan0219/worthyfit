import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { FeedBoard, type FeedCard } from "./feed-board";
import { Warming, WARMING_COPY } from "./warming";

describe("/feed warming view", () => {
  it("renders the spec warming copy", () => {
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
      company_future_sum: 14,
      founder_quality_sum: 13,
      provenance: ["Fixture", "Seed", "Rule", "AI"],
      trust_notice: "Demo evidence: seed/fixture scoring is capped until public sources are connected.",
    },
    {
      opportunity_id: "o-low",
      company_name: "Beta",
      role_title: "Backend",
      final_score: 60,
      effort_recommendation: "low_cost_apply",
      overall_confidence: 0.55,
      one_line_reason: "Some overlap; effort-bounded.",
      company_future_sum: 12,
      founder_quality_sum: 11,
      provenance: ["Fixture", "Seed", "Rule", "AI"],
    },
    {
      opportunity_id: "o-watch",
      company_name: "Gamma",
      role_title: "Eng",
      final_score: 40,
      effort_recommendation: "watch",
      overall_confidence: 0.3,
      one_line_reason: "Watching for stronger signal.",
      missing_info: ["founder_public_signal"],
      provenance: ["Fixture", "Seed", "Rule", "AI", "Missing"],
    },
    {
      opportunity_id: "o-skip",
      company_name: "Delta",
      role_title: "Eng",
      final_score: 20,
      effort_recommendation: "skip",
      overall_confidence: 0.2,
      one_line_reason: "Skipping - low fit.",
      risk_flags: [{ kind: "xinrong_sum_lt_9", detail: "company sum below focus gate" }],
      provenance: ["Fixture", "Seed", "Rule", "AI", "Missing"],
    },
  ];

  it("renders four effort groups", () => {
    render(<FeedBoard cards={sample} />);
    for (const k of ["deep_apply", "low_cost_apply", "watch", "skip"] as const) {
      expect(screen.getByTestId(`feed-group-${k}`)).toBeInTheDocument();
    }
  });

  it("each card shows company, role, score, one-line reason, and provenance badges", () => {
    render(<FeedBoard cards={sample} />);
    const card = screen.getByTestId("feed-card-o-deep");
    expect(card.textContent).toContain("Anchor");
    expect(card.textContent).toContain("SWE");
    expect(card.textContent).toContain("88");
    expect(card.textContent).toContain("Strong evidence");
    const provenance = card.querySelector('[data-testid="ai-provenance"]')!;
    expect(provenance.textContent).toContain("Fixture");
    expect(provenance.textContent).toContain("Rule");
    expect(provenance.textContent).toContain("Confidence high");
    expect(card.textContent).toContain("Demo evidence");
  });

  it("renders the selected opportunity inspector with Apply Studio disabled", () => {
    render(<FeedBoard cards={sample} />);
    expect(screen.getByText("Selected Opportunity")).toBeInTheDocument();
    expect(screen.getByText("Open Memo")).toBeInTheDocument();

    const button = screen.getByTestId("apply-studio-disabled") as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(button.title).toBe("coming in v0.2");
  });
});
