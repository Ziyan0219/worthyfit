import { z } from "zod";

export const ThesisSections = z.object({
  why_worthy: z.string().min(1),
  risks: z.string().min(1),
  effort_reasoning: z.string().min(1),
});
export type ThesisSections = z.infer<typeof ThesisSections>;
