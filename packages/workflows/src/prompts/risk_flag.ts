export const RISK_FLAG_PROMPT_VERSION = "v1";

export function buildRiskFlagPrompt(args: {
  jd_summary: string;
  profile_constraints: { visa_required: boolean };
  profile_preferences: { remote_only: boolean };
  role_remote_policy: string;
  role_visa_sponsorship: string;
}): string {
  return [
    "Identify residual application-risk concerns NOT captured by hard rule gates.",
    "Return JSON ONLY: { \"score_100\": number, \"evidence\": string[], \"confidence\": number }",
    "Score 0 = no concerns, 100 = severe. Cite specific JD/profile language.",
    "",
    "Profile: visa_required=" + args.profile_constraints.visa_required + ", remote_only=" + args.profile_preferences.remote_only,
    `Role remote_policy=${args.role_remote_policy}, visa_sponsorship=${args.role_visa_sponsorship}`,
    "Role summary:",
    args.jd_summary,
  ].join("\n");
}
