import { Router, Request, Response } from "express";
import { query } from "../db/pool";

const router = Router();

// -------------------------------------------------------------
// GET /api/certificates/verify/:token (Public)
// -------------------------------------------------------------
router.get("/verify/:token", async (req: Request, res: Response) => {
  try {
    const { token } = req.params;
    const [rows]: [any[], any] = await query(`
      SELECT c.certificate_number, c.student_name, c.course_title,
             c.final_grade, c.final_letter_grade, c.gpa,
             c.completion_date, c.issue_date, c.status, c.created_at,
             c.revoked_at, c.revocation_reason,
             e.status as enrollment_status,
             e.failure_reason_visible as enrollment_reason_visible,
             cfe.status as evaluation_status,
             cfe.failure_reason_visible as evaluation_reason_visible
      FROM certificates c
      LEFT JOIN enrollments e ON e.student_id = c.student_id AND e.course_id = c.course_id
      LEFT JOIN course_final_evaluations cfe ON cfe.student_id = c.student_id AND cfe.course_id = c.course_id
      WHERE c.verification_token = ? OR c.certificate_number = ?
      LIMIT 1
    `, [token, token]);

    if (rows.length === 0) {
      return res.status(404).json({
        success: false,
        error: {
          code: "CERTIFICATE_NOT_FOUND",
          message: "No verified certificate matching this identifier was found in our registry."
        }
      });
    }

    const cert = rows[0];
    const isFailed =
      String(cert.enrollment_status || "").toLowerCase() === "failed" ||
      String(cert.evaluation_status || "").toLowerCase() === "failed";
    const isRevoked = Boolean(cert.revoked_at) || isFailed;
    const isReasonPublic =
      Boolean(Number(cert.evaluation_reason_visible)) ||
      Boolean(Number(cert.enrollment_reason_visible));
    const publicRevocationReason = isRevoked
      ? isFailed && !isReasonPublic
        ? "Revoked by administration"
        : cert.revocation_reason || (isFailed ? "Revoked due to failed course status" : null)
      : null;
    return res.json({
      success: true,
      data: {
        verified: cert.status === "Approved" && !isRevoked,
        revoked: isRevoked,
        revokedAt: cert.revoked_at ? String(cert.revoked_at) : null,
        revocationReason: publicRevocationReason,
        certificateNumber: cert.certificate_number,
        studentName: cert.student_name,
        courseTitle: cert.course_title,
        finalGrade: cert.final_grade !== null && cert.final_grade !== undefined ? Number(cert.final_grade) : null,
        finalLetterGrade: cert.final_letter_grade || null,
        gpa: cert.gpa,
        completionDate: cert.completion_date || null,
        issueDate: cert.issue_date,
        status: isRevoked ? "Revoked" : cert.status
      }
    });
  } catch (err: any) {
    console.error("[Certificate Verification Error]:", err);
    return res.status(500).json({ success: false, error: { code: "SERVER_ERROR", message: "Failed to verify certificate." } });
  }
});

export default router;
