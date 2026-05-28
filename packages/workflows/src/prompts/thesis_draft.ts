export const THESIS_DRAFT_PROMPT_VERSION = "thesis_draft_v1" as const;

export type ThesisDraftPromptInput = {
  company_name: string;
  role_title: string;
  jd_summary: string;
  company_evidence: string[];
  founder_evidence: string[];
  role_signal_tokens: string[];
  effort_recommendation: "deep_apply" | "low_cost_apply" | "watch" | "skip";
};

export function buildThesisDraftPrompt(i: ThesisDraftPromptInput): string {
  // Stable canonical form — every field appears even if empty, so the input_hash
  // is deterministic and fixture lookup matches.
  return [
    `version: ${THESIS_DRAFT_PROMPT_VERSION}`,
    `company: ${i.company_name}`,
    `role: ${i.role_title}`,
    `jd_summary: ${i.jd_summary}`,
    `effort_recommendation: ${i.effort_recommendation}`,
    `company_evidence: ${JSON.stringify(i.company_evidence)}`,
    `founder_evidence: ${JSON.stringify(i.founder_evidence)}`,
    `role_signal_tokens: ${JSON.stringify(i.role_signal_tokens)}`,
    `instruction: Produce three sections (why_worthy, risks, effort_reasoning). Every claim must cite from the evidence arrays above; never invent. If evidence is insufficient, respond { "insufficient_evidence": true }.`,
  ].join("\n");
}
