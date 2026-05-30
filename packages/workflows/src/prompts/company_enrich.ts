export const COMPANY_ENRICH_PROMPT_VERSION = "v1";

export function buildCompanyEnrichPrompt(args: {
  name: string;
  website: string | null;
  stage: string | null;
  sector: string | null;
  summary: string | null;
}): string {
  return [
    "Score this company on the Xinrong five-dimension Company Future rubric.",
    "Each dimension: { score: 1|2|3, evidence: string[], confidence: 0..1, missing_info: string[], evidence_quality, why_not_higher, why_not_lower }.",
    "Evidence quality: { source_type: 'seed'|'model_inference'|'missing', strength: 'none'|'weak'|'medium'|'strong'|'verified', specificity: 'generic'|'company_specific', citation_url: null, notes: string }.",
    "",
    "Dimensions:",
    "- market: 1=10B-level, 2=100B-level, 3=1T-level",
    "- team: 1=strong founder, 2=strong partner team, 3=complete strong new-gen team",
    "- business_model: 1=project/service, 2=brand premium, 3=standard platform",
    "- technical_advancement: 1=regional leader, 2=US leader, 3=international leader",
    "- cash_flow: 1=stable cash flow without profit, 2=profitable main business, 3=compounding main business",
    "",
    "Return JSON ONLY in this shape:",
    "{",
    '  "market":               { "score": 1|2|3, "evidence": string[], "confidence": number, "missing_info": string[], "evidence_quality": object, "why_not_higher": string, "why_not_lower": string },',
    '  "team":                 { "score": 1|2|3, "evidence": string[], "confidence": number, "missing_info": string[], "evidence_quality": object, "why_not_higher": string, "why_not_lower": string },',
    '  "business_model":       { "score": 1|2|3, "evidence": string[], "confidence": number, "missing_info": string[], "evidence_quality": object, "why_not_higher": string, "why_not_lower": string },',
    '  "technical_advancement":{ "score": 1|2|3, "evidence": string[], "confidence": number, "missing_info": string[], "evidence_quality": object, "why_not_higher": string, "why_not_lower": string },',
    '  "cash_flow":            { "score": 1|2|3, "evidence": string[], "confidence": number, "missing_info": string[], "evidence_quality": object, "why_not_higher": string, "why_not_lower": string }',
    "}",
    "",
    "Use only the information given. Cite evidence verbatim where possible. If unsure, set confidence < 0.5 and add to missing_info.",
    "Do not award 3/3 without strong company-specific evidence. Mark this prompt's evidence as source_type='seed' unless a verified citation is supplied.",
    "",
    "Company:",
    `- name: ${args.name}`,
    `- website: ${args.website ?? "(unknown)"}`,
    `- stage: ${args.stage ?? "(unknown)"}`,
    `- sector: ${args.sector ?? "(unknown)"}`,
    `- summary: ${args.summary ?? "(unknown)"}`,
  ].join("\n");
}
