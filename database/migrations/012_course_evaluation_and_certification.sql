-- 012_course_evaluation_and_certification.sql
-- Additive, zero-data-loss migration for Course Final Evaluation, Attendance Audit,
-- Configurable Evaluation Weights/Grading Scale, Approval History, and Certificate Integrity.
-- Note: Standalone statements preserve idempotent execution across MySQL and SQLite fallback.

-- 1. Attendance uniqueness & audit metadata
ALTER TABLE `session_attendance` ADD COLUMN `recorded_by` VARCHAR(50) DEFAULT NULL;
CREATE UNIQUE INDEX `idx_session_attendance_unique` ON `session_attendance` (`session_id`, `student_id`);

-- 2. Enrollment completion metadata (preserves existing avg_grade, status, attendance_percentage)
ALTER TABLE `enrollments` ADD COLUMN `completed_at` DATETIME DEFAULT NULL;
ALTER TABLE `enrollments` ADD COLUMN `final_letter_grade` VARCHAR(10) DEFAULT NULL;

-- 3. Certificates metadata & duplicate prevention
ALTER TABLE `certificates` ADD COLUMN `enrollment_id` INT DEFAULT NULL;
ALTER TABLE `certificates` ADD COLUMN `final_letter_grade` VARCHAR(10) DEFAULT NULL;
ALTER TABLE `certificates` ADD COLUMN `completion_date` DATE DEFAULT NULL;
ALTER TABLE `certificates` ADD COLUMN `approved_by` VARCHAR(50) DEFAULT NULL;
ALTER TABLE `certificates` ADD COLUMN `evaluation_id` VARCHAR(50) DEFAULT NULL;
CREATE UNIQUE INDEX `idx_certificates_student_course_unique` ON `certificates` (`student_id`, `course_id`);

-- 4. Per-course configurable evaluation weights & grading scale
CREATE TABLE IF NOT EXISTS `course_evaluation_configs` (
  `id` VARCHAR(50) NOT NULL PRIMARY KEY,
  `course_id` VARCHAR(50) NOT NULL UNIQUE,
  `exam_weight` DECIMAL(5,2) NOT NULL DEFAULT 50.00,
  `assignment_weight` DECIMAL(5,2) NOT NULL DEFAULT 30.00,
  `attendance_weight` DECIMAL(5,2) NOT NULL DEFAULT 20.00,
  `passing_score` DECIMAL(5,2) NOT NULL DEFAULT 60.00,
  `certificate_min_score` DECIMAL(5,2) NOT NULL DEFAULT 75.00,
  `allow_missing_component_override` TINYINT(1) NOT NULL DEFAULT 0,
  `grade_scale_json` LONGTEXT DEFAULT NULL,
  `updated_by` VARCHAR(50) DEFAULT NULL,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (`course_id`) REFERENCES `courses` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. Authoritative student final evaluation record per (course_id, student_id)
CREATE TABLE IF NOT EXISTS `course_final_evaluations` (
  `id` VARCHAR(50) NOT NULL PRIMARY KEY,
  `enrollment_id` INT DEFAULT NULL,
  `course_id` VARCHAR(50) NOT NULL,
  `student_id` VARCHAR(50) NOT NULL,
  `status` VARCHAR(40) NOT NULL DEFAULT 'Not Evaluated',
  `provisional_exam_score` DECIMAL(5,2) DEFAULT NULL,
  `provisional_assignment_score` DECIMAL(5,2) DEFAULT NULL,
  `provisional_attendance_score` DECIMAL(5,2) DEFAULT NULL,
  `provisional_final_score` DECIMAL(5,2) DEFAULT NULL,
  `provisional_grade` VARCHAR(10) DEFAULT NULL,
  `weights_snapshot_json` LONGTEXT DEFAULT NULL,
  `grade_scale_snapshot_json` LONGTEXT DEFAULT NULL,
  `teacher_id` VARCHAR(50) DEFAULT NULL,
  `proposed_score` DECIMAL(5,2) DEFAULT NULL,
  `proposed_grade` VARCHAR(10) DEFAULT NULL,
  `teacher_notes` TEXT DEFAULT NULL,
  `override_reason` TEXT DEFAULT NULL,
  `submitted_at` DATETIME DEFAULT NULL,
  `approved_score` DECIMAL(5,2) DEFAULT NULL,
  `approved_grade` VARCHAR(10) DEFAULT NULL,
  `approved_gpa` DECIMAL(3,2) DEFAULT NULL,
  `admin_id` VARCHAR(50) DEFAULT NULL,
  `admin_notes` TEXT DEFAULT NULL,
  `reviewed_at` DATETIME DEFAULT NULL,
  `approved_at` DATETIME DEFAULT NULL,
  `completed_at` DATETIME DEFAULT NULL,
  `certificate_id` VARCHAR(50) DEFAULT NULL,
  `version` INT NOT NULL DEFAULT 1,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX `idx_cfe_course` (`course_id`),
  INDEX `idx_cfe_student` (`student_id`),
  INDEX `idx_cfe_status` (`status`),
  FOREIGN KEY (`course_id`) REFERENCES `courses` (`id`) ON DELETE CASCADE,
  FOREIGN KEY (`student_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE UNIQUE INDEX `idx_course_final_eval_unique` ON `course_final_evaluations` (`course_id`, `student_id`);

-- 6. Immutable history log for submissions, revisions, rejections, approvals & corrections
CREATE TABLE IF NOT EXISTS `course_evaluation_history` (
  `id` VARCHAR(50) NOT NULL PRIMARY KEY,
  `evaluation_id` VARCHAR(50) NOT NULL,
  `course_id` VARCHAR(50) NOT NULL,
  `student_id` VARCHAR(50) NOT NULL,
  `action` VARCHAR(50) NOT NULL,
  `actor_id` VARCHAR(50) DEFAULT NULL,
  `actor_role` VARCHAR(30) DEFAULT NULL,
  `previous_status` VARCHAR(40) DEFAULT NULL,
  `new_status` VARCHAR(40) DEFAULT NULL,
  `score` DECIMAL(5,2) DEFAULT NULL,
  `grade` VARCHAR(10) DEFAULT NULL,
  `provisional_score` DECIMAL(5,2) DEFAULT NULL,
  `notes` TEXT DEFAULT NULL,
  `snapshot_json` LONGTEXT DEFAULT NULL,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX `idx_ceh_eval` (`evaluation_id`),
  INDEX `idx_ceh_course_student` (`course_id`, `student_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
