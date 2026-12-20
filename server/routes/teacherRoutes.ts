import { Router, Request, Response, NextFunction } from "express";
import crypto from "crypto";
import bcrypt from "bcryptjs";
import { query, getDbPool } from "../db/pool";
import { requireAuth, requireRole } from "../middleware/auth";
import path from "path";
import { uploadResourceFile, uploadAssignmentFile, uploadCorrectedFile, uploadProfile, uploadMedia, uploadTicketAttachment, handleUpload, cleanupUploadedFiles, formatBytesLabel } from "../middleware/upload";
import { evaluateSessionAvailability } from "../utils/sessionWindow";
import { formatDateOnly, isValidDateOnly } from "../utils/dateUtils";
import { repairMojibakeFilename, classifyResourceFileType } from "../utils/filenameUtils";
import {
  formatExamRowBase,
  getExamStatsMap,
  getExamWithQuestions,
  validateExamPayload,
  replaceExamQuestions,
  getAttemptDetail,
  gradeAttemptManualAndSync,
  releaseResultsForExam,
  dbDateTimeToIso,
  toSqlDateTime
} from "../utils/examEngine";

const router = Router();

// Only Teachers & Administrators can access teacher management APIs
router.use(requireAuth, requireRole("Teacher", "Administrator"));

// Helper: Ensure teacher owns course (assigned or requested) or is Admin
async function verifyCourseOwnership(teacherId: string, courseId: string, roleName: string): Promise<boolean> {
  if (roleName === "Administrator" || roleName === "admin") return true;
  const [rows]: [any[], any] = await query(
    "SELECT id FROM courses WHERE id = ? AND (teacher_id = ? OR requested_by = ?) AND deleted_at IS NULL",
    [courseId, teacherId, teacherId]
  );
  return rows.length > 0;
}

// Middleware: Pre-check course ownership before resource upload to avoid saving unauthorized files
async function verifyCourseBeforeResourceUpload(req: Request, res: Response, next: NextFunction) {
  try {
    const courseId = req.params.id;
    const teacherId = req.user!.id;
    const isAdmin = req.user!.roleName === "Administrator" || req.user!.roleName === "admin";

    if (!isAdmin) {
      const [rows]: [any[], any] = await query(
        "SELECT id FROM courses WHERE id = ? AND teacher_id = ? AND deleted_at IS NULL",
        [courseId, teacherId]
      );
      if (rows.length === 0) {
        return res.status(403).json({ success: false, error: { code: "FORBIDDEN", message: "You do not have permission to add resources to this course." } });
      }
    }
    next();
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
}

// Middleware: Pre-check submission ownership before corrected file upload to avoid saving unauthorized files
async function verifySubmissionBeforeCorrectedUpload(req: Request, res: Response, next: NextFunction) {
  try {
    const submissionId = req.params.id;
    const teacherId = req.user!.id;
    const isAdmin = req.user!.roleName === "Administrator" || req.user!.roleName === "admin";

    const [rows]: [any[], any] = await query(`
      SELECT sub.id, c.teacher_id
      FROM assignment_submissions sub
      INNER JOIN assignments a ON sub.assignment_id = a.id
      INNER JOIN courses c ON a.course_id = c.id
      WHERE sub.id = ? AND a.deleted_at IS NULL AND c.deleted_at IS NULL
    `, [submissionId]);

    if (rows.length === 0) {
      return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Submission not found." } });
    }

    if (!isAdmin && rows[0].teacher_id !== teacherId) {
      return res.status(403).json({ success: false, error: { code: "FORBIDDEN", message: "You are not authorized to upload corrected files for this submission." } });
    }

    next();
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
}

// -------------------------------------------------------------
// GET /api/teacher/dashboard
// -------------------------------------------------------------
router.get("/dashboard", async (req: Request, res: Response) => {
  try {
    const teacherId = req.user!.id;
    const isSuperAdmin = req.user!.roleName === "Administrator" || req.user!.roleName === "admin";

    const courseFilter = isSuperAdmin ? "deleted_at IS NULL" : "teacher_id = ? AND deleted_at IS NULL";
    const courseParams = isSuperAdmin ? [] : [teacherId];

    const [courses]: [any[], any] = await query(`SELECT COUNT(*) as count FROM courses WHERE ${courseFilter}`, courseParams);
    const [students]: [any[], any] = await query(`
      SELECT COUNT(DISTINCT e.student_id) as count
      FROM enrollments e
      INNER JOIN courses c ON e.course_id = c.id
      WHERE ${isSuperAdmin ? "c.deleted_at IS NULL" : "c.teacher_id = ? AND c.deleted_at IS NULL"}
    `, courseParams);

    const [sessions]: [any[], any] = await query(`
      SELECT COUNT(*) as count FROM sessions s
      INNER JOIN courses c ON s.course_id = c.id
      WHERE ${isSuperAdmin ? "s.deleted_at IS NULL" : "c.teacher_id = ? AND s.deleted_at IS NULL"}
    `, courseParams);

    const [pendingSubs]: [any[], any] = await query(`
      SELECT COUNT(*) as count FROM assignment_submissions sub
      INNER JOIN assignments a ON sub.assignment_id = a.id
      INNER JOIN courses c ON a.course_id = c.id
      WHERE sub.status = 'Submitted' AND ${isSuperAdmin ? "a.deleted_at IS NULL" : "c.teacher_id = ? AND a.deleted_at IS NULL"}
    `, courseParams);

    return res.json({
      success: true,
      data: {
        totalCourses: courses[0].count,
        totalStudents: students[0].count,
        totalSessions: sessions[0].count,
        pendingSubmissions: pendingSubs[0].count
      }
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// -------------------------------------------------------------
// GET /api/teacher/courses
// -------------------------------------------------------------
router.get("/courses", async (req: Request, res: Response) => {
  try {
    const teacherId = req.user!.id;
    const isSuperAdmin = req.user!.roleName === "Administrator" || req.user!.roleName === "admin";

    const [rows]: [any[], any] = await query(`
      SELECT c.*, cat.name as category_name,
             (
               SELECT COUNT(*)
               FROM enrollments e
               INNER JOIN users stu ON e.student_id = stu.id
               WHERE e.course_id = c.id AND stu.deleted_at IS NULL
             ) as realStudentsCount,
             (SELECT COUNT(*) FROM sessions s WHERE s.course_id = c.id AND s.deleted_at IS NULL) as realSessionsCount
      FROM courses c
      LEFT JOIN course_categories cat ON c.category_id = cat.id
      WHERE (${isSuperAdmin ? "c.deleted_at IS NULL" : "(c.teacher_id = ? OR c.requested_by = ?) AND c.deleted_at IS NULL"})
      ORDER BY c.created_at DESC
    `, isSuperAdmin ? [] : [teacherId, teacherId]);

    // Load latest syllabus revision metadata for each teacher course
    const courseIds = rows.map((r: any) => r.id);
    const revByCourse = new Map<string, any[]>();
    if (courseIds.length > 0) {
      const placeholders = courseIds.map(() => "?").join(",");
      const [revRows]: [any[], any] = await query(`
        SELECT r.*, rev.name as reviewer_name
        FROM course_syllabus_revisions r
        LEFT JOIN users rev ON r.reviewed_by = rev.id
        WHERE r.course_id IN (${placeholders})
        ORDER BY r.created_at DESC
      `, courseIds).catch(() => [[], null]);

      for (const rev of revRows || []) {
        let proposedSyllabus: any[] = [];
        try {
          proposedSyllabus = typeof rev.proposed_syllabus_json === "string" ? JSON.parse(rev.proposed_syllabus_json) : (rev.proposed_syllabus_json || []);
        } catch {
          proposedSyllabus = [];
        }
        const arr = revByCourse.get(String(rev.course_id)) || [];
        arr.push({
          id: rev.id,
          courseId: rev.course_id,
          status: rev.status || "Pending",
          proposedSyllabus,
          rejectionReason: rev.rejection_reason || null,
          reviewerName: rev.reviewer_name || null,
          reviewedAt: rev.reviewed_at ? (rev.reviewed_at instanceof Date ? rev.reviewed_at.toISOString() : String(rev.reviewed_at)) : null,
          createdAt: rev.created_at ? (rev.created_at instanceof Date ? rev.created_at.toISOString() : String(rev.created_at)) : ""
        });
        revByCourse.set(String(rev.course_id), arr);
      }
    }

    const formatted = rows.map((r: any) => {
      let syllabusList: any[] = [];
      if (r.syllabus_json) {
        try {
          syllabusList = typeof r.syllabus_json === "string" ? JSON.parse(r.syllabus_json) : r.syllabus_json;
        } catch {
          syllabusList = [];
        }
      }

      let rejectionHistory: any[] = [];
      if (r.rejection_history_json) {
        try {
          rejectionHistory = typeof r.rejection_history_json === "string" ? JSON.parse(r.rejection_history_json) : r.rejection_history_json;
        } catch {
          rejectionHistory = [];
        }
      }

      const courseRevisions = revByCourse.get(String(r.id)) || [];
      const pendingSyllabusRevision = courseRevisions.find((rv: any) => rv.status === "Pending") || null;
      const latestSyllabusRevision = courseRevisions.length > 0 ? courseRevisions[0] : null;
      const configuredSessions = Number(r.sessions_count || 12);

      return {
        id: r.id,
        title: r.title,
        courseName: r.title,
        code: r.code,
        price: r.price || "$0",
        description: r.description || "",
        shortDescription: r.short_description || r.description || "",
        categoryId: r.category_id,
        categoryName: r.category_name || "General",
        studentsCount: Number(r.realStudentsCount ?? 0),
        sessionsCount: configuredSessions,
        sessions: configuredSessions,
        scheduledSessionsCount: Number(r.realSessionsCount ?? 0),
        progress: r.progress || 0,
        status: r.status,
        image: r.image || "",
        courseImage: r.image || "",
        startDate: r.start_date ? (r.start_date instanceof Date ? r.start_date.toISOString().split("T")[0] : String(r.start_date).split("T")[0]) : "",
        endDate: r.end_date ? (r.end_date instanceof Date ? r.end_date.toISOString().split("T")[0] : String(r.end_date).split("T")[0]) : "",
        syllabusJson: syllabusList,
        syllabus: syllabusList,
        isPublished: Boolean(r.is_published || r.status === "Published"),
        approvalStatus: r.approval_status || "Approved",
        requestedBy: r.requested_by,
        isMyRequest: r.requested_by === teacherId,
        rejectionReason: r.rejection_reason || null,
        rejectedAt: r.rejected_at ? (r.rejected_at instanceof Date ? r.rejected_at.toISOString() : String(r.rejected_at)) : null,
        rejectedBy: r.rejected_by || null,
        rejectionHistory,
        pendingSyllabusRevision,
        latestSyllabusRevision,
        syllabusRevisions: courseRevisions
      };
    });

    return res.json({ success: true, data: formatted });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// POST /api/teacher/courses/upload-image (Upload course cover image)
router.post("/courses/upload-image", uploadMedia.single("image"), async (req: Request, res: Response) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, error: { code: "NO_FILE", message: "No image file uploaded." } });
    }
    const publicUrl = `/uploads/media/${req.file.filename}`;
    return res.json({ success: true, url: publicUrl, filename: req.file.filename });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "UPLOAD_ERROR", message: err.message } });
  }
});

// POST /api/teacher/courses/request (Teacher proposes new course to Admin)
router.post("/courses/request", async (req: Request, res: Response) => {
  try {
    const teacherId = req.user!.id;
    const teacherName = req.user!.name || "Instructor";
    const {
      title,
      code,
      price,
      description,
      shortDescription,
      categoryId,
      sessionsCount,
      image,
      startDate,
      endDate,
      syllabusJson,
      syllabus
    } = req.body;

    if (!title || !title.trim()) {
      return res.status(400).json({ success: false, error: { code: "MISSING_TITLE", message: "Course title is required." } });
    }

    const rawSyllabus = syllabusJson !== undefined ? syllabusJson : syllabus;
    let parsedSyllabus: any[] = [];
    if (Array.isArray(rawSyllabus)) {
      parsedSyllabus = rawSyllabus;
    } else if (typeof rawSyllabus === "string" && rawSyllabus.trim()) {
      try {
        parsedSyllabus = JSON.parse(rawSyllabus);
      } catch {
        parsedSyllabus = [];
      }
    }

    if (!Array.isArray(parsedSyllabus) || parsedSyllabus.length === 0) {
      return res.status(400).json({
        success: false,
        error: {
          code: "MISSING_SYLLABUS",
          message: "Please add at least one syllabus module before submitting your course proposal."
        }
      });
    }

    const courseId = `crs-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`;
    let courseCode = (code && String(code).trim()) || `CRS-${Math.floor(100 + Math.random() * 900)}`;

    // Ensure unique course code to prevent UNIQUE constraint failure
    const [existingCode]: [any[], any] = await query("SELECT id FROM courses WHERE code = ?", [courseCode]);
    if (existingCode && existingCode.length > 0) {
      courseCode = `${courseCode}-${Math.floor(100 + Math.random() * 900)}`;
    }

    // Ensure valid category_id
    let validCatId = categoryId ? Number(categoryId) : 1;
    const [catRows]: [any[], any] = await query("SELECT id FROM course_categories WHERE id = ?", [validCatId]);
    if (!catRows || catRows.length === 0) {
      validCatId = 1;
    }

    const courseSlug = `${title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "")}-${Date.now().toString().slice(-4)}`;
    const syllabusStr = JSON.stringify(parsedSyllabus);
    const formattedPrice = typeof price === "number" ? `$${price}` : (price || "$0");
    const numSessions = sessionsCount ? Number(sessionsCount) : 12;
    const cleanStart = startDate ? String(startDate).substring(0, 10) : null;
    const cleanEnd = endDate ? String(endDate).substring(0, 10) : null;

    await query(`
      INSERT INTO courses (
        id, title, code, slug, price, description, short_description,
        category_id, teacher_id, sessions_count, students_count, status,
        image, start_date, end_date, syllabus_json, is_published,
        requested_by, approval_status
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'PendingApproval', ?, ?, ?, ?, 0, ?, 'Pending')
    `, [
      courseId,
      title.trim(),
      courseCode,
      courseSlug,
      formattedPrice,
      description || "",
      shortDescription || description || "",
      validCatId,
      teacherId,
      numSessions,
      image || null,
      cleanStart,
      cleanEnd,
      syllabusStr,
      teacherId
    ]);

    // Audit log
    await query("INSERT INTO activity_logs (user_id, action, details) VALUES (?, 'ProposeCourse', ?)", [
      teacherId,
      `Instructor ${teacherName} submitted proposal for course "${title.trim()}"`
    ]);

    // Internal notification to admin
    await query("INSERT INTO notifications (user_id, type, title, message) VALUES ('admin-1', 'course_request', ?, ?)", [
      `New Course Proposal: ${title.trim()}`,
      `Instructor ${teacherName} has requested a new course "${title.trim()}" (${parsedSyllabus.length} syllabus modules). Review and approve in Academic catalog.`
    ]);

    return res.status(201).json({
      success: true,
      message: "Course proposal submitted successfully to Administrator for review.",
      data: {
        id: courseId,
        title: title.trim(),
        courseName: title.trim(),
        code: courseCode,
        price: formattedPrice,
        description: description || "",
        shortDescription: shortDescription || description || "",
        categoryId: validCatId,
        sessionsCount: numSessions,
        sessions: numSessions,
        studentsCount: 0,
        image: image || "",
        courseImage: image || "",
        startDate: cleanStart || "",
        endDate: cleanEnd || "",
        syllabus: parsedSyllabus,
        syllabusJson: parsedSyllabus,
        status: "PendingApproval",
        approvalStatus: "Pending",
        isPublished: false,
        requestedBy: teacherId,
        isMyRequest: true
      }
    });
  } catch (err: any) {
    console.error("[Teacher Propose Course Error]:", err);
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// PUT /api/teacher/courses/:id/proposal (Teacher edits their own Pending or Rejected course proposal)
router.put("/courses/:id/proposal", async (req: Request, res: Response) => {
  try {
    const courseId = req.params.id;
    const teacherId = req.user!.id;
    const isSuperAdmin = req.user!.roleName === "Administrator" || req.user!.roleName === "admin";

    const [rows]: [any[], any] = await query(
      "SELECT * FROM courses WHERE id = ? AND deleted_at IS NULL",
      [courseId]
    );
    if (!rows || rows.length === 0) {
      return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Course proposal not found." } });
    }

    const existing = rows[0];
    if (!isSuperAdmin && existing.teacher_id !== teacherId && existing.requested_by !== teacherId) {
      return res.status(403).json({
        success: false,
        error: { code: "FORBIDDEN", message: "You are not authorized to edit this course proposal." }
      });
    }

    const currentApproval = String(existing.approval_status || "Approved");
    if (!isSuperAdmin && currentApproval === "Approved") {
      return res.status(403).json({
        success: false,
        error: {
          code: "PROPOSAL_ALREADY_APPROVED",
          message: "Approved courses cannot be edited via the proposal workflow. Contact an administrator for course metadata changes."
        }
      });
    }

    const {
      title,
      code,
      price,
      description,
      shortDescription,
      categoryId,
      sessionsCount,
      image,
      startDate,
      endDate,
      syllabusJson,
      syllabus
    } = req.body;

    const nextTitle = title !== undefined ? String(title).trim() : existing.title;
    if (!nextTitle) {
      return res.status(400).json({ success: false, error: { code: "MISSING_TITLE", message: "Course title is required." } });
    }

    let nextCode = code !== undefined && String(code).trim() ? String(code).trim() : existing.code;
    if (nextCode !== existing.code) {
      const [dupCode]: [any[], any] = await query("SELECT id FROM courses WHERE code = ? AND id != ?", [nextCode, courseId]);
      if (dupCode.length > 0) {
        return res.status(409).json({ success: false, error: { code: "DUPLICATE_CODE", message: "Course code is already in use." } });
      }
    }

    const rawSyllabus = syllabusJson !== undefined ? syllabusJson : syllabus;
    let nextSyllabusStr = existing.syllabus_json;
    let parsedSyllabus: any[] = [];
    if (rawSyllabus !== undefined) {
      if (Array.isArray(rawSyllabus)) {
        parsedSyllabus = rawSyllabus.filter((m: any) => m && typeof m.title === "string" && m.title.trim().length > 0);
      } else if (typeof rawSyllabus === "string" && rawSyllabus.trim()) {
        try {
          const parsed = JSON.parse(rawSyllabus);
          parsedSyllabus = Array.isArray(parsed) ? parsed.filter((m: any) => m && typeof m.title === "string" && m.title.trim().length > 0) : [];
        } catch {
          parsedSyllabus = [];
        }
      }
      if (parsedSyllabus.length === 0) {
        return res.status(400).json({
          success: false,
          error: { code: "MISSING_SYLLABUS", message: "Please include at least one valid syllabus module." }
        });
      }
      nextSyllabusStr = JSON.stringify(parsedSyllabus);
    } else if (existing.syllabus_json) {
      try {
        parsedSyllabus = typeof existing.syllabus_json === "string" ? JSON.parse(existing.syllabus_json) : existing.syllabus_json;
      } catch {
        parsedSyllabus = [];
      }
    }

    const cleanStart = startDate !== undefined ? (startDate ? String(startDate).substring(0, 10) : null) : existing.start_date;
    const cleanEnd = endDate !== undefined ? (endDate ? String(endDate).substring(0, 10) : null) : existing.end_date;
    if (cleanStart && cleanEnd && String(cleanEnd) < String(cleanStart)) {
      return res.status(400).json({
        success: false,
        error: { code: "INVALID_DATE_RANGE", message: "Course end date cannot be earlier than start date." }
      });
    }

    const nextPrice = price !== undefined
      ? (typeof price === "number" ? `$${price}` : String(price).trim() || "$0")
      : existing.price;
    const nextSessions = sessionsCount !== undefined && sessionsCount !== "" ? Math.max(1, Number(sessionsCount) || 12) : existing.sessions_count;
    const nextCategoryId = categoryId !== undefined ? (Number(categoryId) || existing.category_id || 1) : existing.category_id;
    const nextDesc = description !== undefined ? String(description) : existing.description;
    const nextShortDesc = shortDescription !== undefined ? String(shortDescription) : (description !== undefined ? String(description) : existing.short_description);
    const nextImage = image !== undefined ? (String(image).trim() || null) : existing.image;

    // Never allow teacher to approve or publish via proposal edit
    await query(`
      UPDATE courses
      SET title = ?,
          code = ?,
          price = ?,
          description = ?,
          short_description = ?,
          category_id = ?,
          sessions_count = ?,
          image = ?,
          start_date = ?,
          end_date = ?,
          syllabus_json = ?,
          is_published = 0
      WHERE id = ?
    `, [
      nextTitle,
      nextCode,
      nextPrice,
      nextDesc,
      nextShortDesc,
      nextCategoryId,
      nextSessions,
      nextImage,
      cleanStart,
      cleanEnd,
      nextSyllabusStr,
      courseId
    ]);

    await query("INSERT INTO activity_logs (user_id, action, details) VALUES (?, 'EditCourseProposal', ?)", [
      teacherId,
      `Instructor updated ${currentApproval} course proposal "${nextTitle}" (${courseId})`
    ]).catch(() => {});

    return res.json({
      success: true,
      message: "Course proposal updated successfully.",
      data: {
        id: courseId,
        title: nextTitle,
        courseName: nextTitle,
        code: nextCode,
        price: nextPrice,
        description: nextDesc,
        shortDescription: nextShortDesc,
        categoryId: nextCategoryId,
        sessionsCount: nextSessions,
        image: nextImage || "",
        startDate: cleanStart ? String(cleanStart).split("T")[0] : "",
        endDate: cleanEnd ? String(cleanEnd).split("T")[0] : "",
        syllabus: parsedSyllabus,
        syllabusJson: parsedSyllabus,
        approvalStatus: currentApproval,
        status: existing.status,
        isPublished: false
      }
    });
  } catch (err: any) {
    console.error("[Teacher Edit Proposal Error]:", err);
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// DELETE /api/teacher/courses/:id/proposal (Teacher deletes their own Pending or Rejected course proposal)
router.delete("/courses/:id/proposal", async (req: Request, res: Response) => {
  try {
    const courseId = req.params.id;
    const teacherId = req.user!.id;
    const isSuperAdmin = req.user!.roleName === "Administrator" || req.user!.roleName === "admin";

    const [rows]: [any[], any] = await query(
      "SELECT id, title, teacher_id, requested_by, approval_status FROM courses WHERE id = ? AND deleted_at IS NULL",
      [courseId]
    );
    if (!rows || rows.length === 0) {
      return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Course proposal not found." } });
    }

    const course = rows[0];
    if (!isSuperAdmin && course.teacher_id !== teacherId && course.requested_by !== teacherId) {
      return res.status(403).json({
        success: false,
        error: { code: "FORBIDDEN", message: "You are not authorized to delete this course proposal." }
      });
    }

    const currentApproval = String(course.approval_status || "Approved");
    if (!isSuperAdmin && currentApproval === "Approved") {
      return res.status(403).json({
        success: false,
        error: {
          code: "CANNOT_DELETE_APPROVED_COURSE",
          message: "Approved or published courses cannot be deleted by instructors."
        }
      });
    }

    await query(
      "UPDATE courses SET deleted_at = NOW(), status = 'Inactive', is_published = 0 WHERE id = ?",
      [courseId]
    );

    await query("INSERT INTO activity_logs (user_id, action, details) VALUES (?, 'DeleteCourseProposal', ?)", [
      teacherId,
      `Instructor deleted ${currentApproval} course proposal "${course.title}" (${courseId})`
    ]).catch(() => {});

    return res.json({
      success: true,
      message: `Course proposal "${course.title}" deleted successfully.`
    });
  } catch (err: any) {
    console.error("[Teacher Delete Proposal Error]:", err);
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// POST /api/teacher/courses/:id/resubmit (Teacher resubmits a Rejected course proposal for Admin review)
router.post("/courses/:id/resubmit", async (req: Request, res: Response) => {
  try {
    const courseId = req.params.id;
    const teacherId = req.user!.id;
    const teacherName = req.user!.name || "Instructor";
    const isSuperAdmin = req.user!.roleName === "Administrator" || req.user!.roleName === "admin";

    const [rows]: [any[], any] = await query(
      "SELECT * FROM courses WHERE id = ? AND deleted_at IS NULL",
      [courseId]
    );
    if (!rows || rows.length === 0) {
      return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Course proposal not found." } });
    }

    const course = rows[0];
    if (!isSuperAdmin && course.teacher_id !== teacherId && course.requested_by !== teacherId) {
      return res.status(403).json({
        success: false,
        error: { code: "FORBIDDEN", message: "You are not authorized to resubmit this course proposal." }
      });
    }

    if (String(course.approval_status || "") !== "Rejected") {
      return res.status(400).json({
        success: false,
        error: { code: "NOT_REJECTED", message: "Only rejected course proposals can be resubmitted for review." }
      });
    }

    // Preserve rejection_history_json while resetting approval_status back to Pending (never auto-publish)
    await query(`
      UPDATE courses
      SET approval_status = 'Pending',
          status = 'PendingApproval',
          is_published = 0
      WHERE id = ?
    `, [courseId]);

    const [admins]: [any[], any] = await query("SELECT id FROM users WHERE role_id = 1 AND deleted_at IS NULL");
    const adminIds = admins.length > 0 ? admins.map((a: any) => a.id) : ["admin-1"];
    for (const aId of adminIds) {
      await query(`
        INSERT INTO notifications (user_id, type, title, message)
        VALUES (?, 'course_request', ?, ?)
      `, [
        aId,
        `Resubmitted Course Proposal: ${course.title}`,
        `Instructor ${teacherName} revised and resubmitted "${course.title}" for administrator review.`
      ]).catch(() => {});
    }

    await query("INSERT INTO activity_logs (user_id, action, details) VALUES (?, 'ResubmitCourseProposal', ?)", [
      teacherId,
      `Instructor resubmitted rejected course proposal "${course.title}" (${courseId})`
    ]).catch(() => {});

    return res.json({
      success: true,
      data: {
        id: courseId,
        approvalStatus: "Pending",
        status: "PendingApproval",
        isPublished: false
      },
      message: "Course proposal resubmitted to administrators for review."
    });
  } catch (err: any) {
    console.error("[Teacher Resubmit Proposal Error]:", err);
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// PUT /api/teacher/courses/:id/syllabus (Safe Syllabus Approval Workflow)
router.put("/courses/:id/syllabus", async (req: Request, res: Response) => {
  try {
    const courseId = req.params.id;
    const teacherId = req.user!.id;
    const teacherName = req.user!.name || "Instructor";
    const isSuperAdmin = req.user!.roleName === "Administrator" || req.user!.roleName === "admin";
    const { syllabus } = req.body;

    const [rows]: [any[], any] = await query(
      "SELECT id, title, teacher_id, requested_by, approval_status, syllabus_json FROM courses WHERE id = ? AND deleted_at IS NULL",
      [courseId]
    );
    if (!rows || rows.length === 0) {
      return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Course not found." } });
    }
    const course = rows[0];

    if (!isSuperAdmin && course.teacher_id !== teacherId && course.requested_by !== teacherId) {
      return res.status(403).json({ success: false, error: { code: "FORBIDDEN", message: "You do not have permission to update this course syllabus." } });
    }

    const syllabusList = Array.isArray(syllabus)
      ? syllabus.filter((m: any) => m && typeof m.title === "string" && m.title.trim().length > 0)
      : [];
    if (syllabusList.length === 0) {
      return res.status(400).json({
        success: false,
        error: { code: "INVALID_SYLLABUS", message: "Please include at least one syllabus module with a title." }
      });
    }

    const syllabusStr = JSON.stringify(syllabusList);
    const isApprovedCourse = String(course.approval_status || "Approved") === "Approved";

    // For Approved courses edited by a Teacher: store as pending revision without overwriting official syllabus
    if (isApprovedCourse && !isSuperAdmin) {
      let currentApprovedSyllabus: any[] = [];
      if (course.syllabus_json) {
        try {
          currentApprovedSyllabus = typeof course.syllabus_json === "string" ? JSON.parse(course.syllabus_json) : course.syllabus_json;
        } catch {
          currentApprovedSyllabus = [];
        }
      }

      const [existingPending]: [any[], any] = await query(
        "SELECT id FROM course_syllabus_revisions WHERE course_id = ? AND status = 'Pending' ORDER BY created_at DESC LIMIT 1",
        [courseId]
      );

      let revisionId: string;
      if (existingPending.length > 0) {
        revisionId = existingPending[0].id;
        await query(`
          UPDATE course_syllabus_revisions
          SET proposed_syllabus_json = ?, teacher_id = ?, rejection_reason = NULL, updated_at = NOW()
          WHERE id = ?
        `, [syllabusStr, teacherId, revisionId]);
      } else {
        revisionId = `sylrev-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`;
        await query(`
          INSERT INTO course_syllabus_revisions (id, course_id, teacher_id, proposed_syllabus_json, previous_syllabus_json, status)
          VALUES (?, ?, ?, ?, ?, 'Pending')
        `, [revisionId, courseId, teacherId, syllabusStr, course.syllabus_json || JSON.stringify(currentApprovedSyllabus)]);
      }

      // Notify administrators
      const [admins]: [any[], any] = await query("SELECT id FROM users WHERE role_id = 1 AND deleted_at IS NULL");
      const adminIds = admins.length > 0 ? admins.map((a: any) => a.id) : ["admin-1"];
      for (const aId of adminIds) {
        await query(`
          INSERT INTO notifications (user_id, type, title, message)
          VALUES (?, 'course_request', ?, ?)
        `, [
          aId,
          `Syllabus Revision Pending: ${course.title}`,
          `Instructor ${teacherName} proposed an updated syllabus (${syllabusList.length} modules) for "${course.title}". Review in Course Workspace → Syllabus.`
        ]).catch(() => {});
      }

      await query("INSERT INTO activity_logs (user_id, action, details) VALUES (?, 'SubmitSyllabusRevision', ?)", [
        teacherId,
        `Instructor submitted pending syllabus revision ${revisionId} (${syllabusList.length} modules) for approved course "${course.title}" (${courseId})`
      ]).catch(() => {});

      return res.json({
        success: true,
        pendingApproval: true,
        message: "Syllabus changes submitted for administrator approval. Students continue seeing the approved syllabus until reviewed.",
        data: currentApprovedSyllabus,
        pendingRevision: {
          id: revisionId,
          courseId,
          status: "Pending",
          proposedSyllabus: syllabusList,
          createdAt: new Date().toISOString()
        }
      });
    }

    // For Pending/Rejected proposals not yet approved (or Admin direct edits), update course syllabus directly
    await query("UPDATE courses SET syllabus_json = ? WHERE id = ?", [syllabusStr, courseId]);
    if (isApprovedCourse) {
      await query("UPDATE cms_classes SET syllabus_json = ? WHERE id = ?", [syllabusStr, courseId]).catch(() => {});
    }

    return res.json({
      success: true,
      pendingApproval: false,
      message: "Course syllabus saved to database.",
      data: syllabusList
    });
  } catch (err: any) {
    console.error("[Teacher Update Syllabus Error]:", err);
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// GET /api/teacher/courses/:id/workspace (Aligned Teacher Course Workspace Data - Strictly Ownership Scoped)
router.get("/courses/:id/workspace", async (req: Request, res: Response) => {
  try {
    const courseId = req.params.id;
    const teacherId = req.user!.id;

    if (!(await verifyCourseOwnership(teacherId, courseId, req.user!.roleName))) {
      return res.status(403).json({
        success: false,
        error: { code: "FORBIDDEN", message: "You are not authorized to access this course workspace." }
      });
    }

    const [courseRows]: [any[], any] = await query(`
      SELECT c.*, cat.name as category_name
      FROM courses c
      LEFT JOIN course_categories cat ON c.category_id = cat.id
      WHERE c.id = ? AND c.deleted_at IS NULL
    `, [courseId]);
    if (courseRows.length === 0) {
      return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Course not found." } });
    }
    const course = courseRows[0];

    const [studentRows]: [any[], any] = await query(`
      SELECT u.id, u.name, u.email, u.phone, e.status as enrollmentStatus,
             e.progress, e.attendance_percentage as attendance, e.avg_grade as avgGrade, e.joined_date as joinedDate
      FROM enrollments e
      INNER JOIN users u ON e.student_id = u.id
      WHERE e.course_id = ? AND e.status IN ('Active', 'Completed') AND u.deleted_at IS NULL
      ORDER BY e.joined_date DESC
    `, [courseId]);

    const [sessionRows]: [any[], any] = await query(`
      SELECT id, course_id as courseId, title, description, date, time, duration, timezone, link, status
      FROM sessions
      WHERE course_id = ? AND deleted_at IS NULL
      ORDER BY date ASC, time ASC
    `, [courseId]);

    const [resourceRows]: [any[], any] = await query(`
      SELECT r.id, r.title, r.description, r.course_id as courseId, r.file_name as fileName,
             r.file_path as filePath, r.file_url as fileUrl, r.external_url as externalUrl,
             r.file_type as fileType, r.mime_type as mimeType, r.category, r.file_size as fileSize,
             r.visibility, r.uploaded_at as uploadedAt,
             COALESCE(u.name, 'Instructor') as uploadedByName
      FROM resources r
      LEFT JOIN users u ON r.teacher_id = u.id
      WHERE r.course_id = ? AND r.deleted_at IS NULL
      ORDER BY r.created_at DESC, r.uploaded_at DESC
    `, [courseId]);

    const [assignmentRows]: [any[], any] = await query(`
      SELECT a.id, a.course_id as courseId, a.title, a.description, a.instructions, a.start_date as startDate,
             a.publish_date as publishDate, a.due_date as dueDate, a.max_points as maxPoints,
             a.submission_type as submissionType, a.status,
             a.attachment_url as attachmentUrl, a.attachment_name as attachmentName,
             (SELECT COUNT(*) FROM assignment_submissions s WHERE s.assignment_id = a.id) as submissionsCount,
             (SELECT COUNT(*) FROM assignment_submissions s WHERE s.assignment_id = a.id AND s.status = 'Graded') as gradedCount
      FROM assignments a
      WHERE a.course_id = ? AND a.deleted_at IS NULL
      ORDER BY a.due_date ASC, a.created_at DESC
    `, [courseId]);

    const assignmentIds = (assignmentRows || []).map((a: any) => a.id);
    const assignmentFilesMap: Record<string, any[]> = {};
    if (assignmentIds.length > 0) {
      const ph = assignmentIds.map(() => "?").join(",");
      try {
        const [afRows]: [any[], any] = await query(
          `SELECT id, assignment_id, file_name, file_type, mime_type, file_size, created_at
           FROM assignment_files
           WHERE assignment_id IN (${ph})
           ORDER BY created_at ASC`,
          assignmentIds
        );
        for (const af of afRows || []) {
          const aid = String(af.assignment_id);
          if (!assignmentFilesMap[aid]) assignmentFilesMap[aid] = [];
          assignmentFilesMap[aid].push({
            id: af.id,
            fileName: repairMojibakeFilename(af.file_name || ""),
            fileType: af.file_type || "file",
            mimeType: af.mime_type || null,
            fileSize: af.file_size || "",
            uploadedAt: af.created_at || null,
            downloadUrl: `/api/files/assignments/${af.id}`
          });
        }
      } catch {
        // Ignore
      }
    }

    // Course private support tickets (student-to-teacher)
    let courseTickets: any[] = [];
    try {
      const [ticketRows]: [any[], any] = await query(`
        SELECT t.*, u.name as student_name, u.email as student_email
        FROM course_tickets t
        INNER JOIN users u ON t.student_id = u.id
        WHERE t.course_id = ? AND COALESCE(t.ticket_type, 'student_course') = 'student_course' AND t.deleted_at IS NULL
        ORDER BY t.last_message_at DESC, t.created_at DESC
      `, [courseId]);
      const tIds = (ticketRows || []).map((t: any) => t.id);
      const tMsgMap: Record<string, any[]> = {};
      if (tIds.length > 0) {
        const ph = tIds.map(() => "?").join(",");
        const [tmRows]: [any[], any] = await query(
          `SELECT id, ticket_id, sender_id, sender_name, sender_role, message,
                  attachment_name, attachment_path, attachment_mime, attachment_size, created_at
           FROM course_ticket_messages
           WHERE ticket_id IN (${ph})
           ORDER BY created_at ASC`,
          tIds
        );
        for (const m of tmRows || []) {
          const tid = String(m.ticket_id);
          if (!tMsgMap[tid]) tMsgMap[tid] = [];
          tMsgMap[tid].push({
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
      courseTickets = (ticketRows || []).map((t: any) => ({
        id: t.id,
        ticketNumber: t.ticket_number,
        courseId: t.course_id,
        courseTitle: course.title,
        studentId: t.student_id,
        studentName: t.student_name || "Student",
        studentEmail: t.student_email || "",
        subject: t.subject,
        status: t.status,
        unreadCount: Number(t.teacher_unread_count || 0),
        lastMessageAt: t.last_message_at || t.created_at,
        createdAt: t.created_at,
        messages: tMsgMap[String(t.id)] || []
      }));
    } catch {
      courseTickets = [];
    }

    const [discThreads]: [any[], any] = await query(`
      SELECT d.id, d.course_id as courseId, d.student_id as authorId,
             d.student_name as authorName, COALESCE(d.author_role, 'Student') as authorRole,
             d.title, d.text, d.time, d.status, d.created_at as createdAt
      FROM discussion_threads d
      WHERE d.course_id = ? AND d.deleted_at IS NULL
      ORDER BY d.created_at DESC
    `, [courseId]);

    const discussions = [];
    for (const t of discThreads || []) {
      const [reps]: [any[], any] = await query(`
        SELECT id, thread_id as threadId, sender_id as senderId, sender_name as senderName, role, time, text, created_at as createdAt
        FROM discussion_replies
        WHERE thread_id = ?
        ORDER BY created_at ASC
      `, [t.id]);
      discussions.push({
        id: t.id,
        courseId: t.courseId,
        authorId: t.authorId,
        authorName: t.authorName || "Student",
        studentName: t.authorName || "Student",
        authorRole: t.authorRole || "Student",
        title: t.title,
        text: t.text,
        time: t.time || "Recent",
        status: t.status || "New",
        replies: (reps || []).map((rp: any) => ({
          id: rp.id,
          senderId: rp.senderId,
          sender: rp.senderName || "Instructor",
          senderName: rp.senderName || "Instructor",
          role: rp.role || "Instructor",
          time: rp.time || "Recent",
          text: rp.text
        }))
      });
    }

    const [feedbackRows]: [any[], any] = await query(`
      SELECT id, course_id as courseId, author_id as authorId, author_name as authorName,
             author_role as authorRole, feedback_type as feedbackType,
             title, content, rating, visibility, created_at as createdAt
      FROM course_feedback
      WHERE course_id = ? AND deleted_at IS NULL
      ORDER BY created_at DESC
    `, [courseId]).catch(() => [[], null]);

    const [revRows]: [any[], any] = await query(`
      SELECT r.*, rev.name as reviewer_name
      FROM course_syllabus_revisions r
      LEFT JOIN users rev ON r.reviewed_by = rev.id
      WHERE r.course_id = ?
      ORDER BY r.created_at DESC
    `, [courseId]).catch(() => [[], null]);

    const syllabusRevisions = (revRows || []).map((rv: any) => {
      let proposedSyllabus: any[] = [];
      try {
        proposedSyllabus = typeof rv.proposed_syllabus_json === "string" ? JSON.parse(rv.proposed_syllabus_json) : (rv.proposed_syllabus_json || []);
      } catch {
        proposedSyllabus = [];
      }
      return {
        id: rv.id,
        courseId: rv.course_id,
        status: rv.status || "Pending",
        proposedSyllabus,
        rejectionReason: rv.rejection_reason || null,
        reviewerName: rv.reviewer_name || null,
        reviewedAt: rv.reviewed_at ? (rv.reviewed_at instanceof Date ? rv.reviewed_at.toISOString() : String(rv.reviewed_at)) : null,
        createdAt: rv.created_at ? (rv.created_at instanceof Date ? rv.created_at.toISOString() : String(rv.created_at)) : ""
      };
    });

    const formattedFeedback = (feedbackRows || []).map((f: any) => ({
      id: f.id,
      courseId: f.courseId,
      authorId: f.authorId,
      authorName: f.authorName || "User",
      authorRole: f.authorRole || (f.feedbackType === "student" ? "Student" : "Administrator"),
      feedbackType: f.feedbackType || "admin",
      title: f.title || "",
      content: f.content || "",
      rating: f.rating !== null && f.rating !== undefined ? Number(f.rating) : null,
      visibility: f.visibility || "Visible",
      createdAt: f.createdAt ? (f.createdAt instanceof Date ? f.createdAt.toISOString() : String(f.createdAt)) : ""
    }));

    return res.json({
      success: true,
      data: {
        courseId,
        approvalStatus: course.approval_status || "Approved",
        students: (studentRows || []).map((s: any) => ({
          ...s,
          phone: s.phone || "",
          progress: Number(s.progress || 0),
          attendance: Number(s.attendance || 0),
          avgGrade: Number(s.avgGrade || 0),
          joinedDate: s.joinedDate ? (s.joinedDate instanceof Date ? s.joinedDate.toISOString().split("T")[0] : String(s.joinedDate).split("T")[0]) : ""
        })),
        sessions: (sessionRows || []).map((s: any) => {
          const dateStr = formatDateOnly(s.date);
          const availability = evaluateSessionAvailability({
            date: dateStr,
            time: s.time,
            duration: s.duration,
            status: s.status,
            timezone: s.timezone
          });
          return {
            ...s,
            description: s.description || "",
            date: dateStr,
            timezone: availability.timezone,
            availability
          };
        }),
        resources: (resourceRows || []).map((r: any) => {
          const extUrl = r.externalUrl || (r.fileUrl && /^https?:\/\//i.test(r.fileUrl) ? r.fileUrl : null) || (r.filePath && /^https?:\/\//i.test(r.filePath) ? r.filePath : null);
          const hasUploadedFile = Boolean(r.filePath && !/^https?:\/\//i.test(r.filePath));
          const repairedFileName = repairMojibakeFilename(r.fileName || "");
          const fileCategory = classifyResourceFileType({
            mimeType: r.mimeType,
            fileName: repairedFileName,
            storedName: r.filePath,
            fileType: r.fileType,
            externalUrl: extUrl
          });
          return {
            id: r.id,
            courseId: r.courseId,
            title: r.title,
            description: r.description || "",
            fileType: r.fileType || (extUrl ? "link" : "file"),
            mimeType: r.mimeType || null,
            category: r.category || "General",
            fileCategory,
            fileSize: r.fileSize || (extUrl ? "External Link" : ""),
            fileName: repairedFileName,
            externalUrl: extUrl || "",
            downloadUrl: hasUploadedFile ? `/api/files/resources/${r.id}` : (extUrl || ""),
            hasUploadedFile,
            visibility: r.visibility || "Visible",
            uploadedByName: r.uploadedByName || "Instructor",
            uploadedAt: r.uploadedAt ? (r.uploadedAt instanceof Date ? r.uploadedAt.toISOString().split("T")[0] : String(r.uploadedAt).split("T")[0]) : ""
          };
        }),
        assignments: (assignmentRows || []).map((a: any) => ({
          id: a.id,
          courseId: a.courseId,
          title: a.title,
          description: a.description || "",
          instructions: a.instructions || "",
          startDate: (a.startDate || a.publishDate) ? String(a.startDate || a.publishDate).split("T")[0] : "",
          publishDate: a.publishDate ? (a.publishDate instanceof Date ? a.publishDate.toISOString().split("T")[0] : String(a.publishDate).split("T")[0]) : "",
          dueDate: a.dueDate ? (a.dueDate instanceof Date ? a.dueDate.toISOString().split("T")[0] : String(a.dueDate).split("T")[0]) : "",
          maxPoints: Number(a.maxPoints || 100),
          submissionType: a.submissionType || "File & Link",
          status: a.status || "Published",
          attachmentUrl: a.attachmentUrl || "",
          attachmentName: a.attachmentName || "",
          attachments: assignmentFilesMap[String(a.id)] || [],
          submissionsCount: Number(a.submissionsCount || 0),
          gradedCount: Number(a.gradedCount || 0)
        })),
        tickets: courseTickets,
        discussions,
        feedback: {
          studentFeedback: formattedFeedback.filter((f: any) => f.feedbackType === "student"),
          adminFeedback: formattedFeedback.filter((f: any) => f.feedbackType !== "student")
        },
        syllabusRevisions,
        pendingSyllabusRevision: syllabusRevisions.find((rv: any) => rv.status === "Pending") || null
      }
    });
  } catch (err: any) {
    console.error("[Teacher Course Workspace Error]:", err);
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// -------------------------------------------------------------
// GET /api/teacher/students (All students enrolled in teacher's courses)
// -------------------------------------------------------------
router.get("/students", async (req: Request, res: Response) => {
  try {
    const teacherId = req.user!.id;
    const isSuperAdmin = req.user!.roleName === "Administrator" || req.user!.roleName === "admin";

    const [rows]: [any[], any] = await query(`
      SELECT u.id, u.name, u.email, u.phone, u.status,
             e.progress, e.attendance_percentage as attendance, e.avg_grade as avgGrade, e.joined_date as joinedDate,
             c.id as courseId, c.title as courseTitle
      FROM enrollments e
      INNER JOIN users u ON e.student_id = u.id
      INNER JOIN courses c ON e.course_id = c.id
      WHERE (${isSuperAdmin ? "1=1" : "c.teacher_id = ?"}) AND u.deleted_at IS NULL AND c.deleted_at IS NULL
      ORDER BY e.joined_date DESC
    `, isSuperAdmin ? [] : [teacherId]);

    const formatted = rows.map(s => ({
      id: s.id,
      name: s.name,
      email: s.email,
      phone: s.phone || "",
      courseId: s.courseId,
      courseTitle: s.courseTitle,
      progress: s.progress || 0,
      attendance: s.attendance !== null && s.attendance !== undefined ? Number(s.attendance) : null,
      avgGrade: s.avgGrade || 0,
      status: s.status,
      joinedDate: s.joinedDate ? (s.joinedDate instanceof Date ? s.joinedDate.toISOString().split("T")[0] : String(s.joinedDate).split("T")[0]) : ""
    }));

    return res.json({ success: true, data: formatted });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// -------------------------------------------------------------
// GET /api/teacher/courses/:id/students
// -------------------------------------------------------------
router.get("/courses/:id/students", async (req: Request, res: Response) => {
  try {
    const courseId = req.params.id;
    const teacherId = req.user!.id;

    if (!(await verifyCourseOwnership(teacherId, courseId, req.user!.roleName))) {
      return res.status(403).json({ success: false, error: { code: "FORBIDDEN", message: "You do not own this course." } });
    }

    const [rows]: [any[], any] = await query(`
      SELECT u.id, u.name, u.email, u.phone, u.status,
             e.progress, e.attendance_percentage as attendance, e.avg_grade as avgGrade, e.joined_date as joinedDate,
             c.id as courseId, c.title as courseTitle
      FROM enrollments e
      INNER JOIN users u ON e.student_id = u.id
      INNER JOIN courses c ON e.course_id = c.id
      WHERE e.course_id = ? AND u.deleted_at IS NULL
    `, [courseId]);

    const formatted = rows.map(s => ({
      id: s.id,
      name: s.name,
      email: s.email,
      phone: s.phone || "",
      courseId: s.courseId,
      courseTitle: s.courseTitle,
      progress: s.progress || 0,
      attendance: s.attendance !== null && s.attendance !== undefined ? Number(s.attendance) : null,
      avgGrade: s.avgGrade || 0,
      status: s.status,
      joinedDate: s.joinedDate ? (s.joinedDate instanceof Date ? s.joinedDate.toISOString().split("T")[0] : String(s.joinedDate).split("T")[0]) : ""
    }));

    return res.json({ success: true, data: formatted });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// -------------------------------------------------------------
// GET /api/teacher/sessions (All sessions for teacher's courses)
// -------------------------------------------------------------
router.get("/sessions", async (req: Request, res: Response) => {
  try {
    const teacherId = req.user!.id;
    const isSuperAdmin = req.user!.roleName === "Administrator" || req.user!.roleName === "admin";

    const [rows]: [any[], any] = await query(`
      SELECT s.id, s.course_id as courseId, c.title as courseTitle, s.title, s.description, s.date, s.time, s.duration, s.timezone, s.link, s.status,
             COALESCE(u.name, 'Instructor') as teacherName,
             (SELECT COUNT(*) FROM enrollments e WHERE e.course_id = s.course_id AND e.status IN ('Active', 'Completed')) as studentCount
      FROM sessions s
      INNER JOIN courses c ON s.course_id = c.id
      LEFT JOIN users u ON COALESCE(s.teacher_id, c.teacher_id) = u.id
      WHERE (${isSuperAdmin ? "1=1" : "c.teacher_id = ?"}) AND s.deleted_at IS NULL AND c.deleted_at IS NULL
      ORDER BY s.date ASC, s.time ASC
    `, isSuperAdmin ? [] : [teacherId]);

    const formatted = rows.map(sess => {
      const dateStr = formatDateOnly(sess.date);
      const availability = evaluateSessionAvailability({
        date: dateStr,
        time: sess.time,
        duration: sess.duration,
        status: sess.status,
        timezone: sess.timezone
      });
      return {
        id: sess.id,
        courseId: sess.courseId,
        courseTitle: sess.courseTitle,
        teacherName: sess.teacherName || "Instructor",
        title: sess.title,
        description: sess.description || "",
        date: dateStr,
        time: sess.time,
        duration: sess.duration || "2 hours",
        timezone: availability.timezone,
        link: sess.link || "",
        status: sess.status || "Scheduled",
        availability,
        studentCount: sess.studentCount || 0
      };
    });

    return res.json({ success: true, data: formatted });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// -------------------------------------------------------------
// GET /api/teacher/sessions/:id/join (Server-validated scheduled window join)
// -------------------------------------------------------------
router.get("/sessions/:id/join", async (req: Request, res: Response) => {
  try {
    const sessionId = req.params.id;
    const teacherId = req.user!.id;
    const isSuperAdmin = req.user!.roleName === "Administrator" || req.user!.roleName === "admin";

    const [rows]: [any[], any] = await query(
      `SELECT s.*, c.teacher_id as course_teacher_id
       FROM sessions s
       INNER JOIN courses c ON s.course_id = c.id
       WHERE s.id = ? AND s.deleted_at IS NULL
       LIMIT 1`,
      [sessionId]
    );
    if (rows.length === 0) {
      return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Class session not found." } });
    }
    const sess = rows[0];
    if (!isSuperAdmin && sess.course_teacher_id !== teacherId && sess.teacher_id !== teacherId) {
      return res.status(403).json({
        success: false,
        error: { code: "FORBIDDEN", message: "You are not authorized to join this class session." }
      });
    }

    const availability = evaluateSessionAvailability({
      date: sess.date,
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

// -------------------------------------------------------------
// POST /api/teacher/courses/:id/sessions
// -------------------------------------------------------------
router.post("/courses/:id/sessions", async (req: Request, res: Response) => {
  try {
    const courseId = req.params.id;
    const teacherId = req.user!.id;
    const isSuperAdmin = req.user!.roleName === "Administrator" || req.user!.roleName === "admin";
    const { title, description, date, time, duration, timezone, link, status } = req.body;

    if (!title || !String(title).trim() || !date || !time) {
      return res.status(400).json({
        success: false,
        error: { code: "MISSING_FIELDS", message: "Session title, date, and time are required." }
      });
    }

    const normalizedDate = formatDateOnly(date);
    if (!isValidDateOnly(normalizedDate)) {
      return res.status(400).json({
        success: false,
        error: { code: "INVALID_DATE", message: "Session date must be a valid calendar date (YYYY-MM-DD)." }
      });
    }

    const [courseRows]: [any[], any] = await query(
      "SELECT id, teacher_id, requested_by, approval_status FROM courses WHERE id = ? AND deleted_at IS NULL",
      [courseId]
    );
    if (courseRows.length === 0) {
      return res.status(404).json({
        success: false,
        error: { code: "COURSE_NOT_FOUND", message: "Course not found." }
      });
    }

    if (!isSuperAdmin && courseRows[0].teacher_id !== teacherId && courseRows[0].requested_by !== teacherId) {
      return res.status(403).json({
        success: false,
        error: { code: "FORBIDDEN", message: "You do not own this course." }
      });
    }

    // Block class scheduling on unapproved (Pending or Rejected) courses
    const approvalStatus = String(courseRows[0].approval_status || "Approved");
    if (!isSuperAdmin && approvalStatus !== "Approved") {
      return res.status(403).json({
        success: false,
        error: {
          code: "COURSE_NOT_APPROVED",
          message: "Class scheduling becomes available after administrator approval."
        }
      });
    }

    const effectiveTeacherId = courseRows[0].teacher_id || teacherId;
    const sessionId = `sess-${crypto.randomBytes(6).toString("hex")}`;
    const resolvedDuration = duration || "2 hours";
    const resolvedStatus = status || "Scheduled";
    const resolvedTimezone = timezone || process.env.ACADEMY_TIMEZONE || "Asia/Tehran";

    await query(`
      INSERT INTO sessions (id, course_id, teacher_id, title, description, date, time, duration, timezone, link, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `, [sessionId, courseId, effectiveTeacherId, String(title).trim(), description ? String(description).trim() : null, normalizedDate, time, resolvedDuration, resolvedTimezone, link || null, resolvedStatus]);

    const availability = evaluateSessionAvailability({
      date: normalizedDate,
      time,
      duration: resolvedDuration,
      status: resolvedStatus,
      timezone: resolvedTimezone
    });

    return res.status(201).json({
      success: true,
      data: {
        id: sessionId,
        courseId,
        title: String(title).trim(),
        description: description ? String(description).trim() : "",
        date: normalizedDate,
        time,
        duration: resolvedDuration,
        timezone: availability.timezone,
        link: link || "",
        status: resolvedStatus,
        availability
      }
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// -------------------------------------------------------------
// PUT /api/teacher/sessions/:id (Ownership verification enforced)
// -------------------------------------------------------------
router.put("/sessions/:id", async (req: Request, res: Response) => {
  try {
    const sessionId = req.params.id;
    const teacherId = req.user!.id;
    const isSuperAdmin = req.user!.roleName === "Administrator" || req.user!.roleName === "admin";
    const { title, description, date, time, duration, timezone, link, status } = req.body;

    // Verify session existence and course ownership
    const [rows]: [any[], any] = await query(`
      SELECT s.*, c.teacher_id as course_teacher_id
      FROM sessions s
      INNER JOIN courses c ON s.course_id = c.id
      WHERE s.id = ? AND s.deleted_at IS NULL
    `, [sessionId]);

    if (rows.length === 0) {
      return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Session not found." } });
    }

    if (!isSuperAdmin && rows[0].course_teacher_id !== teacherId && rows[0].teacher_id !== teacherId) {
      return res.status(403).json({
        success: false,
        error: { code: "FORBIDDEN", message: "You do not have permission to modify sessions belonging to other faculty." }
      });
    }

    const existing = rows[0];
    const nextTitle = title !== undefined ? String(title).trim() : existing.title;
    if (!nextTitle) {
      return res.status(400).json({ success: false, error: { code: "MISSING_TITLE", message: "Session title cannot be empty." } });
    }
    const nextDesc = description !== undefined ? (String(description).trim() || null) : existing.description;
    let nextDateStr = formatDateOnly(existing.date);
    if (date !== undefined && String(date).trim()) {
      const parsedNextDate = formatDateOnly(date);
      if (!isValidDateOnly(parsedNextDate)) {
        return res.status(400).json({
          success: false,
          error: { code: "INVALID_DATE", message: "Session date must be a valid calendar date (YYYY-MM-DD)." }
        });
      }
      nextDateStr = parsedNextDate;
    }
    const nextTime = time !== undefined && String(time).trim() ? String(time).trim() : existing.time;
    const nextDuration = duration !== undefined && String(duration).trim() ? String(duration).trim() : existing.duration;
    const nextTz = timezone !== undefined && String(timezone).trim() ? String(timezone).trim() : existing.timezone;
    const nextLink = link !== undefined ? (String(link).trim() || null) : existing.link;
    const nextStatus = status !== undefined && String(status).trim() ? String(status).trim() : existing.status;

    await query(`
      UPDATE sessions
      SET title = ?,
          description = ?,
          date = ?,
          time = ?,
          duration = ?,
          timezone = ?,
          link = ?,
          status = ?
      WHERE id = ?
    `, [nextTitle, nextDesc, nextDateStr, nextTime, nextDuration, nextTz, nextLink, nextStatus, sessionId]);

    const dateStr = nextDateStr;
    const availability = evaluateSessionAvailability({
      date: dateStr,
      time: nextTime,
      duration: nextDuration,
      status: nextStatus,
      timezone: nextTz
    });

    return res.json({
      success: true,
      data: {
        id: sessionId,
        courseId: existing.course_id,
        title: nextTitle,
        description: nextDesc || "",
        date: dateStr,
        time: nextTime,
        duration: nextDuration,
        timezone: availability.timezone,
        link: nextLink || "",
        status: nextStatus,
        availability
      },
      message: "Session updated successfully."
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// -------------------------------------------------------------
// DELETE /api/teacher/sessions/:id (Ownership verification enforced)
// -------------------------------------------------------------
router.delete("/sessions/:id", async (req: Request, res: Response) => {
  try {
    const sessionId = req.params.id;
    const teacherId = req.user!.id;
    const isSuperAdmin = req.user!.roleName === "Administrator" || req.user!.roleName === "admin";

    // Verify session existence and course ownership
    const [rows]: [any[], any] = await query(`
      SELECT s.id, s.course_id, c.teacher_id
      FROM sessions s
      INNER JOIN courses c ON s.course_id = c.id
      WHERE s.id = ? AND s.deleted_at IS NULL
    `, [sessionId]);

    if (rows.length === 0) {
      return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Session not found." } });
    }

    if (!isSuperAdmin && rows[0].teacher_id !== teacherId) {
      return res.status(403).json({
        success: false,
        error: { code: "FORBIDDEN", message: "You do not have permission to delete sessions belonging to other faculty." }
      });
    }

    // Preserve soft-delete behavior
    await query("UPDATE sessions SET deleted_at = NOW() WHERE id = ?", [sessionId]);
    return res.json({ success: true, message: "Session removed successfully." });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// -------------------------------------------------------------
// GET /api/teacher/assignments (All assignments for teacher's courses)
// -------------------------------------------------------------
router.get("/assignments", async (req: Request, res: Response) => {
  try {
    const teacherId = req.user!.id;
    const isSuperAdmin = req.user!.roleName === "Administrator" || req.user!.roleName === "admin";

    const [rows]: [any[], any] = await query(`
      SELECT a.id, a.course_id as courseId, c.title as courseTitle, a.title, a.description, a.instructions,
             a.start_date as startDate, a.publish_date as publishDate, a.due_date as dueDate,
             a.max_points as maxPoints, a.submission_type as submissionType, a.status,
             a.attachment_url as attachmentUrl, a.attachment_name as attachmentName,
             (SELECT COUNT(*) FROM assignment_submissions s WHERE s.assignment_id = a.id) as submissionsCount,
             (SELECT COUNT(*) FROM assignment_submissions s WHERE s.assignment_id = a.id AND s.status = 'Graded') as gradedCount,
             (SELECT COUNT(*) FROM enrollments e INNER JOIN users u ON e.student_id = u.id WHERE e.course_id = a.course_id AND e.status IN ('Active', 'Completed') AND u.deleted_at IS NULL) as enrolledCount
      FROM assignments a
      INNER JOIN courses c ON a.course_id = c.id
      WHERE (${isSuperAdmin ? "1=1" : "c.teacher_id = ?"}) AND a.deleted_at IS NULL AND c.deleted_at IS NULL
      ORDER BY a.due_date ASC, a.created_at DESC
    `, isSuperAdmin ? [] : [teacherId]);

    const assignmentIds = rows.map((a: any) => a.id);
    const filesMap: Record<string, any[]> = {};
    if (assignmentIds.length > 0) {
      const ph = assignmentIds.map(() => "?").join(",");
      try {
        const [fRows]: [any[], any] = await query(
          `SELECT id, assignment_id, file_name, file_type, mime_type, file_size, created_at
           FROM assignment_files
           WHERE assignment_id IN (${ph})
           ORDER BY created_at ASC`,
          assignmentIds
        );
        for (const f of fRows || []) {
          const aid = String(f.assignment_id);
          if (!filesMap[aid]) filesMap[aid] = [];
          filesMap[aid].push({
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
        // Ignore
      }
    }

    const formatted = rows.map(ass => ({
      id: ass.id,
      courseId: ass.courseId,
      courseTitle: ass.courseTitle,
      title: ass.title,
      description: ass.description || "",
      instructions: ass.instructions || "",
      startDate: (ass.startDate || ass.publishDate) ? String(ass.startDate || ass.publishDate).split("T")[0] : "",
      publishDate: ass.publishDate ? (ass.publishDate instanceof Date ? ass.publishDate.toISOString().split("T")[0] : String(ass.publishDate).split("T")[0]) : "",
      dueDate: ass.dueDate ? (ass.dueDate instanceof Date ? ass.dueDate.toISOString().split("T")[0] : String(ass.dueDate).split("T")[0]) : "",
      maxPoints: Number(ass.maxPoints ?? 100),
      submissionType: ass.submissionType || "File & Link",
      status: ass.status || "Published",
      attachmentUrl: ass.attachmentUrl || "",
      attachmentName: repairMojibakeFilename(ass.attachmentName || ""),
      attachments: filesMap[String(ass.id)] || [],
      submissionsCount: Number(ass.submissionsCount ?? 0),
      gradedCount: Number(ass.gradedCount ?? 0),
      enrolledCount: Number(ass.enrolledCount ?? 0),
      submissions: []
    }));

    return res.json({ success: true, data: formatted });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// -------------------------------------------------------------
// GET /api/teacher/assignments/:id/submissions (Enrolled students & real submissions for an assignment)
// -------------------------------------------------------------
router.get("/assignments/:id/submissions", async (req: Request, res: Response) => {
  try {
    const teacherId = req.user!.id;
    const isSuperAdmin = req.user!.roleName === "Administrator" || req.user!.roleName === "admin";
    const assignmentId = req.params.id;

    const [asgRows]: [any[], any] = await query(
      `SELECT a.*, c.title as course_title, c.teacher_id as course_teacher_id
       FROM assignments a
       INNER JOIN courses c ON a.course_id = c.id
       WHERE a.id = ? AND a.deleted_at IS NULL AND c.deleted_at IS NULL
       LIMIT 1`,
      [assignmentId]
    );

    if (asgRows.length === 0) {
      return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Assignment not found." } });
    }

    const asg = asgRows[0];
    if (!isSuperAdmin && asg.course_teacher_id !== teacherId) {
      return res.status(403).json({
        success: false,
        error: { code: "FORBIDDEN", message: "You are not authorized to view submissions for this assignment." }
      });
    }

    const [fileRows]: [any[], any] = await query(
      `SELECT id, assignment_id, file_name, file_type, mime_type, file_size, created_at
       FROM assignment_files
       WHERE assignment_id = ?
       ORDER BY created_at ASC`,
      [assignmentId]
    ).catch(() => [[], null]);

    const [enrolledRows]: [any[], any] = await query(
      `SELECT u.id as student_id, u.name as student_name, u.email as student_email, u.avatar_url as student_avatar,
              e.status as enrollment_status,
              sub.id as submission_id, sub.submitted_at, sub.github_url, sub.notes,
              sub.status as raw_status, sub.grade, sub.feedback,
              sub.submitted_file_name, sub.submitted_file_path, sub.submitted_file_size, sub.submitted_file_type,
              sub.corrected_file_name, sub.corrected_file_path
       FROM enrollments e
       INNER JOIN users u ON e.student_id = u.id
       LEFT JOIN assignment_submissions sub ON sub.assignment_id = ? AND sub.student_id = u.id
       WHERE e.course_id = ? AND e.status IN ('Active', 'Completed') AND u.deleted_at IS NULL
       ORDER BY CASE WHEN sub.id IS NULL THEN 1 ELSE 0 END, sub.submitted_at DESC, u.name ASC`,
      [assignmentId, asg.course_id]
    );

    // Also include any existing submission from a student whose enrollment changed later
    const [extraSubRows]: [any[], any] = await query(
      `SELECT u.id as student_id, u.name as student_name, u.email as student_email, u.avatar_url as student_avatar,
              'Inactive' as enrollment_status,
              sub.id as submission_id, sub.submitted_at, sub.github_url, sub.notes,
              sub.status as raw_status, sub.grade, sub.feedback,
              sub.submitted_file_name, sub.submitted_file_path, sub.submitted_file_size, sub.submitted_file_type,
              sub.corrected_file_name, sub.corrected_file_path
       FROM assignment_submissions sub
       INNER JOIN users u ON sub.student_id = u.id
       WHERE sub.assignment_id = ?`,
      [assignmentId]
    );

    const seenStudentIds = new Set<string>();
    const combinedRows: any[] = [];
    for (const r of [...(enrolledRows || []), ...(extraSubRows || [])]) {
      const sid = String(r.student_id);
      if (seenStudentIds.has(sid)) continue;
      seenStudentIds.add(sid);
      combinedRows.push(r);
    }

    const dueDateStr = asg.due_date
      ? (asg.due_date instanceof Date ? asg.due_date.toISOString().split("T")[0] : String(asg.due_date).split("T")[0])
      : "";
    const dueEndMs = dueDateStr ? new Date(`${dueDateStr}T23:59:59.999Z`).getTime() : null;

    const submissions = combinedRows.map((row: any) => {
      let displayStatus: "Not submitted" | "Submitted" | "Late submission" | "Graded" = "Not submitted";
      if (row.submission_id) {
        if (row.raw_status === "Graded" || (row.grade !== null && row.grade !== undefined)) {
          displayStatus = "Graded";
        } else {
          const subMs = row.submitted_at ? new Date(row.submitted_at).getTime() : null;
          const isLate =
            row.raw_status === "Late" ||
            (dueEndMs !== null && subMs !== null && !isNaN(subMs) && subMs > dueEndMs);
          displayStatus = isLate ? "Late submission" : "Submitted";
        }
      }

      return {
        studentId: row.student_id,
        studentName: row.student_name || "Student",
        studentEmail: row.student_email || "",
        studentAvatar: row.student_avatar || "",
        enrollmentStatus: row.enrollment_status || "Active",
        submissionId: row.submission_id || null,
        status: displayStatus,
        rawStatus: row.raw_status || null,
        submittedAt: row.submitted_at
          ? (row.submitted_at instanceof Date ? row.submitted_at.toISOString() : String(row.submitted_at))
          : null,
        notes: row.notes || "",
        githubUrl: row.github_url || "",
        grade: row.grade !== null && row.grade !== undefined ? Number(row.grade) : null,
        feedback: row.feedback || "",
        submittedFileName: row.submitted_file_name ? repairMojibakeFilename(row.submitted_file_name) : null,
        submittedFileSize: row.submitted_file_size || null,
        submittedFileType: row.submitted_file_type || null,
        submittedFileUrl: row.submission_id && row.submitted_file_path ? `/api/files/submissions/${row.submission_id}` : null,
        correctedFileName: row.corrected_file_name ? repairMojibakeFilename(row.corrected_file_name) : null,
        correctedFileSize: null,
        correctedFileUrl: row.submission_id && row.corrected_file_path ? `/api/files/submissions/${row.submission_id}?type=corrected` : null
      };
    });

    const submittedCount = submissions.filter(s => Boolean(s.submissionId)).length;
    const gradedCount = submissions.filter(s => s.status === "Graded").length;
    const lateCount = submissions.filter(s => s.status === "Late submission").length;

    return res.json({
      success: true,
      data: {
        assignment: {
          id: asg.id,
          courseId: asg.course_id,
          courseTitle: asg.course_title,
          title: asg.title,
          description: asg.description || "",
          instructions: asg.instructions || "",
          startDate: (asg.start_date || asg.publish_date) ? String(asg.start_date || asg.publish_date).split("T")[0] : "",
          dueDate: dueDateStr,
          maxPoints: Number(asg.max_points ?? 100),
          submissionType: asg.submission_type || "File & Link",
          status: asg.status || "Published",
          attachments: (fileRows || []).map((f: any) => ({
            id: f.id,
            fileName: repairMojibakeFilename(f.file_name || ""),
            fileType: f.file_type || "file",
            mimeType: f.mime_type || null,
            fileSize: f.file_size || "",
            downloadUrl: `/api/files/assignments/${f.id}`
          })),
          enrolledCount: submissions.length,
          submissionsCount: submittedCount,
          gradedCount,
          lateCount
        },
        submissions
      }
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// -------------------------------------------------------------
// POST /api/teacher/courses/:id/assignments (Supports multi-file educational attachments)
// -------------------------------------------------------------
router.post(
  "/courses/:id/assignments",
  verifyCourseBeforeResourceUpload,
  handleUpload(uploadAssignmentFile.array("attachments", 10)),
  async (req: Request, res: Response) => {
    const uploadedFiles = (req.files as Express.Multer.File[]) || [];
    try {
      const courseId = req.params.id;
      const teacherId = req.user!.id;
      const { title, description, instructions, startDate, publishDate, dueDate, maxPoints, submissionType, status } = req.body;

      if (!title || !String(title).trim() || !dueDate) {
        cleanupUploadedFiles(uploadedFiles);
        return res.status(400).json({
          success: false,
          error: { code: "MISSING_FIELDS", message: "Assignment title and due date are required." }
        });
      }

      const asgId = `asg-${crypto.randomBytes(6).toString("hex")}`;
      const cleanStart = (startDate || publishDate)
        ? String(startDate || publishDate).substring(0, 10)
        : new Date().toISOString().split("T")[0];
      const cleanDue = String(dueDate).substring(0, 10);
      const parsedPoints = Math.max(1, Math.round(Number(maxPoints || 100)));
      const resolvedStatus = status === "Draft" || status === "Archived" ? status : "Published";
      const resolvedSubType = submissionType ? String(submissionType).trim() : "File & Link";

      const firstFile = uploadedFiles[0] || null;
      await query(`
        INSERT INTO assignments (
          id, course_id, teacher_id, title, description, instructions,
          start_date, publish_date, due_date, max_points, submission_type, status,
          attachment_url, attachment_name
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `, [
        asgId,
        courseId,
        teacherId,
        String(title).trim(),
        description ? String(description).trim() : "",
        instructions ? String(instructions).trim() : null,
        cleanStart,
        cleanStart,
        cleanDue,
        parsedPoints,
        resolvedSubType,
        resolvedStatus,
        firstFile ? `/uploads/assignments/${firstFile.filename}` : null,
        firstFile ? firstFile.originalname : null
      ]);

      const persistedAttachments: any[] = [];
      for (const file of uploadedFiles) {
        const relPath = `/uploads/assignments/${file.filename}`;
        const ext = path.extname(file.originalname).replace(".", "").toLowerCase() || "file";
        const sizeLabel = formatBytesLabel(file.size);
        const [insRes]: [any, any] = await query(`
          INSERT INTO assignment_files (assignment_id, file_name, stored_name, file_path, file_url, file_type, mime_type, file_size, uploaded_by)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `, [asgId, file.originalname, file.filename, relPath, relPath, ext, file.mimetype, sizeLabel, teacherId]);
        const fileId = insRes?.insertId;

        persistedAttachments.push({
          id: fileId,
          fileName: file.originalname,
          fileType: ext,
          mimeType: file.mimetype,
          fileSize: sizeLabel,
          downloadUrl: `/api/files/assignments/${fileId}`
        });
      }

      return res.status(201).json({
        success: true,
        data: {
          id: asgId,
          courseId,
          title: String(title).trim(),
          description: description ? String(description).trim() : "",
          instructions: instructions ? String(instructions).trim() : "",
          startDate: cleanStart,
          publishDate: cleanStart,
          dueDate: cleanDue,
          maxPoints: parsedPoints,
          submissionType: resolvedSubType,
          status: resolvedStatus,
          attachments: persistedAttachments,
          submissions: []
        },
        message: "Assignment created successfully."
      });
    } catch (err: any) {
      cleanupUploadedFiles(uploadedFiles);
      return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
    }
  }
);

// -------------------------------------------------------------
// PUT /api/teacher/assignments/:id (Supports adding/removing attachments without touching submissions or grades)
// -------------------------------------------------------------
router.put(
  "/assignments/:id",
  handleUpload(uploadAssignmentFile.array("attachments", 10)),
  async (req: Request, res: Response) => {
    const uploadedFiles = (req.files as Express.Multer.File[]) || [];
    try {
      const asgId = req.params.id;
      const teacherId = req.user!.id;
      const isSuperAdmin = req.user!.roleName === "Administrator" || req.user!.roleName === "admin";
      const { title, description, instructions, startDate, dueDate, maxPoints, submissionType, status, removeAttachmentIds } = req.body;

      const [rows]: [any[], any] = await query(`
        SELECT a.*, c.teacher_id as course_teacher_id
        FROM assignments a
        INNER JOIN courses c ON a.course_id = c.id
        WHERE a.id = ? AND a.deleted_at IS NULL
      `, [asgId]);

      if (rows.length === 0) {
        cleanupUploadedFiles(uploadedFiles);
        return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Assignment not found." } });
      }

      if (!isSuperAdmin && rows[0].course_teacher_id !== teacherId) {
        cleanupUploadedFiles(uploadedFiles);
        return res.status(403).json({ success: false, error: { code: "FORBIDDEN", message: "You do not have permission to modify this assignment." } });
      }

      const existing = rows[0];
      await query(`
        UPDATE assignments
        SET title = ?,
            description = ?,
            instructions = ?,
            start_date = ?,
            due_date = ?,
            max_points = ?,
            submission_type = ?,
            status = ?
        WHERE id = ?
      `, [
        title !== undefined && String(title).trim() ? String(title).trim() : existing.title,
        description !== undefined ? String(description).trim() : existing.description,
        instructions !== undefined ? (String(instructions).trim() || null) : existing.instructions,
        startDate !== undefined && String(startDate).trim() ? String(startDate).substring(0, 10) : existing.start_date,
        dueDate !== undefined && String(dueDate).trim() ? String(dueDate).substring(0, 10) : existing.due_date,
        maxPoints !== undefined && maxPoints !== "" ? Math.max(1, Math.round(Number(maxPoints))) : existing.max_points,
        submissionType !== undefined && String(submissionType).trim() ? String(submissionType).trim() : existing.submission_type,
        status !== undefined && ["Published", "Draft", "Archived"].includes(String(status)) ? String(status) : existing.status,
        asgId
      ]);

      // Remove requested attachment IDs (never touches student submissions or grades)
      let idsToRemove: string[] = [];
      if (removeAttachmentIds) {
        if (Array.isArray(removeAttachmentIds)) {
          idsToRemove = removeAttachmentIds.map(String).filter(Boolean);
        } else if (typeof removeAttachmentIds === "string") {
          try {
            const parsed = JSON.parse(removeAttachmentIds);
            if (Array.isArray(parsed)) idsToRemove = parsed.map(String).filter(Boolean);
          } catch {
            idsToRemove = removeAttachmentIds.split(",").map(s => s.trim()).filter(Boolean);
          }
        }
      }
      for (const remId of idsToRemove) {
        await query("DELETE FROM assignment_files WHERE id = ? AND assignment_id = ?", [remId, asgId]);
      }

      // Append newly uploaded files
      for (const file of uploadedFiles) {
        const relPath = `/uploads/assignments/${file.filename}`;
        const ext = path.extname(file.originalname).replace(".", "").toLowerCase() || "file";
        const sizeLabel = formatBytesLabel(file.size);
        await query(`
          INSERT INTO assignment_files (assignment_id, file_name, stored_name, file_path, file_url, file_type, mime_type, file_size, uploaded_by)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `, [asgId, file.originalname, file.filename, relPath, relPath, ext, file.mimetype, sizeLabel, teacherId]);
      }

      const [updatedFiles]: [any[], any] = await query(
        "SELECT id, file_name, file_type, mime_type, file_size, created_at FROM assignment_files WHERE assignment_id = ? ORDER BY created_at ASC",
        [asgId]
      );

      return res.json({
        success: true,
        data: {
          id: asgId,
          attachments: (updatedFiles || []).map((f: any) => ({
            id: f.id,
            fileName: f.file_name,
            fileType: f.file_type || "file",
            mimeType: f.mime_type || null,
            fileSize: f.file_size || "",
            uploadedAt: f.created_at || null,
            downloadUrl: `/api/files/assignments/${f.id}`
          }))
        },
        message: "Assignment updated successfully."
      });
    } catch (err: any) {
      cleanupUploadedFiles(uploadedFiles);
      return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
    }
  }
);

// -------------------------------------------------------------
// DELETE /api/teacher/assignments/:id (Ownership verification enforced)
// -------------------------------------------------------------
router.delete("/assignments/:id", async (req: Request, res: Response) => {
  try {
    const asgId = req.params.id;
    const teacherId = req.user!.id;
    const isSuperAdmin = req.user!.roleName === "Administrator" || req.user!.roleName === "admin";

    const [rows]: [any[], any] = await query(`
      SELECT a.id, a.course_id, c.teacher_id
      FROM assignments a
      INNER JOIN courses c ON a.course_id = c.id
      WHERE a.id = ? AND a.deleted_at IS NULL
    `, [asgId]);

    if (rows.length === 0) {
      return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Assignment not found." } });
    }

    if (!isSuperAdmin && rows[0].teacher_id !== teacherId) {
      return res.status(403).json({ success: false, error: { code: "FORBIDDEN", message: "You do not have permission to delete this assignment." } });
    }

    await query("UPDATE assignments SET deleted_at = NOW() WHERE id = ?", [asgId]);
    return res.json({ success: true, message: "Assignment removed successfully." });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// -------------------------------------------------------------
// PUT /api/teacher/submissions/:id/grade (Items 12, 13, 14: Strict auth, validation, transaction)
// -------------------------------------------------------------
router.put("/submissions/:id/grade", async (req: Request, res: Response) => {
  try {
    const submissionId = req.params.id;
    const teacherId = req.user!.id;
    const isSuperAdmin = req.user!.roleName === "Administrator" || req.user!.roleName === "admin";
    const { grade, feedback } = req.body;

    // 1. Find the submission, 2. Find assignment, 3. Find course
    const [subRows]: [any[], any] = await query(`
      SELECT sub.id, sub.student_id, sub.assignment_id,
             a.title as assignment_title, a.max_points,
             c.id as course_id, c.teacher_id
      FROM assignment_submissions sub
      INNER JOIN assignments a ON sub.assignment_id = a.id
      INNER JOIN courses c ON a.course_id = c.id
      WHERE sub.id = ? AND a.deleted_at IS NULL AND c.deleted_at IS NULL
    `, [submissionId]);

    if (subRows.length === 0) {
      return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Submission or associated course not found." } });
    }

    const sub = subRows[0];

    // 4. Verify the authenticated teacher owns that course (Admins may grade any submission)
    if (!isSuperAdmin && sub.teacher_id !== teacherId) {
      return res.status(403).json({
        success: false,
        error: { code: "FORBIDDEN", message: "You do not have permission to grade submissions for another instructor's course." }
      });
    }

    // Item 13: Validate grades
    if (grade === undefined || grade === null || grade === "") {
      return res.status(400).json({ success: false, error: { code: "MISSING_GRADE", message: "Grade score is required." } });
    }

    const numGrade = Number(grade);
    if (isNaN(numGrade) || !isFinite(numGrade)) {
      return res.status(400).json({ success: false, error: { code: "INVALID_GRADE", message: "Grade must be numeric." } });
    }

    if (numGrade < 0) {
      return res.status(400).json({ success: false, error: { code: "INVALID_GRADE", message: "Grade cannot be negative." } });
    }

    const maxPoints = sub.max_points != null ? Number(sub.max_points) : 100;
    if (numGrade > maxPoints) {
      return res.status(400).json({
        success: false,
        error: { code: "INVALID_GRADE", message: `Grade cannot exceed the assignment maximum points (${maxPoints}).` }
      });
    }

    // Item 14: Make grading transactional
    const pool = getDbPool();
    if (!pool) {
      throw new Error("Database pool is unavailable");
    }

    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();

      // Step 1: Update submission
      await conn.query(`
        UPDATE assignment_submissions
        SET grade = ?, feedback = ?, status = 'Graded'
        WHERE id = ?
      `, [numGrade, feedback || null, submissionId]);

      // Step 2: Insert submission history
      await conn.query(`
        INSERT INTO submission_history (submission_id, grade, feedback, changed_by, notes)
        VALUES (?, ?, ?, ?, 'Grade and feedback updated by instructor')
      `, [submissionId, numGrade, feedback || null, teacherId]);

      // Step 3: Create notification for student
      await conn.query(`
        INSERT INTO notifications (user_id, type, title, message, link)
        VALUES (?, 'Grade', 'Assignment Graded', ?, '#dashboard')
      `, [sub.student_id, `Your submission for '${sub.assignment_title}' has been graded: ${numGrade}/${maxPoints}.`]);

      await conn.commit();
    } catch (txErr) {
      await conn.rollback();
      throw txErr;
    } finally {
      conn.release();
    }

    return res.json({ success: true, message: "Submission graded successfully!" });
  } catch (err: any) {
    console.error("[Grading Error]:", err);
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// -------------------------------------------------------------
// POST /api/teacher/submissions/:id/corrected-file (Item 15: Authorized before file handling)
// -------------------------------------------------------------
router.post(
  "/submissions/:id/corrected-file",
  verifySubmissionBeforeCorrectedUpload,
  uploadCorrectedFile.single("file"),
  async (req: Request, res: Response) => {
    try {
      const submissionId = req.params.id;
      const file = req.file;

      if (!file) {
        return res.status(400).json({ success: false, error: { code: "FILE_REQUIRED", message: "Please provide a corrected file." } });
      }

      await query(`
        UPDATE assignment_submissions
        SET corrected_file_name = ?, corrected_file_path = ?
        WHERE id = ?
      `, [file.originalname, `/uploads/corrected/${file.filename}`, submissionId]);

      return res.json({
        success: true,
        data: {
          fileName: file.originalname,
          filePath: `/uploads/corrected/${file.filename}`
        }
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
    }
  }
);

// -------------------------------------------------------------
// POST /api/teacher/courses/:id/resources (Supports file upload or external URL; ownership verified)
// -------------------------------------------------------------
router.post(
  "/courses/:id/resources",
  verifyCourseBeforeResourceUpload,
  handleUpload(uploadResourceFile.single("file")),
  async (req: Request, res: Response) => {
    const file = req.file;
    try {
      const courseId = req.params.id;
      const teacherId = req.user!.id;
      const { title, description, externalUrl, resourceUrl, fileType: bodyFileType, category, visibility } = req.body;

      if (!title || !String(title).trim()) {
        cleanupUploadedFiles(file);
        return res.status(400).json({ success: false, error: { code: "MISSING_TITLE", message: "Resource title is required." } });
      }

      const resolvedExternalUrl = String(externalUrl || resourceUrl || "").trim();
      if (!file && !resolvedExternalUrl) {
        return res.status(400).json({
          success: false,
          error: { code: "MISSING_ASSET", message: "Please upload a file from your computer or provide an external resource URL." }
        });
      }

      const resId = `res-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`;
      const fileType = bodyFileType
        ? String(bodyFileType).trim().toLowerCase()
        : file
          ? (file.originalname.split(".").pop()?.toLowerCase() || file.mimetype.split("/")[1] || "file")
          : "link";
      const fileSize = file ? formatBytesLabel(file.size) : "External Link";
      const filePath = file ? `/uploads/resources/${file.filename}` : (resolvedExternalUrl || null);
      const fileName = file ? file.originalname : "External Resource";
      const resolvedVisibility = visibility === "Hidden" ? "Hidden" : "Visible";
      const resolvedCategory = category ? String(category).trim() : "General";

      await query(`
        INSERT INTO resources (
          id, title, description, course_id, teacher_id,
          file_name, stored_name, file_path, file_url, external_url,
          file_type, mime_type, category, file_size, visibility, uploaded_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURDATE())
      `, [
        resId,
        String(title).trim(),
        description ? String(description).trim() : null,
        courseId,
        teacherId,
        fileName,
        file ? file.filename : null,
        filePath,
        filePath,
        resolvedExternalUrl || null,
        fileType,
        file ? file.mimetype : null,
        resolvedCategory,
        fileSize,
        resolvedVisibility
      ]);

      return res.status(201).json({
        success: true,
        data: {
          id: resId,
          courseId,
          title: String(title).trim(),
          description: description ? String(description).trim() : "",
          fileType,
          mimeType: file ? file.mimetype : null,
          category: resolvedCategory,
          fileSize,
          fileName,
          externalUrl: resolvedExternalUrl,
          hasUploadedFile: Boolean(file),
          downloadUrl: file ? `/api/files/resources/${resId}` : resolvedExternalUrl,
          visibility: resolvedVisibility,
          uploadedAt: new Date().toISOString().split("T")[0]
        },
        message: "Resource added to course successfully."
      });
    } catch (err: any) {
      cleanupUploadedFiles(file);
      return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
    }
  }
);

// PUT /api/teacher/courses/:id/resources/:resourceId (Update resource metadata, file, or URL; ownership verified)
router.put(
  "/courses/:id/resources/:resourceId",
  verifyCourseBeforeResourceUpload,
  handleUpload(uploadResourceFile.single("file")),
  async (req: Request, res: Response) => {
    const file = req.file;
    try {
      const { id: courseId, resourceId } = req.params;
      const [existingRows]: [any[], any] = await query(
        "SELECT * FROM resources WHERE id = ? AND course_id = ? AND deleted_at IS NULL",
        [resourceId, courseId]
      );
      if (existingRows.length === 0) {
        cleanupUploadedFiles(file);
        return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Resource not found." } });
      }

      const existing = existingRows[0];
      const { title, description, externalUrl, resourceUrl, fileType, category, visibility } = req.body;
      if (title !== undefined && !String(title).trim()) {
        cleanupUploadedFiles(file);
        return res.status(400).json({ success: false, error: { code: "MISSING_TITLE", message: "Resource title cannot be empty." } });
      }

      const nextTitle = title !== undefined ? String(title).trim() : existing.title;
      const nextDescription = description !== undefined ? (String(description).trim() || null) : existing.description;
      const incomingUrl = externalUrl !== undefined ? String(externalUrl).trim() : (resourceUrl !== undefined ? String(resourceUrl).trim() : undefined);
      const nextExternalUrl = incomingUrl !== undefined ? (incomingUrl || null) : existing.external_url;
      const nextFilePath = file
        ? `/uploads/resources/${file.filename}`
        : (incomingUrl !== undefined && incomingUrl && !existing.stored_name ? incomingUrl : existing.file_path);
      const nextFileName = file ? file.originalname : existing.file_name;
      const nextStoredName = file ? file.filename : existing.stored_name;
      const nextMimeType = file ? file.mimetype : existing.mime_type;
      const nextFileType = fileType !== undefined && String(fileType).trim()
        ? String(fileType).trim().toLowerCase()
        : file
          ? (file.originalname.split(".").pop()?.toLowerCase() || "file")
          : existing.file_type;
      const nextCategory = category !== undefined && String(category).trim() ? String(category).trim() : (existing.category || "General");
      const nextFileSize = file ? formatBytesLabel(file.size) : existing.file_size;
      const nextVisibility = visibility === "Hidden" || visibility === "Visible" ? visibility : existing.visibility;

      await query(`
        UPDATE resources
        SET title = ?, description = ?, file_name = ?, stored_name = ?, file_path = ?, file_url = ?,
            external_url = ?, file_type = ?, mime_type = ?, category = ?, file_size = ?, visibility = ?
        WHERE id = ? AND course_id = ?
      `, [
        nextTitle, nextDescription, nextFileName, nextStoredName, nextFilePath, nextFilePath,
        nextExternalUrl, nextFileType, nextMimeType, nextCategory, nextFileSize, nextVisibility,
        resourceId, courseId
      ]);

      return res.json({
        success: true,
        data: {
          id: resourceId,
          courseId,
          title: nextTitle,
          description: nextDescription || "",
          fileName: nextFileName || "",
          fileType: nextFileType || "file",
          mimeType: nextMimeType || null,
          category: nextCategory,
          fileSize: nextFileSize || "",
          externalUrl: nextExternalUrl || "",
          visibility: nextVisibility,
          downloadUrl: nextStoredName ? `/api/files/resources/${resourceId}` : (nextExternalUrl || "")
        },
        message: "Resource updated successfully."
      });
    } catch (err: any) {
      cleanupUploadedFiles(file);
      return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
    }
  }
);

// DELETE /api/teacher/courses/:id/resources/:resourceId (Ownership verified)
router.delete("/courses/:id/resources/:resourceId", async (req: Request, res: Response) => {
  try {
    const { id: courseId, resourceId } = req.params;
    const teacherId = req.user!.id;

    if (!(await verifyCourseOwnership(teacherId, courseId, req.user!.roleName))) {
      return res.status(403).json({ success: false, error: { code: "FORBIDDEN", message: "You do not own this course." } });
    }

    const [existing]: [any[], any] = await query(
      "SELECT id FROM resources WHERE id = ? AND course_id = ? AND deleted_at IS NULL",
      [resourceId, courseId]
    );
    if (existing.length === 0) {
      return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Resource not found." } });
    }

    await query("UPDATE resources SET deleted_at = NOW() WHERE id = ? AND course_id = ?", [resourceId, courseId]);
    return res.json({ success: true, message: "Resource deleted successfully." });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// DELETE /api/teacher/courses/:id/assignments/:assignmentId (Soft-delete preserving submissions)
router.delete("/courses/:id/assignments/:assignmentId", async (req: Request, res: Response) => {
  try {
    const { id: courseId, assignmentId } = req.params;
    const teacherId = req.user!.id;

    if (!(await verifyCourseOwnership(teacherId, courseId, req.user!.roleName))) {
      return res.status(403).json({ success: false, error: { code: "FORBIDDEN", message: "You do not own this course." } });
    }

    const [existing]: [any[], any] = await query(
      "SELECT id FROM assignments WHERE id = ? AND course_id = ? AND deleted_at IS NULL",
      [assignmentId, courseId]
    );
    if (existing.length === 0) {
      return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Assignment not found." } });
    }

    await query("UPDATE assignments SET deleted_at = NOW() WHERE id = ? AND course_id = ?", [assignmentId, courseId]);
    return res.json({ success: true, message: "Assignment removed successfully (student submissions preserved)." });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// POST /api/teacher/courses/:id/discussions (Instructor starts discussion topic in own course)
router.post("/courses/:id/discussions", async (req: Request, res: Response) => {
  try {
    const courseId = req.params.id;
    const teacherId = req.user!.id;
    const teacherName = req.user!.name || "Instructor";

    if (!(await verifyCourseOwnership(teacherId, courseId, req.user!.roleName))) {
      return res.status(403).json({ success: false, error: { code: "FORBIDDEN", message: "You do not own this course." } });
    }

    const { title, text, message } = req.body;
    const bodyText = text !== undefined ? text : message;
    if (!title || !String(title).trim() || !bodyText || !String(bodyText).trim()) {
      return res.status(400).json({ success: false, error: { code: "MISSING_FIELDS", message: "Discussion title and message are required." } });
    }

    const threadId = `disc-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`;
    const friendlyTime = new Date().toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

    await query(`
      INSERT INTO discussion_threads (id, course_id, student_id, student_name, author_role, title, text, time, status)
      VALUES (?, ?, ?, ?, 'Instructor', ?, ?, ?, 'New')
    `, [threadId, courseId, teacherId, teacherName, String(title).trim(), String(bodyText).trim(), friendlyTime]);

    return res.status(201).json({
      success: true,
      data: {
        id: threadId,
        courseId,
        authorId: teacherId,
        authorName: teacherName,
        studentName: teacherName,
        authorRole: "Instructor",
        title: String(title).trim(),
        text: String(bodyText).trim(),
        time: friendlyTime,
        status: "New",
        replies: []
      },
      message: "Discussion topic created successfully."
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// GET /api/teacher/courses/:id/feedback (View course feedback; read-only for student feedback)
router.get("/courses/:id/feedback", async (req: Request, res: Response) => {
  try {
    const courseId = req.params.id;
    const teacherId = req.user!.id;

    if (!(await verifyCourseOwnership(teacherId, courseId, req.user!.roleName))) {
      return res.status(403).json({ success: false, error: { code: "FORBIDDEN", message: "You do not own this course." } });
    }

    const [rows]: [any[], any] = await query(`
      SELECT id, course_id as courseId, author_id as authorId, author_name as authorName,
             author_role as authorRole, feedback_type as feedbackType,
             title, content, rating, visibility, created_at as createdAt
      FROM course_feedback
      WHERE course_id = ? AND deleted_at IS NULL
      ORDER BY created_at DESC
    `, [courseId]).catch(() => [[], null]);

    const formatted = (rows || []).map((f: any) => ({
      id: f.id,
      courseId: f.courseId,
      authorId: f.authorId,
      authorName: f.authorName || "User",
      authorRole: f.authorRole || (f.feedbackType === "student" ? "Student" : "Administrator"),
      feedbackType: f.feedbackType || "admin",
      title: f.title || "",
      content: f.content || "",
      rating: f.rating !== null && f.rating !== undefined ? Number(f.rating) : null,
      visibility: f.visibility || "Visible",
      createdAt: f.createdAt ? (f.createdAt instanceof Date ? f.createdAt.toISOString() : String(f.createdAt)) : ""
    }));

    return res.json({
      success: true,
      data: {
        studentFeedback: formatted.filter((f: any) => f.feedbackType === "student"),
        adminFeedback: formatted.filter((f: any) => f.feedbackType !== "student")
      }
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// -------------------------------------------------------------
// GET /api/teacher/resources (All resources for teacher's courses)
// -------------------------------------------------------------
router.get("/resources", async (req: Request, res: Response) => {
  try {
    const teacherId = req.user!.id;
    const isSuperAdmin = req.user!.roleName === "Administrator" || req.user!.roleName === "admin";
    const search = req.query.search ? String(req.query.search).trim().toLowerCase() : "";
    const fileTypeFilter = req.query.fileType ? String(req.query.fileType).trim().toLowerCase() : "all";
    const courseIdFilter = req.query.courseId ? String(req.query.courseId).trim() : "all";

    let sql = `
      SELECT r.id, r.title, r.description, r.course_id as courseId, c.title as courseTitle,
             r.file_name as fileName, r.stored_name as storedName, r.file_type as fileType,
             r.mime_type as mimeType, r.category, r.file_size as fileSize,
             r.external_url as externalUrl, r.file_url as fileUrl, r.file_path as filePath,
             r.visibility, r.uploaded_at as uploadedAt, r.created_at as createdAt,
             COALESCE(u.name, 'Instructor') as uploadedByName
      FROM resources r
      INNER JOIN courses c ON r.course_id = c.id
      LEFT JOIN users u ON r.teacher_id = u.id
      WHERE (${isSuperAdmin ? "1=1" : "c.teacher_id = ?"}) AND r.deleted_at IS NULL AND c.deleted_at IS NULL
    `;
    const params: any[] = isSuperAdmin ? [] : [teacherId];
    if (courseIdFilter && courseIdFilter !== "all") {
      sql += " AND r.course_id = ?";
      params.push(courseIdFilter);
    }
    sql += " ORDER BY r.created_at DESC, r.uploaded_at DESC";

    const [rows]: [any[], any] = await query(sql, params);

    let formatted = (rows || []).map((r: any) => {
      const extUrl =
        r.externalUrl ||
        (r.fileUrl && /^https?:\/\//i.test(r.fileUrl) ? r.fileUrl : null) ||
        (r.filePath && /^https?:\/\//i.test(r.filePath) ? r.filePath : null);
      const hasUploadedFile = Boolean(r.filePath && !/^https?:\/\//i.test(r.filePath));
      const repairedFileName = repairMojibakeFilename(r.fileName || "");
      const fileCategory = classifyResourceFileType({
        mimeType: r.mimeType,
        fileName: repairedFileName,
        storedName: r.storedName || r.filePath,
        fileType: r.fileType,
        externalUrl: extUrl
      });

      return {
        id: r.id,
        title: r.title,
        description: r.description || "",
        courseId: r.courseId,
        courseTitle: r.courseTitle,
        fileName: repairedFileName,
        fileType: r.fileType || (extUrl ? "link" : "file"),
        mimeType: r.mimeType || null,
        category: r.category || "General",
        fileCategory,
        fileSize: r.fileSize || (extUrl ? "External Link" : ""),
        externalUrl: extUrl || "",
        hasUploadedFile,
        downloadUrl: hasUploadedFile ? `/api/files/resources/${r.id}` : (extUrl || ""),
        visibility: r.visibility || "Visible",
        uploadedByName: r.uploadedByName || "Instructor",
        uploadedAt: r.uploadedAt ? (r.uploadedAt instanceof Date ? r.uploadedAt.toISOString().split("T")[0] : String(r.uploadedAt).split("T")[0]) : "",
        createdAt: r.createdAt ? (r.createdAt instanceof Date ? r.createdAt.toISOString() : String(r.createdAt)) : ""
      };
    });

    if (search) {
      formatted = formatted.filter((r: any) =>
        (r.title || "").toLowerCase().includes(search) ||
        (r.fileName || "").toLowerCase().includes(search) ||
        (r.description || "").toLowerCase().includes(search) ||
        (r.courseTitle || "").toLowerCase().includes(search)
      );
    }

    if (fileTypeFilter && fileTypeFilter !== "all") {
      formatted = formatted.filter((r: any) => r.fileCategory === fileTypeFilter);
    }

    return res.json({ success: true, data: formatted });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// -------------------------------------------------------------
// GET /api/teacher/discussions (All discussion threads with replies — schema-aligned)
// -------------------------------------------------------------
router.get("/discussions", async (req: Request, res: Response) => {
  try {
    const teacherId = req.user!.id;
    const isSuperAdmin = req.user!.roleName === "Administrator" || req.user!.roleName === "admin";

    const [threads]: [any[], any] = await query(`
      SELECT dt.id, dt.course_id as courseId, c.title as courseTitle,
             COALESCE(dt.student_name, u.name, 'Student') as studentName,
             COALESCE(dt.author_role, 'Student') as authorRole,
             dt.title, dt.text, dt.time, dt.created_at as createdAt, dt.status
      FROM discussion_threads dt
      INNER JOIN courses c ON dt.course_id = c.id
      LEFT JOIN users u ON dt.student_id = u.id
      WHERE (${isSuperAdmin ? "1=1" : "c.teacher_id = ?"}) AND dt.deleted_at IS NULL AND c.deleted_at IS NULL
      ORDER BY dt.created_at DESC
    `, isSuperAdmin ? [] : [teacherId]);

    const threadIds = threads.map(t => t.id);
    const repliesMap = new Map<string, any[]>();

    if (threadIds.length > 0) {
      const placeholders = threadIds.map(() => "?").join(",");
      const [replies]: [any[], any] = await query(`
        SELECT dr.id, dr.thread_id, dr.text, dr.time, dr.created_at,
               dr.sender_name as sender, dr.role
        FROM discussion_replies dr
        WHERE dr.thread_id IN (${placeholders})
        ORDER BY dr.created_at ASC
      `, threadIds);

      for (const rep of replies || []) {
        const list = repliesMap.get(String(rep.thread_id)) || [];
        list.push({
          id: String(rep.id),
          sender: rep.sender || "Instructor",
          role: rep.role || "Instructor",
          time: rep.time || (rep.created_at ? String(rep.created_at).split("T")[0] : "Recent"),
          text: rep.text
        });
        repliesMap.set(String(rep.thread_id), list);
      }
    }

    const formatted = threads.map(t => ({
      id: String(t.id),
      courseId: t.courseId,
      courseTitle: t.courseTitle,
      studentName: t.studentName,
      authorRole: t.authorRole,
      title: t.title,
      text: t.text,
      time: t.time || (t.createdAt ? String(t.createdAt).split("T")[0] : ""),
      status: t.status || "New",
      replies: repliesMap.get(String(t.id)) || []
    }));

    return res.json({ success: true, data: formatted });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// -------------------------------------------------------------
// POST /api/teacher/discussions/:id/replies (Reply to discussion thread — schema-aligned)
// -------------------------------------------------------------
router.post("/discussions/:id/replies", async (req: Request, res: Response) => {
  try {
    const threadId = req.params.id;
    const teacherId = req.user!.id;
    const teacherName = req.user!.name || "Instructor";
    const isSuperAdmin = req.user!.roleName === "Administrator" || req.user!.roleName === "admin";
    const { text } = req.body;

    if (!text || !String(text).trim()) {
      return res.status(400).json({ success: false, error: { code: "MISSING_TEXT", message: "Reply text is required." } });
    }

    const [threads]: [any[], any] = await query(`
      SELECT dt.id, dt.course_id, dt.student_id, dt.title, dt.status, c.teacher_id
      FROM discussion_threads dt
      INNER JOIN courses c ON dt.course_id = c.id
      WHERE dt.id = ? AND dt.deleted_at IS NULL AND c.deleted_at IS NULL
    `, [threadId]);

    if (threads.length === 0) {
      return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Discussion thread not found." } });
    }

    if (!isSuperAdmin && threads[0].teacher_id !== teacherId) {
      return res.status(403).json({ success: false, error: { code: "FORBIDDEN", message: "You are not authorized to reply to discussions in this course." } });
    }

    const replyId = `rep-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`;
    const friendlyTime = new Date().toLocaleDateString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
    const roleLabel = isSuperAdmin ? "Administrator" : "Instructor";

    await query(`
      INSERT INTO discussion_replies (id, thread_id, sender_id, sender_name, role, time, text)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `, [replyId, threadId, teacherId, teacherName, roleLabel, friendlyTime, String(text).trim()]);

    if (threads[0].status !== "Closed") {
      await query("UPDATE discussion_threads SET status = 'Replied' WHERE id = ?", [threadId]);
    }

    if (threads[0].student_id && threads[0].student_id !== teacherId) {
      await query(`
        INSERT INTO notifications (user_id, type, title, message, link)
        VALUES (?, 'Discussion', 'Instructor Replied', ?, '#dashboard')
      `, [threads[0].student_id, `Instructor replied to your question: "${threads[0].title}"`]).catch(() => {});
    }

    return res.status(201).json({
      success: true,
      data: {
        id: replyId,
        sender: teacherName,
        senderName: teacherName,
        role: roleLabel,
        time: friendlyTime,
        text: String(text).trim()
      }
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// -------------------------------------------------------------
// GET /api/teacher/messages (Teacher Inbox Messages from MySQL)
// -------------------------------------------------------------
router.get("/messages", async (req: Request, res: Response) => {
  try {
    const teacherId = req.user!.id;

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
        m.created_at,
        COALESCE(r.is_read, 0) as is_read
      FROM internal_messages m
      LEFT JOIN internal_message_recipients r ON m.id = r.message_id AND r.recipient_id = ?
      WHERE (
        r.recipient_id = ?
        OR m.recipient_type = 'AllTeachers'
        OR (m.recipient_type = 'Individual' AND m.recipient_id = ?)
        OR m.sender_id = ?
      )
        AND m.reply_to_id IS NULL
      ORDER BY m.created_at DESC
      LIMIT 100
    `, [teacherId, teacherId, teacherId, teacherId]);

    const formatted = rows.map((r: any) => {
      const d = new Date(r.created_at);
      const dateStr = d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
      const roleSuffix = r.sender_role === "admin" ? " (Academy Admin)" : r.sender_role === "student" ? " (Student)" : "";
      const isFromMe = r.sender_id === teacherId;
      let parsedAttachments: any[] = [];
      if (r.attachments_json) {
        try {
          parsedAttachments = typeof r.attachments_json === "string" ? JSON.parse(r.attachments_json) : r.attachments_json;
        } catch {
          parsedAttachments = [];
        }
      }

      return {
        id: r.id,
        from: isFromMe ? `To: ${r.recipient_name || "Administrator"}` : `${r.sender_name}${roleSuffix}`,
        senderId: r.sender_id,
        senderName: r.sender_name,
        senderRole: r.sender_role,
        subject: r.subject,
        body: r.content,
        content: r.content,
        date: dateStr,
        timestamp: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
        read: isFromMe ? true : Boolean(r.is_read),
        conversationStatus: (r.conversation_status || "open").toLowerCase() === "closed" ? "closed" : "open",
        closedAt: r.closed_at ? (r.closed_at instanceof Date ? r.closed_at.toISOString() : String(r.closed_at)) : null,
        attachments: parsedAttachments
      };
    });

    return res.json({ success: true, data: formatted });
  } catch (err: any) {
    console.error("[Teacher Get Messages Error]:", err);
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// Helper: verify teacher is a participant of conversation
async function verifyTeacherConversationAccess(messageId: string, teacherId: string, isSuperAdmin: boolean) {
  const [msgRows]: [any[], any] = await query("SELECT * FROM internal_messages WHERE id = ?", [messageId]);
  if (msgRows.length === 0) return { found: false, authorized: false, root: null as any };

  let root = msgRows[0];
  if (root.reply_to_id) {
    const [rootRows]: [any[], any] = await query("SELECT * FROM internal_messages WHERE id = ?", [root.reply_to_id]);
    if (rootRows.length > 0) root = rootRows[0];
  }

  if (isSuperAdmin) return { found: true, authorized: true, root };

  const isDirect =
    root.sender_id === teacherId ||
    (root.recipient_type === "Individual" && root.recipient_id === teacherId) ||
    root.recipient_type === "AllTeachers";

  if (isDirect) return { found: true, authorized: true, root };

  const [recRows]: [any[], any] = await query(
    "SELECT id FROM internal_message_recipients WHERE message_id = ? AND recipient_id = ?",
    [root.id, teacherId]
  );
  return { found: true, authorized: recRows.length > 0, root };
}

// -------------------------------------------------------------
// PATCH /api/teacher/messages/:id/read
// -------------------------------------------------------------
router.patch("/messages/:id/read", async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const teacherId = req.user!.id;
    const isSuperAdmin = req.user!.roleName === "Administrator" || req.user!.roleName === "admin";

    const access = await verifyTeacherConversationAccess(id, teacherId, isSuperAdmin);
    if (!access.found) {
      return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Message not found." } });
    }
    if (!access.authorized) {
      return res.status(403).json({ success: false, error: { code: "FORBIDDEN", message: "You are not authorized to access this conversation." } });
    }

    const rootId = access.root.id;
    const [replyIds]: [any[], any] = await query("SELECT id FROM internal_messages WHERE reply_to_id = ?", [rootId]);
    const threadIds = [rootId, ...(replyIds || []).map((r: any) => r.id)];

    for (const msgId of threadIds) {
      const [existing]: [any[], any] = await query(
        "SELECT id FROM internal_message_recipients WHERE message_id = ? AND recipient_id = ?",
        [msgId, teacherId]
      );
      if (existing.length > 0) {
        await query(
          "UPDATE internal_message_recipients SET is_read = 1, read_at = NOW() WHERE message_id = ? AND recipient_id = ?",
          [msgId, teacherId]
        );
      } else if (msgId === rootId && access.root.sender_id !== teacherId) {
        await query(
          "INSERT INTO internal_message_recipients (message_id, recipient_id, is_read, read_at) VALUES (?, ?, 1, NOW())",
          [msgId, teacherId]
        );
      }
    }

    return res.json({ success: true, message: "Message marked as read." });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// -------------------------------------------------------------
// GET /api/teacher/messages/:id/thread (Chat-Style Conversation Thread with Admin)
// -------------------------------------------------------------
router.get("/messages/:id/thread", async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const teacherId = req.user!.id;
    const isSuperAdmin = req.user!.roleName === "Administrator" || req.user!.roleName === "admin";

    const access = await verifyTeacherConversationAccess(id, teacherId, isSuperAdmin);
    if (!access.found || !access.root) {
      return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Message thread not found." } });
    }
    if (!access.authorized) {
      return res.status(403).json({ success: false, error: { code: "FORBIDDEN", message: "You are not authorized to view this conversation." } });
    }

    const rootId = access.root.id;
    const [threadRows]: [any[], any] = await query(`
      SELECT m.*, u.avatar_url, u.name as current_user_name
      FROM internal_messages m
      LEFT JOIN users u ON m.sender_id = u.id
      WHERE m.id = ? OR m.reply_to_id = ?
      ORDER BY m.created_at ASC
    `, [rootId, rootId]);

    const messages = threadRows.map((m: any) => ({
      id: m.id,
      replyToId: m.reply_to_id,
      senderId: m.sender_id,
      senderName: m.sender_name || m.current_user_name || (m.sender_role === "admin" ? "Administrator" : "Instructor"),
      senderRole: m.sender_role,
      senderAvatar: m.avatar_url || "",
      subject: m.subject,
      content: m.content,
      isFromMe: m.sender_id === teacherId,
      conversationStatus: (access.root.conversation_status || "open").toLowerCase() === "closed" ? "closed" : "open",
      timestamp: m.created_at instanceof Date ? m.created_at.toISOString() : String(m.created_at)
    }));

    return res.json({
      success: true,
      conversationStatus: (access.root.conversation_status || "open").toLowerCase() === "closed" ? "closed" : "open",
      data: messages
    });
  } catch (err: any) {
    console.error("[Get Message Thread Error]:", err);
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// -------------------------------------------------------------
// POST /api/teacher/messages/:id/reply (Enforces participant & closed-conversation lock)
// -------------------------------------------------------------
router.post("/messages/:id/reply", async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { replyText } = req.body;
    const teacherId = req.user!.id;
    const teacherName = req.user!.name || "Instructor";
    const isSuperAdmin = req.user!.roleName === "Administrator" || req.user!.roleName === "admin";

    if (!replyText || !String(replyText).trim()) {
      return res.status(400).json({ success: false, error: { code: "REPLY_EMPTY", message: "Reply text is required." } });
    }

    const access = await verifyTeacherConversationAccess(id, teacherId, isSuperAdmin);
    if (!access.found || !access.root) {
      return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Original message not found." } });
    }
    if (!access.authorized) {
      return res.status(403).json({ success: false, error: { code: "FORBIDDEN", message: "You are not authorized to reply to this conversation." } });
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

    let targetUserId = root.sender_id !== teacherId
      ? root.sender_id
      : (root.recipient_id && root.recipient_id !== teacherId ? root.recipient_id : "admin-1");
    let targetName = root.sender_id !== teacherId ? (root.sender_name || "Administrator") : (root.recipient_name || "Administrator");

    if (!targetUserId || targetUserId === teacherId) {
      const [admins]: [any[], any] = await query("SELECT id, name FROM users WHERE role_id = 1 AND deleted_at IS NULL LIMIT 1");
      targetUserId = admins[0]?.id || "admin-1";
      targetName = admins[0]?.name || "Administrator";
    }

    const replyId = `rep_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`;
    const cleanReply = String(replyText).trim();

    await query(`
      INSERT INTO internal_messages (id, reply_to_id, sender_id, sender_name, sender_role, recipient_type, recipient_id, recipient_name, subject, content)
      VALUES (?, ?, ?, ?, 'teacher', 'Individual', ?, ?, ?, ?)
    `, [replyId, root.id, teacherId, teacherName, targetUserId, targetName, `Re: ${root.subject}`, cleanReply]);

    await query(`
      INSERT INTO internal_message_recipients (message_id, recipient_id, is_read)
      VALUES (?, ?, 0)
    `, [replyId, targetUserId]);

    await query(`
      INSERT INTO notifications (user_id, type, title, message)
      VALUES (?, 'message', ?, ?)
    `, [targetUserId, `Instructor Reply: ${root.subject}`, `${teacherName} replied: "${cleanReply.substring(0, 100)}"`]).catch(() => {});

    const newMsg = {
      id: replyId,
      replyToId: root.id,
      senderId: teacherId,
      senderName: teacherName,
      senderRole: "teacher",
      senderAvatar: req.user!.avatarUrl || "",
      subject: `Re: ${root.subject}`,
      content: cleanReply,
      isFromMe: true,
      timestamp: new Date().toISOString()
    };

    return res.status(201).json({ success: true, message: "Reply dispatched successfully.", data: newMsg });
  } catch (err: any) {
    console.error("[Teacher Reply Error]:", err);
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// -------------------------------------------------------------
// POST /api/teacher/messages/send
// -------------------------------------------------------------
router.post("/messages/send", async (req: Request, res: Response) => {
  try {
    const teacherId = req.user!.id;
    const teacherName = req.user!.name || "Instructor";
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
      VALUES (?, ?, ?, 'teacher', 'Individual', ?, ?, ?, ?)
    `, [messageId, teacherId, teacherName, targetRecipientId, recipientName, subject.trim(), content.trim()]);

    await query(`
      INSERT INTO internal_message_recipients (message_id, recipient_id, is_read)
      VALUES (?, ?, 0)
    `, [messageId, targetRecipientId]);

    await query(`
      INSERT INTO notifications (user_id, type, title, message)
      VALUES (?, 'message', ?, ?)
    `, [targetRecipientId, `Instructor Message: ${subject.trim()}`, `${teacherName}: "${content.trim().substring(0, 100)}"`]);

    return res.json({ success: true, data: { id: messageId, message: "Message sent successfully." } });
  } catch (err: any) {
    console.error("[Teacher Send Message Error]:", err);
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// -------------------------------------------------------------
// GET /api/teacher/profile
// -------------------------------------------------------------
router.get("/profile", async (req: Request, res: Response) => {
  try {
    const teacherId = req.user!.id;
    const [rows]: [any[], any] = await query(
      "SELECT id, name, username, email, phone, bio, avatar_url, department, title_prefix, specialization FROM users WHERE id = ?",
      [teacherId]
    );
    if (rows.length === 0) {
      return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Teacher not found" } });
    }
    const u = rows[0];
    return res.json({
      success: true,
      data: {
        id: u.id,
        name: u.name || "",
        username: u.username || "",
        email: u.email || "",
        phone: u.phone || "",
        photo: u.avatar_url || null,
        avatarUrl: u.avatar_url || null,
        bio: u.bio || "",
        department: u.department || "Computer Science",
        theme: "dark",
        titlePrefix: u.title_prefix || "Dr.",
        specialization: u.specialization || "Instructor"
      }
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// PUT /api/teacher/profile
router.put("/profile", async (req: Request, res: Response) => {
  try {
    const teacherId = req.user!.id;
    const { name, firstName, lastName, username, email, phone, photo, avatarUrl, bio, department, specialization, titlePrefix } = req.body;

    const resolvedName = name || (firstName && lastName ? `${firstName} ${lastName}`.trim() : (firstName || lastName || null));
    const resolvedPhoto = photo !== undefined ? photo : (avatarUrl !== undefined ? avatarUrl : null);

    if (username) {
      const [existingUser]: [any[], any] = await query("SELECT id FROM users WHERE username = ? AND id != ?", [username.trim(), teacherId]);
      if (existingUser.length > 0) {
        return res.status(409).json({ success: false, error: { code: "USERNAME_TAKEN", message: "Username is already in use." } });
      }
    }

    if (email) {
      const [existingEmail]: [any[], any] = await query("SELECT id FROM users WHERE email = ? AND id != ?", [email.trim().toLowerCase(), teacherId]);
      if (existingEmail.length > 0) {
        return res.status(409).json({ success: false, error: { code: "EMAIL_TAKEN", message: "Email is already in use." } });
      }
    }

    await query(
      `UPDATE users
       SET name = COALESCE(?, name),
           username = COALESCE(?, username),
           email = COALESCE(?, email),
           phone = COALESCE(?, phone),
           avatar_url = CASE WHEN ? = 1 THEN ? ELSE avatar_url END,
           bio = COALESCE(?, bio),
           department = COALESCE(?, department),
           title_prefix = COALESCE(?, title_prefix),
           specialization = COALESCE(?, specialization)
       WHERE id = ?`,
      [
        resolvedName || null,
        username ? username.trim() : null,
        email ? email.trim().toLowerCase() : null,
        phone || null,
        resolvedPhoto !== undefined && resolvedPhoto !== null ? 1 : 0,
        resolvedPhoto || null,
        bio !== undefined ? bio : null,
        department || null,
        titlePrefix || null,
        specialization || null,
        teacherId
      ]
    );

    const [rows]: [any[], any] = await query(
      "SELECT id, name, username, email, phone, bio, avatar_url, department, title_prefix, specialization FROM users WHERE id = ?",
      [teacherId]
    );
    const u = rows[0];
    return res.json({
      success: true,
      data: {
        id: u.id,
        name: u.name,
        username: u.username,
        email: u.email,
        phone: u.phone,
        photo: u.avatar_url,
        avatarUrl: u.avatar_url,
        bio: u.bio,
        department: u.department,
        theme: "dark",
        titlePrefix: u.title_prefix,
        specialization: u.specialization
      }
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// POST /api/teacher/profile/avatar
router.post("/profile/avatar", uploadProfile.single("avatar"), async (req: Request, res: Response) => {
  try {
    const file = req.file;
    if (!file) {
      return res.status(400).json({ success: false, error: { code: "NO_FILE", message: "No profile photo uploaded." } });
    }

    const teacherId = req.user!.id;
    const avatarUrl = `/uploads/profiles/${file.filename}`;

    await query("UPDATE users SET avatar_url = ? WHERE id = ?", [avatarUrl, teacherId]);

    return res.json({
      success: true,
      data: {
        avatarUrl,
        photo: avatarUrl,
        message: "Instructor profile photo uploaded successfully."
      }
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// DELETE /api/teacher/profile/avatar
router.delete("/profile/avatar", async (req: Request, res: Response) => {
  try {
    const teacherId = req.user!.id;
    await query("UPDATE users SET avatar_url = NULL WHERE id = ?", [teacherId]);
    return res.json({ success: true, message: "Profile photo removed successfully." });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// POST /api/teacher/profile/change-password
router.post("/profile/change-password", async (req: Request, res: Response) => {
  try {
    const teacherId = req.user!.id;
    const { currentPassword, newPassword } = req.body;

    if (!currentPassword || !newPassword) {
      return res.status(400).json({ success: false, error: { code: "MISSING_FIELDS", message: "Current and new password are required." } });
    }

    if (newPassword.length < 6) {
      return res.status(400).json({ success: false, error: { code: "PASSWORD_TOO_SHORT", message: "New password must be at least 6 characters." } });
    }

    const [rows]: [any[], any] = await query("SELECT password_hash FROM users WHERE id = ?", [teacherId]);
    if (rows.length === 0) {
      return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "User not found." } });
    }

    const isMatch = await bcrypt.compare(currentPassword, rows[0].password_hash);
    if (!isMatch) {
      return res.status(400).json({ success: false, error: { code: "INVALID_CURRENT_PASSWORD", message: "Incorrect current password." } });
    }

    const newHash = await bcrypt.hash(newPassword, 10);
    await query("UPDATE users SET password_hash = ? WHERE id = ?", [newHash, teacherId]);

    return res.json({ success: true, message: "Password updated successfully." });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// GET /api/teacher/login-history
router.get("/login-history", async (req: Request, res: Response) => {
  try {
    const teacherId = req.user!.id;
    const [rows]: [any[], any] = await query(`
      SELECT l.*, u.name as user_name, u.email as user_email
      FROM login_history l
      LEFT JOIN users u ON l.user_id = u.id
      WHERE l.user_id = ?
      ORDER BY l.attempt_time DESC
      LIMIT 10
    `, [teacherId]);
    return res.json({ success: true, data: rows });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// -------------------------------------------------------------
// PRIVATE SUPPORT TICKETS (Student-to-Teacher Course Tickets & Teacher-to-Admin Support Tickets)
// -------------------------------------------------------------

// POST /api/teacher/tickets (Teacher creates a private support ticket to Academy Admin/Support)
router.post(
  "/tickets",
  handleUpload(uploadTicketAttachment.single("attachment")),
  async (req: Request, res: Response) => {
    const file = req.file;
    try {
      const teacherId = req.user!.id;
      const teacherName = req.user!.name || "Instructor";
      const isSuperAdmin = req.user!.roleName === "Administrator" || req.user!.roleName === "admin";
      const { subject, message, category, priority, courseId } = req.body;

      if (!subject || !String(subject).trim() || !message || !String(message).trim()) {
        cleanupUploadedFiles(file);
        return res.status(400).json({
          success: false,
          error: { code: "VALIDATION_ERROR", message: "Subject and message are required." }
        });
      }

      const validPriorities = ["Low", "Normal", "High", "Urgent"];
      const resolvedPriority = priority && validPriorities.includes(String(priority)) ? String(priority) : "Normal";
      const resolvedCategory = category && String(category).trim() ? String(category).trim().slice(0, 80) : "General Support";

      let resolvedCourseId: string | null = null;
      let resolvedCourseTitle = "Academy Support";
      if (courseId && String(courseId).trim() && String(courseId) !== "none") {
        const [cRows]: [any[], any] = await query(
          "SELECT id, title, teacher_id FROM courses WHERE id = ? AND deleted_at IS NULL LIMIT 1",
          [String(courseId).trim()]
        );
        if (cRows.length === 0) {
          cleanupUploadedFiles(file);
          return res.status(404).json({ success: false, error: { code: "COURSE_NOT_FOUND", message: "Selected course not found." } });
        }
        if (!isSuperAdmin && cRows[0].teacher_id !== teacherId) {
          cleanupUploadedFiles(file);
          return res.status(403).json({ success: false, error: { code: "FORBIDDEN", message: "You can only reference courses assigned to you." } });
        }
        resolvedCourseId = cRows[0].id;
        resolvedCourseTitle = cRows[0].title;
      }

      const ticketId = `tkt-${Date.now()}-${crypto.randomBytes(4).toString("hex")}`;
      const year = new Date().getFullYear();
      const ticketNumber = `TKT-${year}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
      const msgId = `tmsg-${Date.now()}-${crypto.randomBytes(4).toString("hex")}`;

      await query(
        `INSERT INTO course_tickets (
          id, ticket_number, ticket_type, course_id, student_id, teacher_id,
          creator_id, creator_role, category, priority,
          subject, status, student_unread_count, teacher_unread_count, admin_unread_count, last_message_at
        )
        VALUES (?, ?, 'teacher_support', ?, NULL, ?, ?, 'Teacher', ?, ?, ?, 'Open', 0, 0, 1, NOW())`,
        [
          ticketId,
          ticketNumber,
          resolvedCourseId,
          teacherId,
          teacherId,
          resolvedCategory,
          resolvedPriority,
          String(subject).trim()
        ]
      );

      const attachmentPath = file ? path.join("tickets", file.filename) : null;
      const attachmentSize = file ? formatBytesLabel(file.size) : null;

      await query(
        `INSERT INTO course_ticket_messages (id, ticket_id, sender_id, sender_name, sender_role, message, attachment_name, attachment_path, attachment_mime, attachment_size, is_read)
         VALUES (?, ?, ?, ?, 'Teacher', ?, ?, ?, ?, ?, 0)`,
        [
          msgId,
          ticketId,
          teacherId,
          teacherName,
          String(message).trim(),
          file ? file.originalname : null,
          attachmentPath,
          file ? file.mimetype : null,
          attachmentSize
        ]
      );

      // Notify Administrators
      const [admins]: [any[], any] = await query(
        `SELECT u.id FROM users u INNER JOIN roles r ON u.role_id = r.id WHERE LOWER(r.name) = 'administrator' AND u.deleted_at IS NULL`
      ).catch(() => [[], null]);

      for (const adm of admins || []) {
        await query(
          `INSERT INTO notifications (user_id, recipient_id, type, title, message, link, is_read, read_status)
           VALUES (?, ?, 'Ticket', ?, ?, '#admin', 0, 0)`,
          [
            adm.id,
            adm.id,
            `New Teacher Support Ticket (${ticketNumber}): ${String(subject).trim()}`,
            `${teacherName} opened a ${resolvedPriority} priority support ticket (${resolvedCategory}).`
          ]
        ).catch(() => {});
      }

      return res.status(201).json({
        success: true,
        data: {
          id: ticketId,
          ticketNumber,
          ticketType: "teacher_support",
          category: resolvedCategory,
          priority: resolvedPriority,
          courseId: resolvedCourseId,
          courseTitle: resolvedCourseTitle,
          creatorId: teacherId,
          creatorRole: "Teacher",
          creatorName: teacherName,
          studentId: null,
          studentName: null,
          studentEmail: "",
          subject: String(subject).trim(),
          status: "Open",
          unreadCount: 0,
          lastMessageAt: new Date().toISOString(),
          createdAt: new Date().toISOString(),
          messages: [
            {
              id: msgId,
              senderId: teacherId,
              senderName: teacherName,
              senderRole: "Teacher",
              message: String(message).trim(),
              attachmentName: file ? file.originalname : null,
              attachmentMime: file ? file.mimetype : null,
              attachmentSize,
              attachmentUrl: attachmentPath ? `/api/files/tickets/${msgId}` : null,
              createdAt: new Date().toISOString()
            }
          ]
        },
        message: "Support ticket submitted to Academy Administration."
      });
    } catch (err: any) {
      cleanupUploadedFiles(file);
      return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
    }
  }
);

// GET /api/teacher/tickets
router.get("/tickets", async (req: Request, res: Response) => {
  try {
    const teacherId = req.user!.id;
    const isSuperAdmin = req.user!.roleName === "Administrator" || req.user!.roleName === "admin";
    const courseIdFilter = req.query.courseId ? String(req.query.courseId) : null;
    const statusFilter = req.query.status ? String(req.query.status) : null;
    const priorityFilter = req.query.priority ? String(req.query.priority) : null;
    const categoryFilter = req.query.category ? String(req.query.category) : null;
    const rawTicketType = req.query.ticketType ? String(req.query.ticketType) : "all";
    // When querying tickets for a specific course workspace, NEVER include global teacher_support tickets
    const ticketTypeFilter =
      courseIdFilter && courseIdFilter !== "all" ? "student_course" : rawTicketType;

    let sql = `
      SELECT t.*, c.title as course_title,
             u.name as student_name, u.email as student_email,
             cr.name as creator_name, cr.email as creator_email
      FROM course_tickets t
      LEFT JOIN courses c ON t.course_id = c.id
      LEFT JOIN users u ON t.student_id = u.id
      LEFT JOIN users cr ON t.creator_id = cr.id
      WHERE t.deleted_at IS NULL
        AND (c.id IS NULL OR c.deleted_at IS NULL)
    `;
    const params: any[] = [];

    if (!isSuperAdmin) {
      sql += ` AND (
        (COALESCE(t.ticket_type, 'student_course') = 'student_course' AND (c.teacher_id = ? OR t.teacher_id = ?))
        OR (t.ticket_type = 'teacher_support' AND t.creator_id = ?)
      )`;
      params.push(teacherId, teacherId, teacherId);
    }

    if (ticketTypeFilter === "teacher_support") {
      sql += " AND t.ticket_type = 'teacher_support'";
    } else if (ticketTypeFilter === "student_course") {
      sql += " AND COALESCE(t.ticket_type, 'student_course') = 'student_course'";
    }

    if (courseIdFilter && courseIdFilter !== "all") {
      sql += " AND t.course_id = ?";
      params.push(courseIdFilter);
    }
    if (statusFilter && statusFilter !== "all") {
      sql += " AND t.status = ?";
      params.push(statusFilter);
    }
    if (priorityFilter && priorityFilter !== "all") {
      sql += " AND COALESCE(t.priority, 'Normal') = ?";
      params.push(priorityFilter);
    }
    if (categoryFilter && categoryFilter !== "all") {
      sql += " AND COALESCE(t.category, 'General') = ?";
      params.push(categoryFilter);
    }
    sql += " ORDER BY t.last_message_at DESC, t.created_at DESC";

    const [tickets]: [any[], any] = await query(sql, params);
    const tIds = (tickets || []).map((t: any) => t.id);
    const messagesByTicket: Record<string, any[]> = {};

    if (tIds.length > 0) {
      const ph = tIds.map(() => "?").join(",");
      const [msgRows]: [any[], any] = await query(
        `SELECT id, ticket_id, sender_id, sender_name, sender_role, message,
                attachment_name, attachment_path, attachment_mime, attachment_size, created_at
         FROM course_ticket_messages
         WHERE ticket_id IN (${ph})
         ORDER BY created_at ASC`,
        tIds
      );
      for (const m of msgRows || []) {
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

    const formatted = (tickets || []).map((t: any) => {
      const ticketType = t.ticket_type || "student_course";
      const isTeacherSupport = ticketType === "teacher_support";
      return {
        id: t.id,
        ticketNumber: t.ticket_number,
        ticketType,
        category: t.category || "General",
        priority: t.priority || "Normal",
        courseId: t.course_id || null,
        courseTitle: t.course_title || (isTeacherSupport ? "Academy Support" : "Course"),
        creatorId: t.creator_id || t.student_id || null,
        creatorRole: t.creator_role || (isTeacherSupport ? "Teacher" : "Student"),
        creatorName: t.creator_name || t.student_name || "User",
        studentId: t.student_id || null,
        studentName: isTeacherSupport ? "Academy Administration" : (t.student_name || "Student"),
        studentEmail: isTeacherSupport ? "support@roozzero.academy" : (t.student_email || ""),
        subject: t.subject,
        status: t.status,
        unreadCount: Number(t.teacher_unread_count || 0),
        lastMessageAt: t.last_message_at || t.created_at,
        createdAt: t.created_at,
        messages: messagesByTicket[String(t.id)] || []
      };
    });

    return res.json({ success: true, data: formatted });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// GET /api/teacher/tickets/:id
router.get("/tickets/:id", async (req: Request, res: Response) => {
  try {
    const teacherId = req.user!.id;
    const isSuperAdmin = req.user!.roleName === "Administrator" || req.user!.roleName === "admin";
    const ticketId = req.params.id;

    const [rows]: [any[], any] = await query(
      `SELECT t.*, c.title as course_title, c.teacher_id as course_teacher_id,
              u.name as student_name, u.email as student_email,
              cr.name as creator_name
       FROM course_tickets t
       LEFT JOIN courses c ON t.course_id = c.id
       LEFT JOIN users u ON t.student_id = u.id
       LEFT JOIN users cr ON t.creator_id = cr.id
       WHERE t.id = ? AND t.deleted_at IS NULL
       LIMIT 1`,
      [ticketId]
    );
    if (rows.length === 0) {
      return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Ticket not found." } });
    }
    const ticket = rows[0];
    const isTeacherSupport = ticket.ticket_type === "teacher_support";

    if (!isSuperAdmin) {
      if (isTeacherSupport) {
        if (ticket.creator_id !== teacherId) {
          return res.status(403).json({ success: false, error: { code: "FORBIDDEN", message: "You are not authorized to view another instructor's support ticket." } });
        }
      } else if (ticket.course_teacher_id !== teacherId && ticket.teacher_id !== teacherId) {
        return res.status(403).json({ success: false, error: { code: "FORBIDDEN", message: "You are not assigned to this course ticket." } });
      }
    }

    if (Number(ticket.teacher_unread_count || 0) > 0) {
      await query("UPDATE course_tickets SET teacher_unread_count = 0 WHERE id = ?", [ticketId]).catch(() => {});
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
        ticketType: ticket.ticket_type || "student_course",
        category: ticket.category || "General",
        priority: ticket.priority || "Normal",
        courseId: ticket.course_id || null,
        courseTitle: ticket.course_title || (isTeacherSupport ? "Academy Support" : "Course"),
        creatorId: ticket.creator_id || ticket.student_id || null,
        creatorRole: ticket.creator_role || (isTeacherSupport ? "Teacher" : "Student"),
        studentId: ticket.student_id || null,
        studentName: isTeacherSupport ? "Academy Administration" : (ticket.student_name || "Student"),
        studentEmail: isTeacherSupport ? "support@roozzero.academy" : (ticket.student_email || ""),
        subject: ticket.subject,
        status: ticket.status,
        unreadCount: 0,
        lastMessageAt: ticket.last_message_at || ticket.created_at,
        createdAt: ticket.created_at,
        messages: (messages || []).map((m: any) => ({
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

// POST /api/teacher/tickets/:id/reply
router.post(
  "/tickets/:id/reply",
  handleUpload(uploadTicketAttachment.single("attachment")),
  async (req: Request, res: Response) => {
    const file = req.file;
    try {
      const teacherId = req.user!.id;
      const teacherName = req.user!.name || "Instructor";
      const isSuperAdmin = req.user!.roleName === "Administrator" || req.user!.roleName === "admin";
      const ticketId = req.params.id;
      const { message } = req.body;

      if (!message || !String(message).trim()) {
        cleanupUploadedFiles(file);
        return res.status(400).json({ success: false, error: { code: "VALIDATION_ERROR", message: "Reply message is required." } });
      }

      const [rows]: [any[], any] = await query(
        `SELECT t.*, c.title as course_title, c.teacher_id as course_teacher_id
         FROM course_tickets t
         LEFT JOIN courses c ON t.course_id = c.id
         WHERE t.id = ? AND t.deleted_at IS NULL
         LIMIT 1`,
        [ticketId]
      );
      if (rows.length === 0) {
        cleanupUploadedFiles(file);
        return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Ticket not found." } });
      }
      const ticket = rows[0];
      const isTeacherSupport = ticket.ticket_type === "teacher_support";

      if (!isSuperAdmin) {
        if (isTeacherSupport) {
          if (ticket.creator_id !== teacherId) {
            cleanupUploadedFiles(file);
            return res.status(403).json({ success: false, error: { code: "FORBIDDEN", message: "You are not authorized to reply to this ticket." } });
          }
        } else if (ticket.course_teacher_id !== teacherId && ticket.teacher_id !== teacherId) {
          cleanupUploadedFiles(file);
          return res.status(403).json({ success: false, error: { code: "FORBIDDEN", message: "You are not authorized to reply to this ticket." } });
        }
      }
      if (ticket.status === "Closed") {
        cleanupUploadedFiles(file);
        return res.status(400).json({ success: false, error: { code: "TICKET_CLOSED", message: "This ticket is closed and cannot receive new replies." } });
      }

      const msgId = `tmsg-${Date.now()}-${crypto.randomBytes(4).toString("hex")}`;
      const attachmentPath = file ? path.join("tickets", file.filename) : null;
      const attachmentSize = file ? formatBytesLabel(file.size) : null;
      const senderRole = isSuperAdmin ? "Administrator" : "Teacher";

      await query(
        `INSERT INTO course_ticket_messages (id, ticket_id, sender_id, sender_name, sender_role, message, attachment_name, attachment_path, attachment_mime, attachment_size, is_read)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`,
        [
          msgId,
          ticketId,
          teacherId,
          teacherName,
          senderRole,
          String(message).trim(),
          file ? file.originalname : null,
          attachmentPath,
          file ? file.mimetype : null,
          attachmentSize
        ]
      );

      let nextStatus = "Waiting for Student";
      if (isTeacherSupport) {
        nextStatus = isSuperAdmin ? "Waiting for Teacher" : "Open";
        await query(
          `UPDATE course_tickets
           SET status = ?,
               teacher_unread_count = ?,
               admin_unread_count = ?,
               last_message_at = NOW(),
               updated_at = NOW()
           WHERE id = ?`,
          [
            nextStatus,
            isSuperAdmin ? Number(ticket.teacher_unread_count || 0) + 1 : 0,
            isSuperAdmin ? 0 : Number(ticket.admin_unread_count || 0) + 1,
            ticketId
          ]
        );

        // Notify admins (or teacher if admin replied)
        if (!isSuperAdmin) {
          const [admins]: [any[], any] = await query(
            `SELECT u.id FROM users u INNER JOIN roles r ON u.role_id = r.id WHERE LOWER(r.name) = 'administrator' AND u.deleted_at IS NULL`
          ).catch(() => [[], null]);
          for (const adm of admins || []) {
            await query(
              `INSERT INTO notifications (user_id, recipient_id, type, title, message, link, is_read, read_status)
               VALUES (?, ?, 'TicketReply', ?, ?, '#admin', 0, 0)`,
              [
                adm.id,
                adm.id,
                `Teacher Reply (${ticket.ticket_number}): ${ticket.subject}`,
                `${teacherName} replied to support ticket ${ticket.ticket_number}.`
              ]
            ).catch(() => {});
          }
        }
      } else {
        await query(
          `UPDATE course_tickets
           SET status = 'Waiting for Student',
               teacher_unread_count = 0,
               student_unread_count = COALESCE(student_unread_count, 0) + 1,
               last_message_at = NOW(),
               updated_at = NOW()
           WHERE id = ?`,
          [ticketId]
        );

        if (ticket.student_id) {
          await query(
            `INSERT INTO notifications (user_id, recipient_id, type, title, message, link, is_read, read_status)
             VALUES (?, ?, 'TicketReply', ?, ?, '#dashboard', 0, 0)`,
            [
              ticket.student_id,
              ticket.student_id,
              `Instructor Reply (${ticket.ticket_number}): ${ticket.subject}`,
              `${teacherName} replied to your support ticket in ${ticket.course_title || "your course"}.`
            ]
          ).catch(() => {});
        }
      }

      return res.status(201).json({
        success: true,
        data: {
          id: msgId,
          ticketId,
          senderId: teacherId,
          senderName: teacherName,
          senderRole,
          message: String(message).trim(),
          attachmentName: file ? file.originalname : null,
          attachmentMime: file ? file.mimetype : null,
          attachmentSize,
          attachmentUrl: attachmentPath ? `/api/files/tickets/${msgId}` : null,
          createdAt: new Date().toISOString(),
          ticketStatus: nextStatus
        }
      });
    } catch (err: any) {
      cleanupUploadedFiles(file);
      return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
    }
  }
);

// PATCH /api/teacher/tickets/:id/status
router.patch("/tickets/:id/status", async (req: Request, res: Response) => {
  try {
    const teacherId = req.user!.id;
    const isSuperAdmin = req.user!.roleName === "Administrator" || req.user!.roleName === "admin";
    const ticketId = req.params.id;
    const { status } = req.body;

    const validStatuses = ["Open", "Waiting for Teacher", "Waiting for Student", "Resolved", "Closed"];
    if (!status || !validStatuses.includes(String(status))) {
      return res.status(400).json({
        success: false,
        error: { code: "INVALID_STATUS", message: `Status must be one of: ${validStatuses.join(", ")}.` }
      });
    }

    const [rows]: [any[], any] = await query(
      `SELECT t.*, c.title as course_title, c.teacher_id as course_teacher_id
       FROM course_tickets t
       LEFT JOIN courses c ON t.course_id = c.id
       WHERE t.id = ? AND t.deleted_at IS NULL
       LIMIT 1`,
      [ticketId]
    );
    if (rows.length === 0) {
      return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Ticket not found." } });
    }
    const ticket = rows[0];
    const isTeacherSupport = ticket.ticket_type === "teacher_support";

    if (!isSuperAdmin) {
      if (isTeacherSupport) {
        if (ticket.creator_id !== teacherId) {
          return res.status(403).json({ success: false, error: { code: "FORBIDDEN", message: "You are not authorized to update this ticket." } });
        }
      } else if (ticket.course_teacher_id !== teacherId && ticket.teacher_id !== teacherId) {
        return res.status(403).json({ success: false, error: { code: "FORBIDDEN", message: "You are not authorized to update this ticket." } });
      }
    }

    await query(
      "UPDATE course_tickets SET status = ?, updated_at = NOW() WHERE id = ?",
      [String(status), ticketId]
    );

    if (!isTeacherSupport && ticket.student_id) {
      await query(
        `INSERT INTO notifications (user_id, recipient_id, type, title, message, link, is_read, read_status)
         VALUES (?, ?, 'TicketStatus', ?, ?, '#dashboard', 0, 0)`,
        [
          ticket.student_id,
          ticket.student_id,
          `Ticket Status Updated (${ticket.ticket_number})`,
          `Your support ticket "${ticket.subject}" in ${ticket.course_title || "your course"} is now marked as ${status}.`
        ]
      ).catch(() => {});
    }

    return res.json({
      success: true,
      data: { id: ticketId, status: String(status) },
      message: `Ticket status updated to ${status}.`
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// -------------------------------------------------------------
// TEACHER EXAMS BUILDER, SUBMISSION FOR APPROVAL & GRADING
// Strictly scoped to courses where courses.teacher_id = req.user.id
// -------------------------------------------------------------

async function assertTeacherOwnsExam(req: Request, examId: string) {
  const teacherId = req.user!.id;
  const isSuperAdmin = req.user!.roleName === "Administrator" || req.user!.roleName === "admin";
  const [rows]: [any[], any] = await query(
    `SELECT e.id, e.course_id, c.teacher_id as course_teacher_id
     FROM exams e
     INNER JOIN courses c ON e.course_id = c.id
     WHERE e.id = ? AND e.deleted_at IS NULL AND c.deleted_at IS NULL
     LIMIT 1`,
    [examId]
  );
  if (rows.length === 0) {
    return { ok: false as const, status: 404, code: "NOT_FOUND", message: "Exam not found." };
  }
  if (!isSuperAdmin && String(rows[0].course_teacher_id) !== String(teacherId)) {
    return {
      ok: false as const,
      status: 403,
      code: "FORBIDDEN",
      message: "You do not have permission to access exams for a course you do not teach."
    };
  }
  return { ok: true as const, row: rows[0] };
}

// GET /api/teacher/exams (List exams ONLY for courses owned by this teacher)
router.get("/exams", async (req: Request, res: Response) => {
  try {
    const teacherId = req.user!.id;
    const isSuperAdmin = req.user!.roleName === "Administrator" || req.user!.roleName === "admin";
    const whereClause = isSuperAdmin
      ? "e.deleted_at IS NULL AND c.deleted_at IS NULL"
      : "e.deleted_at IS NULL AND c.deleted_at IS NULL AND c.teacher_id = ?";
    const params = isSuperAdmin ? [] : [teacherId];

    const [rows]: [any[], any] = await query(
      `SELECT e.*, c.title as course_title, c.teacher_id as course_teacher_id, u.name as teacher_name
       FROM exams e
       INNER JOIN courses c ON e.course_id = c.id
       LEFT JOIN users u ON COALESCE(e.teacher_id, c.teacher_id) = u.id
       WHERE ${whereClause}
       ORDER BY e.created_at DESC`,
      params
    );

    const examIds = rows.map((r: any) => String(r.id));
    const statsMap = await getExamStatsMap(examIds);

    const formatted = rows.map((r: any) => {
      const base = formatExamRowBase(r);
      const st = statsMap.get(base.id)!;
      return {
        ...base,
        questionsCount: st.questionsCount,
        totalQuestionPoints: st.totalQuestionPoints,
        submissionsCount: st.attemptsCount,
        attemptsCount: st.attemptsCount,
        inProgressCount: st.inProgressCount,
        pendingGradingCount: st.pendingGradingCount,
        gradedCount: st.gradedCount,
        avgScore: st.avgScore ?? 0,
        passRate: st.passRate ?? 0
      };
    });

    return res.json({ success: true, data: formatted });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// GET /api/teacher/exams/:id
router.get("/exams/:id", async (req: Request, res: Response) => {
  try {
    const access = await assertTeacherOwnsExam(req, req.params.id);
    if (!access.ok) {
      return res.status(access.status).json({ success: false, error: { code: access.code, message: access.message } });
    }
    const exam = await getExamWithQuestions(req.params.id);
    return res.json({ success: true, data: exam });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// POST /api/teacher/exams (Create Draft or Submit for Admin Approval on teacher-owned course)
router.post("/exams", async (req: Request, res: Response) => {
  try {
    const teacherId = req.user!.id;
    const isSuperAdmin = req.user!.roleName === "Administrator" || req.user!.roleName === "admin";
    const intent =
      req.body?.intent === "draft" || req.body?.status === "Draft"
        ? "draft"
        : "submit_approval";

    const validation = validateExamPayload(req.body, { requireComplete: intent === "submit_approval" });
    if (!validation.valid || !validation.normalized) {
      return res.status(400).json({
        success: false,
        error: { code: "VALIDATION_ERROR", message: validation.message || "Invalid exam payload." }
      });
    }

    const n = validation.normalized;
    const [courseRows]: [any[], any] = await query(
      "SELECT id, title, teacher_id FROM courses WHERE id = ? AND deleted_at IS NULL LIMIT 1",
      [n.courseId]
    );
    if (courseRows.length === 0) {
      return res.status(404).json({ success: false, error: { code: "COURSE_NOT_FOUND", message: "Course not found." } });
    }
    if (!isSuperAdmin && String(courseRows[0].teacher_id) !== String(teacherId)) {
      return res.status(403).json({
        success: false,
        error: { code: "FORBIDDEN", message: "You can only create examinations for courses assigned to you." }
      });
    }

    const examId = `ex-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`;
    const finalStatus = intent === "draft" ? "Draft" : "Pending Approval";
    const approvalStatus = intent === "draft" ? "Draft" : "Pending Approval";

    const pool = getDbPool();
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      await conn.query(
        `INSERT INTO exams (
          id, course_id, teacher_id, title, description, instructions, exam_type,
          duration_minutes, due_date, start_at, end_at, max_points, passing_score, pass_percentage,
          max_attempts, randomize_questions, randomize_options, allow_back_navigation,
          show_correct_answers, show_immediate_results, require_teacher_grading, allow_late_submissions,
          partial_credit_multi_select, status, approval_status, results_published,
          created_by, created_by_role, published_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, 'Teacher', NULL)`,
        [
          examId, n.courseId, courseRows[0].teacher_id || teacherId, n.title, n.description, n.instructions, n.examType,
          n.durationMinutes, n.dueDate, n.startAtSql, n.endAtSql, n.maxPoints, n.passingScore, n.passPercentage,
          n.maxAttempts, n.randomizeQuestions, n.randomizeOptions, n.allowBackNavigation,
          n.showCorrectAnswers, n.showImmediateResults, n.requireTeacherGrading, n.allowLateSubmissions,
          n.partialCreditMultiSelect, finalStatus, approvalStatus, teacherId
        ]
      );

      if (n.questions.length > 0) {
        await replaceExamQuestions(conn, examId, n.questions);
      }

      await conn.commit();
    } catch (txErr) {
      await conn.rollback().catch(() => {});
      throw txErr;
    } finally {
      conn.release();
    }

    if (intent === "submit_approval") {
      const [admins]: [any[], any] = await query(
        `SELECT u.id FROM users u INNER JOIN roles r ON u.role_id = r.id WHERE LOWER(r.name) = 'administrator' AND u.deleted_at IS NULL`
      ).catch(() => [[], null]);
      for (const adm of admins || []) {
        await query(
          `INSERT INTO notifications (user_id, recipient_id, type, title, message, link, is_read, read_status)
           VALUES (?, ?, 'ExamApproval', ?, ?, '#admin', 0, 0)`,
          [
            adm.id,
            adm.id,
            `Exam Approval Requested: ${n.title}`,
            `${req.user!.name || "Instructor"} submitted "${n.title}" (${courseRows[0].title}) for review before publishing.`
          ]
        ).catch(() => {});
      }
    }

    const created = await getExamWithQuestions(examId);
    return res.status(201).json({
      success: true,
      data: created,
      message:
        intent === "draft"
          ? "Exam saved as draft."
          : "Exam submitted for administrator approval before student release."
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// PUT /api/teacher/exams/:id
router.put("/exams/:id", async (req: Request, res: Response) => {
  try {
    const examId = req.params.id;
    const access = await assertTeacherOwnsExam(req, examId);
    if (!access.ok) {
      return res.status(access.status).json({ success: false, error: { code: access.code, message: access.message } });
    }

    const existing = await getExamWithQuestions(examId);
    if (!existing) {
      return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Exam not found." } });
    }

    const teacherId = req.user!.id;
    const isSuperAdmin = req.user!.roleName === "Administrator" || req.user!.roleName === "admin";
    const reqCourseId = String(req.body?.courseId || existing.courseId);
    const [courseRows]: [any[], any] = await query(
      "SELECT id, title, teacher_id FROM courses WHERE id = ? AND deleted_at IS NULL LIMIT 1",
      [reqCourseId]
    );
    if (courseRows.length === 0) {
      return res.status(404).json({ success: false, error: { code: "COURSE_NOT_FOUND", message: "Course not found." } });
    }
    if (!isSuperAdmin && String(courseRows[0].teacher_id) !== String(teacherId)) {
      return res.status(403).json({
        success: false,
        error: { code: "FORBIDDEN", message: "Cannot move an exam to a course you do not own." }
      });
    }

    const intent =
      req.body?.intent === "draft" || req.body?.status === "Draft"
        ? "draft"
        : req.body?.intent === "submit_approval" || req.body?.status === "Pending Approval" || req.body?.status === "Published"
          ? "submit_approval"
          : existing.status === "Published" || existing.status === "Graded"
            ? "published_update"
            : "draft";

    const validation = validateExamPayload(
      { ...req.body, courseId: reqCourseId },
      { requireComplete: intent === "submit_approval" || intent === "published_update" }
    );
    if (!validation.valid || !validation.normalized) {
      return res.status(400).json({
        success: false,
        error: { code: "VALIDATION_ERROR", message: validation.message || "Invalid exam payload." }
      });
    }

    const n = validation.normalized;
    const [attemptCountRows]: [any[], any] = await query(
      "SELECT COUNT(*) as cnt FROM exam_attempts WHERE exam_id = ?",
      [examId]
    );
    const hasAttempts = Number(attemptCountRows[0]?.cnt || 0) > 0;

    if (hasAttempts && Array.isArray(req.body?.questions)) {
      const oldIds = new Set((existing.questions || []).map((q: any) => String(q.id)));
      const newIds = new Set(n.questions.map((q: any) => String(q.id || "")));
      const missingOld = Array.from(oldIds).some((id) => !newIds.has(id));
      const changedCount = n.questions.length !== (existing.questions || []).length;
      if (missingOld || changedCount) {
        return res.status(409).json({
          success: false,
          error: {
            code: "ATTEMPTS_EXIST",
            message: "Students have already started attempts on this exam. You cannot delete or add questions, though you may update settings or schedule."
          }
        });
      }
    }

    let nextStatus = existing.status;
    let nextApproval = existing.approvalStatus;
    if (existing.status === "Published" || existing.status === "Graded") {
      // Keep published/approved exam published (or allow closing)
      nextStatus = req.body?.status === "Closed" ? "Closed" : existing.status;
      nextApproval = "Approved";
    } else if (intent === "submit_approval") {
      nextStatus = "Pending Approval";
      nextApproval = "Pending Approval";
    } else {
      nextStatus = "Draft";
      nextApproval = existing.approvalStatus === "Rejected" ? "Rejected" : "Draft";
    }

    const pool = getDbPool();
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      await conn.query(
        `UPDATE exams
         SET course_id = ?,
             title = ?,
             description = ?,
             instructions = ?,
             exam_type = ?,
             duration_minutes = ?,
             due_date = ?,
             start_at = ?,
             end_at = ?,
             max_points = ?,
             passing_score = ?,
             pass_percentage = ?,
             max_attempts = ?,
             randomize_questions = ?,
             randomize_options = ?,
             allow_back_navigation = ?,
             show_correct_answers = ?,
             show_immediate_results = ?,
             require_teacher_grading = ?,
             allow_late_submissions = ?,
             partial_credit_multi_select = ?,
             status = ?,
             approval_status = ?
         WHERE id = ?`,
        [
          n.courseId,
          n.title,
          n.description,
          n.instructions,
          n.examType,
          n.durationMinutes,
          n.dueDate,
          n.startAtSql,
          n.endAtSql,
          n.maxPoints,
          n.passingScore,
          n.passPercentage,
          n.maxAttempts,
          n.randomizeQuestions,
          n.randomizeOptions,
          n.allowBackNavigation,
          n.showCorrectAnswers,
          n.showImmediateResults,
          n.requireTeacherGrading,
          n.allowLateSubmissions,
          n.partialCreditMultiSelect,
          nextStatus,
          nextApproval,
          examId
        ]
      );

      if (!hasAttempts && Array.isArray(req.body?.questions)) {
        await replaceExamQuestions(conn, examId, n.questions);
      }
      await conn.commit();
    } catch (txErr) {
      await conn.rollback().catch(() => {});
      throw txErr;
    } finally {
      conn.release();
    }

    if (intent === "submit_approval" && existing.status !== "Published" && existing.status !== "Graded") {
      const [admins]: [any[], any] = await query(
        `SELECT u.id FROM users u INNER JOIN roles r ON u.role_id = r.id WHERE LOWER(r.name) = 'administrator' AND u.deleted_at IS NULL`
      ).catch(() => [[], null]);
      for (const adm of admins || []) {
        await query(
          `INSERT INTO notifications (user_id, recipient_id, type, title, message, link, is_read, read_status)
           VALUES (?, ?, 'ExamApproval', ?, ?, '#admin', 0, 0)`,
          [
            adm.id,
            adm.id,
            `Exam Approval Requested: ${n.title}`,
            `${req.user!.name || "Instructor"} submitted "${n.title}" (${courseRows[0].title}) for review.`
          ]
        ).catch(() => {});
      }
    }

    const updated = await getExamWithQuestions(examId);
    return res.json({
      success: true,
      data: updated,
      message:
        nextStatus === "Pending Approval"
          ? "Exam saved and submitted for administrator approval."
          : "Exam updated successfully."
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// POST /api/teacher/exams/:id/submit-approval
router.post("/exams/:id/submit-approval", async (req: Request, res: Response) => {
  try {
    const access = await assertTeacherOwnsExam(req, req.params.id);
    if (!access.ok) {
      return res.status(access.status).json({ success: false, error: { code: access.code, message: access.message } });
    }
    const existing = await getExamWithQuestions(req.params.id);
    if (!existing) {
      return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Exam not found." } });
    }
    const validation = validateExamPayload(existing, { requireComplete: true });
    if (!validation.valid) {
      return res.status(400).json({
        success: false,
        error: { code: "INCOMPLETE_EXAM", message: validation.message || "Exam is incomplete." }
      });
    }

    await query(
      "UPDATE exams SET status = 'Pending Approval', approval_status = 'Pending Approval' WHERE id = ?",
      [existing.id]
    );
    const updated = await getExamWithQuestions(existing.id);
    return res.json({ success: true, data: updated, message: "Exam submitted for administrator approval." });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// DELETE /api/teacher/exams/:id
router.delete("/exams/:id", async (req: Request, res: Response) => {
  try {
    const access = await assertTeacherOwnsExam(req, req.params.id);
    if (!access.ok) {
      return res.status(access.status).json({ success: false, error: { code: access.code, message: access.message } });
    }
    const [attemptRows]: [any[], any] = await query(
      "SELECT COUNT(*) as cnt FROM exam_attempts WHERE exam_id = ?",
      [req.params.id]
    );
    if (Number(attemptRows[0]?.cnt || 0) > 0) {
      return res.status(409).json({
        success: false,
        error: { code: "ATTEMPTS_EXIST", message: "Cannot delete an exam that already has student attempts." }
      });
    }
    await query("UPDATE exams SET deleted_at = NOW() WHERE id = ?", [req.params.id]);
    return res.json({ success: true, message: "Exam removed." });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// GET /api/teacher/exams/:id/attempts
router.get("/exams/:id/attempts", async (req: Request, res: Response) => {
  try {
    const access = await assertTeacherOwnsExam(req, req.params.id);
    if (!access.ok) {
      return res.status(access.status).json({ success: false, error: { code: access.code, message: access.message } });
    }
    const exam = await getExamWithQuestions(req.params.id);
    const [rows]: [any[], any] = await query(
      `SELECT a.*, u.name as student_name, u.email as student_email
       FROM exam_attempts a
       INNER JOIN users u ON a.student_id = u.id
       WHERE a.exam_id = ?
       ORDER BY a.submitted_at DESC, a.started_at DESC`,
      [req.params.id]
    );
    const attempts = (rows || []).map((a: any) => ({
      id: String(a.id),
      examId: String(a.exam_id),
      studentId: String(a.student_id),
      studentName: a.student_name || "Student",
      studentEmail: a.student_email || "",
      attemptNumber: Number(a.attempt_number || 1),
      status: a.status,
      startedAt: dbDateTimeToIso(a.started_at),
      submittedAt: dbDateTimeToIso(a.submitted_at),
      isLate: Boolean(Number(a.is_late || 0)),
      autoSubmitted: Boolean(Number(a.auto_submitted || 0)),
      autoScore: Number(a.auto_score || 0),
      manualScore: Number(a.manual_score || 0),
      totalScore: Number(a.total_score || 0),
      maxPoints: Number(a.max_points ?? exam?.maxPoints ?? 100),
      passed: a.passed === null || a.passed === undefined ? null : Boolean(Number(a.passed)),
      requiresManualGrading: Boolean(Number(a.requires_manual_grading || 0)),
      resultsReleased: Boolean(Number(a.results_released || 0)),
      teacherFeedback: a.teacher_feedback || "",
      gradedAt: dbDateTimeToIso(a.graded_at)
    }));
    return res.json({ success: true, data: { exam, attempts } });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// GET /api/teacher/exams/:id/attempts/:attemptId
router.get("/exams/:id/attempts/:attemptId", async (req: Request, res: Response) => {
  try {
    const access = await assertTeacherOwnsExam(req, req.params.id);
    if (!access.ok) {
      return res.status(access.status).json({ success: false, error: { code: access.code, message: access.message } });
    }
    const detail = await getAttemptDetail(req.params.attemptId, { includeAnswerKeys: true });
    if (!detail || detail.examId !== req.params.id) {
      return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Exam attempt not found." } });
    }
    return res.json({ success: true, data: detail });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// PUT /api/teacher/exams/:id/attempts/:attemptId/grade
router.put("/exams/:id/attempts/:attemptId/grade", async (req: Request, res: Response) => {
  try {
    const access = await assertTeacherOwnsExam(req, req.params.id);
    if (!access.ok) {
      return res.status(access.status).json({ success: false, error: { code: access.code, message: access.message } });
    }
    const result = await gradeAttemptManualAndSync(req.params.id, req.params.attemptId, req.user!.id, req.body || {});
    if (!result.ok) {
      return res.status(result.status || 400).json({
        success: false,
        error: { code: result.code, message: result.message }
      });
    }
    return res.json({ success: true, data: result.data, message: result.message });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// POST /api/teacher/exams/:id/publish-results
router.post("/exams/:id/publish-results", async (req: Request, res: Response) => {
  try {
    const access = await assertTeacherOwnsExam(req, req.params.id);
    if (!access.ok) {
      return res.status(access.status).json({ success: false, error: { code: access.code, message: access.message } });
    }
    const result = await releaseResultsForExam(req.params.id, req.user!.id);
    if (!result.ok) {
      return res.status(result.status || 400).json({
        success: false,
        error: { code: result.code, message: result.message }
      });
    }
    return res.json({ success: true, data: result, message: result.message });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

export default router;
