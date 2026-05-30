import type { OpportunityScoreSubsection } from "@worthyfit/shared";
import { WEIGHTS } from "./weights.js";

export type FinalScoreInput = {
  companyFuture: OpportunityScoreSubsection | null;
  founderQuality: OpportunityScoreSubsection | null;
  roleFit: OpportunityScoreSubsection | null;
  userDifferentiation: OpportunityScoreSubsection | null;
  applicationLeverage: OpportunityScoreSubsection | null;
  riskPenalty: OpportunityScoreSubsection | null;
};

const v = (s: OpportunityScoreSubsection | null): number => (s ? s.score_100 : 0);

export function finalScore(i: FinalScoreInput): number {
  return (
    WEIGHTS.companyFuture * v(i.companyFuture) +
    WEIGHTS.founderQuality * v(i.founderQuality) +
    WEIGHTS.roleFit * v(i.roleFit) +
    WEIGHTS.userDifferentiation * v(i.userDifferentiation) +
    WEIGHTS.applicationLeverage * v(i.applicationLeverage) -
    WEIGHTS.riskPenalty * v(i.riskPenalty)
  );
}
