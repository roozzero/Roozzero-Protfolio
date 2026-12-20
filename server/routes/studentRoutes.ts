import { Router, Request, Response } from "express";
import crypto from "crypto";
import path from "path";
import { query, getDbPool } from "../db/pool";
import { requireAuth, requireRole } from "../middleware/auth";
import { uploadSubmission, uploadProfile, uploadTicketAttachment, handleUpload, cleanupUploadedFiles, formatBytesLabel } from "../middleware/upload";
import { evaluateSessionAvailability } from "../utils/sessionWindow";
import { formatDateOnly } from "../utils/dateUtils";
import { repairMojibakeFilename, classifyResourceFileType } from "../utils/filenameUtils";
import {
  buildAttemptOrder,
  dbDateTimeToIso,
  evaluateAttemptSubmission,
  expireAttemptIfTimedOut,
  formatExamRowBase,
  getAttemptDetail,
  getExamWithQuestions,
  parseJsonSafe,
  sanitizeExamForStudent,
  toSqlDateTime,
} from "../utils/examEngine";

const router = Router();

// Require authenticated Student/User (or Admin) for student portal endpoints
router.use(requireAuth, requireRole("Student", "Administrator", "User"));

// -------------------------------------------------------------
// GET /api/student/profile
// -------------------------------------------------------------
router.get("/profile", async (req: Request, res: Response) => {
  try {
    const studentId = req.user!.id;
    const [rows]: [any[], any] = await query("SELECT id, name, username, email, phone, bio, avatar_url, title_prefix, specialization FROM users WHERE id = ?", [studentId]);
    if (rows.length === 0) {
      return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Student profile not found." } });
    }
    return res.json({ success: true, data: rows[0] });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// -------------------------------------------------------------
// PUT /api/student/profile
// -------------------------------------------------------------
router.put("/profile", async (req: Request, res: Response) => {
  try {
    const studentId = req.user!.id;
    const { name, firstName, lastName, username, email, phone, bio, specialization, avatarUrl } = req.body;

    // Determine target full name if firstName/lastName provided
    const resolvedName = name || (firstName && lastName ? `${firstName} ${lastName}`.trim() : (firstName || lastName || undefined));

    // Check unique username if provided
    if (username) {
      const [existingUsername]: [any[], any] = await query(
        "SELECT id FROM users WHERE username = ? AND id != ? AND deleted_at IS NULL",
        [username, studentId]
      );
      if (existingUsername.length > 0) {
        return res.status(409).json({ success: false, error: { code: "USERNAME_TAKEN", message: "Username is already in use." } });
      }
    }

    // Check unique email if provided
    if (email) {
      const [existingEmail]: [any[], any] = await query(
        "SELECT id FROM users WHERE email = ? AND id != ? AND deleted_at IS NULL",
        [email, studentId]
      );
      if (existingEmail.length > 0) {
        return res.status(409).json({ success: false, error: { code: "EMAIL_TAKEN", message: "Email is already in use." } });
      }
    }

    const shouldUpdateAvatar = avatarUrl !== undefined;
    const finalAvatar = avatarUrl ? avatarUrl : null;

    await query(
      `UPDATE users
       SET name = COALESCE(?, name),
           username = COALESCE(?, username),
           email = COALESCE(?, email),
           phone = COALESCE(?, phone),
           bio = COALESCE(?, bio),
           specialization = COALESCE(?, specialization),
           avatar_url = CASE WHEN ? = 1 THEN ? ELSE avatar_url END
       WHERE id = ?`,
      [
        resolvedName || null,
        username || null,
        email || null,
        phone || null,
        bio || null,
        specialization || null,
        shouldUpdateAvatar ? 1 : 0,
        finalAvatar,
        studentId
      ]
    );

    const [updated]: [any[], any] = await query("SELECT id, name, username, email, phone, bio, avatar_url, specialization FROM users WHERE id = ?", [studentId]);
    return res.json({ success: true, data: updated[0] });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// -------------------------------------------------------------
// POST /api/student/profile/avatar
// -------------------------------------------------------------
router.post("/profile/avatar", uploadProfile.single("avatar"), async (req: Request, res: Response) => {
  try {
    const file = req.file;
    if (!file) {
      return res.status(400).json({ success: false, error: { code: "NO_FILE", message: "No profile image provided." } });
    }
    const studentId = req.user!.id;
    const avatarUrl = `/uploads/profiles/${file.filename}`;
    await query("UPDATE users SET avatar_url = ? WHERE id = ?", [avatarUrl, studentId]);

    return res.json({
      success: true,
      data: {
        avatarUrl,
        message: "Profile image uploaded successfully."
      }
    });
  } catch (err: any) {
    console.error("[Avatar Upload Error]:", err);
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// -------------------------------------------------------------
// DELETE /api/student/profile/avatar
// -------------------------------------------------------------
router.delete("/profile/avatar", async (req: Request, res: Response) => {
  try {
    const studentId = req.user!.id;
    await query("UPDATE users SET avatar_url = NULL WHERE id = ?", [studentId]);
    return res.json({ success: true, message: "Profile image removed successfully." });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// Helper to normalize syllabus modules from syllabus_json and/or lessons table
function buildCourseSyllabus(rawSyllabusJson: any, courseLessons: any[]): any[] {
  let parsedSyllabus: any[] = [];
  if (rawSyllabusJson) {
    try {
      const parsed = typeof rawSyllabusJson === "string" ? JSON.parse(rawSyllabusJson) : rawSyllabusJson;
      if (Array.isArray(parsed)) {
        parsedSyllabus = parsed
          .filter((item: any) => item && (item.title || typeof item === "string"))
          .map((item: any, idx: number) => {
            if (typeof item === "string") {
              return {
                id: `mod-${idx + 1}`,
                moduleNumber: idx + 1,
                title: item,
                duration: "",
                description: "",
                lessonsCount: 1,
                topics: []
              };
            }
            return {
              id: String(item.id || `mod-${idx + 1}`),
              moduleNumber: item.moduleNumber || idx + 1,
              title: String(item.title || `Module ${idx + 1}`),
              duration: item.duration ? String(item.duration) : "",
              description: item.description ? String(item.description) : "",
              lessonsCount: Number(item.lessonsCount) || (Array.isArray(item.topics) ? item.topics.length : 0),
              topics: Array.isArray(item.topics) ? item.topics.map(String) : []
            };
          });
      }
    } catch {
      parsedSyllabus = [];
    }
  }

  if (parsedSyllabus.length > 0) {
    return parsedSyllabus;
  }

  if (Array.isArray(courseLessons) && courseLessons.length > 0) {
    return courseLessons.map((l: any, idx: number) => ({
      id: String(l.id || `les-${idx + 1}`),
      moduleNumber: l.lesson_order || l.order_num || idx + 1,
      title: String(l.title || `Lesson ${idx + 1}`),
      duration: l.duration ? String(l.duration) : "",
      description: l.description ? String(l.description) : "",
      lessonsCount: 1,
      topics: []
    }));
  }

  return [];
}

// -------------------------------------------------------------
// GET /api/student/courses
// -------------------------------------------------------------
router.get("/courses", async (req: Request, res: Response) => {
  try {
    const studentId = req.user!.id;
    const [rows]: [any[], any] = await query(`
      SELECT c.id, c.title, c.code, c.description, c.short_description, c.syllabus_json,
             c.image, c.price, c.sessions_count, c.start_date, c.end_date, c.status as course_status,
             c.category_id, COALESCE(cat.name, 'Computer Science') as category_name,
             e.id as enrollment_id, e.status as enrollment_status, e.progress, e.attendance_percentage, e.avg_grade,
             e.final_letter_grade, e.completed_at as enrollment_completed_at,
             e.failed_at as enrollment_failed_at,
             e.failure_reason as enrollment_failure_reason,
             e.failure_reason_visible as enrollment_failure_reason_visible,
             e.joined_date, e.notes as enrollment_notes, e.rejection_reason, e.reviewed_at,
             u.name as teacher_name, u.email as teacher_email
      FROM enrollments e
      INNER JOIN courses c ON e.course_id = c.id
      LEFT JOIN users u ON c.teacher_id = u.id
      LEFT JOIN course_categories cat ON c.category_id = cat.id
      WHERE e.student_id = ? AND c.deleted_at IS NULL
      ORDER BY e.joined_date DESC
    `, [studentId]);

    // Strictly separate enrolled/finalized courses (Active / Completed / failed) from Pending / Rejected requests
    const approvedRows = rows.filter((r: any) =>
      ["active", "completed", "failed"].includes(String(r.enrollment_status || "").toLowerCase())
    );
    const requestRows = rows.filter((r: any) =>
      ["pending", "rejected"].includes(String(r.enrollment_status || "").toLowerCase())
    );

    const courseIds = approvedRows.map((r: any) => r.id);
    const lessonsByCourse: Record<string, any[]> = {};
    const sessionsByCourse: Record<string, any[]> = {};
    const attendanceByCourse: Record<string, string[]> = {};

    if (courseIds.length > 0) {
      const placeholders = courseIds.map(() => "?").join(",");
      try {
        const [lessonRows]: [any[], any] = await query(
          `SELECT id, course_id, title, description, duration, lesson_order
           FROM lessons
           WHERE course_id IN (${placeholders})
           ORDER BY lesson_order ASC, created_at ASC`,
          courseIds
        );
        for (const l of lessonRows) {
          const cid = String(l.course_id);
          if (!lessonsByCourse[cid]) lessonsByCourse[cid] = [];
          lessonsByCourse[cid].push(l);
        }
      } catch {
        // Ignore if lessons query fails
      }

      try {
        const [sessionRows]: [any[], any] = await query(
          `SELECT id, course_id, title, date, time, duration, timezone, status, link
           FROM sessions
           WHERE course_id IN (${placeholders}) AND deleted_at IS NULL
           ORDER BY date ASC, time ASC`,
          courseIds
        );
        for (const s of sessionRows) {
          const cid = String(s.course_id);
          if (!sessionsByCourse[cid]) sessionsByCourse[cid] = [];
          sessionsByCourse[cid].push(s);
        }
      } catch {
        // Ignore if sessions query fails
      }

      try {
        const [attRows]: [any[], any] = await query(
          `SELECT s.course_id, att.status
           FROM session_attendance att
           INNER JOIN sessions s ON att.session_id = s.id
           WHERE att.student_id = ? AND s.course_id IN (${placeholders}) AND s.deleted_at IS NULL`,
          [studentId, ...courseIds]
        );
        for (const att of attRows) {
          const cid = String(att.course_id);
          if (!attendanceByCourse[cid]) attendanceByCourse[cid] = [];
          if (att.status && att.status !== "Pending") {
            attendanceByCourse[cid].push(String(att.status));
          }
        }
      } catch {
        // Ignore if session_attendance query fails
      }
    }

    const enriched = approvedRows.map((r: any) => {
      const cid = String(r.id);
      const courseLessons = lessonsByCourse[cid] || [];
      const courseSessions = sessionsByCourse[cid] || [];
      const courseAttendance = attendanceByCourse[cid] || [];
      const syllabus = buildCourseSyllabus(r.syllabus_json, courseLessons);

      const upcomingSession = courseSessions.find(
        (s: any) => s.status !== "Held" && s.status !== "Completed" && s.status !== "Cancelled"
      );
      const completedSessionsCount = courseSessions.filter(
        (s: any) => s.status === "Held" || s.status === "Completed"
      ).length;

      let calculatedAttendance = 0;
      if (courseAttendance.length > 0) {
        const attendedCount = courseAttendance.filter(
          (st) => st === "Present" || st === "Late" || st === "Excused"
        ).length;
        calculatedAttendance = Math.round((attendedCount / courseAttendance.length) * 100);
      }

      const isFailed = String(r.enrollment_status || "").toLowerCase() === "failed";
      const failureVisible = Boolean(r.enrollment_failure_reason_visible);
      const { enrollment_failure_reason, enrollment_notes, ...safeRow } = r;

      return {
        ...safeRow,
        attendance_percentage: calculatedAttendance,
        description: r.description || "",
        shortDescription: r.short_description || "",
        categoryName: r.category_name || "Computer Science",
        startDate: r.start_date || null,
        endDate: r.end_date || null,
        finalLetterGrade: r.final_letter_grade || null,
        failedAt: isFailed && r.enrollment_failed_at ? String(r.enrollment_failed_at) : null,
        failureReasonVisible: isFailed ? failureVisible : false,
        failureReason: isFailed && failureVisible ? enrollment_failure_reason || null : null,
        syllabus,
        lessons: courseLessons,
        completed_sessions_count: completedSessionsCount,
        next_session: upcomingSession
          ? `${upcomingSession.date}${upcomingSession.time ? ` • ${upcomingSession.time}` : ""} — ${upcomingSession.title}`
          : null
      };
    });

    const enrollmentRequests = requestRows.map((r: any) => ({
      enrollmentId: r.enrollment_id,
      courseId: r.id,
      title: r.title,
      code: r.code || "",
      thumbnail: r.image || "",
      categoryName: r.category_name || "Computer Science",
      instructor: r.teacher_name || "Course Instructor",
      status: r.enrollment_status,
      requestedAt: r.joined_date
        ? (r.joined_date instanceof Date ? r.joined_date.toISOString().split("T")[0] : String(r.joined_date).split("T")[0])
        : "",
      rejectionReason: r.rejection_reason || null,
      reviewedAt: r.reviewed_at || null
    }));

    return res.json({ success: true, data: enriched, enrollmentRequests });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// -------------------------------------------------------------
// GET /api/student/courses/:id (Authorized enrolled course detail)
// -------------------------------------------------------------
router.get("/courses/:id", async (req: Request, res: Response) => {
  try {
    const studentId = req.user!.id;
    const courseId = req.params.id;
    const isAdmin = req.user!.roleName === "Administrator";

    const [rows]: [any[], any] = await query(`
      SELECT c.id, c.title, c.code, c.description, c.short_description, c.syllabus_json,
             c.image, c.price, c.sessions_count, c.start_date, c.end_date, c.status as course_status,
             c.category_id, COALESCE(cat.name, 'Computer Science') as category_name,
             e.status as enrollment_status, e.progress, e.attendance_percentage, e.avg_grade,
             e.final_letter_grade, e.completed_at as enrollment_completed_at,
             e.failed_at as enrollment_failed_at,
             e.failure_reason as enrollment_failure_reason,
             e.failure_reason_visible as enrollment_failure_reason_visible,
             e.joined_date,
             u.name as teacher_name, u.email as teacher_email
      FROM courses c
      LEFT JOIN enrollments e ON e.course_id = c.id AND e.student_id = ?
      LEFT JOIN users u ON c.teacher_id = u.id
      LEFT JOIN course_categories cat ON c.category_id = cat.id
      WHERE c.id = ? AND c.deleted_at IS NULL
    `, [studentId, courseId]);

    if (rows.length === 0) {
      return res.status(404).json({
        success: false,
        error: { code: "NOT_FOUND", message: "Course not found." }
      });
    }

    const courseRow = rows[0];
    const enrollmentStatus = String(courseRow.enrollment_status || "");
    if (!isAdmin && !["active", "completed", "failed"].includes(enrollmentStatus.toLowerCase())) {
      const msg =
        enrollmentStatus === "Pending"
          ? "Your enrollment request is pending Administrator approval. Course content will unlock once approved."
          : enrollmentStatus === "Rejected"
            ? "Your enrollment request for this course was not approved."
            : "You must have an approved enrollment in this course to access its syllabus and curriculum.";
      return res.status(403).json({
        success: false,
        error: { code: "ENROLLMENT_NOT_APPROVED", message: msg }
      });
    }

    const [lessonRows]: [any[], any] = await query(
      `SELECT id, course_id, title, description, duration, lesson_order
       FROM lessons
       WHERE course_id = ?
       ORDER BY lesson_order ASC, created_at ASC`,
      [courseId]
    );

    let calculatedAttendance = 0;
    try {
      const [attRows]: [any[], any] = await query(
        `SELECT att.status
         FROM session_attendance att
         INNER JOIN sessions s ON att.session_id = s.id
         WHERE att.student_id = ? AND s.course_id = ? AND s.deleted_at IS NULL`,
        [studentId, courseId]
      );
      const recordedStatuses = attRows
        .map((a: any) => String(a.status || ""))
        .filter((st: string) => st && st !== "Pending");
      if (recordedStatuses.length > 0) {
        const attendedCount = recordedStatuses.filter(
          (st: string) => st === "Present" || st === "Late" || st === "Excused"
        ).length;
        calculatedAttendance = Math.round((attendedCount / recordedStatuses.length) * 100);
      }
    } catch {
      calculatedAttendance = 0;
    }

    const syllabus = buildCourseSyllabus(courseRow.syllabus_json, lessonRows);

    const isFailedDetail = enrollmentStatus.toLowerCase() === "failed";
    const failureVisibleDetail = Boolean(courseRow.enrollment_failure_reason_visible);
    const { enrollment_failure_reason: rawFailReason, ...safeCourseRow } = courseRow;

    return res.json({
      success: true,
      data: {
        ...safeCourseRow,
        attendance_percentage: calculatedAttendance,
        description: courseRow.description || "",
        shortDescription: courseRow.short_description || "",
        categoryName: courseRow.category_name || "Computer Science",
        startDate: courseRow.start_date || null,
        endDate: courseRow.end_date || null,
        finalLetterGrade: courseRow.final_letter_grade || null,
        failedAt: isFailedDetail && courseRow.enrollment_failed_at ? String(courseRow.enrollment_failed_at) : null,
        failureReasonVisible: isFailedDetail ? failureVisibleDetail : false,
        failureReason: isFailedDetail && failureVisibleDetail ? rawFailReason || null : null,
        syllabus,
        lessons: lessonRows
      }
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// -------------------------------------------------------------
// GET /api/student/sessions
// -------------------------------------------------------------
router.get("/sessions", async (req: Request, res: Response) => {
  try {
    const studentId = req.user!.id;
    const [rows]: [any[], any] = await query(`
      SELECT s.id, s.course_id, s.title, s.description, s.date, s.time, s.duration, s.timezone, s.link, s.status,
             c.title as course_title,
             att.status as attendance_status
      FROM sessions s
      INNER JOIN enrollments e ON s.course_id = e.course_id
      INNER JOIN courses c ON s.course_id = c.id
      LEFT JOIN session_attendance att ON s.id = att.session_id AND att.student_id = ?
      WHERE e.student_id = ? AND e.status IN ('Active', 'Completed') AND s.deleted_at IS NULL
      ORDER BY s.date ASC, s.time ASC
    `, [studentId, studentId]);

    const formatted = rows.map(r => {
      const dateStr = formatDateOnly(r.date);
      const availability = evaluateSessionAvailability({
        date: dateStr,
        time: r.time,
        duration: r.duration,
        status: r.status,
        timezone: r.timezone
      });
      return {
        id: r.id,
        courseId: r.course_id,
        courseTitle: r.course_title,
        title: r.title,
        description: r.description || "",
        date: dateStr,
        time: r.time,
        duration: r.duration,
        timezone: availability.timezone,
        link: availability.canJoin ? r.link : "",
        hasLink: Boolean(r.link),
        status: r.status,
        availability,
        attendanceStatus: r.attendance_status || "Pending"
      };
    });

    return res.json({ success: true, data: formatted });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// -------------------------------------------------------------
// GET /api/student/sessions/:id/join (Server-validated scheduled window join)
// -------------------------------------------------------------
router.get("/sessions/:id/join", async (req: Request, res: Response) => {
  try {
    const studentId = req.user!.id;
    const sessionId = req.params.id;
    const isAdmin = req.user!.roleName === "Administrator";

    const [rows]: [any[], any] = await query(
      `SELECT s.*, e.status as enrollment_status
       FROM sessions s
       LEFT JOIN enrollments e ON e.course_id = s.course_id AND e.student_id = ?
       WHERE s.id = ? AND s.deleted_at IS NULL
       LIMIT 1`,
      [studentId, sessionId]
    );
    if (rows.length === 0) {
      return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Class session not found." } });
    }
    const sess = rows[0];
    if (!isAdmin && !["Active", "Completed"].includes(String(sess.enrollment_status || ""))) {
      return res.status(403).json({
        success: false,
        error: { code: "ENROLLMENT_NOT_APPROVED", message: "Approved course enrollment is required to join this class." }
      });
    }

    const availability = evaluateSessionAvailability({
      date: formatDateOnly(sess.date),
      time: sess.time,
      duration: sess.duration,
      status: sess.status,
      timezone: sess.timezone
    });

    if (!availability.canJoin) {
      return res.status(403).json({
        success: false,
        error: { code: "SESSION_NOT_AVAILABLE", message: availability.message },
        availability
      });
    }

    if (!sess.link) {
      return res.status(400).json({
        success: false,
        error: { code: "NO_MEETING_LINK", message: "No live meeting link has been configured for this session." }
      });
    }

    return res.json({
      success: true,
      data: { sessionId: sess.id, link: sess.link, availability }
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

function parseDueDateEndMs(dueDateVal: any): number | null {
  if (!dueDateVal) return null;
  if (dueDateVal instanceof Date) {
    if (Number.isNaN(dueDateVal.getTime())) return null;
    const dateStr = dueDateVal.toISOString().split("T")[0];
    return new Date(`${dateStr}T23:59:59.999Z`).getTime();
  }
  const raw = String(dueDateVal).trim();
  if (!raw) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    return new Date(`${raw}T23:59:59.999Z`).getTime();
  }
  const dateOnly = raw.split("T")[0].split(" ")[0];
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateOnly) && !raw.includes(":")) {
    return new Date(`${dateOnly}T23:59:59.999Z`).getTime();
  }
  const parsed = new Date(raw).getTime();
  return Number.isNaN(parsed) ? null : parsed;
}

function isAssignmentDeadlinePassed(dueDateVal: any): boolean {
  const endMs = parseDueDateEndMs(dueDateVal);
  return endMs !== null && Date.now() > endMs;
}

// -------------------------------------------------------------
// GET /api/student/assignments
// -------------------------------------------------------------
router.get("/assignments", async (req: Request, res: Response) => {
  try {
    const studentId = req.user!.id;
    const [assignments]: [any[], any] = await query(`
      SELECT a.id, a.course_id, a.title, a.description, a.instructions, a.start_date, a.publish_date, a.due_date, a.max_points, a.submission_type, a.status,
             a.attachment_url, a.attachment_name,
             c.title as course_title,
              sub.id as submission_id, sub.submitted_at, sub.github_url, sub.notes, sub.status as submission_status, sub.grade, sub.feedback,
              sub.submitted_file_name, sub.submitted_file_path, sub.submitted_file_size, sub.submitted_file_type,
              sub.corrected_file_name, sub.corrected_file_path
       FROM assignments a
       INNER JOIN enrollments e ON a.course_id = e.course_id
       INNER JOIN courses c ON a.course_id = c.id
       LEFT JOIN assignment_submissions sub ON a.id = sub.assignment_id AND sub.student_id = ?
       WHERE e.student_id = ? AND e.status IN ('Active', 'Completed') AND a.status = 'Published' AND a.deleted_at IS NULL
       ORDER BY a.due_date ASC
     `, [studentId, studentId]);

    const assignmentIds = assignments.map((a: any) => a.id);
    const filesByAssignment: Record<string, any[]> = {};
    if (assignmentIds.length > 0) {
      const ph = assignmentIds.map(() => "?").join(",");
      try {
        const [fileRows]: [any[], any] = await query(
          `SELECT id, assignment_id, file_name, file_type, mime_type, file_size, created_at
           FROM assignment_files
           WHERE assignment_id IN (${ph})
           ORDER BY created_at ASC`,
          assignmentIds
        );
        for (const f of fileRows) {
          const aid = String(f.assignment_id);
          if (!filesByAssignment[aid]) filesByAssignment[aid] = [];
          filesByAssignment[aid].push({
            id: f.id,
            fileName: repairMojibakeFilename(f.file_name || ""),
            fileType: f.file_type || "file",
            mimeType: f.mime_type || null,
            fileSize: f.file_size || "",
            uploadedAt: f.created_at || null,
            downloadUrl: `/api/files/assignments/${f.id}`
          });
        }
      } catch {
        // Ignore if assignment_files table is empty or unavailable
      }
    }

    const formatted = assignments.map(a => {
      const deadlinePassed = isAssignmentDeadlinePassed(a.due_date);
      const hasSub = Boolean(a.submission_id);
      const isGraded = hasSub && (a.submission_status === "Graded" || (a.grade !== null && a.grade !== undefined));
      const canEdit = hasSub && !isGraded && !deadlinePassed;
      const editLockReason = !hasSub
        ? null
        : isGraded
        ? "This assignment has already been graded. Editing is no longer available."
        : deadlinePassed
        ? "The assignment deadline has passed. Editing is no longer available."
        : null;

      return {
        id: a.id,
        courseId: a.course_id,
        courseTitle: a.course_title,
        title: a.title,
        description: a.description || "",
        instructions: a.instructions || "",
        startDate: a.start_date ? (a.start_date instanceof Date ? a.start_date.toISOString().split("T")[0] : String(a.start_date).split("T")[0]) : "",
        publishDate: a.publish_date ? (a.publish_date instanceof Date ? a.publish_date.toISOString().split("T")[0] : String(a.publish_date).split("T")[0]) : "",
        dueDate: a.due_date ? (a.due_date instanceof Date ? a.due_date.toISOString().split("T")[0] : String(a.due_date).split("T")[0]) : "",
        isDeadlinePassed: deadlinePassed,
        maxPoints: a.max_points,
        submissionType: a.submission_type || "File & Link",
        status: a.status,
        attachmentUrl: a.attachment_url || null,
        attachmentName: a.attachment_name ? repairMojibakeFilename(a.attachment_name) : null,
        attachments: filesByAssignment[String(a.id)] || [],
        mySubmission: hasSub ? {
          id: a.submission_id,
          submittedAt: a.submitted_at,
          githubUrl: a.github_url,
          notes: a.notes || "",
          status: a.submission_status,
          grade: a.grade,
          feedback: a.feedback,
          isGraded,
          canEdit,
          editLockReason,
          fileName: a.submitted_file_name ? repairMojibakeFilename(a.submitted_file_name) : null,
          fileSize: a.submitted_file_size || null,
          fileType: a.submitted_file_type || null,
          filePath: a.submitted_file_path,
          submittedFileUrl: a.submitted_file_path ? `/api/files/submissions/${a.submission_id}` : null,
          correctedFileName: a.corrected_file_name ? repairMojibakeFilename(a.corrected_file_name) : null,
          correctedFilePath: a.corrected_file_path,
          correctedFileUrl: a.corrected_file_path ? `/api/files/submissions/${a.submission_id}?type=corrected` : null
        } : null
      };
    });

    return res.json({ success: true, data: formatted });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// -------------------------------------------------------------
// POST /api/student/assignments/:id/submit
// -------------------------------------------------------------
async function verifyStudentSubmissionEligibility(req: Request, res: Response, next: (err?: any) => void) {
  try {
    const userRole = (req.user?.roleName || "").toLowerCase();
    if (userRole !== "student" && userRole !== "administrator" && userRole !== "admin") {
      return res.status(403).json({ success: false, error: { code: "FORBIDDEN", message: "Only enrolled students can submit coursework." } });
    }

    const assignmentId = req.params.id;
    const studentId = req.user!.id;

    // Verify assignment exists and not deleted
    const [assignments]: [any[], any] = await query(`
      SELECT a.*, c.id as course_exists
      FROM assignments a
      LEFT JOIN courses c ON a.course_id = c.id AND c.deleted_at IS NULL
      WHERE a.id = ? AND a.deleted_at IS NULL
    `, [assignmentId]);

    if (assignments.length === 0) {
      return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Assignment not found." } });
    }

    const assignment = assignments[0];
    if (!assignment.course_id || !assignment.course_exists) {
      return res.status(400).json({ success: false, error: { code: "INVALID_COURSE", message: "Assignment does not belong to an active course." } });
    }

    // Verify assignment is available for submission
    if (assignment.status !== "Published") {
      return res.status(400).json({ success: false, error: { code: "NOT_AVAILABLE", message: "Assignment is not currently available for submissions." } });
    }

    // Verify student is actively enrolled in the course
    if (userRole !== "administrator" && userRole !== "admin") {
      const [enrollments]: [any[], any] = await query(
        "SELECT id, status FROM enrollments WHERE student_id = ? AND course_id = ? AND status = 'Active'",
        [studentId, assignment.course_id]
      );

      if (enrollments.length === 0) {
        return res.status(403).json({
          success: false,
          error: { code: "NOT_ENROLLED", message: "You are not enrolled in the course for this assignment." }
        });
      }
    }

    (req as any).verifiedAssignment = assignment;
    next();
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
}

router.post("/assignments/:id/submit", verifyStudentSubmissionEligibility, handleUpload(uploadSubmission.single("file")), async (req: Request, res: Response) => {
  const file = req.file;
  try {
    const assignmentId = req.params.id;
    const studentId = req.user!.id; // Authoritative identity from session
    const cleanGithubUrl = typeof req.body?.githubUrl === "string" ? req.body.githubUrl.trim() : "";
    const cleanNotes = typeof req.body?.notes === "string" ? req.body.notes.trim() : "";
    const clearFile = req.body?.clearFile === "true" || req.body?.clearFile === "1";
    const assignment = (req as any).verifiedAssignment;

    const deadlinePassed = isAssignmentDeadlinePassed(assignment.due_date);

    const [existingSubs]: [any[], any] = await query(
      `SELECT id, status, grade, submitted_file_name, submitted_file_path, submitted_file_size, submitted_file_type
       FROM assignment_submissions
       WHERE assignment_id = ? AND student_id = ?
       LIMIT 1`,
      [assignmentId, studentId]
    );

    if (existingSubs.length > 0) {
      const existingSub = existingSubs[0];
      const isGraded = existingSub.status === "Graded" || (existingSub.grade !== null && existingSub.grade !== undefined);
      if (isGraded) {
        cleanupUploadedFiles(file);
        return res.status(403).json({
          success: false,
          error: {
            code: "SUBMISSION_GRADED",
            message: "This assignment has already been graded. Editing is no longer available."
          }
        });
      }

      if (deadlinePassed) {
        cleanupUploadedFiles(file);
        return res.status(403).json({
          success: false,
          error: {
            code: "DEADLINE_PASSED",
            message: "The assignment deadline has passed. Editing is no longer available."
          }
        });
      }

      const nextFileName = file
        ? repairMojibakeFilename(file.originalname)
        : clearFile
        ? null
        : existingSub.submitted_file_name;
      const nextFilePath = file
        ? `/uploads/submissions/${file.filename}`
        : clearFile
        ? null
        : existingSub.submitted_file_path;
      const nextFileSize = file
        ? formatBytesLabel(file.size)
        : clearFile
        ? null
        : existingSub.submitted_file_size;
      const nextFileType = file
        ? file.mimetype
        : clearFile
        ? null
        : existingSub.submitted_file_type;

      if (!nextFilePath && !cleanGithubUrl && !cleanNotes) {
        cleanupUploadedFiles(file);
        return res.status(400).json({
          success: false,
          error: {
            code: "EMPTY_SUBMISSION",
            message: "Please attach a solution file, provide a GitHub link, or enter submission notes."
          }
        });
      }

      const conn = await getDbPool().getConnection();
      try {
        await conn.beginTransaction();
        const [updateResult]: [any, any] = await conn.query(
          `UPDATE assignment_submissions
           SET github_url = ?,
               notes = ?,
               status = 'Submitted',
               submitted_file_name = ?,
               submitted_file_path = ?,
               submitted_file_size = ?,
               submitted_file_type = ?,
               submitted_at = NOW()
           WHERE id = ? AND student_id = ? AND status != 'Graded' AND grade IS NULL`,
          [
            cleanGithubUrl || null,
            cleanNotes || null,
            nextFileName,
            nextFilePath,
            nextFileSize,
            nextFileType,
            existingSub.id,
            studentId
          ]
        );

        if ((updateResult?.affectedRows ?? 0) === 0) {
          await conn.rollback();
          cleanupUploadedFiles(file);
          return res.status(403).json({
            success: false,
            error: {
              code: "SUBMISSION_GRADED",
              message: "This assignment has already been graded. Editing is no longer available."
            }
          });
        }

        await conn.query(
          `INSERT INTO submission_history (submission_id, changed_by, notes) VALUES (?, ?, ?)`,
          [existingSub.id, studentId, "Assignment submission updated by student"]
        );
        await conn.commit();
      } catch (txErr) {
        await conn.rollback().catch(() => {});
        throw txErr;
      } finally {
        conn.release();
      }

      return res.status(200).json({
        success: true,
        data: {
          submissionId: existingSub.id,
          status: "Submitted",
          updated: true,
          message: "Your submission has been updated successfully."
        }
      });
    }

    // Initial submission
    if (!file && !cleanGithubUrl && !cleanNotes) {
      return res.status(400).json({
        success: false,
        error: {
          code: "EMPTY_SUBMISSION",
          message: "Please attach a solution file, provide a GitHub link, or enter submission notes."
        }
      });
    }

    const subId = `sub-${crypto.randomBytes(8).toString("hex")}`;
    const submissionStatus = deadlinePassed ? "Late" : "Submitted";

    await query(
      `INSERT INTO assignment_submissions
       (id, assignment_id, student_id, github_url, notes, status, submitted_file_name, submitted_file_path, submitted_file_size, submitted_file_type, submitted_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
      [
        subId,
        assignmentId,
        studentId,
        cleanGithubUrl || null,
        cleanNotes || null,
        submissionStatus,
        file ? repairMojibakeFilename(file.originalname) : null,
        file ? `/uploads/submissions/${file.filename}` : null,
        file ? formatBytesLabel(file.size) : null,
        file ? file.mimetype : null
      ]
    );

    await query(
      `INSERT INTO submission_history (submission_id, changed_by, notes) VALUES (?, ?, ?)`,
      [subId, studentId, "Assignment submitted by student"]
    );

    if (assignment.teacher_id) {
      await query(
        `INSERT INTO notifications (user_id, type, title, message) VALUES (?, 'Submission', 'New Assignment Submission', ?)`,
        [assignment.teacher_id, `${req.user!.name} submitted '${assignment.title}'`]
      );
    }

    return res.status(201).json({
      success: true,
      data: {
        submissionId: subId,
        status: submissionStatus,
        updated: false,
        message: deadlinePassed ? "Assignment submitted (flagged as late)." : "Assignment submitted successfully!"
      }
    });
  } catch (err: any) {
    cleanupUploadedFiles(file);
    console.error("[Assignment Submission Error]:", err);
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: "Failed to submit assignment." } });
  }
});

// -------------------------------------------------------------
// GET /api/student/grades
// -------------------------------------------------------------
router.get("/grades", async (req: Request, res: Response) => {
  try {
    const studentId = req.user!.id;
    const [rows]: [any[], any] = await query(`
      SELECT g.*, c.title as course_title, a.title as assignment_title
      FROM grades g
      INNER JOIN courses c ON g.course_id = c.id
      INNER JOIN assignments a ON g.assignment_id = a.id
      WHERE g.student_id = ?
      ORDER BY g.published_date DESC
    `, [studentId]);

    return res.json({ success: true, data: rows });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// -------------------------------------------------------------
// GET /api/student/resources
// -------------------------------------------------------------
router.get("/resources", async (req: Request, res: Response) => {
  try {
    const studentId = req.user!.id;
    const [rows]: [any[], any] = await query(`
      SELECT r.id, r.title, r.description, r.course_id, r.file_name, r.stored_name, r.file_type, r.mime_type, r.category,
             r.file_size, r.uploaded_at, r.file_path, r.external_url, r.file_url,
             c.title as course_title
      FROM resources r
      INNER JOIN enrollments e ON r.course_id = e.course_id
      INNER JOIN courses c ON r.course_id = c.id
      WHERE e.student_id = ? AND e.status IN ('Active', 'Completed') AND r.visibility = 'Visible' AND r.deleted_at IS NULL
      ORDER BY r.uploaded_at DESC, r.created_at DESC
    `, [studentId]);

    const formatted = rows.map(r => {
      const extUrl = r.external_url || (r.file_url && /^https?:\/\//i.test(r.file_url) ? r.file_url : null);
      const hasUploadedFile = Boolean(r.file_path && !/^https?:\/\//i.test(r.file_path));
      const repairedFileName = repairMojibakeFilename(r.file_name || "");
      const fileCategory = classifyResourceFileType({
        mimeType: r.mime_type,
        fileName: repairedFileName,
        storedName: r.stored_name || r.file_path,
        fileType: r.file_type,
        externalUrl: extUrl
      });
      return {
        id: r.id,
        title: r.title,
        description: r.description || "",
        courseId: r.course_id,
        courseTitle: r.course_title,
        fileName: repairedFileName,
        fileType: r.file_type || "file",
        mimeType: r.mime_type || null,
        category: r.category || "General",
        fileCategory,
        fileSize: r.file_size || "",
        uploadedAt: r.uploaded_at ? (r.uploaded_at instanceof Date ? r.uploaded_at.toISOString().split("T")[0] : String(r.uploaded_at).split("T")[0]) : "",
        externalUrl: extUrl,
        hasUploadedFile,
        downloadUrl: hasUploadedFile ? `/api/files/resources/${r.id}` : (extUrl || "")
      };
    });

    return res.json({ success: true, data: formatted });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// -------------------------------------------------------------
// GET /api/student/discussions
// -------------------------------------------------------------
router.get("/discussions", async (req: Request, res: Response) => {
  try {
    const studentId = req.user!.id;
    const [threads]: [any[], any] = await query(`
      SELECT d.*, c.title as course_title
      FROM discussion_threads d
      INNER JOIN enrollments e ON d.course_id = e.course_id
      INNER JOIN courses c ON d.course_id = c.id
      WHERE e.student_id = ? AND d.deleted_at IS NULL
      ORDER BY d.created_at DESC
    `, [studentId]);

    const result = [];
    for (const thread of threads) {
      const [replies]: [any[], any] = await query(
        "SELECT * FROM discussion_replies WHERE thread_id = ? ORDER BY created_at ASC",
        [thread.id]
      );
      result.push({
        id: thread.id,
        courseId: thread.course_id,
        courseTitle: thread.course_title,
        studentName: thread.student_name,
        authorRole: thread.author_role || "Student",
        title: thread.title,
        text: thread.text,
        time: thread.time || "Recent",
        createdAt: thread.created_at,
        status: thread.status,
        replies: replies.map(r => ({
          id: r.id,
          sender: r.sender_name,
          role: r.role,
          time: r.time,
          createdAt: r.created_at,
          text: r.text
        }))
      });
    }

    return res.json({ success: true, data: result });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// -------------------------------------------------------------
// POST /api/student/discussions
// -------------------------------------------------------------
router.post("/discussions", async (req: Request, res: Response) => {
  try {
    const studentId = req.user!.id;
    const studentName = req.user!.name;
    const { courseId, title, text } = req.body;

    if (!courseId || !title || !text) {
      return res.status(400).json({ success: false, error: { code: "VALIDATION_ERROR", message: "All fields are required." } });
    }

    const threadId = `disc-${crypto.randomBytes(8).toString("hex")}`;
    await query(
      `INSERT INTO discussion_threads (id, course_id, student_id, student_name, author_role, title, text, time, status)
       VALUES (?, ?, ?, ?, 'Student', ?, ?, 'Just now', 'New')`,
      [threadId, courseId, studentId, studentName, title, text]
    );

    return res.status(201).json({
      success: true,
      data: {
        id: threadId,
        courseId,
        studentName,
        authorRole: "Student",
        title,
        text,
        time: "Just now",
        status: "New",
        replies: []
      }
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// -------------------------------------------------------------
// POST /api/student/discussions/:id/replies
// -------------------------------------------------------------
router.post("/discussions/:id/replies", async (req: Request, res: Response) => {
  try {
    const threadId = req.params.id;
    const senderId = req.user!.id;
    const senderName = req.user!.name;
    const role = req.user!.roleName;
    const { text } = req.body;

    if (!text || !String(text).trim()) {
      return res.status(400).json({ success: false, error: { code: "VALIDATION_ERROR", message: "Reply text is required." } });
    }

    const [tRows]: [any[], any] = await query("SELECT status FROM discussion_threads WHERE id = ? AND deleted_at IS NULL", [threadId]);
    if (tRows.length === 0) {
      return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Discussion thread not found." } });
    }
    if (tRows[0].status === "Closed") {
      return res.status(400).json({ success: false, error: { code: "THREAD_CLOSED", message: "This discussion thread has been closed." } });
    }

    const replyId = `rep-${crypto.randomBytes(8).toString("hex")}`;
    await query(
      `INSERT INTO discussion_replies (id, thread_id, sender_id, sender_name, role, time, text)
       VALUES (?, ?, ?, ?, ?, 'Just now', ?)`,
      [replyId, threadId, senderId, senderName, role, String(text).trim()]
    );

    await query("UPDATE discussion_threads SET status = 'Replied' WHERE id = ? AND status != 'Closed'", [threadId]);

    return res.status(201).json({
      success: true,
      data: {
        id: replyId,
        sender: senderName,
        role,
        time: "Just now",
        text: String(text).trim()
      }
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// -------------------------------------------------------------
// GET /api/student/courses/:id/feedback (Enrolled student course feedback)
// -------------------------------------------------------------
router.get("/courses/:id/feedback", async (req: Request, res: Response) => {
  try {
    const studentId = req.user!.id;
    const courseId = req.params.id;
    const isAdmin = req.user!.roleName === "Administrator";

    if (!isAdmin) {
      const [enr]: [any[], any] = await query(
        "SELECT id FROM enrollments WHERE student_id = ? AND course_id = ? AND status IN ('Active', 'Completed')",
        [studentId, courseId]
      );
      if (enr.length === 0) {
        return res.status(403).json({ success: false, error: { code: "ENROLLMENT_NOT_APPROVED", message: "You must have an approved enrollment in this course to view feedback." } });
      }
    }

    const [rows]: [any[], any] = await query(`
      SELECT id, course_id as courseId, author_id as authorId, author_name as authorName, author_role as authorRole,
             feedback_type as feedbackType, title, content, rating, visibility, created_at as createdAt, updated_at as updatedAt
      FROM course_feedback
      WHERE course_id = ? AND deleted_at IS NULL
        AND (feedback_type = 'student' OR (feedback_type = 'admin' AND visibility = 'Visible'))
      ORDER BY created_at DESC
    `, [courseId]);

    const studentFeedbackRows = rows.filter((r: any) => r.feedbackType === "student");
    const myFeedback =
      studentFeedbackRows.find((r: any) => String(r.authorId) === String(studentId)) || null;

    return res.json({
      success: true,
      data: {
        adminFeedback: rows.filter((r: any) => r.feedbackType === "admin"),
        studentFeedback: studentFeedbackRows,
        myFeedback
      }
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// -------------------------------------------------------------
// POST /api/student/courses/:id/feedback (Student submits course feedback)
// -------------------------------------------------------------
router.post("/courses/:id/feedback", async (req: Request, res: Response) => {
  try {
    const studentId = req.user!.id;
    const studentName = req.user!.name || "Student";
    const courseId = req.params.id;
    const { title, content, rating } = req.body;

    if (!content || !String(content).trim()) {
      return res.status(400).json({ success: false, error: { code: "VALIDATION_ERROR", message: "Feedback message is required." } });
    }

    const [enr]: [any[], any] = await query(
      "SELECT id FROM enrollments WHERE student_id = ? AND course_id = ? AND status IN ('Active', 'Completed')",
      [studentId, courseId]
    );
    if (enr.length === 0) {
      return res.status(403).json({ success: false, error: { code: "ENROLLMENT_NOT_APPROVED", message: "Only students with approved enrollment can submit feedback for this course." } });
    }

    const [existingFeedback]: [any[], any] = await query(
      "SELECT id FROM course_feedback WHERE course_id = ? AND author_id = ? AND feedback_type = 'student' AND deleted_at IS NULL LIMIT 1",
      [courseId, studentId]
    );
    if (existingFeedback.length > 0) {
      return res.status(409).json({
        success: false,
        error: { code: "ALREADY_SUBMITTED", message: "You have already submitted an evaluation for this course." }
      });
    }

    const feedbackId = `fb-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`;
    const parsedRating = rating !== undefined && rating !== null && rating !== "" ? Math.min(5, Math.max(1, Number(rating))) : null;

    await query(`
      INSERT INTO course_feedback (id, course_id, author_id, author_name, author_role, feedback_type, title, content, rating, visibility)
      VALUES (?, ?, ?, ?, 'Student', 'student', ?, ?, ?, 'Visible')
    `, [feedbackId, courseId, studentId, studentName, title ? String(title).trim() : null, String(content).trim(), parsedRating]);

    return res.status(201).json({
      success: true,
      data: {
        id: feedbackId,
        courseId,
        authorId: studentId,
        authorName: studentName,
        authorRole: "Student",
        feedbackType: "student",
        title: title ? String(title).trim() : null,
        content: String(content).trim(),
        rating: parsedRating,
        visibility: "Visible",
        createdAt: new Date().toISOString()
      }
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// -------------------------------------------------------------
// GET /api/student/announcements
// -------------------------------------------------------------
router.get("/announcements", async (req: Request, res: Response) => {
  try {
    const studentId = req.user!.id;
    const [rows]: [any[], any] = await query(`
      SELECT a.*
      FROM announcements a
      WHERE a.status = 'Published' AND a.deleted_at IS NULL AND (
        a.course_id = 'all' OR a.course_id IN (
          SELECT course_id FROM enrollments WHERE student_id = ? AND status = 'Active'
        )
      )
      ORDER BY a.published_at DESC
    `, [studentId]);

    return res.json({ success: true, data: rows });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// -------------------------------------------------------------
// GET /api/student/certificates
// -------------------------------------------------------------
router.get("/certificates", async (req: Request, res: Response) => {
  try {
    const studentId = req.user!.id;
    const [rows]: [any[], any] = await query(
      `SELECT cert.*,
              COALESCE(cert.course_title, c.title) AS resolved_course_title,
              c.code AS course_code,
              u.name AS instructor_name
       FROM certificates cert
       LEFT JOIN courses c ON cert.course_id = c.id
       LEFT JOIN users u ON c.teacher_id = u.id
       LEFT JOIN enrollments e ON e.student_id = cert.student_id AND e.course_id = cert.course_id
       WHERE cert.student_id = ?
         AND cert.status = 'Approved'
         AND cert.revoked_at IS NULL
         AND LOWER(COALESCE(e.status, 'Active')) != 'failed'
       ORDER BY COALESCE(cert.issue_date, cert.created_at) DESC`,
      [studentId]
    );

    const formatted = rows.map((r: any) => ({
      ...r,
      id: String(r.id),
      studentId: String(r.student_id),
      studentName: r.student_name,
      courseId: String(r.course_id),
      courseTitle: r.resolved_course_title || r.course_title || "",
      courseCode: r.course_code || "",
      instructorName: r.instructor_name || "",
      certificateNumber: r.certificate_number || "",
      verificationToken: r.verification_token || "",
      finalGrade: r.final_grade != null ? Number(r.final_grade) : null,
      gpa: r.gpa != null ? Number(r.gpa) : null,
      status: r.status || "Draft",
      issueDate: r.issue_date
        ? (r.issue_date instanceof Date ? r.issue_date.toISOString().split("T")[0] : String(r.issue_date).slice(0, 10))
        : null,
      pdfUrl: r.pdf_url || null
    }));

    return res.json({ success: true, data: formatted });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// -------------------------------------------------------------
// GET /api/student/calendar
// -------------------------------------------------------------
router.get("/calendar", async (req: Request, res: Response) => {
  try {
    const studentId = req.user!.id;
    const [events]: [any[], any] = await query(`
      SELECT e.id, e.title, e.type, e.date, e.time, e.duration, e.course_id, c.title as course_title
      FROM calendar_events e
      LEFT JOIN courses c ON e.course_id = c.id
      WHERE e.course_id IS NULL OR e.course_id IN (
        SELECT course_id FROM enrollments WHERE student_id = ? AND status = 'Active'
      )
      ORDER BY e.date ASC
    `, [studentId]);

    const formatted = events.map(e => ({
      id: e.id,
      title: e.title,
      type: e.type,
      date: e.date ? e.date.toISOString().split("T")[0] : "",
      time: e.time,
      duration: e.duration,
      courseId: e.course_id,
      courseTitle: e.course_title
    }));

    return res.json({ success: true, data: formatted });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// -------------------------------------------------------------
// GET /api/student/notifications
// -------------------------------------------------------------
router.get("/notifications", async (req: Request, res: Response) => {
  try {
    const userId = req.user!.id;

    // Synchronize any published Admin announcements targeted at this student into notifications table
    try {
      const [annRows]: [any[], any] = await query(
        `SELECT a.id, a.title, a.description, a.course_id, a.audience, a.published_at,
                COALESCE(c.title, 'All Courses') as course_title
         FROM announcements a
         LEFT JOIN courses c ON a.course_id = c.id
         WHERE a.status = 'Published' AND a.deleted_at IS NULL
           AND COALESCE(a.audience, 'Everyone') != 'Teachers'
           AND (
             a.course_id = 'all' OR a.course_id IS NULL OR a.course_id = ''
             OR a.course_id IN (
               SELECT course_id FROM enrollments WHERE student_id = ? AND status IN ('Active', 'Completed')
             )
           )
         ORDER BY a.published_at DESC
         LIMIT 50`,
        [userId]
      );

      if (annRows.length > 0) {
        const [existingNotifLinks]: [any[], any] = await query(
          "SELECT link FROM notifications WHERE (user_id = ? OR recipient_id = ?) AND link LIKE 'ann:%'",
          [userId, userId]
        );
        const syncedLinks = new Set(existingNotifLinks.map((n: any) => String(n.link)));

        for (const ann of annRows) {
          const linkKey = `ann:${ann.id}`;
          if (!syncedLinks.has(linkKey)) {
            await query(
              `INSERT INTO notifications (user_id, recipient_id, type, title, message, link, is_read, created_at)
               VALUES (?, ?, 'Announcement', ?, ?, ?, 0, COALESCE(?, NOW()))`,
              [userId, userId, ann.title, ann.description || "", linkKey, ann.published_at || null]
            ).catch(() => {});
          }
        }
      }
    } catch {
      // Ignore announcement sync warning
    }

    const [rows]: [any[], any] = await query(
      `SELECT id, user_id, recipient_id, type, title, message, link,
              COALESCE(is_read, 0) as is_read,
              COALESCE(read_status, 0) as read_status,
              read_at, priority, created_at
       FROM notifications
       WHERE (user_id = ? OR recipient_id = ?)
         AND COALESCE(is_deleted, 0) = 0
         AND deleted_at IS NULL
       ORDER BY created_at DESC
       LIMIT 100`,
      [userId, userId]
    );

    const formatted = rows.map((n: any) => {
      const isReadBool = Boolean(
        Number(n.is_read) === 1 ||
        Number(n.read_status) === 1 ||
        String(n.read_status || "").toLowerCase() === "read" ||
        n.read_at
      );
      return {
        id: n.id,
        user_id: n.user_id || n.recipient_id,
        type: n.type || "System",
        title: n.title || "Notification",
        message: n.message || "",
        link: n.link || "",
        priority: n.priority || "Medium",
        is_read: isReadBool,
        read: isReadBool,
        read_at: n.read_at || null,
        created_at: n.created_at
      };
    });

    const unreadCount = formatted.filter((n: any) => !n.is_read).length;

    return res.json({ success: true, data: formatted, unreadCount });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// -------------------------------------------------------------
// PATCH /api/student/notifications/read-all
// -------------------------------------------------------------
router.patch("/notifications/read-all", async (req: Request, res: Response) => {
  try {
    const userId = req.user!.id;
    await query(
      "UPDATE notifications SET is_read = 1, read_status = 1, read_at = NOW() WHERE (user_id = ? OR recipient_id = ?) AND COALESCE(is_deleted, 0) = 0 AND deleted_at IS NULL AND (COALESCE(is_read, 0) = 0 OR COALESCE(read_status, 0) = 0 OR read_at IS NULL)",
      [userId, userId]
    );
    return res.json({
      success: true,
      data: { unreadCount: 0 },
      unreadCount: 0,
      message: "All notifications marked as read."
    });
  } catch (err: any) {
    console.error("[Mark All Notifications Read Error]:", err);
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// -------------------------------------------------------------
// PATCH /api/student/notifications/:id/read
// -------------------------------------------------------------
router.patch("/notifications/:id/read", async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const userId = req.user!.id;

    const [existing]: [any[], any] = await query(
      "SELECT id FROM notifications WHERE id = ? AND (user_id = ? OR recipient_id = ?) AND COALESCE(is_deleted, 0) = 0 AND deleted_at IS NULL LIMIT 1",
      [id, userId, userId]
    );
    if (existing.length === 0) {
      return res.status(404).json({
        success: false,
        error: { code: "NOT_FOUND", message: "Notification not found or access denied." }
      });
    }

    await query(
      "UPDATE notifications SET is_read = 1, read_status = 1, read_at = NOW() WHERE id = ? AND (user_id = ? OR recipient_id = ?)",
      [id, userId, userId]
    );

    const [unreadRows]: [any[], any] = await query(
      "SELECT COUNT(*) as count FROM notifications WHERE (user_id = ? OR recipient_id = ?) AND COALESCE(is_deleted, 0) = 0 AND deleted_at IS NULL AND COALESCE(is_read, 0) = 0 AND read_at IS NULL",
      [userId, userId]
    );
    const unreadCount = Number(unreadRows[0]?.count || 0);

    return res.json({
      success: true,
      data: { id, is_read: true, read: true },
      unreadCount,
      message: "Notification marked as read."
    });
  } catch (err: any) {
    console.error("[Mark Notification Read Error]:", err);
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// -------------------------------------------------------------
// PRIVATE STUDENT-TO-TEACHER COURSE SUPPORT TICKETS
// -------------------------------------------------------------

// GET /api/student/tickets
router.get("/tickets", async (req: Request, res: Response) => {
  try {
    const studentId = req.user!.id;
    const courseIdFilter = req.query.courseId ? String(req.query.courseId) : null;

    let sql = `
      SELECT t.id, t.ticket_number, t.course_id, t.student_id, t.teacher_id, t.subject, t.status,
             t.student_unread_count, t.teacher_unread_count, t.last_message_at, t.created_at, t.updated_at,
             c.title as course_title,
             u.name as teacher_name, u.email as teacher_email
      FROM course_tickets t
      INNER JOIN courses c ON t.course_id = c.id
      INNER JOIN enrollments e ON e.course_id = t.course_id AND e.student_id = t.student_id AND e.status IN ('Active', 'Completed')
      LEFT JOIN users u ON t.teacher_id = u.id
      WHERE t.student_id = ? AND COALESCE(t.ticket_type, 'student_course') = 'student_course' AND t.deleted_at IS NULL
    `;
    const params: any[] = [studentId];
    if (courseIdFilter && courseIdFilter !== "all") {
      sql += " AND t.course_id = ?";
      params.push(courseIdFilter);
    }
    sql += " ORDER BY t.last_message_at DESC, t.created_at DESC";

    const [tickets]: [any[], any] = await query(sql, params);

    const ticketIds = tickets.map((t: any) => t.id);
    const messagesByTicket: Record<string, any[]> = {};
    if (ticketIds.length > 0) {
      const ph = ticketIds.map(() => "?").join(",");
      const [msgRows]: [any[], any] = await query(
        `SELECT id, ticket_id, sender_id, sender_name, sender_role, message,
                attachment_name, attachment_path, attachment_mime, attachment_size, created_at
         FROM course_ticket_messages
         WHERE ticket_id IN (${ph})
         ORDER BY created_at ASC`,
        ticketIds
      );
      for (const m of msgRows) {
        const tid = String(m.ticket_id);
        if (!messagesByTicket[tid]) messagesByTicket[tid] = [];
        messagesByTicket[tid].push({
          id: m.id,
          senderId: m.sender_id,
          senderName: m.sender_name,
          senderRole: m.sender_role,
          message: m.message,
          attachmentName: m.attachment_name ? repairMojibakeFilename(m.attachment_name) : null,
          attachmentMime: m.attachment_mime || null,
          attachmentSize: m.attachment_size || null,
          attachmentUrl: m.attachment_path ? `/api/files/tickets/${m.id}` : null,
          createdAt: m.created_at
        });
      }
    }

    const formatted = tickets.map((t: any) => ({
      id: t.id,
      ticketNumber: t.ticket_number,
      courseId: t.course_id,
      courseTitle: t.course_title,
      studentId: t.student_id,
      teacherId: t.teacher_id,
      teacherName: t.teacher_name || "Course Instructor",
      subject: t.subject,
      status: t.status,
      unreadCount: Number(t.student_unread_count || 0),
      lastMessageAt: t.last_message_at || t.created_at,
      createdAt: t.created_at,
      messages: messagesByTicket[String(t.id)] || []
    }));

    return res.json({ success: true, data: formatted });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// POST /api/student/tickets
router.post("/tickets", handleUpload(uploadTicketAttachment.single("attachment")), async (req: Request, res: Response) => {
  const file = req.file;
  try {
    const studentId = req.user!.id;
    const studentName = req.user!.name || "Student";
    const { courseId, subject, message } = req.body;

    if (!courseId || !subject || !String(subject).trim() || !message || !String(message).trim()) {
      cleanupUploadedFiles(file);
      return res.status(400).json({
        success: false,
        error: { code: "VALIDATION_ERROR", message: "Course, subject, and message are required." }
      });
    }

    // Verify approved enrollment in target course
    const [enrRows]: [any[], any] = await query(
      `SELECT c.id, c.title, c.teacher_id
       FROM enrollments e
       INNER JOIN courses c ON e.course_id = c.id
       WHERE e.student_id = ? AND e.course_id = ? AND e.status IN ('Active', 'Completed') AND c.deleted_at IS NULL
       LIMIT 1`,
      [studentId, courseId]
    );

    if (enrRows.length === 0) {
      cleanupUploadedFiles(file);
      return res.status(403).json({
        success: false,
        error: { code: "ENROLLMENT_NOT_APPROVED", message: "You must have an approved enrollment in this course to open a support ticket." }
      });
    }

    const course = enrRows[0];
    const ticketId = `tkt-${Date.now()}-${crypto.randomBytes(4).toString("hex")}`;
    const year = new Date().getFullYear();
    const ticketNumber = `TKT-${year}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
    const msgId = `tmsg-${Date.now()}-${crypto.randomBytes(4).toString("hex")}`;

    await query(
      `INSERT INTO course_tickets (id, ticket_number, course_id, student_id, teacher_id, subject, status, student_unread_count, teacher_unread_count, last_message_at)
       VALUES (?, ?, ?, ?, ?, ?, 'Waiting for Teacher', 0, 1, NOW())`,
      [ticketId, ticketNumber, courseId, studentId, course.teacher_id || null, String(subject).trim()]
    );

    const attachmentPath = file ? path.join("tickets", file.filename) : null;
    const attachmentSize = file ? formatBytesLabel(file.size) : null;

    await query(
      `INSERT INTO course_ticket_messages (id, ticket_id, sender_id, sender_name, sender_role, message, attachment_name, attachment_path, attachment_mime, attachment_size, is_read)
       VALUES (?, ?, ?, ?, 'Student', ?, ?, ?, ?, ?, 0)`,
      [
        msgId,
        ticketId,
        studentId,
        studentName,
        String(message).trim(),
        file ? file.originalname : null,
        attachmentPath,
        file ? file.mimetype : null,
        attachmentSize
      ]
    );

    // Notify assigned teacher
    if (course.teacher_id) {
      await query(
        `INSERT INTO notifications (user_id, recipient_id, type, title, message, link, is_read, read_status)
         VALUES (?, ?, 'Ticket', ?, ?, '#teacher', 0, 0)`,
        [
          course.teacher_id,
          course.teacher_id,
          `New Course Ticket (${ticketNumber}): ${String(subject).trim()}`,
          `${studentName} opened a support ticket in ${course.title}.`
        ]
      ).catch(() => {});
    }

    return res.status(201).json({
      success: true,
      data: {
        id: ticketId,
        ticketNumber,
        courseId,
        courseTitle: course.title,
        studentId,
        teacherId: course.teacher_id || null,
        subject: String(subject).trim(),
        status: "Waiting for Teacher",
        unreadCount: 0,
        createdAt: new Date().toISOString(),
        messages: [
          {
            id: msgId,
            senderId: studentId,
            senderName: studentName,
            senderRole: "Student",
            message: String(message).trim(),
            attachmentName: file ? file.originalname : null,
            attachmentMime: file ? file.mimetype : null,
            attachmentSize,
            attachmentUrl: attachmentPath ? `/api/files/tickets/${msgId}` : null,
            createdAt: new Date().toISOString()
          }
        ]
      }
    });
  } catch (err: any) {
    cleanupUploadedFiles(file);
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// GET /api/student/tickets/:id
router.get("/tickets/:id", async (req: Request, res: Response) => {
  try {
    const studentId = req.user!.id;
    const isAdmin = req.user!.roleName === "Administrator";
    const ticketId = req.params.id;

    const [rows]: [any[], any] = await query(
      `SELECT t.*, c.title as course_title, u.name as teacher_name
       FROM course_tickets t
       INNER JOIN courses c ON t.course_id = c.id
       LEFT JOIN users u ON t.teacher_id = u.id
       WHERE t.id = ? AND t.deleted_at IS NULL
       LIMIT 1`,
      [ticketId]
    );
    if (rows.length === 0) {
      return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Ticket not found." } });
    }
    const ticket = rows[0];
    if (!isAdmin && ticket.student_id !== studentId) {
      return res.status(403).json({ success: false, error: { code: "FORBIDDEN", message: "You are not authorized to view this ticket." } });
    }

    if (ticket.student_id === studentId && Number(ticket.student_unread_count || 0) > 0) {
      await query("UPDATE course_tickets SET student_unread_count = 0 WHERE id = ?", [ticketId]).catch(() => {});
    }

    const [messages]: [any[], any] = await query(
      `SELECT id, ticket_id, sender_id, sender_name, sender_role, message,
              attachment_name, attachment_path, attachment_mime, attachment_size, created_at
       FROM course_ticket_messages
       WHERE ticket_id = ?
       ORDER BY created_at ASC`,
      [ticketId]
    );

    return res.json({
      success: true,
      data: {
        id: ticket.id,
        ticketNumber: ticket.ticket_number,
        courseId: ticket.course_id,
        courseTitle: ticket.course_title,
        studentId: ticket.student_id,
        teacherId: ticket.teacher_id,
        teacherName: ticket.teacher_name || "Course Instructor",
        subject: ticket.subject,
        status: ticket.status,
        unreadCount: 0,
        lastMessageAt: ticket.last_message_at || ticket.created_at,
        createdAt: ticket.created_at,
        messages: messages.map((m: any) => ({
          id: m.id,
          senderId: m.sender_id,
          senderName: m.sender_name,
          senderRole: m.sender_role,
          message: m.message,
          attachmentName: m.attachment_name ? repairMojibakeFilename(m.attachment_name) : null,
          attachmentMime: m.attachment_mime || null,
          attachmentSize: m.attachment_size || null,
          attachmentUrl: m.attachment_path ? `/api/files/tickets/${m.id}` : null,
          createdAt: m.created_at
        }))
      }
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// POST /api/student/tickets/:id/reply
router.post("/tickets/:id/reply", handleUpload(uploadTicketAttachment.single("attachment")), async (req: Request, res: Response) => {
  const file = req.file;
  try {
    const studentId = req.user!.id;
    const studentName = req.user!.name || "Student";
    const ticketId = req.params.id;
    const { message } = req.body;

    if (!message || !String(message).trim()) {
      cleanupUploadedFiles(file);
      return res.status(400).json({ success: false, error: { code: "VALIDATION_ERROR", message: "Reply message is required." } });
    }

    const [rows]: [any[], any] = await query(
      `SELECT t.*, c.title as course_title
       FROM course_tickets t
       INNER JOIN courses c ON t.course_id = c.id
       WHERE t.id = ? AND t.deleted_at IS NULL
       LIMIT 1`,
      [ticketId]
    );
    if (rows.length === 0) {
      cleanupUploadedFiles(file);
      return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Ticket not found." } });
    }
    const ticket = rows[0];
    if (ticket.student_id !== studentId) {
      cleanupUploadedFiles(file);
      return res.status(403).json({ success: false, error: { code: "FORBIDDEN", message: "You are not authorized to reply to this ticket." } });
    }
    if (ticket.status === "Closed") {
      cleanupUploadedFiles(file);
      return res.status(400).json({ success: false, error: { code: "TICKET_CLOSED", message: "This ticket is closed and cannot receive new replies." } });
    }

    const msgId = `tmsg-${Date.now()}-${crypto.randomBytes(4).toString("hex")}`;
    const attachmentPath = file ? path.join("tickets", file.filename) : null;
    const attachmentSize = file ? formatBytesLabel(file.size) : null;

    await query(
      `INSERT INTO course_ticket_messages (id, ticket_id, sender_id, sender_name, sender_role, message, attachment_name, attachment_path, attachment_mime, attachment_size, is_read)
       VALUES (?, ?, ?, ?, 'Student', ?, ?, ?, ?, ?, 0)`,
      [
        msgId,
        ticketId,
        studentId,
        studentName,
        String(message).trim(),
        file ? file.originalname : null,
        attachmentPath,
        file ? file.mimetype : null,
        attachmentSize
      ]
    );

    await query(
      `UPDATE course_tickets
       SET status = 'Waiting for Teacher', teacher_unread_count = COALESCE(teacher_unread_count, 0) + 1, last_message_at = NOW(), updated_at = NOW()
       WHERE id = ?`,
      [ticketId]
    );

    if (ticket.teacher_id) {
      await query(
        `INSERT INTO notifications (user_id, recipient_id, type, title, message, link, is_read, read_status)
         VALUES (?, ?, 'Ticket', ?, ?, '#teacher', 0, 0)`,
        [
          ticket.teacher_id,
          ticket.teacher_id,
          `Student Reply (${ticket.ticket_number}): ${ticket.subject}`,
          `${studentName} replied to ticket ${ticket.ticket_number} in ${ticket.course_title}.`
        ]
      ).catch(() => {});
    }

    return res.status(201).json({
      success: true,
      data: {
        id: msgId,
        ticketId,
        senderId: studentId,
        senderName: studentName,
        senderRole: "Student",
        message: String(message).trim(),
        attachmentName: file ? file.originalname : null,
        attachmentMime: file ? file.mimetype : null,
        attachmentSize,
        attachmentUrl: attachmentPath ? `/api/files/tickets/${msgId}` : null,
        createdAt: new Date().toISOString(),
        ticketStatus: "Waiting for Teacher"
      }
    });
  } catch (err: any) {
    cleanupUploadedFiles(file);
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// -------------------------------------------------------------
// GET /api/student/messages (Student Inbox Full Conversation Threads from MySQL)
// -------------------------------------------------------------
router.get("/messages", async (req: Request, res: Response) => {
  try {
    const studentId = req.user!.id;

    const [rows]: [any[], any] = await query(`
      SELECT 
        m.id,
        m.reply_to_id,
        m.sender_id,
        m.sender_name,
        m.sender_role,
        m.recipient_type,
        m.recipient_id,
        m.recipient_name,
        m.subject,
        m.content,
        m.attachments_json,
        m.conversation_status,
        m.closed_at,
        m.closed_by,
        m.created_at,
        COALESCE(r.is_read, 0) as is_read
      FROM internal_messages m
      LEFT JOIN internal_message_recipients r ON m.id = r.message_id AND r.recipient_id = ?
      WHERE (
        r.recipient_id = ?
        OR m.recipient_type = 'AllStudents'
        OR (m.recipient_type = 'Individual' AND m.recipient_id = ?)
        OR m.sender_id = ?
      )
        AND m.reply_to_id IS NULL
      ORDER BY m.created_at DESC
      LIMIT 100
    `, [studentId, studentId, studentId, studentId]);

    const formatted = [];
    for (const r of rows) {
      const [replyRows]: [any[], any] = await query(`
        SELECT
          m.id,
          m.sender_id,
          m.sender_name,
          m.sender_role,
          m.content,
          m.attachments_json,
          m.created_at,
          COALESCE(rr.is_read, 0) as is_read
        FROM internal_messages m
        LEFT JOIN internal_message_recipients rr ON m.id = rr.message_id AND rr.recipient_id = ?
        WHERE m.reply_to_id = ?
        ORDER BY m.created_at ASC
      `, [studentId, r.id]);

      const d = new Date(r.created_at);
      const dateStr = d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
      const roleSuffix = r.sender_role === "admin" ? " (Academy Admin)" : r.sender_role === "teacher" ? " (Instructor)" : "";

      let parsedRootAttachments: any[] = [];
      if (r.attachments_json) {
        try {
          parsedRootAttachments = typeof r.attachments_json === "string" ? JSON.parse(r.attachments_json) : r.attachments_json;
        } catch {
          parsedRootAttachments = [];
        }
      }

      const formattedReplies = (replyRows || []).map((rep: any) => {
        const repDate = new Date(rep.created_at);
        let repAttachments: any[] = [];
        if (rep.attachments_json) {
          try {
            repAttachments = typeof rep.attachments_json === "string" ? JSON.parse(rep.attachments_json) : rep.attachments_json;
          } catch {
            repAttachments = [];
          }
        }
        return {
          id: rep.id,
          senderId: rep.sender_id,
          senderName: rep.sender_name || (rep.sender_role === "admin" ? "Administrator" : rep.sender_role === "teacher" ? "Instructor" : "Student"),
          senderRole: rep.sender_role || "admin",
          content: rep.content,
          date: repDate.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit" }),
          timestamp: rep.created_at instanceof Date ? rep.created_at.toISOString() : String(rep.created_at),
          isFromMe: rep.sender_id === studentId,
          read: rep.sender_id === studentId ? true : Boolean(rep.is_read),
          attachments: repAttachments
        };
      });

      const isRootFromMe = r.sender_id === studentId;
      const rootRead = isRootFromMe ? true : Boolean(r.is_read);
      const hasUnreadIncomingReply = formattedReplies.some((rep) => !rep.isFromMe && !rep.read);
      const isConversationRead = rootRead && !hasUnreadIncomingReply;

      const lastActivityTs = formattedReplies.length > 0
        ? formattedReplies[formattedReplies.length - 1].timestamp
        : (r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at));

      formatted.push({
        id: r.id,
        from: isRootFromMe ? `To: ${r.recipient_name || "Academy Admin"}` : `${r.sender_name}${roleSuffix}`,
        senderId: r.sender_id,
        senderName: r.sender_name,
        senderRole: r.sender_role,
        isFromMe: isRootFromMe,
        subject: r.subject,
        body: r.content,
        content: r.content,
        date: dateStr,
        timestamp: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
        lastUpdated: lastActivityTs,
        read: isConversationRead,
        conversationStatus: (r.conversation_status || "open").toLowerCase() === "closed" ? "closed" : "open",
        closedAt: r.closed_at ? (r.closed_at instanceof Date ? r.closed_at.toISOString() : String(r.closed_at)) : null,
        attachments: parsedRootAttachments,
        replies: formattedReplies
      });
    }

    formatted.sort((a, b) => new Date(b.lastUpdated).getTime() - new Date(a.lastUpdated).getTime());

    return res.json({ success: true, data: formatted });
  } catch (err: any) {
    console.error("[Student Get Messages Error]:", err);
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// Helper to verify whether a student is an authorized participant of a root conversation
async function verifyStudentConversationAccess(messageId: string, studentId: string) {
  const [msgRows]: [any[], any] = await query("SELECT * FROM internal_messages WHERE id = ?", [messageId]);
  if (msgRows.length === 0) return { found: false, authorized: false, root: null as any };

  let root = msgRows[0];
  if (root.reply_to_id) {
    const [rootRows]: [any[], any] = await query("SELECT * FROM internal_messages WHERE id = ?", [root.reply_to_id]);
    if (rootRows.length > 0) root = rootRows[0];
  }

  const isDirectParticipant =
    root.sender_id === studentId ||
    (root.recipient_type === "Individual" && root.recipient_id === studentId) ||
    root.recipient_type === "AllStudents";

  if (isDirectParticipant) {
    return { found: true, authorized: true, root };
  }

  const [recRows]: [any[], any] = await query(
    "SELECT id FROM internal_message_recipients WHERE message_id = ? AND recipient_id = ?",
    [root.id, studentId]
  );
  if (recRows.length > 0) {
    return { found: true, authorized: true, root };
  }

  const [replyRecRows]: [any[], any] = await query(`
    SELECT r.id
    FROM internal_message_recipients r
    INNER JOIN internal_messages m ON r.message_id = m.id
    WHERE m.reply_to_id = ? AND r.recipient_id = ?
    LIMIT 1
  `, [root.id, studentId]);

  return { found: true, authorized: replyRecRows.length > 0, root };
}

// -------------------------------------------------------------
// PATCH /api/student/messages/:id/read
// -------------------------------------------------------------
router.patch("/messages/:id/read", async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const studentId = req.user!.id;

    const access = await verifyStudentConversationAccess(id, studentId);
    if (!access.found) {
      return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Message not found." } });
    }
    if (!access.authorized) {
      return res.status(403).json({ success: false, error: { code: "FORBIDDEN", message: "You are not authorized to access this conversation." } });
    }

    const rootId = access.root.id;
    const [replyIds]: [any[], any] = await query("SELECT id FROM internal_messages WHERE reply_to_id = ?", [rootId]);
    const threadMsgIds = [rootId, ...(replyIds || []).map((r: any) => r.id)];

    for (const msgId of threadMsgIds) {
      const [existing]: [any[], any] = await query(
        "SELECT id FROM internal_message_recipients WHERE message_id = ? AND recipient_id = ?",
        [msgId, studentId]
      );
      if (existing.length > 0) {
        await query(
          "UPDATE internal_message_recipients SET is_read = 1, read_at = NOW() WHERE message_id = ? AND recipient_id = ?",
          [msgId, studentId]
        );
      } else if (msgId === rootId && access.root.sender_id !== studentId) {
        await query(
          "INSERT INTO internal_message_recipients (message_id, recipient_id, is_read, read_at) VALUES (?, ?, 1, NOW())",
          [msgId, studentId]
        );
      }
    }

    return res.json({ success: true, message: "Conversation marked as read." });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// -------------------------------------------------------------
// POST /api/student/messages/:id/reply
// -------------------------------------------------------------
router.post("/messages/:id/reply", async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { replyText } = req.body;
    const studentId = req.user!.id;
    const studentName = req.user!.name || "Student";

    if (!replyText || !String(replyText).trim()) {
      return res.status(400).json({ success: false, error: { code: "REPLY_EMPTY", message: "Reply text is required." } });
    }

    const access = await verifyStudentConversationAccess(id, studentId);
    if (!access.found || !access.root) {
      return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Original message not found." } });
    }
    if (!access.authorized) {
      return res.status(403).json({
        success: false,
        error: { code: "FORBIDDEN", message: "You are not authorized to reply to this conversation." }
      });
    }

    const root = access.root;
    if ((root.conversation_status || "open").toLowerCase() === "closed") {
      return res.status(403).json({
        success: false,
        error: {
          code: "CONVERSATION_CLOSED",
          message: "This conversation has been closed by an administrator and can no longer receive replies."
        }
      });
    }

    // Resolve recipient: never reply to self
    let targetUserId = root.sender_id !== studentId
      ? root.sender_id
      : (root.recipient_id && root.recipient_id !== studentId ? root.recipient_id : "admin-1");
    let targetName = root.sender_id !== studentId ? (root.sender_name || "Administrator") : (root.recipient_name || "Administrator");

    if (!targetUserId || targetUserId === studentId) {
      const [admins]: [any[], any] = await query("SELECT id, name FROM users WHERE role_id = 1 AND deleted_at IS NULL LIMIT 1");
      targetUserId = admins[0]?.id || "admin-1";
      targetName = admins[0]?.name || "Administrator";
    }

    const replyId = `rep_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`;
    const cleanReply = String(replyText).trim();

    await query(`
      INSERT INTO internal_messages (id, reply_to_id, sender_id, sender_name, sender_role, recipient_type, recipient_id, recipient_name, subject, content)
      VALUES (?, ?, ?, ?, 'student', 'Individual', ?, ?, ?, ?)
    `, [replyId, root.id, studentId, studentName, targetUserId, targetName, `Re: ${root.subject}`, cleanReply]);

    await query(`
      INSERT INTO internal_message_recipients (message_id, recipient_id, is_read)
      VALUES (?, ?, 0)
    `, [replyId, targetUserId]);

    await query(`
      INSERT INTO notifications (user_id, type, title, message)
      VALUES (?, 'message', ?, ?)
    `, [targetUserId, `Student Reply: ${root.subject}`, `${studentName} replied: "${cleanReply.substring(0, 100)}"`]).catch(() => {});

    const nowIso = new Date().toISOString();
    const nowDisplay = new Date().toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit"
    });

    return res.status(201).json({
      success: true,
      message: "Reply saved and dispatched successfully.",
      data: {
        id: replyId,
        threadId: root.id,
        senderId: studentId,
        senderName: studentName,
        senderRole: "student",
        content: cleanReply,
        date: nowDisplay,
        timestamp: nowIso,
        isFromMe: true,
        attachments: []
      }
    });
  } catch (err: any) {
    console.error("[Student Reply Error]:", err);
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// -------------------------------------------------------------
// POST /api/student/messages/send (Student Sends Message to Admin/Teacher)
// -------------------------------------------------------------
router.post("/messages/send", async (req: Request, res: Response) => {
  try {
    const studentId = req.user!.id;
    const studentName = req.user!.name || "Student";
    const { targetUserId, subject, content } = req.body;

    if (!subject || !subject.trim() || !content || !content.trim()) {
      return res.status(400).json({ success: false, error: { code: "VALIDATION_ERROR", message: "Subject and message are required." } });
    }

    const targetRecipientId = targetUserId || "admin-1";
    const [recipientUser]: [any[], any] = await query("SELECT name FROM users WHERE id = ?", [targetRecipientId]);
    const recipientName = recipientUser.length > 0 ? recipientUser[0].name : "Administrator";

    const messageId = `msg_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`;

    await query(`
      INSERT INTO internal_messages (id, sender_id, sender_name, sender_role, recipient_type, recipient_id, recipient_name, subject, content)
      VALUES (?, ?, ?, 'student', 'Individual', ?, ?, ?, ?)
    `, [messageId, studentId, studentName, targetRecipientId, recipientName, subject.trim(), content.trim()]);

    await query(`
      INSERT INTO internal_message_recipients (message_id, recipient_id, is_read)
      VALUES (?, ?, 0)
    `, [messageId, targetRecipientId]);

    await query(`
      INSERT INTO notifications (user_id, type, title, message)
      VALUES (?, 'message', ?, ?)
    `, [targetRecipientId, `Student Inquiry: ${subject.trim()}`, `${studentName}: "${content.trim().substring(0, 100)}"`]);

    return res.json({ success: true, data: { id: messageId, message: "Inquiry sent successfully." } });
  } catch (err: any) {
    console.error("[Student Send Message Error]:", err);
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

function computeStudentExamAvailability(exam: any, attempts: any[], nowMs: number) {
  const inProgress = attempts.find((a) => a.status === "In Progress");
  const submitted = attempts.filter((a) => a.status !== "In Progress");
  const maxAttempts = Math.max(1, Number(exam.maxAttempts || 1));
  const usedAttempts = submitted.length;
  const remainingAttempts = Math.max(0, maxAttempts - usedAttempts);

  if (inProgress) {
    return { availability: "in_progress" as const, usedAttempts, remainingAttempts, activeAttemptId: inProgress.id };
  }
  if (exam.status === "Closed" || exam.status === "Graded") {
    return { availability: "closed" as const, usedAttempts, remainingAttempts, activeAttemptId: null };
  }
  if (exam.startAt && nowMs < new Date(exam.startAt).getTime()) {
    return { availability: "upcoming" as const, usedAttempts, remainingAttempts, activeAttemptId: null };
  }
  if (exam.endAt && nowMs > new Date(exam.endAt).getTime() && !exam.allowLateSubmissions) {
    return { availability: "closed" as const, usedAttempts, remainingAttempts, activeAttemptId: null };
  }
  if (usedAttempts >= maxAttempts) {
    return { availability: "limit_reached" as const, usedAttempts, remainingAttempts, activeAttemptId: null };
  }
  return { availability: "open" as const, usedAttempts, remainingAttempts, activeAttemptId: null };
}

function formatStudentAttemptSummary(a: any) {
  const released = Boolean(Number(a.results_released || 0));
  return {
    id: String(a.id),
    attemptNumber: Number(a.attempt_number || 1),
    status: a.status,
    startedAt: dbDateTimeToIso(a.started_at),
    expiresAt: dbDateTimeToIso(a.expires_at),
    submittedAt: dbDateTimeToIso(a.submitted_at),
    isLate: Boolean(Number(a.is_late || 0)),
    autoSubmitted: Boolean(Number(a.auto_submitted || 0)),
    requiresManualGrading: Boolean(Number(a.requires_manual_grading || 0)),
    resultsReleased: released,
    maxPoints: Number(a.max_points ?? 100),
    score: released ? Number(a.total_score ?? 0) : null,
    autoScore: released ? Number(a.auto_score ?? 0) : null,
    manualScore: released ? Number(a.manual_score ?? 0) : null,
    passed: released && a.passed !== null && a.passed !== undefined ? Boolean(Number(a.passed)) : null,
    feedback: released ? (a.teacher_feedback || "") : "",
    gradedAt: released ? dbDateTimeToIso(a.graded_at) : null,
  };
}

// -------------------------------------------------------------
// GET /api/student/exams (Published & approved exams for enrolled courses)
// -------------------------------------------------------------
router.get("/exams", async (req: Request, res: Response) => {
  try {
    const studentId = req.user!.id;

    // Auto-expire any timed-out active attempts before building list
    const [activeAttempts]: [any[], any] = await query(
      "SELECT id, exam_id, status, expires_at FROM exam_attempts WHERE student_id = ? AND status = 'In Progress'",
      [studentId]
    ).catch(() => [[], null]);

    for (const att of activeAttempts || []) {
      await expireAttemptIfTimedOut(String(att.exam_id), att).catch(() => {});
    }

    const [rows]: [any[], any] = await query(`
      SELECT e.*, c.title as course_title, c.teacher_id as course_teacher_id, u.name as teacher_name,
             es.id as submission_id, es.score as student_score, es.passed as student_passed,
             es.status as submission_status, es.results_released as submission_released,
             es.submitted_at as student_submitted_at, es.feedback as student_feedback
      FROM exams e
      INNER JOIN enrollments en ON e.course_id = en.course_id AND en.student_id = ? AND en.status IN ('Active', 'Completed')
      INNER JOIN courses c ON e.course_id = c.id AND c.deleted_at IS NULL
      LEFT JOIN users u ON COALESCE(e.teacher_id, c.teacher_id) = u.id
      LEFT JOIN exam_submissions es ON e.id = es.exam_id AND es.student_id = ?
      WHERE e.deleted_at IS NULL
        AND e.status IN ('Published', 'Closed', 'Graded')
        AND (e.approval_status = 'Approved' OR e.approval_status IS NULL)
      ORDER BY CASE WHEN e.end_at IS NULL THEN 1 ELSE 0 END, e.end_at ASC, e.due_date ASC, e.created_at DESC
    `, [studentId, studentId]);

    const examIds = (rows || []).map((r: any) => String(r.id));
    const qCountMap = new Map<string, number>();
    const attemptsByExam = new Map<string, any[]>();

    if (examIds.length > 0) {
      const ph = examIds.map(() => "?").join(",");
      const [qCounts]: [any[], any] = await query(
        `SELECT exam_id, COUNT(*) as cnt FROM exam_questions WHERE exam_id IN (${ph}) GROUP BY exam_id`,
        examIds
      ).catch(() => [[], null]);
      for (const q of qCounts || []) {
        qCountMap.set(String(q.exam_id), Number(q.cnt || 0));
      }

      const [attRows]: [any[], any] = await query(
        `SELECT * FROM exam_attempts WHERE student_id = ? AND exam_id IN (${ph}) ORDER BY attempt_number DESC`,
        [studentId, ...examIds]
      ).catch(() => [[], null]);
      for (const a of attRows || []) {
        const eid = String(a.exam_id);
        if (!attemptsByExam.has(eid)) attemptsByExam.set(eid, []);
        attemptsByExam.get(eid)!.push(formatStudentAttemptSummary(a));
      }
    }

    const nowMs = Date.now();
    const formatted = (rows || []).map((r: any) => {
      const base = formatExamRowBase(r);
      const attempts = attemptsByExam.get(base.id) || [];
      const avail = computeStudentExamAvailability(base, attempts, nowMs);

      const submittedAttempts = attempts.filter((a) => a.status !== "In Progress");
      const releasedAttempts = submittedAttempts.filter((a) => a.resultsReleased);
      const bestReleased = releasedAttempts.length > 0
        ? [...releasedAttempts].sort((a, b) => Number(b.score || 0) - Number(a.score || 0))[0]
        : null;
      const latestSubmitted = submittedAttempts[0] || null;

      let submission: any = null;
      if (bestReleased) {
        submission = {
          id: bestReleased.id,
          attemptId: bestReleased.id,
          score: bestReleased.score,
          passed: bestReleased.passed,
          status: "Graded",
          resultsReleased: true,
          submittedAt: bestReleased.submittedAt,
          feedback: bestReleased.feedback,
        };
      } else if (latestSubmitted) {
        submission = {
          id: latestSubmitted.id,
          attemptId: latestSubmitted.id,
          score: null,
          passed: null,
          status: "Pending Evaluation",
          resultsReleased: false,
          submittedAt: latestSubmitted.submittedAt,
          feedback: "",
        };
      } else if (r.submission_id) {
        const legacyReleased =
          r.submission_status === "Graded" &&
          (r.submission_released === undefined || r.submission_released === null || Number(r.submission_released) === 1);
        submission = {
          id: r.submission_id,
          score: legacyReleased ? r.student_score : null,
          passed: legacyReleased ? Boolean(r.student_passed) : null,
          status: legacyReleased ? "Graded" : (r.submission_status || "Pending Evaluation"),
          resultsReleased: legacyReleased,
          submittedAt: r.student_submitted_at,
          feedback: legacyReleased ? r.student_feedback : "",
        };
      }

      return {
        ...base,
        questionsCount: qCountMap.get(base.id) ?? 0,
        availability: avail.availability,
        usedAttempts: avail.usedAttempts,
        remainingAttempts: avail.remainingAttempts,
        activeAttemptId: avail.activeAttemptId,
        attempts,
        submission,
        serverNow: new Date(nowMs).toISOString(),
      };
    });

    return res.json({ success: true, data: formatted });
  } catch (err: any) {
    console.error("[Student Exams Error]:", err);
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// -------------------------------------------------------------
// GET /api/student/exams/:id (Pre-exam summary & attempt history; NO questions or keys)
// -------------------------------------------------------------
router.get("/exams/:id", async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const studentId = req.user!.id;

    const fullExam = await getExamWithQuestions(id);
    if (
      !fullExam ||
      !["Published", "Closed", "Graded"].includes(fullExam.status) ||
      (fullExam.approvalStatus && fullExam.approvalStatus !== "Approved")
    ) {
      return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Exam not found or not available." } });
    }

    const [enrollRows]: [any[], any] = await query(
      "SELECT id FROM enrollments WHERE student_id = ? AND course_id = ? AND status IN ('Active', 'Completed') LIMIT 1",
      [studentId, fullExam.courseId]
    );
    if (enrollRows.length === 0) {
      return res.status(403).json({
        success: false,
        error: { code: "FORBIDDEN", message: "You are not enrolled in the course for this examination." },
      });
    }

    const [activeAtts]: [any[], any] = await query(
      "SELECT * FROM exam_attempts WHERE exam_id = ? AND student_id = ? AND status = 'In Progress'",
      [id, studentId]
    );
    for (const a of activeAtts || []) {
      await expireAttemptIfTimedOut(id, a).catch(() => {});
    }

    const [attRows]: [any[], any] = await query(
      "SELECT * FROM exam_attempts WHERE exam_id = ? AND student_id = ? ORDER BY attempt_number DESC",
      [id, studentId]
    );
    const attempts = (attRows || []).map(formatStudentAttemptSummary);
    const avail = computeStudentExamAvailability(fullExam, attempts, Date.now());

    // Never expose questions or answer keys in GET /exams/:id
    const { questions: _omit, ...examSummary } = fullExam as any;

    return res.json({
      success: true,
      data: {
        ...examSummary,
        questionsCount: Array.isArray(fullExam.questions) ? fullExam.questions.length : 0,
        availability: avail.availability,
        usedAttempts: avail.usedAttempts,
        remainingAttempts: avail.remainingAttempts,
        activeAttemptId: avail.activeAttemptId,
        attempts,
        serverNow: new Date().toISOString(),
      },
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// -------------------------------------------------------------
// POST /api/student/exams/:id/start (Start new attempt or resume In Progress attempt)
// -------------------------------------------------------------
router.post("/exams/:id/start", async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const studentId = req.user!.id;

    const fullExam = await getExamWithQuestions(id);
    if (
      !fullExam ||
      !["Published", "Closed"].includes(fullExam.status) ||
      (fullExam.approvalStatus && fullExam.approvalStatus !== "Approved")
    ) {
      return res.status(404).json({
        success: false,
        error: { code: "NOT_FOUND", message: "Examination not found or not currently published." },
      });
    }

    const [enrollRows]: [any[], any] = await query(
      "SELECT id FROM enrollments WHERE student_id = ? AND course_id = ? AND status IN ('Active', 'Completed') LIMIT 1",
      [studentId, fullExam.courseId]
    );
    if (enrollRows.length === 0) {
      return res.status(403).json({
        success: false,
        error: { code: "FORBIDDEN", message: "You are not enrolled in the course for this examination." },
      });
    }

    // Expire any stale In Progress attempt first
    const [inProgRows]: [any[], any] = await query(
      "SELECT * FROM exam_attempts WHERE exam_id = ? AND student_id = ? AND status = 'In Progress' ORDER BY attempt_number DESC",
      [id, studentId]
    );
    for (const row of inProgRows || []) {
      await expireAttemptIfTimedOut(id, row);
    }

    const [stillInProg]: [any[], any] = await query(
      "SELECT * FROM exam_attempts WHERE exam_id = ? AND student_id = ? AND status = 'In Progress' ORDER BY attempt_number DESC LIMIT 1",
      [id, studentId]
    );

    if (stillInProg.length > 0) {
      const existing = stillInProg[0];
      const questionOrder = parseJsonSafe<string[]>(existing.question_order_json, []);
      const optionOrder = parseJsonSafe<Record<string, string[]>>(existing.option_order_json, {});
      const detail = await getAttemptDetail(String(existing.id), { includeAnswerKeys: false, forStudent: true });
      return res.json({
        success: true,
        resumed: true,
        data: {
          attempt: detail,
          exam: sanitizeExamForStudent(fullExam, { questionOrder, optionOrder }),
        },
      });
    }

    if (fullExam.status !== "Published") {
      return res.status(400).json({
        success: false,
        error: { code: "EXAM_CLOSED", message: "This examination is closed and no longer accepts new attempts." },
      });
    }

    if (!Array.isArray(fullExam.questions) || fullExam.questions.length === 0) {
      return res.status(400).json({
        success: false,
        error: { code: "NO_QUESTIONS", message: "This examination does not have any questions configured yet." },
      });
    }

    const nowMs = Date.now();
    if (fullExam.startAt && nowMs < new Date(fullExam.startAt).getTime()) {
      return res.status(400).json({
        success: false,
        error: { code: "EXAM_NOT_STARTED", message: "This examination has not opened yet." },
      });
    }

    let isLate = false;
    if (fullExam.endAt && nowMs > new Date(fullExam.endAt).getTime()) {
      if (!fullExam.allowLateSubmissions) {
        return res.status(400).json({
          success: false,
          error: { code: "EXAM_WINDOW_CLOSED", message: "The availability window for this examination has closed." },
        });
      }
      isLate = true;
    }

    const [attemptCountRows]: [any[], any] = await query(
      "SELECT COUNT(*) as total, COALESCE(MAX(attempt_number), 0) as max_num FROM exam_attempts WHERE exam_id = ? AND student_id = ?",
      [id, studentId]
    );
    const totalPrev = Number(attemptCountRows[0]?.total || 0);
    const maxNum = Number(attemptCountRows[0]?.max_num || 0);
    const maxAttempts = Math.max(1, Number(fullExam.maxAttempts || 1));

    if (totalPrev >= maxAttempts) {
      return res.status(409).json({
        success: false,
        error: { code: "ATTEMPT_LIMIT_REACHED", message: `You have reached the maximum allowed attempts (${maxAttempts}) for this examination.` },
      });
    }

    const durationMs = Math.max(1, Number(fullExam.durationMinutes || 60)) * 60 * 1000;
    let expiresAtMs = nowMs + durationMs;
    if (fullExam.endAt && !fullExam.allowLateSubmissions) {
      const endMs = new Date(fullExam.endAt).getTime();
      if (endMs > nowMs) {
        expiresAtMs = Math.min(expiresAtMs, endMs);
      }
    }

    const startedAtSql = toSqlDateTime(new Date(nowMs))!;
    const expiresAtSql = toSqlDateTime(new Date(expiresAtMs))!;
    const order = buildAttemptOrder(fullExam);
    const attemptId = `eatt-${Date.now()}-${crypto.randomBytes(4).toString("hex")}`;

    const pool = getDbPool();
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      await conn.query(
        `INSERT INTO exam_attempts (
          id, exam_id, student_id, attempt_number, status, started_at, expires_at,
          is_late, max_points, question_order_json, option_order_json, current_question_index
        ) VALUES (?, ?, ?, ?, 'In Progress', ?, ?, ?, ?, ?, ?, 0)`,
        [
          attemptId,
          id,
          studentId,
          maxNum + 1,
          startedAtSql,
          expiresAtSql,
          isLate ? 1 : 0,
          Number(fullExam.maxPoints || 100),
          JSON.stringify(order.questionOrder),
          JSON.stringify(order.optionOrder),
        ]
      );
      await conn.commit();
    } catch (txErr) {
      await conn.rollback().catch(() => {});
      throw txErr;
    } finally {
      conn.release();
    }

    const detail = await getAttemptDetail(attemptId, { includeAnswerKeys: false, forStudent: true });
    return res.status(201).json({
      success: true,
      resumed: false,
      data: {
        attempt: detail,
        exam: sanitizeExamForStudent(fullExam, order),
      },
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// -------------------------------------------------------------
// PUT /api/student/exams/:id/attempts/:attemptId/answer (Save/auto-save single answer)
// -------------------------------------------------------------
router.put("/exams/:id/attempts/:attemptId/answer", async (req: Request, res: Response) => {
  try {
    const { id, attemptId } = req.params;
    const studentId = req.user!.id;
    const { questionId, selectedOptionIds, booleanAnswer, textAnswer, currentQuestionIndex } = req.body || {};

    const fullExam = await getExamWithQuestions(id);
    if (!fullExam) {
      return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Exam not found." } });
    }

    const [enrollRows]: [any[], any] = await query(
      "SELECT id FROM enrollments WHERE student_id = ? AND course_id = ? AND status IN ('Active', 'Completed') LIMIT 1",
      [studentId, fullExam.courseId]
    );
    if (enrollRows.length === 0) {
      return res.status(403).json({ success: false, error: { code: "FORBIDDEN", message: "Not enrolled in this course." } });
    }

    const [attRows]: [any[], any] = await query(
      "SELECT * FROM exam_attempts WHERE id = ? AND exam_id = ? AND student_id = ? LIMIT 1",
      [attemptId, id, studentId]
    );
    if (attRows.length === 0) {
      return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Attempt not found." } });
    }
    const attempt = attRows[0];

    if (attempt.status !== "In Progress") {
      return res.status(409).json({
        success: false,
        error: { code: "ATTEMPT_ALREADY_SUBMITTED", message: "This attempt has already been submitted and cannot be modified." },
      });
    }

    const expiredRes = await expireAttemptIfTimedOut(id, attempt);
    if (expiredRes) {
      return res.status(409).json({
        success: false,
        error: { code: "ATTEMPT_EXPIRED", message: "Exam time expired. Your saved answers were automatically submitted." },
        data: expiredRes,
      });
    }

    const q = (fullExam.questions || []).find((item: any) => String(item.id) === String(questionId));
    if (!q) {
      return res.status(400).json({
        success: false,
        error: { code: "INVALID_QUESTION", message: "Question does not belong to this examination." },
      });
    }

    const questionOrder = parseJsonSafe<string[]>(attempt.question_order_json, []);
    const qPos = questionOrder.length > 0
      ? questionOrder.findIndex((qid) => String(qid) === String(q.id))
      : (fullExam.questions || []).findIndex((item: any) => String(item.id) === String(q.id));

    if (!fullExam.allowBackNavigation && qPos >= 0 && qPos < Number(attempt.current_question_index || 0)) {
      return res.status(403).json({
        success: false,
        error: { code: "BACK_NAVIGATION_LOCKED", message: "Returning to previous questions is disabled for this exam." },
      });
    }

    // Sanitize & validate answer values against question type
    let sanitizedOptionIds: string[] = [];
    let sanitizedBool: number | null = null;
    let sanitizedText: string | null = null;

    if (q.questionType === "multiple_choice" || q.questionType === "multiple_select") {
      const validOptIds = new Set((q.options || []).map((o: any) => String(o.id)));
      const rawIds = Array.isArray(selectedOptionIds) ? selectedOptionIds.map((x: any) => String(x)) : [];
      sanitizedOptionIds = rawIds.filter((oid) => validOptIds.has(oid));
      if (q.questionType === "multiple_choice" && sanitizedOptionIds.length > 1) {
        sanitizedOptionIds = [sanitizedOptionIds[0]];
      }
    } else if (q.questionType === "true_false") {
      if (booleanAnswer === true || booleanAnswer === false) {
        sanitizedBool = booleanAnswer ? 1 : 0;
      }
    } else if (q.questionType === "short_answer" || q.questionType === "descriptive") {
      sanitizedText = textAnswer !== undefined && textAnswer !== null ? String(textAnswer) : "";
    }

    const nowSql = toSqlDateTime(new Date())!;
    const [existingAns]: [any[], any] = await query(
      "SELECT id FROM exam_attempt_answers WHERE attempt_id = ? AND question_id = ? LIMIT 1",
      [attemptId, q.id]
    );

    if (existingAns.length > 0) {
      await query(
        `UPDATE exam_attempt_answers
         SET selected_option_ids_json = ?,
             boolean_answer = ?,
             text_answer = ?,
             answered_at = ?
         WHERE id = ?`,
        [
          sanitizedOptionIds.length > 0 ? JSON.stringify(sanitizedOptionIds) : null,
          sanitizedBool,
          sanitizedText,
          nowSql,
          existingAns[0].id,
        ]
      );
    } else {
      const ansId = `eaa-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`;
      await query(
        `INSERT INTO exam_attempt_answers (
          id, attempt_id, exam_id, question_id, selected_option_ids_json, boolean_answer, text_answer, max_points, answered_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          ansId,
          attemptId,
          id,
          q.id,
          sanitizedOptionIds.length > 0 ? JSON.stringify(sanitizedOptionIds) : null,
          sanitizedBool,
          sanitizedText,
          Number(q.points || 0),
          nowSql,
        ]
      );
    }

    let nextIdx = Number(attempt.current_question_index || 0);
    if (currentQuestionIndex !== undefined && currentQuestionIndex !== null) {
      const reqIdx = Math.max(0, Math.min(Math.max(0, fullExam.questions.length - 1), Number(currentQuestionIndex) || 0));
      nextIdx = fullExam.allowBackNavigation ? reqIdx : Math.max(nextIdx, reqIdx);
      await query("UPDATE exam_attempts SET current_question_index = ? WHERE id = ?", [nextIdx, attemptId]);
    }

    return res.json({
      success: true,
      data: {
        questionId: q.id,
        currentQuestionIndex: nextIdx,
        savedAt: dbDateTimeToIso(nowSql),
      },
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// -------------------------------------------------------------
// POST /api/student/exams/:id/attempts/:attemptId/submit (Finalize & evaluate attempt)
// -------------------------------------------------------------
router.post("/exams/:id/attempts/:attemptId/submit", async (req: Request, res: Response) => {
  try {
    const { id, attemptId } = req.params;
    const studentId = req.user!.id;
    const { answers, autoSubmitted } = req.body || {};

    const fullExam = await getExamWithQuestions(id);
    if (!fullExam) {
      return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Exam not found." } });
    }

    const [enrollRows]: [any[], any] = await query(
      "SELECT id FROM enrollments WHERE student_id = ? AND course_id = ? AND status IN ('Active', 'Completed') LIMIT 1",
      [studentId, fullExam.courseId]
    );
    if (enrollRows.length === 0) {
      return res.status(403).json({ success: false, error: { code: "FORBIDDEN", message: "Not enrolled in this course." } });
    }

    const [attRows]: [any[], any] = await query(
      "SELECT * FROM exam_attempts WHERE id = ? AND exam_id = ? AND student_id = ? LIMIT 1",
      [attemptId, id, studentId]
    );
    if (attRows.length === 0) {
      return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Exam attempt not found." } });
    }
    const attempt = attRows[0];

    if (attempt.status !== "In Progress") {
      return res.status(409).json({
        success: false,
        error: { code: "ATTEMPT_ALREADY_SUBMITTED", message: "This attempt has already been submitted." },
      });
    }

    const expiresIso = dbDateTimeToIso(attempt.expires_at);
    const isExpired = expiresIso ? Date.now() > new Date(expiresIso).getTime() + 2000 : false;
    const isLateWindow = Boolean(fullExam.endAt && Date.now() > new Date(fullExam.endAt).getTime());

    const pool = getDbPool();
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();

      // Flush final answer batch ONLY if submission occurred before timer expiration
      if (!isExpired && answers && typeof answers === "object") {
        const entries: Array<[string, any]> = Array.isArray(answers)
          ? answers.map((item: any) => [String(item?.questionId || ""), item])
          : Object.entries(answers);

        const qMap = new Map<string, any>();
        for (const q of fullExam.questions || []) qMap.set(String(q.id), q);

        const nowSql = toSqlDateTime(new Date())!;
        for (const [qId, ansVal] of entries) {
          const q = qMap.get(String(qId));
          if (!q || !ansVal) continue;

          let sanitizedOptionIds: string[] = [];
          let sanitizedBool: number | null = null;
          let sanitizedText: string | null = null;

          if (q.questionType === "multiple_choice" || q.questionType === "multiple_select") {
            const validOptIds = new Set((q.options || []).map((o: any) => String(o.id)));
            const rawIds = Array.isArray(ansVal.selectedOptionIds) ? ansVal.selectedOptionIds.map((x: any) => String(x)) : [];
            sanitizedOptionIds = rawIds.filter((oid) => validOptIds.has(oid));
            if (q.questionType === "multiple_choice" && sanitizedOptionIds.length > 1) {
              sanitizedOptionIds = [sanitizedOptionIds[0]];
            }
          } else if (q.questionType === "true_false") {
            if (ansVal.booleanAnswer === true || ansVal.booleanAnswer === false) {
              sanitizedBool = ansVal.booleanAnswer ? 1 : 0;
            }
          } else if (q.questionType === "short_answer" || q.questionType === "descriptive") {
            sanitizedText = ansVal.textAnswer !== undefined && ansVal.textAnswer !== null ? String(ansVal.textAnswer) : "";
          }

          const [existingAns]: [any[], any] = await conn.query(
            "SELECT id FROM exam_attempt_answers WHERE attempt_id = ? AND question_id = ? LIMIT 1",
            [attemptId, q.id]
          );
          if (existingAns.length > 0) {
            await conn.query(
              `UPDATE exam_attempt_answers
               SET selected_option_ids_json = ?, boolean_answer = ?, text_answer = ?, answered_at = ?
               WHERE id = ?`,
              [
                sanitizedOptionIds.length > 0 ? JSON.stringify(sanitizedOptionIds) : null,
                sanitizedBool,
                sanitizedText,
                nowSql,
                existingAns[0].id,
              ]
            );
          } else {
            const ansId = `eaa-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`;
            await conn.query(
              `INSERT INTO exam_attempt_answers (
                id, attempt_id, exam_id, question_id, selected_option_ids_json, boolean_answer, text_answer, max_points, answered_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
              [
                ansId,
                attemptId,
                id,
                q.id,
                sanitizedOptionIds.length > 0 ? JSON.stringify(sanitizedOptionIds) : null,
                sanitizedBool,
                sanitizedText,
                Number(q.points || 0),
                nowSql,
              ]
            );
          }
        }
      }

      await evaluateAttemptSubmission(conn, fullExam, attemptId, {
        isLate: isLateWindow,
        autoSubmitted: isExpired || Boolean(autoSubmitted),
        submittedAtSql: isExpired && expiresIso ? toSqlDateTime(expiresIso) || undefined : undefined,
      });

      await conn.commit();
    } catch (txErr) {
      await conn.rollback().catch(() => {});
      throw txErr;
    } finally {
      conn.release();
    }

    const detail = await getAttemptDetail(attemptId, { includeAnswerKeys: false, forStudent: true });
    return res.json({
      success: true,
      data: detail,
      message: detail?.resultsReleased
        ? "Exam submitted and graded."
        : "Exam submitted successfully and is awaiting instructor evaluation.",
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// -------------------------------------------------------------
// GET /api/student/exams/:id/attempts/:attemptId (Review submitted attempt or resume)
// -------------------------------------------------------------
router.get("/exams/:id/attempts/:attemptId", async (req: Request, res: Response) => {
  try {
    const { id, attemptId } = req.params;
    const studentId = req.user!.id;

    const fullExam = await getExamWithQuestions(id);
    if (!fullExam) {
      return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Exam not found." } });
    }

    const [attRows]: [any[], any] = await query(
      "SELECT * FROM exam_attempts WHERE id = ? AND exam_id = ? AND student_id = ? LIMIT 1",
      [attemptId, id, studentId]
    );
    if (attRows.length === 0) {
      return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Attempt not found." } });
    }

    await expireAttemptIfTimedOut(id, attRows[0]).catch(() => {});
    const detail = await getAttemptDetail(attemptId, { includeAnswerKeys: false, forStudent: true });

    // Never expose correct keys while In Progress even on GET
    return res.json({ success: true, data: detail });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// Legacy safeguard: reject shortcut POST /exams/:id/submit for question-based exams
router.post("/exams/:id/submit", async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const fullExam = await getExamWithQuestions(id);
    if (!fullExam || !["Published", "Closed"].includes(fullExam.status)) {
      return res.status(404).json({
        success: false,
        error: { code: "NOT_FOUND", message: "Exam not found or not published." },
      });
    }
    return res.status(400).json({
      success: false,
      error: {
        code: "USE_ATTEMPT_FLOW",
        message: "Please start an exam attempt and submit your answers through the examination workspace.",
      },
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

export default router;
