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
  Revoked: "bg-rose-500/15 border-rose-500/35 text-rose-300",
  failed: "bg-rose-500/20 border-rose-500/40 text-rose-200",
  Failed: "bg-rose-500/20 border-rose-500/40 text-rose-200",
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
  admin_override_approved: "Admin Approved (Override)",
  admin_rejected: "Admin Rejected Proposal",
  admin_revision_requested: "Admin Requested Revision",
  admin_score_corrected: "Admin Corrected Approved Score",
  admin_marked_failed: "Admin Marked Student as Failed",
  admin_failure_reversed: "Admin Reversed Failure Decision",
  certificate_issued: "Certificate Issued",
  certificate_revoked: "Certificate Revoked",
};

const CALC_METHOD_LABELS: Record<string, string> = {
  weighted_complete: "Standard Weighted Calculation",
  available_weights_redistributed: "Redistributed Available Weights",
  manual_score: "Explicit Manual Score",
  zero_for_missing: "Missing Components Counted as 0%",
  failed_decision: "Marked as Failed",
};

function isFailed(status: string | null | undefined): boolean {
  return String(status || "").trim().toLowerCase() === "failed";
}

function formatStatusLabel(status: string | null | undefined): string {
  if (!status) return "Not Evaluated";
  if (isFailed(status)) return "Failed / مردود";
  return status;
}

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
  const failedStudentsCount = students.filter(
    (s) => isFailed(s.enrollmentStatus) || isFailed(s.evaluation?.status)
  ).length;
  const completedStudents = students.filter(
    (s) =>
      !isFailed(s.enrollmentStatus) &&
      !isFailed(s.evaluation?.status) &&
      (s.enrollmentStatus === "Completed" || s.evaluation?.status === "Approved")
  ).length;
  const overrideApprovedCount = students.filter((s) => Boolean(s.evaluation?.overrideUsed)).length;
  const pendingApprovalCount = students.filter(
    (s) => s.evaluation?.status === "Pending Admin Approval"
  ).length;
  const revisionRequestedCount = students.filter(
    (s) => s.evaluation?.status === "Revision Requested"
  ).length;
  const certificatesIssuedCount = students.filter(
    (s) => s.certificate && s.certificate.status === "Approved" && !s.certificate.revoked
  ).length;
  const missingAttendanceStudentsCount = students.filter((s) => !s.attendance?.hasData).length;
  const provScores = students
    .map((s) => s.provisional?.finalScore)
    .filter((v): v is number => v !== null && v !== undefined && Number.isFinite(Number(v)));
  const appScores = students
    .filter((s) => !isFailed(s.evaluation?.status))
    .map((s) => s.evaluation?.approvedScore)
    .filter((v): v is number => v !== null && v !== undefined && Number.isFinite(Number(v)));
  const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

  return {
    totalStudents: students.length,
    completedStudents,
    failedStudentsCount,
    overrideApprovedCount,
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
  const [overrideMethod, setOverrideMethod] = useState<
    "available_weights_redistributed" | "manual_score" | "zero_for_missing"
  >("available_weights_redistributed");
  const [overrideReason, setOverrideReason] = useState("");
  const [overrideConfirmed, setOverrideConfirmed] = useState(false);
  const [overrideManualScore, setOverrideManualScore] = useState("");

  // Failure & reversal modal state
  const [failModalOpen, setFailModalOpen] = useState(false);
  const [failReason, setFailReason] = useState("");
  const [failVisibleToStudent, setFailVisibleToStudent] = useState(false);
  const [failScoreInput, setFailScoreInput] = useState("");
  const [failRevokeCert, setFailRevokeCert] = useState(false);
  const [failError, setFailError] = useState<string | null>(null);
  const [showReverseFailureForm, setShowReverseFailureForm] = useState(false);
  const [reverseFailureReason, setReverseFailureReason] = useState("");

  const [modalError, setModalError] = useState<string | null>(null);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [verifyResult, setVerifyResult] = useState<any | null>(null);

  const detailBackdropRef = useRef(false);
  const confirmBackdropRef = useRef(false);
  const failBackdropRef = useRef(false);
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
    setFailModalOpen(false);
    setShowCorrectionForm(false);
    setShowReverseFailureForm(false);
    setModalError(null);
    setConfirmError(null);
    setFailError(null);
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
    setFailModalOpen(false);
    setShowCorrectionForm(false);
    setShowReverseFailureForm(false);
    setModalError(null);
    setConfirmError(null);
    setFailError(null);
  }, [isSubmittingAction]);

  const closeConfirmModal = useCallback(() => {
    if (isSubmittingAction || actionInFlightRef.current) return;
    setConfirmApproveOpen(false);
    setConfirmError(null);
  }, [isSubmittingAction]);

  const closeFailModal = useCallback(() => {
    if (isSubmittingAction || actionInFlightRef.current) return;
    setFailModalOpen(false);
    setFailError(null);
  }, [isSubmittingAction]);

  useGlobalModalEscape(
    Boolean(activeStudent) && !confirmApproveOpen && !failModalOpen,
    closeDetailModal,
    isSubmittingAction
  );
  useGlobalModalEscape(confirmApproveOpen, closeConfirmModal, isSubmittingAction);
  useGlobalModalEscape(failModalOpen, closeFailModal, isSubmittingAction);
  useGlobalModalEscape(Boolean(verifyResult), () => setVerifyResult(null));

  const openStudentModal = (st: any) => {
    const latest =
      (overview?.students || []).find(
        (row: any) => String(row.studentId) === String(st.studentId)
      ) || st;
    setActiveStudent(latest);
    setShowCorrectionForm(false);
    setShowReverseFailureForm(false);
    setConfirmApproveOpen(false);
    setFailModalOpen(false);
    setModalError(null);
    setConfirmError(null);
    setFailError(null);
    setOverrideConfirmed(false);
    setOverrideReason("");
    setOverrideMethod(
      latest.provisional?.overrideOptions?.availableWeightsRedistributed?.supported
        ? "available_weights_redistributed"
        : "manual_score"
    );
    setOverrideManualScore(
      latest.evaluation?.proposedScore !== null && latest.evaluation?.proposedScore !== undefined
        ? String(latest.evaluation.proposedScore)
        : ""
    );
    setFailReason("");
    setFailVisibleToStudent(false);
    setFailScoreInput(
      latest.provisional?.finalScore !== null && latest.provisional?.finalScore !== undefined
        ? String(latest.provisional.finalScore)
        : ""
    );
    setFailRevokeCert(false);
    setReverseFailureReason("");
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
          (s) =>
            !isFailed(s.enrollmentStatus) &&
            !isFailed(s.evaluation?.status) &&
            (s.enrollmentStatus === "Completed" || s.evaluation?.status === "Approved")
        );
      } else if (statusFilter === "failed") {
        list = list.filter((s) => isFailed(s.enrollmentStatus) || isFailed(s.evaluation?.status));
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
  const getApprovalValidationError = useCallback(
    (strictOverride = false): string | null => {
      if (!courseId || !activeStudent?.studentId) {
        return "Missing course or student identifier. Please close and reopen this evaluation.";
      }
      if (isFailed(activeStudent.evaluation?.status) || isFailed(activeStudent.enrollmentStatus)) {
        return "وضعیت این دانشجو مردود (Failed) است. برای تایید نمره نهایی، ابتدا تصمیم مردودی را لغو کنید.";
      }
      const missingComponents: string[] = activeStudent.provisional?.missingComponents || [];
      const hasMissing = missingComponents.length > 0;
      if (hasMissing && !overview?.config?.allowMissingComponentOverride) {
        const details = (activeStudent.provisional?.missingComponentDetails || [])
          .map((d: any) => `${d.label}: ${d.reasonMessage}`)
          .join(" • ");
        return `تایید نهایی متوقف شد زیرا داده‌های الزامی ناقص است (${missingComponents.join(", ")}). ${details} — داده‌ها را تکمیل کنید یا گزینه «Allow missing component override» را در تنظیمات ارزیابی فعال کنید.`;
      }
      if (hasMissing) {
        // When opening the confirmation modal, allow opening the override step so admin can choose method, reason & confirm checkbox
        if (!strictOverride) return null;
        if (!overrideConfirmed) {
          return "لطفاً تیک تایید صریح Override را فعال کنید.";
        }
        if (!overrideReason.trim()) {
          return "ثبت دلیل تایید با داده ناقص (Override Reason) الزامی است.";
        }
        if (overrideMethod === "available_weights_redistributed") {
          const opt = activeStudent.provisional?.overrideOptions?.availableWeightsRedistributed;
          if (!opt?.supported || opt.score === null) {
            return "هیچ جزء وزن‌داری داده ثبت‌شده ندارد. لطفاً روش نمره دستی را انتخاب کنید.";
          }
          return null;
        }
        if (overrideMethod === "zero_for_missing") {
          return null;
        }
        // manual_score
        const num = Number(overrideManualScore);
        if (overrideManualScore.trim() === "" || !Number.isFinite(num) || num < 0 || num > 100) {
          return "برای روش نمره دستی، باید عددی معتبر بین ۰ تا ۱۰۰ وارد کنید.";
        }
        return null;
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
    },
    [
      courseId,
      activeStudent,
      adminApprovedScore,
      overview?.config?.allowMissingComponentOverride,
      overrideConfirmed,
      overrideReason,
      overrideMethod,
      overrideManualScore,
    ]
  );

  const handleOpenConfirmApprove = () => {
    if (isSubmittingAction || actionInFlightRef.current) return;
    setModalError(null);
    setConfirmError(null);
    const validationError = getApprovalValidationError(false);
    if (validationError) {
      setModalError(validationError);
      notify(validationError, "error");
      return;
    }
    if ((activeStudent?.provisional?.missingComponents || []).length > 0) {
      setOverrideConfirmed(false);
      setOverrideMethod(
        activeStudent?.provisional?.overrideOptions?.availableWeightsRedistributed?.supported
          ? "available_weights_redistributed"
          : "manual_score"
      );
      if (adminApprovedScore.trim() !== "" && overrideManualScore.trim() === "") {
        setOverrideManualScore(adminApprovedScore.trim());
      }
    }
    setConfirmApproveOpen(true);
  };

  const handleOpenFailModal = () => {
    if (isSubmittingAction || actionInFlightRef.current || !activeStudent) return;
    setFailError(null);
    setModalError(null);
    setFailReason("");
    setFailVisibleToStudent(false);
    setFailRevokeCert(false);
    setFailScoreInput(
      activeStudent.provisional?.finalScore !== null && activeStudent.provisional?.finalScore !== undefined
        ? String(activeStudent.provisional.finalScore)
        : ""
    );
    setFailModalOpen(true);
  };

  // Admin review action
  const handleAdminReview = async (
    action: "approve" | "reject" | "request_revision" | "correct_approved" | "fail" | "reverse_failure"
  ) => {
    if (!activeStudent || !isAdmin || actionInFlightRef.current) return;

    const hasMissing = (activeStudent.provisional?.missingComponents || []).length > 0;
    const hasActiveCert = Boolean(
      activeStudent.certificate &&
        activeStudent.certificate.status === "Approved" &&
        !activeStudent.certificate.revoked
    );

    if (action === "approve") {
      setConfirmError(null);
      setModalError(null);
      const validationError = getApprovalValidationError(true);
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
    } else if (action === "fail") {
      setFailError(null);
      setModalError(null);
      if (!failReason.trim()) {
        const msg = "ثبت دلیل مردودی (Failure Reason) الزامی است.";
        setFailError(msg);
        return;
      }
      if (failScoreInput.trim() !== "") {
        const parsed = Number(failScoreInput);
        if (!Number.isFinite(parsed) || parsed < 0 || parsed > 100) {
          setFailError("نمره نهایی (در صورت وارد کردن) باید بین ۰ تا ۱۰۰ باشد.");
          return;
        }
      }
      if (hasActiveCert && !failRevokeCert) {
        setFailError(
          `برای این دانشجو گواهینامه صادر شده (${activeStudent.certificate.certificateNumber}) وجود دارد. لطفاً تاییدیه ابطال گواهینامه را فعال کنید.`
        );
        return;
      }
    } else if (action === "reverse_failure") {
      setModalError(null);
      if (!reverseFailureReason.trim()) {
        const msg = "ثبت دلیل لغو تصمیم مردودی الزامی است.";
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
        adminNotes:
          action === "correct_approved"
            ? correctionReason.trim()
            : action === "reverse_failure"
              ? reverseFailureReason.trim()
              : adminNotes.trim(),
        issueCertificate: adminAutoCert,
      };
      if (action === "approve") {
        if (hasMissing) {
          payload.overrideConfirmed = true;
          payload.overrideReason = overrideReason.trim();
          payload.calculationMethod = overrideMethod;
          if (overrideMethod === "manual_score") {
            payload.approvedScore = Number(overrideManualScore);
          }
        } else {
          payload.approvedScore =
            adminApprovedScore.trim() === "" ? null : Number(adminApprovedScore);
        }
      } else if (action === "correct_approved") {
        payload.approvedScore = Number(correctionScore);
      } else if (action === "fail") {
        payload.failureReason = failReason.trim();
        payload.visibleToStudent = failVisibleToStudent;
        payload.revokeCertificate = hasActiveCert ? failRevokeCert : false;
        if (failScoreInput.trim() !== "") {
          payload.finalScore = Number(failScoreInput);
        }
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
                  revoked: false,
                  revokedAt: null,
                  revocationReason: null,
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
                overrideUsed: Boolean(data.overrideUsed),
                calculationMethod: data.calculationMethod || st.evaluation?.calculationMethod || null,
                overrideReason: data.overrideReason ?? st.evaluation?.overrideReason ?? null,
                missingComponentsSnapshot:
                  data.missingComponentsSnapshot ?? st.evaluation?.missingComponentsSnapshot ?? null,
                adjustedWeights: data.adjustedWeights ?? st.evaluation?.adjustedWeights ?? null,
                failureReason: null,
                failureReasonVisible: false,
                failedAt: null,
                reviewedAt: data.reviewedAt || st.evaluation?.reviewedAt || null,
                approvedAt: data.approvedAt || st.evaluation?.approvedAt || null,
                completedAt: data.completedAt || st.evaluation?.completedAt || null,
                decisionDate: data.decisionDate || data.completedAt || null,
                version: data.version ?? st.evaluation?.version ?? 1,
              },
              certificate: issuedCert,
            };
          }
          if (action === "fail") {
            return {
              ...st,
              enrollmentStatus: "failed",
              displayStatus: "Failed",
              completedAt: null,
              evaluation: {
                ...st.evaluation,
                id: data.evaluationId || st.evaluation?.id || null,
                status: "failed",
                approvedScore: data.approvedScore ?? null,
                approvedGrade: data.approvedGrade || "F",
                failureReason: data.failureReason,
                failureReasonVisible: Boolean(data.failureReasonVisible),
                failedBy: data.failedBy || null,
                failedAt: data.failedAt || null,
                decisionDate: data.decisionDate || null,
                calculationMethod: "failed_decision",
                version: data.version ?? st.evaluation?.version ?? 1,
              },
              certificate:
                data.revokedCertificate && st.certificate
                  ? {
                      ...st.certificate,
                      status: "Revoked",
                      revoked: true,
                      revokedAt: data.revokedCertificate.revokedAt,
                      revocationReason: data.failureReason,
                    }
                  : st.certificate,
            };
          }
          if (action === "reverse_failure") {
            return {
              ...st,
              enrollmentStatus: "Active",
              displayStatus: "Awaiting Instructor Evaluation",
              evaluation: {
                ...st.evaluation,
                status: "Revision Requested",
                approvedScore: null,
                approvedGrade: null,
                failureReason: null,
                failureReasonVisible: false,
                failedBy: null,
                failedAt: null,
                adminNotes: reverseFailureReason.trim(),
                version: data.version ?? st.evaluation?.version ?? 1,
              },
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
      setFailError(null);
      setModalError(null);
      setConfirmApproveOpen(false);
      setFailModalOpen(false);
      setActiveStudent(null);
      setShowCorrectionForm(false);
      setShowReverseFailureForm(false);

      // Re-sync full server-computed data & audit history silently without blocking closure
      await loadAll({ silent: true });
      onEvaluationUpdated?.();
    } catch (err: any) {
      const msg = err?.message || "Review action failed. Please try again.";
      if (action === "approve") {
        setConfirmError(msg);
      } else if (action === "fail") {
        setFailError(msg);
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
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
        {[
          { label: "Enrolled", value: summary.totalStudents ?? 0, tone: "text-white" },
          { label: "Pending Approval", value: summary.pendingApprovalCount ?? 0, tone: "text-amber-300" },
          { label: "Revision Req.", value: summary.revisionRequestedCount ?? 0, tone: "text-indigo-300" },
          { label: "Completed", value: summary.completedStudents ?? 0, tone: "text-emerald-300" },
          {
            label: "Failed",
            value: summary.failedStudentsCount ?? 0,
            tone: (summary.failedStudentsCount ?? 0) > 0 ? "text-rose-300" : "text-white/60",
          },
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
                <option value="failed">Failed / مردود</option>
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
                              className={`px-2 py-0.5 rounded-md border text-[10px] font-bold whitespace-nowrap ${
                                STATUS_BADGE_MAP[st.enrollmentStatus] || "bg-white/[0.05] border-white/10 text-white/60"
                              }`}
                            >
                              {formatStatusLabel(st.enrollmentStatus)}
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
                            <div className="flex flex-col items-start gap-1">
                              <span className={`px-2 py-0.5 rounded-md border text-[10px] font-bold whitespace-nowrap ${evalBadge}`}>
                                {formatStatusLabel(st.evaluation?.status)}
                              </span>
                              {st.evaluation?.overrideUsed && (
                                <span className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/25 text-amber-300 text-[9px] font-bold">
                                  Override
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-3 py-3">
                            {st.certificate?.revoked || st.certificate?.status === "Revoked" ? (
                              <span className="px-2 py-0.5 rounded-md bg-rose-500/15 border border-rose-500/30 text-rose-300 text-[10px] font-bold whitespace-nowrap">
                                Revoked
                              </span>
                            ) : st.certificate?.status === "Approved" ? (
                              <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[10px] font-bold whitespace-nowrap">
                                Issued
                              </span>
                            ) : isFailed(st.evaluation?.status) || isFailed(st.enrollmentStatus) ? (
                              <span className="text-rose-300/80 text-[10px] font-semibold">Blocked (Failed)</span>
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
                                ? st.evaluation?.status === "Approved" || isFailed(st.evaluation?.status)
                                  ? "Inspect"
                                  : "Review"
                                : st.evaluation?.status === "Approved" ||
                                    st.evaluation?.status === "Pending Admin Approval" ||
                                    isFailed(st.evaluation?.status)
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
                const studentFailed = isFailed(st.enrollmentStatus) || isFailed(st.evaluation?.status);
                const eligible =
                  !studentFailed &&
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
                      {cert?.revoked || cert?.status === "Revoked" ? (
                        <span className="px-2 py-0.5 rounded bg-rose-500/15 border border-rose-500/30 text-rose-300 text-[10px] font-bold">
                          Revoked
                        </span>
                      ) : cert?.status === "Approved" ? (
                        <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[10px] font-bold">
                          Issued
                        </span>
                      ) : studentFailed ? (
                        <span className="px-2 py-0.5 rounded bg-rose-500/15 border border-rose-500/30 text-rose-300 text-[10px] font-bold">
                          Not Eligible (Failed)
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
                    {formatStatusLabel(activeStudent.evaluation?.status)}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-md border text-[10px] font-bold ${
                      STATUS_BADGE_MAP[activeStudent.enrollmentStatus] || "bg-white/5 border-white/10 text-white/60"
                    }`}
                  >
                    Enrollment: {formatStatusLabel(activeStudent.enrollmentStatus)}
                  </span>
                  {activeStudent.evaluation?.overrideUsed && (
                    <span className="px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/30 text-amber-300 text-[10px] font-bold">
                      Override Applied
                    </span>
                  )}
                  {activeStudent.certificate?.certificateNumber && (
                    <span
                      className={`px-2 py-0.5 rounded-md border text-[10px] font-mono font-bold ${
                        activeStudent.certificate.revoked
                          ? "bg-rose-500/15 border-rose-500/30 text-rose-300"
                          : "bg-emerald-500/15 border-emerald-500/30 text-emerald-300"
                      }`}
                    >
                      Cert: {activeStudent.certificate.certificateNumber}
                      {activeStudent.certificate.revoked ? " (Revoked)" : ""}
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

            {/* Detailed Missing Component Diagnostics */}
            {(activeStudent.provisional?.missingComponentDetails || []).length > 0 &&
              activeStudent.evaluation?.status !== "Approved" &&
              !isFailed(activeStudent.evaluation?.status) && (
                <div className="p-4 rounded-2xl border border-amber-500/30 bg-amber-500/[0.06] space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="font-bold text-amber-300 flex items-center gap-1.5">
                      <AlertTriangle size={14} /> چرا ارزیابی عادی کامل نمی‌شود؟ (Missing Data Details)
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                        cfg.allowMissingComponentOverride
                          ? "bg-emerald-500/15 border-emerald-500/30 text-emerald-300"
                          : "bg-rose-500/15 border-rose-500/30 text-rose-300"
                      }`}
                    >
                      {cfg.allowMissingComponentOverride ? "Override Enabled" : "Override Disabled"}
                    </span>
                  </div>
                  <ul className="space-y-1.5 text-white/80">
                    {activeStudent.provisional.missingComponentDetails.map((d: any) => (
                      <li
                        key={d.component}
                        className="p-2 rounded-lg bg-black/25 border border-white/[0.06] flex flex-col gap-0.5"
                      >
                        <div className="font-bold text-white flex items-center justify-between">
                          <span>
                            {d.label} ({d.labelFa})
                          </span>
                          <span className="text-[10px] text-amber-300 font-mono">
                            Configured weight: {d.configuredWeight}%
                          </span>
                        </div>
                        <span className="text-[11px] text-white/70">{d.reasonMessage}</span>
                        <span className="text-[11px] text-amber-200/85" dir="rtl">
                          {d.reasonMessageFa}
                        </span>
                      </li>
                    ))}
                  </ul>
                  <p className="text-[11px] text-white/55">
                    سیستم هیچ جزء ناقصی را به‌صورت خودکار ۰٪ یا ۱۰۰٪ در نظر نمی‌گیرد.
                    {cfg.allowMissingComponentOverride
                      ? " می‌توانید با کلیک روی Approve & Complete از فرآیند صریح Override استفاده کنید یا دانشجو را به عنوان Failed ثبت نمایید."
                      : " برای تایید نهایی ابتدا داده‌های ناقص را تکمیل کنید یا در بخش Weights & Grading Scale گزینه Override را فعال کنید."}
                  </p>
                </div>
              )}

            {/* Override Metadata Summary (for override-approved students) */}
            {activeStudent.evaluation?.overrideUsed && (
              <div className="p-4 rounded-2xl border border-amber-500/25 bg-amber-500/[0.05] space-y-1.5 text-xs">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <span className="font-bold text-amber-300">Approved With Administrative Override</span>
                  <span className="text-[11px] font-mono text-white/80">
                    {CALC_METHOD_LABELS[activeStudent.evaluation.calculationMethod] ||
                      activeStudent.evaluation.calculationMethod}
                  </span>
                </div>
                {activeStudent.evaluation.weightsSnapshot && (
                  <p className="text-[11px] text-white/65">
                    Original weights: Exams {activeStudent.evaluation.weightsSnapshot.examWeight}% •
                    Assignments {activeStudent.evaluation.weightsSnapshot.assignmentWeight}% •
                    Attendance {activeStudent.evaluation.weightsSnapshot.attendanceWeight}%
                  </p>
                )}
                {activeStudent.evaluation.adjustedWeights && (
                  <p className="text-[11px] text-indigo-300">
                    Effective weights used: Exams {activeStudent.evaluation.adjustedWeights.examWeight}% •
                    Assignments {activeStudent.evaluation.adjustedWeights.assignmentWeight}% •
                    Attendance {activeStudent.evaluation.adjustedWeights.attendanceWeight}%
                  </p>
                )}
                {activeStudent.evaluation.overrideReason && (
                  <p className="text-white/85">
                    <strong className="text-amber-200">Override Reason:</strong>{" "}
                    {activeStudent.evaluation.overrideReason}
                  </p>
                )}
              </div>
            )}

            {/* Failure Decision Summary (for failed students) */}
            {isFailed(activeStudent.evaluation?.status) && (
              <div className="p-4 rounded-2xl border border-rose-500/35 bg-rose-500/[0.08] space-y-2.5 text-xs">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <span className="font-black text-rose-300 flex items-center gap-1.5">
                    <XCircle size={15} /> وضعیت نهایی: Failed / مردود
                  </span>
                  <span className="text-[11px] font-mono text-white/65">
                    Decision Date: {activeStudent.evaluation.decisionDate || activeStudent.evaluation.failedAt || "—"}
                  </span>
                </div>
                <div className="text-white/85 space-y-1">
                  <p>
                    <strong>Final Score Recorded:</strong>{" "}
                    {activeStudent.evaluation.approvedScore !== null &&
                    activeStudent.evaluation.approvedScore !== undefined
                      ? `${fmtScore(activeStudent.evaluation.approvedScore)} (${activeStudent.evaluation.approvedGrade || "F"})`
                      : "Not assigned"}
                  </p>
                  <p>
                    <strong>Failure Reason:</strong> {activeStudent.evaluation.failureReason || "—"}
                  </p>
                  <p className="text-[11px] text-white/65">
                    <strong>Visibility to Student:</strong>{" "}
                    {activeStudent.evaluation.failureReasonVisible
                      ? "Visible to student (نمایش به دانشجو فعال)"
                      : "Admin/Staff private only (مخفی از دانشجو)"}
                  </p>
                </div>
                {isAdmin && (
                  <div className="pt-2 border-t border-rose-500/20 space-y-2">
                    {!showReverseFailureForm ? (
                      <button
                        type="button"
                        onClick={() => setShowReverseFailureForm(true)}
                        className="px-3 py-1.5 rounded-lg border border-amber-500/35 bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 text-[11px] font-bold cursor-pointer"
                      >
                        Reverse Failure Decision (لغو مردودی و بازگشت به Active)
                      </button>
                    ) : (
                      <div className="space-y-2">
                        <p className="text-[11px] text-amber-200/90">
                          تاریخچه تصمیم مردودی حفظ می‌شود و وضعیت ثبت‌نام دانشجو به Active (نیازمند بررسی مجدد) بازمی‌گردد.
                        </p>
                        <textarea
                          rows={2}
                          value={reverseFailureReason}
                          onChange={(e) => setReverseFailureReason(e.target.value)}
                          placeholder="دلیل الزامی لغو تصمیم مردودی..."
                          className="w-full px-3 py-2 rounded-xl bg-[#07080d] border border-amber-500/35 text-xs text-white"
                        />
                        <div className="flex items-center gap-2 justify-end">
                          <button
                            type="button"
                            disabled={isSubmittingAction}
                            onClick={() => setShowReverseFailureForm(false)}
                            className="px-3 py-1.5 rounded-lg border border-white/10 bg-white/[0.04] text-white/75 text-[11px] font-bold cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={isSubmittingAction}
                            onClick={() => handleAdminReview("reverse_failure")}
                            className="px-3.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
                          >
                            {isSubmittingAction ? "Processing..." : "Confirm Reversal"}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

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
              activeStudent.evaluation?.status !== "Pending Admin Approval" &&
              !isFailed(activeStudent.evaluation?.status) &&
              !isFailed(activeStudent.enrollmentStatus) && (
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

            {/* ADMIN APPROVAL / REJECTION / REVISION / MARK FAILED */}
            {isAdmin &&
              activeStudent.evaluation?.status !== "Approved" &&
              !isFailed(activeStudent.evaluation?.status) && (
              <div className="p-4 rounded-2xl border border-emerald-500/25 bg-emerald-500/[0.06] space-y-3">
                <h5 className="text-xs font-bold text-emerald-300 flex items-center gap-1.5">
                  <ShieldCheck size={14} /> Administrator Review &amp; Approval
                </h5>
                {(activeStudent.provisional?.missingComponents || []).length === 0 ? (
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
                ) : (
                  <label className="flex items-center gap-2 text-xs text-white/80 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={adminAutoCert}
                      onChange={(e) => setAdminAutoCert(e.target.checked)}
                    />
                    <span>Issue certificate automatically if override score ≥ {cfg.certificateMinScore ?? 75}%</span>
                  </label>
                )}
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
                <div className="flex flex-wrap justify-between gap-2 pt-1">
                  <button
                    type="button"
                    disabled={isSubmittingAction}
                    onClick={handleOpenFailModal}
                    className="px-3.5 py-2 rounded-xl bg-rose-600/20 hover:bg-rose-600/35 border border-rose-500/45 text-rose-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <XCircle size={13} /> Mark as Failed / مردود
                  </button>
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
                      className={`px-4 py-2 rounded-xl text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 ${
                        (activeStudent.provisional?.missingComponents || []).length > 0 &&
                        cfg.allowMissingComponentOverride
                          ? "bg-amber-600 hover:bg-amber-500"
                          : "bg-emerald-600 hover:bg-emerald-500"
                      }`}
                    >
                      <CheckCircle2 size={13} />{" "}
                      {(activeStudent.provisional?.missingComponents || []).length > 0 &&
                      cfg.allowMissingComponentOverride
                        ? "Approve with Override"
                        : "Approve & Complete Course"}
                    </button>
                  </div>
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
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleOpenFailModal}
                      className="px-3 py-1 rounded-lg border border-rose-500/35 bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 text-[11px] font-bold cursor-pointer"
                    >
                      Mark as Failed
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowCorrectionForm((v) => !v)}
                      className="px-3 py-1 rounded-lg border border-amber-500/30 bg-amber-500/10 text-amber-300 text-[11px] font-bold cursor-pointer"
                    >
                      {showCorrectionForm ? "Cancel Correction" : "Correct Approved Score"}
                    </button>
                  </div>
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

      {/* Confirmation Dialog for Approval (Normal OR Explicit Missing-Component Override) */}
      {confirmApproveOpen && activeStudent && (() => {
        const missingDetails = activeStudent.provisional?.missingComponentDetails || [];
        const hasMissing = (activeStudent.provisional?.missingComponents || []).length > 0;
        const overrideOptions = activeStudent.provisional?.overrideOptions;
        const redist = overrideOptions?.availableWeightsRedistributed;
        const zeroOpt = overrideOptions?.zeroForMissing;

        const previewScore = hasMissing
          ? overrideMethod === "available_weights_redistributed"
            ? redist?.score ?? null
            : overrideMethod === "zero_for_missing"
              ? zeroOpt?.score ?? null
              : overrideManualScore.trim() !== ""
                ? Number(overrideManualScore)
                : null
          : adminApprovedScore.trim() !== ""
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
        const willIssueCert = adminAutoCert && previewScore !== null && Number.isFinite(previewScore) && previewScore >= certMin;

        return (
          <div
            {...createSafeBackdropProps(closeConfirmModal, confirmBackdropRef, isSubmittingAction)}
            className="fixed inset-0 z-[140] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className={`w-full ${hasMissing ? "max-w-xl" : "max-w-md"} max-h-[90vh] overflow-y-auto rounded-2xl border ${hasMissing ? "border-amber-500/35" : "border-white/10"} bg-[#0e1018] p-6 space-y-4 shadow-2xl text-left`}
            >
              <h4 className="text-base font-black text-white flex items-center gap-2">
                {hasMissing ? (
                  <AlertTriangle size={18} className="text-amber-400" />
                ) : (
                  <FileCheck2 size={18} className="text-emerald-400" />
                )}
                <span>
                  {hasMissing
                    ? "Confirm Final Approval with Override"
                    : "Confirm Final Approval"}
                </span>
              </h4>

              {hasMissing ? (
                <div className="space-y-3 text-xs">
                  <div className="p-3 rounded-xl border border-amber-500/30 bg-amber-500/10 text-amber-100 space-y-1.5">
                    <p className="font-bold">
                      هشدار: ارزیابی عادی به دلیل ناقص بودن داده‌های زیر قابل تکمیل نیست و شما در حال تایید با Override مدیریتی هستید.
                    </p>
                    <ul className="space-y-1 text-[11px] text-amber-200/90 list-disc pl-4">
                      {missingDetails.map((d: any) => (
                        <li key={d.component}>
                          <strong>{d.label}:</strong> {d.reasonMessage} ({d.reasonMessageFa}) — Original weight: {d.configuredWeight}%
                        </li>
                      ))}
                    </ul>
                  </div>

                  {/* Calculation Method Selector */}
                  <div className="space-y-2">
                    <p className="font-bold text-white/85">Select Override Calculation Method:</p>

                    <label
                      className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer ${
                        !redist?.supported
                          ? "opacity-45 cursor-not-allowed border-white/10 bg-white/[0.02]"
                          : overrideMethod === "available_weights_redistributed"
                            ? "border-indigo-500/50 bg-indigo-500/10"
                            : "border-white/10 bg-white/[0.02]"
                      }`}
                    >
                      <input
                        type="radio"
                        name="overrideMethod"
                        disabled={!redist?.supported}
                        checked={overrideMethod === "available_weights_redistributed"}
                        onChange={() => {
                          setOverrideMethod("available_weights_redistributed");
                          setConfirmError(null);
                        }}
                        className="mt-0.5"
                      />
                      <div className="space-y-0.5">
                        <div className="font-bold text-white">
                          Redistribute Available Weights{" "}
                          {redist?.supported && (
                            <span className="text-emerald-300 font-mono">
                              → {fmtScore(redist.score)} ({redist.letterGrade})
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-white/60">
                          {redist?.supported
                            ? `Adjusted weights: Exams ${redist.adjustedWeights.examWeight}% • Assignments ${redist.adjustedWeights.assignmentWeight}% • Attendance ${redist.adjustedWeights.attendanceWeight}%. Original configured weights stay archived.`
                            : redist?.note || "No weighted data available."}
                        </p>
                      </div>
                    </label>

                    <label
                      className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer ${
                        overrideMethod === "manual_score"
                          ? "border-indigo-500/50 bg-indigo-500/10"
                          : "border-white/10 bg-white/[0.02]"
                      }`}
                    >
                      <input
                        type="radio"
                        name="overrideMethod"
                        checked={overrideMethod === "manual_score"}
                        onChange={() => {
                          setOverrideMethod("manual_score");
                          setConfirmError(null);
                        }}
                        className="mt-0.5"
                      />
                      <div className="space-y-1.5 flex-1">
                        <div className="font-bold text-white">Enter Explicit Manual Final Score (0–100)</div>
                        {overrideMethod === "manual_score" && (
                          <input
                            type="number"
                            min={0}
                            max={100}
                            step="0.01"
                            value={overrideManualScore}
                            onChange={(e) => {
                              setOverrideManualScore(e.target.value);
                              setConfirmError(null);
                            }}
                            placeholder="e.g. 78.5"
                            className="w-full px-3 py-1.5 rounded-lg bg-[#07080d] border border-white/15 text-sm text-white"
                          />
                        )}
                      </div>
                    </label>

                    <label
                      className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer ${
                        overrideMethod === "zero_for_missing"
                          ? "border-rose-500/45 bg-rose-500/10"
                          : "border-white/10 bg-white/[0.02]"
                      }`}
                    >
                      <input
                        type="radio"
                        name="overrideMethod"
                        checked={overrideMethod === "zero_for_missing"}
                        onChange={() => {
                          setOverrideMethod("zero_for_missing");
                          setConfirmError(null);
                        }}
                        className="mt-0.5"
                      />
                      <div className="space-y-0.5">
                        <div className="font-bold text-white">
                          Count Missing Component(s) as 0%{" "}
                          {zeroOpt && (
                            <span className="text-rose-300 font-mono">
                              → {fmtScore(zeroOpt.score)} ({zeroOpt.letterGrade})
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-rose-200/80">
                          {zeroOpt?.warning}
                        </p>
                      </div>
                    </label>
                  </div>

                  {/* Mandatory Override Reason */}
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-amber-200">
                      Override Reason (الزامی) *
                    </label>
                    <textarea
                      rows={2}
                      value={overrideReason}
                      onChange={(e) => {
                        setOverrideReason(e.target.value);
                        setConfirmError(null);
                      }}
                      placeholder="دلیل تایید نهایی با داده ناقص را توضیح دهید..."
                      className="w-full px-3 py-2 rounded-xl bg-[#07080d] border border-amber-500/35 text-xs text-white"
                    />
                  </div>

                  {/* Explicit Confirmation Checkbox */}
                  <label className="flex items-start gap-2 p-2.5 rounded-xl bg-white/[0.03] border border-white/10 cursor-pointer text-[11px] text-white/85">
                    <input
                      type="checkbox"
                      checked={overrideConfirmed}
                      onChange={(e) => {
                        setOverrideConfirmed(e.target.checked);
                        setConfirmError(null);
                      }}
                      className="mt-0.5"
                    />
                    <span>
                      تایید می‌کنم که این دانشجو دارای داده ناقص است و با آگاهی از روش محاسبه انتخاب‌شده، نمره نهایی{" "}
                      <strong className="text-white">
                        {previewScore !== null && Number.isFinite(previewScore)
                          ? `${fmtScore(previewScore)}${previewGrade ? ` (${previewGrade})` : ""}`
                          : "—"}
                      </strong>{" "}
                      را با Override ثبت و در تاریخچه ممیزی ذخیره می‌کنم.
                    </span>
                  </label>

                  <p className="text-[11px] text-white/60">
                    {adminAutoCert
                      ? willIssueCert
                        ? `This score meets the certificate threshold (≥ ${certMin}%), so a certificate will be issued automatically.`
                        : `This score is below the certificate threshold (${certMin}%), so no certificate will be issued.`
                      : "Automatic certificate issuance is turned off."}
                  </p>
                </div>
              ) : (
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
              )}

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
                  className={`px-4 py-2 rounded-xl text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 ${
                    hasMissing ? "bg-amber-600 hover:bg-amber-500" : "bg-emerald-600 hover:bg-emerald-500"
                  }`}
                >
                  {isSubmittingAction && <RefreshCw size={13} className="animate-spin" />}
                  <span>
                    {isSubmittingAction
                      ? "Processing..."
                      : confirmError
                        ? "Retry Approval"
                        : hasMissing
                          ? "Confirm Override & Approve"
                          : "Confirm & Approve"}
                  </span>
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Confirmation Dialog: Mark Student as Failed */}
      {failModalOpen && activeStudent && (() => {
        const hasActiveCert = Boolean(
          activeStudent.certificate &&
            activeStudent.certificate.status === "Approved" &&
            !activeStudent.certificate.revoked
        );
        return (
          <div
            {...createSafeBackdropProps(closeFailModal, failBackdropRef, isSubmittingAction)}
            className="fixed inset-0 z-[145] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-rose-500/40 bg-[#0e1018] p-6 space-y-4 shadow-2xl text-left text-xs"
            >
              <h4 className="text-base font-black text-rose-300 flex items-center gap-2">
                <XCircle size={18} /> Mark Student as Failed / ثبت مردودی دانشجو
              </h4>

              <div className="p-3 rounded-xl bg-white/[0.03] border border-white/10 space-y-1">
                <p><strong className="text-white">Student:</strong> {activeStudent.studentName}</p>
                <p><strong className="text-white">Course:</strong> {overview?.course?.title || courseTitle || courseId}</p>
                <p className="text-white/70">
                  Exams: {fmtScore(activeStudent.exams?.average)} • Assignments:{" "}
                  {fmtScore(activeStudent.assignments?.average)} • Attendance:{" "}
                  {activeStudent.attendance?.hasData ? fmtScore(activeStudent.attendance.percentage) : "Missing"}
                </p>
              </div>

              {hasActiveCert && (
                <div className="p-3 rounded-xl border border-rose-500/40 bg-rose-500/15 text-rose-100 space-y-2">
                  <p className="font-bold">
                    هشدار: یک گواهینامه تایید شده ({activeStudent.certificate.certificateNumber}) برای این دانشجو وجود دارد!
                  </p>
                  <label className="flex items-start gap-2 cursor-pointer text-[11px]">
                    <input
                      type="checkbox"
                      checked={failRevokeCert}
                      onChange={(e) => {
                        setFailRevokeCert(e.target.checked);
                        setFailError(null);
                      }}
                      className="mt-0.5"
                    />
                    <span>
                      تایید می‌کنم که با مردود شدن دانشجو، گواهینامه صادرشده بلافاصله ابطال (Revoked) شود.
                    </span>
                  </label>
                </div>
              )}

              <div className="space-y-1">
                <label className="text-[11px] font-bold text-white/75">
                  Final Score (اختیاری — اگر داده‌ها ناقص است خالی بگذارید)
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  step="0.01"
                  value={failScoreInput}
                  onChange={(e) => {
                    setFailScoreInput(e.target.value);
                    setFailError(null);
                  }}
                  placeholder="Optional (0–100)"
                  className="w-full px-3 py-2 rounded-xl bg-[#07080d] border border-white/10 text-xs text-white"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-bold text-rose-200">
                  Failure Reason / دلیل مردودی (الزامی) *
                </label>
                <textarea
                  rows={3}
                  value={failReason}
                  onChange={(e) => {
                    setFailReason(e.target.value);
                    setFailError(null);
                  }}
                  placeholder="دلیل مردودی دانشجو را با وضوح ثبت کنید..."
                  className="w-full px-3 py-2 rounded-xl bg-[#07080d] border border-rose-500/35 text-xs text-white"
                />
              </div>

              <label className="flex items-start gap-2 p-2.5 rounded-xl bg-white/[0.03] border border-white/10 cursor-pointer text-[11px] text-white/85">
                <input
                  type="checkbox"
                  checked={failVisibleToStudent}
                  onChange={(e) => setFailVisibleToStudent(e.target.checked)}
                  className="mt-0.5"
                />
                <span>
                  نمایش دلیل مردودی به دانشجو (Show failure reason to student) — اگر غیرفعال باشد، دلیل فقط برای مدیران ثبت می‌شود و در پنل دانشجو نمایش داده نمی‌شود.
                </span>
              </label>

              {failError && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 p-3 rounded-xl border border-rose-500/35 bg-rose-500/10 text-rose-200 text-xs leading-relaxed"
                >
                  <AlertTriangle size={15} className="shrink-0 mt-0.5 text-rose-300" />
                  <span>{failError}</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={isSubmittingAction}
                  onClick={closeFailModal}
                  className="px-4 py-2 rounded-xl border border-white/10 bg-white/[0.04] hover:bg-white/[0.08] text-xs font-bold text-white/80 cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isSubmittingAction}
                  onClick={() => handleAdminReview("fail")}
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {isSubmittingAction && <RefreshCw size={13} className="animate-spin" />}
                  <span>{isSubmittingAction ? "Processing..." : "Confirm Mark as Failed"}</span>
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
            className={`w-full max-w-md rounded-2xl border ${verifyResult.verified ? "border-emerald-500/30" : "border-rose-500/35"} bg-[#0e1018] p-6 space-y-3 shadow-2xl text-xs`}
          >
            <h4 className={`text-base font-black flex items-center gap-2 ${verifyResult.verified ? "text-emerald-300" : "text-rose-300"}`}>
              <Award size={18} /> Certificate Registry Verification
            </h4>
            <div className="space-y-1.5 text-white/80">
              <p>
                <strong>Status:</strong>{" "}
                {verifyResult.verified
                  ? "Valid & Verified"
                  : verifyResult.revoked
                    ? "Revoked (Invalid)"
                    : verifyResult.status}
              </p>
              {verifyResult.revocationReason && (
                <p className="text-rose-300">
                  <strong>Revocation Reason:</strong> {verifyResult.revocationReason}
                </p>
              )}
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
