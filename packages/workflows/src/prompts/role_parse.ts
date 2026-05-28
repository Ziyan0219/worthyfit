import { z } from "zod";

export const ROLE_PARSE_PROMPT_VERSION = "v1";

export const RoleParsedJson = z.object({
  required_skills: z.array(z.string()),
  nice_to_have: z.array(z.string()),
  seniority: z.enum(["intern", "junior", "mid", "senior", "staff", "principal", "unknown"]),
  remote_policy: z.enum(["remote", "hybrid", "onsite", "unknown"]),
  visa_sponsorship: z.enum(["yes", "no", "unknown"]),
  location: z.string().nullable(),
  responsibilities_summary: z.string(),
  signal_tokens: z.array(z.string()),
});
export type RoleParsedJson = z.infer<typeof RoleParsedJson>;

export function buildRoleParsePrompt(jdText: string): string {
  return [
    "Parse the following job description into structured JSON:",
    "",
    "{",
    '  "required_skills": string[],',
    '  "nice_to_have": string[],',
    '  "seniority": "intern" | "junior" | "mid" | "senior" | "staff" | "principal" | "unknown",',
    '  "remote_policy": "remote" | "hybrid" | "onsite" | "unknown",',
    '  "visa_sponsorship": "yes" | "no" | "unknown",',
    '  "location": string | null,',
    '  "responsibilities_summary": string,',
    '  "signal_tokens": string[]   // short tokens that distinguish this role (e.g. "raft", "pgconf")',
    "}",
    "",
    "Rules:",
    "- Use lowercase tokens (e.g. 'typescript', 'postgres', 'raft').",
    "- Visa: infer 'no' only if the JD explicitly says sponsorship is unavailable.",
    "- Remote policy: 'remote' only if the JD says remote-ok or fully remote.",
    "- Return ONLY the JSON object.",
    "",
    "JD:",
    "---",
    jdText,
    "---",
  ].join("\n");
}
