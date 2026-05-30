"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ConfidenceBadge, EffortBadge, ProvenanceBadge } from "../ui/badges";
import { EmptyState } from "../ui/empty-state";
import { MissingInfoChip, RiskChip } from "../ui/evidence";
import { ScoreTile } from "../ui/score";

export type FeedCard = {
  opportunity_id: string;
  company_name: string;
  role_title: string;
  final_score: number;
  effort_recommendation: "deep_apply" | "low_cost_apply" | "watch" | "skip";
  overall_confidence: number;
  one_line_reason: string;
  company_future_sum?: number | null;
  founder_quality_sum?: number | null;
  missing_info?: string[];
  risk_flags?: Array<{ kind: string; detail: string }>;
  provenance?: Array<"AI" | "Fixture" | "Missing" | "Rule" | "Seed" | "User">;
  trust_notice?: string | null;
};

const GROUPS: Array<{
  key: FeedCard["effort_recommendation"];
  label: string;
  note: string;
}> = [
  { key: "deep_apply", label: "Deep", note: "High fit with evidence" },
  { key: "low_cost_apply", label: "Low-cost", note: "Worth a fast package" },
  { key: "watch", label: "Watch", note: "Needs more signal" },
  { key: "skip", label: "Skip", note: "Not worth time now" },
];

function defaultProvenance(card: FeedCard): FeedCard["provenance"] {
  const items: FeedCard["provenance"] = ["Rule", "AI", "Fixture"];
  if ((card.missing_info?.length ?? 0) > 0) items.push("Missing");
  return card.provenance ?? items;
}

export function FeedCockpit({ cards }: { cards: FeedCard[] }) {
  const byGroup = useMemo(() => {
    const groups = new Map<FeedCard["effort_recommendation"], FeedCard[]>();
    for (const g of GROUPS) groups.set(g.key, []);
    for (const card of cards) groups.get(card.effort_recommendation)?.push(card);
    return groups;
  }, [cards]);

  const [selectedId, setSelectedId] = useState(cards[0]?.opportunity_id ?? "");
  const selected = cards.find((card) => card.opportunity_id === selectedId) ?? cards[0] ?? null;

  return (
    <section className="wf-feed-cockpit" data-testid="feed-board">
      <div className="wf-feed-lanes" aria-label="Opportunity recommendation lanes">
        {GROUPS.map(({ key, label, note }) => {
          const group = byGroup.get(key) ?? [];
          return (
            <section className="wf-feed-lane" key={key} data-testid={`feed-group-${key}`}>
              <header className="wf-feed-lane-header">
                <div>
                  <h2>{label}</h2>
                  <p>{note}</p>
                </div>
                <span>{group.length}</span>
              </header>

              {group.length === 0 ? (
                <EmptyState
                  body="The router will place roles here when their evidence changes."
                  title="No roles here yet"
                />
              ) : (
                <div className="wf-feed-stack">
                  {group.map((card) => (
                    <OpportunityCard
                      card={card}
                      isSelected={selected?.opportunity_id === card.opportunity_id}
                      key={card.opportunity_id}
                      onSelect={() => setSelectedId(card.opportunity_id)}
                    />
                  ))}
                </div>
              )}
            </section>
          );
        })}
      </div>

      <aside className="wf-feed-inspector" aria-label="Selected opportunity evidence">
        {selected ? (
          <SelectedOpportunity card={selected} />
        ) : (
          <EmptyState
            body="Upload a resume and refresh the feed to warm up the demo corpus."
            title="No opportunities"
          />
        )}
      </aside>
    </section>
  );
}

function OpportunityCard({
  card,
  isSelected,
  onSelect,
}: {
  card: FeedCard;
  isSelected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      className="wf-feed-card"
      data-selected={isSelected}
      data-testid={`feed-card-${card.opportunity_id}`}
      onClick={onSelect}
      type="button"
    >
      <span className="wf-feed-card-kicker">
        <EffortBadge effort={card.effort_recommendation} />
        <span className="wf-card-score" data-testid="final-score">
          {card.final_score.toFixed(0)}
        </span>
      </span>
      <strong>
        {card.company_name} / {card.role_title}
      </strong>
      <span className="wf-feed-card-reason">{card.one_line_reason}</span>
      {card.trust_notice ? (
        <span className="wf-feed-card-trust">{card.trust_notice}</span>
      ) : null}
      <span className="wf-feed-card-meta" data-testid="ai-provenance">
        {defaultProvenance(card)?.map((item) => (
          <ProvenanceBadge key={item} source={item} />
        ))}
        <ConfidenceBadge confidence={card.overall_confidence} />
      </span>
    </button>
  );
}

function SelectedOpportunity({ card }: { card: FeedCard }) {
  const missing = card.missing_info ?? [];
  const risks = card.risk_flags ?? [];

  return (
    <div className="wf-selected-opportunity">
      <header>
        <p>Selected Opportunity</p>
        <h2>{card.company_name}</h2>
        <span>{card.role_title}</span>
      </header>

      <div className="wf-score-grid">
        <ScoreTile confidence={card.overall_confidence} label="Final score" score={card.final_score} />
        <ScoreTile confidence={card.overall_confidence} label="Confidence pct" score={Math.round(card.overall_confidence * 100)} />
        <ScoreTile confidence={card.overall_confidence} label="Xinrong sum" score={card.company_future_sum ?? 0} />
        <ScoreTile confidence={card.overall_confidence} label="Huawei sum" score={card.founder_quality_sum ?? 0} />
      </div>

      <section className="wf-inspector-section">
        <h3>Why this tier</h3>
        <p>{card.one_line_reason}</p>
      </section>

      <section className="wf-inspector-section">
        <h3>Evidence status</h3>
        {card.trust_notice ? <p>{card.trust_notice}</p> : null}
        <div className="wf-chip-row">
          {missing.length === 0 ? (
            <MissingInfoChip>No missing fields reported</MissingInfoChip>
          ) : (
            missing.slice(0, 5).map((item) => (
              <MissingInfoChip key={item}>{item}</MissingInfoChip>
            ))
          )}
        </div>
      </section>

      {risks.length > 0 && (
        <section className="wf-inspector-section">
          <h3>Risk flags</h3>
          <div className="wf-chip-row">
            {risks.slice(0, 4).map((risk) => (
              <RiskChip key={`${risk.kind}-${risk.detail}`}>
                {risk.kind}: {risk.detail}
              </RiskChip>
            ))}
          </div>
        </section>
      )}

      <div className="wf-inspector-actions">
        <Link className="wf-button wf-button-primary" href={`/opportunities/${card.opportunity_id}`}>
          Open Memo
        </Link>
        <Link className="wf-button" href={`/opportunities/${card.opportunity_id}/connect`}>
          Connect
        </Link>
        <button
          className="wf-button"
          data-testid="apply-studio-disabled"
          disabled
          title="coming in v0.2"
          type="button"
        >
          Apply Studio v0.2
        </button>
      </div>
    </div>
  );
}
