import {
  XinrongRubric,
  HuaweiRubric,
  type XinrongDimensionScore,
  type HuaweiQualityScore,
} from "@worthyfit/shared";
import { z } from "zod";
import { MissingInfoChip, RiskChip } from "../../ui/evidence";
import { ScoreTile } from "../../ui/score";

const Subsection = z.object({
  score_100: z.number(),
  evidence: z.array(z.string()),
  confidence: z.number(),
  missing_info: z.array(z.string()),
});
type Subsection = z.infer<typeof Subsection>;

const RiskFlagRow = z.object({ kind: z.string(), detail: z.string() });
type RiskFlagRow = z.infer<typeof RiskFlagRow>;

export type ScoreRow = {
  company_future_raw_json: string | null;
  founder_quality_raw_json: string | null;
  role_fit_json: string;
  user_diff_json: string;
  app_leverage_json: string;
  risk_penalty_json: string;
  missing_info_json: string;
  risk_flags_json: string;
  final_score: number;
  effort_recommendation: string;
  overall_confidence: number;
};

function safeParse<T>(json: string | null | undefined, schema: z.ZodType<T>): T | null {
  if (!json) return null;
  try {
    return schema.parse(JSON.parse(json));
  } catch {
    return null;
  }
}

export function ScorePanel({ row }: { row: ScoreRow }) {
  const xinrong = safeParse(row.company_future_raw_json, XinrongRubric);
  const huawei = safeParse(row.founder_quality_raw_json, HuaweiRubric);
  const roleFit = safeParse(row.role_fit_json, Subsection);
  const userDiff = safeParse(row.user_diff_json, Subsection);
  const appLev = safeParse(row.app_leverage_json, Subsection);
  const riskPen = safeParse(row.risk_penalty_json, Subsection);
  const missingInfo = safeParse(row.missing_info_json, z.array(z.string())) ?? [];
  const riskFlags = safeParse(row.risk_flags_json, z.array(RiskFlagRow)) ?? [];

  return (
    <section className="wf-score-panel" data-testid="score-panel">
      <header className="wf-score-panel-header" data-testid="score-header">
        <ScoreTile confidence={row.overall_confidence} label="Final score" score={row.final_score} />
        <div>
          <p>Effort router</p>
          <h2>{row.effort_recommendation.replaceAll("_", " ")}</h2>
          <span>Overall confidence {row.overall_confidence.toFixed(2)}</span>
        </div>
      </header>

      <div className="wf-score-sections">
        <XinrongSection raw={xinrong} />
        <HuaweiSection raw={huawei} />
        <SubsectionView title="Role Fit" data={roleFit} testId="section-role-fit" />
        <SubsectionView
          title="User Differentiation"
          data={userDiff}
          testId="section-user-diff"
        />
        <SubsectionView
          title="Application Leverage"
          data={appLev}
          testId="section-app-leverage"
        />
        <SubsectionView
          title="Risk Penalty"
          data={riskPen}
          testId="section-risk-penalty"
        />
      </div>

      <MissingInfoView items={missingInfo} />
      <RiskFlagsView items={riskFlags} />
    </section>
  );
}

function SectionShell({
  title,
  testId,
  children,
}: {
  title: string;
  testId: string;
  children: React.ReactNode;
}) {
  return (
    <article className="wf-score-section" data-testid={testId}>
      <h2>{title}</h2>
      {children}
    </article>
  );
}

function ScoringIncomplete({ subject }: { subject: string }) {
  // Spec section 10: schema-invalid raw output is NEVER rendered to the user.
  return (
    <p className="wf-fail-closed" data-testid="scoring-incomplete">
      Scoring incomplete for {subject}. Retry when more evidence is available.
    </p>
  );
}

function XinrongSection({ raw }: { raw: XinrongRubric | null }) {
  return (
    <SectionShell title="Company Future (Xinrong)" testId="section-company-future">
      {raw ? (
        <DimensionList
          dims={[
            ["market", raw.market],
            ["team", raw.team],
            ["business_model", raw.business_model],
            ["technical_advancement", raw.technical_advancement],
            ["cash_flow", raw.cash_flow],
          ]}
        />
      ) : (
        <ScoringIncomplete subject="company future" />
      )}
    </SectionShell>
  );
}

function HuaweiSection({ raw }: { raw: HuaweiRubric | null }) {
  return (
    <SectionShell title="Founder Quality (Huawei)" testId="section-founder-quality">
      {raw ? (
        <ul className="wf-dimension-list">
          {(
            [
              ["initiative", raw.initiative],
              ["conceptual_thinking", raw.conceptual_thinking],
              ["influence", raw.influence],
              ["achievement_orientation", raw.achievement_orientation],
              ["resilience", raw.resilience],
            ] as Array<[string, HuaweiQualityScore]>
          ).map(([k, q]) => (
            <li key={k} data-testid={`huawei-${k}`}>
              <strong>{k}</strong>
              <span>{q.score}/3</span>
              {q.evidence[0] ? <p>{q.evidence[0]}</p> : null}
              <small>reason_higher_not_given: {q.reason_higher_not_given}</small>
            </li>
          ))}
        </ul>
      ) : (
        <ScoringIncomplete subject="founder quality" />
      )}
    </SectionShell>
  );
}

function DimensionList({ dims }: { dims: Array<[string, XinrongDimensionScore]> }) {
  return (
    <ul className="wf-dimension-list">
      {dims.map(([k, d]) => (
        <li key={k} data-testid={`xinrong-${k}`}>
          <strong>{k}</strong>
          <span>{d.score}/3</span>
          {d.evidence[0] ? <p>{d.evidence[0]}</p> : null}
        </li>
      ))}
    </ul>
  );
}

function SubsectionView({
  title,
  data,
  testId,
}: {
  title: string;
  data: Subsection | null;
  testId: string;
}) {
  return (
    <SectionShell title={title} testId={testId}>
      {data ? (
        <>
          <p className="wf-section-score">
            Score: {data.score_100.toFixed(0)} / 100 · confidence {data.confidence.toFixed(2)}
          </p>
          {data.evidence.length > 0 && (
            <ul className="wf-evidence-list">
              {data.evidence.map((e, i) => (
                <li key={i}>{e}</li>
              ))}
            </ul>
          )}
        </>
      ) : (
        <ScoringIncomplete subject={title.toLowerCase()} />
      )}
    </SectionShell>
  );
}

function MissingInfoView({ items }: { items: string[] }) {
  if (items.length === 0) return null;
  return (
    <article className="wf-score-section wf-score-wide" data-testid="missing-info">
      <h2>Missing information</h2>
      <div className="wf-chip-row">
        {items.map((m) => (
          <MissingInfoChip key={m}>{m}</MissingInfoChip>
        ))}
      </div>
    </article>
  );
}

function RiskFlagsView({ items }: { items: RiskFlagRow[] }) {
  if (items.length === 0) return null;
  return (
    <article className="wf-score-section wf-score-wide" data-testid="risk-flags">
      <h2>Risk flags</h2>
      <div className="wf-chip-row">
        {items.map((f) => (
          <RiskChip key={`${f.kind}-${f.detail}`}>
            <span data-testid={`risk-flag-${f.kind}`}>
              <code>{f.kind}</code>: {f.detail}
            </span>
          </RiskChip>
        ))}
      </div>
    </article>
  );
}
