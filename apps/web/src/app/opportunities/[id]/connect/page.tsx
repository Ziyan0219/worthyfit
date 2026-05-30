import Link from "next/link";
import { notFound } from "next/navigation";
import { openDb } from "@worthyfit/db";
import { getOrCreateDefaultUserId } from "../../../onboard/actions";
import { AppShell } from "../../../ui/app-shell";
import { ConnectCard, type TargetView } from "./connect-card";
import { FindConnections } from "./find-connections";

export const dynamic = "force-dynamic";

type TargetRow = {
  id: string;
  name: string;
  role_title: string | null;
  channel: "email" | "linkedin" | "unknown";
  relevance_reason: string;
  source_url: string | null;
};
type DraftRow = {
  id: string;
  target_id: string;
  kind: "cold_email" | "linkedin_note" | "follow_up";
  subject: string;
  body: string;
  status: "draft" | "approved" | "discarded";
};

export default async function ConnectPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const userId = await getOrCreateDefaultUserId();
  const { id } = await params;

  const opp = openDb().$client
    .prepare(
      `SELECT o.id, c.name AS company_name, r.title AS role_title
         FROM opportunities o
         JOIN roles r ON r.id = o.role_id
         JOIN companies c ON c.id = r.company_id
        WHERE o.id = ? AND o.user_id = ?`,
    )
    .get(id, userId) as
    | { id: string; company_name: string; role_title: string }
    | undefined;
  if (!opp) notFound();

  const targets = openDb().$client
    .prepare(
      `SELECT id, name, role_title, channel, relevance_reason, source_url
         FROM connection_targets
        WHERE opportunity_id = ?
        ORDER BY created_at ASC`,
    )
    .all(id) as TargetRow[];

  const drafts =
    targets.length === 0
      ? []
      : (openDb().$client
          .prepare(
            `SELECT id, target_id, kind, subject, body, status
               FROM outreach_messages
              WHERE opportunity_id = ?
              ORDER BY created_at ASC`,
          )
          .all(id) as DraftRow[]);

  const targetViews: TargetView[] = targets.map((t) => ({
    ...t,
    drafts: drafts.filter((d) => d.target_id === t.id),
  }));

  return (
    <AppShell summary={`${opp.company_name} connection workspace`}>
      <main className="wf-page">
        <nav className="wf-breadcrumb">
          <Link href={`/opportunities/${id}`}>Back to research memo</Link>
        </nav>

        <header className="wf-connect-hero">
          <div>
            <p>Connection Assist</p>
            <h1>{opp.company_name}</h1>
            <span>{opp.role_title}</span>
          </div>
          <aside>
            v0 drafts messages only. It never sends outreach or changes external systems.
          </aside>
        </header>

        {targets.length === 0 ? (
          <FindConnections opportunityId={id} />
        ) : (
          <section className="wf-connect-grid">
            {targetViews.map((t) => (
              <ConnectCard key={t.id} target={t} opportunityId={id} />
            ))}
          </section>
        )}
      </main>
    </AppShell>
  );
}
