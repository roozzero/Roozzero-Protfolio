-- Migration 009: Notification soft-delete columns (is_deleted, deleted_at, deleted_by)
-- Note: Standalone ALTER TABLE statements stay idempotent across MySQL and SQLite.

ALTER TABLE `notifications` ADD COLUMN `is_deleted` TINYINT(1) NOT NULL DEFAULT 0;
ALTER TABLE `notifications` ADD COLUMN `deleted_at` TIMESTAMP NULL DEFAULT NULL;
ALTER TABLE `notifications` ADD COLUMN `deleted_by` VARCHAR(50) DEFAULT NULL;
