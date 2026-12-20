import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Award,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Search,
  SlidersHorizontal,
  Calendar,
  FileCheck2,
  XCircle,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  Plus,
  Trash2,
  Send,
  ShieldCheck,
  History,
  X,
  ClipboardCheck,
  ArrowUpDown,
  Eye,
  Lock,
} from "lucide-react";
import { evaluationApi, certificateApi } from "../../lib/api";
import { createSafeBackdropProps, useGlobalModalEscape } from "./modalDismiss";

interface FinalEvaluationSectionProps {
  courseId: string;
  role: "admin" | "teacher";
  courseTitle?: string;
  onNotify?: (msg: string, type?: "success" | "error" | "info") => void;
  onEvaluationUpdated?: () => void;
}

type SubView = "overview" | "attendance" | "config" | "certificates";
type AttendanceStatus = "Present" | "Absent" | "Late" | "Excused";

const STATUS_BADGE_MAP: Record<string, string> = {
  Approved: "bg-emerald-500/15 border-emerald-500/30 text-emerald-300",
  Completed: "bg-emerald-500/15 border-emerald-500/30 text-emerald-300",
  "Pending Admin Approval": "bg-amber-500/15 border-amber-500/30 text-amber-300",
  "Awaiting Admin Approval": "bg-amber-500/15 border-amber-500/30 text-amber-300",
  "Revision Requested": "bg-indigo-500/15 border-indigo-500/30 text-indigo-300",
  "Awaiting Instructor Evaluation": "bg-indigo-500/15 border-indigo-500/30 text-indigo-300",
  Rejected: "bg-rose-500/15 border-rose-500/30 text-rose-300",
  "Not Evaluated": "bg-white/[0.05] border-white/10 text-white/55",
  "In Progress": "bg-sky-500/15 border-sky-500/30 text-sky-300",
};

const ATTENDANCE_STYLES: Record<AttendanceStatus, string> = {
  Present: "bg-emerald-500/20 border-emerald-500/40 text-emerald-300",
  Late: "bg-amber-500/20 border-amber-500/40 text-amber-300",
  Excused: "bg-sky-500/20 border-sky-500/40 text-sky-300",
  Absent: "bg-rose-500/20 border-rose-500/40 text-rose-300",
};

const ACTION_LABELS: Record<string, string> = {
  teacher_submitted: "Instructor Submitted Proposal",
  teacher_resubmitted: "Instructor Resubmitted Proposal",
  admin_approved: "Admin Approved & Completed",
  admin_rejected: "Admin Rejected Proposal",
  admin_revision_requested: "Admin Requested Revision",
  admin_score_corrected: "Admin Corrected Approved Score",
  certificate_issued: "Certificate Issued",
};

function fmtScore(val: number | null | undefined, suffix = "%"): string {
  if (val === null || val === undefined || !Number.isFinite(Number(val))) return "—";
  const rounded = Math.round((Number(val) + Number.EPSILON) * 100) / 100;
  return `${rounded}${suffix}`;
}

function resolvePreviewGrade(score: number | null, gradeScale: any[]): string | null {
  if (score === null || !Number.isFinite(score)) return null;
  const bands = Array.isArray(gradeScale) && gradeScale.length > 0
    ? [...gradeScale].sort((a, b) => Number(b.minScore) - Number(a.minScore))
    : [
        { letter: "A", minScore: 90 },
        { letter: "B", minScore: 80 },
        { letter: "C", minScore: 70 },
        { letter: "D", minScore: 60 },
        { letter: "F", minScore: 0 },
      ];
  for (const band of bands) {
    if (score >= Number(band.minScore)) return String(band.letter);
  }
  return bands.length > 0 ? String(bands[bands.length - 1].letter) : null;
}

function recomputeSummary(students: any[]) {
  const completedStudents = students.filter(
    (s) => s.enrollmentStatus === "Completed" || s.evaluation?.status === "Approved"
  ).length;
  const pendingApprovalCount = students.filter(
    (s) => s.evaluation?.status === "Pending Admin Approval"
  ).length;
  const revisionRequestedCount = students.filter(
    (s) => s.evaluation?.status === "Revision Requested"
  ).length;
  const certificatesIssuedCount = students.filter(
    (s) => s.certificate && s.certificate.status === "Approved"
  ).length;
  const missingAttendanceStudentsCount = students.filter((s) => !s.attendance?.hasData).length;
  const provScores = students
    .map((s) => s.provisional?.finalScore)
    .filter((v): v is number => v !== null && v !== undefined && Number.isFinite(Number(v)));
  const appScores = students
    .map((s) => s.evaluation?.approvedScore)
    .filter((v): v is number => v !== null && v !== undefined && Number.isFinite(Number(v)));
  const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

  return {
    totalStudents: students.length,
    completedStudents,
    pendingApprovalCount,
    revisionRequestedCount,
    certificatesIssuedCount,
    missingAttendanceStudentsCount,
    averageProvisionalScore:
      provScores.length > 0 ? round2(provScores.reduce((a, b) => a + b, 0) / provScores.length) : null,
    averageApprovedScore:
      appScores.length > 0 ? round2(appScores.reduce((a, b) => a + b, 0) / appScores.length) : null,
  };
}

export const FinalEvaluationSection: React.FC<FinalEvaluationSectionProps> = ({
  courseId,
  role,
  courseTitle,
  onNotify,
  onEvaluationUpdated,
}) => {
  const isAdmin = role === "admin";
  const [subView, setSubView] = useState<SubView>("overview");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [overview, setOverview] = useState<any | null>(null);
  const [banner, setBanner] = useState<{ type: "success" | "error" | "info"; text: string } | null>(null);

  // Table search, filter, sort, pagination
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [sortBy, setSortBy] = useState<"name" | "attendance" | "provisional" | "approved">("name");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [page, setPage] = useState(1);
  const pageSize = 10;

  // Attendance state
  const [attendanceData, setAttendanceData] = useState<any | null>(null);
  const [selectedSessionId, setSelectedSessionId] = useState<string>("");
  const [draftAttendance, setDraftAttendance] = useState<
    Record<string, { status: AttendanceStatus | ""; notes: string }>
  >({});
  const [savingAttendance, setSavingAttendance] = useState(false);

  // Config state
  const [examWeight, setExamWeight] = useState("50");
  const [assignmentWeight, setAssignmentWeight] = useState("30");
  const [attendanceWeight, setAttendanceWeight] = useState("20");
  const [passingScore, setPassingScore] = useState("60");
  const [certificateMinScore, setCertificateMinScore] = useState("75");
  const [allowMissingOverride, setAllowMissingOverride] = useState(false);
  const [gradeScale, setGradeScale] = useState<Array<{ letter: string; minScore: string; gpa: string }>>([]);
  const [savingConfig, setSavingConfig] = useState(false);

  // Detail & action modal state
  const [activeStudent, setActiveStudent] = useState<any | null>(null);
  const [teacherProposedScore, setTeacherProposedScore] = useState("");
  const [teacherNotes, setTeacherNotes] = useState("");
  const [teacherOverrideReason, setTeacherOverrideReason] = useState("");
  const [adminApprovedScore, setAdminApprovedScore] = useState("");
  const [adminNotes, setAdminNotes] = useState("");
  const [adminAutoCert, setAdminAutoCert] = useState(true);
  const [showCorrectionForm, setShowCorrectionForm] = useState(false);
  const [correctionScore, setCorrectionScore] = useState("");
  const [correctionReason, setCorrectionReason] = useState("");
  const [isSubmittingAction, setIsSubmittingAction] = useState(false);
  const [confirmApproveOpen, setConfirmApproveOpen] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [verifyResult, setVerifyResult] = useState<any | null>(null);

  const detailBackdropRef = useRef(false);
  const confirmBackdropRef = useRef(false);
  const verifyBackdropRef = useRef(false);
  const actionInFlightRef = useRef(false);
  const latestRequestIdRef = useRef(0);

  const notify = useCallback(
    (text: string, type: "success" | "error" | "info" = "success") => {
      setBanner({ type, text });
      if (onNotify) onNotify(text, type);
    },
    [onNotify]
  );

  const syncConfigForm = useCallback((cfg: any) => {
    if (!cfg) return;
    setExamWeight(String(cfg.examWeight ?? 50));
    setAssignmentWeight(String(cfg.assignmentWeight ?? 30));
    setAttendanceWeight(String(cfg.attendanceWeight ?? 20));
    setPassingScore(String(cfg.passingScore ?? 60));
    setCertificateMinScore(String(cfg.certificateMinScore ?? 75));
    setAllowMissingOverride(Boolean(cfg.allowMissingComponentOverride));
    setGradeScale(
      (cfg.gradeScale || []).map((b: any) => ({
        letter: String(b.letter),
        minScore: String(b.minScore),
        gpa: String(b.gpa),
      }))
    );
  }, []);

  const loadAll = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (!courseId) return;
      const silent = Boolean(opts?.silent);
      const reqId = ++latestRequestIdRef.current;
      if (!silent) {
        setLoading(true);
        setError(null);
      }
      try {
        const [ovResult, attResult] = await Promise.allSettled([
          evaluationApi.getCourseOverview(courseId),
          evaluationApi.getAttendance(courseId),
        ]);
        if (reqId !== latestRequestIdRef.current) return;

        let loadedOverview = false;
        if (ovResult.status === "fulfilled" && ovResult.value?.success && ovResult.value?.data) {
          setOverview(ovResult.value.data);
          syncConfigForm(ovResult.value.data.config);
          loadedOverview = true;
        }
        if (attResult.status === "fulfilled" && attResult.value?.success && attResult.value?.data) {
          setAttendanceData(attResult.value.data);
          const sessions = attResult.value.data.sessions || [];
          setSelectedSessionId((prev) =>
            sessions.length > 0 && !sessions.some((s: any) => s.id === prev) ? sessions[0].id : prev
          );
        }

        if (!loadedOverview && !silent) {
          const reason =
            ovResult.status === "rejected"
              ? ovResult.reason?.message
              : (ovResult.value as any)?.error?.message;
          setError(reason || "Failed to load course evaluation data.");
        }
      } catch (err: any) {
        if (reqId !== latestRequestIdRef.current) return;
        if (!silent) {
          setError(err?.message || "Failed to load course evaluation data.");
        }
      } finally {
        if (reqId === latestRequestIdRef.current && !silent) {
          setLoading(false);
        }
      }
    },
    [courseId, syncConfigForm]
  );

  useEffect(() => {
    setActiveStudent(null);
    setConfirmApproveOpen(false);
    setShowCorrectionForm(false);
    setModalError(null);
    setConfirmError(null);
    loadAll();
  }, [courseId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Populate draft attendance when selected session or attendanceData changes
  useEffect(() => {
    if (!attendanceData || !selectedSessionId) {
      setDraftAttendance({});
      return;
    }
    const next: Record<string, { status: AttendanceStatus | ""; notes: string }> = {};
    const students = attendanceData.students || [];
    const records = (attendanceData.records || []).filter(
      (r: any) => String(r.sessionId) === String(selectedSessionId)
    );
    const byStudent = new Map<string, any>(records.map((r: any) => [String(r.studentId), r]));
    for (const st of students) {
      const existing = byStudent.get(String(st.id));
      next[st.id] = {
        status: (existing?.status as AttendanceStatus) || "",
        notes: existing?.notes || "",
      };
    }
    setDraftAttendance(next);
  }, [attendanceData, selectedSessionId]);

  const closeDetailModal = useCallback(() => {
    if (isSubmittingAction || actionInFlightRef.current) return;
    setActiveStudent(null);
    setConfirmApproveOpen(false);
    setShowCorrectionForm(false);
    setModalError(null);
    setConfirmError(null);
  }, [isSubmittingAction]);

  const closeConfirmModal = useCallback(() => {
    if (isSubmittingAction || actionInFlightRef.current) return;
    setConfirmApproveOpen(false);
    setConfirmError(null);
  }, [isSubmittingAction]);

  useGlobalModalEscape(Boolean(activeStudent) && !confirmApproveOpen, closeDetailModal, isSubmittingAction);
  useGlobalModalEscape(confirmApproveOpen, closeConfirmModal, isSubmittingAction);
  useGlobalModalEscape(Boolean(verifyResult), () => setVerifyResult(null));

  const openStudentModal = (st: any) => {
    const latest =
      (overview?.students || []).find(
        (row: any) => String(row.studentId) === String(st.studentId)
      ) || st;
    setActiveStudent(latest);
    setShowCorrectionForm(false);
    setConfirmApproveOpen(false);
    setModalError(null);
    setConfirmError(null);
    setTeacherProposedScore(
      latest.evaluation?.proposedScore !== null && latest.evaluation?.proposedScore !== undefined
        ? String(latest.evaluation.proposedScore)
        : latest.provisional?.finalScore !== null && latest.provisional?.finalScore !== undefined
          ? String(latest.provisional.finalScore)
          : ""
    );
    setTeacherNotes(latest.evaluation?.teacherNotes || "");
    setTeacherOverrideReason(latest.evaluation?.overrideReason || "");
    setAdminApprovedScore(
      latest.evaluation?.proposedScore !== null && latest.evaluation?.proposedScore !== undefined
        ? String(latest.evaluation.proposedScore)
        : latest.provisional?.finalScore !== null && latest.provisional?.finalScore !== undefined
          ? String(latest.provisional.finalScore)
          : ""
    );
    setAdminNotes(latest.evaluation?.adminNotes || "");
    setAdminAutoCert(true);
    setCorrectionScore(
      latest.evaluation?.approvedScore !== null && latest.evaluation?.approvedScore !== undefined
        ? String(latest.evaluation.approvedScore)
        : ""
    );
    setCorrectionReason("");
  };

  // Filtered, sorted, paginated rows
  const filteredStudents = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    let list = [...(overview?.students || [])];
    if (q) {
      list = list.filter(
        (s) =>
          String(s.studentName || "").toLowerCase().includes(q) ||
          String(s.studentEmail || "").toLowerCase().includes(q) ||
          String(s.username || "").toLowerCase().includes(q) ||
          String(s.studentId || "").toLowerCase().includes(q)
      );
    }
    if (statusFilter !== "all") {
      if (statusFilter === "Missing Attendance") {
        list = list.filter((s) => !s.attendance?.hasData);
      } else if (statusFilter === "Completed") {
        list = list.filter(
          (s) => s.enrollmentStatus === "Completed" || s.evaluation?.status === "Approved"
        );
      } else {
        list = list.filter((s) => s.evaluation?.status === statusFilter);
      }
    }
    list.sort((a, b) => {
      let cmp = 0;
      if (sortBy === "name") {
        cmp = String(a.studentName || "").localeCompare(String(b.studentName || ""));
      } else if (sortBy === "attendance") {
        cmp = Number(a.attendance?.percentage ?? -1) - Number(b.attendance?.percentage ?? -1);
      } else if (sortBy === "provisional") {
        cmp = Number(a.provisional?.finalScore ?? -1) - Number(b.provisional?.finalScore ?? -1);
      } else if (sortBy === "approved") {
        cmp = Number(a.evaluation?.approvedScore ?? -1) - Number(b.evaluation?.approvedScore ?? -1);
      }
      return sortDir === "asc" ? cmp : -cmp;
    });
    return list;
  }, [overview, searchTerm, statusFilter, sortBy, sortDir]);

  const totalPages = Math.max(1, Math.ceil(filteredStudents.length / pageSize));
  const pagedStudents = useMemo(
    () => filteredStudents.slice((page - 1) * pageSize, page * pageSize),
    [filteredStudents, page]
  );

  useEffect(() => {
    setPage(1);
  }, [searchTerm, statusFilter, sortBy, sortDir]);

  const toggleSort = (col: "name" | "attendance" | "provisional" | "approved") => {
    if (sortBy === col) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else {
      setSortBy(col);
      setSortDir("asc");
    }
  };

  // Save session attendance
  const handleSaveAttendance = async () => {
    if (!selectedSessionId || !attendanceData) return;
    const records = (Object.entries(draftAttendance) as Array<[string, { status: AttendanceStatus | ""; notes: string }]>)
      .filter(([, v]) => Boolean(v.status))
      .map(([studentId, v]) => ({
        studentId,
        status: v.status as AttendanceStatus,
        notes: v.notes.trim() || undefined,
      }));
    if (records.length === 0) {
      notify("Select attendance status for at least one student before saving.", "error");
      return;
    }
    setSavingAttendance(true);
    try {
      const res = await evaluationApi.saveSessionAttendance(courseId, selectedSessionId, records);
      notify(res.message || "Attendance saved and percentages recalculated.", "success");
      await loadAll();
    } catch (err: any) {
      notify(err?.message || "Failed to save attendance records.", "error");
    } finally {
      setSavingAttendance(false);
    }
  };

  const handleMarkAllPresent = () => {
    setDraftAttendance((prev) => {
      const next: Record<string, { status: AttendanceStatus | ""; notes: string }> = {};
      for (const [k, v] of Object.entries(prev) as Array<[string, { status: AttendanceStatus | ""; notes: string }]>) {
        next[k] = { ...v, status: "Present" };
      }
      return next;
    });
  };

  // Save evaluation config (Admin only)
  const weightTotal =
    (Number(examWeight) || 0) + (Number(assignmentWeight) || 0) + (Number(attendanceWeight) || 0);
  const weightTotalValid = Math.abs(weightTotal - 100) <= 0.01;

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    if (!weightTotalValid) {
      notify(`Evaluation weights must total exactly 100%. Current total: ${weightTotal.toFixed(2)}%.`, "error");
      return;
    }
    setSavingConfig(true);
    try {
      const payload = {
        examWeight: Number(examWeight),
        assignmentWeight: Number(assignmentWeight),
        attendanceWeight: Number(attendanceWeight),
        passingScore: Number(passingScore),
        certificateMinScore: Number(certificateMinScore),
        allowMissingComponentOverride: allowMissingOverride,
        gradeScale: gradeScale.map((b) => ({
          letter: b.letter.trim(),
          minScore: Number(b.minScore),
          gpa: Number(b.gpa),
        })),
      };
      const res = await evaluationApi.updateCourseConfig(courseId, payload);
      notify(res.message || "Evaluation configuration saved.", "success");
      await loadAll();
    } catch (err: any) {
      notify(err?.message || "Failed to save evaluation configuration.", "error");
    } finally {
      setSavingConfig(false);
    }
  };

  // Teacher submit final evaluation
  const handleTeacherSubmit = async () => {
    if (!activeStudent || actionInFlightRef.current) return;
    setModalError(null);
    actionInFlightRef.current = true;
    setIsSubmittingAction(true);
    try {
      const parsedScore = teacherProposedScore.trim() === "" ? null : Number(teacherProposedScore);
      const res = await evaluationApi.submitTeacherEvaluation(courseId, activeStudent.studentId, {
        proposedScore: parsedScore,
        teacherNotes: teacherNotes.trim(),
        overrideReason: teacherOverrideReason.trim(),
      });
      if (!res?.success) {
        throw new Error((res as any)?.error?.message || "Failed to submit final evaluation.");
      }
      notify(res.message || "Evaluation submitted for administrator approval.", "success");
      setActiveStudent(null);
      setModalError(null);
      await loadAll({ silent: true });
      onEvaluationUpdated?.();
    } catch (err: any) {
      const msg = err?.message || "Failed to submit final evaluation.";
      setModalError(msg);
      notify(msg, "error");
    } finally {
      actionInFlightRef.current = false;
      setIsSubmittingAction(false);
    }
  };

  // Validate final approval before opening confirmation modal or sending request
  const getApprovalValidationError = useCallback((): string | null => {
    if (!courseId || !activeStudent?.studentId) {
      return "Missing course or student identifier. Please close and reopen this evaluation.";
    }
    const missingComponents: string[] = activeStudent.provisional?.missingComponents || [];
    if (missingComponents.length > 0 && !overview?.config?.allowMissingComponentOverride) {
      return `Cannot approve final score because required data is missing for: ${missingComponents.join(", ")}. Complete the missing records or enable "Allow missing component override" in Weights & Grading Scale.`;
    }
    const rawInput = adminApprovedScore.trim();
    const candidate =
      rawInput !== ""
        ? Number(rawInput)
        : activeStudent.evaluation?.proposedScore !== null &&
            activeStudent.evaluation?.proposedScore !== undefined
          ? Number(activeStudent.evaluation.proposedScore)
          : activeStudent.provisional?.finalScore !== null &&
              activeStudent.provisional?.finalScore !== undefined
            ? Number(activeStudent.provisional.finalScore)
            : NaN;
    if (!Number.isFinite(candidate) || candidate < 0 || candidate > 100) {
      return "Approved final score must be a valid number between 0 and 100.";
    }
    return null;
  }, [courseId, activeStudent, adminApprovedScore, overview?.config?.allowMissingComponentOverride]);

  const handleOpenConfirmApprove = () => {
    if (isSubmittingAction || actionInFlightRef.current) return;
    setModalError(null);
    setConfirmError(null);
    const validationError = getApprovalValidationError();
    if (validationError) {
      setModalError(validationError);
      notify(validationError, "error");
      return;
    }
    setConfirmApproveOpen(true);
  };

  // Admin review action
  const handleAdminReview = async (
    action: "approve" | "reject" | "request_revision" | "correct_approved"
  ) => {
    if (!activeStudent || !isAdmin || actionInFlightRef.current) return;

    if (action === "approve") {
      setConfirmError(null);
      setModalError(null);
      const validationError = getApprovalValidationError();
      if (validationError) {
        setConfirmError(validationError);
        setModalError(validationError);
        notify(validationError, "error");
        return;
      }
    } else if (action === "reject" || action === "request_revision") {
      setModalError(null);
      if (!adminNotes.trim()) {
        const msg =
          action === "reject"
            ? "Please provide a reason for rejecting this evaluation."
            : "Please explain what revisions are needed from the instructor.";
        setModalError(msg);
        notify(msg, "error");
        return;
      }
    } else if (action === "correct_approved") {
      setModalError(null);
      const num = Number(correctionScore);
      if (!correctionReason.trim()) {
        const msg = "A detailed justification is required to correct an already-approved final score.";
        setModalError(msg);
        notify(msg, "error");
        return;
      }
      if (!Number.isFinite(num) || num < 0 || num > 100) {
        const msg = "Corrected final score must be a valid number between 0 and 100.";
        setModalError(msg);
        notify(msg, "error");
        return;
      }
    }

    const targetCourseId = courseId;
    const targetStudentId = String(activeStudent.studentId);

    actionInFlightRef.current = true;
    setIsSubmittingAction(true);
    try {
      const payload: any = {
        action,
        adminNotes: action === "correct_approved" ? correctionReason.trim() : adminNotes.trim(),
        issueCertificate: adminAutoCert,
      };
      if (action === "approve") {
        payload.approvedScore =
          adminApprovedScore.trim() === "" ? null : Number(adminApprovedScore);
      } else if (action === "correct_approved") {
        payload.approvedScore = Number(correctionScore);
      }

      const res = await evaluationApi.reviewStudentEvaluation(
        targetCourseId,
        targetStudentId,
        payload
      );

      if (!res || res.success !== true || !res.data) {
        throw new Error(res?.error?.message || "Server did not confirm the evaluation update.");
      }

      // Immediately reflect confirmed backend result in local overview state (no page reload needed)
      const data = res.data;
      setOverview((prev: any) => {
        if (!prev || !Array.isArray(prev.students)) return prev;
        const nextStudents = prev.students.map((st: any) => {
          if (String(st.studentId) !== targetStudentId) return st;
          if (action === "approve") {
            const issuedCert = data.certificate
              ? {
                  id: String(data.certificate.id),
                  certificateNumber: data.certificate.certificateNumber || "",
                  verificationCode: data.certificate.verificationCode || "",
                  status: data.certificate.status || "Approved",
                  finalGrade: data.approvedScore,
                  finalLetterGrade: data.approvedGrade,
                  gpa:
                    data.approvedGpa !== undefined && data.approvedGpa !== null
                      ? String(data.approvedGpa)
                      : null,
                  issueDate: data.certificate.issueDate || null,
                  completionDate: data.completedAt || null,
                }
              : st.certificate;
            return {
              ...st,
              enrollmentStatus: data.enrollmentStatus || "Completed",
              displayStatus: data.displayStatus || "Completed",
              completedAt: data.completedAt || st.completedAt,
              progress: 100,
              evaluation: {
                ...st.evaluation,
                id: data.evaluationId || st.evaluation?.id || null,
                status: data.status || "Approved",
                approvedScore: data.approvedScore,
                approvedGrade: data.approvedGrade,
                approvedGpa: data.approvedGpa ?? st.evaluation?.approvedGpa ?? null,
                adminNotes: data.adminNotes ?? st.evaluation?.adminNotes ?? null,
                reviewedAt: data.reviewedAt || st.evaluation?.reviewedAt || null,
                approvedAt: data.approvedAt || st.evaluation?.approvedAt || null,
                completedAt: data.completedAt || st.evaluation?.completedAt || null,
                version: data.version ?? st.evaluation?.version ?? 1,
              },
              certificate: issuedCert,
            };
          }
          if (action === "reject" || action === "request_revision") {
            return {
              ...st,
              displayStatus:
                action === "request_revision" ? "Awaiting Instructor Evaluation" : "In Progress",
              evaluation: {
                ...st.evaluation,
                status: data.status || (action === "reject" ? "Rejected" : "Revision Requested"),
                adminNotes: adminNotes.trim() || st.evaluation?.adminNotes || null,
              },
            };
          }
          if (action === "correct_approved") {
            return {
              ...st,
              evaluation: {
                ...st.evaluation,
                approvedScore: data.approvedScore,
                approvedGrade: data.approvedGrade,
                approvedGpa: data.approvedGpa ?? st.evaluation?.approvedGpa ?? null,
                adminNotes: correctionReason.trim() || st.evaluation?.adminNotes || null,
              },
            };
          }
          return st;
        });
        return {
          ...prev,
          students: nextStudents,
          summary: recomputeSummary(nextStudents),
        };
      });

      notify(res.message || "Evaluation review saved.", "success");
      setConfirmError(null);
      setModalError(null);
      setConfirmApproveOpen(false);
      setActiveStudent(null);
      setShowCorrectionForm(false);

      // Re-sync full server-computed data & audit history silently without blocking closure
      await loadAll({ silent: true });
      onEvaluationUpdated?.();
    } catch (err: any) {
      const msg = err?.message || "Review action failed. Please try again.";
      if (action === "approve") {
        setConfirmError(msg);
      }
      setModalError(msg);
      notify(msg, "error");
    } finally {
      actionInFlightRef.current = false;
      setIsSubmittingAction(false);
    }
  };

  const handleManualIssueCertificate = async (studentId: string) => {
    if (!isAdmin || actionInFlightRef.current) return;
    actionInFlightRef.current = true;
    setIsSubmittingAction(true);
    try {
      const res = await evaluationApi.issueCertificate(courseId, studentId);
      if (!res || res.success !== true || !res.data) {
        throw new Error((res as any)?.error?.message || "Failed to issue certificate.");
      }
      notify(res.message || "Certificate issued.", "success");
      setActiveStudent(null);
      setModalError(null);
      await loadAll({ silent: true });
      onEvaluationUpdated?.();
    } catch (err: any) {
      const msg = err?.message || "Failed to issue certificate.";
      setModalError(msg);
      notify(msg, "error");
    } finally {
      actionInFlightRef.current = false;
      setIsSubmittingAction(false);
    }
  };

  const handleVerifyCertificate = async (token: string) => {
    try {
      const res = await certificateApi.verify(token);
      if (res.success && res.data) {
        setVerifyResult(res.data);
      }
    } catch (err: any) {
      notify(err?.message || "Certificate verification failed.", "error");
    }
  };

  const previewDiffersFromProvisional = useMemo(() => {
    if (!activeStudent) return false;
    const prov = activeStudent.provisional?.finalScore;
    if (prov === null || prov === undefined) return true;
    const prop = Number(teacherProposedScore);
    if (!Number.isFinite(prop)) return true;
    return Math.abs(prop - Number(prov)) > 0.01;
  }, [activeStudent, teacherProposedScore]);

  const summary = overview?.summary || {};
  const cfg = overview?.config || {};

  if (loading && !overview) {
    return (
      <div className="p-8 rounded-2xl border border-white/[0.06] bg-[#0a0b10] flex items-center justify-center gap-3 text-xs text-white/50">
        <RefreshCw size={15} className="animate-spin text-indigo-400" />
        <span>Loading evaluation &amp; attendance records...</span>
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-5 rounded-2xl border border-rose-500/30 bg-rose-500/10 text-rose-200 text-xs flex items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <AlertTriangle size={16} />
          <span>{error}</span>
        </div>
        <button
          type="button"
          onClick={loadAll}
          className="px-3 py-1.5 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 text-white font-bold cursor-pointer"
        >
          Retry
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-5 text-left">
      {/* Header & Section Controls */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h3 className="text-base sm:text-lg font-black text-white flex items-center gap-2">
            <Award size={18} className="text-emerald-400" />
            <span>
              {isAdmin ? "Final Evaluation & Certification" : "Final Evaluation"}
              {courseTitle ? ` — ${courseTitle}` : ""}
            </span>
          </h3>
          <p className="text-[11px] text-white/45 mt-0.5">
            Weights: Exams {cfg.examWeight ?? 50}% • Assignments {cfg.assignmentWeight ?? 30}% • Attendance{" "}
            {cfg.attendanceWeight ?? 20}% • Pass {cfg.passingScore ?? 60}% • Cert Min{" "}
            {cfg.certificateMinScore ?? 75}%
            {!cfg.configured && (
              <span className="ml-2 px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/25 text-[10px] font-bold">
                Default (Unsaved)
              </span>
            )}
          </p>
        </div>

        <button
          type="button"
          onClick={loadAll}
          className="px-3.5 py-2 rounded-xl border border-white/10 bg-white/[0.03] hover:bg-white/[0.07] text-xs font-bold text-white/80 flex items-center gap-1.5 self-start md:self-auto cursor-pointer"
        >
          <RefreshCw size={13} className={loading ? "animate-spin" : ""} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Inline Feedback Banner */}
      {banner && (
        <div
          className={`flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl border text-xs ${
            banner.type === "success"
              ? "bg-emerald-500/10 border-emerald-500/25 text-emerald-200"
              : banner.type === "error"
                ? "bg-rose-500/10 border-rose-500/25 text-rose-200"
                : "bg-indigo-500/10 border-indigo-500/25 text-indigo-200"
          }`}
        >
          <span>{banner.text}</span>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="opacity-70 hover:opacity-100 cursor-pointer"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
        {[
          { label: "Enrolled", value: summary.totalStudents ?? 0, tone: "text-white" },
          { label: "Pending Approval", value: summary.pendingApprovalCount ?? 0, tone: "text-amber-300" },
          { label: "Revision Req.", value: summary.revisionRequestedCount ?? 0, tone: "text-indigo-300" },
          { label: "Completed", value: summary.completedStudents ?? 0, tone: "text-emerald-300" },
          { label: "Certificates", value: summary.certificatesIssuedCount ?? 0, tone: "text-emerald-400" },
          {
            label: "Missing Attend.",
            value: summary.missingAttendanceStudentsCount ?? 0,
            tone: (summary.missingAttendanceStudentsCount ?? 0) > 0 ? "text-rose-300" : "text-white/60",
          },
        ].map((kpi) => (
          <div
            key={kpi.label}
            className="p-3 rounded-xl bg-[#0a0b10] border border-white/[0.06]"
          >
            <p className="text-[10px] font-semibold text-white/40 uppercase tracking-wider">
              {kpi.label}
            </p>
            <p className={`text-lg font-black mt-0.5 ${kpi.tone}`}>{kpi.value}</p>
          </div>
        ))}
      </div>

      {/* Sub-navigation */}
      <div className="flex flex-wrap gap-2 border-b border-white/[0.06] pb-3">
        {[
          { id: "overview" as SubView, label: "Evaluation Table", icon: ClipboardCheck },
          { id: "attendance" as SubView, label: `Attendance (${attendanceData?.sessions?.length ?? 0} Sessions)`, icon: Calendar },
          {
            id: "config" as SubView,
            label: isAdmin ? "Weights & Grading Scale" : "Grading Policy",
            icon: SlidersHorizontal,
          },
          {
            id: "certificates" as SubView,
            label: `Certificates (${summary.certificatesIssuedCount ?? 0})`,
            icon: Award,
          },
        ].map((t) => {
          const Icon = t.icon;
          const active = subView === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubView(t.id)}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer border ${
                active
                  ? "bg-indigo-500/20 border-indigo-500/40 text-indigo-300"
                  : "bg-white/[0.02] border-white/[0.06] text-white/55 hover:text-white hover:bg-white/[0.05]"
              }`}
            >
              <Icon size={13} />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* ================================================================ */}
      {/* SUB-VIEW 1: EVALUATION TABLE                                     */}
      {/* ================================================================ */}
      {subView === "overview" && (
        <div className="space-y-3">
          {/* Search / Filter / Sort Toolbar */}
          <div className="flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center justify-between">
            <div className="relative flex-1 max-w-sm">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-white/35" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search student name, email, ID..."
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#0a0b10] border border-white/10 text-xs text-white placeholder-white/30 focus:outline-none focus:border-indigo-500/60"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="px-3 py-2 rounded-xl bg-[#0a0b10] border border-white/10 text-xs text-white focus:outline-none focus:border-indigo-500/60"
              >
                <option value="all">All Statuses</option>
                <option value="Not Evaluated">Not Evaluated</option>
                <option value="Pending Admin Approval">Pending Admin Approval</option>
                <option value="Revision Requested">Revision Requested</option>
                <option value="Rejected">Rejected</option>
                <option value="Completed">Completed / Approved</option>
                <option value="Missing Attendance">Missing Attendance</option>
              </select>
            </div>
          </div>

          {/* Table */}
          <div className="rounded-2xl border border-white/[0.06] bg-[#0a0b10] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-white/[0.03] border-b border-white/[0.06] text-[10px] uppercase tracking-wider text-white/45">
                  <tr>
                    <th className="px-4 py-3 font-bold">
                      <button
                        type="button"
                        onClick={() => toggleSort("name")}
                        className="flex items-center gap-1 hover:text-white cursor-pointer"
                      >
                        Student <ArrowUpDown size={11} />
                      </button>
                    </th>
                    <th className="px-3 py-3 font-bold">Enrollment</th>
                    <th className="px-3 py-3 font-bold">
                      <button
                        type="button"
                        onClick={() => toggleSort("attendance")}
                        className="flex items-center gap-1 hover:text-white cursor-pointer"
                      >
                        Attendance <ArrowUpDown size={11} />
                      </button>
                    </th>
                    <th className="px-3 py-3 font-bold">Assignments</th>
                    <th className="px-3 py-3 font-bold">Exams</th>
                    <th className="px-3 py-3 font-bold">
                      <button
                        type="button"
                        onClick={() => toggleSort("provisional")}
                        className="flex items-center gap-1 hover:text-white cursor-pointer"
                      >
                        Provisional <ArrowUpDown size={11} />
                      </button>
                    </th>
                    <th className="px-3 py-3 font-bold">Proposed</th>
                    <th className="px-3 py-3 font-bold">
                      <button
                        type="button"
                        onClick={() => toggleSort("approved")}
                        className="flex items-center gap-1 hover:text-white cursor-pointer"
                      >
                        Approved <ArrowUpDown size={11} />
                      </button>
                    </th>
                    <th className="px-3 py-3 font-bold">Status</th>
                    <th className="px-3 py-3 font-bold">Certificate</th>
                    <th className="px-4 py-3 font-bold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05]">
                  {pagedStudents.length === 0 ? (
                    <tr>
                      <td colSpan={11} className="px-4 py-10 text-center text-white/40">
                        No enrolled students match the current filter.
                      </td>
                    </tr>
                  ) : (
                    pagedStudents.map((st) => {
                      const evalBadge =
                        STATUS_BADGE_MAP[st.evaluation?.status] || STATUS_BADGE_MAP["Not Evaluated"];
                      return (
                        <tr key={st.studentId} className="hover:bg-white/[0.02] transition-colors">
                          <td className="px-4 py-3">
                            <div className="font-bold text-white">{st.studentName}</div>
                            <div className="text-[10px] text-white/40 font-mono truncate max-w-[180px]">
                              {st.studentEmail}
                            </div>
                          </td>
                          <td className="px-3 py-3">
                            <span
                              className={`px-2 py-0.5 rounded-md border text-[10px] font-bold ${
                                STATUS_BADGE_MAP[st.enrollmentStatus] || "bg-white/[0.05] border-white/10 text-white/60"
                              }`}
                            >
                              {st.enrollmentStatus}
                            </span>
                          </td>
                          <td className="px-3 py-3">
                            {!st.attendance?.hasData ? (
                              <span className="px-2 py-0.5 rounded-md bg-rose-500/15 border border-rose-500/25 text-rose-300 text-[10px] font-bold">
                                {st.attendance?.totalSessions === 0 ? "No Sessions" : "Missing"}
                              </span>
                            ) : (
                              <div>
                                <span className="font-bold text-white">{fmtScore(st.attendance.percentage)}</span>
                                <div className="text-[10px] text-white/40">
                                  P:{st.attendance.presentCount} L:{st.attendance.lateCount} A:{st.attendance.absentCount}
                                  {st.attendance.missingSessions > 0 && (
                                    <span className="text-amber-300 ml-1">M:{st.attendance.missingSessions}</span>
                                  )}
                                </div>
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-3">
                            <div className="font-bold text-white">
                              {st.assignments?.average !== null ? fmtScore(st.assignments.average) : "—"}
                            </div>
                            <div className="text-[10px] text-white/40">
                              {st.assignments?.graded}/{st.assignments?.total} graded
                            </div>
                          </td>
                          <td className="px-3 py-3">
                            <div className="font-bold text-white">
                              {st.exams?.average !== null ? fmtScore(st.exams.average) : "—"}
                            </div>
                            <div className="text-[10px] text-white/40">
                              {st.exams?.validIncluded}/{st.exams?.total} valid
                              {st.exams?.pendingGrading > 0 && (
                                <span className="text-amber-300 ml-1">({st.exams.pendingGrading} ungraded)</span>
                              )}
                              {st.exams?.unpublished > 0 && (
                                <span className="text-sky-300 ml-1">({st.exams.unpublished} hidden)</span>
                              )}
                            </div>
                          </td>
                          <td className="px-3 py-3">
                            {st.provisional?.isComplete ? (
                              <div className="font-bold text-indigo-300">
                                {fmtScore(st.provisional.finalScore)}{" "}
                                <span className="text-[10px] text-white/60">({st.provisional.letterGrade})</span>
                              </div>
                            ) : (
                              <div>
                                <span className="px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/25 text-amber-300 text-[10px] font-bold">
                                  Incomplete
                                </span>
                                <div className="text-[9px] text-white/40 mt-0.5">
                                  Missing: {(st.provisional?.missingComponents || []).join(", ")}
                                </div>
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-3">
                            {st.evaluation?.proposedScore !== null &&
                            st.evaluation?.proposedScore !== undefined ? (
                              <span className="font-bold text-amber-300">
                                {fmtScore(st.evaluation.proposedScore)}{" "}
                                <span className="text-[10px] text-white/60">({st.evaluation.proposedGrade})</span>
                              </span>
                            ) : (
                              <span className="text-white/30">—</span>
                            )}
                          </td>
                          <td className="px-3 py-3">
                            {st.evaluation?.approvedScore !== null &&
                            st.evaluation?.approvedScore !== undefined ? (
                              <span className="font-bold text-emerald-300">
                                {fmtScore(st.evaluation.approvedScore)}{" "}
                                <span className="text-[10px] text-white/70">({st.evaluation.approvedGrade})</span>
                              </span>
                            ) : (
                              <span className="text-white/30">—</span>
                            )}
                          </td>
                          <td className="px-3 py-3">
                            <span className={`px-2 py-0.5 rounded-md border text-[10px] font-bold whitespace-nowrap ${evalBadge}`}>
                              {st.evaluation?.status || "Not Evaluated"}
                            </span>
                          </td>
                          <td className="px-3 py-3">
                            {st.certificate?.status === "Approved" ? (
                              <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[10px] font-bold whitespace-nowrap">
                                Issued
                              </span>
                            ) : (
                              <span className="text-white/35 text-[10px]">Not Issued</span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <button
                              type="button"
                              onClick={() => openStudentModal(st)}
                              className="px-3 py-1.5 rounded-lg bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-500/30 text-indigo-200 text-[11px] font-bold cursor-pointer whitespace-nowrap"
                            >
                              {isAdmin
                                ? st.evaluation?.status === "Approved"
                                  ? "Inspect"
                                  : "Review"
                                : st.evaluation?.status === "Approved" ||
                                    st.evaluation?.status === "Pending Admin Approval"
                                  ? "View"
                                  : "Evaluate"}
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Pagination */}
            {totalPages > 1 && (
              <div className="flex items-center justify-between px-4 py-2.5 border-t border-white/[0.06] text-[11px] text-white/50">
                <span>
                  Page {page} of {totalPages} ({filteredStudents.length} students)
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="p-1.5 rounded-lg border border-white/10 hover:bg-white/[0.06] disabled:opacity-30 cursor-pointer"
                  >
                    <ChevronLeft size={13} />
                  </button>
                  <button
                    type="button"
                    disabled={page >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="p-1.5 rounded-lg border border-white/10 hover:bg-white/[0.06] disabled:opacity-30 cursor-pointer"
                  >
                    <ChevronRight size={13} />
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ================================================================ */}
      {/* SUB-VIEW 2: ATTENDANCE MANAGEMENT                                */}
      {/* ================================================================ */}
      {subView === "attendance" && (
        <div className="space-y-4">
          {!attendanceData?.sessions || attendanceData.sessions.length === 0 ? (
            <div className="p-8 rounded-2xl border border-white/[0.06] bg-[#0a0b10] text-center text-xs text-white/45">
              No active class sessions exist for this course yet. Create class sessions first to record attendance.
            </div>
          ) : (
            <>
              <div className="flex flex-col md:flex-row gap-3 md:items-center justify-between">
                <div className="flex items-center gap-2 flex-wrap">
                  <label className="text-xs font-bold text-white/60">Session:</label>
                  <select
                    value={selectedSessionId}
                    onChange={(e) => setSelectedSessionId(e.target.value)}
                    className="px-3.5 py-2 rounded-xl bg-[#0a0b10] border border-white/10 text-xs text-white focus:outline-none focus:border-indigo-500"
                  >
                    {attendanceData.sessions.map((sess: any) => (
                      <option key={sess.id} value={sess.id}>
                        {sess.title} — {sess.date} {sess.time} ({sess.status})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleMarkAllPresent}
                    className="px-3 py-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 text-xs font-bold cursor-pointer"
                  >
                    Mark All Present
                  </button>
                  <button
                    type="button"
                    disabled={savingAttendance}
                    onClick={handleSaveAttendance}
                    className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {savingAttendance && <RefreshCw size={13} className="animate-spin" />}
                    <span>Save Session Attendance</span>
                  </button>
                </div>
              </div>

              <div className="rounded-2xl border border-white/[0.06] bg-[#0a0b10] overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-white/[0.03] border-b border-white/[0.06] text-[10px] uppercase tracking-wider text-white/45">
                    <tr>
                      <th className="px-4 py-3 font-bold">Student</th>
                      <th className="px-3 py-3 font-bold">Overall %</th>
                      <th className="px-3 py-3 font-bold">Session Status</th>
                      <th className="px-4 py-3 font-bold">Notes</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.05]">
                    {(attendanceData.students || []).map((st: any) => {
                      const draft = draftAttendance[st.id] || { status: "", notes: "" };
                      return (
                        <tr key={st.id} className="hover:bg-white/[0.02]">
                          <td className="px-4 py-3">
                            <div className="font-bold text-white">{st.name}</div>
                            <div className="text-[10px] text-white/40">{st.email}</div>
                          </td>
                          <td className="px-3 py-3">
                            {st.stats?.hasData ? (
                              <div>
                                <span className="font-bold text-white">{fmtScore(st.stats.percentage)}</span>
                                <div className="text-[10px] text-white/40">
                                  {st.stats.recordedSessions}/{st.stats.totalSessions} recorded
                                </div>
                              </div>
                            ) : (
                              <span className="px-2 py-0.5 rounded bg-rose-500/15 border border-rose-500/25 text-rose-300 text-[10px] font-bold">
                                Missing
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-3">
                            <div className="flex flex-wrap gap-1.5">
                              {(["Present", "Late", "Excused", "Absent"] as AttendanceStatus[]).map((status) => {
                                const selected = draft.status === status;
                                return (
                                  <button
                                    key={status}
                                    type="button"
                                    onClick={() =>
                                      setDraftAttendance((prev) => ({
                                        ...prev,
                                        [st.id]: { ...draft, status },
                                      }))
                                    }
                                    className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold transition-all cursor-pointer ${
                                      selected
                                        ? ATTENDANCE_STYLES[status]
                                        : "bg-white/[0.02] border-white/10 text-white/45 hover:text-white"
                                    }`}
                                  >
                                    {status}
                                  </button>
                                );
                              })}
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <input
                              type="text"
                              value={draft.notes}
                              onChange={(e) =>
                                setDraftAttendance((prev) => ({
                                  ...prev,
                                  [st.id]: { ...draft, notes: e.target.value },
                                }))
                              }
                              placeholder="Optional note..."
                              className="w-full min-w-[160px] px-2.5 py-1.5 rounded-lg bg-[#07080d] border border-white/10 text-xs text-white placeholder-white/25 focus:outline-none focus:border-indigo-500"
                            />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      {/* ================================================================ */}
      {/* SUB-VIEW 3: WEIGHTS & GRADING SCALE                              */}
      {/* ================================================================ */}
      {subView === "config" && (
        <form onSubmit={handleSaveConfig} className="space-y-5 rounded-2xl border border-white/[0.06] bg-[#0a0b10] p-5">
          {!isAdmin && (
            <div className="flex items-center gap-2 p-3 rounded-xl border border-white/10 bg-white/[0.03] text-xs text-white/65">
              <Lock size={14} className="text-indigo-400 shrink-0" />
              <span>Course evaluation weights and grade boundaries are configured by administrators (read-only view).</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-white/75">Exams Weight (%)</label>
              <input
                type="number"
                min={0}
                max={100}
                step="0.5"
                disabled={!isAdmin}
                value={examWeight}
                onChange={(e) => setExamWeight(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl bg-[#07080d] border border-white/10 text-sm text-white disabled:opacity-60"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-white/75">Assignments Weight (%)</label>
              <input
                type="number"
                min={0}
                max={100}
                step="0.5"
                disabled={!isAdmin}
                value={assignmentWeight}
                onChange={(e) => setAssignmentWeight(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl bg-[#07080d] border border-white/10 text-sm text-white disabled:opacity-60"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-white/75">Attendance Weight (%)</label>
              <input
                type="number"
                min={0}
                max={100}
                step="0.5"
                disabled={!isAdmin}
                value={attendanceWeight}
                onChange={(e) => setAttendanceWeight(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl bg-[#07080d] border border-white/10 text-sm text-white disabled:opacity-60"
              />
            </div>
          </div>

          <div
            className={`px-3.5 py-2 rounded-xl border text-xs font-bold ${
              weightTotalValid
                ? "bg-emerald-500/10 border-emerald-500/25 text-emerald-300"
                : "bg-rose-500/10 border-rose-500/25 text-rose-300"
            }`}
          >
            Total Weight: {weightTotal.toFixed(2)}%{" "}
            {weightTotalValid ? "✓ Valid (100%)" : "— Must equal exactly 100%"}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-white/75">Passing Score (%)</label>
              <input
                type="number"
                min={0}
                max={100}
                step="0.5"
                disabled={!isAdmin}
                value={passingScore}
                onChange={(e) => setPassingScore(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl bg-[#07080d] border border-white/10 text-sm text-white disabled:opacity-60"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-white/75">Certificate Minimum Score (%)</label>
              <input
                type="number"
                min={0}
                max={100}
                step="0.5"
                disabled={!isAdmin}
                value={certificateMinScore}
                onChange={(e) => setCertificateMinScore(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl bg-[#07080d] border border-white/10 text-sm text-white disabled:opacity-60"
              />
            </div>
          </div>

          {isAdmin && (
            <label className="flex items-center gap-2.5 text-xs text-white/80 cursor-pointer">
              <input
                type="checkbox"
                checked={allowMissingOverride}
                onChange={(e) => setAllowMissingOverride(e.target.checked)}
                className="rounded border-white/20"
              />
              <span>
                Allow administrator to approve a final score even when a weighted component has missing data (explicit override)
              </span>
            </label>
          )}

          {/* Grading Scale Table */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold text-white/80 uppercase tracking-wider">Grading Scale Boundaries</h4>
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => setGradeScale((prev) => [...prev, { letter: "", minScore: "0", gpa: "0" }])}
                  className="px-2.5 py-1 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 text-[11px] font-bold text-white flex items-center gap-1 cursor-pointer"
                >
                  <Plus size={12} /> Add Band
                </button>
              )}
            </div>
            <div className="space-y-2">
              {gradeScale.map((band, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                  <div className="col-span-4">
                    <input
                      type="text"
                      disabled={!isAdmin}
                      placeholder="Letter (e.g. A)"
                      value={band.letter}
                      onChange={(e) =>
                        setGradeScale((prev) =>
                          prev.map((b, i) => (i === idx ? { ...b, letter: e.target.value } : b))
                        )
                      }
                      className="w-full px-3 py-1.5 rounded-lg bg-[#07080d] border border-white/10 text-xs text-white disabled:opacity-60"
                    />
                  </div>
                  <div className="col-span-4">
                    <input
                      type="number"
                      disabled={!isAdmin}
                      min={0}
                      max={100}
                      placeholder="Min Score %"
                      value={band.minScore}
                      onChange={(e) =>
                        setGradeScale((prev) =>
                          prev.map((b, i) => (i === idx ? { ...b, minScore: e.target.value } : b))
                        )
                      }
                      className="w-full px-3 py-1.5 rounded-lg bg-[#07080d] border border-white/10 text-xs text-white disabled:opacity-60"
                    />
                  </div>
                  <div className="col-span-3">
                    <input
                      type="number"
                      disabled={!isAdmin}
                      min={0}
                      max={4}
                      step="0.1"
                      placeholder="GPA"
                      value={band.gpa}
                      onChange={(e) =>
                        setGradeScale((prev) =>
                          prev.map((b, i) => (i === idx ? { ...b, gpa: e.target.value } : b))
                        )
                      }
                      className="w-full px-3 py-1.5 rounded-lg bg-[#07080d] border border-white/10 text-xs text-white disabled:opacity-60"
                    />
                  </div>
                  <div className="col-span-1 text-right">
                    {isAdmin && gradeScale.length > 2 && (
                      <button
                        type="button"
                        onClick={() => setGradeScale((prev) => prev.filter((_, i) => i !== idx))}
                        className="p-1.5 text-rose-400 hover:text-rose-300 cursor-pointer"
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {isAdmin && (
            <div className="flex items-center justify-between pt-2 border-t border-white/[0.06]">
              <p className="text-[11px] text-white/40">
                Updating weights recalculates provisional scores only. Already-approved historical evaluations remain unchanged.
              </p>
              <button
                type="submit"
                disabled={savingConfig || !weightTotalValid}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {savingConfig ? "Saving..." : "Save Configuration"}
              </button>
            </div>
          )}
        </form>
      )}

      {/* ================================================================ */}
      {/* SUB-VIEW 4: CERTIFICATES                                         */}
      {/* ================================================================ */}
      {subView === "certificates" && (
        <div className="rounded-2xl border border-white/[0.06] bg-[#0a0b10] overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-white/[0.03] border-b border-white/[0.06] text-[10px] uppercase tracking-wider text-white/45">
              <tr>
                <th className="px-4 py-3 font-bold">Student</th>
                <th className="px-3 py-3 font-bold">Approved Score</th>
                <th className="px-3 py-3 font-bold">Grade</th>
                <th className="px-3 py-3 font-bold">Certificate #</th>
                <th className="px-3 py-3 font-bold">Issue Date</th>
                <th className="px-3 py-3 font-bold">Status</th>
                <th className="px-4 py-3 font-bold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05]">
              {(overview?.students || []).map((st: any) => {
                const cert = st.certificate;
                const eligible =
                  st.enrollmentStatus === "Completed" &&
                  st.evaluation?.status === "Approved" &&
                  (st.evaluation?.approvedScore ?? 0) >= (cfg.certificateMinScore ?? 75);
                return (
                  <tr key={st.studentId} className="hover:bg-white/[0.02]">
                    <td className="px-4 py-3">
                      <div className="font-bold text-white">{st.studentName}</div>
                      <div className="text-[10px] text-white/40">{st.studentEmail}</div>
                    </td>
                    <td className="px-3 py-3 font-bold text-white">
                      {fmtScore(st.evaluation?.approvedScore)}
                    </td>
                    <td className="px-3 py-3 text-white/80">{st.evaluation?.approvedGrade || "—"}</td>
                    <td className="px-3 py-3 font-mono text-[11px] text-indigo-300">
                      {cert?.certificateNumber || "—"}
                    </td>
                    <td className="px-3 py-3 text-white/60">{cert?.issueDate || "—"}</td>
                    <td className="px-3 py-3">
                      {cert?.status === "Approved" ? (
                        <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[10px] font-bold">
                          Issued
                        </span>
                      ) : eligible ? (
                        <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-amber-300 text-[10px] font-bold">
                          Eligible
                        </span>
                      ) : (
                        <span className="text-white/35 text-[10px]">Not Eligible</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex items-center justify-end gap-2">
                        {cert?.verificationCode && (
                          <button
                            type="button"
                            onClick={() => handleVerifyCertificate(cert.verificationCode)}
                            className="px-2.5 py-1 rounded-lg border border-indigo-500/30 bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-300 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                          >
                            <Eye size={12} /> Verify
                          </button>
                        )}
                        {isAdmin && eligible && !cert && (
                          <button
                            type="button"
                            disabled={isSubmittingAction}
                            onClick={() => handleManualIssueCertificate(st.studentId)}
                            className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
                          >
                            Issue Certificate
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* ================================================================ */}
      {/* MODAL: STUDENT DETAILED EVALUATION / SUBMIT / REVIEW             */}
      {/* ================================================================ */}
      {activeStudent && (
        <div
          {...createSafeBackdropProps(closeDetailModal, detailBackdropRef, isSubmittingAction)}
          className="fixed inset-0 z-[120] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-3xl border border-white/10 bg-[#0c0d14] shadow-2xl p-6 space-y-5 text-left"
          >
            <div className="flex items-start justify-between gap-4 border-b border-white/[0.08] pb-4">
              <div>
                <h4 className="text-lg font-black text-white">{activeStudent.studentName}</h4>
                <p className="text-xs text-white/45 font-mono">{activeStudent.studentEmail}</p>
                <div className="flex flex-wrap items-center gap-2 mt-2">
                  <span
                    className={`px-2 py-0.5 rounded-md border text-[10px] font-bold ${
                      STATUS_BADGE_MAP[activeStudent.evaluation?.status] || STATUS_BADGE_MAP["Not Evaluated"]
                    }`}
                  >
                    {activeStudent.evaluation?.status || "Not Evaluated"}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-md border text-[10px] font-bold ${
                      STATUS_BADGE_MAP[activeStudent.enrollmentStatus] || "bg-white/5 border-white/10 text-white/60"
                    }`}
                  >
                    Enrollment: {activeStudent.enrollmentStatus}
                  </span>
                  {activeStudent.certificate?.certificateNumber && (
                    <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[10px] font-mono font-bold">
                      Cert: {activeStudent.certificate.certificateNumber}
                    </span>
                  )}
                </div>
              </div>
              <button
                type="button"
                disabled={isSubmittingAction}
                onClick={closeDetailModal}
                className="p-2 rounded-xl border border-white/10 text-white/50 hover:text-white cursor-pointer disabled:opacity-40"
              >
                <X size={16} />
              </button>
            </div>

            {modalError && (
              <div
                role="alert"
                className="flex items-start gap-2.5 p-3 rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-200 text-xs"
              >
                <AlertTriangle size={15} className="shrink-0 mt-0.5 text-rose-300" />
                <span className="flex-1 leading-relaxed">{modalError}</span>
                <button
                  type="button"
                  onClick={() => setModalError(null)}
                  className="opacity-70 hover:opacity-100 cursor-pointer shrink-0"
                >
                  <X size={13} />
                </button>
              </div>
            )}

            {/* Weighted Calculation Breakdown */}
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
              <div className="p-3 rounded-xl bg-white/[0.02] border border-white/[0.07]">
                <p className="text-[10px] text-white/40 font-bold uppercase">Exams ({cfg.examWeight}%)</p>
                <p className="text-base font-black text-white mt-0.5">
                  {fmtScore(activeStudent.provisional?.examComponentScore)}
                </p>
                <p className="text-[10px] text-indigo-300">
                  Contribution: {fmtScore(activeStudent.provisional?.weightedExamContribution, " pts")}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-white/[0.02] border border-white/[0.07]">
                <p className="text-[10px] text-white/40 font-bold uppercase">
                  Assignments ({cfg.assignmentWeight}%)
                </p>
                <p className="text-base font-black text-white mt-0.5">
                  {fmtScore(activeStudent.provisional?.assignmentComponentScore)}
                </p>
                <p className="text-[10px] text-indigo-300">
                  Contribution: {fmtScore(activeStudent.provisional?.weightedAssignmentContribution, " pts")}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-white/[0.02] border border-white/[0.07]">
                <p className="text-[10px] text-white/40 font-bold uppercase">
                  Attendance ({cfg.attendanceWeight}%)
                </p>
                <p className="text-base font-black text-white mt-0.5">
                  {activeStudent.attendance?.hasData ? fmtScore(activeStudent.attendance.percentage) : "Missing"}
                </p>
                <p className="text-[10px] text-indigo-300">
                  Contribution: {fmtScore(activeStudent.provisional?.weightedAttendanceContribution, " pts")}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-indigo-500/10 border border-indigo-500/30">
                <p className="text-[10px] text-indigo-300 font-bold uppercase">Provisional Final</p>
                <p className="text-base font-black text-white mt-0.5">
                  {activeStudent.provisional?.isComplete
                    ? `${fmtScore(activeStudent.provisional.finalScore)} (${activeStudent.provisional.letterGrade})`
                    : "Incomplete"}
                </p>
                {!activeStudent.provisional?.isComplete && (
                  <p className="text-[10px] text-amber-300">
                    Missing: {(activeStudent.provisional?.missingComponents || []).join(", ")}
                  </p>
                )}
              </div>
            </div>

            {/* Exam Breakdown */}
            <div className="space-y-2">
              <h5 className="text-xs font-bold text-white/75 uppercase tracking-wider">Exam Results</h5>
              <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] divide-y divide-white/[0.05]">
                {(activeStudent.exams?.items || []).length === 0 ? (
                  <div className="p-3 text-xs text-white/40">No published exams in this course.</div>
                ) : (
                  activeStudent.exams.items.map((ex: any) => (
                    <div key={ex.examId} className="px-3 py-2 flex items-center justify-between gap-2 text-xs">
                      <div>
                        <span className="font-semibold text-white">{ex.title}</span>
                        <span className="text-[10px] text-white/40 ml-2">({ex.examType})</span>
                        {ex.exclusionReason && (
                          <div className="text-[10px] text-amber-300">{ex.exclusionReason}</div>
                        )}
                      </div>
                      <div className="text-right">
                        {ex.includedInAverage ? (
                          <span className="font-bold text-emerald-300">
                            {ex.score}/{ex.maxPoints} ({fmtScore(ex.percentage)})
                          </span>
                        ) : (
                          <span className="text-white/40 text-[10px]">Excluded</span>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Assignment Breakdown */}
            <div className="space-y-2">
              <h5 className="text-xs font-bold text-white/75 uppercase tracking-wider">Assignment Results</h5>
              <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] divide-y divide-white/[0.05]">
                {(activeStudent.assignments?.items || []).length === 0 ? (
                  <div className="p-3 text-xs text-white/40">No active assignments in this course.</div>
                ) : (
                  activeStudent.assignments.items.map((a: any) => (
                    <div key={a.assignmentId} className="px-3 py-2 flex items-center justify-between gap-2 text-xs">
                      <div>
                        <span className="font-semibold text-white">{a.title}</span>
                        <span className="text-[10px] text-white/40 ml-2">Status: {a.submissionStatus}</span>
                      </div>
                      <div>
                        {a.includedInAverage ? (
                          <span className="font-bold text-emerald-300">
                            {a.grade}/{a.maxPoints} ({fmtScore(a.percentage)})
                          </span>
                        ) : (
                          <span className="text-white/40 text-[10px]">Excluded</span>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Instructor Proposal Summary (if exists) */}
            {activeStudent.evaluation?.proposedScore !== null &&
              activeStudent.evaluation?.proposedScore !== undefined && (
                <div className="p-4 rounded-2xl border border-amber-500/25 bg-amber-500/[0.06] space-y-1.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-amber-300">Instructor Proposed Score</span>
                    <span className="font-black text-white">
                      {fmtScore(activeStudent.evaluation.proposedScore)} ({activeStudent.evaluation.proposedGrade})
                    </span>
                  </div>
                  {activeStudent.evaluation.overrideReason && (
                    <p className="text-white/80">
                      <strong className="text-amber-200">Override Explanation:</strong>{" "}
                      {activeStudent.evaluation.overrideReason}
                    </p>
                  )}
                  {activeStudent.evaluation.teacherNotes && (
                    <p className="text-white/70">
                      <strong>Notes:</strong> {activeStudent.evaluation.teacherNotes}
                    </p>
                  )}
                </div>
              )}

            {/* TEACHER SUBMISSION FORM */}
            {!isAdmin &&
              activeStudent.evaluation?.status !== "Approved" &&
              activeStudent.evaluation?.status !== "Pending Admin Approval" && (
                <div className="p-4 rounded-2xl border border-indigo-500/25 bg-indigo-500/[0.06] space-y-3">
                  <h5 className="text-xs font-bold text-indigo-300 flex items-center gap-1.5">
                    <Send size={13} /> Submit Final Grade Proposal to Administrator
                  </h5>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="text-[11px] font-bold text-white/70">Proposed Final Score (0–100)</label>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        step="0.01"
                        value={teacherProposedScore}
                        onChange={(e) => setTeacherProposedScore(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl bg-[#07080d] border border-white/10 text-sm text-white"
                      />
                    </div>
                  </div>
                  {previewDiffersFromProvisional && (
                    <div className="space-y-1">
                      <label className="text-[11px] font-bold text-amber-300">
                        Explanation Required (score differs from provisional or data is missing) *
                      </label>
                      <textarea
                        rows={2}
                        value={teacherOverrideReason}
                        onChange={(e) => setTeacherOverrideReason(e.target.value)}
                        placeholder="Explain why the proposed score differs from the automatic calculation..."
                        className="w-full px-3 py-2 rounded-xl bg-[#07080d] border border-amber-500/30 text-xs text-white"
                      />
                    </div>
                  )}
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-white/70">Evaluation Notes (optional)</label>
                    <textarea
                      rows={2}
                      value={teacherNotes}
                      onChange={(e) => setTeacherNotes(e.target.value)}
                      placeholder="Comments for the administrator..."
                      className="w-full px-3 py-2 rounded-xl bg-[#07080d] border border-white/10 text-xs text-white"
                    />
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={isSubmittingAction}
                      onClick={handleTeacherSubmit}
                      className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <Send size={13} />
                      <span>{isSubmittingAction ? "Submitting..." : "Submit for Admin Approval"}</span>
                    </button>
                  </div>
                </div>
              )}

            {/* ADMIN APPROVAL / REJECTION / REVISION */}
            {isAdmin && activeStudent.evaluation?.status !== "Approved" && (
              <div className="p-4 rounded-2xl border border-emerald-500/25 bg-emerald-500/[0.06] space-y-3">
                <h5 className="text-xs font-bold text-emerald-300 flex items-center gap-1.5">
                  <ShieldCheck size={14} /> Administrator Review &amp; Approval
                </h5>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-white/70">Final Score to Approve (0–100)</label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step="0.01"
                      value={adminApprovedScore}
                      onChange={(e) => {
                        setAdminApprovedScore(e.target.value);
                        if (modalError) setModalError(null);
                        if (confirmError) setConfirmError(null);
                      }}
                      className="w-full px-3 py-2 rounded-xl bg-[#07080d] border border-white/10 text-sm text-white"
                    />
                  </div>
                  <label className="flex items-center gap-2 text-xs text-white/80 cursor-pointer pb-2">
                    <input
                      type="checkbox"
                      checked={adminAutoCert}
                      onChange={(e) => setAdminAutoCert(e.target.checked)}
                    />
                    <span>Issue certificate if score ≥ {cfg.certificateMinScore ?? 75}%</span>
                  </label>
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-white/70">
                    Administrator Notes (required for Reject / Request Revision)
                  </label>
                  <textarea
                    rows={2}
                    value={adminNotes}
                    onChange={(e) => {
                      setAdminNotes(e.target.value);
                      if (modalError) setModalError(null);
                    }}
                    placeholder="Decision notes or requested revisions..."
                    className="w-full px-3 py-2 rounded-xl bg-[#07080d] border border-white/10 text-xs text-white"
                  />
                </div>
                <div className="flex flex-wrap justify-end gap-2">
                  <button
                    type="button"
                    disabled={isSubmittingAction}
                    onClick={() => handleAdminReview("reject")}
                    className="px-3.5 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300 text-xs font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                  >
                    <XCircle size={13} /> Reject
                  </button>
                  <button
                    type="button"
                    disabled={isSubmittingAction}
                    onClick={() => handleAdminReview("request_revision")}
                    className="px-3.5 py-2 rounded-xl bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-500/30 text-indigo-300 text-xs font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                  >
                    <Clock size={13} /> Request Revision
                  </button>
                  <button
                    type="button"
                    disabled={isSubmittingAction}
                    onClick={handleOpenConfirmApprove}
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <CheckCircle2 size={13} /> Approve &amp; Complete Course
                  </button>
                </div>
              </div>
            )}

            {/* ADMIN SAFE POST-APPROVAL CORRECTION */}
            {isAdmin && activeStudent.evaluation?.status === "Approved" && (
              <div className="p-4 rounded-2xl border border-white/10 bg-white/[0.02] space-y-3">
                <div className="flex items-center justify-between">
                  <div className="text-xs">
                    <span className="font-bold text-emerald-300">Approved Score:</span>{" "}
                    <span className="font-black text-white">
                      {fmtScore(activeStudent.evaluation.approvedScore)} ({activeStudent.evaluation.approvedGrade})
                    </span>
                    <span className="text-white/40 ml-2">v{activeStudent.evaluation.version || 1}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowCorrectionForm((v) => !v)}
                    className="px-3 py-1 rounded-lg border border-amber-500/30 bg-amber-500/10 text-amber-300 text-[11px] font-bold cursor-pointer"
                  >
                    {showCorrectionForm ? "Cancel Correction" : "Correct Approved Score"}
                  </button>
                </div>
                {showCorrectionForm && (
                  <div className="space-y-2.5 pt-2 border-t border-white/[0.06]">
                    <p className="text-[11px] text-amber-200/80">
                      Original approval history is preserved. Previously issued certificates are NOT silently overwritten.
                    </p>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step="0.01"
                      value={correctionScore}
                      onChange={(e) => setCorrectionScore(e.target.value)}
                      placeholder="New corrected score"
                      className="w-full px-3 py-2 rounded-xl bg-[#07080d] border border-white/10 text-xs text-white"
                    />
                    <textarea
                      rows={2}
                      value={correctionReason}
                      onChange={(e) => setCorrectionReason(e.target.value)}
                      placeholder="Mandatory justification for score correction..."
                      className="w-full px-3 py-2 rounded-xl bg-[#07080d] border border-amber-500/30 text-xs text-white"
                    />
                    <button
                      type="button"
                      disabled={isSubmittingAction}
                      onClick={() => handleAdminReview("correct_approved")}
                      className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                    >
                      Save Audited Correction
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Immutable Audit History */}
            {(activeStudent.history || []).length > 0 && (
              <div className="space-y-2">
                <h5 className="text-xs font-bold text-white/75 uppercase tracking-wider flex items-center gap-1.5">
                  <History size={13} /> Evaluation &amp; Approval History
                </h5>
                <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] divide-y divide-white/[0.05] max-h-48 overflow-y-auto">
                  {activeStudent.history.map((h: any) => (
                    <div key={h.id} className="px-3 py-2 text-[11px] flex flex-col gap-0.5">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-white">{ACTION_LABELS[h.action] || h.action}</span>
                        <span className="text-white/40 font-mono">{h.createdAt}</span>
                      </div>
                      <div className="text-white/60">
                        By {h.actorName} ({h.actorRole})
                        {h.score !== null && ` • Score: ${h.score}% (${h.grade || ""})`}
                      </div>
                      {h.notes && <div className="text-white/50 italic">{h.notes}</div>}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Confirmation Dialog for Approval & Certificate Issuance */}
      {confirmApproveOpen && activeStudent && (() => {
        const previewScore =
          adminApprovedScore.trim() !== ""
            ? Number(adminApprovedScore)
            : activeStudent.evaluation?.proposedScore !== null &&
                activeStudent.evaluation?.proposedScore !== undefined
              ? Number(activeStudent.evaluation.proposedScore)
              : activeStudent.provisional?.finalScore !== null &&
                  activeStudent.provisional?.finalScore !== undefined
                ? Number(activeStudent.provisional.finalScore)
                : null;
        const previewGrade = resolvePreviewGrade(previewScore, cfg.gradeScale);
        const certMin = Number(cfg.certificateMinScore ?? 75);
        const willIssueCert = adminAutoCert && previewScore !== null && previewScore >= certMin;

        return (
          <div
            {...createSafeBackdropProps(closeConfirmModal, confirmBackdropRef, isSubmittingAction)}
            className="fixed inset-0 z-[140] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-2xl border border-white/10 bg-[#0e1018] p-6 space-y-4 shadow-2xl"
            >
              <h4 className="text-base font-black text-white flex items-center gap-2">
                <FileCheck2 size={18} className="text-emerald-400" />
                Confirm Final Approval
              </h4>
              <p className="text-xs text-white/70 leading-relaxed">
                Approve final score{" "}
                <strong className="text-white">
                  {previewScore !== null && Number.isFinite(previewScore)
                    ? `${fmtScore(previewScore)}${previewGrade ? ` (${previewGrade})` : ""}`
                    : "—"}
                </strong>{" "}
                for <strong className="text-white">{activeStudent.studentName}</strong> and mark their
                enrollment as <strong className="text-emerald-300">Completed</strong>?
                {adminAutoCert
                  ? willIssueCert
                    ? ` This score meets the certificate threshold (≥ ${certMin}%), so an official certificate will be issued automatically.`
                    : ` This score is below the certificate threshold (${certMin}%), so no certificate will be issued.`
                  : " Automatic certificate issuance is turned off for this approval."}
              </p>

              {confirmError && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 p-3 rounded-xl border border-rose-500/35 bg-rose-500/10 text-rose-200 text-xs leading-relaxed"
                >
                  <AlertTriangle size={15} className="shrink-0 mt-0.5 text-rose-300" />
                  <span>{confirmError}</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={isSubmittingAction}
                  onClick={closeConfirmModal}
                  className="px-4 py-2 rounded-xl border border-white/10 bg-white/[0.04] hover:bg-white/[0.08] text-xs font-bold text-white/80 cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isSubmittingAction}
                  onClick={() => handleAdminReview("approve")}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {isSubmittingAction && <RefreshCw size={13} className="animate-spin" />}
                  <span>
                    {isSubmittingAction
                      ? "Processing..."
                      : confirmError
                        ? "Retry Approval"
                        : "Confirm & Approve"}
                  </span>
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Certificate Verification Modal */}
      {verifyResult && (
        <div
          {...createSafeBackdropProps(() => setVerifyResult(null), verifyBackdropRef)}
          className="fixed inset-0 z-[150] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-emerald-500/30 bg-[#0e1018] p-6 space-y-3 shadow-2xl text-xs"
          >
            <h4 className="text-base font-black text-emerald-300 flex items-center gap-2">
              <Award size={18} /> Certificate Registry Verification
            </h4>
            <div className="space-y-1.5 text-white/80">
              <p><strong>Status:</strong> {verifyResult.verified ? "Valid & Verified" : verifyResult.status}</p>
              <p><strong>Student:</strong> {verifyResult.studentName}</p>
              <p><strong>Course:</strong> {verifyResult.courseTitle}</p>
              <p><strong>Certificate #:</strong> <span className="font-mono text-indigo-300">{verifyResult.certificateNumber}</span></p>
              {verifyResult.finalGrade !== null && verifyResult.finalGrade !== undefined && (
                <p><strong>Final Score:</strong> {verifyResult.finalGrade}% {verifyResult.finalLetterGrade ? `(${verifyResult.finalLetterGrade})` : ""}</p>
              )}
              {verifyResult.completionDate && <p><strong>Completion Date:</strong> {verifyResult.completionDate}</p>}
              {verifyResult.issueDate && <p><strong>Issue Date:</strong> {verifyResult.issueDate}</p>}
            </div>
            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => setVerifyResult(null)}
                className="px-4 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-white font-bold cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default FinalEvaluationSection;
