import Link from "next/link";
import { notFound } from "next/navigation";
import { openDb } from "@worthyfit/db";
import { getOrCreateDefaultUserId } from "../../../onboard/actions.js";
import { enqueueThesisDraft } from "./actions.js";

export const dynamic = "force-dynamic";

type ThesisRow = {
  sections_json: string;
  prompt_version: string;
  confidence: number;
};

type CompanyCache = { evidence?: string[] };

export default async function ThesisPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const userId = await getOrCreateDefaultUserId();
  const { id } = await params;

  const opp = openDb().$client
    .prepare(
      `SELECT o.id, c.name AS company_name, r.title AS role_title,
              c.future_score_cache_json
         FROM opportunities o
         JOIN roles r ON r.id = o.role_id
         JOIN companies c ON c.id = r.company_id
        WHERE o.id = ? AND o.user_id = ?`,
    )
    .get(id, userId) as
    | {
        id: string;
        company_name: string;
        role_title: string;
        future_score_cache_json: string | null;
      }
    | undefined;
  if (!opp) notFound();

  const thesis = openDb().$client
    .prepare(
      `SELECT sections_json, prompt_version, confidence
         FROM theses
        WHERE opportunity_id = ?
        ORDER BY created_at DESC
        LIMIT 1`,
    )
    .get(id) as ThesisRow | undefined;

  if (thesis) {
    let sections: { why_worthy?: string; risks?: string; effort_reasoning?: string } = {};
    try {
      sections = JSON.parse(thesis.sections_json);
    } catch {
      // Fall through to fail-closed block below.
    }
    if (sections.why_worthy && sections.risks && sections.effort_reasoning) {
      return (
        <ThesisShell oppId={id} company={opp.company_name} role={opp.role_title}>
          <article data-testid="thesis-rendered">
            <h2>Why this is worthy</h2>
            <p>{sections.why_worthy}</p>
            <h2>Risks</h2>
            <p>{sections.risks}</p>
            <h2>Effort reasoning</h2>
            <p>{sections.effort_reasoning}</p>
            <small style={{ color: "#888" }}>
              prompt {thesis.prompt_version} · confidence {thesis.confidence.toFixed(2)}
            </small>
          </article>
        </ThesisShell>
      );
    }
  }

  // No thesis yet. Check whether the company strong cache has any evidence to
  // cite — if it doesn't, we MUST fail closed (spec §10) and refuse to
  // enqueue a job that would be guaranteed to fail anyway.
  let companyEvidenceLen = 0;
  if (opp.future_score_cache_json) {
    try {
      const cache = JSON.parse(opp.future_score_cache_json) as CompanyCache;
      companyEvidenceLen = cache.evidence?.length ?? 0;
    } catch {
      companyEvidenceLen = 0;
    }
  }

  if (companyEvidenceLen === 0) {
    return (
      <ThesisShell oppId={id} company={opp.company_name} role={opp.role_title}>
        <p data-testid="thesis-fail-closed">
          We couldn&apos;t synthesize a thesis with the evidence available. Showing partial
          scoring instead.{" "}
          <Link href={`/opportunities/${id}`}>← Back to score panel</Link>
        </p>
      </ThesisShell>
    );
  }

  // Enqueue the job idempotently and show the synthesizing placeholder.
  await enqueueThesisDraft({ opportunity_id: id });

  return (
    <ThesisShell oppId={id} company={opp.company_name} role={opp.role_title}>
      <p data-testid="thesis-pending">Synthesizing your thesis…</p>
      <p style={{ fontSize: 12, color: "#888" }}>
        This page will refresh when the strong-tier draft completes.
      </p>
    </ThesisShell>
  );
}

function ThesisShell({
  oppId,
  company,
  role,
  children,
}: {
  oppId: string;
  company: string;
  role: string;
  children: React.ReactNode;
}) {
  return (
    <main style={{ fontFamily: "system-ui", padding: 32 }}>
      <nav style={{ marginBottom: 16 }}>
        <Link href={`/opportunities/${oppId}`}>← Back to score panel</Link>
      </nav>
      <h1>
        Thesis · {company} · {role}
      </h1>
      {children}
    </main>
  );
}
