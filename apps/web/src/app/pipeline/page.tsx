import Link from "next/link";
import { openDb } from "@worthyfit/db";
import { getOrCreateDefaultUserId } from "../onboard/actions";
import { AppShell } from "../ui/app-shell";
import { PipelineBoard, type PipelineCard, type PipelineStage } from "./board";

export const dynamic = "force-dynamic";

export default async function PipelinePage() {
  const userId = await getOrCreateDefaultUserId();
  const rows = openDb().$client
    .prepare(
      `SELECT o.id, c.name AS company_name, r.title AS role_title,
              o.decision_status, o.pipeline_stage AS stage
         FROM opportunities o
         JOIN roles r ON r.id = o.role_id
         JOIN companies c ON c.id = r.company_id
        WHERE o.user_id = ?
        ORDER BY o.updated_at DESC`,
    )
    .all(userId) as Array<{
    id: string;
    company_name: string;
    role_title: string;
    decision_status: string;
    stage: PipelineStage;
  }>;

  const cards: PipelineCard[] = rows;

  return (
    <AppShell summary={`${cards.length} tracked opportunities`}>
      <main className="wf-page">
        <nav className="wf-breadcrumb">
          <Link href="/feed">Back to feed</Link>
        </nav>
        <header className="wf-page-header">
          <p>Application Operations</p>
          <h1>Pipeline</h1>
          <p>Drag roles across stages after you decide where each application belongs.</p>
        </header>
        <PipelineBoard cards={cards} />
      </main>
    </AppShell>
  );
}
