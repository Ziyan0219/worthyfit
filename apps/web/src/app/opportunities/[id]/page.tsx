import Link from "next/link";
import { notFound } from "next/navigation";
import { openDb } from "@worthyfit/db";
import { getOrCreateDefaultUserId } from "../../onboard/actions.js";
import { ScorePanel, type ScoreRow } from "./score-panel.js";

export const dynamic = "force-dynamic";

function readScore(oppId: string): ScoreRow | null {
  return openDb().$client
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
    .get(oppId) as ScoreRow | null | undefined ?? null;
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
    <main style={{ fontFamily: "system-ui", padding: 32 }}>
      <nav style={{ marginBottom: 16 }}>
        <Link href="/feed">← Back to feed</Link>
      </nav>
      <h1>
        {opp.company_name} · {opp.role_title}
      </h1>
      <p style={{ color: "#666" }}>Decision: {opp.decision_status}</p>
      <nav style={{ display: "flex", gap: 12, margin: "12px 0" }}>
        <Link href={`/opportunities/${id}/thesis`}>Thesis</Link>
        <Link href={`/opportunities/${id}/connect`}>Connection Assist</Link>
      </nav>
      {score ? (
        <ScorePanel row={score} />
      ) : (
        <p>Score not yet available — refresh once seed.warmup completes.</p>
      )}
    </main>
  );
}
