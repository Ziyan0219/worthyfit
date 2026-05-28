import Link from "next/link";

export type FeedCard = {
  opportunity_id: string;
  company_name: string;
  role_title: string;
  final_score: number;
  effort_recommendation: "deep_apply" | "low_cost_apply" | "watch" | "skip";
  overall_confidence: number;
  one_line_reason: string;
};

const GROUPS: Array<{
  key: FeedCard["effort_recommendation"];
  label: string;
}> = [
  { key: "deep_apply", label: "Deep Apply" },
  { key: "low_cost_apply", label: "Low-Cost Apply" },
  { key: "watch", label: "Watch" },
  { key: "skip", label: "Skip" },
];

function confidenceLabel(c: number): "low" | "medium" | "high" {
  if (c >= 0.7) return "high";
  if (c >= 0.4) return "medium";
  return "low";
}

export function FeedBoard({ cards }: { cards: FeedCard[] }) {
  const byGroup = new Map<FeedCard["effort_recommendation"], FeedCard[]>();
  for (const g of GROUPS) byGroup.set(g.key, []);
  for (const c of cards) byGroup.get(c.effort_recommendation)?.push(c);

  return (
    <section data-testid="feed-board" style={{ display: "grid", gap: 24 }}>
      {GROUPS.map(({ key, label }) => {
        const group = byGroup.get(key) ?? [];
        return (
          <div key={key} data-testid={`feed-group-${key}`}>
            <h2 style={{ textTransform: "capitalize" }}>{label} ({group.length})</h2>
            {group.length === 0 ? (
              <p style={{ color: "#888" }}>Nothing here yet.</p>
            ) : (
              <ul style={{ display: "grid", gap: 12, listStyle: "none", padding: 0 }}>
                {group.map((c) => (
                  <li key={c.opportunity_id}>
                    <FeedCardView card={c} />
                  </li>
                ))}
              </ul>
            )}
          </div>
        );
      })}
    </section>
  );
}

function FeedCardView({ card }: { card: FeedCard }) {
  return (
    <article
      data-testid={`feed-card-${card.opportunity_id}`}
      style={{
        border: "1px solid #ddd",
        borderRadius: 6,
        padding: 12,
        display: "grid",
        gap: 6,
      }}
    >
      <header style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
        <strong>
          {card.company_name} · {card.role_title}
        </strong>
        <span
          data-testid="final-score"
          style={{
            background: "#0a7",
            color: "white",
            borderRadius: 4,
            padding: "2px 6px",
            fontSize: 12,
          }}
        >
          {card.final_score.toFixed(0)}
        </span>
      </header>
      <p style={{ margin: 0 }}>{card.one_line_reason}</p>
      <small data-testid="ai-provenance" style={{ color: "#666" }}>
        AI-assisted · Evidence available · Confidence {confidenceLabel(card.overall_confidence)}
      </small>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <Link
          href={`/opportunities/${card.opportunity_id}`}
          data-testid="open-opportunity"
          style={{ padding: "4px 8px", border: "1px solid #ccc", borderRadius: 4 }}
        >
          Open
        </Link>
        <Link
          href={`/opportunities/${card.opportunity_id}/connect`}
          style={{ padding: "4px 8px", border: "1px solid #ccc", borderRadius: 4 }}
        >
          Connect
        </Link>
        {/* Apply Studio is intentionally a non-action button. Spec §9.1 says
            the entry exists in disabled state — implementation lands in v0.2. */}
        <button
          type="button"
          disabled
          title="coming in v0.2"
          data-testid="apply-studio-disabled"
          style={{ padding: "4px 8px", opacity: 0.4 }}
        >
          Apply Studio (v0.2)
        </button>
      </div>
    </article>
  );
}
