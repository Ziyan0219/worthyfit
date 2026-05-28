import Link from "next/link";
import { openDb } from "@worthyfit/db";
import { getOrCreateDefaultUserId } from "../onboard/actions.js";
import { PipelineBoard, type PipelineCard, type PipelineStage } from "./board.js";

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
    <main style={{ fontFamily: "system-ui", padding: 32 }}>
      <nav style={{ marginBottom: 16 }}>
        <Link href="/feed">← Back to feed</Link>
      </nav>
      <h1>Pipeline</h1>
      <PipelineBoard cards={cards} />
    </main>
  );
}
