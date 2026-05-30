export const ROLE_FIT_SEMANTIC_PROMPT_VERSION = "v1";

export function buildRoleFitSemanticPrompt(args: {
  profile_summary: string;
  profile_skills: string[];
  profile_proof_points: string[];
  jd_summary: string;
  jd_required_skills: string[];
}): string {
  return [
    "Estimate how well this candidate's narrative fits this role. Score 0..100 with evidence.",
    "Return JSON ONLY: { \"score_100\": number, \"evidence\": string[], \"confidence\": number }",
    "Rules: cite the candidate's actual experience verbatim where possible; do NOT invent skills.",
    "",
    "Candidate summary:",
    args.profile_summary,
    "",
    `Candidate skills: ${args.profile_skills.join(", ")}`,
    `Candidate proof points: ${args.profile_proof_points.join("; ")}`,
    "",
    "Role summary:",
    args.jd_summary,
    "",
    `Required: ${args.jd_required_skills.join(", ")}`,
  ].join("\n");
}
