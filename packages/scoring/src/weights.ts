export const WEIGHTS = {
  companyFuture: 0.20,
  founderQuality: 0.15,
  roleFit: 0.30,
  userDifferentiation: 0.15,
  applicationLeverage: 0.05,
  riskPenalty: 0.15,
} as const;

export type WeightKey = keyof typeof WEIGHTS;

export function weightsSumIsOne(): boolean {
  const sum =
    WEIGHTS.companyFuture +
    WEIGHTS.founderQuality +
    WEIGHTS.roleFit +
    WEIGHTS.userDifferentiation +
    WEIGHTS.applicationLeverage +
    WEIGHTS.riskPenalty;
  return Math.abs(sum - 1.0) < 1e-9;
}
