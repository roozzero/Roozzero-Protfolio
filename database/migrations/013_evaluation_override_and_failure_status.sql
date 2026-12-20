-- 013_evaluation_override_and_failure_status.sql
-- Additive, zero-data-loss migration for Missing Evaluation Component Override,
-- explicit Failed student status, and Certificate revocation audit fields.
-- Note: Standalone statements preserve idempotent execution across MySQL and SQLite fallback.

-- 1. Override & failure audit columns on course_final_evaluations
ALTER TABLE `course_final_evaluations` ADD COLUMN `override_used` TINYINT(1) NOT NULL DEFAULT 0;
ALTER TABLE `course_final_evaluations` ADD COLUMN `calculation_method` VARCHAR(50) DEFAULT NULL;
ALTER TABLE `course_final_evaluations` ADD COLUMN `missing_components_json` LONGTEXT DEFAULT NULL;
ALTER TABLE `course_final_evaluations` ADD COLUMN `adjusted_weights_json` LONGTEXT DEFAULT NULL;
ALTER TABLE `course_final_evaluations` ADD COLUMN `failure_reason` TEXT DEFAULT NULL;
ALTER TABLE `course_final_evaluations` ADD COLUMN `failure_reason_visible` TINYINT(1) NOT NULL DEFAULT 0;
ALTER TABLE `course_final_evaluations` ADD COLUMN `failed_by` VARCHAR(50) DEFAULT NULL;
ALTER TABLE `course_final_evaluations` ADD COLUMN `failed_at` DATETIME DEFAULT NULL;

-- 2. Failure metadata on enrollments (preserves existing history and records)
ALTER TABLE `enrollments` ADD COLUMN `failed_at` DATETIME DEFAULT NULL;
ALTER TABLE `enrollments` ADD COLUMN `failure_reason` TEXT DEFAULT NULL;
ALTER TABLE `enrollments` ADD COLUMN `failure_reason_visible` TINYINT(1) NOT NULL DEFAULT 0;

-- 3. Certificate revocation metadata (compatible with existing status ENUM)
ALTER TABLE `certificates` ADD COLUMN `revoked_at` DATETIME DEFAULT NULL;
ALTER TABLE `certificates` ADD COLUMN `revoked_by` VARCHAR(50) DEFAULT NULL;
ALTER TABLE `certificates` ADD COLUMN `revocation_reason` TEXT DEFAULT NULL;
