import { Router, Request, Response } from "express";
import crypto from "crypto";
import { query, getMysqlPool, isDbConnected, testConnection } from "../db/pool";
import { requireAuth, requireRole } from "../middleware/auth";
import {
  buildCourseEvaluationOverview,
  getCourseEvaluationConfig,
  validateEvaluationConfigInput,
  resolveLetterGrade,
  round2,
  VALID_ATTENDANCE_STATUSES,
  syncEnrollmentAttendancePercentage,
  recordEvaluationHistory,
  issueCertificateTransactional,
  computeAttendanceStats,
} from "../utils/courseEvaluationEngine";

const router = Router();

// All evaluation routes require valid authentication
router.use(requireAuth);

function isAdminUser(req: Request): boolean {
  const role = String(req.user?.roleName || "").toLowerCase();
  return role === "administrator" || role === "admin";
}

function isTeacherUser(req: Request): boolean {
  const role = String(req.user?.roleName || "").toLowerCase();
  return role === "teacher";
}

async function verifyCourseAccess(
  userId: string,
  roleName: string,
  courseId: string
): Promise<{ allowed: boolean; exists: boolean; course?: any }> {
  const [rows]: [any[], any] = await query(
    `SELECT id, title, teacher_id, status FROM courses WHERE id = ? AND deleted_at IS NULL LIMIT 1`,
    [courseId]
  );
  if (!rows || rows.length === 0) {
    return { allowed: false, exists: false };
  }
  const course = rows[0];
  const role = String(roleName || "").toLowerCase();
  if (role === "administrator" || role === "admin") {
    return { allowed: true, exists: true, course };
  }
  if (role === "teacher" && String(course.teacher_id) === String(userId)) {
    return { allowed: true, exists: true, course };
  }
  return { allowed: false, exists: true, course };
}

async function withTransaction<T>(
  fn: (exec: (sql: string, params?: any[]) => Promise<any>) => Promise<T>
): Promise<T> {
  if (!isDbConnected()) {
    await testConnection();
  }
  const pool = getMysqlPool();
  const conn: any = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const result = await fn((sql: string, params?: any[]) => conn.query(sql, params));
    await conn.commit();
    return result;
  } catch (err) {
    try {
      await conn.rollback();
    } catch {
      // Ignore rollback error
    }
    throw err;
  } finally {
    try {
      conn.release();
    } catch {
      // Ignore release error
    }
  }
}

// -------------------------------------------------------------
// GET /api/evaluations/student/me
// Authenticated student's own course evaluations, attendance, published exams,
// graded assignments, approved final scores/grades, and issued certificates.
// NEVER exposes provisional teacher proposals or admin-only notes.
// -------------------------------------------------------------
router.get("/student/me", async (req: Request, res: Response) => {
  try {
    const studentId = req.user!.id;
    const [enrollRows]: [any[], any] = await query(
      `SELECT e.course_id
       FROM enrollments e
       INNER JOIN courses c ON c.id = e.course_id
       WHERE e.student_id = ?
         AND c.deleted_at IS NULL
         AND COALESCE(e.status, 'Active') NOT IN ('Pending', 'Rejected', 'Cancelled')
       ORDER BY e.joined_date DESC`,
      [studentId]
    );

    const results: any[] = [];
    for (const row of enrollRows || []) {
      const overview = await buildCourseEvaluationOverview(String(row.course_id), {
        studentIdFilter: studentId,
        includeHistory: false,
        viewerRole: "student",
      });
      const me = overview.students[0];
      if (!me) continue;

      results.push({
        course: overview.course,
        enrollmentStatus: me.enrollmentStatus,
        displayStatus: me.displayStatus,
        completedAt: me.completedAt,
        attendance: me.attendance,
        assignments: me.assignments,
        exams: me.exams,
        approvedScore: me.evaluation.approvedScore,
        approvedGrade: me.evaluation.approvedGrade,
        approvedGpa: me.evaluation.approvedGpa,
        approvedAt: me.evaluation.approvedAt,
        evaluationStatus: me.evaluation.status,
        certificate: me.certificate,
      });
    }

    return res.json({ success: true, data: results });
  } catch (err: any) {
    console.error("[Student Evaluations Error]:", err);
    return res.status(500).json({
      success: false,
      error: { code: "SERVER_ERROR", message: err.message || "Failed to load evaluations." },
    });
  }
});

// -------------------------------------------------------------
// GET /api/evaluations/courses/:courseId/overview
// Admin (any course) or Teacher (assigned course only)
// -------------------------------------------------------------
router.get("/courses/:courseId/overview", async (req: Request, res: Response) => {
  try {
    const { courseId } = req.params;
    const access = await verifyCourseAccess(req.user!.id, req.user!.roleName, courseId);
    if (!access.exists) {
      return res.status(404).json({
        success: false,
        error: { code: "COURSE_NOT_FOUND", message: "Course not found." },
      });
    }
    if (!access.allowed) {
      return res.status(403).json({
        success: false,
        error: { code: "FORBIDDEN", message: "You do not have permission to view this course's evaluations." },
      });
    }

    const overview = await buildCourseEvaluationOverview(courseId, {
      includeHistory: true,
      viewerRole: isAdminUser(req) ? "admin" : "teacher",
    });

    return res.json({ success: true, data: overview });
  } catch (err: any) {
    console.error("[Evaluation Overview Error]:", err);
    return res.status(err.statusCode || 500).json({
      success: false,
      error: { code: err.code || "SERVER_ERROR", message: err.message || "Failed to load evaluation overview." },
    });
  }
});

// -------------------------------------------------------------
// GET /api/evaluations/courses/:courseId/config
// Admin or owning Teacher
// -------------------------------------------------------------
router.get("/courses/:courseId/config", async (req: Request, res: Response) => {
  try {
    const { courseId } = req.params;
    const access = await verifyCourseAccess(req.user!.id, req.user!.roleName, courseId);
    if (!access.exists) {
      return res.status(404).json({ success: false, error: { code: "COURSE_NOT_FOUND", message: "Course not found." } });
    }
    if (!access.allowed) {
      return res.status(403).json({ success: false, error: { code: "FORBIDDEN", message: "Access denied." } });
    }
    const config = await getCourseEvaluationConfig(courseId);
    return res.json({ success: true, data: config });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// -------------------------------------------------------------
// PUT /api/evaluations/courses/:courseId/config (Admin ONLY)
// Updates weights (must total 100%), passing/certificate thresholds, and grade scale.
// Does NOT modify already approved historical results.
// -------------------------------------------------------------
router.put(
  "/courses/:courseId/config",
  requireRole("Administrator"),
  async (req: Request, res: Response) => {
    try {
      const { courseId } = req.params;
      const [courses]: [any[], any] = await query(
        `SELECT id, title FROM courses WHERE id = ? AND deleted_at IS NULL LIMIT 1`,
        [courseId]
      );
      if (!courses || courses.length === 0) {
        return res.status(404).json({
          success: false,
          error: { code: "COURSE_NOT_FOUND", message: "Course not found." },
        });
      }

      const validation = validateEvaluationConfigInput(req.body);
      if (!validation.valid || !validation.config) {
        return res.status(400).json({
          success: false,
          error: { code: "INVALID_CONFIG", message: validation.message || "Invalid evaluation configuration." },
        });
      }
      const cfg = validation.config;
      const gradeScaleJson = JSON.stringify(cfg.gradeScale);

      const [existing]: [any[], any] = await query(
        `SELECT id FROM course_evaluation_configs WHERE course_id = ? LIMIT 1`,
        [courseId]
      );

      if (existing && existing.length > 0) {
        await query(
          `UPDATE course_evaluation_configs
           SET exam_weight = ?, assignment_weight = ?, attendance_weight = ?,
               passing_score = ?, certificate_min_score = ?,
               allow_missing_component_override = ?, grade_scale_json = ?,
               updated_by = ?
           WHERE course_id = ?`,
          [
            cfg.examWeight,
            cfg.assignmentWeight,
            cfg.attendanceWeight,
            cfg.passingScore,
            cfg.certificateMinScore,
            cfg.allowMissingComponentOverride ? 1 : 0,
            gradeScaleJson,
            req.user!.id,
            courseId,
          ]
        );
      } else {
        const newId = `cec-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`;
        await query(
          `INSERT INTO course_evaluation_configs (
            id, course_id, exam_weight, assignment_weight, attendance_weight,
            passing_score, certificate_min_score, allow_missing_component_override,
            grade_scale_json, updated_by
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            newId,
            courseId,
            cfg.examWeight,
            cfg.assignmentWeight,
            cfg.attendanceWeight,
            cfg.passingScore,
            cfg.certificateMinScore,
            cfg.allowMissingComponentOverride ? 1 : 0,
            gradeScaleJson,
            req.user!.id,
          ]
        );
      }

      await query(
        `INSERT INTO activity_logs (user_id, action, details) VALUES (?, 'UpdateEvaluationConfig', ?)`,
        [
          req.user!.id,
          `Course ${courses[0].title} (${courseId}): exams=${cfg.examWeight}%, assignments=${cfg.assignmentWeight}%, attendance=${cfg.attendanceWeight}%, pass=${cfg.passingScore}, certMin=${cfg.certificateMinScore}`,
        ]
      );

      const updated = await getCourseEvaluationConfig(courseId);
      return res.json({
        success: true,
        data: updated,
        message: "Evaluation weights and grading scale saved. Provisional scores have been recalculated without altering approved records.",
      });
    } catch (err: any) {
      console.error("[Update Evaluation Config Error]:", err);
      return res.status(500).json({
        success: false,
        error: { code: "SERVER_ERROR", message: err.message || "Failed to save evaluation configuration." },
      });
    }
  }
);

// -------------------------------------------------------------
// GET /api/evaluations/courses/:courseId/attendance
// Returns class sessions, enrolled students, persisted attendance records & stats
// -------------------------------------------------------------
router.get("/courses/:courseId/attendance", async (req: Request, res: Response) => {
  try {
    const { courseId } = req.params;
    const access = await verifyCourseAccess(req.user!.id, req.user!.roleName, courseId);
    if (!access.exists) {
      return res.status(404).json({ success: false, error: { code: "COURSE_NOT_FOUND", message: "Course not found." } });
    }
    if (!access.allowed) {
      return res.status(403).json({ success: false, error: { code: "FORBIDDEN", message: "Access denied." } });
    }

    const [sessions]: [any[], any] = await query(
      `SELECT id, title, date, time, duration, status, timezone
       FROM sessions
       WHERE course_id = ? AND deleted_at IS NULL AND COALESCE(status, '') != 'Cancelled'
       ORDER BY date ASC, time ASC, created_at ASC`,
      [courseId]
    );

    const [students]: [any[], any] = await query(
      `SELECT e.student_id as id, u.name, u.email, u.username, e.status as enrollment_status
       FROM enrollments e
       INNER JOIN users u ON e.student_id = u.id
       WHERE e.course_id = ? AND u.deleted_at IS NULL AND COALESCE(e.status, 'Active') NOT IN ('Pending', 'Rejected', 'Cancelled')
       ORDER BY u.name ASC`,
      [courseId]
    );

    const [records]: [any[], any] = await query(
      `SELECT att.id, att.session_id as sessionId, att.student_id as studentId,
              att.status, att.notes, att.recorded_by as recordedBy, att.updated_at as updatedAt
       FROM session_attendance att
       INNER JOIN sessions s ON s.id = att.session_id
       WHERE s.course_id = ? AND s.deleted_at IS NULL AND COALESCE(s.status, '') != 'Cancelled'`,
      [courseId]
    );

    const activeSessionIds = (sessions || []).map((s: any) => String(s.id));
    const recordsByStudent = new Map<string, Map<string, string>>();
    for (const r of records || []) {
      const sid = String(r.studentId);
      if (!recordsByStudent.has(sid)) recordsByStudent.set(sid, new Map());
      recordsByStudent.get(sid)!.set(String(r.sessionId), String(r.status));
    }

    const studentStats = (students || []).map((st: any) => ({
      id: String(st.id),
      name: st.name,
      email: st.email || "",
      username: st.username || "",
      enrollmentStatus: st.enrollment_status || "Active",
      stats: computeAttendanceStats(activeSessionIds, recordsByStudent.get(String(st.id)) || new Map()),
    }));

    return res.json({
      success: true,
      data: {
        sessions: (sessions || []).map((s: any) => ({
          id: String(s.id),
          title: s.title,
          date: s.date instanceof Date ? s.date.toISOString().split("T")[0] : String(s.date || "").split("T")[0],
          time: s.time || "",
          duration: s.duration || "",
          status: s.status || "Scheduled",
        })),
        students: studentStats,
        records: records || [],
      },
    });
  } catch (err: any) {
    console.error("[Get Attendance Error]:", err);
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// -------------------------------------------------------------
// PUT /api/evaluations/courses/:courseId/sessions/:sessionId/attendance
// Saves/updates attendance records for a specific class session inside a transaction.
// Prevents duplicates via (session_id, student_id) uniqueness and recalculates enrollment %
// -------------------------------------------------------------
router.put(
  "/courses/:courseId/sessions/:sessionId/attendance",
  async (req: Request, res: Response) => {
    try {
      const { courseId, sessionId } = req.params;
      const access = await verifyCourseAccess(req.user!.id, req.user!.roleName, courseId);
      if (!access.exists) {
        return res.status(404).json({ success: false, error: { code: "COURSE_NOT_FOUND", message: "Course not found." } });
      }
      if (!access.allowed) {
        return res.status(403).json({
          success: false,
          error: { code: "FORBIDDEN", message: "You are not authorized to record attendance for this course." },
        });
      }

      const [sessionRows]: [any[], any] = await query(
        `SELECT id, title, status FROM sessions WHERE id = ? AND course_id = ? AND deleted_at IS NULL LIMIT 1`,
        [sessionId, courseId]
      );
      if (!sessionRows || sessionRows.length === 0) {
        return res.status(404).json({
          success: false,
          error: { code: "SESSION_NOT_FOUND", message: "Class session not found in this course." },
        });
      }

      const entries = Array.isArray(req.body?.records) ? req.body.records : [];
      if (entries.length === 0) {
        return res.status(400).json({
          success: false,
          error: { code: "EMPTY_RECORDS", message: "Provide at least one attendance record to save." },
        });
      }

      // Fetch validly enrolled students for this course
      const [enrolledRows]: [any[], any] = await query(
        `SELECT student_id FROM enrollments WHERE course_id = ? AND COALESCE(status, 'Active') NOT IN ('Pending', 'Rejected', 'Cancelled')`,
        [courseId]
      );
      const enrolledSet = new Set((enrolledRows || []).map((r: any) => String(r.student_id)));

      const normalized: Array<{ studentId: string; status: string; notes: string | null }> = [];
      const seen = new Set<string>();
      for (const item of entries) {
        const studentId = String(item?.studentId || "").trim();
        const status = String(item?.status || "").trim();
        const notes = item?.notes ? String(item.notes).trim().slice(0, 255) : null;
        if (!studentId || !enrolledSet.has(studentId)) {
          return res.status(400).json({
            success: false,
            error: {
              code: "INVALID_STUDENT",
              message: `Student "${studentId}" is not actively enrolled in this course.`,
            },
          });
        }
        if (seen.has(studentId)) continue;
        seen.add(studentId);
        if (!VALID_ATTENDANCE_STATUSES.includes(status as any)) {
          return res.status(400).json({
            success: false,
            error: {
              code: "INVALID_STATUS",
              message: `Invalid attendance status "${status}". Allowed: ${VALID_ATTENDANCE_STATUSES.join(", ")}.`,
            },
          });
        }
        normalized.push({ studentId, status, notes });
      }

      const updatedStats: Record<string, any> = {};
      await withTransaction(async (exec) => {
        for (const rec of normalized) {
          const [existing]: [any[], any] = await exec(
            `SELECT id FROM session_attendance WHERE session_id = ? AND student_id = ? LIMIT 1`,
            [sessionId, rec.studentId]
          );
          if (existing && existing.length > 0) {
            await exec(
              `UPDATE session_attendance
               SET status = ?, notes = ?, recorded_by = ?, updated_at = CURRENT_TIMESTAMP
               WHERE session_id = ? AND student_id = ?`,
              [rec.status, rec.notes, req.user!.id, sessionId, rec.studentId]
            );
          } else {
            await exec(
              `INSERT INTO session_attendance (session_id, student_id, status, notes, recorded_by)
               VALUES (?, ?, ?, ?, ?)`,
              [sessionId, rec.studentId, rec.status, rec.notes, req.user!.id]
            );
          }

          updatedStats[rec.studentId] = await syncEnrollmentAttendancePercentage(
            courseId,
            rec.studentId,
            exec
          );
        }

        await exec(
          `INSERT INTO activity_logs (user_id, action, details) VALUES (?, 'RecordAttendance', ?)`,
          [
            req.user!.id,
            `Recorded attendance for ${normalized.length} student(s) in session "${sessionRows[0].title}" (${sessionId}) of course ${courseId}`,
          ]
        );
      });

      return res.json({
        success: true,
        data: { sessionId, savedCount: normalized.length, updatedStats },
        message: "Attendance records saved and percentages recalculated.",
      });
    } catch (err: any) {
      console.error("[Save Attendance Error]:", err);
      return res.status(500).json({
        success: false,
        error: { code: "SERVER_ERROR", message: err.message || "Failed to save attendance records." },
      });
    }
  }
);

// -------------------------------------------------------------
// GET /api/evaluations/courses/:courseId/students/:studentId/detail
// Detailed view for Admin, owning Teacher, or that exact Student (scoped!)
// -------------------------------------------------------------
router.get("/courses/:courseId/students/:studentId/detail", async (req: Request, res: Response) => {
  try {
    const { courseId, studentId } = req.params;
    const isAdmin = isAdminUser(req);
    const isSelfStudent = String(req.user!.id) === String(studentId);
    let viewerRole: "admin" | "teacher" | "student" = "student";

    if (isAdmin) {
      viewerRole = "admin";
    } else if (isTeacherUser(req)) {
      const access = await verifyCourseAccess(req.user!.id, req.user!.roleName, courseId);
      if (!access.allowed) {
        return res.status(403).json({
          success: false,
          error: { code: "FORBIDDEN", message: "You do not have permission to access this student's evaluation." },
        });
      }
      viewerRole = "teacher";
    } else if (isSelfStudent) {
      viewerRole = "student";
    } else {
      return res.status(403).json({
        success: false,
        error: { code: "FORBIDDEN", message: "Students can only access their own evaluation records." },
      });
    }

    const overview = await buildCourseEvaluationOverview(courseId, {
      studentIdFilter: studentId,
      includeHistory: viewerRole !== "student",
      viewerRole,
    });
    const student = overview.students[0];
    if (!student) {
      return res.status(404).json({
        success: false,
        error: { code: "ENROLLMENT_NOT_FOUND", message: "Student enrollment not found in this course." },
      });
    }

    return res.json({
      success: true,
      data: {
        course: overview.course,
        config: overview.config,
        student,
      },
    });
  } catch (err: any) {
    return res.status(err.statusCode || 500).json({
      success: false,
      error: { code: err.code || "SERVER_ERROR", message: err.message },
    });
  }
});

// -------------------------------------------------------------
// POST /api/evaluations/courses/:courseId/students/:studentId/submit
// Teacher (assigned course) or Admin submits proposed final grade for Admin approval.
// Never marks course Completed or issues certificate!
// -------------------------------------------------------------
router.post(
  "/courses/:courseId/students/:studentId/submit",
  async (req: Request, res: Response) => {
    try {
      const { courseId, studentId } = req.params;
      if (!isAdminUser(req) && !isTeacherUser(req)) {
        return res.status(403).json({
          success: false,
          error: { code: "FORBIDDEN", message: "Only instructors or administrators can submit final evaluations." },
        });
      }
      const access = await verifyCourseAccess(req.user!.id, req.user!.roleName, courseId);
      if (!access.exists) {
        return res.status(404).json({ success: false, error: { code: "COURSE_NOT_FOUND", message: "Course not found." } });
      }
      if (!access.allowed) {
        return res.status(403).json({
          success: false,
          error: { code: "FORBIDDEN", message: "You can only evaluate students in courses assigned to you." },
        });
      }

      const overview = await buildCourseEvaluationOverview(courseId, {
        studentIdFilter: studentId,
        viewerRole: isAdminUser(req) ? "admin" : "teacher",
      });
      const student = overview.students[0];
      if (!student) {
        return res.status(404).json({
          success: false,
          error: { code: "ENROLLMENT_NOT_FOUND", message: "Student is not actively enrolled in this course." },
        });
      }

      if (student.evaluation.status === "Approved") {
        return res.status(409).json({
          success: false,
          error: {
            code: "ALREADY_APPROVED",
            message: "This student's final evaluation has already been approved by an administrator and cannot be modified by an instructor.",
          },
        });
      }

      if (student.evaluation.status === "Pending Admin Approval") {
        return res.status(409).json({
          success: false,
          error: {
            code: "ALREADY_SUBMITTED",
            message: "A final evaluation proposal is already pending administrator approval. Wait for review or revision request.",
          },
        });
      }

      const rawProposed = req.body?.proposedScore;
      const proposedScore =
        rawProposed !== undefined && rawProposed !== null && rawProposed !== ""
          ? Number(rawProposed)
          : student.provisional.finalScore;

      if (proposedScore === null || !Number.isFinite(proposedScore) || proposedScore < 0 || proposedScore > 100) {
        return res.status(400).json({
          success: false,
          error: {
            code: "INVALID_SCORE",
            message:
              student.provisional.missingComponents.length > 0
                ? `Cannot calculate provisional score because data is missing for: ${student.provisional.missingComponents.join(", ")}. Enter an explicit proposed score (0–100) with an explanation.`
                : "Proposed final score must be a valid number between 0 and 100.",
          },
        });
      }

      const teacherNotes = String(req.body?.teacherNotes || "").trim().slice(0, 2000);
      const overrideReason = String(req.body?.overrideReason || "").trim().slice(0, 2000);

      const differsFromProvisional =
        student.provisional.finalScore === null ||
        Math.abs(round2(proposedScore) - round2(student.provisional.finalScore)) > 0.01;

      if (differsFromProvisional && !overrideReason) {
        return res.status(400).json({
          success: false,
          error: {
            code: "OVERRIDE_REASON_REQUIRED",
            message:
              student.provisional.finalScore === null
                ? "Because one or more evaluation components have missing data, an explanation is required to submit a manual proposed score."
                : `Your proposed score (${round2(proposedScore)}) differs from the calculated provisional score (${round2(student.provisional.finalScore)}). Please provide an explanation for administrator review.`,
          },
        });
      }

      const proposedGradeObj = resolveLetterGrade(round2(proposedScore), overview.config.gradeScale);
      const proposedGrade = proposedGradeObj?.letter || "F";
      const weightsSnapshot = JSON.stringify({
        examWeight: overview.config.examWeight,
        assignmentWeight: overview.config.assignmentWeight,
        attendanceWeight: overview.config.attendanceWeight,
        passingScore: overview.config.passingScore,
        certificateMinScore: overview.config.certificateMinScore,
      });
      const scaleSnapshot = JSON.stringify(overview.config.gradeScale);
      const nowSql = new Date().toISOString().replace("T", " ").slice(0, 19);

      const result = await withTransaction(async (exec) => {
        const [existing]: [any[], any] = await exec(
          `SELECT * FROM course_final_evaluations WHERE course_id = ? AND student_id = ? LIMIT 1 FOR UPDATE`,
          [courseId, studentId]
        );
        if (existing?.[0]?.status === "Approved") {
          throw Object.assign(
            new Error("This student's final evaluation has already been approved by an administrator and cannot be modified by an instructor."),
            { statusCode: 409, code: "ALREADY_APPROVED" }
          );
        }
        if (existing?.[0]?.status === "Pending Admin Approval") {
          throw Object.assign(
            new Error("A final evaluation proposal is already pending administrator approval. Wait for review or revision request."),
            { statusCode: 409, code: "ALREADY_SUBMITTED" }
          );
        }
        const previousStatus = existing?.[0]?.status || "Not Evaluated";
        const isResubmit = existing && existing.length > 0;
        const evalId = isResubmit
          ? String(existing[0].id)
          : `cfe-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`;
        const nextVersion = isResubmit ? Number(existing[0].version || 1) + 1 : 1;

        if (isResubmit) {
          await exec(
            `UPDATE course_final_evaluations
             SET enrollment_id = ?,
                 status = 'Pending Admin Approval',
                 provisional_exam_score = ?,
                 provisional_assignment_score = ?,
                 provisional_attendance_score = ?,
                 provisional_final_score = ?,
                 provisional_grade = ?,
                 weights_snapshot_json = ?,
                 grade_scale_snapshot_json = ?,
                 teacher_id = ?,
                 proposed_score = ?,
                 proposed_grade = ?,
                 teacher_notes = ?,
                 override_reason = ?,
                 submitted_at = ?,
                 version = ?
             WHERE id = ?`,
            [
              student.enrollmentId,
              student.provisional.examComponentScore,
              student.provisional.assignmentComponentScore,
              student.provisional.attendanceComponentScore,
              student.provisional.finalScore,
              student.provisional.letterGrade,
              weightsSnapshot,
              scaleSnapshot,
              req.user!.id,
              round2(proposedScore),
              proposedGrade,
              teacherNotes || null,
              overrideReason || null,
              nowSql,
              nextVersion,
              evalId,
            ]
          );
        } else {
          await exec(
            `INSERT INTO course_final_evaluations (
              id, enrollment_id, course_id, student_id, status,
              provisional_exam_score, provisional_assignment_score, provisional_attendance_score,
              provisional_final_score, provisional_grade,
              weights_snapshot_json, grade_scale_snapshot_json,
              teacher_id, proposed_score, proposed_grade, teacher_notes, override_reason,
              submitted_at, version
            ) VALUES (?, ?, ?, ?, 'Pending Admin Approval', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              evalId,
              student.enrollmentId,
              courseId,
              studentId,
              student.provisional.examComponentScore,
              student.provisional.assignmentComponentScore,
              student.provisional.attendanceComponentScore,
              student.provisional.finalScore,
              student.provisional.letterGrade,
              weightsSnapshot,
              scaleSnapshot,
              req.user!.id,
              round2(proposedScore),
              proposedGrade,
              teacherNotes || null,
              overrideReason || null,
              nowSql,
              1,
            ]
          );
        }

        await recordEvaluationHistory(exec, {
          evaluationId: evalId,
          courseId,
          studentId,
          action: isResubmit ? "teacher_resubmitted" : "teacher_submitted",
          actorId: req.user!.id,
          actorRole: req.user!.roleName,
          previousStatus,
          newStatus: "Pending Admin Approval",
          score: round2(proposedScore),
          grade: proposedGrade,
          provisionalScore: student.provisional.finalScore,
          notes: overrideReason || teacherNotes || null,
          snapshot: {
            provisional: student.provisional,
            weights: overview.config,
          },
        });

        await exec(
          `INSERT INTO activity_logs (user_id, action, details) VALUES (?, 'SubmitFinalEvaluation', ?)`,
          [
            req.user!.id,
            `Submitted final evaluation for ${student.studentName} in ${overview.course.title}: proposed=${round2(proposedScore)} (${proposedGrade})`,
          ]
        );

        // Notify admins
        const [admins]: [any[], any] = await exec(
          `SELECT u.id FROM users u INNER JOIN roles r ON u.role_id = r.id WHERE r.name = 'Administrator' AND u.deleted_at IS NULL`
        );
        for (const adm of admins || []) {
          await exec(
            `INSERT INTO notifications (user_id, recipient_id, type, title, message, link)
             VALUES (?, ?, 'Evaluation', ?, ?, '#academic')`,
            [
              adm.id,
              adm.id,
              `Final Evaluation Pending: ${overview.course.title}`,
              `${req.user!.name} submitted a proposed final score (${round2(proposedScore)} / ${proposedGrade}) for ${student.studentName}.`,
            ]
          );
        }

        return { evalId, status: "Pending Admin Approval", proposedScore: round2(proposedScore), proposedGrade };
      });

      return res.status(201).json({
        success: true,
        data: result,
        message: "Final grade proposal submitted and is now pending administrator approval.",
      });
    } catch (err: any) {
      console.error("[Submit Final Evaluation Error]:", err);
      return res.status(err.statusCode || 500).json({
        success: false,
        error: { code: err.code || "SERVER_ERROR", message: err.message || "Failed to submit final evaluation." },
      });
    }
  }
);

// -------------------------------------------------------------
// POST /api/evaluations/courses/:courseId/students/:studentId/review
// ADMINISTRATOR ONLY — approve, reject, request_revision, or correct_approved
// Uses database transaction for approval, completion, and certificate issuance.
// -------------------------------------------------------------
router.post(
  "/courses/:courseId/students/:studentId/review",
  requireRole("Administrator"),
  async (req: Request, res: Response) => {
    try {
      const { courseId, studentId } = req.params;
      const action = String(req.body?.action || "").trim();
      const adminNotes = String(req.body?.adminNotes || "").trim().slice(0, 2000);
      const issueCertificateIfEligible = req.body?.issueCertificate !== false;

      if (!["approve", "reject", "request_revision", "correct_approved"].includes(action)) {
        return res.status(400).json({
          success: false,
          error: {
            code: "INVALID_ACTION",
            message: "Action must be one of: approve, reject, request_revision, correct_approved.",
          },
        });
      }

      const overview = await buildCourseEvaluationOverview(courseId, {
        studentIdFilter: studentId,
        viewerRole: "admin",
      });
      const student = overview.students[0];
      if (!student) {
        return res.status(404).json({
          success: false,
          error: { code: "ENROLLMENT_NOT_FOUND", message: "Student enrollment not found in this course." },
        });
      }

      const nowSql = new Date().toISOString().replace("T", " ").slice(0, 19);
      const todayStr = new Date().toISOString().split("T")[0];

      // REJECT or REQUEST REVISION
      if (action === "reject" || action === "request_revision") {
        if (!adminNotes) {
          return res.status(400).json({
            success: false,
            error: {
              code: "NOTES_REQUIRED",
              message:
                action === "reject"
                  ? "Please provide a reason for rejecting this evaluation."
                  : "Please explain what revisions are needed from the instructor.",
            },
          });
        }
        if (student.evaluation.status === "Approved") {
          return res.status(409).json({
            success: false,
            error: {
              code: "ALREADY_APPROVED",
              message: "Cannot reject or request revision on an already approved evaluation. Use the correction workflow instead.",
            },
          });
        }

        const newStatus = action === "reject" ? "Rejected" : "Revision Requested";
        await withTransaction(async (exec) => {
          const [existing]: [any[], any] = await exec(
            `SELECT * FROM course_final_evaluations WHERE course_id = ? AND student_id = ? LIMIT 1 FOR UPDATE`,
            [courseId, studentId]
          );
          if (existing?.[0]?.status === "Approved") {
            throw Object.assign(
              new Error("Cannot reject or request revision on an already approved evaluation. Use the correction workflow instead."),
              { statusCode: 409, code: "ALREADY_APPROVED" }
            );
          }
          const prevStatus = existing?.[0]?.status || "Not Evaluated";
          const evalId = existing?.[0]?.id || `cfe-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`;

          if (existing && existing.length > 0) {
            await exec(
              `UPDATE course_final_evaluations
               SET status = ?, admin_id = ?, admin_notes = ?, reviewed_at = ?
               WHERE id = ?`,
              [newStatus, req.user!.id, adminNotes, nowSql, evalId]
            );
          } else {
            await exec(
              `INSERT INTO course_final_evaluations (
                id, enrollment_id, course_id, student_id, status,
                admin_id, admin_notes, reviewed_at, version
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)`,
              [evalId, student.enrollmentId, courseId, studentId, newStatus, req.user!.id, adminNotes, nowSql]
            );
          }

          await recordEvaluationHistory(exec, {
            evaluationId: evalId,
            courseId,
            studentId,
            action: action === "reject" ? "admin_rejected" : "admin_revision_requested",
            actorId: req.user!.id,
            actorRole: req.user!.roleName,
            previousStatus: prevStatus,
            newStatus,
            score: student.evaluation.proposedScore,
            grade: student.evaluation.proposedGrade,
            provisionalScore: student.provisional.finalScore,
            notes: adminNotes,
          });

          const notifyTeacherId = student.evaluation.teacherId || overview.course.teacherId;
          if (notifyTeacherId) {
            await exec(
              `INSERT INTO notifications (user_id, recipient_id, type, title, message, link)
               VALUES (?, ?, 'Evaluation', ?, ?, '#courses')`,
              [
                notifyTeacherId,
                notifyTeacherId,
                `${newStatus}: ${overview.course.title}`,
                `Administrator ${newStatus === "Rejected" ? "rejected" : "requested revision for"} ${student.studentName}'s final evaluation: ${adminNotes}`,
              ]
            );
          }
        });

        return res.json({
          success: true,
          data: { status: newStatus },
          message:
            action === "reject"
              ? "Instructor evaluation rejected."
              : "Revision requested from instructor.",
        });
      }

      // APPROVE (triggers course completion + certificate issuance transactionally)
      if (action === "approve") {
        if (student.evaluation.status === "Approved" && student.enrollmentStatus === "Completed") {
          return res.status(409).json({
            success: false,
            error: {
              code: "ALREADY_APPROVED",
              message: "This evaluation has already been approved and the course is marked completed.",
            },
          });
        }

        // Validate required academic data unless Admin explicitly enabled override
        if (
          student.provisional.missingComponents.length > 0 &&
          !overview.config.allowMissingComponentOverride
        ) {
          return res.status(400).json({
            success: false,
            error: {
              code: "MISSING_ACADEMIC_DATA",
              message: `Cannot approve final score because required data is missing for: ${student.provisional.missingComponents.join(", ")}. Complete the missing records or enable "Allow missing component override" in Course Evaluation Settings.`,
            },
          });
        }

        const candidateScore =
          req.body?.approvedScore !== undefined && req.body?.approvedScore !== null && req.body?.approvedScore !== ""
            ? Number(req.body.approvedScore)
            : student.evaluation.proposedScore !== null
              ? student.evaluation.proposedScore
              : student.provisional.finalScore;

        if (candidateScore === null || !Number.isFinite(candidateScore) || candidateScore < 0 || candidateScore > 100) {
          return res.status(400).json({
            success: false,
            error: { code: "INVALID_SCORE", message: "Approved final score must be between 0 and 100." },
          });
        }

        const finalScore = round2(candidateScore);
        const gradeObj = resolveLetterGrade(finalScore, overview.config.gradeScale);
        const finalLetterGrade = gradeObj?.letter || "F";
        const finalGpa = gradeObj?.gpa ?? 0;

        const weightsSnapshot = JSON.stringify({
          examWeight: overview.config.examWeight,
          assignmentWeight: overview.config.assignmentWeight,
          attendanceWeight: overview.config.attendanceWeight,
          passingScore: overview.config.passingScore,
          certificateMinScore: overview.config.certificateMinScore,
        });
        const scaleSnapshot = JSON.stringify(overview.config.gradeScale);

        const txResult = await withTransaction(async (exec) => {
          const [existing]: [any[], any] = await exec(
            `SELECT * FROM course_final_evaluations WHERE course_id = ? AND student_id = ? LIMIT 1 FOR UPDATE`,
            [courseId, studentId]
          );
          const [enrollmentRows]: [any[], any] = await exec(
            `SELECT id, status FROM enrollments WHERE course_id = ? AND student_id = ? LIMIT 1 FOR UPDATE`,
            [courseId, studentId]
          );
          if (!enrollmentRows || enrollmentRows.length === 0) {
            throw Object.assign(
              new Error("Student enrollment not found in this course."),
              { statusCode: 404, code: "ENROLLMENT_NOT_FOUND" }
            );
          }
          if (
            existing?.[0]?.status === "Approved" &&
            enrollmentRows[0].status === "Completed"
          ) {
            throw Object.assign(
              new Error("This evaluation has already been approved and the course is marked completed."),
              { statusCode: 409, code: "ALREADY_APPROVED" }
            );
          }
          const prevStatus = existing?.[0]?.status || "Not Evaluated";
          const evalId = existing?.[0]?.id || `cfe-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`;
          const nextVersion = existing && existing.length > 0 ? Number(existing[0].version || 1) + 1 : 1;

          if (existing && existing.length > 0) {
            await exec(
              `UPDATE course_final_evaluations
               SET enrollment_id = ?,
                   status = 'Approved',
                   provisional_exam_score = COALESCE(provisional_exam_score, ?),
                   provisional_assignment_score = COALESCE(provisional_assignment_score, ?),
                   provisional_attendance_score = COALESCE(provisional_attendance_score, ?),
                   provisional_final_score = COALESCE(provisional_final_score, ?),
                   provisional_grade = COALESCE(provisional_grade, ?),
                   weights_snapshot_json = ?,
                   grade_scale_snapshot_json = ?,
                   approved_score = ?,
                   approved_grade = ?,
                   approved_gpa = ?,
                   admin_id = ?,
                   admin_notes = ?,
                   reviewed_at = ?,
                   approved_at = ?,
                   completed_at = ?,
                   version = ?
               WHERE id = ?`,
              [
                student.enrollmentId,
                student.provisional.examComponentScore,
                student.provisional.assignmentComponentScore,
                student.provisional.attendanceComponentScore,
                student.provisional.finalScore,
                student.provisional.letterGrade,
                weightsSnapshot,
                scaleSnapshot,
                finalScore,
                finalLetterGrade,
                finalGpa,
                req.user!.id,
                adminNotes || null,
                nowSql,
                nowSql,
                nowSql,
                nextVersion,
                evalId,
              ]
            );
          } else {
            await exec(
              `INSERT INTO course_final_evaluations (
                id, enrollment_id, course_id, student_id, status,
                provisional_exam_score, provisional_assignment_score, provisional_attendance_score,
                provisional_final_score, provisional_grade,
                weights_snapshot_json, grade_scale_snapshot_json,
                approved_score, approved_grade, approved_gpa,
                admin_id, admin_notes, reviewed_at, approved_at, completed_at, version
              ) VALUES (?, ?, ?, ?, 'Approved', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
              [
                evalId,
                student.enrollmentId,
                courseId,
                studentId,
                student.provisional.examComponentScore,
                student.provisional.assignmentComponentScore,
                student.provisional.attendanceComponentScore,
                student.provisional.finalScore,
                student.provisional.letterGrade,
                weightsSnapshot,
                scaleSnapshot,
                finalScore,
                finalLetterGrade,
                finalGpa,
                req.user!.id,
                adminNotes || null,
                nowSql,
                nowSql,
                nowSql,
              ]
            );
          }

          // Mark enrollment as Completed authoritatively
          await exec(
            `UPDATE enrollments
             SET status = 'Completed',
                 progress = 100,
                 avg_grade = ?,
                 final_letter_grade = ?,
                 completed_at = ?,
                 attendance_percentage = ?
             WHERE course_id = ? AND student_id = ?`,
            [
              finalScore,
              finalLetterGrade,
              nowSql,
              student.attendance.percentage ?? 0,
              courseId,
              studentId,
            ]
          );

          await recordEvaluationHistory(exec, {
            evaluationId: evalId,
            courseId,
            studentId,
            action: "admin_approved",
            actorId: req.user!.id,
            actorRole: req.user!.roleName,
            previousStatus: prevStatus,
            newStatus: "Approved",
            score: finalScore,
            grade: finalLetterGrade,
            provisionalScore: student.provisional.finalScore,
            notes: adminNotes || "Final evaluation approved and course completed.",
            snapshot: {
              provisional: student.provisional,
              weights: overview.config,
              proposedScore: student.evaluation.proposedScore,
            },
          });

          let certificateResult: any = null;
          const eligibleForCert = finalScore >= overview.config.certificateMinScore;
          if (issueCertificateIfEligible && eligibleForCert) {
            certificateResult = await issueCertificateTransactional(exec, {
              studentId,
              studentName: student.studentName,
              courseId,
              courseTitle: overview.course.title,
              enrollmentId: student.enrollmentId,
              evaluationId: evalId,
              approvedBy: req.user!.id,
              finalScore,
              finalLetterGrade,
              gpa: finalGpa,
              completionDate: todayStr,
            });
            await exec(
              `UPDATE course_final_evaluations SET certificate_id = ? WHERE id = ?`,
              [certificateResult.id, evalId]
            );
            if (!certificateResult.alreadyIssued) {
              await recordEvaluationHistory(exec, {
                evaluationId: evalId,
                courseId,
                studentId,
                action: "certificate_issued",
                actorId: req.user!.id,
                actorRole: req.user!.roleName,
                previousStatus: "Approved",
                newStatus: "Approved",
                score: finalScore,
                grade: finalLetterGrade,
                notes: `Certificate ${certificateResult.certificateNumber} issued automatically upon approval.`,
              });
            }
          }

          await exec(
            `INSERT INTO notifications (user_id, recipient_id, type, title, message, link)
             VALUES (?, ?, 'Certificate', ?, ?, '#dashboard')`,
            [
              studentId,
              studentId,
              `Course Completed: ${overview.course.title}`,
              certificateResult
                ? `Congratulations! Your final score of ${finalScore}% (${finalLetterGrade}) has been approved and certificate ${certificateResult.certificateNumber} has been issued.`
                : `Your final score of ${finalScore}% (${finalLetterGrade}) for ${overview.course.title} has been approved and your course is marked Completed.`,
            ]
          );

          await exec(
            `INSERT INTO activity_logs (user_id, action, details) VALUES (?, 'ApproveFinalEvaluation', ?)`,
            [
              req.user!.id,
              `Approved final score ${finalScore} (${finalLetterGrade}) for ${student.studentName} in ${overview.course.title}. Certificate: ${certificateResult ? certificateResult.certificateNumber : "not issued"}`,
            ]
          );

          return {
            evaluationId: evalId,
            status: "Approved",
            enrollmentStatus: "Completed",
            displayStatus: "Completed",
            approvedScore: finalScore,
            approvedGrade: finalLetterGrade,
            approvedGpa: finalGpa,
            adminNotes: adminNotes || null,
            reviewedAt: nowSql,
            approvedAt: nowSql,
            completedAt: todayStr,
            version: nextVersion,
            eligibleForCertificate: eligibleForCert,
            certificate: certificateResult,
          };
        });

        return res.json({
          success: true,
          data: txResult,
          message: txResult.certificate
            ? `Final score approved, course marked Completed, and certificate ${txResult.certificate.certificateNumber} issued.`
            : "Final score approved and course marked Completed.",
        });
      }

      // SAFE POST-APPROVAL CORRECTION WORKFLOW (preserves history & does NOT silently overwrite issued certificates)
      if (action === "correct_approved") {
        if (!adminNotes) {
          return res.status(400).json({
            success: false,
            error: {
              code: "REASON_REQUIRED",
              message: "A detailed justification is required to correct an already-approved final score.",
            },
          });
        }
        const newScoreRaw = Number(req.body?.approvedScore);
        if (!Number.isFinite(newScoreRaw) || newScoreRaw < 0 || newScoreRaw > 100) {
          return res.status(400).json({
            success: false,
            error: { code: "INVALID_SCORE", message: "Corrected final score must be between 0 and 100." },
          });
        }
        const newScore = round2(newScoreRaw);
        const gradeObj = resolveLetterGrade(newScore, overview.config.gradeScale);
        const newGrade = gradeObj?.letter || "F";
        const newGpa = gradeObj?.gpa ?? 0;

        await withTransaction(async (exec) => {
          const [existing]: [any[], any] = await exec(
            `SELECT * FROM course_final_evaluations WHERE course_id = ? AND student_id = ? LIMIT 1 FOR UPDATE`,
            [courseId, studentId]
          );
          if (!existing || existing.length === 0 || existing[0].status !== "Approved") {
            throw Object.assign(new Error("No approved evaluation exists to correct."), {
              statusCode: 400,
              code: "NOT_APPROVED",
            });
          }
          const evalRow = existing[0];
          const nextVersion = Number(evalRow.version || 1) + 1;

          await exec(
            `UPDATE course_final_evaluations
             SET approved_score = ?, approved_grade = ?, approved_gpa = ?,
                 admin_id = ?, admin_notes = ?, reviewed_at = ?, version = ?
             WHERE id = ?`,
            [newScore, newGrade, newGpa, req.user!.id, adminNotes, nowSql, nextVersion, evalRow.id]
          );

          await exec(
            `UPDATE enrollments SET avg_grade = ?, final_letter_grade = ? WHERE course_id = ? AND student_id = ?`,
            [newScore, newGrade, courseId, studentId]
          );

          await recordEvaluationHistory(exec, {
            evaluationId: String(evalRow.id),
            courseId,
            studentId,
            action: "admin_score_corrected",
            actorId: req.user!.id,
            actorRole: req.user!.roleName,
            previousStatus: "Approved",
            newStatus: "Approved",
            score: newScore,
            grade: newGrade,
            provisionalScore: student.provisional.finalScore,
            notes: `Correction (v${nextVersion}): previous approved score=${evalRow.approved_score} (${evalRow.approved_grade}). Reason: ${adminNotes}`,
            snapshot: {
              previousApprovedScore: evalRow.approved_score,
              previousApprovedGrade: evalRow.approved_grade,
              certificateUnchanged: Boolean(student.certificate),
            },
          });

          await exec(
            `INSERT INTO activity_logs (user_id, action, details) VALUES (?, 'CorrectApprovedScore', ?)`,
            [
              req.user!.id,
              `Corrected approved score for ${student.studentName} in ${overview.course.title}: ${evalRow.approved_score} -> ${newScore} (${newGrade}). Reason: ${adminNotes}`,
            ]
          );
        });

        return res.json({
          success: true,
          data: {
            approvedScore: newScore,
            approvedGrade: newGrade,
            approvedGpa: newGpa,
            certificatePreserved: Boolean(student.certificate),
          },
          message: student.certificate
            ? "Approved score corrected and audit history recorded. The previously issued certificate was preserved and not silently overwritten."
            : "Approved score corrected and audit history recorded.",
        });
      }

      return res.status(400).json({ success: false, error: { code: "UNHANDLED_ACTION", message: "Unsupported action." } });
    } catch (err: any) {
      console.error("[Review Final Evaluation Error]:", err);
      return res.status(err.statusCode || 500).json({
        success: false,
        error: { code: err.code || "SERVER_ERROR", message: err.message || "Failed to review evaluation." },
      });
    }
  }
);

// -------------------------------------------------------------
// POST /api/evaluations/courses/:courseId/students/:studentId/issue-certificate
// ADMINISTRATOR ONLY — idempotent issuance after approval & completion
// -------------------------------------------------------------
router.post(
  "/courses/:courseId/students/:studentId/issue-certificate",
  requireRole("Administrator"),
  async (req: Request, res: Response) => {
    try {
      const { courseId, studentId } = req.params;
      const overview = await buildCourseEvaluationOverview(courseId, {
        studentIdFilter: studentId,
        viewerRole: "admin",
      });
      const student = overview.students[0];
      if (!student) {
        return res.status(404).json({
          success: false,
          error: { code: "ENROLLMENT_NOT_FOUND", message: "Student enrollment not found." },
        });
      }
      if (student.enrollmentStatus !== "Completed" || student.evaluation.status !== "Approved") {
        return res.status(400).json({
          success: false,
          error: {
            code: "NOT_APPROVED",
            message: "Certificates can only be issued after administrator approval and course completion.",
          },
        });
      }
      const approvedScore = student.evaluation.approvedScore;
      if (approvedScore === null || approvedScore < overview.config.certificateMinScore) {
        return res.status(400).json({
          success: false,
          error: {
            code: "BELOW_CERTIFICATE_THRESHOLD",
            message: `Approved final score (${approvedScore ?? "N/A"}) must be at least ${overview.config.certificateMinScore}% to issue a certificate.`,
          },
        });
      }

      const cert = await withTransaction(async (exec) => {
        const gradeObj = resolveLetterGrade(approvedScore, overview.config.gradeScale);
        const issued = await issueCertificateTransactional(exec, {
          studentId,
          studentName: student.studentName,
          courseId,
          courseTitle: overview.course.title,
          enrollmentId: student.enrollmentId,
          evaluationId: student.evaluation.id,
          approvedBy: req.user!.id,
          finalScore: approvedScore,
          finalLetterGrade: student.evaluation.approvedGrade || gradeObj?.letter || "A",
          gpa: student.evaluation.approvedGpa ?? gradeObj?.gpa ?? 0,
          completionDate: student.completedAt || new Date().toISOString().split("T")[0],
        });

        if (student.evaluation.id && !issued.alreadyIssued) {
          await exec(
            `UPDATE course_final_evaluations SET certificate_id = ? WHERE id = ?`,
            [issued.id, student.evaluation.id]
          );
          await recordEvaluationHistory(exec, {
            evaluationId: student.evaluation.id,
            courseId,
            studentId,
            action: "certificate_issued",
            actorId: req.user!.id,
            actorRole: req.user!.roleName,
            previousStatus: "Approved",
            newStatus: "Approved",
            score: approvedScore,
            grade: student.evaluation.approvedGrade,
            notes: `Certificate ${issued.certificateNumber} issued manually by administrator.`,
          });
        }

        return issued;
      });

      if (cert.alreadyIssued) {
        return res.status(409).json({
          success: false,
          error: {
            code: "DUPLICATE_CERTIFICATE",
            message: `A certificate (${cert.certificateNumber}) has already been issued for this student and course.`,
          },
          data: cert,
        });
      }

      return res.status(201).json({
        success: true,
        data: cert,
        message: `Certificate ${cert.certificateNumber} issued successfully.`,
      });
    } catch (err: any) {
      console.error("[Manual Issue Certificate Error]:", err);
      return res.status(500).json({
        success: false,
        error: { code: "SERVER_ERROR", message: err.message || "Failed to issue certificate." },
      });
    }
  }
);

export default router;
