import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { ScorePanel, type ScoreRow } from "./score-panel.js";

function makeXinrong() {
  return JSON.stringify({
    market: { score: 3, evidence: ["TAM > $1T"], confidence: 0.8, missing_info: [] },
    team: { score: 3, evidence: ["complete senior team"], confidence: 0.8, missing_info: [] },
    business_model: { score: 2, evidence: ["platform"], confidence: 0.6, missing_info: [] },
    technical_advancement: { score: 3, evidence: ["intl leader"], confidence: 0.7, missing_info: [] },
    cash_flow: { score: 2, evidence: ["compounding"], confidence: 0.6, missing_info: [] },
  });
}

function makeHuawei() {
  return JSON.stringify({
    initiative: {
      score: 3, evidence: ["shipped OSS"], confidence: 0.7, missing_info: [],
      reason_higher_not_given: "no public 4/3 evidence",
    },
    conceptual_thinking: {
      score: 2, evidence: ["talks at PgConf"], confidence: 0.6, missing_info: [],
      reason_higher_not_given: "limited published systems thinking",
    },
    influence: {
      score: 2, evidence: ["small team"], confidence: 0.5, missing_info: [],
      reason_higher_not_given: "no exec influence yet",
    },
    achievement_orientation: {
      score: 3, evidence: ["delivers"], confidence: 0.7, missing_info: [],
      reason_higher_not_given: "no comp-wide turnaround",
    },
    resilience: {
      score: 2, evidence: ["bootstrapped"], confidence: 0.5, missing_info: [],
      reason_higher_not_given: "no major-crisis evidence",
    },
  });
}

const baseSubsection = JSON.stringify({
  score_100: 70, evidence: ["overlap on postgres"], confidence: 0.6, missing_info: [],
});

function makeRow(overrides: Partial<ScoreRow> = {}): ScoreRow {
  return {
    company_future_raw_json: makeXinrong(),
    founder_quality_raw_json: makeHuawei(),
    role_fit_json: baseSubsection,
    user_diff_json: baseSubsection,
    app_leverage_json: baseSubsection,
    risk_penalty_json: baseSubsection,
    missing_info_json: JSON.stringify(["company_strong_score_pending"]),
    risk_flags_json: JSON.stringify([
      { kind: "xinrong_sum_lt_12", detail: "capped at 'watch'" },
    ]),
    final_score: 72,
    effort_recommendation: "deep_apply",
    overall_confidence: 0.65,
    ...overrides,
  };
}

describe("ScorePanel", () => {
  it("renders all six section headings", () => {
    render(<ScorePanel row={makeRow()} />);
    expect(screen.getByTestId("section-company-future")).toBeInTheDocument();
    expect(screen.getByTestId("section-founder-quality")).toBeInTheDocument();
    expect(screen.getByTestId("section-role-fit")).toBeInTheDocument();
    expect(screen.getByTestId("section-user-diff")).toBeInTheDocument();
    expect(screen.getByTestId("section-app-leverage")).toBeInTheDocument();
    expect(screen.getByTestId("section-risk-penalty")).toBeInTheDocument();
  });

  it("renders raw Xinrong dim breakdown with evidence", () => {
    render(<ScorePanel row={makeRow()} />);
    const market = screen.getByTestId("xinrong-market");
    expect(market.textContent).toContain("market");
    expect(market.textContent).toContain("3/3");
    expect(market.textContent).toContain("TAM > $1T");
  });

  it("renders Huawei reason_higher_not_given per quality", () => {
    render(<ScorePanel row={makeRow()} />);
    const init = screen.getByTestId("huawei-initiative");
    expect(init.textContent).toContain("reason_higher_not_given");
    expect(init.textContent).toContain("no public 4/3 evidence");
  });

  it("renders missing_info list and risk_flags with kind + detail", () => {
    render(<ScorePanel row={makeRow()} />);
    expect(screen.getByTestId("missing-info").textContent).toContain(
      "company_strong_score_pending",
    );
    const flag = screen.getByTestId("risk-flag-xinrong_sum_lt_12");
    expect(flag.textContent).toContain("xinrong_sum_lt_12");
    expect(flag.textContent).toContain("capped at 'watch'");
  });

  it("renders 'Scoring incomplete' (fail-closed) for a subsection whose JSON is invalid; the rest still render", () => {
    const row = makeRow({ role_fit_json: "{not valid json" });
    render(<ScorePanel row={row} />);
    const fail = screen.getByTestId("section-role-fit");
    expect(fail.querySelector('[data-testid="scoring-incomplete"]')).toBeTruthy();
    // Other sections still render normally.
    expect(screen.getByTestId("section-app-leverage").textContent).toContain("Score:");
    expect(
      screen.getByTestId("section-app-leverage").querySelector('[data-testid="scoring-incomplete"]'),
    ).toBeFalsy();
  });

  it("never renders the raw invalid JSON to the user", () => {
    const row = makeRow({ company_future_raw_json: '{"market":{"score":99}}' });
    const { container } = render(<ScorePanel row={row} />);
    expect(container.textContent).not.toContain("99");
    expect(container.textContent).not.toContain('"market":{"score":99}');
  });
});
