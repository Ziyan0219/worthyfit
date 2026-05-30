import { sqliteTable, text, integer, real, uniqueIndex, index } from "drizzle-orm/sqlite-core";

const ts = () => text("created_at").notNull().$defaultFn(() => new Date().toISOString());

export const users = sqliteTable("users", {
  id: text("id").primaryKey(),
  created_at: ts(),
});

export const file_assets = sqliteTable("file_assets", {
  id: text("id").primaryKey(),
  kind: text("kind", { enum: ["resume_pdf", "generated_artifact"] }).notNull(),
  sha256: text("sha256").notNull(),
  storage_path: text("storage_path").notNull(),
  bytes_size: integer("bytes_size").notNull(),
  created_at: ts(),
}, (t) => ({
  uniq: uniqueIndex("file_assets_sha256_uniq").on(t.sha256),
}));

export const career_profiles = sqliteTable("career_profiles", {
  id: text("id").primaryKey(),
  user_id: text("user_id").notNull().references(() => users.id),
  profile_version: integer("profile_version").notNull().default(1),
  raw_resume_text: text("raw_resume_text").notNull(),
  parsed_json: text("parsed_json").notNull(),
  parser_prompt_version: text("parser_prompt_version").notNull(),
  parser_model: text("parser_model").notNull(),
  parser_cost_usd: real("parser_cost_usd").notNull().default(0),
  created_at: ts(),
  updated_at: text("updated_at").notNull(),
});

export const profile_assets = sqliteTable("profile_assets", {
  id: text("id").primaryKey(),
  profile_id: text("profile_id").notNull().references(() => career_profiles.id),
  kind: text("kind", { enum: ["project", "experience", "proof_point", "skill"] }).notNull(),
  title: text("title").notNull(),
  body: text("body").notNull(),
  normalized_tags: text("normalized_tags").notNull(),
  user_confirmed_at: text("user_confirmed_at"),
  created_at: ts(),
});

export const companies = sqliteTable("companies", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  website: text("website"),
  stage: text("stage"),
  sector: text("sector"),
  summary: text("summary"),
  last_enriched_at: text("last_enriched_at"),
  future_score_cache_json: text("future_score_cache_json"),
});

export const founders = sqliteTable("founders", {
  id: text("id").primaryKey(),
  company_id: text("company_id").notNull().references(() => companies.id),
  name: text("name").notNull(),
  linkedin: text("linkedin"),
  signal_notes: text("signal_notes"),
  quality_score_cache_json: text("quality_score_cache_json"),
});

export const roles = sqliteTable("roles", {
  id: text("id").primaryKey(),
  company_id: text("company_id").notNull().references(() => companies.id),
  title: text("title").notNull(),
  jd_text: text("jd_text").notNull(),
  jd_parsed_json: text("jd_parsed_json"),
  seniority: text("seniority"),
  location: text("location"),
  remote_policy: text("remote_policy"),
  posted_at: text("posted_at"),
  source: text("source").notNull().default("seed"),
});

export const opportunities = sqliteTable("opportunities", {
  id: text("id").primaryKey(),
  user_id: text("user_id").notNull().references(() => users.id),
  role_id: text("role_id").notNull().references(() => roles.id),
  decision_status: text("decision_status", {
    enum: ["feed", "watching", "low_cost_apply", "deep_apply", "skipped"],
  }).notNull().default("feed"),
  pipeline_stage: text("pipeline_stage", {
    enum: ["not_started", "preparing", "applied", "follow_up", "interview", "offer", "rejected", "closed"],
  }).notNull().default("not_started"),
  effort_recommendation: text("effort_recommendation", {
    enum: ["deep_apply", "low_cost_apply", "watch", "skip"],
  }),
  created_at: ts(),
  updated_at: text("updated_at").notNull(),
}, (t) => ({
  uniq_user_role: uniqueIndex("opportunities_user_role_uniq").on(t.user_id, t.role_id),
}));

export const opportunity_scores = sqliteTable("opportunity_scores", {
  id: text("id").primaryKey(),
  opportunity_id: text("opportunity_id").notNull().references(() => opportunities.id),
  rubric_version: text("rubric_version").notNull(),
  scoring_schema_version: text("scoring_schema_version").notNull(),
  prompt_version: text("prompt_version").notNull(),
  company_future_raw_json: text("company_future_raw_json"),
  company_future_score_100: real("company_future_score_100"),
  founder_quality_raw_json: text("founder_quality_raw_json"),
  founder_quality_score_100: real("founder_quality_score_100"),
  role_fit_json: text("role_fit_json").notNull(),
  user_diff_json: text("user_diff_json").notNull(),
  app_leverage_json: text("app_leverage_json").notNull(),
  risk_penalty_json: text("risk_penalty_json").notNull(),
  overall_confidence: real("overall_confidence").notNull(),
  missing_info_json: text("missing_info_json").notNull(),
  risk_flags_json: text("risk_flags_json").notNull(),
  final_score: real("final_score").notNull(),
  effort_recommendation: text("effort_recommendation", {
    enum: ["deep_apply", "low_cost_apply", "watch", "skip"],
  }).notNull(),
  cheap_model: text("cheap_model").notNull(),
  strong_model: text("strong_model").notNull(),
  total_cost_usd: real("total_cost_usd").notNull().default(0),
  created_at: ts(),
});

export const theses = sqliteTable("theses", {
  id: text("id").primaryKey(),
  opportunity_id: text("opportunity_id").notNull().references(() => opportunities.id),
  sections_json: text("sections_json").notNull(),
  prompt_version: text("prompt_version").notNull(),
  model: text("model").notNull(),
  cost_usd: real("cost_usd").notNull().default(0),
  confidence: real("confidence").notNull(),
  created_at: ts(),
});

export const connection_targets = sqliteTable("connection_targets", {
  id: text("id").primaryKey(),
  opportunity_id: text("opportunity_id").notNull().references(() => opportunities.id),
  company_id: text("company_id").notNull().references(() => companies.id),
  name: text("name").notNull(),
  role_title: text("role_title"),
  channel: text("channel", { enum: ["email", "linkedin", "unknown"] }).notNull(),
  source_url: text("source_url"),
  relevance_reason: text("relevance_reason").notNull(),
  confidence: real("confidence").notNull(),
  prompt_version: text("prompt_version").notNull(),
  model: text("model").notNull(),
  cost_usd: real("cost_usd").notNull().default(0),
  created_at: ts(),
});

// CRITICAL: status enum excludes 'sent'. This is the v0 auto-submit block.
export const outreach_messages = sqliteTable("outreach_messages", {
  id: text("id").primaryKey(),
  opportunity_id: text("opportunity_id").notNull().references(() => opportunities.id),
  target_id: text("target_id").notNull().references(() => connection_targets.id),
  kind: text("kind", { enum: ["cold_email", "linkedin_note", "follow_up"] }).notNull(),
  subject: text("subject").notNull(),
  body: text("body").notNull(),
  status: text("status", { enum: ["draft", "approved", "discarded"] }).notNull().default("draft"),
  prompt_version: text("prompt_version").notNull(),
  model: text("model").notNull(),
  cost_usd: real("cost_usd").notNull().default(0),
  created_at: ts(),
});

export const application_packages = sqliteTable("application_packages", {
  id: text("id").primaryKey(),
  opportunity_id: text("opportunity_id").notNull().references(() => opportunities.id),
  resume_json: text("resume_json").notNull(),
  cover_letter: text("cover_letter").notNull(),
  application_answers_json: text("application_answers_json").notNull(),
  review_checklist_json: text("review_checklist_json").notNull(),
  prompt_version: text("prompt_version").notNull(),
  model: text("model").notNull(),
  cost_usd: real("cost_usd").notNull().default(0),
  created_at: ts(),
});

export const pipeline_events = sqliteTable("pipeline_events", {
  id: text("id").primaryKey(),
  opportunity_id: text("opportunity_id").notNull().references(() => opportunities.id),
  kind: text("kind").notNull(),
  payload_json: text("payload_json").notNull(),
  request_id: text("request_id").notNull(),
  created_at: ts(),
});

export const jobs = sqliteTable("jobs", {
  id: text("id").primaryKey(),
  kind: text("kind").notNull(),
  input_json: text("input_json").notNull(),
  status: text("status", {
    enum: ["pending", "running", "completed", "failed", "dead"],
  }).notNull().default("pending"),
  attempts: integer("attempts").notNull().default(0),
  max_attempts: integer("max_attempts").notNull().default(3),
  priority: integer("priority").notNull().default(0),
  available_at: text("available_at"),
  next_attempt_at: text("next_attempt_at"),
  locked_at: text("locked_at"),
  locked_until: text("locked_until"),
  worker_id: text("worker_id"),
  idempotency_key: text("idempotency_key").notNull(),
  last_error: text("last_error"),
  request_id: text("request_id").notNull(),
  cost_usd: real("cost_usd").notNull().default(0),
  created_at: ts(),
  started_at: text("started_at"),
  completed_at: text("completed_at"),
}, (t) => ({
  uniq_idem: uniqueIndex("jobs_idempotency_key_uniq").on(t.idempotency_key),
  by_status_next: index("jobs_status_next").on(t.status, t.next_attempt_at),
}));

export const audit_logs = sqliteTable("audit_logs", {
  id: text("id").primaryKey(),
  actor: text("actor", { enum: ["user", "workflow", "agent"] }).notNull(),
  action: text("action").notNull(),
  target_kind: text("target_kind").notNull(),
  target_id: text("target_id").notNull(),
  payload_json: text("payload_json").notNull(),
  request_id: text("request_id").notNull(),
  created_at: ts(),
}, (t) => ({
  by_request: index("audit_logs_request_id").on(t.request_id),
}));

export const ai_invocations = sqliteTable("ai_invocations", {
  id: text("id").primaryKey(),
  job_id: text("job_id"),
  purpose: text("purpose").notNull(),
  provider: text("provider").notNull(),
  model: text("model").notNull(),
  tier: text("tier", { enum: ["cheap", "strong"] }).notNull(),
  prompt_version: text("prompt_version").notNull(),
  input_hash: text("input_hash").notNull(),
  output_json: text("output_json"),
  status: text("status", {
    enum: ["ok", "schema_invalid", "api_failed", "rate_limited", "timeout", "pii_leak_blocked"],
  }).notNull(),
  tokens_in: integer("tokens_in").notNull().default(0),
  tokens_out: integer("tokens_out").notNull().default(0),
  cost_usd: real("cost_usd").notNull().default(0),
  latency_ms: integer("latency_ms").notNull().default(0),
  error: text("error"),
  error_field: text("error_field"),
  request_id: text("request_id").notNull(),
  created_at: ts(),
}, (t) => ({
  by_request: index("ai_invocations_request_id").on(t.request_id),
}));

export const runtime_flags = sqliteTable("runtime_flags", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updated_at: text("updated_at").notNull(),
});

export const step_results = sqliteTable("step_results", {
  idempotency_key: text("idempotency_key").primaryKey(),
  step_kind: text("step_kind").notNull(),
  output_json: text("output_json").notNull(),
  cost_usd: real("cost_usd").notNull().default(0),
  request_id: text("request_id").notNull(),
  created_at: text("created_at").notNull().$defaultFn(() => new Date().toISOString()),
});
