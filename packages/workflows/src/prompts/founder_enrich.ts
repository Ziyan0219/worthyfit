export const FOUNDER_ENRICH_PROMPT_VERSION = "v1";

export function buildFounderEnrichPrompt(args: {
  name: string;
  linkedin: string | null;
  signal_notes: string | null;
  company_name: string;
}): string {
  return [
    "Score this founder on the Huawei five-quality Founder Quality rubric.",
    "Each quality: { score: 1|2|3, evidence: string[], confidence: 0..1, missing_info: string[], reason_higher_not_given: string, evidence_quality, why_not_higher, why_not_lower }.",
    "Evidence quality: { source_type: 'seed'|'model_inference'|'missing', strength: 'none'|'weak'|'medium'|'strong'|'verified', specificity: 'generic'|'founder_specific', citation_url: null, notes: string }.",
    "",
    "Qualities:",
    "- initiative: 1=passive/responsive only, 2=plans within scope, 3=self-driven; shapes new opportunities",
    "- conceptual_thinking: 1=surface-level, 2=can synthesize, 3=cross-domain abstraction + foresight",
    "- influence: 1=transmits info, 2=wins team alignment, 3=mobilizes stakeholders/capital/customers",
    "- achievement_orientation: 1=completes tasks, 2=exceeds standards, 3=repeatedly raises the bar",
    "- resilience: 1=easily discouraged, 2=absorbs setbacks, 3=accelerates and learns under adversity",
    "",
    "RULE: reason_higher_not_given is REQUIRED for every quality — even at score 3, you must articulate the ceiling.",
    "",
    "Return JSON ONLY:",
    "{",
    '  "initiative":              { "score":1|2|3, "evidence":string[], "confidence":number, "missing_info":string[], "reason_higher_not_given":string, "evidence_quality":object, "why_not_higher":string, "why_not_lower":string },',
    '  "conceptual_thinking":     { "score":1|2|3, "evidence":string[], "confidence":number, "missing_info":string[], "reason_higher_not_given":string, "evidence_quality":object, "why_not_higher":string, "why_not_lower":string },',
    '  "influence":               { "score":1|2|3, "evidence":string[], "confidence":number, "missing_info":string[], "reason_higher_not_given":string, "evidence_quality":object, "why_not_higher":string, "why_not_lower":string },',
    '  "achievement_orientation": { "score":1|2|3, "evidence":string[], "confidence":number, "missing_info":string[], "reason_higher_not_given":string, "evidence_quality":object, "why_not_higher":string, "why_not_lower":string },',
    '  "resilience":              { "score":1|2|3, "evidence":string[], "confidence":number, "missing_info":string[], "reason_higher_not_given":string, "evidence_quality":object, "why_not_higher":string, "why_not_lower":string }',
    "}",
    "Do not award 3/3 without strong founder-specific evidence. Mark this prompt's evidence as source_type='seed' unless a verified citation is supplied.",
    "",
    "Founder:",
    `- name: ${args.name}`,
    `- company: ${args.company_name}`,
    `- linkedin: ${args.linkedin ?? "(unknown)"}`,
    `- signals: ${args.signal_notes ?? "(none)"}`,
  ].join("\n");
}
