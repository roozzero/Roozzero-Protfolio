-- Migration 008: Extend course_tickets for Teacher-to-Admin Private Support Tickets
-- Note: Standalone ALTER TABLE statements preserve existing student tickets and stay idempotent across MySQL and SQLite.

ALTER TABLE `course_tickets` ADD COLUMN `ticket_type` VARCHAR(30) NOT NULL DEFAULT 'student_course';
ALTER TABLE `course_tickets` ADD COLUMN `creator_id` VARCHAR(50) DEFAULT NULL;
ALTER TABLE `course_tickets` ADD COLUMN `creator_role` VARCHAR(30) NOT NULL DEFAULT 'Student';
ALTER TABLE `course_tickets` ADD COLUMN `category` VARCHAR(80) DEFAULT 'General';
ALTER TABLE `course_tickets` ADD COLUMN `priority` VARCHAR(30) DEFAULT 'Normal';
ALTER TABLE `course_tickets` ADD COLUMN `admin_unread_count` INT NOT NULL DEFAULT 0;

-- Allow NULL course_id and student_id for teacher-to-admin support tickets in MySQL
ALTER TABLE `course_tickets` MODIFY COLUMN `course_id` VARCHAR(50) NULL DEFAULT NULL;
ALTER TABLE `course_tickets` MODIFY COLUMN `student_id` VARCHAR(50) NULL DEFAULT NULL;

-- Backfill creator_id and creator_role for existing student course tickets
UPDATE `course_tickets`
  SET `creator_id` = `student_id`,
      `creator_role` = 'Student',
      `ticket_type` = 'student_course'
  WHERE `creator_id` IS NULL AND `student_id` IS NOT NULL;
