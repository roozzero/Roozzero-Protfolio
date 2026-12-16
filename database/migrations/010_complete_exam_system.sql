-- ============================================================================
-- ROOZZERO ACADEMY - MIGRATION 010: COMPLETE EXAM SYSTEM
-- Backward-compatible extension of exams & exam_submissions plus
-- exam_questions, exam_question_options, exam_attempts, exam_attempt_answers.
-- Standalone ALTER TABLE statements remain idempotent across MySQL & SQLite.
-- ============================================================================

SET NAMES utf8mb4;

-- 1. Extend existing exams table safely (preserving all existing rows)
ALTER TABLE `exams` ADD COLUMN `instructions` TEXT DEFAULT NULL;
ALTER TABLE `exams` ADD COLUMN `exam_type` VARCHAR(40) NOT NULL DEFAULT 'Quiz';
ALTER TABLE `exams` ADD COLUMN `passing_score` DECIMAL(8,2) DEFAULT NULL;
ALTER TABLE `exams` ADD COLUMN `start_at` DATETIME DEFAULT NULL;
ALTER TABLE `exams` ADD COLUMN `end_at` DATETIME DEFAULT NULL;
ALTER TABLE `exams` ADD COLUMN `max_attempts` INT NOT NULL DEFAULT 1;
ALTER TABLE `exams` ADD COLUMN `randomize_questions` TINYINT(1) NOT NULL DEFAULT 0;
ALTER TABLE `exams` ADD COLUMN `randomize_options` TINYINT(1) NOT NULL DEFAULT 0;
ALTER TABLE `exams` ADD COLUMN `allow_back_navigation` TINYINT(1) NOT NULL DEFAULT 1;
ALTER TABLE `exams` ADD COLUMN `show_correct_answers` TINYINT(1) NOT NULL DEFAULT 0;
ALTER TABLE `exams` ADD COLUMN `show_immediate_results` TINYINT(1) NOT NULL DEFAULT 1;
ALTER TABLE `exams` ADD COLUMN `require_teacher_grading` TINYINT(1) NOT NULL DEFAULT 0;
ALTER TABLE `exams` ADD COLUMN `allow_late_submissions` TINYINT(1) NOT NULL DEFAULT 0;
ALTER TABLE `exams` ADD COLUMN `partial_credit_multi_select` TINYINT(1) NOT NULL DEFAULT 0;
ALTER TABLE `exams` ADD COLUMN `approval_status` VARCHAR(40) NOT NULL DEFAULT 'Approved';
ALTER TABLE `exams` ADD COLUMN `approval_notes` TEXT DEFAULT NULL;
ALTER TABLE `exams` ADD COLUMN `results_published` TINYINT(1) NOT NULL DEFAULT 0;
ALTER TABLE `exams` ADD COLUMN `created_by` VARCHAR(50) DEFAULT NULL;
ALTER TABLE `exams` ADD COLUMN `created_by_role` VARCHAR(30) DEFAULT NULL;
ALTER TABLE `exams` ADD COLUMN `published_at` TIMESTAMP NULL DEFAULT NULL;

-- Backfill passing_score and results_published for pre-existing exam rows
UPDATE `exams`
  SET `passing_score` = ROUND((COALESCE(`max_points`, 100) * COALESCE(`pass_percentage`, 60)) / 100, 2)
  WHERE `passing_score` IS NULL;

UPDATE `exams`
  SET `results_published` = 1
  WHERE `status` = 'Graded' AND `results_published` = 0;

-- 2. Extend existing exam_submissions table for backward-compatible summary sync
ALTER TABLE `exam_submissions` ADD COLUMN `attempt_id` VARCHAR(50) DEFAULT NULL;
ALTER TABLE `exam_submissions` ADD COLUMN `results_released` TINYINT(1) NOT NULL DEFAULT 1;

-- 3. Exam Questions table
CREATE TABLE IF NOT EXISTS `exam_questions` (
  `id` VARCHAR(50) PRIMARY KEY,
  `exam_id` VARCHAR(50) NOT NULL,
  `question_type` VARCHAR(40) NOT NULL,
  `prompt` TEXT NOT NULL,
  `points` DECIMAL(8,2) NOT NULL DEFAULT 1.00,
  `sort_order` INT NOT NULL DEFAULT 0,
  `is_required` TINYINT(1) NOT NULL DEFAULT 1,
  `correct_boolean` TINYINT(1) DEFAULT NULL,
  `accepted_answers_json` TEXT DEFAULT NULL,
  `short_answer_case_sensitive` TINYINT(1) NOT NULL DEFAULT 0,
  `short_answer_auto_grade` TINYINT(1) NOT NULL DEFAULT 1,
  `partial_credit` TINYINT(1) NOT NULL DEFAULT 0,
  `grading_rubric` TEXT DEFAULT NULL,
  `explanation` TEXT DEFAULT NULL,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX `idx_eq_exam_order` (`exam_id`, `sort_order`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. Exam Question Options table (for multiple_choice and multiple_select)
CREATE TABLE IF NOT EXISTS `exam_question_options` (
  `id` VARCHAR(50) PRIMARY KEY,
  `question_id` VARCHAR(50) NOT NULL,
  `exam_id` VARCHAR(50) NOT NULL,
  `option_text` TEXT NOT NULL,
  `is_correct` TINYINT(1) NOT NULL DEFAULT 0,
  `sort_order` INT NOT NULL DEFAULT 0,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX `idx_eqo_question_order` (`question_id`, `sort_order`),
  INDEX `idx_eqo_exam` (`exam_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. Student Exam Attempts table
CREATE TABLE IF NOT EXISTS `exam_attempts` (
  `id` VARCHAR(50) PRIMARY KEY,
  `exam_id` VARCHAR(50) NOT NULL,
  `student_id` VARCHAR(50) NOT NULL,
  `attempt_number` INT NOT NULL DEFAULT 1,
  `status` VARCHAR(40) NOT NULL DEFAULT 'In Progress',
  `started_at` DATETIME NOT NULL,
  `expires_at` DATETIME DEFAULT NULL,
  `submitted_at` DATETIME DEFAULT NULL,
  `is_late` TINYINT(1) NOT NULL DEFAULT 0,
  `auto_submitted` TINYINT(1) NOT NULL DEFAULT 0,
  `current_question_index` INT NOT NULL DEFAULT 0,
  `question_order_json` TEXT DEFAULT NULL,
  `option_order_json` TEXT DEFAULT NULL,
  `auto_score` DECIMAL(8,2) NOT NULL DEFAULT 0.00,
  `manual_score` DECIMAL(8,2) NOT NULL DEFAULT 0.00,
  `total_score` DECIMAL(8,2) NOT NULL DEFAULT 0.00,
  `max_points` DECIMAL(8,2) NOT NULL DEFAULT 100.00,
  `passed` TINYINT(1) DEFAULT NULL,
  `requires_manual_grading` TINYINT(1) NOT NULL DEFAULT 0,
  `results_released` TINYINT(1) NOT NULL DEFAULT 0,
  `teacher_feedback` TEXT DEFAULT NULL,
  `graded_by` VARCHAR(50) DEFAULT NULL,
  `graded_at` DATETIME DEFAULT NULL,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX `idx_ea_exam_student` (`exam_id`, `student_id`, `attempt_number`),
  INDEX `idx_ea_status` (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 6. Student Exam Attempt Answers table
CREATE TABLE IF NOT EXISTS `exam_attempt_answers` (
  `id` VARCHAR(50) PRIMARY KEY,
  `attempt_id` VARCHAR(50) NOT NULL,
  `exam_id` VARCHAR(50) NOT NULL,
  `question_id` VARCHAR(50) NOT NULL,
  `selected_option_ids_json` TEXT DEFAULT NULL,
  `boolean_answer` TINYINT(1) DEFAULT NULL,
  `text_answer` TEXT DEFAULT NULL,
  `is_auto_graded` TINYINT(1) NOT NULL DEFAULT 0,
  `is_correct` TINYINT(1) DEFAULT NULL,
  `awarded_score` DECIMAL(8,2) DEFAULT NULL,
  `max_points` DECIMAL(8,2) NOT NULL DEFAULT 0.00,
  `requires_manual_grading` TINYINT(1) NOT NULL DEFAULT 0,
  `is_manually_graded` TINYINT(1) NOT NULL DEFAULT 0,
  `grader_feedback` TEXT DEFAULT NULL,
  `graded_by` VARCHAR(50) DEFAULT NULL,
  `graded_at` DATETIME DEFAULT NULL,
  `answered_at` DATETIME DEFAULT NULL,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX `idx_eaa_attempt_question` (`attempt_id`, `question_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
