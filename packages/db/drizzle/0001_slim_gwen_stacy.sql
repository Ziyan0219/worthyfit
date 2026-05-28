CREATE TABLE `step_results` (
	`idempotency_key` text PRIMARY KEY NOT NULL,
	`step_kind` text NOT NULL,
	`output_json` text NOT NULL,
	`cost_usd` real DEFAULT 0 NOT NULL,
	`request_id` text NOT NULL,
	`created_at` text NOT NULL
);
