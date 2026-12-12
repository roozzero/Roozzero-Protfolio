-- ============================================================================
-- Migration 006: Inbox Conversation Status, Course Rejection Tracking,
-- and Pending Course Syllabus Revision Approval Workflow
-- Safe additive migration compatible with MySQL 5.7/8.0 (XAMPP/cPanel)
-- ============================================================================

-- 1. Persist authoritative conversation open/closed status on internal_messages
ALTER TABLE `internal_messages` ADD COLUMN `conversation_status` VARCHAR(20) NOT NULL DEFAULT 'open';
ALTER TABLE `internal_messages` ADD COLUMN `closed_at` TIMESTAMP NULL DEFAULT NULL;
ALTER TABLE `internal_messages` ADD COLUMN `closed_by` VARCHAR(50) DEFAULT NULL;

-- 2. Persist authoritative conversation open/closed status on contact_messages
ALTER TABLE `contact_messages` ADD COLUMN `conversation_status` VARCHAR(20) NOT NULL DEFAULT 'open';
ALTER TABLE `contact_messages` ADD COLUMN `closed_at` TIMESTAMP NULL DEFAULT NULL;
ALTER TABLE `contact_messages` ADD COLUMN `closed_by` VARCHAR(50) DEFAULT NULL;

-- 3. Persist rejection reason, timestamp, reviewer, and history on courses
ALTER TABLE `courses` ADD COLUMN `rejection_reason` TEXT DEFAULT NULL;
ALTER TABLE `courses` ADD COLUMN `rejected_at` TIMESTAMP NULL DEFAULT NULL;
ALTER TABLE `courses` ADD COLUMN `rejected_by` VARCHAR(50) DEFAULT NULL;
ALTER TABLE `courses` ADD COLUMN `rejection_history_json` LONGTEXT DEFAULT NULL;

-- 4. Dedicated table for pending/reviewed teacher syllabus revisions (never overwrites approved syllabus directly)
CREATE TABLE IF NOT EXISTS `course_syllabus_revisions` (
  `id` VARCHAR(50) NOT NULL,
  `course_id` VARCHAR(50) NOT NULL,
  `teacher_id` VARCHAR(50) NOT NULL,
  `proposed_syllabus_json` LONGTEXT NOT NULL,
  `previous_syllabus_json` LONGTEXT DEFAULT NULL,
  `status` VARCHAR(30) NOT NULL DEFAULT 'Pending',
  `rejection_reason` TEXT DEFAULT NULL,
  `reviewed_by` VARCHAR(50) DEFAULT NULL,
  `reviewed_at` TIMESTAMP NULL DEFAULT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_csr_course_id` (`course_id`),
  KEY `idx_csr_teacher_id` (`teacher_id`),
  KEY `idx_csr_status` (`status`),
  CONSTRAINT `fk_csr_course` FOREIGN KEY (`course_id`) REFERENCES `courses` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_csr_teacher` FOREIGN KEY (`teacher_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
