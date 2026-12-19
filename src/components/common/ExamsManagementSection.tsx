import React, { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  AlertCircle,
  Award,
  CheckCircle2,
  ClipboardList,
  Clock,
  Edit3,
  Eye,
  Plus,
  Search,
  Send,
  Sliders,
  Trash2,
  Users,
  X,
  XCircle,
} from "lucide-react";
import { Exam } from "../AdminDashboard/types";
import { adminApi, teacherApi } from "../../lib/api";
import { formatLocalDateTime } from "../../lib/dateTimeUtils";
import ExamBuilderModal from "./ExamBuilderModal";
import ExamAttemptsGradingModal from "./ExamAttemptsGradingModal";
import DeleteConfirmModal from "./DeleteConfirmModal";
import { useModalDismiss, UnsavedChangesDialog } from "./modalDismiss";

interface ExamsManagementSectionProps {
  role: "admin" | "teacher";
  exams: Exam[];
  courses: Array<{ id: string; title: string; code?: string }>;
  defaultCourseId?: string;
  hideCourseFilter?: boolean;
  onReload: () => Promise<void> | void;
  onNotify?: (msg: string, type?: "success" | "error" | "info") => void;
}

export default function ExamsManagementSection({
  role,
  exams,
  courses,
  defaultCourseId,
  hideCourseFilter = false,
  onReload,
  onNotify,
}: ExamsManagementSectionProps) {
  const [searchTerm, setSearchTerm] = useState("");
  const [courseFilter, setCourseFilter] = useState<string>(defaultCourseId || "all");
  const [statusFilter, setStatusFilter] = useState<string>("all");

  // Builder Modal state
  const [builderOpen, setBuilderOpen] = useState(false);
  const [builderExamId, setBuilderExamId] = useState<string | null>(null);
  const [builderInitialTab, setBuilderInitialTab] = useState<"info" | "questions" | "settings" | "preview">("info");

  // Grading / Attempts Modal state
  const [gradingExam, setGradingExam] = useState<{ id: string; title: string } | null>(null);

  // Admin Approval / Rejection modal state
  const [rejectTarget, setRejectTarget] = useState<Exam | null>(null);
  const [rejectNotes, setRejectNotes] = useState("");
  const [isProcessingApproval, setIsProcessingApproval] = useState<string | null>(null);
  const rejectModalDismiss = useModalDismiss({
    isOpen: Boolean(rejectTarget),
    onClose: () => {
      setRejectTarget(null);
      setRejectNotes("");
    },
    isDirty: Boolean(rejectNotes.trim()),
    disabled: Boolean(isProcessingApproval),
  });

  // Delete confirmation state
  const [deleteTarget, setDeleteTarget] = useState<Exam | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const api = role === "admin" ? adminApi : teacherApi;

  const filteredExams = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return (exams || []).filter((ex) => {
      if (!hideCourseFilter && courseFilter !== "all" && String(ex.courseId) !== String(courseFilter)) {
        return false;
      }
      if (statusFilter !== "all") {
        if (statusFilter === "Pending Approval") {
          if (ex.status !== "Pending Approval" && ex.approvalStatus !== "Pending Approval") return false;
        } else if (ex.status !== statusFilter) {
          return false;
        }
      }
      if (q) {
        const hitTitle = String(ex.title || "").toLowerCase().includes(q);
        const hitCourse = String(ex.courseTitle || "").toLowerCase().includes(q);
        const hitType = String(ex.examType || "").toLowerCase().includes(q);
        if (!hitTitle && !hitCourse && !hitType) return false;
      }
      return true;
    });
  }, [exams, searchTerm, courseFilter, statusFilter, hideCourseFilter]);

  const openCreate = () => {
    setBuilderExamId(null);
    setBuilderInitialTab("info");
    setBuilderOpen(true);
  };

  const openEdit = (exam: Exam, tab: "info" | "questions" | "settings" | "preview" = "info") => {
    setBuilderExamId(exam.id);
    setBuilderInitialTab(tab);
    setBuilderOpen(true);
  };

  const handleAdminPublishExam = async (exam: Exam) => {
    if (isProcessingApproval) return;
    setIsProcessingApproval(exam.id);
    try {
      const res = await adminApi.publishExamToStudents(exam.id);
      if (res.success) {
        onNotify?.(res.message || `Exam "${exam.title}" published.`, "success");
        await onReload();
      } else {
        onNotify?.((res as any).error?.message || "Failed to publish exam.", "error");
      }
    } catch (err: any) {
      onNotify?.(err?.message || "Failed to publish exam.", "error");
    } finally {
      setIsProcessingApproval(null);
    }
  };

  const handleTeacherSubmitApproval = async (exam: Exam) => {
    if (isProcessingApproval) return;
    setIsProcessingApproval(exam.id);
    try {
      const res = await teacherApi.submitExamForApproval(exam.id);
      if (res.success) {
        onNotify?.(res.message || `Exam "${exam.title}" submitted for approval.`, "success");
        await onReload();
      } else {
        onNotify?.((res as any).error?.message || "Failed to submit exam for approval.", "error");
      }
    } catch (err: any) {
      onNotify?.(err?.message || "Failed to submit exam for approval.", "error");
    } finally {
      setIsProcessingApproval(null);
    }
  };

  const handleAdminApproveExam = async (exam: Exam) => {
    if (isProcessingApproval) return;
    setIsProcessingApproval(exam.id);
    try {
      const res = await adminApi.approveOrRejectExam(exam.id, "approve");
      if (res.success) {
        onNotify?.(res.message || `Approved & published "${exam.title}".`, "success");
        await onReload();
      } else {
        onNotify?.((res as any).error?.message || "Failed to approve exam.", "error");
      }
    } catch (err: any) {
      onNotify?.(err?.message || "Failed to approve exam.", "error");
    } finally {
      setIsProcessingApproval(null);
    }
  };

  const handleAdminRejectExam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectTarget || isProcessingApproval) return;
    setIsProcessingApproval(rejectTarget.id);
    try {
      const res = await adminApi.approveOrRejectExam(
        rejectTarget.id,
        "reject",
        rejectNotes.trim() || "Please review questions and points total before resubmitting."
      );
      if (res.success) {
        onNotify?.(res.message || "Returned exam to instructor for revision.", "info");
        setRejectTarget(null);
        setRejectNotes("");
        await onReload();
      } else {
        onNotify?.((res as any).error?.message || "Failed to reject exam.", "error");
      }
    } catch (err: any) {
      onNotify?.(err?.message || "Failed to reject exam.", "error");
    } finally {
      setIsProcessingApproval(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || isDeleting) return;
    setIsDeleting(true);
    try {
      const res = await api.deleteExam(deleteTarget.id);
      if (res.success) {
        onNotify?.(`Exam "${deleteTarget.title}" removed.`, "success");
        setDeleteTarget(null);
        await onReload();
      } else {
        onNotify?.((res as any).error?.message || "Failed to remove exam.", "error");
      }
    } catch (err: any) {
      onNotify?.(err?.message || "Failed to remove exam.", "error");
    } finally {
      setIsDeleting(false);
    }
  };

  const pendingApprovalsCount = (exams || []).filter(
    (e) => e.status === "Pending Approval" || e.approvalStatus === "Pending Approval"
  ).length;

  return (
    <div className="space-y-6 text-left">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 border-b border-white/[0.06] pb-4">
        <div>
          <h2 className="text-lg font-black text-white tracking-tight flex items-center gap-2">
            <Sliders className="text-indigo-400" size={20} />
            <span>Examinations &amp; Testing</span>
          </h2>
          <p className="text-xs text-white/50 mt-1">
            {role === "admin"
              ? "Build full exams with questions, approve instructor exams, inspect attempts, grade essays, and publish results."
              : "Create course exams, submit them for administrator approval, grade descriptive answers, and release final scores."}
          </p>
        </div>

        <button
          type="button"
          onClick={openCreate}
          disabled={courses.length === 0}
          className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-indigo-500 hover:bg-indigo-400 disabled:opacity-45 text-white font-sans text-xs font-bold transition-all shadow-md shadow-indigo-500/20 cursor-pointer shrink-0"
        >
          <Plus size={14} />
          <span>Create Exam</span>
        </button>
      </div>

      {role === "admin" && pendingApprovalsCount > 0 && (
        <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/25 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2.5 text-amber-200">
            <AlertCircle size={16} className="text-amber-400 shrink-0" />
            <span>
              <strong>{pendingApprovalsCount}</strong> instructor-submitted exam(s) are awaiting administrator review and publication.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setStatusFilter("Pending Approval")}
            className="px-3 py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-200 font-bold cursor-pointer"
          >
            Review Pending Exams
          </button>
        </div>
      )}

      {/* Search & Filters */}
      <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 flex-1">
          <div className="relative flex-1 max-w-sm">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-white/40" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search exams by title, course, or type..."
              className="w-full h-9 bg-white/[0.03] border border-white/10 rounded-xl pl-9 pr-3 text-xs text-white placeholder-white/40 focus:outline-none focus:border-indigo-500/50"
            />
          </div>

          {!hideCourseFilter && courses.length > 0 && (
            <select
              value={courseFilter}
              onChange={(e) => setCourseFilter(e.target.value)}
              className="h-9 bg-[#12131a] border border-white/10 rounded-xl px-3 text-xs text-white focus:outline-none focus:border-indigo-500/50 cursor-pointer"
            >
              <option value="all">All Courses</option>
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </select>
          )}

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-9 bg-[#12131a] border border-white/10 rounded-xl px-3 text-xs text-white focus:outline-none focus:border-indigo-500/50 cursor-pointer"
          >
            <option value="all">All Statuses</option>
            <option value="Published">Published</option>
            <option value="Pending Approval">Pending Approval</option>
            <option value="Draft">Draft</option>
            <option value="Closed">Closed</option>
            <option value="Graded">Graded</option>
          </select>
        </div>

        <div className="text-xs text-white/45 font-mono">
          Showing <span className="text-white font-bold">{filteredExams.length}</span> exam(s)
        </div>
      </div>

      {/* Exams Grid */}
      {filteredExams.length === 0 ? (
        <div className="p-12 text-center bg-white/[0.015] border border-dashed border-white/10 rounded-3xl space-y-3">
          <ClipboardList className="mx-auto text-white/20" size={34} />
          <p className="text-xs text-white/45">
            {exams.length === 0
              ? "No examinations have been created yet. Click 'Create Exam' to launch the Exam Builder."
              : "No examinations match the selected filters."}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredExams.map((exam) => {
            const isPendingApproval =
              exam.status === "Pending Approval" || exam.approvalStatus === "Pending Approval";
            const isRejected = exam.approvalStatus === "Rejected" && exam.status === "Draft";
            const statusCls =
              exam.status === "Published"
                ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                : isPendingApproval
                  ? "bg-amber-500/15 text-amber-300 border-amber-500/30"
                  : exam.status === "Closed"
                    ? "bg-white/10 text-white/65 border-white/15"
                    : exam.status === "Graded"
                      ? "bg-sky-500/15 text-sky-300 border-sky-500/30"
                      : "bg-indigo-500/15 text-indigo-300 border-indigo-500/30";

            return (
              <div
                key={exam.id}
                className="p-5 rounded-2xl bg-[#090a0e] border border-white/[0.06] hover:border-indigo-500/30 transition-all flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  {/* Top Badges */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold bg-white/5 text-white/75 border border-white/10">
                        {exam.examType || "Quiz"}
                      </span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-mono text-white/50 bg-white/[0.03]">
                        {exam.durationMinutes || 60}m
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      {isRejected && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-rose-500/15 text-rose-300 border border-rose-500/30">
                          Needs Revision
                        </span>
                      )}
                      <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold border ${statusCls}`}>
                        {exam.status}
                      </span>
                    </div>
                  </div>

                  {/* Title & Course */}
                  <div>
                    <h4 dir="auto" className="text-sm font-bold text-white line-clamp-2">
                      {exam.title}
                    </h4>
                    <p dir="auto" className="text-xs text-white/55 mt-0.5 truncate">
                      {exam.courseTitle}
                      {exam.teacherName ? ` · ${exam.teacherName}` : ""}
                    </p>
                  </div>

                  {/* Schedule */}
                  <div className="flex flex-wrap items-center gap-3 text-[10px] font-mono text-white/45">
                    <span className="flex items-center gap-1" dir="ltr">
                      <Clock size={11} />
                      {exam.endAt
                        ? `Ends: ${formatLocalDateTime(exam.endAt)}`
                        : exam.dueDate
                          ? `Due: ${exam.dueDate}`
                          : "Flexible Window"}
                    </span>
                    <span>Attempts: {exam.maxAttempts || 1}</span>
                  </div>

                  {/* Real Stats Grid */}
                  <div className="pt-3 border-t border-white/[0.05] grid grid-cols-4 gap-2 text-center font-mono">
                    <div className="p-2 rounded-xl bg-white/[0.02]">
                      <span className="text-[9px] text-white/40 block">Questions</span>
                      <span className="text-xs font-bold text-white">{exam.questionsCount ?? 0}</span>
                    </div>
                    <div className="p-2 rounded-xl bg-white/[0.02]">
                      <span className="text-[9px] text-white/40 block">Max</span>
                      <span className="text-xs font-bold text-white">{exam.maxPoints ?? 100}</span>
                    </div>
                    <div className="p-2 rounded-xl bg-white/[0.02]">
                      <span className="text-[9px] text-white/40 block">Attempts</span>
                      <span className="text-xs font-bold text-indigo-300">{exam.attemptsCount ?? 0}</span>
                    </div>
                    <div className="p-2 rounded-xl bg-white/[0.02]">
                      <span className="text-[9px] text-white/40 block">Pass %</span>
                      <span className="text-xs font-bold text-emerald-400">
                        {(exam.gradedCount ?? 0) > 0 ? `${exam.passRate ?? 0}%` : "—"}
                      </span>
                    </div>
                  </div>

                  {(exam.pendingGradingCount ?? 0) > 0 && (
                    <div className="px-3 py-1.5 rounded-xl bg-amber-500/10 border border-amber-500/25 text-amber-300 text-[11px] font-bold flex items-center justify-between">
                      <span>Pending Grading / Release</span>
                      <span className="font-mono">{exam.pendingGradingCount}</span>
                    </div>
                  )}
                </div>

                {/* Action Buttons */}
                <div className="space-y-2 pt-2 border-t border-white/[0.05]">
                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => openEdit(exam, "info")}
                      className="py-1.5 px-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.1] border border-white/10 text-[11px] font-bold text-white flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Edit3 size={12} />
                      <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openEdit(exam, "preview")}
                      className="py-1.5 px-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.1] border border-white/10 text-[11px] font-bold text-white/80 flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Eye size={12} />
                      <span>Preview</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setGradingExam({ id: exam.id, title: exam.title })}
                      className="py-1.5 px-2 rounded-xl bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-500/30 text-[11px] font-bold text-indigo-300 flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Users size={12} />
                      <span>Attempts</span>
                    </button>
                  </div>

                  {/* Lifecycle / Approval Action Row */}
                  <div className="flex items-center gap-2">
                    {role === "admin" && isPendingApproval && (
                      <>
                        <button
                          type="button"
                          disabled={isProcessingApproval === exam.id}
                          onClick={() => handleAdminApproveExam(exam)}
                          className="flex-1 py-1.5 px-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer"
                        >
                          <CheckCircle2 size={12} />
                          <span>Approve &amp; Publish</span>
                        </button>
                        <button
                          type="button"
                          disabled={isProcessingApproval === exam.id}
                          onClick={() => {
                            setRejectTarget(exam);
                            setRejectNotes("");
                          }}
                          className="py-1.5 px-2.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300 text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer"
                        >
                          <XCircle size={12} />
                          <span>Revise</span>
                        </button>
                      </>
                    )}

                    {role === "admin" && exam.status === "Draft" && !isPendingApproval && (
                      <button
                        type="button"
                        disabled={isProcessingApproval === exam.id}
                        onClick={() => handleAdminPublishExam(exam)}
                        className="flex-1 py-1.5 px-2.5 rounded-xl bg-indigo-500/20 hover:bg-indigo-500 text-indigo-200 hover:text-white border border-indigo-500/30 text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <Send size={12} />
                        <span>Publish to Students</span>
                      </button>
                    )}

                    {role === "teacher" && exam.status === "Draft" && (
                      <button
                        type="button"
                        disabled={isProcessingApproval === exam.id}
                        onClick={() => handleTeacherSubmitApproval(exam)}
                        className="flex-1 py-1.5 px-2.5 rounded-xl bg-indigo-500/20 hover:bg-indigo-500 text-indigo-200 hover:text-white border border-indigo-500/30 text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <Send size={12} />
                        <span>Submit for Approval</span>
                      </button>
                    )}

                    {(exam.status === "Published" || exam.status === "Graded") && (
                      <button
                        type="button"
                        onClick={() => setGradingExam({ id: exam.id, title: exam.title })}
                        className="flex-1 py-1.5 px-2.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-300 text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <Award size={12} />
                        <span>Grade &amp; Release Results</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setDeleteTarget(exam)}
                      title="Delete Exam"
                      className="p-1.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/20 text-rose-300 cursor-pointer shrink-0"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Exam Builder Modal */}
      <ExamBuilderModal
        isOpen={builderOpen}
        role={role}
        examId={builderExamId}
        initialTab={builderInitialTab}
        courses={courses}
        defaultCourseId={defaultCourseId}
        onClose={() => setBuilderOpen(false)}
        onSaved={onReload}
        onNotify={onNotify}
      />

      {/* Attempts & Grading Modal */}
      <ExamAttemptsGradingModal
        isOpen={Boolean(gradingExam)}
        role={role}
        examId={gradingExam?.id || null}
        examTitle={gradingExam?.title}
        onClose={() => setGradingExam(null)}
        onUpdated={onReload}
        onNotify={onNotify}
      />

      {/* Admin Revision / Rejection Notes Modal */}
      {rejectTarget &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            {...rejectModalDismiss.backdropProps}
            className="fixed inset-0 z-[95] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
          >
            <form
              {...rejectModalDismiss.dialogProps}
              onSubmit={handleAdminRejectExam}
              className="w-full max-w-md bg-[#090a0e] border border-white/10 rounded-2xl p-6 space-y-4 text-left"
            >
              <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
                <h4 className="text-sm font-bold text-white">Return Exam for Revision</h4>
                <button
                  type="button"
                  onClick={rejectModalDismiss.requestClose}
                  className="text-white/45 hover:text-white cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>
              <p className="text-xs text-white/65">
                Provide feedback to the instructor for <strong>{rejectTarget.title}</strong>:
              </p>
              <textarea
                rows={3}
                dir="auto"
                required
                value={rejectNotes}
                onChange={(e) => setRejectNotes(e.target.value)}
                placeholder="Explain what needs to be adjusted before publishing..."
                className="w-full bg-white/[0.03] border border-white/10 rounded-xl px-3.5 py-2.5 text-xs text-white placeholder-white/30 focus:outline-none focus:border-indigo-500 resize-none"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={rejectModalDismiss.requestClose}
                  className="px-4 py-2 rounded-xl border border-white/10 text-xs font-bold text-white/70 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={Boolean(isProcessingApproval)}
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-bold text-white cursor-pointer"
                >
                  Return to Instructor
                </button>
              </div>
            </form>
          </div>,
          document.body
        )}
      <UnsavedChangesDialog
        isOpen={rejectModalDismiss.showDiscardConfirm}
        onKeepEditing={rejectModalDismiss.cancelDiscard}
        onDiscard={rejectModalDismiss.confirmDiscard}
      />

      {/* Delete Exam Confirmation */}
      <DeleteConfirmModal
        isOpen={Boolean(deleteTarget)}
        title="Delete Examination"
        itemName={deleteTarget?.title}
        message="This removes the examination from active management. Existing student attempt records are preserved safely."
        isDeleting={isDeleting}
        onConfirm={handleConfirmDelete}
        onClose={() => !isDeleting && setDeleteTarget(null)}
      />
    </div>
  );
}
