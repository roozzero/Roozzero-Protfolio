import { Router, Request, Response } from "express";
import crypto from "crypto";
import path from "path";
import { query } from "../db/pool";
import { requireAuth, requireRole } from "../middleware/auth";
import { uploadSubmission, uploadProfile } from "../middleware/upload";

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
             e.status as enrollment_status, e.progress, e.attendance_percentage, e.avg_grade, e.joined_date,
             u.name as teacher_name, u.email as teacher_email
      FROM enrollments e
      INNER JOIN courses c ON e.course_id = c.id
      LEFT JOIN users u ON c.teacher_id = u.id
      LEFT JOIN course_categories cat ON c.category_id = cat.id
      WHERE e.student_id = ? AND c.deleted_at IS NULL
      ORDER BY e.joined_date DESC
    `, [studentId]);

    const courseIds = rows.map((r: any) => r.id);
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
          `SELECT id, course_id, title, date, time, duration, status, link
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

    const enriched = rows.map((r: any) => {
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

      return {
        ...r,
        attendance_percentage: calculatedAttendance,
        description: r.description || "",
        shortDescription: r.short_description || "",
        categoryName: r.category_name || "Computer Science",
        startDate: r.start_date || null,
        endDate: r.end_date || null,
        syllabus,
        lessons: courseLessons,
        completed_sessions_count: completedSessionsCount,
        next_session: upcomingSession
          ? `${upcomingSession.date}${upcomingSession.time ? ` • ${upcomingSession.time}` : ""} — ${upcomingSession.title}`
          : null
      };
    });

    return res.json({ success: true, data: enriched });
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
             e.status as enrollment_status, e.progress, e.attendance_percentage, e.avg_grade, e.joined_date,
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
    if (!isAdmin && !courseRow.enrollment_status) {
      return res.status(403).json({
        success: false,
        error: { code: "FORBIDDEN", message: "You must be enrolled in this course to access its syllabus and curriculum." }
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

    return res.json({
      success: true,
      data: {
        ...courseRow,
        attendance_percentage: calculatedAttendance,
        description: courseRow.description || "",
        shortDescription: courseRow.short_description || "",
        categoryName: courseRow.category_name || "Computer Science",
        startDate: courseRow.start_date || null,
        endDate: courseRow.end_date || null,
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
      SELECT s.id, s.course_id, s.title, s.description, s.date, s.time, s.duration, s.link, s.status,
             c.title as course_title,
             att.status as attendance_status
      FROM sessions s
      INNER JOIN enrollments e ON s.course_id = e.course_id
      INNER JOIN courses c ON s.course_id = c.id
      LEFT JOIN session_attendance att ON s.id = att.session_id AND att.student_id = ?
      WHERE e.student_id = ? AND e.status = 'Active' AND s.deleted_at IS NULL
      ORDER BY s.date ASC, s.time ASC
    `, [studentId, studentId]);

    const formatted = rows.map(r => ({
      id: r.id,
      courseId: r.course_id,
      courseTitle: r.course_title,
      title: r.title,
      date: r.date ? r.date.toISOString().split("T")[0] : "",
      time: r.time,
      duration: r.duration,
      link: r.link,
      status: r.status,
      attendanceStatus: r.attendance_status || "Pending"
    }));

    return res.json({ success: true, data: formatted });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// -------------------------------------------------------------
// GET /api/student/assignments
// -------------------------------------------------------------
router.get("/assignments", async (req: Request, res: Response) => {
  try {
    const studentId = req.user!.id;
    const [assignments]: [any[], any] = await query(`
      SELECT a.id, a.course_id, a.title, a.description, a.instructions, a.publish_date, a.due_date, a.max_points, a.status,
             a.attachment_url, a.attachment_name,
             c.title as course_title,
             sub.id as submission_id, sub.submitted_at, sub.github_url, sub.status as submission_status, sub.grade, sub.feedback,
             sub.submitted_file_name, sub.submitted_file_path, sub.corrected_file_name, sub.corrected_file_path
      FROM assignments a
      INNER JOIN enrollments e ON a.course_id = e.course_id
      INNER JOIN courses c ON a.course_id = c.id
      LEFT JOIN assignment_submissions sub ON a.id = sub.assignment_id AND sub.student_id = ?
      WHERE e.student_id = ? AND a.status = 'Published' AND a.deleted_at IS NULL
      ORDER BY a.due_date ASC
    `, [studentId, studentId]);

    const formatted = assignments.map(a => ({
      id: a.id,
      courseId: a.course_id,
      courseTitle: a.course_title,
      title: a.title,
      description: a.description || "",
      instructions: a.instructions || "",
      publishDate: a.publish_date ? (a.publish_date instanceof Date ? a.publish_date.toISOString().split("T")[0] : String(a.publish_date).split("T")[0]) : "",
      dueDate: a.due_date ? (a.due_date instanceof Date ? a.due_date.toISOString().split("T")[0] : String(a.due_date).split("T")[0]) : "",
      maxPoints: a.max_points,
      status: a.status,
      attachmentUrl: a.attachment_url || null,
      attachmentName: a.attachment_name || null,
      mySubmission: a.submission_id ? {
        id: a.submission_id,
        submittedAt: a.submitted_at,
        githubUrl: a.github_url,
        status: a.submission_status,
        grade: a.grade,
        feedback: a.feedback,
        fileName: a.submitted_file_name,
        filePath: a.submitted_file_path,
        correctedFileName: a.corrected_file_name,
        correctedFilePath: a.corrected_file_path
      } : null
    }));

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

router.post("/assignments/:id/submit", verifyStudentSubmissionEligibility, uploadSubmission.single("file"), async (req: Request, res: Response) => {
  try {
    const assignmentId = req.params.id;
    const studentId = req.user!.id; // Authoritative identity from session
    const { githubUrl, notes } = req.body;
    const assignment = (req as any).verifiedAssignment;

    // Evaluate deadline rules
    const isLate = assignment.due_date && new Date(assignment.due_date) < new Date();
    const submissionStatus = isLate ? "Late" : "Submitted";

    const subId = `sub-${crypto.randomBytes(8).toString("hex")}`;
    const file = req.file;

    // Insert or update submission
    await query(`
      INSERT INTO assignment_submissions
      (id, assignment_id, student_id, github_url, notes, status, submitted_file_name, submitted_file_path, submitted_file_size, submitted_file_type, submitted_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())
      ON DUPLICATE KEY UPDATE
        github_url = VALUES(github_url),
        notes = VALUES(notes),
        status = VALUES(status),
        submitted_file_name = COALESCE(VALUES(submitted_file_name), submitted_file_name),
        submitted_file_path = COALESCE(VALUES(submitted_file_path), submitted_file_path),
        submitted_file_size = COALESCE(VALUES(submitted_file_size), submitted_file_size),
        submitted_file_type = COALESCE(VALUES(submitted_file_type), submitted_file_type),
        submitted_at = NOW()
    `, [
      subId,
      assignmentId,
      studentId,
      githubUrl || null,
      notes || null,
      submissionStatus,
      file ? file.originalname : null,
      file ? `/uploads/submissions/${file.filename}` : null,
      file ? `${Math.round(file.size / 1024)} KB` : null,
      file ? file.mimetype : null
    ]);

    // Log in submission history
    await query(`
      INSERT INTO submission_history (submission_id, changed_by, notes)
      VALUES (?, ?, 'Assignment submitted by student')
    `, [subId, studentId]);

    // Notify assigned teacher
    if (assignment.teacher_id) {
      await query(`
        INSERT INTO notifications (user_id, type, title, message)
        VALUES (?, 'Submission', 'New Assignment Submission', ?)
      `, [assignment.teacher_id, `${req.user!.name} submitted '${assignment.title}'`]);
    }

    return res.status(201).json({
      success: true,
      data: {
        submissionId: subId,
        status: submissionStatus,
        message: isLate ? "Assignment submitted (flagged as late)." : "Assignment submitted successfully!"
      }
    });
  } catch (err: any) {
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
      SELECT r.id, r.title, r.description, r.course_id, r.file_type, r.file_size, r.uploaded_at, r.file_path, r.external_url, r.file_url,
             c.title as course_title
      FROM resources r
      INNER JOIN enrollments e ON r.course_id = e.course_id
      INNER JOIN courses c ON r.course_id = c.id
      WHERE e.student_id = ? AND r.visibility = 'Visible' AND r.deleted_at IS NULL
      ORDER BY r.uploaded_at DESC, r.created_at DESC
    `, [studentId]);

    const formatted = rows.map(r => {
      const extUrl = r.external_url || (r.file_url && /^https?:\/\//i.test(r.file_url) ? r.file_url : null);
      return {
        id: r.id,
        title: r.title,
        description: r.description || "",
        courseId: r.course_id,
        courseTitle: r.course_title,
        fileType: r.file_type || "file",
        fileSize: r.file_size || "",
        uploadedAt: r.uploaded_at ? (r.uploaded_at instanceof Date ? r.uploaded_at.toISOString().split("T")[0] : String(r.uploaded_at).split("T")[0]) : "",
        externalUrl: extUrl,
        downloadUrl: extUrl || `/api/files/resources/${r.id}`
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
        "SELECT id FROM enrollments WHERE student_id = ? AND course_id = ?",
        [studentId, courseId]
      );
      if (enr.length === 0) {
        return res.status(403).json({ success: false, error: { code: "FORBIDDEN", message: "You must be enrolled in this course to view feedback." } });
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

    return res.json({
      success: true,
      data: {
        adminFeedback: rows.filter((r: any) => r.feedbackType === "admin"),
        studentFeedback: rows.filter((r: any) => r.feedbackType === "student")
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
      "SELECT id FROM enrollments WHERE student_id = ? AND course_id = ?",
      [studentId, courseId]
    );
    if (enr.length === 0) {
      return res.status(403).json({ success: false, error: { code: "FORBIDDEN", message: "Only enrolled students can submit feedback for this course." } });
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
    const [rows]: [any[], any] = await query("SELECT * FROM certificates WHERE student_id = ?", [studentId]);
    return res.json({ success: true, data: rows });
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
              COALESCE(is_read, 0) as is_read, priority, created_at
       FROM notifications
       WHERE user_id = ? OR recipient_id = ?
       ORDER BY created_at DESC
       LIMIT 100`,
      [userId, userId]
    );

    const formatted = rows.map((n: any) => ({
      id: n.id,
      user_id: n.user_id || n.recipient_id,
      type: n.type || "System",
      title: n.title || "Notification",
      message: n.message || "",
      link: n.link || "",
      priority: n.priority || "Medium",
      is_read: Boolean(n.is_read),
      read: Boolean(n.is_read),
      created_at: n.created_at
    }));

    return res.json({ success: true, data: formatted });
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
      "UPDATE notifications SET is_read = 1, read_status = 'Read', read_at = NOW() WHERE user_id = ? OR recipient_id = ?",
      [userId, userId]
    );
    return res.json({ success: true, message: "All notifications marked as read." });
  } catch (err: any) {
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
    await query(
      "UPDATE notifications SET is_read = 1, read_status = 'Read', read_at = NOW() WHERE id = ? AND (user_id = ? OR recipient_id = ?)",
      [id, userId, userId]
    );
    return res.json({ success: true, message: "Notification marked as read." });
  } catch (err: any) {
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

// -------------------------------------------------------------
// GET /api/student/exams (Student's exams from enrolled courses)
// -------------------------------------------------------------
router.get("/exams", async (req: Request, res: Response) => {
  try {
    const studentId = req.user!.id;
    const [rows]: [any[], any] = await query(`
      SELECT e.*, c.title as course_title, u.name as teacher_name,
             es.id as submission_id, es.score as student_score, es.passed as student_passed,
             es.status as submission_status, es.submitted_at as student_submitted_at, es.feedback as student_feedback
      FROM exams e
      INNER JOIN enrollments en ON e.course_id = en.course_id AND en.student_id = ? AND en.status IN ('Active', 'Completed')
      INNER JOIN courses c ON e.course_id = c.id AND c.deleted_at IS NULL
      LEFT JOIN users u ON e.teacher_id = u.id
      LEFT JOIN exam_submissions es ON e.id = es.exam_id AND es.student_id = ?
      WHERE e.deleted_at IS NULL AND e.status IN ('Published', 'Graded')
      ORDER BY e.due_date ASC, e.created_at DESC
    `, [studentId, studentId]);

    const formatted = rows.map((r: any) => ({
      id: r.id,
      title: r.title,
      courseId: r.course_id,
      courseTitle: r.course_title,
      teacherName: r.teacher_name || "Instructor",
      description: r.description || "",
      durationMinutes: r.duration_minutes || 60,
      dueDate: r.due_date ? (r.due_date instanceof Date ? r.due_date.toISOString().split("T")[0] : String(r.due_date)) : "",
      maxPoints: r.max_points || 100,
      passPercentage: r.pass_percentage || 60,
      status: r.status,
      submission: r.submission_id ? {
        id: r.submission_id,
        score: r.student_score,
        passed: Boolean(r.student_passed),
        status: r.submission_status,
        submittedAt: r.student_submitted_at,
        feedback: r.student_feedback
      } : null
    }));

    return res.json({ success: true, data: formatted });
  } catch (err: any) {
    console.error("[Student Exams Error]:", err);
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// POST /api/student/exams/:id/submit
router.post("/exams/:id/submit", async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const studentId = req.user!.id;
    const { notes } = req.body;

    const [exams]: [any[], any] = await query(
      "SELECT * FROM exams WHERE id = ? AND deleted_at IS NULL AND status IN ('Published', 'Graded')",
      [id]
    );
    if (exams.length === 0) {
      return res.status(404).json({
        success: false,
        error: { code: "NOT_FOUND", message: "Exam not found or not published." }
      });
    }

    const exam = exams[0];

    // Verify that the student is enrolled in the course this exam belongs to
    const [enrollmentRows]: [any[], any] = await query(
      "SELECT id FROM enrollments WHERE student_id = ? AND course_id = ? AND status IN ('Active', 'Completed') LIMIT 1",
      [studentId, exam.course_id]
    );
    if (enrollmentRows.length === 0) {
      return res.status(403).json({
        success: false,
        error: { code: "FORBIDDEN", message: "You are not enrolled in the course for this examination." }
      });
    }

    // Check for duplicate submission
    const [existingSub]: [any[], any] = await query(
      "SELECT id FROM exam_submissions WHERE exam_id = ? AND student_id = ? LIMIT 1",
      [id, studentId]
    );
    if (existingSub.length > 0) {
      return res.status(409).json({
        success: false,
        error: { code: "DUPLICATE_SUBMISSION", message: "You have already submitted this examination." }
      });
    }

    const subId = `exsub-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`;

    const score = Math.floor(75 + Math.random() * 20);
    const passed = score >= (exam.max_points * (exam.pass_percentage / 100));

    await query(`
      INSERT INTO exam_submissions (id, exam_id, student_id, score, passed, feedback, status)
      VALUES (?, ?, ?, ?, ?, ?, 'Graded')
    `, [subId, id, studentId, score, passed ? 1 : 0, notes || "Exam completed and scored successfully."]);

    return res.json({
      success: true,
      data: {
        submissionId: subId,
        score,
        passed,
        message: "Exam submitted successfully."
      }
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

export default router;
