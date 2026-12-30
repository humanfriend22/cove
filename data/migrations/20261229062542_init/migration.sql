CREATE TABLE `automations` (
	`id` text PRIMARY KEY,
	`label` text NOT NULL,
	`enabled` integer DEFAULT true NOT NULL,
	`trigger` text NOT NULL,
	`condition` text,
	`actions` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `collections` (
	`id` text PRIMARY KEY,
	`label` text NOT NULL,
	`fields` text NOT NULL,
	`dedupeBy` text DEFAULT '[]' NOT NULL
);
--> statement-breakpoint
CREATE TABLE `config` (
	`key` text PRIMARY KEY,
	`value` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `pages` (
	`id` text PRIMARY KEY,
	`label` text NOT NULL,
	`slug` text,
	`plugin` text,
	`type` text,
	`settings` text DEFAULT '{}' NOT NULL,
	`position` integer,
	`icon` text,
	`layouts` text DEFAULT '{"desktop":{}}' NOT NULL,
	CONSTRAINT `fk_pages_plugin_plugins_id_fk` FOREIGN KEY (`plugin`) REFERENCES `plugins`(`id`)
);
--> statement-breakpoint
CREATE TABLE `plugins` (
	`id` text PRIMARY KEY,
	`version` text NOT NULL,
	`enabled` integer DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE `services` (
	`id` text PRIMARY KEY,
	`plugin` text NOT NULL,
	`type` text NOT NULL,
	`label` text NOT NULL,
	`settings` text NOT NULL,
	CONSTRAINT `fk_services_plugin_plugins_id_fk` FOREIGN KEY (`plugin`) REFERENCES `plugins`(`id`)
);
--> statement-breakpoint
CREATE TABLE `widgets` (
	`id` text PRIMARY KEY,
	`page` text NOT NULL,
	`plugin` text,
	`type` text NOT NULL,
	`label` text,
	`settings` text DEFAULT '{}' NOT NULL,
	CONSTRAINT `fk_widgets_page_pages_id_fk` FOREIGN KEY (`page`) REFERENCES `pages`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_widgets_plugin_plugins_id_fk` FOREIGN KEY (`plugin`) REFERENCES `plugins`(`id`)
);
