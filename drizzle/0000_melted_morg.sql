CREATE TABLE `alert_channels` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`kind` text NOT NULL,
	`target` text NOT NULL,
	`label` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `alert_channels_user` ON `alert_channels` (`user_id`);--> statement-breakpoint
CREATE TABLE `alert_deliveries` (
	`id` text PRIMARY KEY NOT NULL,
	`event_id` text NOT NULL,
	`channel_id` text NOT NULL,
	`status` text NOT NULL,
	`error` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`event_id`) REFERENCES `monitor_events`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`channel_id`) REFERENCES `alert_channels`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `alert_deliveries_event_channel` ON `alert_deliveries` (`event_id`,`channel_id`);--> statement-breakpoint
CREATE TABLE `change_events` (
	`id` text PRIMARY KEY NOT NULL,
	`model_id` text NOT NULL,
	`suite_version` text NOT NULL,
	`metric` text NOT NULL,
	`kind` text NOT NULL,
	`direction` text,
	`onset_day` text NOT NULL,
	`detected_day` text NOT NULL,
	`before` real,
	`after` real,
	`delta` real,
	`ci_low` real,
	`ci_high` real,
	`p_value` real,
	`z` real,
	`n_before` integer,
	`n_after` integer,
	`detail` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`model_id`) REFERENCES `models`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `change_events_model` ON `change_events` (`model_id`,`detected_day`);--> statement-breakpoint
CREATE INDEX `change_events_day` ON `change_events` (`detected_day`);--> statement-breakpoint
CREATE TABLE `daily_metrics` (
	`model_id` text NOT NULL,
	`suite_version` text NOT NULL,
	`metric` text NOT NULL,
	`day` text NOT NULL,
	`value` real NOT NULL,
	`ci_low` real,
	`ci_high` real,
	`n` integer NOT NULL,
	`baseline` real,
	`z` real,
	`cusum_hi` real,
	`cusum_lo` real,
	`state` text NOT NULL,
	`anomaly` integer DEFAULT false NOT NULL,
	PRIMARY KEY(`model_id`, `suite_version`, `metric`, `day`),
	FOREIGN KEY (`model_id`) REFERENCES `models`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `email_tokens` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`purpose` text NOT NULL,
	`expires_at` integer NOT NULL,
	`used_at` integer,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `models` (
	`id` text PRIMARY KEY NOT NULL,
	`provider` text NOT NULL,
	`api_model` text NOT NULL,
	`name` text NOT NULL,
	`vendor` text NOT NULL,
	`pinned` integer NOT NULL,
	`simulated` integer DEFAULT false NOT NULL,
	`active` integer DEFAULT true NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `monitor_events` (
	`id` text PRIMARY KEY NOT NULL,
	`monitor_id` text NOT NULL,
	`run_id` text NOT NULL,
	`kind` text NOT NULL,
	`direction` text,
	`before` real,
	`after` real,
	`delta` real,
	`ci_low` real,
	`ci_high` real,
	`p_value` real,
	`detail` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`monitor_id`) REFERENCES `monitors`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`run_id`) REFERENCES `monitor_runs`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `monitor_events_monitor` ON `monitor_events` (`monitor_id`,`created_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `monitor_events_run_kind` ON `monitor_events` (`run_id`,`kind`);--> statement-breakpoint
CREATE TABLE `monitor_prompts` (
	`id` text PRIMARY KEY NOT NULL,
	`monitor_id` text NOT NULL,
	`position` integer NOT NULL,
	`name` text NOT NULL,
	`prompt` text NOT NULL,
	`checks` text NOT NULL,
	`archived_at` integer,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`monitor_id`) REFERENCES `monitors`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `monitor_prompts_monitor` ON `monitor_prompts` (`monitor_id`);--> statement-breakpoint
CREATE TABLE `monitor_runs` (
	`id` text PRIMARY KEY NOT NULL,
	`monitor_id` text NOT NULL,
	`trigger` text NOT NULL,
	`status` text NOT NULL,
	`error` text,
	`started_at` integer NOT NULL,
	`finished_at` integer,
	`pass_rate` real,
	`ci_low` real,
	`ci_high` real,
	`n` integer,
	`baseline` real,
	`z` real,
	`cusum_hi` real,
	`cusum_lo` real,
	`state` text,
	`anomaly` integer,
	FOREIGN KEY (`monitor_id`) REFERENCES `monitors`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `monitor_runs_monitor` ON `monitor_runs` (`monitor_id`,`started_at`);--> statement-breakpoint
CREATE TABLE `monitor_samples` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`run_id` text NOT NULL,
	`monitor_id` text NOT NULL,
	`prompt_id` text NOT NULL,
	`rep` integer NOT NULL,
	`ok` integer NOT NULL,
	`passed` integer,
	`refused` integer,
	`error_kind` text,
	`latency_ms` integer,
	`ttft_ms` integer,
	`input_tokens` integer,
	`output_tokens` integer,
	`served_model` text,
	`output` text,
	`check_results` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`run_id`) REFERENCES `monitor_runs`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `monitor_samples_run` ON `monitor_samples` (`run_id`);--> statement-breakpoint
CREATE INDEX `monitor_samples_monitor` ON `monitor_samples` (`monitor_id`,`prompt_id`);--> statement-breakpoint
CREATE TABLE `monitors` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`name` text NOT NULL,
	`provider` text NOT NULL,
	`api_model` text NOT NULL,
	`key_id` text NOT NULL,
	`system` text,
	`max_output_tokens` integer NOT NULL,
	`samples_per_prompt` integer NOT NULL,
	`schedule` text NOT NULL,
	`sensitivity` text DEFAULT 'medium' NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`next_run_at` integer,
	`last_run_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`key_id`) REFERENCES `provider_keys`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `monitors_user` ON `monitors` (`user_id`);--> statement-breakpoint
CREATE INDEX `monitors_due` ON `monitors` (`status`,`next_run_at`);--> statement-breakpoint
CREATE TABLE `provider_keys` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`provider` text NOT NULL,
	`label` text NOT NULL,
	`ciphertext` text NOT NULL,
	`last4` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `provider_keys_user` ON `provider_keys` (`user_id`);--> statement-breakpoint
CREATE TABLE `rate_limits` (
	`key` text PRIMARY KEY NOT NULL,
	`window_start` integer NOT NULL,
	`count` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `runs` (
	`id` text PRIMARY KEY NOT NULL,
	`model_id` text NOT NULL,
	`suite_version` text NOT NULL,
	`day` text NOT NULL,
	`trigger` text NOT NULL,
	`status` text NOT NULL,
	`planned_samples` integer NOT NULL,
	`harness_ref` text,
	`started_at` integer NOT NULL,
	`finished_at` integer,
	FOREIGN KEY (`model_id`) REFERENCES `models`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `runs_model_day_suite` ON `runs` (`model_id`,`day`,`suite_version`);--> statement-breakpoint
CREATE TABLE `samples` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`run_id` text NOT NULL,
	`model_id` text NOT NULL,
	`suite_version` text NOT NULL,
	`day` text NOT NULL,
	`item_id` text NOT NULL,
	`category` text NOT NULL,
	`rep` integer NOT NULL,
	`ok` integer NOT NULL,
	`passed` integer,
	`refused` integer,
	`error_kind` text,
	`latency_ms` integer,
	`ttft_ms` integer,
	`input_tokens` integer,
	`output_tokens` integer,
	`cost_usd` real,
	`served_model` text,
	`fingerprint` text,
	`output` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`run_id`) REFERENCES `runs`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `samples_run_item_rep` ON `samples` (`run_id`,`item_id`,`rep`);--> statement-breakpoint
CREATE INDEX `samples_model_day` ON `samples` (`model_id`,`day`);--> statement-breakpoint
CREATE TABLE `sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`expires_at` integer NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `sessions_user` ON `sessions` (`user_id`);--> statement-breakpoint
CREATE TABLE `users` (
	`id` text PRIMARY KEY NOT NULL,
	`email` text NOT NULL,
	`password_hash` text NOT NULL,
	`email_verified_at` integer,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `users_email_unique` ON `users` (`email`);