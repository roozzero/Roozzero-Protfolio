import { Router, Request, Response } from "express";
import crypto from "crypto";
import { z } from "zod";
import { query } from "../db/pool";
import { requireAuth, optionalAuth } from "../middleware/auth";

const router = Router();

// -------------------------------------------------------------
// GET /api/courses
// -------------------------------------------------------------
router.get("/", async (req: Request, res: Response) => {
  try {
    const [rows]: [any[], any] = await query(`
      SELECT c.*, cat.name as category_name, u.name as teacher_name,
             (
               SELECT COUNT(*)
               FROM enrollments e
               INNER JOIN users stu ON e.student_id = stu.id
               WHERE e.course_id = c.id AND stu.deleted_at IS NULL
             ) as real_students_count
      FROM courses c
      LEFT JOIN course_categories cat ON c.category_id = cat.id
      LEFT JOIN users u ON c.teacher_id = u.id
      WHERE (c.status = 'Published' OR c.is_published = 1) AND c.deleted_at IS NULL
      ORDER BY c.created_at DESC
    `);

    // Fetch syllabus from cms_classes if stored there as well
    const [cmsClasses]: [any[], any] = await query("SELECT id, syllabus_json, tags_json FROM cms_classes").catch(() => [[], []]);
    const cmsMap = new Map((cmsClasses || []).map((c: any) => [c.id, c]));

    const courses = rows.map((r: any, idx: number) => {
      let syllabusList: any[] = [];
      if (r.syllabus_json) {
        try {
          syllabusList = typeof r.syllabus_json === "string" ? JSON.parse(r.syllabus_json) : r.syllabus_json;
        } catch {}
      }
      const cms = cmsMap.get(r.id);
      let cmsTags: string[] = ["Engineering", "Web"];
      if (cms?.tags_json) {
        try {
          cmsTags = typeof cms.tags_json === "string" ? JSON.parse(cms.tags_json) : cms.tags_json;
        } catch {}
      }
      let cmsSyllabus: any[] = [];
      if (cms?.syllabus_json) {
        try {
          cmsSyllabus = typeof cms.syllabus_json === "string" ? JSON.parse(cms.syllabus_json) : cms.syllabus_json;
        } catch {}
      }
      const imgUrl = r.image || "https://images.unsplash.com/photo-1555066931-4365d14bab8c?q=80&w=800&auto=format&fit=crop";
      return {
        id: r.id,
        courseName: r.title,
        title: r.title,
        code: r.code,
        price: r.price || "$0",
        instructor: r.teacher_name || "Unassigned",
        teacherName: r.teacher_name || "Unassigned",
        studentsCount: Number(r.real_students_count ?? 0),
        sessions: r.sessions_count || 12,
        sessionsCount: r.sessions_count || 12,
        description: r.description || "",
        shortDescription: r.short_description || r.description || "",
        courseImage: imgUrl,
        image: imgUrl,
        status: "Published",
        displayOrder: idx,
        startDate: r.start_date ? String(r.start_date).split("T")[0] : "",
        endDate: r.end_date ? String(r.end_date).split("T")[0] : "",
        tags: Array.isArray(cmsTags) ? cmsTags : ["Engineering", "Web"],
        syllabus: (Array.isArray(syllabusList) && syllabusList.length > 0) ? syllabusList : (Array.isArray(cmsSyllabus) ? cmsSyllabus : [])
      };
    });

    return res.json({ success: true, data: courses });
  } catch (err: any) {
    console.error("[Get Published Courses Error]:", err);
    return res.status(500).json({
      success: false,
      error: { code: "SERVER_ERROR", message: "Failed to retrieve published courses from database." }
    });
  }
});

// -------------------------------------------------------------
// Static routes registered BEFORE dynamic /:id to prevent route shadowing
// GET /api/courses/meta/categories
// -------------------------------------------------------------
router.get("/meta/categories", async (req: Request, res: Response) => {
  try {
    const [rows]: [any[], any] = await query("SELECT * FROM course_categories WHERE status = 'Active' ORDER BY name ASC");
    return res.json({ success: true, data: rows });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: "Failed to retrieve categories." } });
  }
});

// -------------------------------------------------------------
// GET /api/courses/:id
// -------------------------------------------------------------
router.get("/:id", async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const [rows]: [any[], any] = await query(
      `SELECT c.*, cat.name as category_name, u.name as teacher_name
       FROM courses c
       LEFT JOIN course_categories cat ON c.category_id = cat.id
       LEFT JOIN users u ON c.teacher_id = u.id
       WHERE (c.id = ? OR c.slug = ?) AND c.deleted_at IS NULL LIMIT 1`,
      [id, id]
    );

    if (rows.length === 0) {
      return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Course not found." } });
    }

    const course = rows[0];
    const [seasons]: [any[], any] = await query("SELECT * FROM course_seasons WHERE course_id = ? AND deleted_at IS NULL", [course.id]);
    const [sessions]: [any[], any] = await query("SELECT id, title, date, time, duration, status FROM sessions WHERE course_id = ? AND deleted_at IS NULL ORDER BY date ASC", [course.id]);

    return res.json({
      success: true,
      data: {
        ...course,
        seasons,
        sessions
      }
    });
  } catch (err: any) {
    console.error("[Get Course Detail Error]:", err);
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: "Failed to retrieve course details." } });
  }
});

// -------------------------------------------------------------
// POST /api/courses/:id/enroll (Authenticated Student)
// -------------------------------------------------------------
router.post("/:id/enroll", requireAuth, async (req: Request, res: Response) => {
  try {
    const courseId = req.params.id;
    const studentId = req.user!.id;
    const { seasonId, notes } = req.body;

    // Check course exists & is active
    const [courses]: [any[], any] = await query("SELECT * FROM courses WHERE id = ? AND deleted_at IS NULL", [courseId]);
    if (courses.length === 0) {
      return res.status(404).json({ success: false, error: { code: "COURSE_NOT_FOUND", message: "Course not found." } });
    }

    const course = courses[0];

    // Check existing enrollment state
    const [existing]: [any[], any] = await query(
      "SELECT id, status FROM enrollments WHERE student_id = ? AND course_id = ? LIMIT 1",
      [studentId, courseId]
    );
    if (existing.length > 0) {
      const existingStatus = String(existing[0].status || "");
      if (existingStatus === "Active" || existingStatus === "Completed") {
        return res.status(400).json({
          success: false,
          error: { code: "ALREADY_ENROLLED", message: "You are already enrolled in this course." }
        });
      }
      if (existingStatus === "Pending") {
        return res.status(400).json({
          success: false,
          error: { code: "ALREADY_PENDING", message: "Your enrollment request for this course is already pending administrator approval." }
        });
      }
      // Allow re-requesting if previously Rejected/Dropped/Inactive
      await query(
        `UPDATE enrollments
         SET status = 'Pending', season_id = ?, joined_date = CURDATE(), notes = ?, rejection_reason = NULL, reviewed_by = NULL, reviewed_at = NULL
         WHERE id = ?`,
        [seasonId || null, notes ? String(notes).trim() : null, existing[0].id]
      );
    } else {
      // Check season capacity if season specified (count only approved enrollments)
      if (seasonId) {
        const [seasonRows]: [any[], any] = await query("SELECT * FROM course_seasons WHERE id = ? LIMIT 1", [seasonId]);
        if (seasonRows.length > 0) {
          const season = seasonRows[0];
          const [enrolledCount]: [any[], any] = await query(
            "SELECT COUNT(*) as count FROM enrollments WHERE season_id = ? AND status IN ('Active', 'Completed')",
            [seasonId]
          );
          if (season.max_capacity && enrolledCount[0].count >= season.max_capacity) {
            return res.status(400).json({
              success: false,
              error: { code: "CAPACITY_REACHED", message: "This course cohort has reached maximum capacity." }
            });
          }
        }
      }

      // Always create enrollment in Pending state until Administrator approves
      await query(
        `INSERT INTO enrollments (student_id, course_id, season_id, status, joined_date, progress, attendance_percentage, avg_grade, notes)
         VALUES (?, ?, ?, 'Pending', CURDATE(), 0, 0.00, 0.00, ?)`,
        [studentId, courseId, seasonId || null, notes ? String(notes).trim() : null]
      );
    }

    // Ensure requesting user has Student role if they were a basic User (role_id = 4)
    await query("UPDATE users SET role_id = 3 WHERE id = ? AND role_id = 4", [studentId]);

    // Keep students_count synchronized strictly with Approved (Active / Completed) enrollments
    await query(`
      UPDATE courses
      SET students_count = (
        SELECT COUNT(*) FROM enrollments e INNER JOIN users u ON e.student_id = u.id
        WHERE e.course_id = ? AND e.status IN ('Active', 'Completed') AND u.deleted_at IS NULL
      )
      WHERE id = ?
    `, [courseId, courseId]);

    // Notify student that request is awaiting approval
    await query(
      `INSERT INTO notifications (user_id, recipient_id, type, title, message, link, is_read, read_status)
       VALUES (?, ?, 'Enrollment', ?, ?, '#dashboard', 0, 0)`,
      [
        studentId,
        studentId,
        `Enrollment Request Submitted: ${course.title}`,
        `Your enrollment request for ${course.title} is pending Administrator approval. You will receive access once approved.`
      ]
    ).catch(() => {});

    // Notify Administrators of the new student enrollment request
    const [admins]: [any[], any] = await query(
      `SELECT u.id FROM users u INNER JOIN roles r ON u.role_id = r.id WHERE r.name = 'Administrator' AND u.deleted_at IS NULL`
    );
    for (const adm of admins) {
      await query(
        `INSERT INTO notifications (user_id, recipient_id, type, title, message, link, is_read, read_status)
         VALUES (?, ?, 'EnrollmentRequest', ?, ?, '#admin', 0, 0)`,
        [
          adm.id,
          adm.id,
          `New Enrollment Request: ${course.title}`,
          `${req.user!.name} (${req.user!.email}) requested enrollment in ${course.title}.`
        ]
      ).catch(() => {});
    }

    return res.status(201).json({
      success: true,
      data: {
        enrolled: false,
        courseId,
        status: "Pending",
        message: "Enrollment request submitted! Access will be granted once an Administrator approves your request."
      }
    });
  } catch (err: any) {
    console.error("[Enrollment Error]:", err);
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: "Failed to submit enrollment request." } });
  }
});

// -------------------------------------------------------------
// POST /api/courses/:id/registrations (From Landing CourseRegistrationModal)
// -------------------------------------------------------------
router.post("/:id/registrations", optionalAuth, async (req: Request, res: Response) => {
  try {
    const courseId = req.params.id;
    const { studentName, studentEmail, studentPhone, experienceLevel, notes } = req.body;
    const normalizedPhone = studentPhone && String(studentPhone).trim() ? String(studentPhone).trim() : null;

    // Check course exists
    const [courses]: [any[], any] = await query("SELECT * FROM courses WHERE id = ? AND deleted_at IS NULL LIMIT 1", [courseId]);
    if (courses.length === 0) {
      return res.status(404).json({ success: false, error: { code: "COURSE_NOT_FOUND", message: "Course not found." } });
    }

    let studentId: string;
    let effectiveName: string;
    let effectiveEmail: string;

    if (req.user) {
      // Authenticated session is authoritative; never trust client-supplied identity fields
      studentId = req.user.id;
      effectiveName = req.user.name;
      effectiveEmail = req.user.email;
      if (normalizedPhone) {
        await query(
          "UPDATE users SET phone = COALESCE(NULLIF(TRIM(phone), ''), ?), role_id = CASE WHEN role_id = 4 THEN 3 ELSE role_id END WHERE id = ?",
          [normalizedPhone, studentId]
        );
      } else {
        await query("UPDATE users SET role_id = 3 WHERE id = ? AND role_id = 4", [studentId]);
      }
    } else {
      // Unauthenticated visitor must supply valid credentials
      if (!studentName || !studentEmail) {
        return res.status(400).json({
          success: false,
          error: { code: "MISSING_FIELDS", message: "Name and email are required." }
        });
      }
      effectiveName = studentName.trim();
      effectiveEmail = studentEmail.trim().toLowerCase();

      // Check if user exists or create student record (role_id = 3)
      const [existingUsers]: [any[], any] = await query("SELECT id FROM users WHERE email = ? LIMIT 1", [effectiveEmail]);
      if (existingUsers.length > 0) {
        studentId = existingUsers[0].id;
        if (normalizedPhone) {
          await query(
            "UPDATE users SET phone = COALESCE(NULLIF(TRIM(phone), ''), ?), role_id = CASE WHEN role_id = 4 THEN 3 ELSE role_id END WHERE id = ?",
            [normalizedPhone, studentId]
          );
        } else {
          await query("UPDATE users SET role_id = 3 WHERE id = ? AND role_id = 4", [studentId]);
        }
      } else {
        studentId = `usr-${crypto.randomBytes(8).toString("hex")}`;
        const defaultHash = await (await import("bcryptjs")).default.hash(crypto.randomBytes(16).toString("hex"), 10);
        const username = `${effectiveEmail.split("@")[0].replace(/[^a-zA-Z0-9_]/g, "_")}_${Math.floor(100 + Math.random() * 900)}`;

        await query(
          `INSERT INTO users (id, username, email, password_hash, role_id, name, phone, status)
           VALUES (?, ?, ?, ?, 3, ?, ?, 'Active')`,
          [studentId, username, effectiveEmail, defaultHash, effectiveName, normalizedPhone]
        );
      }
    }

    // Prevent duplicate registrations or handle Rejected re-application
    const [existingEnrollment]: [any[], any] = await query(
      "SELECT id, status FROM enrollments WHERE student_id = ? AND course_id = ? LIMIT 1",
      [studentId, courseId]
    );

    const regNotes = `Level: ${experienceLevel || "Intermediate"}. Notes: ${notes || ""}`.trim();

    if (existingEnrollment.length > 0) {
      const existingStatus = String(existingEnrollment[0].status || "");
      if (existingStatus === "Active" || existingStatus === "Completed") {
        return res.status(200).json({
          success: true,
          data: {
            registrationId: existingEnrollment[0].id,
            studentId,
            courseId,
            status: existingStatus,
            alreadyRegistered: true,
            message: "You are already enrolled in this course."
          }
        });
      }
      if (existingStatus === "Pending") {
        return res.status(200).json({
          success: true,
          data: {
            registrationId: existingEnrollment[0].id,
            studentId,
            courseId,
            status: "Pending",
            alreadyRegistered: true,
            message: "Your enrollment request is already pending Administrator approval."
          }
        });
      }
      // Re-submit previously Rejected registration
      await query(
        `UPDATE enrollments
         SET status = 'Pending', joined_date = CURDATE(), notes = ?, rejection_reason = NULL, reviewed_by = NULL, reviewed_at = NULL
         WHERE id = ?`,
        [regNotes, existingEnrollment[0].id]
      );
    } else {
      // Persist registration in Pending status until approved by Administrator
      await query(
        `INSERT INTO enrollments (student_id, course_id, status, joined_date, progress, attendance_percentage, avg_grade, notes)
         VALUES (?, ?, 'Pending', CURDATE(), 0, 0.00, 0.00, ?)`,
        [studentId, courseId, regNotes]
      );
    }

    // Update course student count strictly from Approved enrollments
    await query(`
      UPDATE courses
      SET students_count = (
        SELECT COUNT(*) FROM enrollments e INNER JOIN users u ON e.student_id = u.id
        WHERE e.course_id = ? AND e.status IN ('Active', 'Completed') AND u.deleted_at IS NULL
      )
      WHERE id = ?
    `, [courseId, courseId]);

    // Notify student that request is awaiting approval
    await query(
      `INSERT INTO notifications (user_id, recipient_id, type, title, message, link, is_read, read_status)
       VALUES (?, ?, 'Registration', 'Enrollment Request Received', ?, '#dashboard', 0, 0)`,
      [studentId, studentId, `Your enrollment request for ${courses[0].title} has been submitted and is awaiting Administrator approval.`]
    ).catch(() => {});

    // Notify Administrators
    const [admins]: [any[], any] = await query(
      `SELECT u.id FROM users u INNER JOIN roles r ON u.role_id = r.id WHERE r.name = 'Administrator' AND u.deleted_at IS NULL`
    );
    for (const adm of admins) {
      await query(
        `INSERT INTO notifications (user_id, recipient_id, type, title, message, link, is_read, read_status)
         VALUES (?, ?, 'EnrollmentRequest', ?, ?, '#admin', 0, 0)`,
        [
          adm.id,
          adm.id,
          `New Enrollment Request: ${courses[0].title}`,
          `${effectiveName} (${effectiveEmail}) submitted a course enrollment request for ${courses[0].title}.`
        ]
      ).catch(() => {});
    }

    return res.status(201).json({
      success: true,
      data: {
        registrationId: existingEnrollment[0]?.id || `reg-${Date.now()}`,
        studentId,
        courseId,
        status: "Pending",
        message: "Enrollment request submitted! An Administrator will review and approve your access."
      }
    });
  } catch (err: any) {
    console.error("[Course Registration Modal Error]:", err);
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: "Failed to submit course registration." } });
  }
});

export default router;
