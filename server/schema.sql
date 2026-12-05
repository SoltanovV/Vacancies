CREATE TABLE `applications` (
	`id` text PRIMARY KEY NOT NULL,
	`owner` text NOT NULL,
	`recipient` text NOT NULL,
	`company` text NOT NULL,
	`job_id` text NOT NULL,
	`status` text NOT NULL,
	`created_at` text NOT NULL,
	`data` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `once_per_recipient` ON `applications` (`owner`,`recipient`);--> statement-breakpoint
CREATE UNIQUE INDEX `once_per_company` ON `applications` (`owner`,`company`);--> statement-breakpoint
CREATE TABLE `records` (
	`id` text PRIMARY KEY NOT NULL,
	`owner` text NOT NULL,
	`kind` text NOT NULL,
	`data` text NOT NULL
);
