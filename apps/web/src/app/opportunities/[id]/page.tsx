import Link from "next/link";
import { notFound } from "next/navigation";
import { openDb } from "@worthyfit/db";
import { getOrCreateDefaultUserId } from "../../onboard/actions";
import { AppShell } from "../../ui/app-shell";
import { ScorePanel, type ScoreRow } from "./score-panel";

export const dynamic = "force-dynamic";

function readScore(oppId: string): ScoreRow | null {
  return (
    (openDb().$client
      .prepare(
        `SELECT company_future_raw_json, founder_quality_raw_json,
                role_fit_json, user_diff_json, app_leverage_json, risk_penalty_json,
                missing_info_json, risk_flags_json,
                final_score, effort_recommendation, overall_confidence
           FROM opportunity_scores
          WHERE opportunity_id = ?
          ORDER BY created_at DESC
          LIMIT 1`,
      )
      .get(oppId) as ScoreRow | null | undefined) ?? null
  );
}

export default async function OpportunityPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const userId = await getOrCreateDefaultUserId();
  const { id } = await params;
  const opp = openDb().$client
    .prepare(
      `SELECT o.id, o.decision_status, c.name AS company_name, r.title AS role_title
         FROM opportunities o
         JOIN roles r ON r.id = o.role_id
         JOIN companies c ON c.id = r.company_id
        WHERE o.id = ? AND o.user_id = ?`,
    )
    .get(id, userId) as
    | { id: string; decision_status: string; company_name: string; role_title: string }
    | undefined;
  if (!opp) notFound();

  const score = readScore(id);

  return (
    <AppShell summary={`${opp.company_name} research memo`}>
      <main className="wf-page">
        <nav className="wf-breadcrumb">
          <Link href="/feed">Back to feed</Link>
        </nav>

        <header className="wf-opportunity-hero">
          <div>
            <p>Opportunity Research Memo</p>
            <h1>
              {opp.company_name} / {opp.role_title}
            </h1>
            <span>Decision status: {opp.decision_status}</span>
          </div>
          <nav className="wf-hero-actions" aria-label="Opportunity actions">
            <Link className="wf-button wf-button-primary" href={`/opportunities/${id}/thesis`}>
              Deep Thesis
            </Link>
            <Link className="wf-button" href={`/opportunities/${id}/connect`}>
              Connection Assist
            </Link>
            <button className="wf-button" disabled title="coming in v0.2" type="button">
              Apply Studio v0.2
            </button>
          </nav>
        </header>

        {score ? (
          <ScorePanel row={score} />
        ) : (
          <p className="wf-empty">Score not yet available. Refresh once seed.warmup completes.</p>
        )}
      </main>
    </AppShell>
  );
}
