export type Effort = "deep_apply" | "low_cost_apply" | "watch" | "skip";
export type Provenance = "Rule" | "AI" | "Fixture" | "Seed" | "Missing" | "User";

const effortLabel: Record<Effort, string> = {
  deep_apply: "Deep Apply",
  low_cost_apply: "Low-Cost",
  watch: "Watch",
  skip: "Skip",
};

export function EffortBadge({ effort }: { effort: Effort }) {
  return <span className={`wf-badge wf-badge-${effort}`}>{effortLabel[effort]}</span>;
}

export function ProvenanceBadge({ source }: { source: Provenance }) {
  return <span className={`wf-badge wf-provenance-${source.toLowerCase()}`}>{source}</span>;
}

export function ConfidenceBadge({ confidence }: { confidence: number }) {
  const label = confidence >= 0.7 ? "high" : confidence >= 0.4 ? "medium" : "low";
  return <span className={`wf-badge wf-confidence-${label}`}>Confidence {label}</span>;
}
