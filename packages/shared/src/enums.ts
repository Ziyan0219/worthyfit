import { z } from "zod";

export const DecisionStatus = z.enum([
  "feed",
  "watching",
  "low_cost_apply",
  "deep_apply",
  "skipped",
]);
export type DecisionStatus = z.infer<typeof DecisionStatus>;

export const PipelineStage = z.enum([
  "not_started",
  "preparing",
  "applied",
  "follow_up",
  "interview",
  "offer",
  "rejected",
  "closed",
]);
export type PipelineStage = z.infer<typeof PipelineStage>;

export const EffortRecommendation = z.enum([
  "deep_apply",
  "low_cost_apply",
  "watch",
  "skip",
]);
export type EffortRecommendation = z.infer<typeof EffortRecommendation>;

const EFFORT_ORDER: Record<EffortRecommendation, number> = {
  skip: 0,
  watch: 1,
  low_cost_apply: 2,
  deep_apply: 3,
};

export function effortRank(e: EffortRecommendation): number {
  return EFFORT_ORDER[e];
}

export function minEffort(
  a: EffortRecommendation,
  b: EffortRecommendation,
): EffortRecommendation {
  return effortRank(a) < effortRank(b) ? a : b;
}

export const JobStatus = z.enum([
  "pending",
  "running",
  "completed",
  "failed",
  "dead",
]);
export type JobStatus = z.infer<typeof JobStatus>;

export const AiInvocationStatus = z.enum([
  "ok",
  "schema_invalid",
  "api_failed",
  "rate_limited",
  "timeout",
  "pii_leak_blocked",
]);
export type AiInvocationStatus = z.infer<typeof AiInvocationStatus>;

export const AiTier = z.enum(["cheap", "strong"]);
export type AiTier = z.infer<typeof AiTier>;

export const ProviderName = z.enum([
  "glm_4_flash",
  "glm_4_plus",
  "claude_haiku",
  "claude_sonnet",
  "openai_4o_mini",
  "openai_4o",
  "fixture",
]);
export type ProviderName = z.infer<typeof ProviderName>;

export const WorthyfitLlmMode = z.enum(["live", "hybrid", "fixture"]);
export type WorthyfitLlmMode = z.infer<typeof WorthyfitLlmMode>;

export const OutreachStatus = z.enum(["draft", "approved", "discarded"]);
export type OutreachStatus = z.infer<typeof OutreachStatus>;

export const Actor = z.enum(["user", "workflow", "agent"]);
export type Actor = z.infer<typeof Actor>;

export const ProfileAssetKind = z.enum([
  "project",
  "experience",
  "proof_point",
  "skill",
]);
export type ProfileAssetKind = z.infer<typeof ProfileAssetKind>;
