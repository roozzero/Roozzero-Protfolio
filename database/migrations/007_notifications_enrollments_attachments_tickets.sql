-- Migration 007: Notification read_at persistence, Admin-approved enrollments, Session metadata, Assignment file metadata, and Private Student-Teacher Support Tickets
-- Note: Each ALTER TABLE ADD COLUMN is a standalone statement so migration execution is idempotent across both MySQL and SQLite.

-- 1. Notifications: add read_at timestamp and normalize existing read flags
ALTER TABLE `notifications` ADD COLUMN `read_at` TIMESTAMP NULL DEFAULT NULL;

UPDATE `notifications`
  SET `is_read` = 1, `read_status` = 1
  WHERE COALESCE(`is_read`, 0) = 1 OR COALESCE(`read_status`, 0) = 1;

-- 2. Enrollments: support Pending and Rejected approval states without altering existing Active/Completed rows
ALTER TABLE `enrollments` MODIFY COLUMN `status` VARCHAR(30) NOT NULL DEFAULT 'Pending';
ALTER TABLE `enrollments` ADD COLUMN `payment_status` VARCHAR(30) DEFAULT 'Paid';
ALTER TABLE `enrollments` ADD COLUMN `notes` TEXT DEFAULT NULL;
ALTER TABLE `enrollments` ADD COLUMN `rejection_reason` TEXT DEFAULT NULL;
ALTER TABLE `enrollments` ADD COLUMN `reviewed_by` VARCHAR(50) DEFAULT NULL;
ALTER TABLE `enrollments` ADD COLUMN `reviewed_at` TIMESTAMP NULL DEFAULT NULL;

-- 3. Class sessions: add description and explicit timezone metadata
ALTER TABLE `sessions` ADD COLUMN `description` TEXT DEFAULT NULL;
ALTER TABLE `sessions` ADD COLUMN `timezone` VARCHAR(64) DEFAULT 'Asia/Tehran';

-- 4. Resources: store validated MIME type and category metadata
ALTER TABLE `resources` ADD COLUMN `mime_type` VARCHAR(120) DEFAULT NULL;
ALTER TABLE `resources` ADD COLUMN `category` VARCHAR(100) DEFAULT 'General';

-- 5. Assignments & assignment_files: support start date, submission type, and attachment file metadata
ALTER TABLE `assignments` ADD COLUMN `start_date` DATE DEFAULT NULL;
ALTER TABLE `assignments` ADD COLUMN `submission_type` VARCHAR(50) DEFAULT 'File & Link';

ALTER TABLE `assignment_files` ADD COLUMN `stored_name` VARCHAR(255) DEFAULT NULL;
ALTER TABLE `assignment_files` ADD COLUMN `file_path` TEXT DEFAULT NULL;
ALTER TABLE `assignment_files` ADD COLUMN `mime_type` VARCHAR(120) DEFAULT NULL;
ALTER TABLE `assignment_files` ADD COLUMN `uploaded_by` VARCHAR(50) DEFAULT NULL;

-- 6. Private Student-to-Teacher Course Support Tickets
CREATE TABLE IF NOT EXISTS `course_tickets` (
  `id` VARCHAR(50) NOT NULL PRIMARY KEY,
  `ticket_number` VARCHAR(40) NOT NULL UNIQUE,
  `course_id` VARCHAR(50) NOT NULL,
  `student_id` VARCHAR(50) NOT NULL,
  `teacher_id` VARCHAR(50) DEFAULT NULL,
  `subject` VARCHAR(255) NOT NULL,
  `status` VARCHAR(30) NOT NULL DEFAULT 'Open',
  `student_unread_count` INT NOT NULL DEFAULT 0,
  `teacher_unread_count` INT NOT NULL DEFAULT 1,
  `last_message_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `deleted_at` TIMESTAMP NULL DEFAULT NULL,
  INDEX `idx_course_tickets_course` (`course_id`),
  INDEX `idx_course_tickets_student` (`student_id`),
  INDEX `idx_course_tickets_teacher` (`teacher_id`),
  INDEX `idx_course_tickets_status` (`status`),
  FOREIGN KEY (`course_id`) REFERENCES `courses` (`id`) ON DELETE CASCADE,
  FOREIGN KEY (`student_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  FOREIGN KEY (`teacher_id`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `course_ticket_messages` (
  `id` VARCHAR(50) NOT NULL PRIMARY KEY,
  `ticket_id` VARCHAR(50) NOT NULL,
  `sender_id` VARCHAR(50) NOT NULL,
  `sender_name` VARCHAR(255) NOT NULL,
  `sender_role` VARCHAR(30) NOT NULL,
  `message` TEXT NOT NULL,
  `attachment_name` VARCHAR(255) DEFAULT NULL,
  `attachment_path` VARCHAR(500) DEFAULT NULL,
  `attachment_mime` VARCHAR(120) DEFAULT NULL,
  `attachment_size` VARCHAR(50) DEFAULT NULL,
  `is_read` TINYINT(1) DEFAULT 0,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX `idx_ticket_messages_ticket` (`ticket_id`),
  FOREIGN KEY (`ticket_id`) REFERENCES `course_tickets` (`id`) ON DELETE CASCADE,
  FOREIGN KEY (`sender_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
