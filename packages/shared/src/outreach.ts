import { z } from "zod";
import { OutreachStatus } from "./enums.js";

export const OutreachKind = z.enum(["cold_email", "linkedin_note", "follow_up"]);
export type OutreachKind = z.infer<typeof OutreachKind>;

export const OutreachDraft = z.object({
  kind: OutreachKind,
  subject: z.string(),
  body: z.string().min(1),
  status: OutreachStatus,
});
export type OutreachDraft = z.infer<typeof OutreachDraft>;
