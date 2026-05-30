import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { ScorePanel, type ScoreRow } from "./score-panel";

function makeXinrong() {
  const q = {
    source_type: "seed",
    strength: "medium",
    specificity: "company_specific",
    citation_url: null,
    notes: "seed demo evidence",
  };
  return JSON.stringify({
    market: {
      score: 3, effective_score: 2, evidence: ["TAM > $1T"], confidence: 0.6,
      missing_info: [], evidence_quality: q, cap_reason: "medium evidence caps score at 2",
      why_not_higher: "No verified TAM citation.", why_not_lower: "Specific seed evidence supports it.",
    },
    team: { score: 3, effective_score: 2, evidence: ["complete senior team"], confidence: 0.6, missing_info: [], evidence_quality: q, cap_reason: "medium evidence caps score at 2", why_not_higher: "No verified team citation.", why_not_lower: "Specific seed evidence supports it." },
    business_model: { score: 2, effective_score: 2, evidence: ["platform"], confidence: 0.6, missing_info: [], evidence_quality: q, cap_reason: null, why_not_higher: "No verified platform citation.", why_not_lower: "Specific seed evidence supports it." },
    technical_advancement: { score: 3, effective_score: 2, evidence: ["intl leader"], confidence: 0.6, missing_info: [], evidence_quality: q, cap_reason: "medium evidence caps score at 2", why_not_higher: "No verified technical citation.", why_not_lower: "Specific seed evidence supports it." },
    cash_flow: { score: 2, effective_score: 2, evidence: ["compounding"], confidence: 0.6, missing_info: [], evidence_quality: q, cap_reason: null, why_not_higher: "No verified cash-flow citation.", why_not_lower: "Specific seed evidence supports it." },
  });
}

function makeHuawei() {
  const q = {
    source_type: "seed",
    strength: "medium",
    specificity: "founder_specific",
    citation_url: null,
    notes: "seed demo evidence",
  };
  return JSON.stringify({
    initiative: {
      score: 3, effective_score: 2, evidence: ["shipped OSS"], confidence: 0.6, missing_info: [],
      reason_higher_not_given: "no public 4/3 evidence",
      evidence_quality: q, cap_reason: "medium evidence caps score at 2",
      why_not_higher: "no public 4/3 evidence", why_not_lower: "Founder-specific seed evidence supports it.",
    },
    conceptual_thinking: {
      score: 2, effective_score: 2, evidence: ["talks at PgConf"], confidence: 0.6, missing_info: [],
      reason_higher_not_given: "limited published systems thinking",
      evidence_quality: q, cap_reason: null,
      why_not_higher: "limited published systems thinking", why_not_lower: "Founder-specific seed evidence supports it.",
    },
    influence: {
      score: 2, effective_score: 2, evidence: ["small team"], confidence: 0.5, missing_info: [],
      reason_higher_not_given: "no exec influence yet",
      evidence_quality: q, cap_reason: null,
      why_not_higher: "no exec influence yet", why_not_lower: "Founder-specific seed evidence supports it.",
    },
    achievement_orientation: {
      score: 3, effective_score: 2, evidence: ["delivers"], confidence: 0.6, missing_info: [],
      reason_higher_not_given: "no comp-wide turnaround",
      evidence_quality: q, cap_reason: "medium evidence caps score at 2",
      why_not_higher: "no comp-wide turnaround", why_not_lower: "Founder-specific seed evidence supports it.",
    },
    resilience: {
      score: 2, effective_score: 2, evidence: ["bootstrapped"], confidence: 0.5, missing_info: [],
      reason_higher_not_given: "no major-crisis evidence",
      evidence_quality: q, cap_reason: null,
      why_not_higher: "no major-crisis evidence", why_not_lower: "Founder-specific seed evidence supports it.",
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
    expect(market.textContent).toContain("effective 2/3");
    expect(market.textContent).toContain("TAM > $1T");
    expect(market.textContent).toContain("Seed evidence");
    expect(market.textContent).toContain("medium");
    expect(market.textContent).toContain("medium evidence caps score at 2");
  });

  it("renders Huawei reason_higher_not_given per quality", () => {
    render(<ScorePanel row={makeRow()} />);
    const init = screen.getByTestId("huawei-initiative");
    expect(init.textContent).toContain("reason_higher_not_given");
    expect(init.textContent).toContain("no public 4/3 evidence");
    expect(init.textContent).toContain("effective 2/3");
    expect(init.textContent).toContain("Seed evidence");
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
