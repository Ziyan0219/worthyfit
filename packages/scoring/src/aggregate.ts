import type { OpportunityScoreSubsection } from "@worthyfit/shared";
import type { EvidenceSourceType } from "@worthyfit/shared";
import { WEIGHTS } from "./weights.js";

export const REQUIRED_SECTIONS = ["companyFuture", "roleFit"] as const;
export type RequiredSection = (typeof REQUIRED_SECTIONS)[number];

export type SubsectionMap = {
  companyFuture: OpportunityScoreSubsection | null;
  founderQuality: OpportunityScoreSubsection | null;
  roleFit: OpportunityScoreSubsection | null;
  userDifferentiation: OpportunityScoreSubsection | null;
  applicationLeverage: OpportunityScoreSubsection | null;
  riskPenalty: OpportunityScoreSubsection | null;
};

export function overallConfidence(s: SubsectionMap): number {
  const c = (x: OpportunityScoreSubsection | null) => (x ? x.confidence : 0);
  return (
    WEIGHTS.companyFuture * c(s.companyFuture) +
    WEIGHTS.founderQuality * c(s.founderQuality) +
    WEIGHTS.roleFit * c(s.roleFit) +
    WEIGHTS.userDifferentiation * c(s.userDifferentiation) +
    WEIGHTS.applicationLeverage * c(s.applicationLeverage) +
    WEIGHTS.riskPenalty * c(s.riskPenalty)
  );
}

export type OverallConfidenceEvidenceCaps = {
  company_evidence_source?: EvidenceSourceType;
  founder_evidence_source?: EvidenceSourceType;
};

export function capOverallConfidenceByEvidence(
  confidence: number,
  caps: OverallConfidenceEvidenceCaps = {},
): number {
  let cap = 1;
  if (caps.company_evidence_source === "fixture" || caps.company_evidence_source === "missing") {
    cap = Math.min(cap, 0.5);
  }
  if (caps.company_evidence_source === "seed") {
    cap = Math.min(cap, 0.6);
  }
  if (caps.founder_evidence_source === "seed") {
    cap = Math.min(cap, 0.7);
  }
  return Math.min(confidence, cap);
}

export function missingRequiredEvidence(s: SubsectionMap): boolean {
  for (const k of REQUIRED_SECTIONS) {
    const sec = s[k];
    if (!sec) return true;
    if (sec.evidence.length === 0) return true;
  }
  return false;
}
