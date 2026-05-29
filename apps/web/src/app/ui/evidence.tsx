import type { ReactNode } from "react";

export function EvidenceChip({ children }: { children: ReactNode }) {
  return <span className="wf-chip wf-chip-evidence">{children}</span>;
}

export function MissingInfoChip({ children }: { children: ReactNode }) {
  return <span className="wf-chip wf-chip-missing">{children}</span>;
}

export function RiskChip({ children }: { children: ReactNode }) {
  return <span className="wf-chip wf-chip-risk">{children}</span>;
}
