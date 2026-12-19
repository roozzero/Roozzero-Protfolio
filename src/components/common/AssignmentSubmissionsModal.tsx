import React, { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import {
  X,
  RefreshCw,
  Paperclip,
  Download,
  Eye,
  Users,
  ExternalLink,
  AlertCircle,
  CheckCircle2,
  Award,
  Clock,
  FileText
} from "lucide-react";
import {
  teacherApi,
  downloadProtectedFile,
  fetchProtectedFileForPreview,
  ProtectedFilePreviewResult
} from "../../lib/api";

interface AssignmentSubmissionsModalProps {
  assignment: any | null;
  onClose: () => void;
  onGraded?: () => void;
  onNotify?: (message: string, type?: "success" | "error" | "info") => void;
}

export default function AssignmentSubmissionsModal({
  assignment,
  onClose,
  onGraded,
  onNotify
}: AssignmentSubmissionsModalProps) {
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [data, setData] = useState<any | null>(null);
  const [selectedRow, setSelectedRow] = useState<any | null>(null);
  const [gradeValue, setGradeValue] = useState("");
  const [feedbackValue, setFeedbackValue] = useState("");
  const [initialGradeSnapshot, setInitialGradeSnapshot] = useState({ grade: "", feedback: "" });
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);
  const [showDiscardConfirm, setShowDiscardConfirm] = useState(false);
  const [previewState, setPreviewState] = useState<{
    isOpen: boolean;
    isLoading: boolean;
    error: string | null;
    fileName: string;
    sourceUrl: string;
    result: ProtectedFilePreviewResult | null;
  }>({
    isOpen: false,
    isLoading: false,
    error: null,
    fileName: "",
    sourceUrl: "",
    result: null
  });
  const activeBlobUrlRef = useRef<string | null>(null);
  const backdropMouseDownRef = useRef(false);

  const revokePreviewBlob = () => {
    if (activeBlobUrlRef.current) {
      URL.revokeObjectURL(activeBlobUrlRef.current);
      activeBlobUrlRef.current = null;
    }
  };

  const closeFilePreview = () => {
    revokePreviewBlob();
    setPreviewState({
      isOpen: false,
      isLoading: false,
      error: null,
      fileName: "",
      sourceUrl: "",
      result: null
    });
  };

  useEffect(() => {
    return () => {
      revokePreviewBlob();
    };
  }, []);

  const assignmentId = assignment?.id ? String(assignment.id) : null;

  const loadSubmissions = async (targetId: string) => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await teacherApi.getAssignmentSubmissions(targetId);
      if (res.success && res.data) {
        setData(res.data);
        const subs = Array.isArray(res.data.submissions) ? res.data.submissions : [];
        const firstSubmitted = subs.find((s: any) => Boolean(s.submissionId)) || subs[0] || null;
        if (firstSubmitted) {
          selectStudentRow(firstSubmitted);
        } else {
          setSelectedRow(null);
        }
      } else {
        setLoadError((res as any)?.error?.message || "Failed to load assignment submissions.");
      }
    } catch (err: any) {
      setLoadError(err?.message || "Unable to load assignment submission data.");
    } finally {
      setLoading(false);
    }
  };

  const selectStudentRow = (row: any) => {
    setSelectedRow(row);
    const g = row?.grade !== null && row?.grade !== undefined ? String(row.grade) : "";
    const fb = row?.feedback || "";
    setGradeValue(g);
    setFeedbackValue(fb);
    setInitialGradeSnapshot({ grade: g, feedback: fb });
    setSaveError(null);
    setSaveSuccess(null);
  };

  useEffect(() => {
    if (!assignmentId) {
      setData(null);
      setSelectedRow(null);
      setShowDiscardConfirm(false);
      closeFilePreview();
      return;
    }
    loadSubmissions(assignmentId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assignmentId]);

  const hasUnsavedChanges =
    Boolean(selectedRow?.submissionId) &&
    (gradeValue !== initialGradeSnapshot.grade || feedbackValue !== initialGradeSnapshot.feedback);

  const requestClose = () => {
    if (isSaving) return;
    if (hasUnsavedChanges) {
      setShowDiscardConfirm(true);
    } else {
      setShowDiscardConfirm(false);
      onClose();
    }
  };

  const requestCloseRef = useRef(requestClose);
  requestCloseRef.current = requestClose;

  useEffect(() => {
    if (!assignmentId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        if (previewState.isOpen) {
          closeFilePreview();
        } else if (showDiscardConfirm) {
          setShowDiscardConfirm(false);
        } else {
          requestCloseRef.current();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [assignmentId, showDiscardConfirm, previewState.isOpen]);

  const handleDownload = async (url?: string | null, fileName?: string) => {
    if (!url) return;
    try {
      await downloadProtectedFile(url, fileName || "attachment");
    } catch (err: any) {
      onNotify?.(err?.message || "Failed to download file.", "error");
    }
  };

  const handlePreviewFile = async (url?: string | null, fileName?: string) => {
    if (!url) return;
    if (/^https?:\/\//i.test(url)) {
      window.open(url, "_blank", "noopener,noreferrer");
      return;
    }
    revokePreviewBlob();
    setPreviewState({
      isOpen: true,
      isLoading: true,
      error: null,
      fileName: fileName || "Attachment",
      sourceUrl: url,
      result: null
    });
    try {
      const result = await fetchProtectedFileForPreview(url, fileName || "Attachment");
      if (result.blobUrl) {
        activeBlobUrlRef.current = result.blobUrl;
      }
      setPreviewState({
        isOpen: true,
        isLoading: false,
        error: null,
        fileName: result.fileName || fileName || "Attachment",
        sourceUrl: url,
        result
      });
    } catch (err: any) {
      setPreviewState({
        isOpen: true,
        isLoading: false,
        error: err?.message || "Failed to open file preview.",
        fileName: fileName || "Attachment",
        sourceUrl: url,
        result: null
      });
    }
  };

  const handleSaveGrade = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRow?.submissionId || isSaving) return;
    setSaveError(null);
    setSaveSuccess(null);

    const maxPts = Number(data?.assignment?.maxPoints || assignment?.maxPoints || 100);
    const numGrade = Number(gradeValue);
    if (gradeValue.trim() === "" || isNaN(numGrade) || numGrade < 0 || numGrade > maxPts) {
      setSaveError(`Please enter a valid numeric grade between 0 and ${maxPts}.`);
      return;
    }

    setIsSaving(true);
    try {
      const res = await teacherApi.gradeSubmission(
        selectedRow.submissionId,
        numGrade,
        feedbackValue.trim()
      );
      if (res.success) {
        setInitialGradeSnapshot({ grade: String(numGrade), feedback: feedbackValue.trim() });
        setSaveSuccess("Grade and feedback saved to database.");
        onNotify?.("Submission graded successfully.", "success");
        if (assignmentId) {
          const refreshed = await teacherApi.getAssignmentSubmissions(assignmentId);
          if (refreshed.success && refreshed.data) {
            setData(refreshed.data);
            const updatedRow = (refreshed.data.submissions || []).find(
              (r: any) => String(r.studentId) === String(selectedRow.studentId)
            );
            if (updatedRow) {
              setSelectedRow(updatedRow);
            }
          }
        }
        onGraded?.();
      } else {
        setSaveError((res as any)?.error?.message || "Failed to save grade.");
      }
    } catch (err: any) {
      setSaveError(err?.message || "Failed to save grade.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <AnimatePresence>
      {assignment && (
        <motion.div
          key="assignment-submissions-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md"
          data-modal-backdrop="assignment-submissions"
          onMouseDown={(e) => {
            backdropMouseDownRef.current = e.target === e.currentTarget;
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget && backdropMouseDownRef.current) {
              e.stopPropagation();
              requestClose();
            }
            backdropMouseDownRef.current = false;
          }}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ duration: 0.15 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-5xl max-h-[90vh] bg-[#090a0f] border border-white/10 rounded-3xl shadow-2xl flex flex-col overflow-hidden text-left font-sans relative"
          >
            {/* Unsaved Grade Confirmation Overlay */}
            {showDiscardConfirm && (
              <div
                className="absolute inset-0 z-30 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="w-full max-w-sm rounded-2xl bg-[#0e1018] border border-amber-500/35 p-5 space-y-4 shadow-2xl">
                  <div className="flex items-start gap-3">
                    <AlertCircle size={18} className="text-amber-400 shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <h4 className="text-sm font-bold text-white">Discard unsaved grading edits?</h4>
                      <p className="text-xs text-white/60 leading-relaxed">
                        You have unsaved grade or feedback changes for {selectedRow?.studentName}. Close anyway?
                      </p>
                    </div>
                  </div>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowDiscardConfirm(false)}
                      className="px-3.5 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-xs font-bold text-white cursor-pointer"
                    >
                      Keep Editing
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowDiscardConfirm(false);
                        onClose();
                      }}
                      className="px-3.5 py-2 rounded-xl bg-rose-500 hover:bg-rose-400 text-black text-xs font-bold cursor-pointer"
                    >
                      Discard &amp; Close
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Authenticated Attachment Preview Overlay (Item 8) */}
            {previewState.isOpen && (
              <div
                data-file-preview-modal="true"
                className="absolute inset-0 z-40 bg-black/85 backdrop-blur-md flex items-center justify-center p-4"
                onClick={(e) => {
                  e.stopPropagation();
                  if (e.target === e.currentTarget) closeFilePreview();
                }}
              >
                <div
                  className="w-full max-w-4xl max-h-[86vh] bg-[#0b0d14] border border-white/15 rounded-2xl shadow-2xl flex flex-col overflow-hidden"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="px-4 py-3 border-b border-white/[0.08] flex items-center justify-between gap-3 bg-white/[0.02]">
                    <div className="flex items-center gap-2 min-w-0">
                      <FileText size={15} className="text-indigo-400 shrink-0" />
                      <span dir="auto" className="text-xs font-bold text-white truncate">
                        {previewState.fileName}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {previewState.sourceUrl && (
                        <button
                          type="button"
                          onClick={() => handleDownload(previewState.sourceUrl, previewState.fileName)}
                          className="px-3 py-1.5 rounded-lg bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-500/30 text-indigo-300 text-[11px] font-bold flex items-center gap-1.5 cursor-pointer"
                        >
                          <Download size={12} />
                          <span>Download</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={closeFilePreview}
                        aria-label="Close file preview"
                        className="p-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-white/70 hover:text-white cursor-pointer"
                      >
                        <X size={15} />
                      </button>
                    </div>
                  </div>

                  <div className="flex-1 overflow-auto p-4 bg-[#06070b] flex items-center justify-center min-h-[260px]">
                    {previewState.isLoading ? (
                      <div className="flex flex-col items-center gap-2.5 text-white/55 text-xs font-mono py-12">
                        <RefreshCw size={20} className="animate-spin text-indigo-400" />
                        <span>Loading attachment preview...</span>
                      </div>
                    ) : previewState.error ? (
                      <div className="text-center space-y-3 py-8 max-w-md">
                        <AlertCircle size={24} className="mx-auto text-rose-400" />
                        <p className="text-xs text-rose-300">{previewState.error}</p>
                        {previewState.sourceUrl && (
                          <button
                            type="button"
                            onClick={() => handleDownload(previewState.sourceUrl, previewState.fileName)}
                            className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold cursor-pointer inline-flex items-center gap-1.5"
                          >
                            <Download size={13} />
                            <span>Download File Instead</span>
                          </button>
                        )}
                      </div>
                    ) : previewState.result?.previewKind === "image" && previewState.result.blobUrl ? (
                      <img
                        src={previewState.result.blobUrl}
                        alt={previewState.fileName}
                        className="max-h-[68vh] max-w-full object-contain rounded-xl border border-white/10"
                      />
                    ) : previewState.result?.previewKind === "pdf" && previewState.result.blobUrl ? (
                      <iframe
                        src={previewState.result.blobUrl}
                        title={previewState.fileName}
                        className="w-full h-[68vh] rounded-xl border border-white/10 bg-white"
                      />
                    ) : previewState.result?.previewKind === "text" ? (
                      <pre
                        dir="auto"
                        className="w-full max-h-[68vh] overflow-auto p-4 rounded-xl bg-black/60 border border-white/10 text-xs font-mono text-white/90 whitespace-pre-wrap break-words text-left"
                      >
                        {previewState.result.textContent || "(Empty text file)"}
                      </pre>
                    ) : (
                      <div className="text-center space-y-3 py-10 max-w-md">
                        <Paperclip size={26} className="mx-auto text-indigo-400" />
                        <div className="space-y-1">
                          <p className="text-xs font-bold text-white">
                            Inline browser preview is not available for this file format.
                          </p>
                          <p className="text-[11px] text-white/50">
                            Download &ldquo;{previewState.fileName}&rdquo; to open it locally on your computer.
                          </p>
                        </div>
                        {previewState.sourceUrl && (
                          <button
                            type="button"
                            onClick={() => handleDownload(previewState.sourceUrl, previewState.fileName)}
                            className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold cursor-pointer inline-flex items-center gap-1.5"
                          >
                            <Download size={13} />
                            <span>Download File</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Modal Header */}
            <div className="px-6 py-4 border-b border-white/[0.08] flex items-start justify-between gap-4 bg-white/[0.01]">
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">
                    {data?.assignment?.courseTitle || assignment.courseTitle || "Course Assignment"}
                  </span>
                  <span className="text-[10px] font-mono text-white/50">
                    Due: <strong className="text-white">{data?.assignment?.dueDate || assignment.dueDate || "TBD"}</strong>
                  </span>
                  <span className="text-[10px] font-mono text-white/50">
                    Max Score:{" "}
                    <strong className="text-emerald-400">
                      {data?.assignment?.maxPoints || assignment.maxPoints || 100} pts
                    </strong>
                  </span>
                </div>
                <h3 dir="auto" className="text-base font-bold text-white truncate">
                  {data?.assignment?.title || assignment.title}
                </h3>
              </div>
              <button
                type="button"
                aria-label="Close assignment modal"
                onClick={requestClose}
                className="p-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] text-white/60 hover:text-white cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            {/* Modal Body */}
            <div className="flex-1 overflow-y-auto p-6 space-y-5">
              {loading ? (
                <div className="py-16 flex flex-col items-center justify-center gap-3 text-white/50 text-xs font-mono">
                  <RefreshCw size={22} className="animate-spin text-indigo-400" />
                  <span>Loading enrolled students &amp; submissions...</span>
                </div>
              ) : loadError ? (
                <div className="py-12 text-center space-y-3">
                  <AlertCircle size={24} className="mx-auto text-rose-400" />
                  <p className="text-xs text-rose-300">{loadError}</p>
                  {assignmentId && (
                    <button
                      type="button"
                      onClick={() => loadSubmissions(assignmentId)}
                      className="px-4 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-xs font-bold text-white cursor-pointer"
                    >
                      Retry
                    </button>
                  )}
                </div>
              ) : !data ? (
                <div className="py-12 text-center text-xs text-white/45">
                  No submission details loaded.
                </div>
              ) : (
                <>
                  {/* Instructions & Reference Attachments */}
                  {(data.assignment?.description ||
                    (Array.isArray(data.assignment?.attachments) && data.assignment.attachments.length > 0)) && (
                    <div className="p-4 rounded-2xl bg-white/[0.02] border border-white/[0.06] space-y-3">
                      {data.assignment?.description && (
                        <p dir="auto" className="text-xs text-white/75 leading-relaxed whitespace-pre-wrap">
                          {data.assignment.description}
                        </p>
                      )}
                      {Array.isArray(data.assignment?.attachments) &&
                        data.assignment.attachments.length > 0 && (
                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            <span className="text-[10px] font-mono uppercase text-white/45">Reference Files:</span>
                            {data.assignment.attachments.map((att: any) => (
                              <div
                                key={att.id}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/[0.05] border border-white/10 text-[11px] font-sans text-cyan-300"
                              >
                                <Paperclip size={11} className="shrink-0" />
                                <span dir="auto" className="max-w-[180px] truncate">{att.fileName}</span>
                                <button
                                  type="button"
                                  onClick={() => handlePreviewFile(att.downloadUrl || att.fileUrl, att.fileName)}
                                  className="p-1 rounded hover:bg-white/10 text-indigo-300 cursor-pointer"
                                  title="Open / Preview file"
                                >
                                  <Eye size={11} />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDownload(att.downloadUrl || att.fileUrl, att.fileName)}
                                  className="p-1 rounded hover:bg-white/10 text-cyan-300 cursor-pointer"
                                  title="Download file"
                                >
                                  <Download size={11} />
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                    </div>
                  )}

                  {/* Summary Metrics */}
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                    <div className="p-3 rounded-xl bg-white/[0.02] border border-white/[0.06]">
                      <span className="text-[10px] font-mono uppercase text-white/45 block">Enrolled</span>
                      <span className="text-base font-extrabold text-white">{data.summary?.totalEnrolled ?? 0}</span>
                    </div>
                    <div className="p-3 rounded-xl bg-white/[0.02] border border-white/[0.06]">
                      <span className="text-[10px] font-mono uppercase text-white/45 block">Submitted</span>
                      <span className="text-base font-extrabold text-indigo-300">{data.summary?.submittedCount ?? 0}</span>
                    </div>
                    <div className="p-3 rounded-xl bg-white/[0.02] border border-white/[0.06]">
                      <span className="text-[10px] font-mono uppercase text-white/45 block">Late</span>
                      <span className="text-base font-extrabold text-amber-300">{data.summary?.lateCount ?? 0}</span>
                    </div>
                    <div className="p-3 rounded-xl bg-white/[0.02] border border-white/[0.06]">
                      <span className="text-[10px] font-mono uppercase text-white/45 block">Graded</span>
                      <span className="text-base font-extrabold text-emerald-400">{data.summary?.gradedCount ?? 0}</span>
                    </div>
                    <div className="p-3 rounded-xl bg-white/[0.02] border border-white/[0.06]">
                      <span className="text-[10px] font-mono uppercase text-white/45 block">Not Submitted</span>
                      <span className="text-base font-extrabold text-white/60">{data.summary?.notSubmittedCount ?? 0}</span>
                    </div>
                  </div>

                  {/* Split View: Student Roster & Submission Inspector / Grading */}
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                    <div className="lg:col-span-5 space-y-2 max-h-[380px] overflow-y-auto pr-1">
                      {(data.submissions || []).length === 0 ? (
                        <div className="p-8 text-center rounded-2xl bg-white/[0.02] border border-white/[0.06] text-xs text-white/45">
                          No students are currently enrolled in this course.
                        </div>
                      ) : (
                        (data.submissions || []).map((row: any) => {
                          const isSelected =
                            selectedRow && String(selectedRow.studentId) === String(row.studentId);
                          const statusBadge =
                            row.status === "Graded"
                              ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                              : row.status === "Late submission"
                                ? "bg-amber-500/15 text-amber-300 border-amber-500/30"
                                : row.status === "Submitted"
                                  ? "bg-indigo-500/15 text-indigo-300 border-indigo-500/30"
                                  : "bg-white/5 text-white/45 border-white/10";
                          return (
                            <button
                              key={row.studentId}
                              type="button"
                              onClick={() => selectStudentRow(row)}
                              className={`w-full text-left p-3.5 rounded-2xl border transition-all cursor-pointer space-y-1.5 ${
                                isSelected
                                  ? "bg-indigo-500/10 border-indigo-500/45"
                                  : "bg-white/[0.02] border-white/[0.06] hover:border-white/20"
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span dir="auto" className="text-xs font-bold text-white truncate">
                                  {row.studentName}
                                </span>
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[9px] font-mono font-bold border shrink-0 ${statusBadge}`}
                                >
                                  {row.status}
                                </span>
                              </div>
                              <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-white/45">
                                <span className="truncate">{row.studentEmail}</span>
                                {row.grade !== null && row.grade !== undefined ? (
                                  <span className="text-emerald-400 font-bold shrink-0">
                                    {row.grade} / {data.assignment?.maxPoints || 100}
                                  </span>
                                ) : row.submittedAt ? (
                                  <span className="shrink-0">{String(row.submittedAt).slice(0, 10)}</span>
                                ) : null}
                              </div>
                            </button>
                          );
                        })
                      )}
                    </div>

                    <div className="lg:col-span-7 p-5 rounded-2xl bg-white/[0.02] border border-white/[0.06] space-y-4">
                      {!selectedRow ? (
                        <div className="h-full min-h-[260px] flex flex-col items-center justify-center text-center text-white/45 text-xs space-y-2">
                          <Users size={24} className="text-white/25" />
                          <p>Select a student from the list to inspect their submission and record a grade.</p>
                        </div>
                      ) : !selectedRow.submissionId ? (
                        <div className="space-y-3">
                          <div className="pb-3 border-b border-white/[0.06]">
                            <h4 dir="auto" className="text-sm font-bold text-white">
                              {selectedRow.studentName}
                            </h4>
                            <p className="text-[11px] font-mono text-white/45">{selectedRow.studentEmail}</p>
                          </div>
                          <div className="p-6 rounded-2xl bg-white/[0.015] border border-dashed border-white/10 text-center space-y-2 text-xs text-white/50">
                            <Clock size={20} className="mx-auto text-white/30" />
                            <p>This student has not submitted work for this assignment yet.</p>
                          </div>
                        </div>
                      ) : (
                        <div className="space-y-4">
                          <div className="pb-3 border-b border-white/[0.06] flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <h4 dir="auto" className="text-sm font-bold text-white">
                                {selectedRow.studentName}
                              </h4>
                              <p className="text-[11px] font-mono text-white/45">
                                {selectedRow.studentEmail}
                                {selectedRow.submittedAt ? ` • Submitted ${String(selectedRow.submittedAt).slice(0, 16).replace("T", " ")}` : ""}
                              </p>
                            </div>
                            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">
                              {selectedRow.status}
                            </span>
                          </div>

                          {/* Submitted File & GitHub Link & Notes */}
                          <div className="space-y-2.5 text-xs">
                            {selectedRow.submittedFileUrl && (
                              <div className="p-3 rounded-xl bg-black/30 border border-white/[0.06] flex flex-wrap items-center justify-between gap-3">
                                <div className="min-w-0 flex-1">
                                  <span className="text-[10px] font-mono uppercase text-white/40 block">
                                    Submitted File
                                  </span>
                                  <span dir="auto" className="text-xs font-semibold text-white truncate block">
                                    {selectedRow.submittedFileName || "Student Submission"}
                                  </span>
                                </div>
                                <div className="flex items-center gap-2 shrink-0">
                                  <button
                                    type="button"
                                    data-open-submission-file="true"
                                    onClick={() =>
                                      handlePreviewFile(selectedRow.submittedFileUrl, selectedRow.submittedFileName)
                                    }
                                    className="px-3 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 text-white text-[11px] font-bold flex items-center gap-1.5 cursor-pointer"
                                  >
                                    <Eye size={12} />
                                    <span>Open</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleDownload(selectedRow.submittedFileUrl, selectedRow.submittedFileName)
                                    }
                                    className="px-3 py-1.5 rounded-lg bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-500/30 text-indigo-300 text-[11px] font-bold flex items-center gap-1.5 cursor-pointer"
                                  >
                                    <Download size={12} />
                                    <span>Download</span>
                                  </button>
                                </div>
                              </div>
                            )}

                            {selectedRow.githubUrl && (
                              <div className="p-3 rounded-xl bg-black/30 border border-white/[0.06] flex items-center justify-between gap-3">
                                <div className="min-w-0">
                                  <span className="text-[10px] font-mono uppercase text-white/40 block">
                                    Repository Link
                                  </span>
                                  <a
                                    href={selectedRow.githubUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="text-xs font-mono text-cyan-300 hover:underline truncate block"
                                  >
                                    {selectedRow.githubUrl}
                                  </a>
                                </div>
                                <ExternalLink size={13} className="text-cyan-300 shrink-0" />
                              </div>
                            )}

                            {selectedRow.notes && (
                              <div className="p-3 rounded-xl bg-black/30 border border-white/[0.06] space-y-1">
                                <span className="text-[10px] font-mono uppercase text-white/40 block">
                                  Student Notes
                                </span>
                                <p dir="auto" className="text-xs text-white/75 whitespace-pre-wrap leading-relaxed">
                                  {selectedRow.notes}
                                </p>
                              </div>
                            )}
                          </div>

                          {/* Grading Form (Redesigned Compact Card without native number spinners — Item 9) */}
                          <form
                            onSubmit={handleSaveGrade}
                            className="p-4 rounded-2xl bg-black/25 border border-white/[0.08] space-y-3.5"
                          >
                            <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/[0.05]">
                              <h5 className="text-[11px] font-bold uppercase tracking-wider text-white/70 flex items-center gap-1.5">
                                <Award size={13} className="text-emerald-400" />
                                <span>Evaluation &amp; Grading</span>
                              </h5>
                              <span className="text-[10px] font-mono text-white/45">
                                Scale: 0 – {data.assignment?.maxPoints || 100} pts
                              </span>
                            </div>

                            {saveError && (
                              <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/25 text-rose-300 text-xs flex items-center gap-2">
                                <AlertCircle size={14} className="shrink-0" />
                                <span>{saveError}</span>
                              </div>
                            )}
                            {saveSuccess && (
                              <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-emerald-300 text-xs flex items-center gap-2">
                                <CheckCircle2 size={14} className="shrink-0" />
                                <span>{saveSuccess}</span>
                              </div>
                            )}

                            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3.5 items-start">
                              <div className="sm:col-span-4 space-y-1.5">
                                <label className="text-[10px] font-mono uppercase tracking-wider text-white/50 font-bold block">
                                  Grade
                                </label>
                                <div className="relative">
                                  <input
                                    type="number"
                                    inputMode="decimal"
                                    min={0}
                                    max={data.assignment?.maxPoints || 100}
                                    step="any"
                                    required
                                    placeholder="0"
                                    value={gradeValue}
                                    onChange={(e) => {
                                      setGradeValue(e.target.value);
                                      if (saveError) setSaveError(null);
                                      if (saveSuccess) setSaveSuccess(null);
                                    }}
                                    className="no-number-spinner w-full h-10 bg-[#07080d] border border-white/10 rounded-xl pl-3 pr-14 text-xs text-white font-mono font-bold placeholder-white/25 focus:outline-none focus:border-indigo-500 transition-colors"
                                  />
                                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] font-mono text-white/40 pointer-events-none select-none">
                                    / {data.assignment?.maxPoints || 100}
                                  </span>
                                </div>
                              </div>

                              <div className="sm:col-span-8 space-y-1.5">
                                <label className="text-[10px] font-mono uppercase tracking-wider text-white/50 font-bold block">
                                  Feedback / Evaluation Notes
                                </label>
                                <textarea
                                  rows={3}
                                  dir="auto"
                                  value={feedbackValue}
                                  onChange={(e) => {
                                    setFeedbackValue(e.target.value);
                                    if (saveSuccess) setSaveSuccess(null);
                                  }}
                                  placeholder="Provide constructive feedback for the student..."
                                  className="w-full bg-[#07080d] border border-white/10 rounded-xl px-3 py-2 text-xs text-white placeholder-white/25 focus:outline-none focus:border-indigo-500 resize-none transition-colors leading-relaxed"
                                />
                              </div>
                            </div>

                            <div className="flex items-center justify-end pt-1">
                              <button
                                type="submit"
                                disabled={isSaving}
                                className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shadow-md shadow-emerald-500/15 transition-all"
                              >
                                <Award size={13} />
                                <span>{isSaving ? "Saving Grade..." : "Save Grade & Feedback"}</span>
                              </button>
                            </div>
                          </form>
                        </div>
                      )}
                    </div>
                  </div>
                </>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
