import { Router, Request, Response } from "express";
import path from "path";
import fs from "fs";
import { query } from "../db/pool";
import { requireAuth } from "../middleware/auth";
import { UPLOAD_ROOT } from "../middleware/upload";
import { buildContentDispositionHeader, repairMojibakeFilename } from "../utils/filenameUtils";

const router = Router();

const SAFE_INLINE_MIME_BY_EXT: Record<string, string> = {
  ".pdf": "application/pdf",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/plain; charset=utf-8",
  ".csv": "text/plain; charset=utf-8",
  ".json": "text/plain; charset=utf-8",
  ".py": "text/plain; charset=utf-8",
  ".js": "text/plain; charset=utf-8",
  ".ts": "text/plain; charset=utf-8",
  ".tsx": "text/plain; charset=utf-8",
  ".jsx": "text/plain; charset=utf-8",
  ".css": "text/plain; charset=utf-8",
  ".java": "text/plain; charset=utf-8",
  ".c": "text/plain; charset=utf-8",
  ".cpp": "text/plain; charset=utf-8",
  ".log": "text/plain; charset=utf-8",
  ".yml": "text/plain; charset=utf-8",
  ".yaml": "text/plain; charset=utf-8"
};

function resolveSafeUploadPath(rawPath: string): string | null {
  const normalized = String(rawPath || "")
    .replace(/\\/g, "/")
    .replace(/^\/+uploads\/+/, "")
    .replace(/^uploads\/+/, "")
    .replace(/^\/+/, "");
  if (!normalized || normalized.includes("\0")) return null;
  const absolutePath = path.resolve(UPLOAD_ROOT, normalized);
  if (!absolutePath.startsWith(UPLOAD_ROOT + path.sep)) return null;
  if (!fs.existsSync(absolutePath)) return null;
  return absolutePath;
}

function sendProtectedFile(req: Request, res: Response, absolutePath: string, rawFileName?: string | null) {
  const displayName = repairMojibakeFilename(rawFileName || "") || path.basename(absolutePath);
  const ext = path.extname(displayName || absolutePath).toLowerCase() || path.extname(absolutePath).toLowerCase();
  const wantsInline =
    req.query.disposition === "inline" ||
    req.query.mode === "inline" ||
    req.query.preview === "1";

  const safeInlineMime = SAFE_INLINE_MIME_BY_EXT[ext];
  const useInline = Boolean(wantsInline && safeInlineMime);

  if (useInline && safeInlineMime) {
    res.setHeader("Content-Type", safeInlineMime);
  }
  res.setHeader("Content-Disposition", buildContentDispositionHeader(displayName, useInline ? "inline" : "attachment"));
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("Access-Control-Expose-Headers", "Content-Disposition, Content-Type");
  return res.sendFile(absolutePath);
}

// -------------------------------------------------------------
// GET /api/files/submissions/:id (Protected)
// -------------------------------------------------------------
router.get("/submissions/:id", requireAuth, async (req: Request, res: Response) => {
  try {
    const subId = req.params.id;
    const userId = req.user!.id;
    const role = req.user!.roleName;

    const [rows]: [any[], any] = await query(`
      SELECT s.*, a.course_id, c.teacher_id
      FROM assignment_submissions s
      INNER JOIN assignments a ON s.assignment_id = a.id
      INNER JOIN courses c ON a.course_id = c.id
      WHERE s.id = ?
    `, [subId]);

    if (rows.length === 0) {
      return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Submission not found." } });
    }

    const sub = rows[0];
    const isOwner = sub.student_id === userId;
    const isTeacher = sub.teacher_id === userId;
    const isAdmin = role === "Administrator" || role === "admin";

    if (!isOwner && !isTeacher && !isAdmin) {
      return res.status(403).json({
        success: false,
        error: { code: "FORBIDDEN", message: "You are not authorized to access this submission file." }
      });
    }

    const isCorrected = req.query.type === "corrected";
    const targetFilePath = isCorrected ? sub.corrected_file_path : sub.submitted_file_path;
    const targetFileName = isCorrected ? sub.corrected_file_name : sub.submitted_file_name;

    if (!targetFilePath) {
      return res.status(404).json({
        success: false,
        error: { code: "NO_FILE", message: isCorrected ? "No corrected file was attached to this submission." : "No file was attached to this submission." }
      });
    }

    const absolutePath = resolveSafeUploadPath(targetFilePath);
    if (!absolutePath) {
      return res.status(404).json({ success: false, error: { code: "FILE_MISSING", message: "Physical file could not be found." } });
    }

    return sendProtectedFile(req, res, absolutePath, targetFileName);
  } catch (err: any) {
    console.error("[Download Submission Error]:", err);
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// -------------------------------------------------------------
// GET /api/files/resources/:id (Protected)
// -------------------------------------------------------------
router.get("/resources/:id", requireAuth, async (req: Request, res: Response) => {
  try {
    const resId = req.params.id;
    const userId = req.user!.id;
    const role = req.user!.roleName;

    const [rows]: [any[], any] = await query(
      `SELECT r.*, c.teacher_id as course_teacher_id
       FROM resources r
       LEFT JOIN courses c ON r.course_id = c.id
       WHERE r.id = ? AND r.deleted_at IS NULL`,
      [resId]
    );
    if (rows.length === 0) {
      return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Resource not found." } });
    }

    const resource = rows[0];
    const isAdmin = role === "Administrator" || role === "admin";
    const isTeacher = resource.teacher_id === userId || resource.course_teacher_id === userId;

    const [enrollment]: [any[], any] = await query(
      "SELECT id FROM enrollments WHERE student_id = ? AND course_id = ? AND status IN ('Active', 'Completed')",
      [userId, resource.course_id]
    );
    const isApprovedStudent = enrollment.length > 0 && resource.visibility !== "Hidden";

    if (!isAdmin && !isTeacher && !isApprovedStudent) {
      return res.status(403).json({
        success: false,
        error: { code: "FORBIDDEN", message: "You must have an approved enrollment in this course to download its resources." }
      });
    }

    // Log download count
    await query("INSERT INTO resource_downloads (resource_id, user_id) VALUES (?, ?)", [resId, userId]).catch(() => {});

    const resolvedTarget = resource.file_path || resource.external_url || resource.file_url;
    if (!resolvedTarget) {
      return res.status(404).json({ success: false, error: { code: "NO_FILE", message: "Resource file has no physical asset or link." } });
    }

    if (/^https?:\/\//i.test(String(resolvedTarget))) {
      return res.redirect(String(resolvedTarget));
    }

    const absolutePath = resolveSafeUploadPath(String(resolvedTarget));
    if (!absolutePath) {
      return res.status(404).json({ success: false, error: { code: "FILE_MISSING", message: "Resource file is not found on disk." } });
    }

    return sendProtectedFile(req, res, absolutePath, resource.file_name);
  } catch (err: any) {
    console.error("[Download Resource Error]:", err);
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// -------------------------------------------------------------
// GET /api/files/assignments/:fileId (Protected assignment attachments)
// -------------------------------------------------------------
router.get("/assignments/:fileId", requireAuth, async (req: Request, res: Response) => {
  try {
    const fileId = req.params.fileId;
    const userId = req.user!.id;
    const role = req.user!.roleName;

    const [rows]: [any[], any] = await query(
      `SELECT af.*, a.course_id, a.status as assignment_status, c.teacher_id
       FROM assignment_files af
       INNER JOIN assignments a ON af.assignment_id = a.id
       INNER JOIN courses c ON a.course_id = c.id
       WHERE af.id = ? AND a.deleted_at IS NULL
       LIMIT 1`,
      [fileId]
    );
    if (rows.length === 0) {
      return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Assignment attachment not found." } });
    }

    const fileRow = rows[0];
    const isAdmin = role === "Administrator" || role === "admin";
    const isTeacher = fileRow.teacher_id === userId;

    const [enrollment]: [any[], any] = await query(
      "SELECT id FROM enrollments WHERE student_id = ? AND course_id = ? AND status IN ('Active', 'Completed')",
      [userId, fileRow.course_id]
    );
    const isApprovedStudent = enrollment.length > 0 && fileRow.assignment_status === "Published";

    if (!isAdmin && !isTeacher && !isApprovedStudent) {
      return res.status(403).json({
        success: false,
        error: { code: "FORBIDDEN", message: "You are not authorized to download this assignment material." }
      });
    }

    const absolutePath = resolveSafeUploadPath(String(fileRow.file_path || fileRow.file_url || ""));
    if (!absolutePath) {
      return res.status(404).json({ success: false, error: { code: "FILE_MISSING", message: "Attachment file is missing from storage." } });
    }

    return sendProtectedFile(req, res, absolutePath, fileRow.file_name);
  } catch (err: any) {
    console.error("[Download Assignment File Error]:", err);
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

// -------------------------------------------------------------
// GET /api/files/tickets/:messageId (Protected ticket attachments)
// -------------------------------------------------------------
router.get("/tickets/:messageId", requireAuth, async (req: Request, res: Response) => {
  try {
    const messageId = req.params.messageId;
    const userId = req.user!.id;
    const role = req.user!.roleName;

    const [rows]: [any[], any] = await query(
      `SELECT m.*, t.student_id, t.teacher_id, t.creator_id, t.ticket_type, c.teacher_id as course_teacher_id
       FROM course_ticket_messages m
       INNER JOIN course_tickets t ON m.ticket_id = t.id
       LEFT JOIN courses c ON t.course_id = c.id
       WHERE m.id = ? AND t.deleted_at IS NULL
       LIMIT 1`,
      [messageId]
    );
    if (rows.length === 0) {
      return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Ticket attachment not found." } });
    }

    const row = rows[0];
    const isAdmin = role === "Administrator" || role === "admin";
    const isStudent = row.student_id && row.student_id === userId;
    const isCreator = row.creator_id && row.creator_id === userId;
    const isTeacher =
      row.ticket_type === "teacher_support"
        ? row.teacher_id === userId || row.creator_id === userId
        : row.teacher_id === userId || row.course_teacher_id === userId;

    if (!isAdmin && !isStudent && !isTeacher && !isCreator) {
      return res.status(403).json({
        success: false,
        error: { code: "FORBIDDEN", message: "You are not authorized to access this ticket attachment." }
      });
    }

    if (!row.attachment_path) {
      return res.status(404).json({ success: false, error: { code: "NO_FILE", message: "No attachment exists on this message." } });
    }

    const absolutePath = resolveSafeUploadPath(String(row.attachment_path));
    if (!absolutePath) {
      return res.status(404).json({ success: false, error: { code: "FILE_MISSING", message: "Attachment file is missing from storage." } });
    }

    return sendProtectedFile(req, res, absolutePath, row.attachment_name);
  } catch (err: any) {
    console.error("[Download Ticket Attachment Error]:", err);
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: err.message } });
  }
});

export default router;
