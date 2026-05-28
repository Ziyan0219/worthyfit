"use client";

import { useTransition, type DragEvent } from "react";
import Link from "next/link";
import { setStage } from "../opportunities/[id]/actions.js";

export type PipelineStage =
  | "not_started"
  | "preparing"
  | "applied"
  | "follow_up"
  | "interview"
  | "offer"
  | "rejected"
  | "closed";

export type PipelineCard = {
  id: string;
  company_name: string;
  role_title: string;
  decision_status: string;
  stage: PipelineStage;
};

export const STAGES: Array<{ key: PipelineStage; label: string }> = [
  { key: "not_started", label: "Not started" },
  { key: "preparing", label: "Preparing" },
  { key: "applied", label: "Applied" },
  { key: "follow_up", label: "Follow-up" },
  { key: "interview", label: "Interview" },
  { key: "offer", label: "Offer" },
  { key: "rejected", label: "Rejected" },
  { key: "closed", label: "Closed" },
];

const DRAG_MIME = "application/x-worthyfit-opp";

export function PipelineBoard({ cards }: { cards: PipelineCard[] }) {
  const [, startTransition] = useTransition();
  const byStage = new Map<PipelineStage, PipelineCard[]>();
  for (const s of STAGES) byStage.set(s.key, []);
  for (const c of cards) byStage.get(c.stage)?.push(c);

  function onDrop(stage: PipelineStage) {
    return (e: DragEvent<HTMLElement>) => {
      e.preventDefault();
      const opportunityId = e.dataTransfer.getData(DRAG_MIME);
      if (!opportunityId) return;
      startTransition(async () => {
        await setStage({ opportunity_id: opportunityId, stage });
      });
    };
  }

  return (
    <section
      data-testid="pipeline-board"
      style={{
        display: "grid",
        gridTemplateColumns: `repeat(${STAGES.length}, minmax(160px, 1fr))`,
        gap: 12,
        overflowX: "auto",
      }}
    >
      {STAGES.map(({ key, label }) => (
        <div
          key={key}
          data-testid={`pipeline-column-${key}`}
          onDragOver={(e) => e.preventDefault()}
          onDrop={onDrop(key)}
          style={{
            border: "1px solid #ddd",
            borderRadius: 6,
            padding: 8,
            background: "#fafafa",
            minHeight: 320,
          }}
        >
          <h3 style={{ marginTop: 0 }}>{label}</h3>
          <ul style={{ listStyle: "none", padding: 0, display: "grid", gap: 8 }}>
            {(byStage.get(key) ?? []).map((c) => (
              <li key={c.id}>
                <article
                  draggable
                  data-testid={`pipeline-card-${c.id}`}
                  onDragStart={(e) => e.dataTransfer.setData(DRAG_MIME, c.id)}
                  style={{
                    background: "white",
                    border: "1px solid #ccc",
                    borderRadius: 4,
                    padding: 8,
                    cursor: "grab",
                  }}
                >
                  <strong>{c.company_name}</strong>
                  <div>{c.role_title}</div>
                  <small style={{ color: "#666" }}>{c.decision_status}</small>
                  <div>
                    <Link href={`/opportunities/${c.id}`}>Open</Link>
                  </div>
                </article>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}
