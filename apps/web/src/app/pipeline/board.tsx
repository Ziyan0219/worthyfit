"use client";

import { useTransition, type DragEvent } from "react";
import Link from "next/link";
import { setStage } from "../opportunities/[id]/actions";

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

export const STAGES: Array<{ key: PipelineStage; label: string; note: string }> = [
  { key: "not_started", label: "Not started", note: "Inbox" },
  { key: "preparing", label: "Preparing", note: "Drafting" },
  { key: "applied", label: "Applied", note: "Submitted" },
  { key: "follow_up", label: "Follow-up", note: "Warm touch" },
  { key: "interview", label: "Interview", note: "Active loop" },
  { key: "offer", label: "Offer", note: "Decision" },
  { key: "rejected", label: "Rejected", note: "Closed loss" },
  { key: "closed", label: "Closed", note: "Archived" },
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
    <section className="wf-pipeline-board" data-testid="pipeline-board">
      {STAGES.map(({ key, label, note }) => {
        const stageCards = byStage.get(key) ?? [];
        return (
          <section
            className="wf-pipeline-column"
            data-testid={`pipeline-column-${key}`}
            key={key}
            onDragOver={(e) => e.preventDefault()}
            onDrop={onDrop(key)}
          >
            <header>
              <div>
                <h2>{label}</h2>
                <p>{note}</p>
              </div>
              <span>{stageCards.length}</span>
            </header>
            <ul>
              {stageCards.map((card) => (
                <li key={card.id}>
                  <article
                    className="wf-pipeline-card"
                    data-testid={`pipeline-card-${card.id}`}
                    draggable
                    onDragStart={(e) => e.dataTransfer.setData(DRAG_MIME, card.id)}
                  >
                    <strong>{card.company_name}</strong>
                    <span>{card.role_title}</span>
                    <small>{card.decision_status.replaceAll("_", " ")}</small>
                    <Link href={`/opportunities/${card.id}`}>Open memo</Link>
                  </article>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </section>
  );
}
