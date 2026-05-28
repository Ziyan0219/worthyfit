import { openDb, getFlag } from "@worthyfit/db";
import { getOrCreateDefaultUserId } from "../onboard/actions.js";
import { FeedBoard, type FeedCard } from "./feed-board.js";
import { Warming } from "./warming.js";

export const dynamic = "force-dynamic";

type CardRow = {
  opportunity_id: string;
  company_name: string;
  role_title: string;
  final_score: number;
  effort_recommendation: "deep_apply" | "low_cost_apply" | "watch" | "skip";
  overall_confidence: number;
  reason_json: string | null;
};

function readFeedCards(userId: string): FeedCard[] {
  // Join opportunities with their newest opportunity_scores row. SQLite's
  // window functions are available in 3.25+ (we ship better-sqlite3 11 which
  // bundles a modern build), but for portability use a correlated subquery.
  const rows = openDb().$client
    .prepare(
      `SELECT o.id            AS opportunity_id,
              c.name          AS company_name,
              r.title         AS role_title,
              s.final_score,
              s.effort_recommendation,
              s.overall_confidence,
              s.role_fit_json AS reason_json
         FROM opportunities o
         JOIN roles     r ON r.id = o.role_id
         JOIN companies c ON c.id = r.company_id
         JOIN opportunity_scores s
           ON s.id = (
             SELECT id FROM opportunity_scores
              WHERE opportunity_id = o.id
              ORDER BY created_at DESC
              LIMIT 1
           )
        WHERE o.user_id = ?
          AND o.decision_status = 'feed'
        ORDER BY s.final_score DESC, c.name ASC`,
    )
    .all(userId) as CardRow[];

  return rows.map((r) => {
    let reason = "";
    if (r.reason_json) {
      try {
        const rf = JSON.parse(r.reason_json) as { evidence?: string[]; reason?: string };
        reason = rf.reason ?? rf.evidence?.[0] ?? "";
      } catch {
        reason = "";
      }
    }
    return {
      opportunity_id: r.opportunity_id,
      company_name: r.company_name,
      role_title: r.role_title,
      final_score: r.final_score,
      effort_recommendation: r.effort_recommendation,
      overall_confidence: r.overall_confidence,
      one_line_reason: reason || "Scored against your confirmed assets.",
    };
  });
}

export default async function FeedPage() {
  const userId = await getOrCreateDefaultUserId();
  const seedWarmedAt = await getFlag("seed_warmed_at");

  const profile = openDb().$client
    .prepare(
      `SELECT id FROM career_profiles
        WHERE user_id = ? AND profile_version > 0
        ORDER BY profile_version DESC LIMIT 1`,
    )
    .get(userId) as { id: string } | undefined;

  if (!seedWarmedAt) {
    return (
      <main style={{ fontFamily: "system-ui", padding: 32 }}>
        <h1>Worthy Feed</h1>
        <Warming userId={userId} profileId={profile?.id ?? null} />
      </main>
    );
  }

  const cards = readFeedCards(userId);
  return (
    <main style={{ fontFamily: "system-ui", padding: 32 }}>
      <h1>Worthy Feed</h1>
      <FeedBoard cards={cards} />
    </main>
  );
}
