-- 011_google_oauth_fields.sql
-- Minimal additive migration for real Google OAuth 2.0 / OpenID Connect identity linking.
-- Preserves all existing users, roles, passwords, and records.

-- Track whether the user's email has been verified by a trusted identity provider (e.g. Google).
ALTER TABLE `users` ADD COLUMN `email_verified` TINYINT(1) NOT NULL DEFAULT 0;

-- Prevent two accounts from ever being linked to the same Google `sub` identifier.
-- MySQL allows multiple NULL values in a UNIQUE index; SQLite skips non-ALTER INDEX safely below.
CREATE UNIQUE INDEX `idx_users_google_id_unique` ON `users` (`google_id`);
