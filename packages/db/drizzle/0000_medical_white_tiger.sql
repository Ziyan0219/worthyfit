CREATE TABLE `ai_invocations` (
	`id` text PRIMARY KEY NOT NULL,
	`job_id` text,
	`purpose` text NOT NULL,
	`provider` text NOT NULL,
	`model` text NOT NULL,
	`tier` text NOT NULL,
	`prompt_version` text NOT NULL,
	`input_hash` text NOT NULL,
	`output_json` text,
	`status` text NOT NULL,
	`tokens_in` integer DEFAULT 0 NOT NULL,
	`tokens_out` integer DEFAULT 0 NOT NULL,
	`cost_usd` real DEFAULT 0 NOT NULL,
	`latency_ms` integer DEFAULT 0 NOT NULL,
	`error` text,
	`error_field` text,
	`request_id` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `ai_invocations_request_id` ON `ai_invocations` (`request_id`);--> statement-breakpoint
CREATE TABLE `application_packages` (
	`id` text PRIMARY KEY NOT NULL,
	`opportunity_id` text NOT NULL,
	`resume_json` text NOT NULL,
	`cover_letter` text NOT NULL,
	`application_answers_json` text NOT NULL,
	`review_checklist_json` text NOT NULL,
	`prompt_version` text NOT NULL,
	`model` text NOT NULL,
	`cost_usd` real DEFAULT 0 NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`opportunity_id`) REFERENCES `opportunities`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `audit_logs` (
	`id` text PRIMARY KEY NOT NULL,
	`actor` text NOT NULL,
	`action` text NOT NULL,
	`target_kind` text NOT NULL,
	`target_id` text NOT NULL,
	`payload_json` text NOT NULL,
	`request_id` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `audit_logs_request_id` ON `audit_logs` (`request_id`);--> statement-breakpoint
CREATE TABLE `career_profiles` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`profile_version` integer DEFAULT 1 NOT NULL,
	`raw_resume_text` text NOT NULL,
	`parsed_json` text NOT NULL,
	`parser_prompt_version` text NOT NULL,
	`parser_model` text NOT NULL,
	`parser_cost_usd` real DEFAULT 0 NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `companies` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`website` text,
	`stage` text,
	`sector` text,
	`summary` text,
	`last_enriched_at` text,
	`future_score_cache_json` text
);
--> statement-breakpoint
CREATE TABLE `connection_targets` (
	`id` text PRIMARY KEY NOT NULL,
	`opportunity_id` text NOT NULL,
	`company_id` text NOT NULL,
	`name` text NOT NULL,
	`role_title` text,
	`channel` text NOT NULL,
	`source_url` text,
	`relevance_reason` text NOT NULL,
	`confidence` real NOT NULL,
	`prompt_version` text NOT NULL,
	`model` text NOT NULL,
	`cost_usd` real DEFAULT 0 NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`opportunity_id`) REFERENCES `opportunities`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `file_assets` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`sha256` text NOT NULL,
	`storage_path` text NOT NULL,
	`bytes_size` integer NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `file_assets_sha256_uniq` ON `file_assets` (`sha256`);--> statement-breakpoint
CREATE TABLE `founders` (
	`id` text PRIMARY KEY NOT NULL,
	`company_id` text NOT NULL,
	`name` text NOT NULL,
	`linkedin` text,
	`signal_notes` text,
	`quality_score_cache_json` text,
	FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `jobs` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`input_json` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	`max_attempts` integer DEFAULT 3 NOT NULL,
	`priority` integer DEFAULT 0 NOT NULL,
	`available_at` text,
	`next_attempt_at` text,
	`locked_at` text,
	`locked_until` text,
	`worker_id` text,
	`idempotency_key` text NOT NULL,
	`last_error` text,
	`request_id` text NOT NULL,
	`cost_usd` real DEFAULT 0 NOT NULL,
	`created_at` text NOT NULL,
	`started_at` text,
	`completed_at` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `jobs_idempotency_key_uniq` ON `jobs` (`idempotency_key`);--> statement-breakpoint
CREATE INDEX `jobs_status_next` ON `jobs` (`status`,`next_attempt_at`);--> statement-breakpoint
CREATE TABLE `opportunities` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`role_id` text NOT NULL,
	`decision_status` text DEFAULT 'feed' NOT NULL,
	`pipeline_stage` text DEFAULT 'not_started' NOT NULL,
	`effort_recommendation` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`role_id`) REFERENCES `roles`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `opportunities_user_role_uniq` ON `opportunities` (`user_id`,`role_id`);--> statement-breakpoint
CREATE TABLE `opportunity_scores` (
	`id` text PRIMARY KEY NOT NULL,
	`opportunity_id` text NOT NULL,
	`rubric_version` text NOT NULL,
	`scoring_schema_version` text NOT NULL,
	`prompt_version` text NOT NULL,
	`company_future_raw_json` text,
	`company_future_score_100` real,
	`founder_quality_raw_json` text,
	`founder_quality_score_100` real,
	`role_fit_json` text NOT NULL,
	`user_diff_json` text NOT NULL,
	`app_leverage_json` text NOT NULL,
	`risk_penalty_json` text NOT NULL,
	`overall_confidence` real NOT NULL,
	`missing_info_json` text NOT NULL,
	`risk_flags_json` text NOT NULL,
	`final_score` real NOT NULL,
	`effort_recommendation` text NOT NULL,
	`cheap_model` text NOT NULL,
	`strong_model` text NOT NULL,
	`total_cost_usd` real DEFAULT 0 NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`opportunity_id`) REFERENCES `opportunities`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `outreach_messages` (
	`id` text PRIMARY KEY NOT NULL,
	`opportunity_id` text NOT NULL,
	`target_id` text NOT NULL,
	`kind` text NOT NULL,
	`subject` text NOT NULL,
	`body` text NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`prompt_version` text NOT NULL,
	`model` text NOT NULL,
	`cost_usd` real DEFAULT 0 NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`opportunity_id`) REFERENCES `opportunities`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`target_id`) REFERENCES `connection_targets`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `pipeline_events` (
	`id` text PRIMARY KEY NOT NULL,
	`opportunity_id` text NOT NULL,
	`kind` text NOT NULL,
	`payload_json` text NOT NULL,
	`request_id` text NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`opportunity_id`) REFERENCES `opportunities`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `profile_assets` (
	`id` text PRIMARY KEY NOT NULL,
	`profile_id` text NOT NULL,
	`kind` text NOT NULL,
	`title` text NOT NULL,
	`body` text NOT NULL,
	`normalized_tags` text NOT NULL,
	`user_confirmed_at` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`profile_id`) REFERENCES `career_profiles`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `roles` (
	`id` text PRIMARY KEY NOT NULL,
	`company_id` text NOT NULL,
	`title` text NOT NULL,
	`jd_text` text NOT NULL,
	`jd_parsed_json` text,
	`seniority` text,
	`location` text,
	`remote_policy` text,
	`posted_at` text,
	`source` text DEFAULT 'seed' NOT NULL,
	FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `runtime_flags` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `theses` (
	`id` text PRIMARY KEY NOT NULL,
	`opportunity_id` text NOT NULL,
	`sections_json` text NOT NULL,
	`prompt_version` text NOT NULL,
	`model` text NOT NULL,
	`cost_usd` real DEFAULT 0 NOT NULL,
	`confidence` real NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`opportunity_id`) REFERENCES `opportunities`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `users` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL
);
