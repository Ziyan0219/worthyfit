import { openDb, getFlag } from "@worthyfit/db";
import { HuaweiRubric, XinrongRubric, type EvidenceSourceType } from "@worthyfit/shared";
import { effectiveHuaweiSum, effectiveXinrongSum } from "@worthyfit/scoring";
import { z } from "zod";
import { getOrCreateDefaultUserId } from "../onboard/actions";
import { AppShell } from "../ui/app-shell";
import { FeedBoard, type FeedCard } from "./feed-board";
import { Warming } from "./warming";

export const dynamic = "force-dynamic";

type CardRow = {
  opportunity_id: string;
  company_name: string;
  role_title: string;
  final_score: number;
  effort_recommendation: "deep_apply" | "low_cost_apply" | "watch" | "skip";
  overall_confidence: number;
  reason_json: string | null;
  company_future_raw_json: string | null;
  founder_quality_raw_json: string | null;
  missing_info_json: string;
  risk_flags_json: string;
};

const ReasonJson = z.object({
  evidence: z.array(z.string()).optional(),
  reason: z.string().optional(),
});

const RiskFlagsJson = z.array(z.object({ kind: z.string(), detail: z.string() }));

function safeParse<S extends z.ZodTypeAny>(json: string | null | undefined, schema: S): z.infer<S> | null {
  if (!json) return null;
  try {
    return schema.parse(JSON.parse(json));
  } catch {
    return null;
  }
}

function sourceTypes(raw: XinrongRubric | HuaweiRubric | null): EvidenceSourceType[] {
  if (!raw) return ["missing"];
  return Object.values(raw).map((dim) => dim.evidence_quality.source_type);
}

function trustNotice(sources: EvidenceSourceType[]): string | null {
  if (sources.includes("fixture") || sources.includes("seed")) {
    return "Demo evidence: seed/fixture scoring is capped until public sources are connected.";
  }
  if (sources.includes("missing")) {
    return "Evidence incomplete: recommendation is capped until missing sources are filled.";
  }
  return null;
}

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
              s.role_fit_json AS reason_json,
              s.company_future_raw_json,
              s.founder_quality_raw_json,
              s.missing_info_json,
              s.risk_flags_json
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
    const roleFit = safeParse(r.reason_json, ReasonJson);
    const xinrong = safeParse(r.company_future_raw_json, XinrongRubric);
    const huawei = safeParse(r.founder_quality_raw_json, HuaweiRubric);
    const missing = safeParse(r.missing_info_json, z.array(z.string())) ?? [];
    const risks = safeParse(r.risk_flags_json, RiskFlagsJson) ?? [];
    const reason = roleFit?.reason ?? roleFit?.evidence?.[0] ?? "";

    return {
      opportunity_id: r.opportunity_id,
      company_name: r.company_name,
      role_title: r.role_title,
      final_score: r.final_score,
      effort_recommendation: r.effort_recommendation,
      overall_confidence: r.overall_confidence,
      one_line_reason: reason || "Scored against your confirmed assets.",
      company_future_sum: xinrong ? effectiveXinrongSum(xinrong) : null,
      founder_quality_sum: huawei ? effectiveHuaweiSum(huawei) : null,
      missing_info: missing,
      risk_flags: risks,
      provenance: ["Fixture", "Seed", "Rule", "AI", ...(missing.length > 0 ? (["Missing"] as const) : [])],
      trust_notice: trustNotice([...sourceTypes(xinrong), ...sourceTypes(huawei)]),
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
      <AppShell summary="Seed corpus is warming">
        <main className="wf-page">
          <header className="wf-page-header">
            <p>Application Command Center</p>
            <h1>Daily Worthy Feed</h1>
            <p>We are preparing scored opportunities from the local v0 corpus.</p>
          </header>
          <Warming userId={userId} profileId={profile?.id ?? null} />
        </main>
      </AppShell>
    );
  }

  const cards = readFeedCards(userId);
  return (
    <AppShell summary={`${cards.length} scored opportunities`}>
      <main className="wf-page">
        <header className="wf-page-header wf-feed-header">
          <p>Application Command Center</p>
          <h1>Daily Worthy Feed</h1>
          <p>
            Roles are grouped by effort, with the evidence quality visible before you spend time.
          </p>
        </header>
        <FeedBoard cards={cards} />
      </main>
    </AppShell>
  );
}
