import { Router, Request, Response } from "express";
import bcrypt from "bcryptjs";
import crypto from "crypto";
import { query, getDbPool } from "../db/pool";
import { requireAuth, requireRole } from "../middleware/auth";
import path from "path";
import { uploadProfile, uploadMedia, uploadResourceFile, uploadAssignmentFile, uploadTicketAttachment, handleUpload, cleanupUploadedFiles, formatBytesLabel } from "../middleware/upload";
import { evaluateSessionAvailability } from "../utils/sessionWindow";
import { formatDateOnly } from "../utils/dateUtils";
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

// Only Administrator can access admin routes
router.use(requireAuth, requireRole("Administrator"));

// -------------------------------------------------------------
// GET /api/admin/dashboard
// -------------------------------------------------------------
router.get("/dashboard", async (req: Request, res: Response) => {
  try {
    const [userStats]: [any[], any] = await query(`
      SELECT
        COUNT(*) as totalUsers,
        SUM(CASE WHEN LOWER(r.name) = 'user' THEN 1 ELSE 0 END) as normalUsers,
        SUM(CASE WHEN LOWER(r.name) = 'student' THEN 1 ELSE 0 END) as students,
        SUM(CASE WHEN LOWER(r.name) = 'teacher' THEN 1 ELSE 0 END) as teachers,
        SUM(CASE WHEN LOWER(r.name) = 'administrator' THEN 1 ELSE 0 END) as administrators,
        SUM(CASE WHEN LOWER(r.name) = 'student' AND u.status = 'Active' THEN 1 ELSE 0 END) as activeStudents
      FROM users u
      INNER JOIN roles r ON u.role_id = r.id
      WHERE u.deleted_at IS NULL
    `);

    const [courseStats]: [any[], any] = await query("SELECT COUNT(*) as totalCourses FROM courses WHERE deleted_at IS NULL");
    const [enrollmentStats]: [any[], any] = await query(`
      SELECT
        SUM(CASE WHEN e.status IN ('Active', 'Completed') THEN 1 ELSE 0 END) as activeEnrollments,
        SUM(CASE WHEN e.status = 'Pending' THEN 1 ELSE 0 END) as pendingEnrollments
      FROM enrollments e
      INNER JOIN users u ON e.student_id = u.id
      INNER JOIN courses c ON e.course_id = c.id
      WHERE u.deleted_at IS NULL AND c.deleted_at IS NULL
    `);
    const [unreadMessages]: [any[], any] = await query("SELECT COUNT(*) as unreadCount FROM contact_messages WHERE is_read = 0");
    const [certificatesCount]: [any[], any] = await query("SELECT COUNT(*) as totalCertificates FROM certificates");
    const [recentActivity]: [any[], any] = await query(`
      SELECT a.*, u.name as user_name, u.email as user_email
      FROM activity_logs a
      LEFT JOIN users u ON a.user_id = u.id
      ORDER BY a.created_at DESC
      LIMIT 10
    `);

    const stats = {
      totalUsers: Number(userStats[0]?.totalUsers || 0),
      normalUsers: Number(userStats[0]?.normalUsers || 0),
      students: Number(userStats[0]?.students || 0),
      teachers: Number(userStats[0]?.teachers || 0),
      administrators: Number(userStats[0]?.administrators || 0),
      activeStudents: Number(userStats[0]?.activeStudents || 0),
      totalCourses: Number(courseStats[0]?.totalCourses || 0),
      activeEnrollments: Number(enrollmentStats[0]?.activeEnrollments || 0),
      pendingEnrollments: Number(enrollmentStats[0]?.pendingEnrollments || 0),
      unreadMessages: Number(unreadMessages[0]?.unreadCount || 0),
      totalCertificates: Number(certificatesCount[0]?.totalCertificates || 0)
    };

    return res.json({
      success: true,
      data: {
        stats,
        ...stats,
        recentActivity
      }
    });
  } catch (err: any) {
    console.error("[Admin Dashboard Error]:", err);
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// -------------------------------------------------------------
// GET /api/admin/users
// -------------------------------------------------------------
router.get("/users", async (req: Request, res: Response) => {
  try {
    const page = parseInt(req.query.page as string || "1", 10);
    const limit = parseInt(req.query.limit as string || "50", 10);
    const search = req.query.search as string;
    const roleId = req.query.roleId as string;
    const roleFilter = (req.query.role as string || "").toLowerCase();
    const offset = (page - 1) * limit;

    let whereClause = "u.deleted_at IS NULL";
    const params: any[] = [];

    if (search) {
      whereClause += " AND (u.name LIKE ? OR u.email LIKE ? OR u.username LIKE ?)";
      params.push(`%${search}%`, `%${search}%`, `%${search}%`);
    }

    if (roleId) {
      whereClause += " AND u.role_id = ?";
      params.push(roleId);
    } else if (roleFilter && roleFilter !== "all") {
      if (roleFilter === "admin" || roleFilter === "administrator") {
        whereClause += " AND LOWER(r.name) = 'administrator'";
      } else if (roleFilter === "teacher") {
        whereClause += " AND LOWER(r.name) = 'teacher'";
      } else if (roleFilter === "student") {
        whereClause += " AND LOWER(r.name) = 'student'";
      } else if (roleFilter === "user" || roleFilter === "normal") {
        whereClause += " AND LOWER(r.name) = 'user'";
      }
    }

    const [countRows]: [any[], any] = await query(`
      SELECT COUNT(*) as count 
      FROM users u 
      INNER JOIN roles r ON u.role_id = r.id 
      WHERE ${whereClause}
    `, params);
    const total = countRows[0]?.count || 0;

    const [rows]: [any[], any] = await query(`
      SELECT u.id, u.name, u.username, u.email, u.phone, u.role_id, u.status, u.created_at, u.avatar_url,
             r.name as role_name
      FROM users u
      INNER JOIN roles r ON u.role_id = r.id
      WHERE ${whereClause}
      ORDER BY u.created_at DESC
      LIMIT ? OFFSET ?
    `, [...params, limit, offset]);

    const users = rows.map(r => {
      const lowerRole = (r.role_name || "").toLowerCase();
      const roleMapped = lowerRole === "administrator" ? "admin" : lowerRole === "teacher" ? "teacher" : lowerRole === "student" ? "student" : "user";
      return {
        id: r.id,
        name: r.name,
        username: r.username,
        email: r.email,
        phone: r.phone,
        role: roleMapped,
        roleId: r.role_id,
        roleName: r.role_name,
        status: r.status,
        joinedDate: r.created_at ? (typeof r.created_at === "string" ? r.created_at.split(" ")[0].split("T")[0] : (r.created_at.toISOString ? r.created_at.toISOString().split("T")[0] : String(r.created_at))) : "",
        avatar: r.avatar_url
      };
    });

    return res.json({
      success: true,
      data: {
        users,
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit)
      }
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// -------------------------------------------------------------
// GET /api/admin/users/:id (Admin-Only User Profile Viewer)
// -------------------------------------------------------------
router.get("/users/:id", requireAuth, requireRole("Administrator"), async (req: Request, res: Response) => {
  try {
    const rawId = req.params.id;
    const userId = typeof rawId === "string" ? rawId.trim() : "";

    if (!userId || userId.length > 100 || !/^[a-zA-Z0-9._-]+$/.test(userId)) {
      return res.status(400).json({
        success: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "A valid user identifier is required."
        }
      });
    }

    const [rows]: [any[], any] = await query(
      `SELECT
         u.id,
         u.username,
         u.email,
         u.role_id,
         u.provider,
         u.name,
         u.avatar_url,
         u.bio,
         u.phone,
         u.department,
         u.title_prefix,
         u.specialization,
         u.status,
         u.created_at,
         u.updated_at,
         r.name as role_name,
         (SELECT COUNT(*) FROM enrollments e WHERE e.student_id = u.id) as enrolled_courses_count,
         (SELECT COUNT(*) FROM courses c WHERE c.teacher_id = u.id AND c.deleted_at IS NULL) as assigned_courses_count,
         (SELECT lh.attempt_time FROM login_history lh WHERE lh.user_id = u.id AND lh.status = 'Success' ORDER BY lh.attempt_time DESC LIMIT 1) as last_login_at
       FROM users u
       INNER JOIN roles r ON u.role_id = r.id
       WHERE u.id = ? AND u.deleted_at IS NULL
       LIMIT 1`,
      [userId]
    );

    if (!rows || rows.length === 0) {
      return res.status(404).json({
        success: false,
        error: {
          code: "USER_NOT_FOUND",
          message: "The requested user profile could not be found."
        }
      });
    }

    const r = rows[0];
    const lowerRole = (r.role_name || "").toLowerCase();
    const roleMapped =
      lowerRole === "administrator"
        ? "admin"
        : lowerRole === "teacher"
        ? "teacher"
        : lowerRole === "student"
        ? "student"
        : "user";

    const formatDateStr = (val: any): string | null => {
      if (!val) return null;
      if (val instanceof Date) return val.toISOString();
      return String(val);
    };

    const createdAtIso = formatDateStr(r.created_at);
    const updatedAtIso = formatDateStr(r.updated_at);
    const lastLoginIso = formatDateStr(r.last_login_at);

    const profileData = {
      id: r.id,
      name: r.name,
      username: r.username || null,
      email: r.email,
      phone: r.phone || null,
      role: roleMapped,
      roleId: Number(r.role_id),
      roleName: r.role_name,
      status: r.status || "Active",
      avatarUrl: r.avatar_url || null,
      bio: r.bio || null,
      department: r.department || null,
      titlePrefix: r.title_prefix || null,
      specialization: r.specialization || null,
      provider: r.provider || "local",
      joinedDate: createdAtIso ? createdAtIso.split(" ")[0].split("T")[0] : null,
      createdAt: createdAtIso,
      updatedAt: updatedAtIso,
      lastLoginAt: lastLoginIso,
      enrolledCoursesCount: Number(r.enrolled_courses_count || 0),
      assignedCoursesCount: Number(r.assigned_courses_count || 0)
    };

    return res.json({
      success: true,
      data: {
        user: profileData
      }
    });
  } catch (err: any) {
    console.error("[Admin Get User Profile Error]:", err);
    return res.status(500).json({
      success: false,
      error: {
        code: "SERVER_ERROR",
        message: "Failed to retrieve user profile."
      }
    });
  }
});

// -------------------------------------------------------------
// PATCH /api/admin/users/:userId/role
// -------------------------------------------------------------
router.patch("/users/:userId/role", async (req: Request, res: Response) => {
  try {
    const { userId } = req.params;
    const { role } = req.body;

    if (!role || typeof role !== "string") {
      return res.status(400).json({
        success: false,
        error: { code: "VALIDATION_ERROR", message: "Role is required." }
      });
    }

    const trimmedRole = role.trim();
    // Allowed target roles: User, Student, Teacher, Administrator
    let normalizedRole = trimmedRole;
    if (trimmedRole.toLowerCase() === "admin") normalizedRole = "Administrator";

    const allowedRoles = ["User", "Student", "Teacher", "Administrator"];
    const matchedRole = allowedRoles.find(r => r.toLowerCase() === normalizedRole.toLowerCase());

    if (!matchedRole) {
      return res.status(400).json({
        success: false,
        error: {
          code: "INVALID_ROLE",
          message: "Invalid target role. Allowed roles are: User, Student, Teacher, Administrator."
        }
      });
    }

    // Lookup target user and their current role
    const [targetRows]: [any[], any] = await query(`
      SELECT u.id, u.email, u.name, u.role_id, r.name as role_name
      FROM users u
      INNER JOIN roles r ON u.role_id = r.id
      WHERE u.id = ? AND u.deleted_at IS NULL
    `, [userId]);

    if (targetRows.length === 0) {
      return res.status(404).json({
        success: false,
        error: { code: "USER_NOT_FOUND", message: "User not found." }
      });
    }

    const targetUser = targetRows[0];
    const canonicalAdminEmail = (process.env.ADMIN_EMAIL || "admin@roozzero.info").trim().toLowerCase();

    // Protect Master Administrator from modification or demotion
    if (
      targetUser.id === "admin-1" ||
      targetUser.role_name.toLowerCase() === "administrator" ||
      targetUser.email.toLowerCase() === canonicalAdminEmail
    ) {
      return res.status(403).json({
        success: false,
        error: {
          code: "PROTECTED_ADMIN",
          message: "The Master Administrator account is protected and cannot be modified or demoted."
        }
      });
    }

    // Find target role ID in MySQL roles table
    const [roleRows]: [any[], any] = await query("SELECT id FROM roles WHERE name = ? LIMIT 1", [matchedRole]);
    if (roleRows.length === 0) {
      return res.status(500).json({
        success: false,
        error: { code: "ROLE_NOT_CONFIGURED", message: `Role '${matchedRole}' is not configured in the database.` }
      });
    }

    const newRoleId = roleRows[0].id;

    // Update user role in MySQL
    await query("UPDATE users SET role_id = ? WHERE id = ?", [newRoleId, userId]);

    // Log administrative activity
    await query(`
      INSERT INTO activity_logs (user_id, action, details)
      VALUES (?, 'RoleChange', ?)
    `, [req.user!.id, `Changed role of ${targetUser.name} (${targetUser.email}) from ${targetUser.role_name} to ${matchedRole}`]);

    return res.json({
      success: true,
      data: {
        userId,
        previousRole: targetUser.role_name,
        newRole: matchedRole,
        message: `User role successfully updated to ${matchedRole}.`
      }
    });
  } catch (err: any) {
    console.error("[Role Update Error]:", err);
    return res.status(500).json({
      success: false,
      error: { code: "SERVER_ERROR", message: err.message }
    });
  }
});

// -------------------------------------------------------------
// POST /api/admin/users
// -------------------------------------------------------------
router.post("/users", async (req: Request, res: Response) => {
  try {
    const { name, email, password, role, phone, department, specialization } = req.body;

    if (!name || !email || !password) {
      return res.status(400).json({ success: false, error: { code: "VALIDATION_ERROR", message: "Name, email and password are required." } });
    }

    const emailNorm = email.trim().toLowerCase();
    const [existing]: [any[], any] = await query("SELECT id FROM users WHERE email = ? LIMIT 1", [emailNorm]);
    if (existing.length > 0) {
      return res.status(409).json({ success: false, error: { code: "EMAIL_EXISTS", message: "Email already exists." } });
    }

    const lowerRole = (role || "user").toString().toLowerCase().trim();
    const roleId =
      lowerRole === "admin" || lowerRole === "administrator"
        ? 1
        : lowerRole === "teacher"
        ? 2
        : lowerRole === "student"
        ? 3
        : 4;
    const prefix = roleId === 1 ? "admin" : roleId === 2 ? "teacher" : roleId === 3 ? "stu" : "usr";
    const newId = `${prefix}-${crypto.randomBytes(6).toString("hex")}`;
    const username = emailNorm.split("@")[0].replace(/[^a-zA-Z0-9_]/g, "_");

    const hash = await bcrypt.hash(password, 10);
    await query(`
      INSERT INTO users (id, username, email, password_hash, role_id, name, phone, department, specialization, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Active')
    `, [newId, username, emailNorm, hash, roleId, name, phone || null, department || null, specialization || null]);

    // Log admin action
    await query("INSERT INTO activity_logs (user_id, action, details) VALUES (?, 'Create User', ?)", [req.user!.id, `Created user ${emailNorm} with role ID ${roleId}`]);

    return res.status(201).json({
      success: true,
      data: {
        id: newId,
        name,
        email: emailNorm,
        roleId,
        status: "Active"
      }
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// -------------------------------------------------------------
// PUT /api/admin/users/:id
// -------------------------------------------------------------
router.put("/users/:id", async (req: Request, res: Response) => {
  try {
    const targetUserId = req.params.id;
    const { name, phone, status, roleId, department, specialization } = req.body;

    const canonicalAdminEmail = (process.env.ADMIN_EMAIL || "admin@roozzero.info").trim().toLowerCase();
    if (targetUserId === "admin-1") {
      if (roleId && roleId !== 1) {
        return res.status(403).json({ success: false, error: { code: "PROTECTED_ADMIN", message: "The Master Administrator role cannot be modified." } });
      }
      if (status && status !== "Active") {
        return res.status(403).json({ success: false, error: { code: "PROTECTED_ADMIN", message: "The Master Administrator cannot be deactivated." } });
      }
    }

    await query(`
      UPDATE users
      SET name = COALESCE(?, name),
          phone = COALESCE(?, phone),
          status = COALESCE(?, status),
          role_id = COALESCE(?, role_id),
          department = COALESCE(?, department),
          specialization = COALESCE(?, specialization)
      WHERE id = ?
    `, [name, phone, status, roleId, department, specialization, targetUserId]);

    return res.json({ success: true, message: "User updated successfully." });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// -------------------------------------------------------------
// DELETE /api/admin/users/:id (Permanent Deletion with Transaction)
// -------------------------------------------------------------
router.delete("/users/:id", async (req: Request, res: Response) => {
  try {
    const targetUserId = typeof req.params.id === "string" ? req.params.id.trim() : "";
    if (!targetUserId) {
      return res.status(400).json({
        success: false,
        error: { code: "VALIDATION_ERROR", message: "A valid user ID is required." }
      });
    }

    const canonicalAdminEmail = (process.env.ADMIN_EMAIL || "admin@roozzero.info").trim().toLowerCase();
    if (targetUserId === "admin-1" || targetUserId === req.user!.id) {
      return res.status(403).json({
        success: false,
        error: {
          code: "PROTECTED_ADMIN",
          message:
            targetUserId === req.user!.id
              ? "You cannot delete your own currently authenticated administrator account."
              : "The Master Administrator account cannot be deleted."
        }
      });
    }

    // Verify target user exists and check role/email protections
    const [targetRows]: [any[], any] = await query(
      `SELECT u.id, u.name, u.email, u.role_id, r.name as role_name
       FROM users u
       LEFT JOIN roles r ON r.id = u.role_id
       WHERE u.id = ?
       LIMIT 1`,
      [targetUserId]
    );

    if (!targetRows || targetRows.length === 0) {
      return res.status(404).json({
        success: false,
        error: { code: "USER_NOT_FOUND", message: "User account not found." }
      });
    }

    const targetUser = targetRows[0];
    const roleNameLower = String(targetUser.role_name || "").toLowerCase();
    const emailLower = String(targetUser.email || "").trim().toLowerCase();

    if (
      targetUser.id === "admin-1" ||
      Number(targetUser.role_id) === 1 ||
      roleNameLower === "administrator" ||
      roleNameLower === "admin" ||
      emailLower === canonicalAdminEmail
    ) {
      return res.status(403).json({
        success: false,
        error: { code: "PROTECTED_ADMIN", message: "Administrator accounts cannot be deleted." }
      });
    }

    const pool = getDbPool();
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();

      // Preserve grading audit history and system activity logs by nullifying historical user references
      await conn.query("UPDATE submission_history SET changed_by = NULL WHERE changed_by = ?", [targetUserId]);
      await conn.query("UPDATE activity_logs SET user_id = NULL WHERE user_id = ?", [targetUserId]);

      // Detach user from courses where they were assigned as instructor or proposer (preserves courses)
      await conn.query("UPDATE courses SET teacher_id = NULL WHERE teacher_id = ?", [targetUserId]);
      await conn.query("UPDATE courses SET requested_by = NULL WHERE requested_by = ?", [targetUserId]);

      // Delete active session tokens within the transaction
      await conn.query("DELETE FROM sessions_tokens WHERE user_id = ?", [targetUserId]);

      // Permanently delete the user record from the users table (cascades to enrollments, submissions, etc. via FK rules)
      const [deleteResult]: [any, any] = await conn.query("DELETE FROM users WHERE id = ?", [targetUserId]);
      const affectedRows = Number(deleteResult?.affectedRows ?? 0);

      if (affectedRows === 0) {
        await conn.rollback();
        return res.status(404).json({
          success: false,
          error: {
            code: "USER_NOT_FOUND",
            message: "User account could not be deleted because no matching record was found."
          }
        });
      }

      // Recalculate course student counts after enrollment removal
      await conn.query(
        "UPDATE courses SET students_count = (SELECT COUNT(*) FROM enrollments e INNER JOIN users u ON e.student_id = u.id WHERE e.course_id = courses.id AND u.deleted_at IS NULL)"
      );

      // Record administrative deletion audit entry
      await conn.query(
        "INSERT INTO activity_logs (user_id, action, details) VALUES (?, 'Delete User', ?)",
        [
          req.user!.id,
          `Permanently deleted user ${targetUser.name} (${targetUser.email}, ID: ${targetUserId})`
        ]
      );

      await conn.commit();

      return res.json({
        success: true,
        data: {
          id: targetUserId,
          name: targetUser.name,
          email: targetUser.email,
          deleted: true
        },
        message: `User "${targetUser.name}" (${targetUser.email}) was permanently deleted.`
      });
    } catch (txErr: any) {
      await conn.rollback();
      const errCode = String(txErr?.code || "");
      const errMsg = String(txErr?.message || "");
      if (
        errCode === "ER_ROW_IS_REFERENCED_2" ||
        errCode === "ER_ROW_IS_REFERENCED" ||
        txErr?.errno === 1451 ||
        /foreign key constraint/i.test(errMsg)
      ) {
        return res.status(409).json({
          success: false,
          error: {
            code: "FOREIGN_KEY_CONSTRAINT",
            message: "Cannot delete this user because they are still referenced by protected records in the database."
          }
        });
      }
      throw txErr;
    } finally {
      conn.release();
    }
  } catch (err: any) {
    console.error("[Admin Delete User Error]:", err);
    return res.status(500).json({
      success: false,
      error: { code: "SERVER_ERROR", message: err.message || "Failed to delete user account." }
    });
  }
});

// Helper: identify whether a message sender is an Administrator
function isAdminMessageSender(senderId: string | null | undefined, senderRole: string | null | undefined, adminId: string): boolean {
  const role = String(senderRole || "").toLowerCase();
  if (role === "admin" || role === "super-admin" || role === "administrator") return true;
  if (senderId && (senderId === adminId || senderId === "admin-1")) return true;
  return false;
}

// Helper: compute authoritative unread conversation counts for Admin (matches GET /messages)
async function computeAdminUnreadCounts(adminId: string) {
  const [contactRows]: [any[], any] = await query("SELECT COUNT(*) as cnt FROM contact_messages WHERE is_read = 0");
  const contactCount = Number(contactRows[0]?.cnt || 0);

  const [rootRows]: [any[], any] = await query(`
    SELECT DISTINCT
      m.id,
      m.sender_id,
      m.sender_role,
      m.recipient_type,
      m.recipient_id
    FROM internal_messages m
    LEFT JOIN internal_message_recipients r
      ON m.id = r.message_id AND (r.recipient_id = ? OR r.recipient_id = 'admin-1' OR r.recipient_id = 'all-admins')
    WHERE (
      (m.recipient_type = 'AllAdmins' OR m.recipient_id = ? OR m.recipient_id = 'admin-1' OR r.recipient_id IS NOT NULL)
      OR (m.sender_id = ? OR m.sender_id = 'admin-1')
    )
      AND m.reply_to_id IS NULL
  `, [adminId, adminId, adminId]);

  let internalCount = 0;
  for (const root of rootRows || []) {
    const rootIsIncoming = !isAdminMessageSender(root.sender_id, root.sender_role, adminId);
    let hasUnread = false;

    if (rootIsIncoming) {
      const [readRows]: [any[], any] = await query(`
        SELECT MAX(is_read) as max_read
        FROM internal_message_recipients
        WHERE message_id = ? AND (recipient_id = ? OR recipient_id = 'admin-1' OR recipient_id = 'all-admins')
      `, [root.id, adminId]);
      const isRootRead = Number(readRows[0]?.max_read || 0) === 1;
      if (!isRootRead) hasUnread = true;
    }

    if (!hasUnread) {
      const [replyRows]: [any[], any] = await query(`
        SELECT m.id, m.sender_id, m.sender_role
        FROM internal_messages m
        WHERE m.reply_to_id = ?
      `, [root.id]);

      for (const rep of replyRows || []) {
        if (!isAdminMessageSender(rep.sender_id, rep.sender_role, adminId)) {
          const [repReadRows]: [any[], any] = await query(`
            SELECT MAX(is_read) as max_read
            FROM internal_message_recipients
            WHERE message_id = ? AND (recipient_id = ? OR recipient_id = 'admin-1' OR recipient_id = 'all-admins')
          `, [rep.id, adminId]);
          if (Number(repReadRows[0]?.max_read || 0) !== 1) {
            hasUnread = true;
            break;
          }
        }
      }
    }

    if (hasUnread) internalCount += 1;
  }

  return {
    contactCount,
    internalCount,
    total: contactCount + internalCount
  };
}

// -------------------------------------------------------------
// GET /api/admin/messages (Inbox: contact inquiries & internal conversation threads)
// -------------------------------------------------------------
router.get("/messages", async (req: Request, res: Response) => {
  try {
    const adminId = req.user!.id;

    // 1. Fetch website contact messages
    const [contactRows]: [any[], any] = await query("SELECT * FROM contact_messages ORDER BY created_at DESC LIMIT 100");

    // 2. Fetch internal root messages visible to admin
    const [internalRows]: [any[], any] = await query(`
      SELECT DISTINCT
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
        u.email as sender_email,
        u.avatar_url as sender_avatar
      FROM internal_messages m
      LEFT JOIN internal_message_recipients r
        ON m.id = r.message_id AND (r.recipient_id = ? OR r.recipient_id = 'admin-1' OR r.recipient_id = 'all-admins')
      LEFT JOIN users u ON m.sender_id = u.id
      WHERE (
        (m.recipient_type = 'AllAdmins' OR m.recipient_id = ? OR m.recipient_id = 'admin-1' OR r.recipient_id IS NOT NULL)
        OR (m.sender_id = ? OR m.sender_id = 'admin-1')
      )
        AND m.reply_to_id IS NULL
      ORDER BY m.created_at DESC
      LIMIT 100
    `, [adminId, adminId, adminId]);

    // Format website contact inquiries
    const formattedContacts = contactRows.map((r: any) => ({
      id: r.id,
      isInternal: false,
      sender_name: r.sender_name,
      sender_email: r.sender_email,
      phone: r.phone,
      subject: r.subject || "Website Inquiry",
      message: r.message,
      is_read: Boolean(r.is_read),
      conversation_status: (r.conversation_status || "open").toLowerCase() === "closed" ? "closed" : "open",
      closed_at: r.closed_at || null,
      closed_by: r.closed_by || null,
      reply_text: r.reply_text,
      replied_at: r.replied_at,
      replied_by: r.replied_by,
      created_at: r.created_at
    }));

    // Format internal conversations with full reply threads and authoritative read state
    const formattedInternals = [];
    for (const msg of internalRows) {
      const [replies]: [any[], any] = await query(`
        SELECT 
          m.id, 
          m.sender_id, 
          m.sender_name, 
          m.sender_role, 
          m.content, 
          m.created_at,
          u.avatar_url as sender_avatar
        FROM internal_messages m
        LEFT JOIN users u ON m.sender_id = u.id
        WHERE m.reply_to_id = ?
        ORDER BY m.created_at ASC
      `, [msg.id]);

      const isAdminRoot = isAdminMessageSender(msg.sender_id, msg.sender_role, adminId);

      // Compute authoritative incoming read status across root + incoming replies
      let rootReadForAdmin = true;
      if (!isAdminRoot) {
        const [rootReadRows]: [any[], any] = await query(`
          SELECT MAX(is_read) as max_read
          FROM internal_message_recipients
          WHERE message_id = ? AND (recipient_id = ? OR recipient_id = 'admin-1' OR recipient_id = 'all-admins')
        `, [msg.id, adminId]);
        rootReadForAdmin = Number(rootReadRows[0]?.max_read || 0) === 1;
      }

      let hasUnreadIncomingReply = false;
      for (const rep of replies || []) {
        if (!isAdminMessageSender(rep.sender_id, rep.sender_role, adminId)) {
          const [repReadRows]: [any[], any] = await query(`
            SELECT MAX(is_read) as max_read
            FROM internal_message_recipients
            WHERE message_id = ? AND (recipient_id = ? OR recipient_id = 'admin-1' OR recipient_id = 'all-admins')
          `, [rep.id, adminId]);
          if (Number(repReadRows[0]?.max_read || 0) !== 1) {
            hasUnreadIncomingReply = true;
            break;
          }
        }
      }

      const conversationIsRead = rootReadForAdmin && !hasUnreadIncomingReply;
      const lastReply = replies.length > 0 ? replies[replies.length - 1] : null;
      const latestNonAdminReply = [...(replies || [])].reverse().find(
        (rep: any) => !isAdminMessageSender(rep.sender_id, rep.sender_role, adminId)
      );

      const effectiveSenderName = isAdminRoot
        ? (latestNonAdminReply ? latestNonAdminReply.sender_name : `To: ${msg.recipient_name || msg.recipient_type || "Recipients"}`)
        : msg.sender_name;
      const effectiveSenderRole = isAdminRoot
        ? (latestNonAdminReply ? latestNonAdminReply.sender_role : "admin")
        : msg.sender_role;
      const effectiveSenderAvatar = isAdminRoot
        ? (latestNonAdminReply ? (latestNonAdminReply.sender_avatar || null) : msg.sender_avatar)
        : msg.sender_avatar;

      let parsedAttachments: any[] = [];
      if (msg.attachments_json) {
        try {
          parsedAttachments = typeof msg.attachments_json === "string" ? JSON.parse(msg.attachments_json) : msg.attachments_json;
        } catch {
          parsedAttachments = [];
        }
      }

      formattedInternals.push({
        id: msg.id,
        isInternal: true,
        sender_id: msg.sender_id,
        sender_name: effectiveSenderName,
        sender_role: effectiveSenderRole,
        sender_email: msg.sender_email || `${msg.sender_id}@academy.local`,
        sender_avatar: effectiveSenderAvatar,
        root_sender_name: msg.sender_name,
        root_sender_role: msg.sender_role,
        recipient_type: msg.recipient_type,
        recipient_name: msg.recipient_name,
        subject: msg.subject,
        message: msg.content,
        attachments: parsedAttachments,
        is_read: conversationIsRead,
        conversation_status: (msg.conversation_status || "open").toLowerCase() === "closed" ? "closed" : "open",
        closed_at: msg.closed_at || null,
        closed_by: msg.closed_by || null,
        reply_text: lastReply ? lastReply.content : null,
        replied_at: lastReply ? lastReply.created_at : null,
        replied_by: lastReply ? lastReply.sender_id : null,
        replies: replies.map((rep: any) => ({
          id: rep.id,
          sender_id: rep.sender_id,
          sender_name: rep.sender_name,
          sender_role: rep.sender_role,
          sender_avatar: rep.sender_avatar,
          content: rep.content,
          created_at: rep.created_at
        })),
        created_at: msg.created_at
      });
    }

    // Merge and sort newest activity first
    const allMessages = [...formattedContacts, ...formattedInternals].sort((a, b) => {
      const timeA = new Date(a.replied_at || a.created_at).getTime();
      const timeB = new Date(b.replied_at || b.created_at).getTime();
      return timeB - timeA;
    });

    return res.json({ success: true, data: allMessages });
  } catch (err: any) {
    console.error("[Get Messages Error]:", err);
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// -------------------------------------------------------------
// POST /api/admin/messages/send (Authoritative MySQL Send)
// -------------------------------------------------------------
router.post("/messages/send", async (req: Request, res: Response) => {
  try {
    const adminId = req.user!.id;
    const adminName = req.user!.name || "Administrator";
    const {
      recipientType,
      targetUserId,
      targetUserIds,
      courseId,
      seasonId,
      subject,
      content,
      attachments
    } = req.body;

    if (!subject || !subject.trim() || !content || !content.trim()) {
      return res.status(400).json({ success: false, error: { code: "VALIDATION_ERROR", message: "Subject and message content are required." } });
    }

    let recipientUserIds: string[] = [];
    let recipientLabel = "";

    if (recipientType === "Individual") {
      if (!targetUserId) {
        return res.status(400).json({ success: false, error: { code: "MISSING_RECIPIENT", message: "Please select a recipient user." } });
      }
      recipientUserIds = [targetUserId];
      const [u]: [any[], any] = await query("SELECT name FROM users WHERE id = ?", [targetUserId]);
      recipientLabel = u.length > 0 ? u[0].name : targetUserId;
    } else if (recipientType === "Multiple") {
      if (!Array.isArray(targetUserIds) || targetUserIds.length === 0) {
        return res.status(400).json({ success: false, error: { code: "MISSING_RECIPIENT", message: "Please select at least one recipient." } });
      }
      recipientUserIds = targetUserIds;
      recipientLabel = `${targetUserIds.length} Recipients`;
    } else if (recipientType === "AllStudents") {
      const [students]: [any[], any] = await query("SELECT id FROM users WHERE role_id = 3 AND deleted_at IS NULL");
      recipientUserIds = students.map((s: any) => s.id);
      recipientLabel = "All Students";
    } else if (recipientType === "AllTeachers") {
      const [teachers]: [any[], any] = await query("SELECT id FROM users WHERE role_id = 2 AND deleted_at IS NULL");
      recipientUserIds = teachers.map((t: any) => t.id);
      recipientLabel = "All Teachers";
    } else if (recipientType === "AllAdmins") {
      const [admins]: [any[], any] = await query("SELECT id FROM users WHERE role_id = 1 AND deleted_at IS NULL");
      recipientUserIds = admins.map((a: any) => a.id);
      recipientLabel = "All Administrators";
    } else if (recipientType === "Course") {
      if (!courseId) {
        return res.status(400).json({ success: false, error: { code: "MISSING_COURSE", message: "Please select a course." } });
      }
      const [enrolled]: [any[], any] = await query("SELECT DISTINCT student_id as user_id FROM enrollments WHERE course_id = ?", [courseId]);
      recipientUserIds = enrolled.map((e: any) => e.user_id);
      const [c]: [any[], any] = await query("SELECT title FROM courses WHERE id = ?", [courseId]);
      recipientLabel = c.length > 0 ? `Course: ${c[0].title}` : `Course ${courseId}`;
    } else if (recipientType === "Season") {
      if (!seasonId) {
        return res.status(400).json({ success: false, error: { code: "MISSING_SEASON", message: "Please select a course season." } });
      }
      const [enrolled]: [any[], any] = await query("SELECT DISTINCT student_id as user_id FROM enrollments WHERE season_id = ?", [seasonId]);
      recipientUserIds = enrolled.map((e: any) => e.user_id);
      const [s]: [any[], any] = await query("SELECT name FROM course_seasons WHERE id = ?", [seasonId]);
      recipientLabel = s.length > 0 ? `Season: ${s[0].name}` : `Season ${seasonId}`;
    } else {
      recipientLabel = "General Broadcast";
    }

    const messageId = `msg_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`;
    const attachmentsJson = attachments && Array.isArray(attachments) && attachments.length > 0 ? JSON.stringify(attachments) : null;

    // 1. Insert central internal message record
    await query(`
      INSERT INTO internal_messages (id, sender_id, sender_name, sender_role, recipient_type, recipient_id, recipient_name, subject, content, attachments_json)
      VALUES (?, ?, ?, 'admin', ?, ?, ?, ?, ?, ?)
    `, [messageId, adminId, adminName, recipientType, targetUserId || null, recipientLabel, subject.trim(), content.trim(), attachmentsJson]);

    // 2. Insert recipient delivery records & system notifications
    for (const rId of recipientUserIds) {
      await query(`
        INSERT INTO internal_message_recipients (message_id, recipient_id, is_read)
        VALUES (?, ?, 0)
      `, [messageId, rId]);

      await query(`
        INSERT INTO notifications (user_id, type, title, message)
        VALUES (?, 'system', ?, ?)
      `, [rId, subject.trim(), content.trim().length > 120 ? content.trim().substring(0, 117) + "..." : content.trim()]);
    }

    // 3. Log administrative audit trail
    await query(`
      INSERT INTO activity_logs (user_id, action, details)
      VALUES (?, 'SendMessage', ?)
    `, [adminId, `Sent message "${subject}" to ${recipientLabel} (${recipientUserIds.length} recipients)`]);

    return res.json({
      success: true,
      data: {
        id: messageId,
        subject: subject.trim(),
        recipientLabel,
        recipientCount: recipientUserIds.length,
        createdAt: new Date().toISOString()
      }
    });
  } catch (err: any) {
    console.error("[Send Message Error]:", err);
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// -------------------------------------------------------------
// GET /api/admin/messages/sent (Authoritative MySQL Sent Messages)
// -------------------------------------------------------------
router.get("/messages/sent", async (req: Request, res: Response) => {
  try {
    const adminId = req.user!.id;
    const [rows]: [any[], any] = await query(`
      SELECT 
        m.id,
        m.subject,
        m.content,
        m.recipient_type,
        m.recipient_id,
        m.recipient_name,
        m.attachments_json,
        m.created_at,
        COUNT(r.id) as delivered,
        SUM(CASE WHEN r.is_read = 1 THEN 1 ELSE 0 END) as read_count
      FROM internal_messages m
      LEFT JOIN internal_message_recipients r ON m.id = r.message_id
      WHERE m.sender_id = ?
      GROUP BY m.id
      ORDER BY m.created_at DESC
      LIMIT 100
    `, [adminId]);

    const formatted = rows.map((r: any) => ({
      id: r.id,
      recipients: [r.recipient_name || r.recipient_type],
      recipientRole: r.recipient_name || r.recipient_type,
      subject: r.subject,
      content: r.content,
      timestamp: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
      attachments: r.attachments_json ? JSON.parse(r.attachments_json) : undefined,
      deliveryStats: {
        delivered: Number(r.delivered || 0),
        read: Number(r.read_count || 0),
        unread: Math.max(0, Number(r.delivered || 0) - Number(r.read_count || 0))
      },
      isRead: false
    }));

    return res.json({ success: true, data: formatted });
  } catch (err: any) {
    console.error("[Get Sent Messages Error]:", err);
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// -------------------------------------------------------------
// PATCH /api/admin/messages/:id/read (Mark conversation read or unread for Admin only)
// -------------------------------------------------------------
router.patch("/messages/:id/read", async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const adminId = req.user!.id;
    const markRead = req.body?.isRead === undefined ? true : Boolean(req.body.isRead);

    // If numeric ID, update contact_messages
    if (!isNaN(Number(id))) {
      await query("UPDATE contact_messages SET is_read = ? WHERE id = ?", [markRead ? 1 : 0, id]);
    } else {
      const [msgRows]: [any[], any] = await query(
        "SELECT id, reply_to_id, sender_id, sender_role FROM internal_messages WHERE id = ?",
        [id]
      );
      if (msgRows.length === 0) {
        return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Message not found." } });
      }

      const rootId = msgRows[0].reply_to_id || msgRows[0].id;
      const [threadMsgs]: [any[], any] = await query(
        "SELECT id, sender_id, sender_role FROM internal_messages WHERE id = ? OR reply_to_id = ? ORDER BY created_at ASC",
        [rootId, rootId]
      );

      if (markRead) {
        for (const m of threadMsgs || []) {
          const [existingRecs]: [any[], any] = await query(
            "SELECT id FROM internal_message_recipients WHERE message_id = ? AND (recipient_id = ? OR recipient_id = 'admin-1' OR recipient_id = 'all-admins')",
            [m.id, adminId]
          );
          if (existingRecs.length > 0) {
            await query(
              "UPDATE internal_message_recipients SET is_read = 1, read_at = NOW() WHERE message_id = ? AND (recipient_id = ? OR recipient_id = 'admin-1' OR recipient_id = 'all-admins')",
              [m.id, adminId]
            );
          } else if (!isAdminMessageSender(m.sender_id, m.sender_role, adminId)) {
            await query(
              "INSERT INTO internal_message_recipients (message_id, recipient_id, is_read, read_at) VALUES (?, ?, 1, NOW())",
              [m.id, adminId]
            );
          }
        }
      } else {
        // Mark the latest incoming message in this thread as unread for admin
        const incomingMsgs = (threadMsgs || []).filter((m: any) => !isAdminMessageSender(m.sender_id, m.sender_role, adminId));
        const targetIncoming = incomingMsgs.length > 0 ? incomingMsgs[incomingMsgs.length - 1] : null;
        if (targetIncoming) {
          const [existingRecs]: [any[], any] = await query(
            "SELECT id FROM internal_message_recipients WHERE message_id = ? AND (recipient_id = ? OR recipient_id = 'admin-1' OR recipient_id = 'all-admins')",
            [targetIncoming.id, adminId]
          );
          if (existingRecs.length > 0) {
            await query(
              "UPDATE internal_message_recipients SET is_read = 0, read_at = NULL WHERE message_id = ? AND (recipient_id = ? OR recipient_id = 'admin-1' OR recipient_id = 'all-admins')",
              [targetIncoming.id, adminId]
            );
          } else {
            await query(
              "INSERT INTO internal_message_recipients (message_id, recipient_id, is_read) VALUES (?, ?, 0)",
              [targetIncoming.id, adminId]
            );
          }
        }
      }
    }

    const counts = await computeAdminUnreadCounts(adminId);
    return res.json({
      success: true,
      message: markRead ? "Conversation marked as read." : "Conversation marked as unread.",
      unreadCount: counts.total,
      contactCount: counts.contactCount,
      internalCount: counts.internalCount
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// -------------------------------------------------------------
// PATCH /api/admin/messages/:id/status (Admin Close / Reopen Conversation)
// -------------------------------------------------------------
router.patch("/messages/:id/status", async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const adminId = req.user!.id;
    const requestedStatus = String(req.body?.status || "").toLowerCase();

    if (requestedStatus !== "open" && requestedStatus !== "closed") {
      return res.status(400).json({
        success: false,
        error: { code: "INVALID_STATUS", message: "Conversation status must be either 'open' or 'closed'." }
      });
    }

    const isClosed = requestedStatus === "closed";

    if (!isNaN(Number(id))) {
      const [existing]: [any[], any] = await query("SELECT id FROM contact_messages WHERE id = ?", [id]);
      if (existing.length === 0) {
        return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Contact inquiry not found." } });
      }
      if (isClosed) {
        await query(
          "UPDATE contact_messages SET conversation_status = 'closed', closed_at = NOW(), closed_by = ? WHERE id = ?",
          [adminId, id]
        );
      } else {
        await query(
          "UPDATE contact_messages SET conversation_status = 'open', closed_at = NULL, closed_by = NULL WHERE id = ?",
          [id]
        );
      }
    } else {
      const [msgRows]: [any[], any] = await query("SELECT id, reply_to_id, subject FROM internal_messages WHERE id = ?", [id]);
      if (msgRows.length === 0) {
        return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Conversation not found." } });
      }
      const rootId = msgRows[0].reply_to_id || msgRows[0].id;
      if (isClosed) {
        await query(
          "UPDATE internal_messages SET conversation_status = 'closed', closed_at = NOW(), closed_by = ? WHERE id = ?",
          [adminId, rootId]
        );
      } else {
        await query(
          "UPDATE internal_messages SET conversation_status = 'open', closed_at = NULL, closed_by = NULL WHERE id = ?",
          [rootId]
        );
      }

      await query("INSERT INTO activity_logs (user_id, action, details) VALUES (?, ?, ?)", [
        adminId,
        isClosed ? "CloseConversation" : "ReopenConversation",
        `${isClosed ? "Closed" : "Reopened"} conversation ${rootId} ("${msgRows[0].subject || ""}")`
      ]).catch(() => {});
    }

    return res.json({
      success: true,
      data: {
        id,
        status: requestedStatus,
        closedAt: isClosed ? new Date().toISOString() : null,
        closedBy: isClosed ? adminId : null
      },
      message: isClosed
        ? "Conversation closed. Students and teachers can no longer reply to this thread."
        : "Conversation reopened. Replies are now enabled."
    });
  } catch (err: any) {
    console.error("[Update Conversation Status Error]:", err);
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// -------------------------------------------------------------
// GET /api/admin/messages/unread-count (Authoritative Unread Conversations Count)
// -------------------------------------------------------------
router.get("/messages/unread-count", async (req: Request, res: Response) => {
  try {
    const adminId = req.user!.id;
    const counts = await computeAdminUnreadCounts(adminId);
    return res.json({
      success: true,
      count: counts.total,
      contactCount: counts.contactCount,
      internalCount: counts.internalCount
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, count: 0 });
  }
});

// -------------------------------------------------------------
// POST /api/admin/messages/:id/reply (Reply to Contact or Internal Message)
// -------------------------------------------------------------
router.post("/messages/:id/reply", async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { replyText } = req.body;
    const adminId = req.user!.id;
    const adminName = req.user!.name || "Administrator";

    if (!replyText || !String(replyText).trim()) {
      return res.status(400).json({ success: false, error: { code: "REPLY_EMPTY", message: "Reply text is required." } });
    }

    const cleanReply = String(replyText).trim();

    if (!isNaN(Number(id))) {
      await query(`
        UPDATE contact_messages
        SET reply_text = ?, replied_at = NOW(), replied_by = ?, is_read = 1
        WHERE id = ?
      `, [cleanReply, adminId, id]);
    } else {
      const [parentRows]: [any[], any] = await query("SELECT * FROM internal_messages WHERE id = ?", [id]);
      if (parentRows.length === 0) {
        return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Conversation not found." } });
      }

      let root = parentRows[0];
      if (root.reply_to_id) {
        const [rRows]: [any[], any] = await query("SELECT * FROM internal_messages WHERE id = ?", [root.reply_to_id]);
        if (rRows.length > 0) root = rRows[0];
      }

      // Resolve non-admin recipient for thread replies (handles both incoming threads and admin-initiated threads)
      let targetUserId = root.sender_id;
      let targetName = root.sender_name || "User";
      if (isAdminMessageSender(root.sender_id, root.sender_role, adminId)) {
        if (root.recipient_id && !isAdminMessageSender(root.recipient_id, null, adminId)) {
          targetUserId = root.recipient_id;
          targetName = root.recipient_name || "Recipient";
        } else {
          const [otherReply]: [any[], any] = await query(
            "SELECT sender_id, sender_name FROM internal_messages WHERE reply_to_id = ? AND sender_role != 'admin' ORDER BY created_at DESC LIMIT 1",
            [root.id]
          );
          if (otherReply.length > 0) {
            targetUserId = otherReply[0].sender_id;
            targetName = otherReply[0].sender_name;
          } else {
            const [recRows]: [any[], any] = await query(
              "SELECT recipient_id FROM internal_message_recipients WHERE message_id = ? AND recipient_id != ? AND recipient_id != 'admin-1' LIMIT 1",
              [root.id, adminId]
            );
            if (recRows.length > 0) {
              targetUserId = recRows[0].recipient_id;
              targetName = root.recipient_name || "Recipient";
            }
          }
        }
      }

      const replyId = `rep_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`;

      await query(`
        INSERT INTO internal_messages (id, reply_to_id, sender_id, sender_name, sender_role, recipient_type, recipient_id, recipient_name, subject, content)
        VALUES (?, ?, ?, ?, 'admin', 'Individual', ?, ?, ?, ?)
      `, [replyId, root.id, adminId, adminName, targetUserId, targetName, `Re: ${root.subject}`, cleanReply]);

      if (targetUserId && !isAdminMessageSender(targetUserId, null, adminId)) {
        await query(`
          INSERT INTO internal_message_recipients (message_id, recipient_id, is_read)
          VALUES (?, ?, 0)
        `, [replyId, targetUserId]);

        await query(`
          INSERT INTO notifications (user_id, type, title, message)
          VALUES (?, 'system', ?, ?)
        `, [targetUserId, `Reply: ${root.subject}`, cleanReply.substring(0, 100)]).catch(() => {});
      }

      // Mark thread incoming messages read for admin on reply
      const [threadMsgs]: [any[], any] = await query(
        "SELECT id, sender_id, sender_role FROM internal_messages WHERE id = ? OR reply_to_id = ?",
        [root.id, root.id]
      );
      for (const m of threadMsgs || []) {
        if (!isAdminMessageSender(m.sender_id, m.sender_role, adminId)) {
          const [rec]: [any[], any] = await query(
            "SELECT id FROM internal_message_recipients WHERE message_id = ? AND (recipient_id = ? OR recipient_id = 'admin-1' OR recipient_id = 'all-admins')",
            [m.id, adminId]
          );
          if (rec.length > 0) {
            await query(
              "UPDATE internal_message_recipients SET is_read = 1, read_at = NOW() WHERE message_id = ? AND (recipient_id = ? OR recipient_id = 'admin-1' OR recipient_id = 'all-admins')",
              [m.id, adminId]
            );
          } else {
            await query(
              "INSERT INTO internal_message_recipients (message_id, recipient_id, is_read, read_at) VALUES (?, ?, 1, NOW())",
              [m.id, adminId]
            );
          }
        }
      }
    }

    const counts = await computeAdminUnreadCounts(adminId);
    return res.json({ success: true, message: "Reply saved and dispatched.", unreadCount: counts.total });
  } catch (err: any) {
    console.error("[Reply Message Error]:", err);
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// -------------------------------------------------------------
// DELETE /api/admin/messages/:id (Delete Message Thread from Database)
// -------------------------------------------------------------
router.delete("/messages/:id", async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    if (!isNaN(Number(id))) {
      await query("DELETE FROM contact_messages WHERE id = ?", [id]);
    } else {
      await query("DELETE FROM internal_message_recipients WHERE message_id = ?", [id]);
      await query("DELETE FROM internal_messages WHERE id = ? OR reply_to_id = ?", [id, id]);
    }
    return res.json({ success: true, message: "Message deleted from database permanently." });
  } catch (err: any) {
    console.error("[Delete Message Error]:", err);
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// -------------------------------------------------------------
// GET /api/admin/activity-logs
// -------------------------------------------------------------
router.get("/activity-logs", async (req: Request, res: Response) => {
  try {
    const [rows]: [any[], any] = await query(`
      SELECT a.*, u.name as user_name, u.email as user_email
      FROM activity_logs a
      LEFT JOIN users u ON a.user_id = u.id
      ORDER BY a.created_at DESC
      LIMIT 100
    `);
    return res.json({ success: true, data: rows });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// -------------------------------------------------------------
// GET /api/admin/login-history
// -------------------------------------------------------------
router.get("/login-history", async (req: Request, res: Response) => {
  try {
    const [rows]: [any[], any] = await query(`
      SELECT l.*, u.name as user_name, u.email as user_email
      FROM login_history l
      LEFT JOIN users u ON l.user_id = u.id
      ORDER BY l.attempt_time DESC
      LIMIT 100
    `);
    return res.json({ success: true, data: rows });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// -------------------------------------------------------------
// GET /api/admin/enrollments
// -------------------------------------------------------------
router.get("/enrollments", async (req: Request, res: Response) => {
  try {
    const [rows]: [any[], any] = await query(`
      SELECT e.id, e.student_id as studentId, u.name as studentName,
             u.email as studentEmail, u.phone as studentPhone, u.phone as student_phone,
             e.course_id as courseId, c.title as courseTitle,
             e.season_id as seasonId, COALESCE(cs.name, 'Core Cohort') as seasonName,
             e.joined_date as enrollmentDate, e.joined_date as joinedDate,
             COALESCE(e.progress, 0) as progress,
             COALESCE(e.avg_grade, 0) as avgGrade,
             COALESCE(e.payment_status, 'Paid') as paymentStatus,
             e.status as status,
             e.status as courseStatus,
             e.notes as notes,
             e.rejection_reason as rejectionReason,
             e.reviewed_by as reviewedBy,
             e.reviewed_at as reviewedAt
      FROM enrollments e
      INNER JOIN users u ON e.student_id = u.id
      INNER JOIN courses c ON e.course_id = c.id
      LEFT JOIN course_seasons cs ON e.season_id = cs.id
      WHERE u.deleted_at IS NULL AND c.deleted_at IS NULL
      ORDER BY CASE WHEN e.status = 'Pending' THEN 0 ELSE 1 END, e.joined_date DESC, e.id DESC
    `);
    const formatted = rows.map((r: any) => ({
      ...r,
      enrollmentDate: r.enrollmentDate
        ? (r.enrollmentDate instanceof Date ? r.enrollmentDate.toISOString().split("T")[0] : String(r.enrollmentDate).split("T")[0])
        : "",
      joinedDate: r.joinedDate
        ? (r.joinedDate instanceof Date ? r.joinedDate.toISOString().split("T")[0] : String(r.joinedDate).split("T")[0])
        : ""
    }));
    return res.json({ success: true, data: formatted });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// -------------------------------------------------------------
// PATCH /api/admin/enrollments/:id/approve (Approve Pending student enrollment request)
// -------------------------------------------------------------
router.patch("/enrollments/:id/approve", async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const adminId = req.user!.id;

    const [existing]: [any[], any] = await query(
      `SELECT e.*, u.name as student_name, u.email as student_email, c.title as course_title
       FROM enrollments e
       INNER JOIN users u ON e.student_id = u.id
       INNER JOIN courses c ON e.course_id = c.id
       WHERE e.id = ? LIMIT 1`,
      [id]
    );
    if (existing.length === 0) {
      return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Enrollment request not found." } });
    }

    const row = existing[0];
    if (row.status === "Active") {
      await query(`
        UPDATE courses
        SET students_count = (
          SELECT COUNT(*) FROM enrollments e INNER JOIN users u ON e.student_id = u.id
          WHERE e.course_id = ? AND e.status IN ('Active', 'Completed') AND u.deleted_at IS NULL
        )
        WHERE id = ?
      `, [row.course_id, row.course_id]);

      return res.json({
        success: true,
        alreadyApproved: true,
        data: {
          id: row.id,
          studentId: row.student_id,
          courseId: row.course_id,
          status: "Active",
          courseStatus: "Active"
        },
        message: "Student enrollment is already approved."
      });
    }

    await query(
      `UPDATE enrollments
       SET status = 'Active', rejection_reason = NULL, reviewed_by = ?, reviewed_at = NOW()
       WHERE id = ?`,
      [adminId, id]
    );

    // Ensure user has Student role if currently basic User
    await query("UPDATE users SET role_id = 3 WHERE id = ? AND role_id = 4", [row.student_id]);

    // Recalculate approved enrolled count on course
    await query(`
      UPDATE courses
      SET students_count = (
        SELECT COUNT(*) FROM enrollments e INNER JOIN users u ON e.student_id = u.id
        WHERE e.course_id = ? AND e.status IN ('Active', 'Completed') AND u.deleted_at IS NULL
      )
      WHERE id = ?
    `, [row.course_id, row.course_id]);

    // Audit log
    await query(
      "INSERT INTO activity_logs (user_id, action, details) VALUES (?, 'ApproveEnrollment', ?)",
      [adminId, `Approved enrollment #${id} for ${row.student_name} (${row.student_email}) in "${row.course_title}"`]
    ).catch(() => {});

    // Notify student
    await query(
      `INSERT INTO notifications (user_id, recipient_id, type, title, message, link, is_read, read_status)
       VALUES (?, ?, 'EnrollmentApproved', ?, ?, '#dashboard', 0, 0)`,
      [
        row.student_id,
        row.student_id,
        `Enrollment Approved: ${row.course_title}`,
        `Congratulations! Your enrollment request for ${row.course_title} has been approved. You now have full access to the course.`
      ]
    ).catch(() => {});

    return res.json({
      success: true,
      data: {
        id: row.id,
        studentId: row.student_id,
        courseId: row.course_id,
        status: "Active",
        courseStatus: "Active"
      },
      message: "Student enrollment approved."
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// -------------------------------------------------------------
// PATCH /api/admin/enrollments/:id/reject (Reject Pending student enrollment request)
// -------------------------------------------------------------
router.patch("/enrollments/:id/reject", async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const adminId = req.user!.id;
    const reason = req.body?.reason || req.body?.rejectionReason || "";
    const cleanReason = String(reason).trim() || null;

    const [existing]: [any[], any] = await query(
      `SELECT e.*, u.name as student_name, u.email as student_email, c.title as course_title
       FROM enrollments e
       INNER JOIN users u ON e.student_id = u.id
       INNER JOIN courses c ON e.course_id = c.id
       WHERE e.id = ? LIMIT 1`,
      [id]
    );
    if (existing.length === 0) {
      return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Enrollment request not found." } });
    }

    const row = existing[0];
    if (row.status === "Rejected" && (row.rejection_reason || null) === cleanReason) {
      return res.json({
        success: true,
        alreadyRejected: true,
        data: {
          id: row.id,
          studentId: row.student_id,
          courseId: row.course_id,
          status: "Rejected",
          courseStatus: "Rejected",
          rejectionReason: cleanReason
        },
        message: "Student enrollment request is already rejected."
      });
    }

    await query(
      `UPDATE enrollments
       SET status = 'Rejected', rejection_reason = ?, reviewed_by = ?, reviewed_at = NOW()
       WHERE id = ?`,
      [cleanReason, adminId, id]
    );

    // Recalculate approved enrolled count on course
    await query(`
      UPDATE courses
      SET students_count = (
        SELECT COUNT(*) FROM enrollments e INNER JOIN users u ON e.student_id = u.id
        WHERE e.course_id = ? AND e.status IN ('Active', 'Completed') AND u.deleted_at IS NULL
      )
      WHERE id = ?
    `, [row.course_id, row.course_id]);

    // Audit log
    await query(
      "INSERT INTO activity_logs (user_id, action, details) VALUES (?, 'RejectEnrollment', ?)",
      [adminId, `Rejected enrollment #${id} for ${row.student_name} (${row.student_email}) in "${row.course_title}"${cleanReason ? ` — Reason: ${cleanReason}` : ""}`]
    ).catch(() => {});

    // Notify student
    await query(
      `INSERT INTO notifications (user_id, recipient_id, type, title, message, link, is_read, read_status)
       VALUES (?, ?, 'EnrollmentRejected', ?, ?, '#dashboard', 0, 0)`,
      [
        row.student_id,
        row.student_id,
        `Enrollment Request Update: ${row.course_title}`,
        `Your enrollment request for ${row.course_title} was declined.${cleanReason ? ` Reason: ${cleanReason}` : ""}`
      ]
    ).catch(() => {});

    return res.json({
      success: true,
      data: {
        id: row.id,
        studentId: row.student_id,
        courseId: row.course_id,
        status: "Rejected",
        courseStatus: "Rejected",
        rejectionReason: cleanReason
      },
      message: "Student enrollment request rejected."
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// -------------------------------------------------------------
// PUT /api/admin/enrollments/:id (Update enrollment status, progress, or final grade)
// -------------------------------------------------------------
router.put("/enrollments/:id", async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { status, progress, avgGrade, rejectionReason } = req.body;

    const [existing]: [any[], any] = await query("SELECT * FROM enrollments WHERE id = ?", [id]);
    if (existing.length === 0) {
      return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Enrollment not found." } });
    }

    const row = existing[0];
    const nextStatus = status !== undefined ? String(status) : row.status;
    const allowedStatuses = ["Active", "Pending", "Completed", "Dropped", "Inactive", "Rejected"];
    const normalizedStatus = nextStatus === "Enrolled" ? "Active" : nextStatus;
    if (!allowedStatuses.includes(normalizedStatus)) {
      return res.status(400).json({ success: false, error: { code: "INVALID_STATUS", message: "Invalid enrollment status." } });
    }

    const nextProgress = progress !== undefined ? Math.max(0, Math.min(100, Number(progress) || 0)) : (normalizedStatus === "Completed" ? 100 : Number(row.progress || 0));
    const nextGrade = avgGrade !== undefined ? Math.max(0, Math.min(100, Number(avgGrade) || 0)) : Number(row.avg_grade || 0);
    const nextReason = normalizedStatus === "Rejected"
      ? (rejectionReason !== undefined ? String(rejectionReason).trim() || null : row.rejection_reason)
      : (normalizedStatus === "Active" ? null : row.rejection_reason);

    await query(
      `UPDATE enrollments
       SET status = ?, progress = ?, avg_grade = ?, rejection_reason = ?, reviewed_by = ?, reviewed_at = NOW()
       WHERE id = ?`,
      [normalizedStatus, nextProgress, nextGrade, nextReason, req.user!.id, id]
    );

    await query(`
      UPDATE courses
      SET students_count = (
        SELECT COUNT(*) FROM enrollments e INNER JOIN users u ON e.student_id = u.id
        WHERE e.course_id = ? AND e.status IN ('Active', 'Completed') AND u.deleted_at IS NULL
      )
      WHERE id = ?
    `, [row.course_id, row.course_id]);

    return res.json({
      success: true,
      data: {
        id: Number(id),
        status: normalizedStatus,
        courseStatus: normalizedStatus,
        progress: nextProgress,
        avgGrade: nextGrade,
        rejectionReason: nextReason
      },
      message: "Enrollment record updated."
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// -------------------------------------------------------------
// GET /api/admin/sessions/:id/join (Server-validated scheduled window join for Admin)
// -------------------------------------------------------------
router.get("/sessions/:id/join", async (req: Request, res: Response) => {
  try {
    const sessionId = req.params.id;
    const [rows]: [any[], any] = await query(
      "SELECT * FROM sessions WHERE id = ? AND deleted_at IS NULL LIMIT 1",
      [sessionId]
    );
    if (rows.length === 0) {
      return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Class session not found." } });
    }
    const sess = rows[0];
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
// GET /api/admin/certificates
// -------------------------------------------------------------
router.get("/certificates", async (req: Request, res: Response) => {
  try {
    const [rows]: [any[], any] = await query(`
      SELECT cert.id, cert.student_id as studentId, u.name as studentName, u.email as studentEmail,
             cert.course_id as courseId, c.title as courseTitle,
             COALESCE(cert.final_grade, e.avg_grade) as finalGrade,
             COALESCE(e.status, 'Completed') as completionStatus,
             cert.gpa, cert.status, cert.issue_date as issueDate,
             cert.certificate_number as certificateNumber,
             COALESCE(cert.verification_token, cert.certificate_number) as verificationCode
      FROM certificates cert
      INNER JOIN users u ON cert.student_id = u.id
      INNER JOIN courses c ON cert.course_id = c.id
      LEFT JOIN enrollments e ON e.student_id = cert.student_id AND e.course_id = cert.course_id
      WHERE u.deleted_at IS NULL AND c.deleted_at IS NULL
      ORDER BY cert.created_at DESC
    `);

    const formatted = (rows || []).map((r: any) => ({
      id: r.id,
      studentId: r.studentId,
      studentName: r.studentName,
      studentEmail: r.studentEmail || "",
      courseId: r.courseId,
      courseTitle: r.courseTitle,
      finalGrade: r.finalGrade !== null && r.finalGrade !== undefined ? Number(r.finalGrade) : null,
      completionStatus: r.completionStatus || "Completed",
      gpa: r.gpa !== null && r.gpa !== undefined ? String(r.gpa) : null,
      status: r.status || "Draft",
      issueDate: r.issueDate ? (r.issueDate instanceof Date ? r.issueDate.toISOString().split("T")[0] : String(r.issueDate).split("T")[0]) : "",
      certificateNumber: r.certificateNumber || "",
      verificationCode: r.verificationCode || r.certificateNumber || ""
    }));

    return res.json({ success: true, data: formatted });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// -------------------------------------------------------------
// GET /api/admin/certificates/eligible
// Returns students who:
//   1. Are enrolled in the course
//   2. Have completed the course (enrollments.status = 'Completed')
//   3. Have a final course grade strictly greater than 75 (enrollments.avg_grade > 75)
// -------------------------------------------------------------
router.get("/certificates/eligible", async (req: Request, res: Response) => {
  try {
    const [rows]: [any[], any] = await query(`
      SELECT e.id as enrollmentId,
             e.student_id as studentId,
             u.name as studentName,
             u.email as studentEmail,
             e.course_id as courseId,
             c.title as courseTitle,
             c.code as courseCode,
             e.avg_grade as finalGrade,
             e.status as completionStatus,
             e.progress as progress,
             cert.id as certificateId,
             cert.status as certificateStatus,
             cert.certificate_number as certificateNumber,
             COALESCE(cert.verification_token, cert.certificate_number) as verificationCode,
             cert.issue_date as issueDate
      FROM enrollments e
      INNER JOIN users u ON e.student_id = u.id
      INNER JOIN courses c ON e.course_id = c.id
      LEFT JOIN course_final_evaluations cfe ON cfe.student_id = e.student_id AND cfe.course_id = e.course_id
      LEFT JOIN certificates cert ON cert.student_id = e.student_id AND cert.course_id = e.course_id
      WHERE u.deleted_at IS NULL
        AND c.deleted_at IS NULL
        AND e.status = 'Completed'
        AND LOWER(COALESCE(cfe.status, '')) != 'failed'
        AND e.avg_grade > 75
      ORDER BY e.avg_grade DESC, u.name ASC
    `);

    const formatted = (rows || []).map((r: any) => ({
      enrollmentId: r.enrollmentId,
      studentId: r.studentId,
      studentName: r.studentName,
      studentEmail: r.studentEmail || "",
      courseId: r.courseId,
      courseTitle: r.courseTitle,
      courseCode: r.courseCode || "",
      finalGrade: Number(r.finalGrade),
      completionStatus: r.completionStatus,
      progress: Number(r.progress ?? 100),
      certificateId: r.certificateId || null,
      certificateStatus: r.certificateId ? (r.certificateStatus || "Draft") : "Not Issued",
      certificateNumber: r.certificateNumber || null,
      verificationCode: r.verificationCode || null,
      issueDate: r.issueDate ? (r.issueDate instanceof Date ? r.issueDate.toISOString().split("T")[0] : String(r.issueDate).split("T")[0]) : null
    }));

    return res.json({ success: true, data: formatted });
  } catch (err: any) {
    console.error("[Get Eligible Certificate Candidates Error]:", err);
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// -------------------------------------------------------------
// POST /api/admin/certificates/issue
// Issues a certificate for an eligible student and course
// -------------------------------------------------------------
router.post("/certificates/issue", async (req: Request, res: Response) => {
  try {
    const { studentId, courseId } = req.body;
    if (!studentId || !courseId) {
      return res.status(400).json({
        success: false,
        error: { code: "MISSING_FIELDS", message: "Student ID and Course ID are required." }
      });
    }

    const [enrollRows]: [any[], any] = await query(`
      SELECT e.id, e.student_id, e.course_id, e.status, e.avg_grade,
             cfe.status as evaluation_status,
             u.name as student_name, u.email as student_email,
             c.title as course_title
      FROM enrollments e
      INNER JOIN users u ON e.student_id = u.id
      INNER JOIN courses c ON e.course_id = c.id
      LEFT JOIN course_final_evaluations cfe ON cfe.student_id = e.student_id AND cfe.course_id = e.course_id
      WHERE e.student_id = ? AND e.course_id = ? AND u.deleted_at IS NULL AND c.deleted_at IS NULL
      LIMIT 1
    `, [studentId, courseId]);

    if (enrollRows.length === 0) {
      return res.status(404).json({
        success: false,
        error: { code: "ENROLLMENT_NOT_FOUND", message: "Student is not enrolled in the specified course." }
      });
    }

    const enrollment = enrollRows[0];
    if (
      String(enrollment.status || "").toLowerCase() === "failed" ||
      String(enrollment.evaluation_status || "").toLowerCase() === "failed"
    ) {
      return res.status(400).json({
        success: false,
        error: {
          code: "STUDENT_FAILED",
          message: "امکان صدور گواهینامه برای دانشجوی مردود (Failed) وجود ندارد."
        }
      });
    }
    if (enrollment.status !== "Completed") {
      return res.status(400).json({
        success: false,
        error: { code: "COURSE_NOT_COMPLETED", message: "Student has not completed this course and is not eligible for a certificate." }
      });
    }

    const finalGrade = Number(enrollment.avg_grade || 0);
    if (!(finalGrade > 75)) {
      return res.status(400).json({
        success: false,
        error: { code: "INSUFFICIENT_GRADE", message: "Student's final course grade must be strictly greater than 75 to receive a certificate." }
      });
    }

    // Check for existing certificate to prevent duplicates for the same student and course
    const [existingCertRows]: [any[], any] = await query(
      "SELECT * FROM certificates WHERE student_id = ? AND course_id = ? LIMIT 1",
      [studentId, courseId]
    );

    const todayStr = new Date().toISOString().split("T")[0];
    const gpaVal = Math.min(4.0, Number((finalGrade / 25).toFixed(2)));

    if (existingCertRows.length > 0) {
      const existingCert = existingCertRows[0];
      if (existingCert.status === "Approved") {
        return res.status(409).json({
          success: false,
          error: { code: "DUPLICATE_CERTIFICATE", message: "A certificate has already been issued for this student and course." }
        });
      }

      const certNumber = existingCert.certificate_number || `RZ-${new Date().getFullYear()}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
      const verifToken = existingCert.verification_token || `VRF-${crypto.randomBytes(6).toString("hex").toUpperCase()}`;

      await query(`
        UPDATE certificates
        SET status = 'Approved',
            issue_date = ?,
            certificate_number = ?,
            verification_token = ?,
            final_grade = ?,
            gpa = ?
        WHERE id = ?
      `, [todayStr, certNumber, verifToken, finalGrade, gpaVal, existingCert.id]);

      await query(`
        INSERT INTO notifications (user_id, recipient_id, type, title, message, link)
        VALUES (?, ?, 'Certificate', ?, ?, '#dashboard')
      `, [
        studentId,
        studentId,
        `Certificate Issued: ${enrollment.course_title}`,
        `Congratulations! Your graduation certificate (${certNumber}) for ${enrollment.course_title} has been approved and issued.`
      ]);

      return res.json({
        success: true,
        data: {
          id: existingCert.id,
          studentId,
          studentName: enrollment.student_name,
          studentEmail: enrollment.student_email,
          courseId,
          courseTitle: enrollment.course_title,
          finalGrade,
          completionStatus: "Completed",
          gpa: String(gpaVal),
          status: "Approved",
          issueDate: todayStr,
          certificateNumber: certNumber,
          verificationCode: verifToken
        },
        message: "Certificate approved and issued successfully."
      });
    }

    const newCertId = `cert-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`;
    const certNumber = `RZ-${new Date().getFullYear()}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
    const verifToken = `VRF-${crypto.randomBytes(6).toString("hex").toUpperCase()}`;

    await query(`
      INSERT INTO certificates (
        id, student_id, student_name, course_id, course_title,
        certificate_number, verification_token, final_grade, gpa, issue_date, status
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Approved')
    `, [
      newCertId,
      studentId,
      enrollment.student_name,
      courseId,
      enrollment.course_title,
      certNumber,
      verifToken,
      finalGrade,
      gpaVal,
      todayStr
    ]);

    await query(`
      INSERT INTO notifications (user_id, recipient_id, type, title, message, link)
      VALUES (?, ?, 'Certificate', ?, ?, '#dashboard')
    `, [
      studentId,
      studentId,
      `Certificate Issued: ${enrollment.course_title}`,
      `Congratulations! Your graduation certificate (${certNumber}) for ${enrollment.course_title} has been officially issued.`
    ]);

    return res.status(201).json({
      success: true,
      data: {
        id: newCertId,
        studentId,
        studentName: enrollment.student_name,
        studentEmail: enrollment.student_email,
        courseId,
        courseTitle: enrollment.course_title,
        finalGrade,
        completionStatus: "Completed",
        gpa: String(gpaVal),
        status: "Approved",
        issueDate: todayStr,
        certificateNumber: certNumber,
        verificationCode: verifToken
      },
      message: "Certificate issued and saved to database."
    });
  } catch (err: any) {
    console.error("[Issue Certificate Error]:", err);
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// -------------------------------------------------------------
// PUT /api/admin/certificates/:id/status
// -------------------------------------------------------------
router.put("/certificates/:id/status", async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { status } = req.body;
    const [existing]: [any[], any] = await query("SELECT * FROM certificates WHERE id = ? LIMIT 1", [id]);
    if (existing.length === 0) {
      return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Certificate not found." } });
    }
    const cert = existing[0];
    if (status === "Approved") {
      const [statusCheck]: [any[], any] = await query(`
        SELECT e.status as enrollment_status, cfe.status as evaluation_status
        FROM enrollments e
        LEFT JOIN course_final_evaluations cfe ON cfe.student_id = e.student_id AND cfe.course_id = e.course_id
        WHERE e.student_id = ? AND e.course_id = ?
        LIMIT 1
      `, [cert.student_id, cert.course_id]);
      if (
        statusCheck?.[0] &&
        (String(statusCheck[0].enrollment_status || "").toLowerCase() === "failed" ||
          String(statusCheck[0].evaluation_status || "").toLowerCase() === "failed")
      ) {
        return res.status(400).json({
          success: false,
          error: {
            code: "STUDENT_FAILED",
            message: "امکان تایید یا فعال‌سازی گواهینامه برای دانشجوی مردود (Failed) وجود ندارد."
          }
        });
      }
      const todayStr = new Date().toISOString().split("T")[0];
      const certNumber = cert.certificate_number || `RZ-${new Date().getFullYear()}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
      const verifToken = cert.verification_token || `VRF-${crypto.randomBytes(6).toString("hex").toUpperCase()}`;
      await query(
        "UPDATE certificates SET status = ?, revoked_at = NULL, revoked_by = NULL, revocation_reason = NULL, issue_date = COALESCE(issue_date, ?), certificate_number = ?, verification_token = ? WHERE id = ?",
        [status, todayStr, certNumber, verifToken, id]
      );
    } else {
      await query("UPDATE certificates SET status = ? WHERE id = ?", [status, id]);
    }
    return res.json({ success: true, message: "Certificate status updated." });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// -------------------------------------------------------------
// ADMIN NOTIFICATIONS (Active / Unread / Deleted + Soft Delete & Restore)
// -------------------------------------------------------------

async function getAdminNotificationCounts(adminId: string) {
  const [rows]: [any[], any] = await query(
    `SELECT
       COALESCE(is_read, 0) as is_read,
       COALESCE(read_status, 0) as read_status,
       read_at,
       COALESCE(is_deleted, 0) as is_deleted,
       deleted_at
     FROM notifications
     WHERE user_id = ? OR recipient_id = ?`,
    [adminId, adminId]
  );

  let active = 0;
  let unread = 0;
  let deleted = 0;

  for (const n of rows || []) {
    const isDeleted = Boolean(Number(n.is_deleted) === 1 || n.deleted_at);
    if (isDeleted) {
      deleted++;
      continue;
    }
    active++;
    const isRead = Boolean(
      Number(n.is_read) === 1 ||
      Number(n.read_status) === 1 ||
      String(n.read_status || "").toLowerCase() === "read" ||
      n.read_at
    );
    if (!isRead) unread++;
  }

  return { active, unread, deleted };
}

// GET /api/admin/notifications?filter=all|unread|deleted
router.get("/notifications", async (req: Request, res: Response) => {
  try {
    const adminId = req.user!.id;
    const rawFilter = String(req.query.filter || "all").toLowerCase();
    const filter = rawFilter === "unread" || rawFilter === "deleted" ? rawFilter : "all";

    let whereSql = "(n.user_id = ? OR n.recipient_id = ?)";
    if (filter === "deleted") {
      whereSql += " AND (COALESCE(n.is_deleted, 0) = 1 OR n.deleted_at IS NOT NULL)";
    } else if (filter === "unread") {
      whereSql += " AND COALESCE(n.is_deleted, 0) = 0 AND n.deleted_at IS NULL AND COALESCE(n.is_read, 0) = 0 AND COALESCE(n.read_status, 0) = 0 AND n.read_at IS NULL";
    } else {
      whereSql += " AND COALESCE(n.is_deleted, 0) = 0 AND n.deleted_at IS NULL";
    }

    const orderSql =
      filter === "deleted"
        ? "ORDER BY n.deleted_at DESC, n.created_at DESC"
        : "ORDER BY n.created_at DESC";

    const [rows]: [any[], any] = await query(
      `SELECT n.id, n.user_id, n.recipient_id, n.type, n.title, n.message, n.link,
              COALESCE(n.is_read, 0) as is_read,
              COALESCE(n.read_status, 0) as read_status,
              n.read_at, n.priority, n.created_at,
              COALESCE(n.is_deleted, 0) as is_deleted,
              n.deleted_at, n.deleted_by,
              du.name as deleted_by_name
       FROM notifications n
       LEFT JOIN users du ON n.deleted_by = du.id
       WHERE ${whereSql}
       ${orderSql}
       LIMIT 150`,
      [adminId, adminId]
    );

    const formatted = (rows || []).map((n: any) => {
      const isReadBool = Boolean(
        Number(n.is_read) === 1 ||
        Number(n.read_status) === 1 ||
        String(n.read_status || "").toLowerCase() === "read" ||
        n.read_at
      );
      const isDeletedBool = Boolean(Number(n.is_deleted) === 1 || n.deleted_at);
      return {
        id: String(n.id),
        userId: n.user_id || n.recipient_id,
        type: n.type || "System",
        title: n.title || "Notification",
        message: n.message || "",
        link: n.link || "",
        priority: n.priority || "Medium",
        isRead: isReadBool,
        readAt: n.read_at || null,
        isDeleted: isDeletedBool,
        deletedAt: n.deleted_at || null,
        deletedBy: n.deleted_by || null,
        deletedByName: n.deleted_by_name || null,
        createdAt: n.created_at
      };
    });

    const counts = await getAdminNotificationCounts(adminId);

    return res.json({
      success: true,
      data: formatted,
      counts,
      unreadCount: counts.unread
    });
  } catch (err: any) {
    console.error("[Admin Get Notifications Error]:", err);
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// PATCH /api/admin/notifications/read-all
router.patch("/notifications/read-all", async (req: Request, res: Response) => {
  try {
    const adminId = req.user!.id;
    await query(
      `UPDATE notifications
       SET is_read = 1, read_status = 1, read_at = NOW()
       WHERE (user_id = ? OR recipient_id = ?)
         AND COALESCE(is_deleted, 0) = 0
         AND deleted_at IS NULL
         AND (COALESCE(is_read, 0) = 0 OR COALESCE(read_status, 0) = 0 OR read_at IS NULL)`,
      [adminId, adminId]
    );

    const counts = await getAdminNotificationCounts(adminId);
    return res.json({
      success: true,
      counts,
      unreadCount: counts.unread,
      message: "All active notifications marked as read."
    });
  } catch (err: any) {
    console.error("[Admin Mark All Notifications Read Error]:", err);
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// PATCH /api/admin/notifications/:id/read
router.patch("/notifications/:id/read", async (req: Request, res: Response) => {
  try {
    const adminId = req.user!.id;
    const { id } = req.params;

    const [existing]: [any[], any] = await query(
      `SELECT id FROM notifications
       WHERE id = ? AND (user_id = ? OR recipient_id = ?)
         AND COALESCE(is_deleted, 0) = 0 AND deleted_at IS NULL
       LIMIT 1`,
      [id, adminId, adminId]
    );
    if (existing.length === 0) {
      return res.status(404).json({
        success: false,
        error: { code: "NOT_FOUND", message: "Active notification not found." }
      });
    }

    await query(
      `UPDATE notifications
       SET is_read = 1, read_status = 1, read_at = NOW()
       WHERE id = ? AND (user_id = ? OR recipient_id = ?)`,
      [id, adminId, adminId]
    );

    const counts = await getAdminNotificationCounts(adminId);
    return res.json({
      success: true,
      data: { id: String(id), isRead: true },
      counts,
      unreadCount: counts.unread,
      message: "Notification marked as read."
    });
  } catch (err: any) {
    console.error("[Admin Mark Notification Read Error]:", err);
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// DELETE /api/admin/notifications/:id (Soft-delete, preserves read/unread status)
router.delete("/notifications/:id", async (req: Request, res: Response) => {
  try {
    const adminId = req.user!.id;
    const { id } = req.params;

    const [existing]: [any[], any] = await query(
      `SELECT id, COALESCE(is_deleted, 0) as is_deleted, deleted_at
       FROM notifications
       WHERE id = ? AND (user_id = ? OR recipient_id = ?)
       LIMIT 1`,
      [id, adminId, adminId]
    );
    if (existing.length === 0) {
      return res.status(404).json({
        success: false,
        error: { code: "NOT_FOUND", message: "Notification not found." }
      });
    }

    await query(
      `UPDATE notifications
       SET is_deleted = 1, deleted_at = NOW(), deleted_by = ?
       WHERE id = ? AND (user_id = ? OR recipient_id = ?)`,
      [adminId, id, adminId, adminId]
    );

    const counts = await getAdminNotificationCounts(adminId);
    return res.json({
      success: true,
      data: { id: String(id), isDeleted: true },
      counts,
      unreadCount: counts.unread,
      message: "Notification moved to Deleted Notifications."
    });
  } catch (err: any) {
    console.error("[Admin Soft-Delete Notification Error]:", err);
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// PATCH /api/admin/notifications/:id/restore (Restore soft-deleted notification with original read state preserved)
router.patch("/notifications/:id/restore", async (req: Request, res: Response) => {
  try {
    const adminId = req.user!.id;
    const { id } = req.params;

    const [existing]: [any[], any] = await query(
      `SELECT id
       FROM notifications
       WHERE id = ? AND (user_id = ? OR recipient_id = ?)
         AND (COALESCE(is_deleted, 0) = 1 OR deleted_at IS NOT NULL)
       LIMIT 1`,
      [id, adminId, adminId]
    );
    if (existing.length === 0) {
      return res.status(404).json({
        success: false,
        error: { code: "NOT_FOUND", message: "Deleted notification not found." }
      });
    }

    await query(
      `UPDATE notifications
       SET is_deleted = 0, deleted_at = NULL, deleted_by = NULL
       WHERE id = ? AND (user_id = ? OR recipient_id = ?)`,
      [id, adminId, adminId]
    );

    const counts = await getAdminNotificationCounts(adminId);
    return res.json({
      success: true,
      data: { id: String(id), isDeleted: false },
      counts,
      unreadCount: counts.unread,
      message: "Notification restored to active notifications."
    });
  } catch (err: any) {
    console.error("[Admin Restore Notification Error]:", err);
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// -------------------------------------------------------------
// GET /api/admin/announcements
// -------------------------------------------------------------
router.get("/announcements", async (req: Request, res: Response) => {
  try {
    const [rows]: [any[], any] = await query(`
      SELECT a.id, a.title, a.description, a.course_id as courseId,
             COALESCE(c.title, 'All Courses') as courseTitle,
             a.audience, a.published_at as publishedAt, a.status
      FROM announcements a
      LEFT JOIN courses c ON a.course_id = c.id
      WHERE a.deleted_at IS NULL
      ORDER BY a.published_at DESC
    `);
    return res.json({ success: true, data: rows });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// -------------------------------------------------------------
// POST /api/admin/announcements
// -------------------------------------------------------------
router.post("/announcements", async (req: Request, res: Response) => {
  try {
    const { title, description, courseId, audience, status } = req.body;
    if (!title || !String(title).trim() || !description || !String(description).trim()) {
      return res.status(400).json({
        success: false,
        error: { code: "VALIDATION_ERROR", message: "Title and description are required." }
      });
    }
    const adminId = req.user!.id;
    const newId = `ann-${Date.now()}`;
    const resolvedCourseId = courseId && String(courseId).trim() ? String(courseId).trim() : "all";
    const resolvedAudience = audience || "Everyone";
    const resolvedStatus = status || "Published";

    await query(`
      INSERT INTO announcements (id, title, description, course_id, author_id, audience, status, published_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, NOW())
    `, [newId, String(title).trim(), String(description).trim(), resolvedCourseId, adminId, resolvedAudience, resolvedStatus]);

    // Dispatch notification records to targeted students if published and not faculty-only
    if (resolvedStatus === "Published" && resolvedAudience !== "Teachers") {
      let targetStudentIds: string[] = [];
      if (resolvedCourseId !== "all") {
        const [enrolledRows]: [any[], any] = await query(
          `SELECT DISTINCT e.student_id
           FROM enrollments e
           INNER JOIN users u ON e.student_id = u.id
           WHERE e.course_id = ? AND e.status IN ('Active', 'Completed') AND u.deleted_at IS NULL`,
          [resolvedCourseId]
        );
        targetStudentIds = enrolledRows.map((r: any) => String(r.student_id));
      } else {
        const [studentRows]: [any[], any] = await query(
          "SELECT id FROM users WHERE role_id = 3 AND deleted_at IS NULL"
        );
        targetStudentIds = studentRows.map((r: any) => String(r.id));
      }

      for (const stuId of targetStudentIds) {
        await query(
          `INSERT INTO notifications (user_id, recipient_id, type, title, message, link)
           VALUES (?, ?, 'Announcement', ?, ?, ?)`,
          [stuId, stuId, String(title).trim(), String(description).trim(), `ann:${newId}`]
        ).catch(() => {});
      }
    }

    return res.status(201).json({ success: true, data: { id: newId } });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// -------------------------------------------------------------
// DELETE /api/admin/announcements/:id (Delete Announcement from Database)
// -------------------------------------------------------------
router.delete("/announcements/:id", async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    await query("DELETE FROM notifications WHERE link = ?", [`ann:${id}`]).catch(() => {});
    await query("DELETE FROM announcements WHERE id = ?", [id]);
    return res.json({ success: true, message: "Announcement deleted from database permanently." });
  } catch (err: any) {
    console.error("[Delete Announcement Error]:", err);
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// -------------------------------------------------------------
// GET /api/admin/course-seasons
// -------------------------------------------------------------
router.get("/course-seasons", async (req: Request, res: Response) => {
  try {
    const [rows]: [any[], any] = await query(`
      SELECT cs.id, cs.name, cs.course_id as courseId, c.title as courseTitle,
             cs.start_date as startDate, cs.end_date as endDate,
             cs.max_capacity as maxCapacity, cs.registration_status as registrationStatus,
             cs.notes, cs.status
      FROM course_seasons cs
      INNER JOIN courses c ON cs.course_id = c.id
      ORDER BY cs.start_date DESC
    `);
    return res.json({ success: true, data: rows });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// -------------------------------------------------------------
// GET /api/admin/profile
// -------------------------------------------------------------
router.get("/profile", async (req: Request, res: Response) => {
  try {
    const adminId = req.user!.id;
    const [rows]: [any[], any] = await query(
      "SELECT id, name, username, email, phone, bio, avatar_url, department, title_prefix, specialization FROM users WHERE id = ?",
      [adminId]
    );
    if (rows.length === 0) {
      return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Admin user not found" } });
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
        department: u.department || "LMS Administration",
        theme: "dark",
        titlePrefix: u.title_prefix || "Mr.",
        specialization: u.specialization || "Super Admin"
      }
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// -------------------------------------------------------------
// PUT /api/admin/profile
// -------------------------------------------------------------
router.put("/profile", async (req: Request, res: Response) => {
  try {
    const adminId = req.user!.id;
    const { name, firstName, lastName, username, email, phone, photo, avatarUrl, bio, department, specialization, titlePrefix } = req.body;

    const resolvedName = name || (firstName && lastName ? `${firstName} ${lastName}`.trim() : (firstName || lastName || null));
    const resolvedPhoto = photo !== undefined ? photo : (avatarUrl !== undefined ? avatarUrl : null);

    // If username is being updated, check uniqueness
    if (username) {
      const [existingUser]: [any[], any] = await query("SELECT id FROM users WHERE username = ? AND id != ?", [username.trim(), adminId]);
      if (existingUser.length > 0) {
        return res.status(409).json({ success: false, error: { code: "USERNAME_TAKEN", message: "Username is already in use." } });
      }
    }

    // If email is being updated, check uniqueness
    if (email) {
      const [existingEmail]: [any[], any] = await query("SELECT id FROM users WHERE email = ? AND id != ?", [email.trim().toLowerCase(), adminId]);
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
        adminId
      ]
    );

    const [rows]: [any[], any] = await query(
      "SELECT id, name, username, email, phone, bio, avatar_url, department, title_prefix, specialization FROM users WHERE id = ?",
      [adminId]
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
    console.error("[Update Admin Profile Error]:", err);
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// -------------------------------------------------------------
// POST /api/admin/profile/avatar
// -------------------------------------------------------------
router.post("/profile/avatar", uploadProfile.single("avatar"), async (req: Request, res: Response) => {
  try {
    const file = req.file;
    if (!file) {
      return res.status(400).json({ success: false, error: { code: "NO_FILE", message: "No profile photo uploaded." } });
    }
    const adminId = req.user!.id;
    const avatarUrl = `/uploads/profiles/${file.filename}`;
    await query("UPDATE users SET avatar_url = ? WHERE id = ?", [avatarUrl, adminId]);

    return res.json({
      success: true,
      data: {
        avatarUrl,
        photo: avatarUrl,
        message: "Admin profile photo uploaded successfully."
      }
    });
  } catch (err: any) {
    console.error("[Admin Avatar Upload Error]:", err);
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// -------------------------------------------------------------
// DELETE /api/admin/profile/avatar
// -------------------------------------------------------------
router.delete("/profile/avatar", async (req: Request, res: Response) => {
  try {
    const adminId = req.user!.id;
    await query("UPDATE users SET avatar_url = NULL WHERE id = ?", [adminId]);
    return res.json({ success: true, message: "Profile photo removed successfully." });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// -------------------------------------------------------------
// POST /api/admin/profile/change-password
// -------------------------------------------------------------
router.post("/profile/change-password", async (req: Request, res: Response) => {
  try {
    const adminId = req.user!.id;
    const { currentPassword, newPassword } = req.body;

    if (!currentPassword || !newPassword) {
      return res.status(400).json({ success: false, error: { code: "MISSING_FIELDS", message: "Current and new password are required." } });
    }

    if (newPassword.length < 6) {
      return res.status(400).json({ success: false, error: { code: "PASSWORD_TOO_SHORT", message: "New password must be at least 6 characters." } });
    }

    const [rows]: [any[], any] = await query("SELECT password_hash FROM users WHERE id = ?", [adminId]);
    if (rows.length === 0) {
      return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Admin user not found." } });
    }

    const isMatch = await bcrypt.compare(currentPassword, rows[0].password_hash);
    if (!isMatch) {
      return res.status(400).json({ success: false, error: { code: "INVALID_CURRENT_PASSWORD", message: "Incorrect current password." } });
    }

    const newHash = await bcrypt.hash(newPassword, 10);
    await query("UPDATE users SET password_hash = ? WHERE id = ?", [newHash, adminId]);

    // Log security activity
    await query("INSERT INTO activity_logs (user_id, action, details) VALUES (?, 'PasswordChange', 'Administrator password changed')", [adminId]);

    return res.json({ success: true, message: "Password updated successfully." });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// -------------------------------------------------------------
// GET /api/admin/security-policies
// Authoritative persisted security policies + real audit metrics
// -------------------------------------------------------------
const DEFAULT_SECURITY_POLICIES = {
  twoFactorEnabled: false,
  sessionTimeout: "30",
  enforcePasswordPolicy: false,
  updatedAt: null as string | null,
  updatedBy: null as string | null
};

router.get("/security-policies", async (req: Request, res: Response) => {
  try {
    const [policyRows]: [any[], any] = await query(
      "SELECT state_value, updated_at FROM dynamic_states WHERE state_key = ?",
      ["admin_security_policies"]
    );

    let policies = { ...DEFAULT_SECURITY_POLICIES };
    if (policyRows.length > 0 && policyRows[0].state_value) {
      try {
        const parsed = JSON.parse(policyRows[0].state_value);
        policies = {
          twoFactorEnabled: Boolean(parsed.twoFactorEnabled),
          sessionTimeout: ["15", "30", "60", "120"].includes(String(parsed.sessionTimeout))
            ? String(parsed.sessionTimeout)
            : "30",
          enforcePasswordPolicy: Boolean(parsed.enforcePasswordPolicy),
          updatedAt: parsed.updatedAt || policyRows[0].updated_at || null,
          updatedBy: parsed.updatedBy || null
        };
      } catch {
        // fallback to defaults if malformed JSON
      }
    }

    const [activeSessionsRows]: [any[], any] = await query(
      "SELECT COUNT(*) as total FROM sessions_tokens WHERE revoked = 0"
    ).catch(() => [[{ total: 0 }], null]);

    const [failedLoginRows]: [any[], any] = await query(
      "SELECT COUNT(*) as total FROM login_history WHERE LOWER(COALESCE(status, '')) = 'failed'"
    ).catch(() => [[{ total: 0 }], null]);

    const [recentHistoryRows]: [any[], any] = await query(
      "SELECT id, ip_address, user_agent, status, created_at FROM login_history ORDER BY created_at DESC LIMIT 8"
    ).catch(() => [[], null]);

    return res.json({
      success: true,
      data: {
        policies,
        metrics: {
          activeSessions: Number(activeSessionsRows?.[0]?.total || 0),
          failedLoginAttempts: Number(failedLoginRows?.[0]?.total || 0),
          recentEvents: Array.isArray(recentHistoryRows) ? recentHistoryRows : []
        }
      }
    });
  } catch (err: any) {
    console.error("[Get Security Policies Error]:", err);
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// -------------------------------------------------------------
// PUT /api/admin/security-policies
// Persist Admin security policies in dynamic_states
// -------------------------------------------------------------
router.put("/security-policies", async (req: Request, res: Response) => {
  try {
    const adminId = req.user!.id;
    const { twoFactorEnabled, sessionTimeout, enforcePasswordPolicy } = req.body || {};

    const allowedTimeouts = ["15", "30", "60", "120"];
    const normalizedTimeout = String(sessionTimeout ?? "30");
    if (!allowedTimeouts.includes(normalizedTimeout)) {
      return res.status(400).json({
        success: false,
        error: { code: "INVALID_TIMEOUT", message: "Session timeout must be 15, 30, 60, or 120 minutes." }
      });
    }

    const nextPolicies = {
      twoFactorEnabled: Boolean(twoFactorEnabled),
      sessionTimeout: normalizedTimeout,
      enforcePasswordPolicy: Boolean(enforcePasswordPolicy),
      updatedAt: new Date().toISOString(),
      updatedBy: adminId
    };

    const serialized = JSON.stringify(nextPolicies);
    const [existing]: [any[], any] = await query(
      "SELECT state_key FROM dynamic_states WHERE state_key = ?",
      ["admin_security_policies"]
    );

    if (existing.length > 0) {
      await query(
        "UPDATE dynamic_states SET state_value = ?, updated_at = CURRENT_TIMESTAMP WHERE state_key = ?",
        [serialized, "admin_security_policies"]
      );
    } else {
      await query(
        "INSERT INTO dynamic_states (state_key, state_value) VALUES (?, ?)",
        ["admin_security_policies", serialized]
      );
    }

    await query(
      "INSERT INTO activity_logs (user_id, action, details) VALUES (?, 'SecurityPolicyUpdate', ?)",
      [
        adminId,
        `Updated security policies (2FA=${nextPolicies.twoFactorEnabled}, timeout=${nextPolicies.sessionTimeout}m, strictPassword=${nextPolicies.enforcePasswordPolicy})`
      ]
    ).catch(() => {});

    return res.json({
      success: true,
      message: "Security policies updated successfully.",
      data: nextPolicies
    });
  } catch (err: any) {
    console.error("[Update Security Policies Error]:", err);
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// -------------------------------------------------------------
// COURSE MANAGEMENT FOR ADMINISTRATOR
// -------------------------------------------------------------

// GET /api/admin/teachers (List of all active instructors for assignment)
router.get("/teachers", async (req: Request, res: Response) => {
  try {
    const [rows]: [any[], any] = await query(`
      SELECT u.id, u.name, u.email, u.avatar_url, u.specialization, u.department
      FROM users u
      WHERE u.role_id = 2 AND u.deleted_at IS NULL
      ORDER BY u.name ASC
    `);
    return res.json({ success: true, data: rows });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// -------------------------------------------------------------
// GET /api/admin/courses (All courses in academy: Published, Active, Draft, and Pending)
// -------------------------------------------------------------
router.get("/courses", async (req: Request, res: Response) => {
  try {
    const [rows]: [any[], any] = await query(`
      SELECT c.*, cat.name as category_name, u.name as teacher_name, u.email as teacher_email, u.avatar_url as teacher_avatar,
             req.name as requested_by_name,
             (
               SELECT COUNT(*)
               FROM enrollments e
               INNER JOIN users stu ON e.student_id = stu.id
               WHERE e.course_id = c.id AND e.status IN ('Active', 'Completed') AND stu.deleted_at IS NULL
             ) as real_students_count,
             (
               SELECT COUNT(*)
               FROM enrollments e
               INNER JOIN users stu ON e.student_id = stu.id
               WHERE e.course_id = c.id AND e.status = 'Pending' AND stu.deleted_at IS NULL
             ) as pending_students_count,
             (
               SELECT COUNT(*)
               FROM sessions s
               WHERE s.course_id = c.id AND s.deleted_at IS NULL
             ) as real_sessions_count
      FROM courses c
      LEFT JOIN course_categories cat ON c.category_id = cat.id
      LEFT JOIN users u ON c.teacher_id = u.id
      LEFT JOIN users req ON c.requested_by = req.id
      WHERE c.deleted_at IS NULL
      ORDER BY c.created_at DESC
    `);

      const [pendingRevRows]: [any[], any] = await query(
        "SELECT course_id, COUNT(*) as cnt FROM course_syllabus_revisions WHERE status = 'Pending' GROUP BY course_id"
      ).catch(() => [[], null]);
      const pendingRevMap = new Map<string, number>();
      for (const pr of pendingRevRows || []) {
        pendingRevMap.set(String(pr.course_id), Number(pr.cnt || 0));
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

      const actualStudentsCount = Number(r.real_students_count ?? 0);
      const configuredSessionsCount = Number(r.sessions_count || 12);
      const pendingRevisionCount = pendingRevMap.get(String(r.id)) || 0;

      return {
        id: r.id,
        title: r.title,
        courseName: r.title,
        code: r.code,
        slug: r.slug,
        price: r.price || "$0",
        description: r.description || "",
        shortDescription: r.short_description || r.description || "",
        categoryId: r.category_id,
        categoryName: r.category_name || "General",
        teacherId: r.teacher_id,
        instructor: r.teacher_name || "Unassigned",
        teacherName: r.teacher_name || "Unassigned",
        teacherAvatar: r.teacher_avatar || "",
        teacherEmail: r.teacher_email || "",
        studentsCount: actualStudentsCount,
        pendingStudentsCount: Number(r.pending_students_count ?? 0),
        sessionsCount: configuredSessionsCount,
        sessions: configuredSessionsCount,
        scheduledSessionsCount: Number(r.real_sessions_count ?? 0),
        progress: r.progress || 0,
        status: r.status || "Active",
        image: r.image || "",
        courseImage: r.image || "",
        startDate: r.start_date ? (r.start_date instanceof Date ? r.start_date.toISOString().split("T")[0] : String(r.start_date).split("T")[0]) : "",
        endDate: r.end_date ? (r.end_date instanceof Date ? r.end_date.toISOString().split("T")[0] : String(r.end_date).split("T")[0]) : "",
        syllabusJson: syllabusList,
        syllabus: syllabusList,
        isPublished: Boolean(r.is_published || r.status === "Published"),
        approvalStatus: r.approval_status || "Approved",
        requestedBy: r.requested_by,
        requestedByName: r.requested_by_name,
        rejectionReason: r.rejection_reason || null,
        rejectedAt: r.rejected_at ? (r.rejected_at instanceof Date ? r.rejected_at.toISOString() : String(r.rejected_at)) : null,
        rejectedBy: r.rejected_by || null,
        rejectionHistory,
        pendingSyllabusRevisionCount: pendingRevisionCount,
        hasPendingSyllabusRevision: pendingRevisionCount > 0,
        createdAt: r.created_at
      };
    });

    return res.json({ success: true, data: formatted });
  } catch (err: any) {
    console.error("[Get Admin Courses Error]:", err);
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// POST /api/admin/courses/upload-image (Upload course cover image)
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

// POST /api/admin/courses (Admin creates new course - AJAX persisted to MySQL)
router.post("/courses", async (req: Request, res: Response) => {
  try {
    const {
      title,
      code,
      slug,
      price,
      description,
      shortDescription,
      categoryId,
      teacherId,
      sessionsCount,
      status,
      image,
      startDate,
      endDate,
      syllabusJson,
      isPublished
    } = req.body;

    if (!title || typeof title !== "string" || !title.trim()) {
      return res.status(400).json({ success: false, error: { code: "MISSING_TITLE", message: "Course title is required." } });
    }

    const rawSyllabus = syllabusJson ?? req.body.syllabus ?? [];
    let parsedIncomingSyllabus: any[] = [];
    if (Array.isArray(rawSyllabus)) {
      parsedIncomingSyllabus = rawSyllabus;
    } else if (typeof rawSyllabus === "string") {
      try {
        parsedIncomingSyllabus = JSON.parse(rawSyllabus);
      } catch {
        parsedIncomingSyllabus = [];
      }
    }

    const validSyllabus = Array.isArray(parsedIncomingSyllabus)
      ? parsedIncomingSyllabus.filter((m: any) => m && typeof m.title === "string" && m.title.trim().length > 0)
      : [];

    if (validSyllabus.length === 0) {
      return res.status(400).json({
        success: false,
        error: { code: "MISSING_SYLLABUS", message: "Please add at least one syllabus module with a title before creating the course." }
      });
    }

    const parsedSessionsCount = sessionsCount !== undefined && sessionsCount !== null && sessionsCount !== ""
      ? Number(sessionsCount)
      : 12;
    if (isNaN(parsedSessionsCount) || !Number.isFinite(parsedSessionsCount) || parsedSessionsCount < 1) {
      return res.status(400).json({
        success: false,
        error: { code: "INVALID_SESSIONS_COUNT", message: "Total sessions must be a positive number (at least 1)." }
      });
    }

    const cleanStart = startDate ? String(startDate).substring(0, 10) : null;
    const cleanEnd = endDate ? String(endDate).substring(0, 10) : null;
    if (cleanStart && cleanEnd && cleanEnd < cleanStart) {
      return res.status(400).json({
        success: false,
        error: { code: "INVALID_DATE_RANGE", message: "Course end date cannot be earlier than start date." }
      });
    }

    let validTeacherId: string | null = null;
    if (teacherId && String(teacherId).trim()) {
      const [tRows]: [any[], any] = await query(
        "SELECT id FROM users WHERE id = ? AND role_id = 2 AND deleted_at IS NULL",
        [String(teacherId).trim()]
      );
      if (tRows.length === 0) {
        return res.status(400).json({
          success: false,
          error: { code: "INVALID_TEACHER", message: "Selected instructor does not exist or is not an active Teacher." }
        });
      }
      validTeacherId = String(teacherId).trim();
    }

    let validCatId = categoryId ? Number(categoryId) : 1;
    if (isNaN(validCatId) || validCatId < 1) {
      return res.status(400).json({
        success: false,
        error: { code: "INVALID_CATEGORY", message: "Invalid course category selected." }
      });
    }
    const [catRows]: [any[], any] = await query("SELECT id FROM course_categories WHERE id = ?", [validCatId]);
    if (catRows.length === 0) {
      return res.status(400).json({
        success: false,
        error: { code: "INVALID_CATEGORY", message: "Selected course category does not exist." }
      });
    }

    const courseId = `crs-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`;
    let courseCode = (code && String(code).trim()) || "";
    if (courseCode) {
      const [existingCodeRows]: [any[], any] = await query("SELECT id, deleted_at FROM courses WHERE code = ? LIMIT 1", [courseCode]);
      if (existingCodeRows && existingCodeRows.length > 0) {
        if (!existingCodeRows[0].deleted_at) {
          return res.status(409).json({
            success: false,
            error: { code: "DUPLICATE_CODE", message: `Course code "${courseCode}" is already in use by another active course.` }
          });
        }
        // If previously soft-deleted course held that code, disambiguate
        courseCode = `${courseCode}-${Math.floor(10 + Math.random() * 90)}`;
      }
    } else {
      courseCode = `CRS-${Math.floor(100 + Math.random() * 900)}`;
      const [existingCodeRows]: [any[], any] = await query("SELECT id FROM courses WHERE code = ? LIMIT 1", [courseCode]);
      if (existingCodeRows && existingCodeRows.length > 0) {
        courseCode = `${courseCode}-${Math.floor(10 + Math.random() * 90)}`;
      }
    }

    const baseSlug = (slug && String(slug).trim()) || title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "") || courseId;
    let courseSlug = baseSlug;
    const [existingSlugRows]: [any[], any] = await query("SELECT id FROM courses WHERE slug = ? LIMIT 1", [courseSlug]);
    if (existingSlugRows && existingSlugRows.length > 0) {
      courseSlug = `${baseSlug}-${Date.now().toString().slice(-4)}`;
    }

    const isPub = Boolean(isPublished !== undefined ? isPublished : status === "Published");
    const courseStatus = isPub ? "Published" : (status || "Active");
    const syllabusStr = JSON.stringify(validSyllabus);
    const formattedPrice = typeof price === "number" ? `$${price}` : (price && String(price).trim() ? String(price).trim() : "$0");

    await query(`
      INSERT INTO courses (
        id, title, code, slug, price, description, short_description,
        category_id, teacher_id, sessions_count, students_count, status,
        image, start_date, end_date, syllabus_json, is_published, approval_status
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, 'Approved')
    `, [
      courseId,
      title.trim(),
      courseCode,
      courseSlug,
      formattedPrice,
      description || "",
      shortDescription || description || "",
      validCatId,
      validTeacherId,
      Math.round(parsedSessionsCount),
      courseStatus,
      image || null,
      cleanStart,
      cleanEnd,
      syllabusStr,
      isPub ? 1 : 0
    ]);

    // Audit log
    await query("INSERT INTO activity_logs (user_id, action, details) VALUES (?, 'CreateCourse', ?)", [
      req.user!.id,
      `Created course "${title.trim()}" (${courseCode}) - Published: ${isPub ? 'Yes' : 'No'}`
    ]);

    // Return full course object for instant AJAX update
    const [createdRows]: [any[], any] = await query(`
      SELECT c.*, cat.name as category_name, u.name as teacher_name, u.email as teacher_email, u.avatar_url as teacher_avatar
      FROM courses c
      LEFT JOIN course_categories cat ON c.category_id = cat.id
      LEFT JOIN users u ON c.teacher_id = u.id
      WHERE c.id = ?
    `, [courseId]);

    const created = createdRows[0];
    let syllabusList: any[] = [];
    if (created.syllabus_json) {
      try {
        syllabusList = typeof created.syllabus_json === "string" ? JSON.parse(created.syllabus_json) : created.syllabus_json;
      } catch {
        syllabusList = [];
      }
    }

    // Synchronize with cms_classes so public landing page and CMS stay consistent
    await query(`
      INSERT INTO cms_classes (id, course_image, course_name, instructor, price, description, sessions, status, display_order, tags_json, syllabus_json)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
      ON DUPLICATE KEY UPDATE
        course_image = VALUES(course_image),
        course_name = VALUES(course_name),
        instructor = VALUES(instructor),
        price = VALUES(price),
        description = VALUES(description),
        sessions = VALUES(sessions),
        status = VALUES(status),
        syllabus_json = VALUES(syllabus_json)
    `, [
      created.id,
      created.image || "",
      created.title,
      created.teacher_name || "Unassigned",
      created.price || "$0",
      created.description || "",
      created.sessions_count || 12,
      isPub ? "Published" : "Draft",
      JSON.stringify([created.category_name || "Engineering", "Academy"]),
      syllabusStr
    ]).catch(() => {});

    const formattedCreated = {
      id: created.id,
      title: created.title,
      courseName: created.title,
      code: created.code,
      slug: created.slug,
      price: created.price || "$0",
      description: created.description || "",
      shortDescription: created.short_description || "",
      categoryId: created.category_id,
      categoryName: created.category_name || "General",
      teacherId: created.teacher_id,
      instructor: created.teacher_name || "Unassigned",
      teacherName: created.teacher_name || "Unassigned",
      teacherAvatar: created.teacher_avatar || "",
      teacherEmail: created.teacher_email || "",
      studentsCount: 0,
      sessionsCount: created.sessions_count || 12,
      sessions: created.sessions_count || 12,
      scheduledSessionsCount: 0,
      progress: 0,
      status: created.status,
      image: created.image || "",
      courseImage: created.image || "",
      startDate: created.start_date ? (created.start_date instanceof Date ? created.start_date.toISOString().split("T")[0] : String(created.start_date).split("T")[0]) : "",
      endDate: created.end_date ? (created.end_date instanceof Date ? created.end_date.toISOString().split("T")[0] : String(created.end_date).split("T")[0]) : "",
      syllabusJson: syllabusList,
      syllabus: syllabusList,
      isPublished: Boolean(created.is_published || created.status === "Published"),
      approvalStatus: created.approval_status || "Approved"
    };

    return res.status(201).json({
      success: true,
      data: formattedCreated,
      message: "Course created successfully."
    });
  } catch (err: any) {
    console.error("[Create Course Error]:", err);
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// Helper functions to fetch course-scoped workspace collections
async function fetchCourseResources(courseId: string) {
  const [rows]: [any[], any] = await query(`
    SELECT r.id, r.title, r.description, r.course_id as courseId, r.teacher_id as teacherId,
           r.file_name as fileName, r.stored_name as storedName, r.file_path as filePath,
           r.file_url as fileUrl, r.external_url as externalUrl,
           r.file_type as fileType, r.mime_type as mimeType, r.category, r.file_size as fileSize, r.visibility,
           r.uploaded_at as uploadedAt, r.created_at as createdAt, r.updated_at as updatedAt,
           COALESCE(u.name, 'Administrator') as uploadedByName
    FROM resources r
    LEFT JOIN users u ON r.teacher_id = u.id
    WHERE r.course_id = ? AND r.deleted_at IS NULL
    ORDER BY r.created_at DESC, r.uploaded_at DESC
  `, [courseId]);

  return (rows || []).map((r: any) => {
    const extUrl = r.externalUrl || (r.fileUrl && /^https?:\/\//i.test(r.fileUrl) ? r.fileUrl : null) || (r.filePath && /^https?:\/\//i.test(r.filePath) ? r.filePath : null);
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
      courseId: r.courseId,
      title: r.title,
      description: r.description || "",
      fileType: r.fileType || (extUrl ? "link" : "file"),
      mimeType: r.mimeType || null,
      category: r.category || "General",
      fileCategory,
      fileSize: r.fileSize || (extUrl ? "External Link" : ""),
      fileName: repairedFileName,
      filePath: r.filePath || "",
      externalUrl: extUrl || "",
      hasUploadedFile,
      downloadUrl: hasUploadedFile ? `/api/files/resources/${r.id}` : (extUrl || ""),
      visibility: r.visibility || "Visible",
      uploadedByName: r.uploadedByName || "Administrator",
      uploadedAt: r.uploadedAt ? (r.uploadedAt instanceof Date ? r.uploadedAt.toISOString().split("T")[0] : String(r.uploadedAt).split("T")[0]) : "",
      createdAt: r.createdAt ? (r.createdAt instanceof Date ? r.createdAt.toISOString() : String(r.createdAt)) : ""
    };
  });
}

async function fetchCourseAssignments(courseId: string) {
  const [rows]: [any[], any] = await query(`
    SELECT a.id, a.course_id as courseId, a.teacher_id as teacherId,
           a.title, a.description, a.instructions, a.start_date as startDate,
           a.publish_date as publishDate, a.due_date as dueDate,
           a.max_points as maxPoints, a.submission_type as submissionType, a.status,
           a.attachment_url as attachmentUrl, a.attachment_name as attachmentName,
           a.created_at as createdAt, a.updated_at as updatedAt,
           COALESCE(u.name, 'Administrator') as authorName,
           (SELECT COUNT(*) FROM assignment_submissions s WHERE s.assignment_id = a.id) as submissions_count,
           (SELECT COUNT(*) FROM assignment_submissions s WHERE s.assignment_id = a.id AND s.status = 'Graded') as graded_count,
           (SELECT AVG(s.grade) FROM assignment_submissions s WHERE s.assignment_id = a.id AND s.grade IS NOT NULL) as avg_grade
    FROM assignments a
    LEFT JOIN users u ON a.teacher_id = u.id
    WHERE a.course_id = ? AND a.deleted_at IS NULL
    ORDER BY a.due_date ASC, a.created_at DESC
  `, [courseId]);

  const assignmentIds = (rows || []).map((a: any) => a.id);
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
      for (const f of fileRows || []) {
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
      // Ignore
    }
  }

  return (rows || []).map((a: any) => ({
    id: a.id,
    courseId: a.courseId,
    teacherId: a.teacherId,
    authorName: a.authorName || "Administrator",
    title: a.title,
    description: a.description || "",
    instructions: a.instructions || "",
    publishDate: a.publishDate ? (a.publishDate instanceof Date ? a.publishDate.toISOString().split("T")[0] : String(a.publishDate).split("T")[0]) : "",
    startDate: (a.startDate || a.publishDate) ? (String(a.startDate || a.publishDate).split("T")[0]) : "",
    dueDate: a.dueDate ? (a.dueDate instanceof Date ? a.dueDate.toISOString().split("T")[0] : String(a.dueDate).split("T")[0]) : "",
    maxPoints: Number(a.maxPoints ?? 100),
    submissionType: a.submissionType || "File & Link",
    status: a.status || "Published",
    attachmentUrl: a.attachmentUrl || "",
    attachmentName: repairMojibakeFilename(a.attachmentName || ""),
    attachments: filesByAssignment[String(a.id)] || [],
    submissionsCount: Number(a.submissions_count ?? 0),
    gradedCount: Number(a.graded_count ?? 0),
    avgGrade: a.avg_grade !== null && a.avg_grade !== undefined ? Math.round(Number(a.avg_grade) * 10) / 10 : null,
    createdAt: a.createdAt ? (a.createdAt instanceof Date ? a.createdAt.toISOString() : String(a.createdAt)) : ""
  }));
}

async function fetchCourseDiscussions(courseId: string) {
  const [threads]: [any[], any] = await query(`
    SELECT d.id, d.course_id as courseId, d.student_id as authorId,
           d.student_name as authorName, COALESCE(d.author_role, 'Student') as authorRole,
           d.title, d.text, d.time, d.status, d.created_at as createdAt, d.updated_at as updatedAt
    FROM discussion_threads d
    WHERE d.course_id = ? AND d.deleted_at IS NULL
    ORDER BY d.created_at DESC
  `, [courseId]);

  const result = [];
  for (const thread of threads || []) {
    const [replies]: [any[], any] = await query(`
      SELECT id, thread_id as threadId, sender_id as senderId, sender_name as senderName,
             role, time, text, created_at as createdAt
      FROM discussion_replies
      WHERE thread_id = ?
      ORDER BY created_at ASC
    `, [thread.id]);

    result.push({
      id: thread.id,
      courseId: thread.courseId,
      authorId: thread.authorId,
      authorName: thread.authorName || "User",
      studentName: thread.authorName || "User",
      authorRole: thread.authorRole || "Student",
      title: thread.title,
      text: thread.text,
      time: thread.time || "Recent",
      status: thread.status || "New",
      createdAt: thread.createdAt ? (thread.createdAt instanceof Date ? thread.createdAt.toISOString() : String(thread.createdAt)) : "",
      replies: (replies || []).map((r: any) => ({
        id: r.id,
        threadId: r.threadId,
        senderId: r.senderId,
        sender: r.senderName || "User",
        senderName: r.senderName || "User",
        role: r.role || "Administrator",
        time: r.time || "Recent",
        text: r.text,
        createdAt: r.createdAt ? (r.createdAt instanceof Date ? r.createdAt.toISOString() : String(r.createdAt)) : ""
      }))
    });
  }
  return result;
}

async function fetchCourseFeedback(courseId: string) {
  const [rows]: [any[], any] = await query(`
    SELECT id, course_id as courseId, author_id as authorId, author_name as authorName,
           author_role as authorRole, feedback_type as feedbackType,
           title, content, rating, visibility,
           created_at as createdAt, updated_at as updatedAt
    FROM course_feedback
    WHERE course_id = ? AND deleted_at IS NULL
    ORDER BY created_at DESC
  `, [courseId]);

  const formatted = (rows || []).map((r: any) => ({
    id: r.id,
    courseId: r.courseId,
    authorId: r.authorId,
    authorName: r.authorName || "Administrator",
    authorRole: r.authorRole || (r.feedbackType === "student" ? "Student" : "Administrator"),
    feedbackType: r.feedbackType || "admin",
    title: r.title || "",
    content: r.content || "",
    rating: r.rating !== null && r.rating !== undefined ? Number(r.rating) : null,
    visibility: r.visibility || "Visible",
    createdAt: r.createdAt ? (r.createdAt instanceof Date ? r.createdAt.toISOString() : String(r.createdAt)) : "",
    updatedAt: r.updatedAt ? (r.updatedAt instanceof Date ? r.updatedAt.toISOString() : String(r.updatedAt)) : ""
  }));

  return {
    adminFeedback: formatted.filter((f: any) => f.feedbackType === "admin"),
    studentFeedback: formatted.filter((f: any) => f.feedbackType === "student")
  };
}

// GET /api/admin/courses/:id (Full course detail: instructor, students, syllabus, sessions, resources, assignments, discussions, feedback)
router.get("/courses/:id", async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const [cRows]: [any[], any] = await query(`
      SELECT c.*, cat.name as category_name, u.name as teacher_name, u.email as teacher_email, u.avatar_url as teacher_avatar,
             req.name as requested_by_name
      FROM courses c
      LEFT JOIN course_categories cat ON c.category_id = cat.id
      LEFT JOIN users u ON c.teacher_id = u.id
      LEFT JOIN users req ON c.requested_by = req.id
      WHERE c.id = ? AND c.deleted_at IS NULL
    `, [id]);

    if (cRows.length === 0) {
      return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Course not found." } });
    }

    const course = cRows[0];

    // Course enrollments (Pending requests first, then Active/Completed, then Rejected)
    const [students]: [any[], any] = await query(`
      SELECT e.id as enrollment_id, e.student_id, e.status as enrollment_status, e.rejection_reason, e.progress, e.avg_grade, e.joined_date,
             u.name as student_name, u.name as studentName,
             u.email as student_email, u.email as studentEmail,
             u.avatar_url as student_avatar,
             u.phone as student_phone, u.phone as studentPhone, u.phone as phone
      FROM enrollments e
      JOIN users u ON e.student_id = u.id
      WHERE e.course_id = ? AND u.deleted_at IS NULL
      ORDER BY CASE WHEN e.status = 'Pending' THEN 0 WHEN e.status IN ('Active', 'Completed') THEN 1 ELSE 2 END, e.joined_date DESC
    `, [id]);

    // Course Sessions
    const [courseSessions]: [any[], any] = await query(`
      SELECT s.id, s.course_id as courseId, c.title as courseTitle, s.title, s.description, s.date, s.time, s.duration, s.timezone, s.link, s.status,
             COALESCE(u.name, 'Instructor') as teacherName
      FROM sessions s
      LEFT JOIN courses c ON s.course_id = c.id
      LEFT JOIN users u ON COALESCE(s.teacher_id, c.teacher_id) = u.id
      WHERE s.course_id = ? AND s.deleted_at IS NULL
      ORDER BY s.date ASC
    `, [id]);

    const [resources, assignments, discussions, feedback, syllabusRevisions] = await Promise.all([
      fetchCourseResources(id),
      fetchCourseAssignments(id),
      fetchCourseDiscussions(id),
      fetchCourseFeedback(id),
      fetchCourseSyllabusRevisions(id)
    ]);

    let parsedSyllabus = [];
    if (course.syllabus_json) {
      try {
        parsedSyllabus = typeof course.syllabus_json === "string" ? JSON.parse(course.syllabus_json) : course.syllabus_json;
      } catch {
        parsedSyllabus = [];
      }
    }

    let rejectionHistory: any[] = [];
    if (course.rejection_history_json) {
      try {
        rejectionHistory = typeof course.rejection_history_json === "string" ? JSON.parse(course.rejection_history_json) : course.rejection_history_json;
      } catch {
        rejectionHistory = [];
      }
    }

    const pendingSyllabusRevision = syllabusRevisions.find((r: any) => r.status === "Pending") || null;

    return res.json({
      success: true,
      data: {
        ...course,
        id: course.id,
        title: course.title,
        courseName: course.title,
        code: course.code,
        slug: course.slug,
        price: course.price || "$0",
        description: course.description || "",
        shortDescription: course.short_description || course.description || "",
        categoryId: course.category_id,
        categoryName: course.category_name || "General",
        teacherId: course.teacher_id,
        teacherName: course.teacher_name || "Unassigned",
        teacherEmail: course.teacher_email || "",
        teacherAvatar: course.teacher_avatar || "",
        requestedBy: course.requested_by || null,
        requestedByName: course.requested_by_name || course.teacher_name || "",
        instructor: course.teacher_name || "Unassigned",
        studentsCount: students.filter((s: any) => s.enrollment_status === "Active" || s.enrollment_status === "Completed").length,
        pendingStudentsCount: students.filter((s: any) => s.enrollment_status === "Pending").length,
        sessionsCount: Number(course.sessions_count || 12),
        createdAt: course.created_at ? (course.created_at instanceof Date ? course.created_at.toISOString() : String(course.created_at)) : "",
        startDate: course.start_date ? (course.start_date instanceof Date ? course.start_date.toISOString().split("T")[0] : String(course.start_date).split("T")[0]) : "",
        endDate: course.end_date ? (course.end_date instanceof Date ? course.end_date.toISOString().split("T")[0] : String(course.end_date).split("T")[0]) : "",
        students,
        sessions: (courseSessions || []).map((s: any) => {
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
            date: dateStr,
            timezone: availability.timezone,
            availability
          };
        }),
        resources,
        assignments,
        discussions,
        feedback,
        syllabus: parsedSyllabus,
        syllabusJson: parsedSyllabus,
        syllabusRevisions,
        pendingSyllabusRevision,
        rejectionReason: course.rejection_reason || null,
        rejectedAt: course.rejected_at ? (course.rejected_at instanceof Date ? course.rejected_at.toISOString() : String(course.rejected_at)) : null,
        rejectedBy: course.rejected_by || null,
        rejectionHistory,
        isPublished: Boolean(course.is_published || course.status === "Published"),
        approvalStatus: course.approval_status || "Approved"
      }
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// PUT /api/admin/courses/:id (Admin updates any course, including teacher-defined courses)
router.put("/courses/:id", async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const [existingRows]: [any[], any] = await query(
      "SELECT * FROM courses WHERE id = ? AND deleted_at IS NULL",
      [id]
    );
    if (existingRows.length === 0) {
      return res.status(404).json({
        success: false,
        error: { code: "NOT_FOUND", message: "Course not found." }
      });
    }
    const existingCourse = existingRows[0];

    const {
      title,
      code,
      slug,
      price,
      description,
      shortDescription,
      categoryId,
      teacherId,
      sessionsCount,
      status,
      image,
      startDate,
      endDate,
      syllabusJson,
      syllabus,
      isPublished,
      approvalStatus
    } = req.body;

    if (title !== undefined && (!String(title).trim())) {
      return res.status(400).json({
        success: false,
        error: { code: "MISSING_TITLE", message: "Course title cannot be empty." }
      });
    }

    if (sessionsCount !== undefined && sessionsCount !== null) {
      const numSessions = Number(sessionsCount);
      if (isNaN(numSessions) || !Number.isFinite(numSessions) || numSessions < 1) {
        return res.status(400).json({
          success: false,
          error: { code: "INVALID_SESSIONS_COUNT", message: "Total sessions must be a positive number (at least 1)." }
        });
      }
    }

    if (code !== undefined && String(code).trim()) {
      const trimmedCode = String(code).trim();
      const [dupCode]: [any[], any] = await query(
        "SELECT id FROM courses WHERE code = ? AND id != ? AND deleted_at IS NULL LIMIT 1",
        [trimmedCode, id]
      );
      if (dupCode.length > 0) {
        return res.status(409).json({
          success: false,
          error: { code: "DUPLICATE_CODE", message: `Course code "${trimmedCode}" is already used by another course.` }
        });
      }
    }

    if (teacherId !== undefined && teacherId !== null && String(teacherId).trim() !== "") {
      const [tRows]: [any[], any] = await query(
        "SELECT id FROM users WHERE id = ? AND role_id = 2 AND deleted_at IS NULL",
        [String(teacherId).trim()]
      );
      if (tRows.length === 0) {
        return res.status(400).json({
          success: false,
          error: { code: "INVALID_TEACHER", message: "Selected user is not an active instructor." }
        });
      }
    }

    if (categoryId !== undefined && categoryId !== null) {
      const numCat = Number(categoryId);
      const [catRows]: [any[], any] = await query("SELECT id FROM course_categories WHERE id = ?", [numCat]);
      if (catRows.length === 0) {
        return res.status(400).json({
          success: false,
          error: { code: "INVALID_CATEGORY", message: "Selected course category does not exist." }
        });
      }
    }

    const effectiveStartDate = startDate !== undefined
      ? (startDate ? String(startDate).substring(0, 10) : null)
      : (existingCourse.start_date ? (existingCourse.start_date instanceof Date ? existingCourse.start_date.toISOString().split("T")[0] : String(existingCourse.start_date).split("T")[0]) : null);
    const effectiveEndDate = endDate !== undefined
      ? (endDate ? String(endDate).substring(0, 10) : null)
      : (existingCourse.end_date ? (existingCourse.end_date instanceof Date ? existingCourse.end_date.toISOString().split("T")[0] : String(existingCourse.end_date).split("T")[0]) : null);

    if (effectiveStartDate && effectiveEndDate && effectiveEndDate < effectiveStartDate) {
      return res.status(400).json({
        success: false,
        error: { code: "INVALID_DATE_RANGE", message: "Course end date cannot be earlier than start date." }
      });
    }

    const incomingSyllabusRaw = syllabusJson !== undefined ? syllabusJson : syllabus;
    let syllabusStr: string | undefined = undefined;
    if (incomingSyllabusRaw !== undefined) {
      let parsedSyl: any[] = [];
      if (Array.isArray(incomingSyllabusRaw)) {
        parsedSyl = incomingSyllabusRaw;
      } else if (typeof incomingSyllabusRaw === "string") {
        try {
          parsedSyl = JSON.parse(incomingSyllabusRaw);
        } catch {
          parsedSyl = [];
        }
      }
      const validModules = Array.isArray(parsedSyl)
        ? parsedSyl.filter((m: any) => m && typeof m.title === "string" && m.title.trim().length > 0)
        : [];
      if (validModules.length === 0) {
        return res.status(400).json({
          success: false,
          error: { code: "MISSING_SYLLABUS", message: "Course must contain at least one valid syllabus module." }
        });
      }
      syllabusStr = JSON.stringify(validModules);
    }

    const isPub = isPublished !== undefined ? Boolean(isPublished) : (status === "Published" ? true : undefined);
    const nextStatus = status || (isPub !== undefined ? (isPub ? "Published" : "Active") : null);

    await query(`
      UPDATE courses
      SET title = COALESCE(?, title),
          code = COALESCE(?, code),
          slug = COALESCE(?, slug),
          price = COALESCE(?, price),
          description = CASE WHEN ? = 1 THEN ? ELSE description END,
          short_description = CASE WHEN ? = 1 THEN ? ELSE short_description END,
          category_id = COALESCE(?, category_id),
          teacher_id = CASE WHEN ? = 1 THEN ? ELSE teacher_id END,
          sessions_count = COALESCE(?, sessions_count),
          status = COALESCE(?, status),
          image = CASE WHEN ? = 1 THEN ? ELSE image END,
          start_date = CASE WHEN ? = 1 THEN ? ELSE start_date END,
          end_date = CASE WHEN ? = 1 THEN ? ELSE end_date END,
          syllabus_json = COALESCE(?, syllabus_json),
          is_published = COALESCE(?, is_published),
          approval_status = COALESCE(?, approval_status)
      WHERE id = ?
    `, [
      title !== undefined ? String(title).trim() : null,
      code !== undefined && String(code).trim() ? String(code).trim() : null,
      slug !== undefined && String(slug).trim() ? String(slug).trim() : null,
      price !== undefined ? (typeof price === "number" ? `$${price}` : String(price).trim() || "$0") : null,
      description !== undefined ? 1 : 0,
      description !== undefined ? description : null,
      shortDescription !== undefined ? 1 : 0,
      shortDescription !== undefined ? shortDescription : null,
      categoryId ? Number(categoryId) : null,
      teacherId !== undefined ? 1 : 0,
      teacherId ? String(teacherId).trim() : null,
      sessionsCount !== undefined && sessionsCount !== null ? Math.round(Number(sessionsCount)) : null,
      nextStatus,
      image !== undefined ? 1 : 0,
      image || null,
      startDate !== undefined ? 1 : 0,
      effectiveStartDate,
      endDate !== undefined ? 1 : 0,
      effectiveEndDate,
      syllabusStr !== undefined ? syllabusStr : null,
      isPub !== undefined ? (isPub ? 1 : 0) : null,
      approvalStatus || null,
      id
    ]);

    // Fetch updated course record to return and sync with cms_classes
    const [updatedRows]: [any[], any] = await query(`
      SELECT c.*, cat.name as category_name, u.name as teacher_name, u.email as teacher_email, u.avatar_url as teacher_avatar,
             (
               SELECT COUNT(*)
               FROM enrollments e
               INNER JOIN users stu ON e.student_id = stu.id
               WHERE e.course_id = c.id AND stu.deleted_at IS NULL
             ) as real_students_count
      FROM courses c
      LEFT JOIN course_categories cat ON c.category_id = cat.id
      LEFT JOIN users u ON c.teacher_id = u.id
      WHERE c.id = ?
    `, [id]);

    const updated = updatedRows[0];
    let updatedSyllabus: any[] = [];
    if (updated.syllabus_json) {
      try {
        updatedSyllabus = typeof updated.syllabus_json === "string" ? JSON.parse(updated.syllabus_json) : updated.syllabus_json;
      } catch {
        updatedSyllabus = [];
      }
    }

    const updatedPub = Boolean(updated.is_published || updated.status === "Published");

    // Synchronize cms_classes
    await query(`
      INSERT INTO cms_classes (id, course_image, course_name, instructor, price, description, sessions, status, display_order, tags_json, syllabus_json)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
      ON DUPLICATE KEY UPDATE
        course_image = VALUES(course_image),
        course_name = VALUES(course_name),
        instructor = VALUES(instructor),
        price = VALUES(price),
        description = VALUES(description),
        sessions = VALUES(sessions),
        status = VALUES(status),
        syllabus_json = VALUES(syllabus_json)
    `, [
      updated.id,
      updated.image || "",
      updated.title,
      updated.teacher_name || "Unassigned",
      updated.price || "$0",
      updated.description || "",
      updated.sessions_count || 12,
      updatedPub ? "Published" : "Draft",
      JSON.stringify([updated.category_name || "Engineering", "Academy"]),
      JSON.stringify(updatedSyllabus)
    ]).catch(() => {});

    // Audit log
    await query("INSERT INTO activity_logs (user_id, action, details) VALUES (?, 'UpdateCourse', ?)", [
      req.user!.id,
      `Updated course configuration for "${updated.title}"`
    ]);

    const formattedUpdated = {
      id: updated.id,
      title: updated.title,
      courseName: updated.title,
      code: updated.code,
      slug: updated.slug,
      price: updated.price || "$0",
      description: updated.description || "",
      shortDescription: updated.short_description || updated.description || "",
      categoryId: updated.category_id,
      categoryName: updated.category_name || "General",
      teacherId: updated.teacher_id,
      instructor: updated.teacher_name || "Unassigned",
      teacherName: updated.teacher_name || "Unassigned",
      teacherAvatar: updated.teacher_avatar || "",
      teacherEmail: updated.teacher_email || "",
      studentsCount: Number(updated.real_students_count ?? 0),
      sessionsCount: Number(updated.sessions_count || 12),
      sessions: Number(updated.sessions_count || 12),
      progress: updated.progress || 0,
      status: updated.status,
      image: updated.image || "",
      courseImage: updated.image || "",
      startDate: updated.start_date ? (updated.start_date instanceof Date ? updated.start_date.toISOString().split("T")[0] : String(updated.start_date).split("T")[0]) : "",
      endDate: updated.end_date ? (updated.end_date instanceof Date ? updated.end_date.toISOString().split("T")[0] : String(updated.end_date).split("T")[0]) : "",
      syllabusJson: updatedSyllabus,
      syllabus: updatedSyllabus,
      isPublished: updatedPub,
      approvalStatus: updated.approval_status || "Approved"
    };

    return res.json({
      success: true,
      data: formattedUpdated,
      message: "Course updated successfully in database."
    });
  } catch (err: any) {
    console.error("[Update Course Error]:", err);
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// PATCH /api/admin/courses/:id/publish (Toggle Course Publishing to Landing Page)
router.patch("/courses/:id/publish", async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const [existing]: [any[], any] = await query("SELECT id, title FROM courses WHERE id = ? AND deleted_at IS NULL", [id]);
    if (existing.length === 0) {
      return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Course not found." } });
    }

    const { isPublished } = req.body;
    const pubVal = isPublished ? 1 : 0;
    const newStatus = isPublished ? "Published" : "Active";

    await query("UPDATE courses SET is_published = ?, status = ? WHERE id = ?", [pubVal, newStatus, id]);
    await query("UPDATE cms_classes SET status = ? WHERE id = ?", [isPublished ? "Published" : "Draft", id]).catch(() => {});
    await query("INSERT INTO activity_logs (user_id, action, details) VALUES (?, 'TogglePublish', ?)", [
      req.user!.id,
      `Course ${id} publication set to: ${isPublished ? 'Published (Live on Landing)' : 'Unpublished (Draft)'}`
    ]);

    return res.json({
      success: true,
      isPublished: Boolean(isPublished),
      status: newStatus,
      message: isPublished ? "Course is now published on landing page." : "Course unpublished from landing page."
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// POST /api/admin/courses/:id/syllabus (Update Course Syllabus in Database)
router.post("/courses/:id/syllabus", async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const [existing]: [any[], any] = await query("SELECT id, title FROM courses WHERE id = ? AND deleted_at IS NULL", [id]);
    if (existing.length === 0) {
      return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Course not found." } });
    }

    const { syllabus } = req.body;
    const syllabusList = Array.isArray(syllabus)
      ? syllabus.filter((m: any) => m && typeof m.title === "string" && m.title.trim().length > 0)
      : [];

    if (syllabusList.length === 0) {
      return res.status(400).json({
        success: false,
        error: { code: "INVALID_SYLLABUS", message: "Please provide at least one syllabus module with a valid title." }
      });
    }

    const syllabusStr = JSON.stringify(syllabusList);

    await query("UPDATE courses SET syllabus_json = ? WHERE id = ?", [syllabusStr, id]);
    await query("UPDATE cms_classes SET syllabus_json = ? WHERE id = ?", [syllabusStr, id]).catch(() => {});
    await query("INSERT INTO activity_logs (user_id, action, details) VALUES (?, 'UpdateSyllabus', ?)", [
      req.user!.id,
      `Updated syllabus (${syllabusList.length} items) for course ${id}`
    ]);

    return res.json({ success: true, data: syllabusList, message: "Course syllabus synchronized successfully." });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// PATCH /api/admin/courses/:id/approve (Admin Approves Teacher Course Proposal)
router.patch("/courses/:id/approve", async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const [existing]: [any[], any] = await query("SELECT id, title FROM courses WHERE id = ? AND deleted_at IS NULL", [id]);
    if (existing.length === 0) {
      return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Course proposal not found." } });
    }

    const { publish } = req.body;
    const isPub = Boolean(publish);
    const newStatus = isPub ? "Published" : "Active";

    await query(`
      UPDATE courses
      SET approval_status = 'Approved',
          status = ?,
          is_published = ?
      WHERE id = ?
    `, [newStatus, isPub ? 1 : 0, id]);

    await query("INSERT INTO activity_logs (user_id, action, details) VALUES (?, 'ApproveCourse', ?)", [
      req.user!.id,
      `Approved course proposal ${id} (Published: ${isPub ? 'Yes' : 'No'})`
    ]);

    return res.json({
      success: true,
      message: `Course proposal approved successfully${isPub ? ' and published to landing page' : ''}.`
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// Helper to fetch syllabus revisions for a course
async function fetchCourseSyllabusRevisions(courseId: string) {
  try {
    const [rows]: [any[], any] = await query(`
      SELECT r.*,
             t.name as teacher_name,
             rev.name as reviewer_name
      FROM course_syllabus_revisions r
      LEFT JOIN users t ON r.teacher_id = t.id
      LEFT JOIN users rev ON r.reviewed_by = rev.id
      WHERE r.course_id = ?
      ORDER BY r.created_at DESC
    `, [courseId]);

    return (rows || []).map((r: any) => {
      let proposedSyllabus: any[] = [];
      let previousSyllabus: any[] = [];
      try {
        proposedSyllabus = typeof r.proposed_syllabus_json === "string" ? JSON.parse(r.proposed_syllabus_json) : (r.proposed_syllabus_json || []);
      } catch {
        proposedSyllabus = [];
      }
      try {
        previousSyllabus = r.previous_syllabus_json
          ? (typeof r.previous_syllabus_json === "string" ? JSON.parse(r.previous_syllabus_json) : r.previous_syllabus_json)
          : [];
      } catch {
        previousSyllabus = [];
      }
      return {
        id: r.id,
        courseId: r.course_id,
        teacherId: r.teacher_id,
        teacherName: r.teacher_name || "Instructor",
        proposedSyllabus,
        previousSyllabus,
        status: r.status || "Pending",
        rejectionReason: r.rejection_reason || null,
        reviewedBy: r.reviewed_by || null,
        reviewerName: r.reviewer_name || null,
        reviewedAt: r.reviewed_at ? (r.reviewed_at instanceof Date ? r.reviewed_at.toISOString() : String(r.reviewed_at)) : null,
        createdAt: r.created_at ? (r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at)) : "",
        updatedAt: r.updated_at ? (r.updated_at instanceof Date ? r.updated_at.toISOString() : String(r.updated_at)) : ""
      };
    });
  } catch {
    return [];
  }
}

// GET /api/admin/courses/:id/syllabus-revisions (List pending & historical teacher syllabus revisions)
router.get("/courses/:id/syllabus-revisions", async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const [existing]: [any[], any] = await query("SELECT id FROM courses WHERE id = ? AND deleted_at IS NULL", [id]);
    if (existing.length === 0) {
      return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Course not found." } });
    }
    const revisions = await fetchCourseSyllabusRevisions(id);
    return res.json({ success: true, data: revisions });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// PATCH /api/admin/courses/:id/syllabus-revisions/:revisionId/approve (Approve pending syllabus update)
router.patch("/courses/:id/syllabus-revisions/:revisionId/approve", async (req: Request, res: Response) => {
  try {
    const { id, revisionId } = req.params;
    const adminId = req.user!.id;

    const [courseRows]: [any[], any] = await query("SELECT id, title, syllabus_json FROM courses WHERE id = ? AND deleted_at IS NULL", [id]);
    if (courseRows.length === 0) {
      return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Course not found." } });
    }

    const [revRows]: [any[], any] = await query(
      "SELECT * FROM course_syllabus_revisions WHERE id = ? AND course_id = ?",
      [revisionId, id]
    );
    if (revRows.length === 0) {
      return res.status(404).json({ success: false, error: { code: "REVISION_NOT_FOUND", message: "Syllabus revision not found." } });
    }
    const rev = revRows[0];
    if (rev.status !== "Pending") {
      return res.status(400).json({
        success: false,
        error: { code: "ALREADY_REVIEWED", message: `This syllabus revision has already been ${rev.status.toLowerCase()}.` }
      });
    }

    const proposedStr = typeof rev.proposed_syllabus_json === "string"
      ? rev.proposed_syllabus_json
      : JSON.stringify(rev.proposed_syllabus_json || []);

    let parsedProposed: any[] = [];
    try {
      parsedProposed = JSON.parse(proposedStr);
    } catch {
      parsedProposed = [];
    }

    if (!Array.isArray(parsedProposed) || parsedProposed.length === 0) {
      return res.status(400).json({
        success: false,
        error: { code: "INVALID_SYLLABUS", message: "Proposed syllabus revision is empty or invalid." }
      });
    }

    // Apply approved syllabus to official course record and CMS landing mirror
    await query("UPDATE courses SET syllabus_json = ? WHERE id = ?", [proposedStr, id]);
    await query("UPDATE cms_classes SET syllabus_json = ? WHERE id = ?", [proposedStr, id]).catch(() => {});

    // Mark revision as Approved
    await query(`
      UPDATE course_syllabus_revisions
      SET status = 'Approved', reviewed_by = ?, reviewed_at = NOW(), rejection_reason = NULL
      WHERE id = ?
    `, [adminId, revisionId]);

    // Notify teacher
    if (rev.teacher_id) {
      await query(`
        INSERT INTO notifications (user_id, type, title, message)
        VALUES (?, 'system', ?, ?)
      `, [
        rev.teacher_id,
        `Syllabus Approved: ${courseRows[0].title}`,
        `Your proposed syllabus update for "${courseRows[0].title}" has been approved by an administrator and is now live.`
      ]).catch(() => {});
    }

    await query("INSERT INTO activity_logs (user_id, action, details) VALUES (?, 'ApproveSyllabusRevision', ?)", [
      adminId,
      `Approved syllabus revision ${revisionId} (${parsedProposed.length} modules) for course "${courseRows[0].title}" (${id})`
    ]).catch(() => {});

    return res.json({
      success: true,
      data: {
        revisionId,
        courseId: id,
        status: "Approved",
        syllabus: parsedProposed
      },
      message: "Syllabus revision approved and applied to the official course curriculum."
    });
  } catch (err: any) {
    console.error("[Approve Syllabus Revision Error]:", err);
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// PATCH /api/admin/courses/:id/syllabus-revisions/:revisionId/reject (Reject pending syllabus update with required reason)
router.patch("/courses/:id/syllabus-revisions/:revisionId/reject", async (req: Request, res: Response) => {
  try {
    const { id, revisionId } = req.params;
    const adminId = req.user!.id;
    const reason = String(req.body?.reason || req.body?.rejectionReason || "").trim();

    if (!reason) {
      return res.status(400).json({
        success: false,
        error: { code: "MISSING_REJECTION_REASON", message: "A rejection reason is required when rejecting a syllabus revision." }
      });
    }

    const [courseRows]: [any[], any] = await query("SELECT id, title FROM courses WHERE id = ? AND deleted_at IS NULL", [id]);
    if (courseRows.length === 0) {
      return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Course not found." } });
    }

    const [revRows]: [any[], any] = await query(
      "SELECT * FROM course_syllabus_revisions WHERE id = ? AND course_id = ?",
      [revisionId, id]
    );
    if (revRows.length === 0) {
      return res.status(404).json({ success: false, error: { code: "REVISION_NOT_FOUND", message: "Syllabus revision not found." } });
    }
    const rev = revRows[0];
    if (rev.status !== "Pending") {
      return res.status(400).json({
        success: false,
        error: { code: "ALREADY_REVIEWED", message: `This syllabus revision has already been ${rev.status.toLowerCase()}.` }
      });
    }

    // Keep official courses.syllabus_json completely unchanged
    await query(`
      UPDATE course_syllabus_revisions
      SET status = 'Rejected', rejection_reason = ?, reviewed_by = ?, reviewed_at = NOW()
      WHERE id = ?
    `, [reason, adminId, revisionId]);

    if (rev.teacher_id) {
      await query(`
        INSERT INTO notifications (user_id, type, title, message)
        VALUES (?, 'system', ?, ?)
      `, [
        rev.teacher_id,
        `Syllabus Update Rejected: ${courseRows[0].title}`,
        `Your proposed syllabus update for "${courseRows[0].title}" was rejected. Reason: ${reason}`
      ]).catch(() => {});
    }

    await query("INSERT INTO activity_logs (user_id, action, details) VALUES (?, 'RejectSyllabusRevision', ?)", [
      adminId,
      `Rejected syllabus revision ${revisionId} for course "${courseRows[0].title}" (${id}). Reason: ${reason}`
    ]).catch(() => {});

    return res.json({
      success: true,
      data: {
        revisionId,
        courseId: id,
        status: "Rejected",
        rejectionReason: reason
      },
      message: "Syllabus revision rejected. The approved syllabus remains unchanged."
    });
  } catch (err: any) {
    console.error("[Reject Syllabus Revision Error]:", err);
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// PATCH /api/admin/courses/:id/reject (Admin Rejects Teacher Course Proposal with required reason)
router.patch("/courses/:id/reject", async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const adminId = req.user!.id;
    const adminName = req.user!.name || "Administrator";
    const reason = String(req.body?.reason || req.body?.rejectionReason || req.body?.notes || "").trim();

    if (!reason) {
      return res.status(400).json({
        success: false,
        error: {
          code: "MISSING_REJECTION_REASON",
          message: "Please provide a clear rejection reason before rejecting this course proposal."
        }
      });
    }

    const [existing]: [any[], any] = await query(
      "SELECT id, title, teacher_id, requested_by, rejection_history_json FROM courses WHERE id = ? AND deleted_at IS NULL",
      [id]
    );
    if (existing.length === 0) {
      return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Course proposal not found." } });
    }

    const course = existing[0];
    let history: any[] = [];
    if (course.rejection_history_json) {
      try {
        history = typeof course.rejection_history_json === "string"
          ? JSON.parse(course.rejection_history_json)
          : course.rejection_history_json;
      } catch {
        history = [];
      }
    }
    const rejectedAtIso = new Date().toISOString();
    history.push({
      reason,
      rejectedAt: rejectedAtIso,
      rejectedBy: adminId,
      rejectedByName: adminName
    });

    await query(`
      UPDATE courses
      SET approval_status = 'Rejected',
          status = 'Inactive',
          is_published = 0,
          rejection_reason = ?,
          rejected_at = NOW(),
          rejected_by = ?,
          rejection_history_json = ?
      WHERE id = ?
    `, [reason, adminId, JSON.stringify(history), id]);

    await query("UPDATE cms_classes SET status = 'Draft' WHERE id = ?", [id]).catch(() => {});

    const teacherUserId = course.requested_by || course.teacher_id;
    if (teacherUserId) {
      await query(`
        INSERT INTO notifications (user_id, type, title, message)
        VALUES (?, 'system', ?, ?)
      `, [
        teacherUserId,
        `Course Proposal Rejected: ${course.title}`,
        `Your course proposal "${course.title}" was rejected by an administrator. Reason: ${reason}`
      ]).catch(() => {});
    }

    await query("INSERT INTO activity_logs (user_id, action, details) VALUES (?, 'RejectCourse', ?)", [
      adminId,
      `Rejected course proposal "${course.title}" (${id}). Reason: ${reason}`
    ]).catch(() => {});

    return res.json({
      success: true,
      data: {
        id,
        approvalStatus: "Rejected",
        rejectionReason: reason,
        rejectedAt: rejectedAtIso,
        rejectedBy: adminId,
        rejectionHistory: history
      },
      message: "Course proposal rejected and instructor notified."
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// DELETE /api/admin/courses/:id (Soft delete course while preserving enrollments, lessons, assignments, exams, and certificates)
router.delete("/courses/:id", async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const [existing]: [any[], any] = await query("SELECT id, title FROM courses WHERE id = ? AND deleted_at IS NULL", [id]);
    if (existing.length === 0) {
      return res.status(404).json({
        success: false,
        error: { code: "NOT_FOUND", message: "Course not found or already deleted." }
      });
    }

    const courseTitle = existing[0].title;

    // Inspect related academic records to preserve data integrity (no destructive cascading delete)
    const [enrollCountRows]: [any[], any] = await query("SELECT COUNT(*) as count FROM enrollments WHERE course_id = ?", [id]);
    const [lessonCountRows]: [any[], any] = await query("SELECT COUNT(*) as count FROM lessons WHERE course_id = ?", [id]);
    const [assignCountRows]: [any[], any] = await query("SELECT COUNT(*) as count FROM assignments WHERE course_id = ? AND deleted_at IS NULL", [id]);
    const [examCountRows]: [any[], any] = await query("SELECT COUNT(*) as count FROM exams WHERE course_id = ?", [id]);
    const [sessionCountRows]: [any[], any] = await query("SELECT COUNT(*) as count FROM sessions WHERE course_id = ? AND deleted_at IS NULL", [id]);
    const [certCountRows]: [any[], any] = await query("SELECT COUNT(*) as count FROM certificates WHERE course_id = ?", [id]);

    const preservedRelations = {
      enrollments: Number(enrollCountRows[0]?.count || 0),
      lessons: Number(lessonCountRows[0]?.count || 0),
      assignments: Number(assignCountRows[0]?.count || 0),
      exams: Number(examCountRows[0]?.count || 0),
      sessions: Number(sessionCountRows[0]?.count || 0),
      certificates: Number(certCountRows[0]?.count || 0)
    };

    // Soft-delete course and unpublish from landing page while keeping all student academic records intact
    await query("UPDATE courses SET deleted_at = NOW(), status = 'Inactive', is_published = 0 WHERE id = ?", [id]);
    await query("UPDATE cms_classes SET status = 'Draft' WHERE id = ?", [id]).catch(() => {});

    await query("INSERT INTO activity_logs (user_id, action, details) VALUES (?, 'DeleteCourse', ?)", [
      req.user!.id,
      `Archived/deleted course "${courseTitle}" (${id}) from active catalog (preserved ${preservedRelations.enrollments} enrollments, ${preservedRelations.assignments} assignments, ${preservedRelations.exams} exams)`
    ]);

    return res.json({
      success: true,
      data: { id, preservedRelations },
      message: `Course "${courseTitle}" removed from active catalog. Related academic records (${preservedRelations.enrollments} enrollments, ${preservedRelations.lessons} lessons, ${preservedRelations.assignments} assignments, ${preservedRelations.exams} exams) were safely preserved.`
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// PUT /api/admin/courses/:id/teacher (Assign or change course teacher)
router.put("/courses/:id/teacher", async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const [existing]: [any[], any] = await query("SELECT id FROM courses WHERE id = ? AND deleted_at IS NULL", [id]);
    if (existing.length === 0) {
      return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Course not found." } });
    }

    const { teacherId } = req.body;
    let teacherName = "Unassigned";

    if (teacherId) {
      const [tRows]: [any[], any] = await query("SELECT id, name FROM users WHERE id = ? AND role_id = 2 AND deleted_at IS NULL", [teacherId]);
      if (tRows.length === 0) {
        return res.status(400).json({ success: false, error: { code: "INVALID_TEACHER", message: "Selected user is not an active instructor." } });
      }
      teacherName = tRows[0].name;
    }

    await query("UPDATE courses SET teacher_id = ? WHERE id = ?", [teacherId || null, id]);
    await query("UPDATE cms_classes SET instructor = ? WHERE id = ?", [teacherName, id]).catch(() => {});

    return res.json({ success: true, message: "Course instructor updated successfully." });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// GET /api/admin/courses/:id/available-students (Students who can be added to course)
router.get("/courses/:id/available-students", async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const [rows]: [any[], any] = await query(`
      SELECT u.id, u.name, u.email, u.avatar_url, u.phone
      FROM users u
      WHERE u.role_id = 3 AND u.deleted_at IS NULL
        AND u.id NOT IN (SELECT student_id FROM enrollments WHERE course_id = ?)
      ORDER BY u.name ASC
    `, [id]);
    return res.json({ success: true, data: rows });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// POST /api/admin/courses/:id/enroll (Admin enrolls a student)
router.post("/courses/:id/enroll", async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { studentId, seasonId } = req.body;

    if (!studentId) {
      return res.status(400).json({ success: false, error: { code: "MISSING_STUDENT", message: "Please select a student to enroll." } });
    }

    const [cRows]: [any[], any] = await query("SELECT id, title FROM courses WHERE id = ? AND deleted_at IS NULL", [id]);
    if (cRows.length === 0) {
      return res.status(404).json({ success: false, error: { code: "COURSE_NOT_FOUND", message: "Course not found." } });
    }
    const courseTitle = cRows[0].title;

    // Verify student exists
    const [uRows]: [any[], any] = await query("SELECT id, name, email FROM users WHERE id = ? AND deleted_at IS NULL", [studentId]);
    if (uRows.length === 0) {
      return res.status(404).json({ success: false, error: { code: "STUDENT_NOT_FOUND", message: "Student not found." } });
    }

    // Check duplicate
    const [existing]: [any[], any] = await query("SELECT id FROM enrollments WHERE course_id = ? AND student_id = ?", [id, studentId]);
    if (existing.length > 0) {
      return res.status(400).json({ success: false, error: { code: "ALREADY_ENROLLED", message: "Student is already enrolled in this course." } });
    }

    await query(`
      INSERT INTO enrollments (student_id, course_id, season_id, status, joined_date, progress, attendance_percentage, avg_grade)
      VALUES (?, ?, ?, 'Active', CURDATE(), 0, 0.00, 0.00)
    `, [studentId, id, seasonId || null]);

    // Synchronize exact students_count from enrollments
    await query(`
      UPDATE courses
      SET students_count = (
        SELECT COUNT(*) FROM enrollments e INNER JOIN users u ON e.student_id = u.id WHERE e.course_id = ? AND u.deleted_at IS NULL
      )
      WHERE id = ?
    `, [id, id]);

    // Notify student
    await query(`
      INSERT INTO notifications (user_id, type, title, message)
      VALUES (?, 'system', ?, ?)
    `, [studentId, `Enrolled in ${courseTitle}`, `An administrator has enrolled you in ${courseTitle}. Access your materials in My Courses.`]);

    return res.status(201).json({
      success: true,
      message: `Enrolled ${uRows[0].name} in ${courseTitle} successfully.`
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// DELETE /api/admin/courses/:id/enroll/:studentId (Admin removes student from course)
router.delete("/courses/:id/enroll/:studentId", async (req: Request, res: Response) => {
  try {
    const { id, studentId } = req.params;
    await query("DELETE FROM enrollments WHERE course_id = ? AND student_id = ?", [id, studentId]);
    await query(`
      UPDATE courses
      SET students_count = (
        SELECT COUNT(*) FROM enrollments e INNER JOIN users u ON e.student_id = u.id WHERE e.course_id = ? AND u.deleted_at IS NULL
      )
      WHERE id = ?
    `, [id, id]);

    return res.json({ success: true, message: "Student removed from course." });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// GET /api/admin/courses/:id/lessons (Get course syllabus)
router.get("/courses/:id/lessons", async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const [rows]: [any[], any] = await query(`
      SELECT id, title, description, duration, lesson_order, is_preview, status, video_url
      FROM lessons
      WHERE course_id = ?
      ORDER BY lesson_order ASC
    `, [id]);
    return res.json({ success: true, data: rows });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// POST /api/admin/courses/:id/lessons (Add lesson to syllabus)
router.post("/courses/:id/lessons", async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { title, description, duration, lessonOrder, isPreview, videoUrl } = req.body;

    if (!title || !title.trim()) {
      return res.status(400).json({ success: false, error: { code: "MISSING_TITLE", message: "Lesson title is required." } });
    }

    const lessonId = `lsn-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`;
    const order = lessonOrder ? Number(lessonOrder) : 1;

    await query(`
      INSERT INTO lessons (id, course_id, title, description, duration, lesson_order, is_preview, status, video_url)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'Published', ?)
    `, [
      lessonId,
      id,
      title.trim(),
      description || "",
      duration || "45 mins",
      order,
      isPreview ? 1 : 0,
      videoUrl || null
    ]);

    return res.status(201).json({
      success: true,
      data: {
        id: lessonId,
        title: title.trim(),
        duration: duration || "45 mins",
        lessonOrder: order
      },
      message: "Lesson added to course syllabus."
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// PUT /api/admin/courses/:id/lessons/:lessonId (Update syllabus lesson)
router.put("/courses/:id/lessons/:lessonId", async (req: Request, res: Response) => {
  try {
    const { lessonId } = req.params;
    const { title, description, duration, lessonOrder, isPreview, videoUrl } = req.body;

    await query(`
      UPDATE lessons
      SET title = COALESCE(?, title),
          description = COALESCE(?, description),
          duration = COALESCE(?, duration),
          lesson_order = COALESCE(?, lesson_order),
          is_preview = COALESCE(?, is_preview),
          video_url = COALESCE(?, video_url)
      WHERE id = ?
    `, [
      title ? title.trim() : null,
      description !== undefined ? description : null,
      duration || null,
      lessonOrder ? Number(lessonOrder) : null,
      isPreview !== undefined ? (isPreview ? 1 : 0) : null,
      videoUrl !== undefined ? videoUrl : null,
      lessonId
    ]);

    return res.json({ success: true, message: "Lesson updated successfully." });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// DELETE /api/admin/courses/:id/lessons/:lessonId (Delete lesson)
router.delete("/courses/:id/lessons/:lessonId", async (req: Request, res: Response) => {
  try {
    const { lessonId } = req.params;
    await query("DELETE FROM lessons WHERE id = ?", [lessonId]);
    return res.json({ success: true, message: "Lesson removed from syllabus." });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// -------------------------------------------------------------
// COURSE WORKSPACE EXTENSIONS: RESOURCES, ASSIGNMENTS, DISCUSSIONS, FEEDBACK
// -------------------------------------------------------------

// 1. COURSE RESOURCES (GET, POST, PUT, DELETE)
router.get("/courses/:id/resources", async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const [cRows]: [any[], any] = await query("SELECT id FROM courses WHERE id = ? AND deleted_at IS NULL", [id]);
    if (cRows.length === 0) {
      return res.status(404).json({ success: false, error: { code: "COURSE_NOT_FOUND", message: "Course not found." } });
    }
    const resources = await fetchCourseResources(id);
    return res.json({ success: true, data: resources });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

router.post("/courses/:id/resources", handleUpload(uploadResourceFile.single("file")), async (req: Request, res: Response) => {
  const file = req.file;
  try {
    const { id } = req.params;
    const [cRows]: [any[], any] = await query("SELECT id, title, teacher_id FROM courses WHERE id = ? AND deleted_at IS NULL", [id]);
    if (cRows.length === 0) {
      cleanupUploadedFiles(file);
      return res.status(404).json({ success: false, error: { code: "COURSE_NOT_FOUND", message: "Course not found." } });
    }

    const course = cRows[0];
    const { title, description, externalUrl, resourceUrl, fileType, category, visibility } = req.body;

    if (!title || !String(title).trim()) {
      cleanupUploadedFiles(file);
      return res.status(400).json({ success: false, error: { code: "MISSING_TITLE", message: "Resource title is required." } });
    }

    const resolvedExternalUrl = (externalUrl || resourceUrl || "").trim();
    if (!file && !resolvedExternalUrl) {
      return res.status(400).json({
        success: false,
        error: { code: "MISSING_ASSET", message: "Please upload a file or provide an external resource URL." }
      });
    }

    const resId = `res-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`;
    const effectiveTeacherId = course.teacher_id || req.user!.id;
    const resolvedType = fileType
      ? String(fileType).trim().toLowerCase()
      : file
        ? (file.originalname.split(".").pop()?.toLowerCase() || file.mimetype.split("/")[1] || "file")
        : "link";
    const resolvedSize = file ? formatBytesLabel(file.size) : "External Link";
    const resolvedFilePath = file ? `/uploads/resources/${file.filename}` : (resolvedExternalUrl || null);
    const resolvedFileName = file ? file.originalname : (resolvedExternalUrl ? "External Resource" : null);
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
      id,
      effectiveTeacherId,
      resolvedFileName,
      file ? file.filename : null,
      resolvedFilePath,
      resolvedFilePath,
      resolvedExternalUrl || null,
      resolvedType,
      file ? file.mimetype : null,
      resolvedCategory,
      resolvedSize,
      resolvedVisibility
    ]);

    await query("INSERT INTO activity_logs (user_id, action, details) VALUES (?, 'AddCourseResource', ?)", [
      req.user!.id,
      `Added resource "${String(title).trim()}" to course "${course.title}" (${id})`
    ]);

    const updatedResources = await fetchCourseResources(id);
    const created = updatedResources.find((r: any) => r.id === resId) || updatedResources[0];

    return res.status(201).json({
      success: true,
      data: created,
      message: "Resource added to course successfully."
    });
  } catch (err: any) {
    cleanupUploadedFiles(file);
    console.error("[Add Course Resource Error]:", err);
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

router.put("/courses/:id/resources/:resourceId", handleUpload(uploadResourceFile.single("file")), async (req: Request, res: Response) => {
  try {
    const { id, resourceId } = req.params;
    const [existingRows]: [any[], any] = await query(
      "SELECT * FROM resources WHERE id = ? AND course_id = ? AND deleted_at IS NULL",
      [resourceId, id]
    );
    if (existingRows.length === 0) {
      return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Resource not found for this course." } });
    }

    const existing = existingRows[0];
    const { title, description, externalUrl, resourceUrl, fileType, visibility } = req.body;
    const file = req.file;

    if (title !== undefined && !String(title).trim()) {
      return res.status(400).json({ success: false, error: { code: "MISSING_TITLE", message: "Resource title cannot be empty." } });
    }

    const nextTitle = title !== undefined ? String(title).trim() : existing.title;
    const nextDescription = description !== undefined ? (String(description).trim() || null) : existing.description;
    const incomingUrl = externalUrl !== undefined ? String(externalUrl).trim() : (resourceUrl !== undefined ? String(resourceUrl).trim() : undefined);
    const nextExternalUrl = incomingUrl !== undefined ? (incomingUrl || null) : existing.external_url;
    const nextFilePath = file
      ? `/uploads/resources/${file.filename}`
      : (incomingUrl !== undefined && incomingUrl ? incomingUrl : existing.file_path);
    const nextFileName = file ? file.originalname : existing.file_name;
    const nextStoredName = file ? file.filename : existing.stored_name;
    const nextFileType = fileType !== undefined && String(fileType).trim()
      ? String(fileType).trim().toLowerCase()
      : file
        ? (file.originalname.split(".").pop()?.toLowerCase() || "file")
        : existing.file_type;
    const nextFileSize = file ? formatBytesLabel(file.size) : existing.file_size;
    const nextMimeType = file ? file.mimetype : existing.mime_type;
    const nextVisibility = visibility === "Hidden" || visibility === "Visible" ? visibility : existing.visibility;

    await query(`
      UPDATE resources
      SET title = ?,
          description = ?,
          file_name = ?,
          stored_name = ?,
          file_path = ?,
          file_url = ?,
          external_url = ?,
          file_type = ?,
          mime_type = ?,
          file_size = ?,
          visibility = ?
      WHERE id = ? AND course_id = ?
    `, [
      nextTitle,
      nextDescription,
      nextFileName,
      nextStoredName,
      nextFilePath,
      nextFilePath,
      nextExternalUrl,
      nextFileType,
      nextMimeType,
      nextFileSize,
      nextVisibility,
      resourceId,
      id
    ]);

    const updatedResources = await fetchCourseResources(id);
    const updated = updatedResources.find((r: any) => r.id === resourceId);

    return res.json({
      success: true,
      data: updated,
      message: "Resource updated successfully."
    });
  } catch (err: any) {
    console.error("[Update Course Resource Error]:", err);
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

router.delete("/courses/:id/resources/:resourceId", async (req: Request, res: Response) => {
  try {
    const { id, resourceId } = req.params;
    const [existingRows]: [any[], any] = await query(
      "SELECT id, title FROM resources WHERE id = ? AND course_id = ? AND deleted_at IS NULL",
      [resourceId, id]
    );
    if (existingRows.length === 0) {
      return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Resource not found for this course." } });
    }

    await query("UPDATE resources SET deleted_at = NOW() WHERE id = ? AND course_id = ?", [resourceId, id]);
    await query("INSERT INTO activity_logs (user_id, action, details) VALUES (?, 'DeleteCourseResource', ?)", [
      req.user!.id,
      `Deleted resource "${existingRows[0].title}" (${resourceId}) from course ${id}`
    ]);

    return res.json({ success: true, message: "Resource deleted successfully." });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// 2. COURSE ASSIGNMENTS (GET, POST, PUT, DELETE)
router.get("/courses/:id/assignments", async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const [cRows]: [any[], any] = await query("SELECT id FROM courses WHERE id = ? AND deleted_at IS NULL", [id]);
    if (cRows.length === 0) {
      return res.status(404).json({ success: false, error: { code: "COURSE_NOT_FOUND", message: "Course not found." } });
    }
    const assignments = await fetchCourseAssignments(id);
    return res.json({ success: true, data: assignments });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

router.post("/courses/:id/assignments", handleUpload(uploadAssignmentFile.single("file")), async (req: Request, res: Response) => {
  const file = req.file;
  try {
    const { id } = req.params;
    const [cRows]: [any[], any] = await query("SELECT id, title, teacher_id FROM courses WHERE id = ? AND deleted_at IS NULL", [id]);
    if (cRows.length === 0) {
      cleanupUploadedFiles(file);
      return res.status(404).json({ success: false, error: { code: "COURSE_NOT_FOUND", message: "Course not found." } });
    }

    const course = cRows[0];
    const { title, description, instructions, publishDate, startDate, dueDate, maxPoints, status, attachmentUrl, attachmentName } = req.body;

    if (!title || !String(title).trim()) {
      cleanupUploadedFiles(file);
      return res.status(400).json({ success: false, error: { code: "MISSING_TITLE", message: "Assignment title is required." } });
    }
    if (!dueDate || !String(dueDate).trim()) {
      cleanupUploadedFiles(file);
      return res.status(400).json({ success: false, error: { code: "MISSING_DUE_DATE", message: "Assignment due date is required." } });
    }

    const cleanPublishDate = (publishDate || startDate)
      ? String(publishDate || startDate).substring(0, 10)
      : new Date().toISOString().split("T")[0];
    const cleanDueDate = String(dueDate).substring(0, 10);

    if (cleanPublishDate && cleanDueDate && cleanDueDate < cleanPublishDate) {
      cleanupUploadedFiles(file);
      return res.status(400).json({
        success: false,
        error: { code: "INVALID_DATE_RANGE", message: "Due date cannot be earlier than the publish/start date." }
      });
    }

    const parsedPoints = maxPoints !== undefined && maxPoints !== null && maxPoints !== "" ? Number(maxPoints) : 100;
    if (isNaN(parsedPoints) || parsedPoints < 1) {
      cleanupUploadedFiles(file);
      return res.status(400).json({
        success: false,
        error: { code: "INVALID_MAX_POINTS", message: "Maximum points must be a positive number." }
      });
    }

    const assignmentId = `asg-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`;
    const effectiveTeacherId = course.teacher_id || req.user!.id;
    const resolvedStatus = status === "Draft" || status === "Archived" ? status : "Published";
    const resolvedAttachmentUrl = file
      ? `/uploads/assignments/${file.filename}`
      : (attachmentUrl && String(attachmentUrl).trim() ? String(attachmentUrl).trim() : null);
    const resolvedAttachmentName = file
      ? file.originalname
      : (attachmentName && String(attachmentName).trim() ? String(attachmentName).trim() : (resolvedAttachmentUrl ? "Assignment Resource" : null));

    await query(`
      INSERT INTO assignments (
        id, course_id, teacher_id, title, description, instructions,
        publish_date, due_date, max_points, status, attachment_url, attachment_name
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `, [
      assignmentId,
      id,
      effectiveTeacherId,
      String(title).trim(),
      description ? String(description).trim() : "",
      instructions ? String(instructions).trim() : null,
      cleanPublishDate,
      cleanDueDate,
      Math.round(parsedPoints),
      resolvedStatus,
      resolvedAttachmentUrl,
      resolvedAttachmentName
    ]);

    if (resolvedAttachmentUrl) {
      await query(`
        INSERT INTO assignment_files (assignment_id, file_name, stored_name, file_path, file_url, file_size, file_type, mime_type)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `, [
        assignmentId,
        resolvedAttachmentName || "Attachment",
        file ? file.filename : null,
        file ? path.join("assignments", file.filename) : null,
        resolvedAttachmentUrl,
        file ? formatBytesLabel(file.size) : "Link",
        file ? (file.originalname.split(".").pop()?.toLowerCase() || "file") : "link",
        file ? file.mimetype : null
      ]).catch(() => {});
    }

    await query("INSERT INTO activity_logs (user_id, action, details) VALUES (?, 'CreateCourseAssignment', ?)", [
      req.user!.id,
      `Created assignment "${String(title).trim()}" (${assignmentId}) for course "${course.title}"`
    ]);

    const updatedAssignments = await fetchCourseAssignments(id);
    const created = updatedAssignments.find((a: any) => a.id === assignmentId) || updatedAssignments[0];

    return res.status(201).json({
      success: true,
      data: created,
      message: "Assignment created successfully."
    });
  } catch (err: any) {
    console.error("[Create Course Assignment Error]:", err);
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

router.put("/courses/:id/assignments/:assignmentId", uploadAssignmentFile.single("file"), async (req: Request, res: Response) => {
  try {
    const { id, assignmentId } = req.params;
    const [existingRows]: [any[], any] = await query(
      "SELECT * FROM assignments WHERE id = ? AND course_id = ? AND deleted_at IS NULL",
      [assignmentId, id]
    );
    if (existingRows.length === 0) {
      return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Assignment not found for this course." } });
    }

    const existing = existingRows[0];
    const { title, description, instructions, publishDate, startDate, dueDate, maxPoints, status, attachmentUrl, attachmentName } = req.body;
    const file = req.file;

    if (title !== undefined && !String(title).trim()) {
      return res.status(400).json({ success: false, error: { code: "MISSING_TITLE", message: "Assignment title cannot be empty." } });
    }

    const existingPub = existing.publish_date
      ? (existing.publish_date instanceof Date ? existing.publish_date.toISOString().split("T")[0] : String(existing.publish_date).split("T")[0])
      : new Date().toISOString().split("T")[0];
    const existingDue = existing.due_date
      ? (existing.due_date instanceof Date ? existing.due_date.toISOString().split("T")[0] : String(existing.due_date).split("T")[0])
      : existingPub;

    const nextPub = (publishDate !== undefined || startDate !== undefined)
      ? String(publishDate || startDate || existingPub).substring(0, 10)
      : existingPub;
    const nextDue = dueDate !== undefined && String(dueDate).trim()
      ? String(dueDate).substring(0, 10)
      : existingDue;

    if (nextPub && nextDue && nextDue < nextPub) {
      return res.status(400).json({
        success: false,
        error: { code: "INVALID_DATE_RANGE", message: "Due date cannot be earlier than the publish/start date." }
      });
    }

    const nextPoints = maxPoints !== undefined && maxPoints !== null && maxPoints !== ""
      ? Math.max(1, Math.round(Number(maxPoints)))
      : existing.max_points;

    const nextStatus = status === "Draft" || status === "Published" || status === "Archived"
      ? status
      : existing.status;

    const nextAttachmentUrl = file
      ? `/uploads/assignments/${file.filename}`
      : (attachmentUrl !== undefined ? (String(attachmentUrl).trim() || null) : existing.attachment_url);
    const nextAttachmentName = file
      ? file.originalname
      : (attachmentName !== undefined ? (String(attachmentName).trim() || null) : existing.attachment_name);

    await query(`
      UPDATE assignments
      SET title = ?,
          description = ?,
          instructions = ?,
          publish_date = ?,
          due_date = ?,
          max_points = ?,
          status = ?,
          attachment_url = ?,
          attachment_name = ?
      WHERE id = ? AND course_id = ?
    `, [
      title !== undefined ? String(title).trim() : existing.title,
      description !== undefined ? String(description).trim() : existing.description,
      instructions !== undefined ? (String(instructions).trim() || null) : existing.instructions,
      nextPub,
      nextDue,
      nextPoints,
      nextStatus,
      nextAttachmentUrl,
      nextAttachmentName,
      assignmentId,
      id
    ]);

    const updatedAssignments = await fetchCourseAssignments(id);
    const updated = updatedAssignments.find((a: any) => a.id === assignmentId);

    return res.json({
      success: true,
      data: updated,
      message: "Assignment updated successfully."
    });
  } catch (err: any) {
    console.error("[Update Course Assignment Error]:", err);
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

router.delete("/courses/:id/assignments/:assignmentId", async (req: Request, res: Response) => {
  try {
    const { id, assignmentId } = req.params;
    const [existingRows]: [any[], any] = await query(
      "SELECT id, title FROM assignments WHERE id = ? AND course_id = ? AND deleted_at IS NULL",
      [assignmentId, id]
    );
    if (existingRows.length === 0) {
      return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Assignment not found for this course." } });
    }

    await query("UPDATE assignments SET deleted_at = NOW() WHERE id = ? AND course_id = ?", [assignmentId, id]);
    await query("INSERT INTO activity_logs (user_id, action, details) VALUES (?, 'DeleteCourseAssignment', ?)", [
      req.user!.id,
      `Deleted assignment "${existingRows[0].title}" (${assignmentId}) from course ${id}`
    ]);

    return res.json({ success: true, message: "Assignment deleted successfully." });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// 3. COURSE DISCUSSIONS (GET, POST TOPIC, POST REPLY, PATCH STATUS, DELETE)
router.get("/courses/:id/discussions", async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const [cRows]: [any[], any] = await query("SELECT id FROM courses WHERE id = ? AND deleted_at IS NULL", [id]);
    if (cRows.length === 0) {
      return res.status(404).json({ success: false, error: { code: "COURSE_NOT_FOUND", message: "Course not found." } });
    }
    const discussions = await fetchCourseDiscussions(id);
    return res.json({ success: true, data: discussions });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

router.post("/courses/:id/discussions", async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const [cRows]: [any[], any] = await query("SELECT id, title FROM courses WHERE id = ? AND deleted_at IS NULL", [id]);
    if (cRows.length === 0) {
      return res.status(404).json({ success: false, error: { code: "COURSE_NOT_FOUND", message: "Course not found." } });
    }

    const { title, text, message } = req.body;
    const bodyText = text !== undefined ? text : message;

    if (!title || !String(title).trim() || !bodyText || !String(bodyText).trim()) {
      return res.status(400).json({
        success: false,
        error: { code: "MISSING_FIELDS", message: "Discussion title and message are required." }
      });
    }

    const threadId = `disc-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`;
    const adminId = req.user!.id;
    const adminName = req.user!.name || "Administrator";
    const friendlyTime = new Date().toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

    await query(`
      INSERT INTO discussion_threads (id, course_id, student_id, student_name, author_role, title, text, time, status)
      VALUES (?, ?, ?, ?, 'Administrator', ?, ?, ?, 'New')
    `, [threadId, id, adminId, adminName, String(title).trim(), String(bodyText).trim(), friendlyTime]);

    const discussions = await fetchCourseDiscussions(id);
    const created = discussions.find((d: any) => d.id === threadId) || discussions[0];

    return res.status(201).json({
      success: true,
      data: created,
      message: "Discussion topic created successfully."
    });
  } catch (err: any) {
    console.error("[Create Course Discussion Error]:", err);
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

router.post("/courses/:id/discussions/:threadId/replies", async (req: Request, res: Response) => {
  try {
    const { id, threadId } = req.params;
    const { text, message } = req.body;
    const replyText = text !== undefined ? text : message;

    if (!replyText || !String(replyText).trim()) {
      return res.status(400).json({
        success: false,
        error: { code: "MISSING_TEXT", message: "Reply message cannot be empty." }
      });
    }

    const [tRows]: [any[], any] = await query(
      "SELECT * FROM discussion_threads WHERE id = ? AND course_id = ? AND deleted_at IS NULL",
      [threadId, id]
    );
    if (tRows.length === 0) {
      return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Discussion thread not found for this course." } });
    }

    const replyId = `rep-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`;
    const adminId = req.user!.id;
    const adminName = req.user!.name || "Administrator";
    const friendlyTime = new Date().toLocaleDateString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });

    await query(`
      INSERT INTO discussion_replies (id, thread_id, sender_id, sender_name, role, time, text)
      VALUES (?, ?, ?, ?, 'Administrator', ?, ?)
    `, [replyId, threadId, adminId, adminName, friendlyTime, String(replyText).trim()]);

    if (tRows[0].status !== "Closed") {
      await query("UPDATE discussion_threads SET status = 'Replied' WHERE id = ?", [threadId]);
    }

    if (tRows[0].student_id && tRows[0].student_id !== adminId) {
      await query(`
        INSERT INTO notifications (user_id, type, title, message)
        VALUES (?, 'Discussion', 'Administrator Replied', ?)
      `, [tRows[0].student_id, `Administrator replied to "${tRows[0].title}"`]).catch(() => {});
    }

    const discussions = await fetchCourseDiscussions(id);
    const updatedThread = discussions.find((d: any) => d.id === threadId);

    return res.status(201).json({
      success: true,
      data: updatedThread,
      message: "Reply posted successfully."
    });
  } catch (err: any) {
    console.error("[Reply Course Discussion Error]:", err);
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

router.patch("/courses/:id/discussions/:threadId/status", async (req: Request, res: Response) => {
  try {
    const { id, threadId } = req.params;
    const { status } = req.body;

    const [tRows]: [any[], any] = await query(
      "SELECT id, status FROM discussion_threads WHERE id = ? AND course_id = ? AND deleted_at IS NULL",
      [threadId, id]
    );
    if (tRows.length === 0) {
      return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Discussion thread not found." } });
    }

    const [replyCountRows]: [any[], any] = await query(
      "SELECT COUNT(*) as cnt FROM discussion_replies WHERE thread_id = ?",
      [threadId]
    );
    const hasReplies = Number(replyCountRows[0]?.cnt || 0) > 0;

    let nextStatus = "New";
    if (status === "Closed") {
      nextStatus = "Closed";
    } else if (status === "Open" || status === "Reopen" || status === "New" || status === "Replied") {
      nextStatus = hasReplies ? "Replied" : "New";
    }

    await query("UPDATE discussion_threads SET status = ? WHERE id = ? AND course_id = ?", [nextStatus, threadId, id]);

    return res.json({
      success: true,
      data: { id: threadId, status: nextStatus },
      message: nextStatus === "Closed" ? "Discussion thread closed." : "Discussion thread reopened."
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

router.delete("/courses/:id/discussions/:threadId", async (req: Request, res: Response) => {
  try {
    const { id, threadId } = req.params;
    const [tRows]: [any[], any] = await query(
      "SELECT id, title FROM discussion_threads WHERE id = ? AND course_id = ? AND deleted_at IS NULL",
      [threadId, id]
    );
    if (tRows.length === 0) {
      return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Discussion thread not found." } });
    }

    await query("UPDATE discussion_threads SET deleted_at = NOW() WHERE id = ? AND course_id = ?", [threadId, id]);
    await query("INSERT INTO activity_logs (user_id, action, details) VALUES (?, 'DeleteCourseDiscussion', ?)", [
      req.user!.id,
      `Deleted discussion "${tRows[0].title}" (${threadId}) from course ${id}`
    ]);

    return res.json({ success: true, message: "Discussion thread deleted successfully." });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// 4. COURSE FEEDBACK (GET, POST, PUT, DELETE - Admin feedback separated from Student feedback)
router.get("/courses/:id/feedback", async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const [cRows]: [any[], any] = await query("SELECT id FROM courses WHERE id = ? AND deleted_at IS NULL", [id]);
    if (cRows.length === 0) {
      return res.status(404).json({ success: false, error: { code: "COURSE_NOT_FOUND", message: "Course not found." } });
    }
    const feedback = await fetchCourseFeedback(id);
    return res.json({ success: true, data: feedback });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

router.post("/courses/:id/feedback", async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const [cRows]: [any[], any] = await query("SELECT id, title FROM courses WHERE id = ? AND deleted_at IS NULL", [id]);
    if (cRows.length === 0) {
      return res.status(404).json({ success: false, error: { code: "COURSE_NOT_FOUND", message: "Course not found." } });
    }

    const { title, content, visibility } = req.body;
    if (!content || !String(content).trim()) {
      return res.status(400).json({
        success: false,
        error: { code: "MISSING_CONTENT", message: "Feedback or note content is required." }
      });
    }

    const feedbackId = `fb-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`;
    const adminId = req.user!.id;
    const adminName = req.user!.name || "Administrator";
    const resolvedVisibility = visibility === "Internal" ? "Internal" : "Visible";

    await query(`
      INSERT INTO course_feedback (
        id, course_id, author_id, author_name, author_role,
        feedback_type, title, content, rating, visibility
      )
      VALUES (?, ?, ?, ?, 'Administrator', 'admin', ?, ?, NULL, ?)
    `, [
      feedbackId,
      id,
      adminId,
      adminName,
      title && String(title).trim() ? String(title).trim() : null,
      String(content).trim(),
      resolvedVisibility
    ]);

    await query("INSERT INTO activity_logs (user_id, action, details) VALUES (?, 'CreateCourseFeedback', ?)", [
      adminId,
      `Added administrator course feedback to "${cRows[0].title}" (${id})`
    ]);

    const feedbackData = await fetchCourseFeedback(id);
    const created = feedbackData.adminFeedback.find((f: any) => f.id === feedbackId) || feedbackData.adminFeedback[0];

    return res.status(201).json({
      success: true,
      data: created,
      message: "Administrator course feedback saved."
    });
  } catch (err: any) {
    console.error("[Create Course Feedback Error]:", err);
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

router.put("/courses/:id/feedback/:feedbackId", async (req: Request, res: Response) => {
  try {
    const { id, feedbackId } = req.params;
    const [existingRows]: [any[], any] = await query(
      "SELECT * FROM course_feedback WHERE id = ? AND course_id = ? AND deleted_at IS NULL",
      [feedbackId, id]
    );
    if (existingRows.length === 0) {
      return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Feedback entry not found." } });
    }

    const existing = existingRows[0];
    if (existing.feedback_type !== "admin") {
      return res.status(403).json({
        success: false,
        error: { code: "STUDENT_FEEDBACK_PROTECTED", message: "Student-submitted feedback is preserved separately and cannot be overwritten by administrator edits." }
      });
    }

    const { title, content, visibility } = req.body;
    if (content !== undefined && !String(content).trim()) {
      return res.status(400).json({
        success: false,
        error: { code: "MISSING_CONTENT", message: "Feedback content cannot be empty." }
      });
    }

    const nextTitle = title !== undefined ? (String(title).trim() || null) : existing.title;
    const nextContent = content !== undefined ? String(content).trim() : existing.content;
    const nextVisibility = visibility === "Internal" || visibility === "Visible" ? visibility : existing.visibility;

    await query(`
      UPDATE course_feedback
      SET title = ?,
          content = ?,
          visibility = ?
      WHERE id = ? AND course_id = ? AND feedback_type = 'admin'
    `, [nextTitle, nextContent, nextVisibility, feedbackId, id]);

    const feedbackData = await fetchCourseFeedback(id);
    const updated = feedbackData.adminFeedback.find((f: any) => f.id === feedbackId);

    return res.json({
      success: true,
      data: updated,
      message: "Administrator course feedback updated."
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

router.delete("/courses/:id/feedback/:feedbackId", async (req: Request, res: Response) => {
  try {
    const { id, feedbackId } = req.params;
    const [existingRows]: [any[], any] = await query(
      "SELECT * FROM course_feedback WHERE id = ? AND course_id = ? AND deleted_at IS NULL",
      [feedbackId, id]
    );
    if (existingRows.length === 0) {
      return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Feedback entry not found." } });
    }

    if (existingRows[0].feedback_type !== "admin") {
      return res.status(403).json({
        success: false,
        error: { code: "STUDENT_FEEDBACK_PROTECTED", message: "Student-submitted feedback records are preserved separately." }
      });
    }

    await query("UPDATE course_feedback SET deleted_at = NOW() WHERE id = ? AND course_id = ? AND feedback_type = 'admin'", [feedbackId, id]);
    return res.json({ success: true, message: "Administrator course feedback deleted." });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// -------------------------------------------------------------
// EXAMS MANAGEMENT, BUILDER & GRADING FOR ADMINISTRATOR
// -------------------------------------------------------------

// GET /api/admin/exams (List all exams with real derived statistics)
router.get("/exams", async (req: Request, res: Response) => {
  try {
    const [rows]: [any[], any] = await query(`
      SELECT e.*, c.title as course_title, c.teacher_id as course_teacher_id, u.name as teacher_name
      FROM exams e
      LEFT JOIN courses c ON e.course_id = c.id
      LEFT JOIN users u ON COALESCE(e.teacher_id, c.teacher_id) = u.id
      WHERE e.deleted_at IS NULL
      ORDER BY e.created_at DESC
    `);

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

// GET /api/admin/exams/:id (Full exam builder payload including questions & options)
router.get("/exams/:id", async (req: Request, res: Response) => {
  try {
    const exam = await getExamWithQuestions(req.params.id);
    if (!exam) {
      return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Exam not found." } });
    }
    return res.json({ success: true, data: exam });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// POST /api/admin/exams (Create Draft or Published exam with questions & settings)
router.post("/exams", async (req: Request, res: Response) => {
  try {
    const intent =
      req.body?.status === "Draft" || req.body?.intent === "draft" || req.body?.publishNow === false
        ? "draft"
        : "publish";
    const validation = validateExamPayload(req.body, { requireComplete: intent === "publish" });
    if (!validation.valid || !validation.normalized) {
      return res.status(400).json({
        success: false,
        error: { code: "VALIDATION_ERROR", message: validation.message || "Invalid exam payload." }
      });
    }

    const n = validation.normalized;
    const [courseRows]: [any[], any] = await query(
      "SELECT id, teacher_id FROM courses WHERE id = ? AND deleted_at IS NULL LIMIT 1",
      [n.courseId]
    );
    if (courseRows.length === 0) {
      return res.status(404).json({
        success: false,
        error: { code: "COURSE_NOT_FOUND", message: "Selected course does not exist." }
      });
    }

    const resolvedTeacherId = n.teacherId || courseRows[0].teacher_id || null;
    const examId = `ex-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`;
    const finalStatus = intent === "draft" ? "Draft" : "Published";
    const publishedAt = finalStatus === "Published" ? toSqlDateTime(new Date()) : null;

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
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Approved', 0, ?, 'Administrator', ?)`,
        [
          examId, n.courseId, resolvedTeacherId, n.title, n.description, n.instructions, n.examType,
          n.durationMinutes, n.dueDate, n.startAtSql, n.endAtSql, n.maxPoints, n.passingScore, n.passPercentage,
          n.maxAttempts, n.randomizeQuestions, n.randomizeOptions, n.allowBackNavigation,
          n.showCorrectAnswers, n.showImmediateResults, n.requireTeacherGrading, n.allowLateSubmissions,
          n.partialCreditMultiSelect, finalStatus, req.user!.id, publishedAt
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

    const created = await getExamWithQuestions(examId);
    return res.status(201).json({
      success: true,
      data: created,
      message: finalStatus === "Published" ? "Exam created and published to enrolled students." : "Exam saved as draft."
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// PUT /api/admin/exams/:id (Edit exam details, questions, or settings while preserving attempts)
router.put("/exams/:id", async (req: Request, res: Response) => {
  try {
    const examId = req.params.id;
    const existing = await getExamWithQuestions(examId);
    if (!existing) {
      return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Exam not found." } });
    }

    const requestedStatus = req.body?.status;
    const intent =
      requestedStatus === "Draft" || req.body?.intent === "draft" || req.body?.publishNow === false
        ? "draft"
        : requestedStatus === "Closed"
          ? "closed"
          : requestedStatus === "Published" || existing.status === "Published" || existing.status === "Graded"
            ? "publish"
            : "draft";

    const validation = validateExamPayload(req.body, { requireComplete: intent === "publish" });
    if (!validation.valid || !validation.normalized) {
      return res.status(400).json({
        success: false,
        error: { code: "VALIDATION_ERROR", message: validation.message || "Invalid exam payload." }
      });
    }

    const n = validation.normalized;
    const [courseRows]: [any[], any] = await query(
      "SELECT id, teacher_id FROM courses WHERE id = ? AND deleted_at IS NULL LIMIT 1",
      [n.courseId]
    );
    if (courseRows.length === 0) {
      return res.status(404).json({
        success: false,
        error: { code: "COURSE_NOT_FOUND", message: "Selected course does not exist." }
      });
    }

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
            message: "Students have already started attempts on this exam. Structural question changes (adding/deleting questions) are locked to protect existing responses; you can still update exam settings, dates, or status."
          }
        });
      }
    }

    const nextStatus =
      requestedStatus === "Closed"
        ? "Closed"
        : intent === "publish"
          ? (existing.status === "Graded" ? "Graded" : "Published")
          : "Draft";
    const publishedAt =
      nextStatus === "Published" && !existing.publishedAt ? toSqlDateTime(new Date()) : existing.publishedAt ? toSqlDateTime(existing.publishedAt) : null;

    const pool = getDbPool();
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      await conn.query(
        `UPDATE exams
         SET course_id = ?,
             teacher_id = COALESCE(?, teacher_id),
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
             approval_status = CASE WHEN ? = 'Published' THEN 'Approved' ELSE approval_status END,
             published_at = COALESCE(published_at, ?)
         WHERE id = ?`,
        [
          n.courseId,
          n.teacherId || courseRows[0].teacher_id || null,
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
          nextStatus,
          publishedAt,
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

    const updated = await getExamWithQuestions(examId);
    return res.json({
      success: true,
      data: updated,
      message: nextStatus === "Published" ? "Exam updated and published." : "Exam updated successfully."
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// POST /api/admin/exams/:id/publish-exam (Validate & publish Draft/Pending exam to students)
router.post("/exams/:id/publish-exam", async (req: Request, res: Response) => {
  try {
    const existing = await getExamWithQuestions(req.params.id);
    if (!existing) {
      return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Exam not found." } });
    }
    const validation = validateExamPayload(existing, { requireComplete: true });
    if (!validation.valid) {
      return res.status(400).json({
        success: false,
        error: { code: "INCOMPLETE_EXAM", message: validation.message || "Exam is incomplete and cannot be published." }
      });
    }

    await query(
      "UPDATE exams SET status = 'Published', approval_status = 'Approved', published_at = COALESCE(published_at, NOW()) WHERE id = ?",
      [existing.id]
    );

    const updated = await getExamWithQuestions(existing.id);
    return res.json({ success: true, data: updated, message: "Exam published to enrolled students." });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// PATCH /api/admin/exams/:id/approval (Approve or reject teacher-submitted exam)
router.patch("/exams/:id/approval", async (req: Request, res: Response) => {
  try {
    const examId = req.params.id;
    const { action, notes } = req.body;
    const existing = await getExamWithQuestions(examId);
    if (!existing) {
      return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Exam not found." } });
    }

    if (action === "approve") {
      const validation = validateExamPayload(existing, { requireComplete: true });
      if (!validation.valid) {
        return res.status(400).json({
          success: false,
          error: { code: "INCOMPLETE_EXAM", message: validation.message || "Exam is incomplete and cannot be approved for publishing." }
        });
      }
      await query(
        "UPDATE exams SET approval_status = 'Approved', status = 'Published', approval_notes = ?, published_at = COALESCE(published_at, NOW()) WHERE id = ?",
        [notes ? String(notes).trim() : null, examId]
      );
      if (existing.teacherId) {
        await query(
          `INSERT INTO notifications (user_id, recipient_id, type, title, message, link, is_read, read_status)
           VALUES (?, ?, 'ExamApproval', ?, ?, '#teacher', 0, 0)`,
          [
            existing.teacherId,
            existing.teacherId,
            `Exam Approved & Published: ${existing.title}`,
            `Your exam "${existing.title}" for ${existing.courseTitle} has been approved and published.`
          ]
        ).catch(() => {});
      }
      const updated = await getExamWithQuestions(examId);
      return res.json({ success: true, data: updated, message: "Exam approved and published." });
    }

    if (action === "reject") {
      const reason = notes ? String(notes).trim() : "Revision requested by administrator.";
      await query(
        "UPDATE exams SET approval_status = 'Rejected', status = 'Draft', approval_notes = ? WHERE id = ?",
        [reason, examId]
      );
      if (existing.teacherId) {
        await query(
          `INSERT INTO notifications (user_id, recipient_id, type, title, message, link, is_read, read_status)
           VALUES (?, ?, 'ExamApproval', ?, ?, '#teacher', 0, 0)`,
          [
            existing.teacherId,
            existing.teacherId,
            `Exam Needs Revision: ${existing.title}`,
            `Administrator feedback on "${existing.title}": ${reason}`
          ]
        ).catch(() => {});
      }
      const updated = await getExamWithQuestions(examId);
      return res.json({ success: true, data: updated, message: "Exam returned to instructor for revision." });
    }

    return res.status(400).json({ success: false, error: { code: "INVALID_ACTION", message: "Action must be 'approve' or 'reject'." } });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// PATCH /api/admin/exams/:id/publish (Publish final exam results after grading)
router.patch("/exams/:id/publish", async (req: Request, res: Response) => {
  try {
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

// GET /api/admin/exams/:id/attempts (List all student attempts for exam)
router.get("/exams/:id/attempts", async (req: Request, res: Response) => {
  try {
    const exam = await getExamWithQuestions(req.params.id);
    if (!exam) {
      return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Exam not found." } });
    }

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
      maxPoints: Number(a.max_points ?? exam.maxPoints),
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

// GET /api/admin/exams/:id/attempts/:attemptId (Inspect & grade an attempt)
router.get("/exams/:id/attempts/:attemptId", async (req: Request, res: Response) => {
  try {
    const detail = await getAttemptDetail(req.params.attemptId, { includeAnswerKeys: true });
    if (!detail || detail.examId !== req.params.id) {
      return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Exam attempt not found." } });
    }
    return res.json({ success: true, data: detail });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// PUT /api/admin/exams/:id/attempts/:attemptId/grade (Manual grading + optional publish)
router.put("/exams/:id/attempts/:attemptId/grade", async (req: Request, res: Response) => {
  try {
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

// DELETE /api/admin/exams/:id (Soft-delete exam while preserving attempts/submissions)
router.delete("/exams/:id", async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    await query("UPDATE exams SET deleted_at = NOW() WHERE id = ?", [id]);
    return res.json({ success: true, message: "Exam removed." });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// -------------------------------------------------------------
// GET /api/admin/resources (All resources across courses with search & file-type filters)
// -------------------------------------------------------------
router.get("/resources", async (req: Request, res: Response) => {
  try {
    const search = req.query.search ? String(req.query.search).trim().toLowerCase() : "";
    const fileTypeFilter = req.query.fileType ? String(req.query.fileType).trim().toLowerCase() : "all";
    const courseIdFilter = req.query.courseId ? String(req.query.courseId).trim() : "all";

    let sql = `
      SELECT r.id, r.title, r.description, r.course_id as courseId, r.teacher_id as teacherId,
             c.title as courseTitle,
             r.file_name as fileName, r.stored_name as storedName, r.file_path as filePath,
             r.file_url as fileUrl, r.external_url as externalUrl,
             r.file_type as fileType, r.mime_type as mimeType, r.category, r.file_size as fileSize,
             r.visibility, r.uploaded_at as uploadedAt, r.created_at as createdAt,
             COALESCE(u.name, 'Administrator') as uploadedByName
      FROM resources r
      LEFT JOIN courses c ON r.course_id = c.id
      LEFT JOIN users u ON r.teacher_id = u.id
      WHERE r.deleted_at IS NULL AND (c.id IS NULL OR c.deleted_at IS NULL)
    `;
    const params: any[] = [];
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
        courseId: r.courseId,
        courseTitle: r.courseTitle || "General",
        title: r.title,
        description: r.description || "",
        fileType: r.fileType || (extUrl ? "link" : "file"),
        mimeType: r.mimeType || null,
        category: r.category || "General",
        fileCategory,
        fileSize: r.fileSize || (extUrl ? "External Link" : ""),
        fileName: repairedFileName,
        externalUrl: extUrl || "",
        hasUploadedFile,
        downloadUrl: hasUploadedFile ? `/api/files/resources/${r.id}` : (extUrl || ""),
        visibility: r.visibility || "Visible",
        uploadedByName: r.uploadedByName || "Administrator",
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
// ADMIN SUPPORT TICKETS MANAGEMENT (Teacher-to-Admin & Student Course Tickets)
// -------------------------------------------------------------

// GET /api/admin/tickets
router.get("/tickets", async (req: Request, res: Response) => {
  try {
    const ticketTypeFilter = req.query.ticketType ? String(req.query.ticketType) : "all";
    const statusFilter = req.query.status ? String(req.query.status) : "all";
    const search = req.query.search ? String(req.query.search).trim().toLowerCase() : "";

    let sql = `
      SELECT t.*,
             c.title as course_title,
             stu.name as student_name, stu.email as student_email,
             tch.name as teacher_name, tch.email as teacher_email,
             cr.name as creator_name, cr.email as creator_email
      FROM course_tickets t
      LEFT JOIN courses c ON t.course_id = c.id
      LEFT JOIN users stu ON t.student_id = stu.id
      LEFT JOIN users tch ON t.teacher_id = tch.id
      LEFT JOIN users cr ON t.creator_id = cr.id
      WHERE t.deleted_at IS NULL
    `;
    const params: any[] = [];
    if (ticketTypeFilter === "teacher_support") {
      sql += " AND t.ticket_type = 'teacher_support'";
    } else if (ticketTypeFilter === "student_course") {
      sql += " AND COALESCE(t.ticket_type, 'student_course') = 'student_course'";
    }
    if (statusFilter && statusFilter !== "all") {
      sql += " AND t.status = ?";
      params.push(statusFilter);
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

    let formatted = (tickets || []).map((t: any) => {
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
        creatorId: t.creator_id || t.student_id || t.teacher_id || null,
        creatorRole: t.creator_role || (isTeacherSupport ? "Teacher" : "Student"),
        creatorName: t.creator_name || (isTeacherSupport ? t.teacher_name : t.student_name) || "User",
        creatorEmail: t.creator_email || (isTeacherSupport ? t.teacher_email : t.student_email) || "",
        studentId: t.student_id || null,
        studentName: t.student_name || null,
        teacherId: t.teacher_id || null,
        teacherName: t.teacher_name || null,
        subject: t.subject,
        status: t.status,
        unreadCount: Number(t.admin_unread_count || 0),
        lastMessageAt: t.last_message_at || t.created_at,
        createdAt: t.created_at,
        messages: messagesByTicket[String(t.id)] || []
      };
    });

    if (search) {
      formatted = formatted.filter((t: any) =>
        (t.subject || "").toLowerCase().includes(search) ||
        (t.ticketNumber || "").toLowerCase().includes(search) ||
        (t.creatorName || "").toLowerCase().includes(search) ||
        (t.creatorEmail || "").toLowerCase().includes(search) ||
        (t.courseTitle || "").toLowerCase().includes(search)
      );
    }

    return res.json({ success: true, data: formatted });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// GET /api/admin/tickets/:id
router.get("/tickets/:id", async (req: Request, res: Response) => {
  try {
    const ticketId = req.params.id;
    const [rows]: [any[], any] = await query(
      `SELECT t.*,
              c.title as course_title,
              stu.name as student_name, stu.email as student_email,
              tch.name as teacher_name, tch.email as teacher_email,
              cr.name as creator_name, cr.email as creator_email
       FROM course_tickets t
       LEFT JOIN courses c ON t.course_id = c.id
       LEFT JOIN users stu ON t.student_id = stu.id
       LEFT JOIN users tch ON t.teacher_id = tch.id
       LEFT JOIN users cr ON t.creator_id = cr.id
       WHERE t.id = ? AND t.deleted_at IS NULL
       LIMIT 1`,
      [ticketId]
    );
    if (rows.length === 0) {
      return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Ticket not found." } });
    }
    const t = rows[0];

    if (Number(t.admin_unread_count || 0) > 0) {
      await query("UPDATE course_tickets SET admin_unread_count = 0 WHERE id = ?", [ticketId]).catch(() => {});
    }

    const [messages]: [any[], any] = await query(
      `SELECT id, ticket_id, sender_id, sender_name, sender_role, message,
              attachment_name, attachment_path, attachment_mime, attachment_size, created_at
       FROM course_ticket_messages
       WHERE ticket_id = ?
       ORDER BY created_at ASC`,
      [ticketId]
    );

    const ticketType = t.ticket_type || "student_course";
    const isTeacherSupport = ticketType === "teacher_support";

    return res.json({
      success: true,
      data: {
        id: t.id,
        ticketNumber: t.ticket_number,
        ticketType,
        category: t.category || "General",
        priority: t.priority || "Normal",
        courseId: t.course_id || null,
        courseTitle: t.course_title || (isTeacherSupport ? "Academy Support" : "Course"),
        creatorId: t.creator_id || t.student_id || t.teacher_id || null,
        creatorRole: t.creator_role || (isTeacherSupport ? "Teacher" : "Student"),
        creatorName: t.creator_name || (isTeacherSupport ? t.teacher_name : t.student_name) || "User",
        creatorEmail: t.creator_email || (isTeacherSupport ? t.teacher_email : t.student_email) || "",
        subject: t.subject,
        status: t.status,
        unreadCount: 0,
        lastMessageAt: t.last_message_at || t.created_at,
        createdAt: t.created_at,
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

// POST /api/admin/tickets/:id/reply
router.post(
  "/tickets/:id/reply",
  handleUpload(uploadTicketAttachment.single("attachment")),
  async (req: Request, res: Response) => {
    const file = req.file;
    try {
      const adminId = req.user!.id;
      const adminName = req.user!.name || "Administrator";
      const ticketId = req.params.id;
      const { message } = req.body;

      if (!message || !String(message).trim()) {
        cleanupUploadedFiles(file);
        return res.status(400).json({ success: false, error: { code: "VALIDATION_ERROR", message: "Reply message is required." } });
      }

      const [rows]: [any[], any] = await query(
        "SELECT * FROM course_tickets WHERE id = ? AND deleted_at IS NULL LIMIT 1",
        [ticketId]
      );
      if (rows.length === 0) {
        cleanupUploadedFiles(file);
        return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Ticket not found." } });
      }

      const ticket = rows[0];
      if (ticket.status === "Closed") {
        cleanupUploadedFiles(file);
        return res.status(400).json({ success: false, error: { code: "TICKET_CLOSED", message: "Reopen the ticket before posting a reply." } });
      }

      const isTeacherSupport = ticket.ticket_type === "teacher_support";
      const nextStatus = isTeacherSupport ? "Waiting for Teacher" : "Waiting for Student";
      const msgId = `tmsg-${Date.now()}-${crypto.randomBytes(4).toString("hex")}`;
      const attachmentPath = file ? path.join("tickets", file.filename) : null;
      const attachmentSize = file ? formatBytesLabel(file.size) : null;

      await query(
        `INSERT INTO course_ticket_messages (id, ticket_id, sender_id, sender_name, sender_role, message, attachment_name, attachment_path, attachment_mime, attachment_size, is_read)
         VALUES (?, ?, ?, ?, 'Administrator', ?, ?, ?, ?, ?, 0)`,
        [
          msgId,
          ticketId,
          adminId,
          adminName,
          String(message).trim(),
          file ? file.originalname : null,
          attachmentPath,
          file ? file.mimetype : null,
          attachmentSize
        ]
      );

      if (isTeacherSupport) {
        await query(
          `UPDATE course_tickets
           SET status = ?,
               admin_unread_count = 0,
               teacher_unread_count = COALESCE(teacher_unread_count, 0) + 1,
               last_message_at = NOW(),
               updated_at = NOW()
           WHERE id = ?`,
          [nextStatus, ticketId]
        );
      } else {
        await query(
          `UPDATE course_tickets
           SET status = ?,
               admin_unread_count = 0,
               student_unread_count = COALESCE(student_unread_count, 0) + 1,
               last_message_at = NOW(),
               updated_at = NOW()
           WHERE id = ?`,
          [nextStatus, ticketId]
        );
      }

      const notifyRecipientId = isTeacherSupport ? (ticket.creator_id || ticket.teacher_id) : ticket.student_id;
      if (notifyRecipientId) {
        await query(
          `INSERT INTO notifications (user_id, recipient_id, type, title, message, link, is_read, read_status)
           VALUES (?, ?, 'TicketReply', ?, ?, ?, 0, 0)`,
          [
            notifyRecipientId,
            notifyRecipientId,
            `Academy Support Reply (${ticket.ticket_number}): ${ticket.subject}`,
            `${adminName} replied to your support ticket.`,
            isTeacherSupport ? "#teacher" : "#dashboard"
          ]
        ).catch(() => {});
      }

      return res.status(201).json({
        success: true,
        data: {
          id: msgId,
          ticketId,
          senderId: adminId,
          senderName: adminName,
          senderRole: "Administrator",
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

// PATCH /api/admin/tickets/:id/status
router.patch("/tickets/:id/status", async (req: Request, res: Response) => {
  try {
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
      "SELECT * FROM course_tickets WHERE id = ? AND deleted_at IS NULL LIMIT 1",
      [ticketId]
    );
    if (rows.length === 0) {
      return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Ticket not found." } });
    }
    const ticket = rows[0];

    await query(
      "UPDATE course_tickets SET status = ?, updated_at = NOW() WHERE id = ?",
      [String(status), ticketId]
    );

    const isTeacherSupport = ticket.ticket_type === "teacher_support";
    const notifyRecipientId = isTeacherSupport ? (ticket.creator_id || ticket.teacher_id) : ticket.student_id;
    if (notifyRecipientId) {
      await query(
        `INSERT INTO notifications (user_id, recipient_id, type, title, message, link, is_read, read_status)
         VALUES (?, ?, 'TicketStatus', ?, ?, ?, 0, 0)`,
        [
          notifyRecipientId,
          notifyRecipientId,
          `Ticket Status Updated (${ticket.ticket_number})`,
          `Your support ticket "${ticket.subject}" is now marked as ${status}.`,
          isTeacherSupport ? "#teacher" : "#dashboard"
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

export default router;
