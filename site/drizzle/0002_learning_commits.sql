CREATE TABLE `learning_commits` (
	`user_id` text NOT NULL,
	`base_revision` integer NOT NULL,
	`created_at` text NOT NULL,
	PRIMARY KEY(`user_id`, `base_revision`)
);
