ALTER TABLE `monitors` ADD `baseline_reset_at` integer;--> statement-breakpoint
CREATE UNIQUE INDEX `monitor_runs_one_running` ON `monitor_runs` (`monitor_id`) WHERE status = 'running';