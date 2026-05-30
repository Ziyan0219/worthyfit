export const OUTREACH_DRAFT_PROMPT_VERSION = "outreach_draft_v1" as const;

export type OutreachDraftPromptInput = {
  kind: "cold_email" | "linkedin_note" | "follow_up";
  target_name: string;
  target_role: string | null;
  company_name: string;
  role_title: string;
  profile_summary: string;
  profile_proof_points: string[];  // ONLY evidence we may cite about the user
};

export function buildOutreachDraftPrompt(i: OutreachDraftPromptInput): string {
  return [
    `version: ${OUTREACH_DRAFT_PROMPT_VERSION}`,
    `kind: ${i.kind}`,
    `target: ${i.target_name} (${i.target_role ?? "unknown role"})`,
    `company: ${i.company_name}`,
    `role: ${i.role_title}`,
    `user_summary: ${i.profile_summary}`,
    `user_proof_points: ${JSON.stringify(i.profile_proof_points)}`,
    `instruction: Draft ${i.kind}. NEVER invent experience, employers, credentials, or relationships beyond the user_proof_points array. If proof_points is empty, respond { "insufficient_evidence": true }.`,
  ].join("\n");
}
