import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  AlertCircle,
  Award,
  CheckCircle2,
  Clock,
  RefreshCw,
  Send,
  Users,
  X,
  XCircle,
} from "lucide-react";
import { adminApi, teacherApi } from "../../lib/api";
import { useModalDismiss, UnsavedChangesDialog } from "./modalDismiss";

interface ExamAttemptsGradingModalProps {
  isOpen: boolean;
  role: "admin" | "teacher";
  examId: string | null;
  examTitle?: string;
  onClose: () => void;
  onUpdated?: () => Promise<void> | void;
  onNotify?: (msg: string, type?: "success" | "error" | "info") => void;
}

export default function ExamAttemptsGradingModal({
  isOpen,
  role,
  examId,
  examTitle,
  onClose,
  onUpdated,
  onNotify,
}: ExamAttemptsGradingModalProps) {
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [examInfo, setExamInfo] = useState<any | null>(null);
  const [attempts, setAttempts] = useState<any[]>([]);
  const [selectedAttemptId, setSelectedAttemptId] = useState<string | null>(null);

  const [detailLoading, setDetailLoading] = useState(false);
  const [attemptDetail, setAttemptDetail] = useState<any | null>(null);

  // Per-question manual score & feedback inputs
  const [qScores, setQScores] = useState<Record<string, string>>({});
  const [qFeedbacks, setQFeedbacks] = useState<Record<string, string>>({});
  const [teacherFeedback, setTeacherFeedback] = useState("");
  const [initialGradeSnapshot, setInitialGradeSnapshot] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [isPublishingAll, setIsPublishingAll] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);

  const api = role === "admin" ? adminApi : teacherApi;

  const loadAttempts = async (targetExamId: string, preserveSelection = true) => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await api.getExamAttempts(targetExamId);
      if (res.success && res.data) {
        setExamInfo(res.data.exam || null);
        const list = Array.isArray(res.data.attempts) ? res.data.attempts : [];
        setAttempts(list);
        if (list.length > 0) {
          const nextId =
            preserveSelection && selectedAttemptId && list.some((a: any) => a.id === selectedAttemptId)
              ? selectedAttemptId
              : list[0].id;
          setSelectedAttemptId(nextId);
        } else {
          setSelectedAttemptId(null);
          setAttemptDetail(null);
        }
      }
    } catch (err: any) {
      setLoadError(err?.message || "Failed to load exam attempts.");
    } finally {
      setLoading(false);
    }
  };

  const loadAttemptDetail = async (targetExamId: string, attId: string) => {
    setDetailLoading(true);
    setSaveError(null);
    setSaveSuccess(null);
    try {
      const res = await api.getExamAttemptDetail(targetExamId, attId);
      if (res.success && res.data) {
        const d = res.data;
        setAttemptDetail(d);
        setTeacherFeedback(d.teacherFeedback || "");
        const scoresInit: Record<string, string> = {};
        const fbInit: Record<string, string> = {};
        for (const item of d.items || []) {
          if (item.answer?.awardedScore !== null && item.answer?.awardedScore !== undefined) {
            scoresInit[item.questionId] = String(item.answer.awardedScore);
          } else {
            scoresInit[item.questionId] = "";
          }
          fbInit[item.questionId] = item.answer?.graderFeedback || "";
        }
        setQScores(scoresInit);
        setQFeedbacks(fbInit);
        setInitialGradeSnapshot(JSON.stringify({ s: scoresInit, f: fbInit, t: d.teacherFeedback || "" }));
      }
    } catch (err: any) {
      setSaveError(err?.message || "Failed to load attempt answers.");
    } finally {
      setDetailLoading(false);
    }
  };

  useEffect(() => {
    if (!isOpen || !examId) return;
    loadAttempts(examId, false);
  }, [isOpen, examId]);

  useEffect(() => {
    if (!isOpen || !examId || !selectedAttemptId) return;
    loadAttemptDetail(examId, selectedAttemptId);
  }, [isOpen, examId, selectedAttemptId]);

  const currentGradeSnapshot = JSON.stringify({ s: qScores, f: qFeedbacks, t: teacherFeedback });
  const isGradingDirty =
    Boolean(attemptDetail) &&
    Boolean(initialGradeSnapshot) &&
    currentGradeSnapshot !== initialGradeSnapshot;

  const {
    backdropProps,
    dialogProps,
    requestClose,
    showDiscardConfirm,
    confirmDiscard,
    cancelDiscard,
  } = useModalDismiss({
    isOpen: Boolean(isOpen && examId),
    onClose,
    isDirty: isGradingDirty && !isSaving,
    disabled: isSaving,
  });

  if (!isOpen || !examId) return null;

  const handleSaveGrades = async (publishResults: boolean) => {
    if (!attemptDetail || isSaving) return;
    setSaveError(null);
    setSaveSuccess(null);

    const questionGrades: Array<{ questionId: string; score: number; feedback?: string }> = [];
    for (const item of attemptDetail.items || []) {
      const rawVal = (qScores[item.questionId] ?? "").trim();
      const isManual = item.answer?.requiresManualGrading;
      if (isManual) {
        if (rawVal === "") {
          if (publishResults) {
            setSaveError(`Please enter a score (0 – ${item.points}) for all manually graded questions before publishing.`);
            return;
          }
          continue;
        }
        const num = Number(rawVal);
        if (!Number.isFinite(num) || num < 0 || num > Number(item.points)) {
          setSaveError(`Score for "${item.prompt.slice(0, 40)}" must be between 0 and ${item.points}.`);
          return;
        }
        questionGrades.push({
          questionId: item.questionId,
          score: num,
          feedback: (qFeedbacks[item.questionId] || "").trim(),
        });
      } else if (rawVal !== "" && Number(rawVal) !== Number(item.answer?.awardedScore)) {
        // Optional manual adjustment on auto-graded item
        const num = Number(rawVal);
        if (!Number.isFinite(num) || num < 0 || num > Number(item.points)) {
          setSaveError(`Score for "${item.prompt.slice(0, 40)}" must be between 0 and ${item.points}.`);
          return;
        }
        questionGrades.push({
          questionId: item.questionId,
          score: num,
          feedback: (qFeedbacks[item.questionId] || "").trim(),
        });
      }
    }

    setIsSaving(true);
    try {
      const res = await api.gradeExamAttempt(examId, attemptDetail.id, {
        questionGrades,
        teacherFeedback: teacherFeedback.trim(),
        publishResults,
      });
      if (res.success) {
        setSaveSuccess(res.message || "Grades saved.");
        onNotify?.(res.message || "Attempt graded successfully.", "success");
        await loadAttempts(examId, true);
        await loadAttemptDetail(examId, attemptDetail.id);
        await onUpdated?.();
      } else {
        setSaveError((res as any).error?.message || "Failed to save grades.");
      }
    } catch (err: any) {
      setSaveError(err?.message || "Failed to save grades.");
    } finally {
      setIsSaving(false);
    }
  };

  const handlePublishAll = async () => {
    if (isPublishingAll) return;
    setIsPublishingAll(true);
    setSaveError(null);
    setSaveSuccess(null);
    try {
      const res = await api.publishExamResults(examId);
      if (res.success) {
        setSaveSuccess(res.message || "Results published.");
        onNotify?.(res.message || "Exam results published.", "success");
        await loadAttempts(examId, true);
        if (selectedAttemptId) await loadAttemptDetail(examId, selectedAttemptId);
        await onUpdated?.();
      } else {
        setSaveError((res as any).error?.message || "Could not publish all results.");
      }
    } catch (err: any) {
      setSaveError(err?.message || "Could not publish all results.");
    } finally {
      setIsPublishingAll(false);
    }
  };

  const submittedAttempts = attempts.filter((a) => a.status !== "In Progress");
  const pendingCount = submittedAttempts.filter((a) => !a.resultsReleased || a.status === "Pending Evaluation").length;
  const gradedCount = submittedAttempts.filter((a) => a.resultsReleased).length;

  const modal = (
    <div
      {...backdropProps}
      className="fixed inset-0 z-[92] flex items-center justify-center p-3 sm:p-5 bg-black/85 backdrop-blur-sm"
    >
      <div
        {...dialogProps}
        className="w-full max-w-6xl max-h-[92vh] bg-[#090a0e] border border-white/10 rounded-3xl shadow-2xl flex flex-col overflow-hidden text-left"
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-3 bg-white/[0.015]">
          <div className="min-w-0">
            <h3 className="text-base font-extrabold text-white flex items-center gap-2">
              <Award size={18} className="text-indigo-400 shrink-0" />
              <span className="truncate">
                Exam Attempts &amp; Grading — {examInfo?.title || examTitle || "Examination"}
              </span>
            </h3>
            <p className="text-[11px] font-mono text-white/45 mt-0.5">
              {examInfo?.courseTitle || ""} · Max Score: {examInfo?.maxPoints ?? 100} · Pass: {examInfo?.passingScore ?? 60}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {submittedAttempts.length > 0 && (
              <button
                type="button"
                disabled={isPublishingAll}
                onClick={handlePublishAll}
                className="px-3.5 py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Send size={13} />
                <span>{isPublishingAll ? "Publishing..." : "Publish All Graded Results"}</span>
              </button>
            )}
            <button
              type="button"
              onClick={requestClose}
              className="p-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] text-white/60 hover:text-white cursor-pointer"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {loading ? (
            <div className="py-16 flex flex-col items-center justify-center gap-3 text-xs font-mono text-white/50">
              <RefreshCw size={22} className="animate-spin text-indigo-400" />
              <span>Loading student attempts...</span>
            </div>
          ) : loadError ? (
            <div className="py-12 text-center space-y-3 text-xs text-rose-300">
              <AlertCircle size={24} className="mx-auto text-rose-400" />
              <p>{loadError}</p>
            </div>
          ) : (
            <>
              {/* Metrics Row */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3 rounded-xl bg-white/[0.02] border border-white/[0.06]">
                  <span className="text-[10px] font-mono uppercase text-white/45 block">Total Attempts</span>
                  <span className="text-base font-extrabold text-white">{attempts.length}</span>
                </div>
                <div className="p-3 rounded-xl bg-white/[0.02] border border-white/[0.06]">
                  <span className="text-[10px] font-mono uppercase text-white/45 block">Submitted</span>
                  <span className="text-base font-extrabold text-indigo-300">{submittedAttempts.length}</span>
                </div>
                <div className="p-3 rounded-xl bg-white/[0.02] border border-white/[0.06]">
                  <span className="text-[10px] font-mono uppercase text-white/45 block">Pending Review</span>
                  <span className="text-base font-extrabold text-amber-300">{pendingCount}</span>
                </div>
                <div className="p-3 rounded-xl bg-white/[0.02] border border-white/[0.06]">
                  <span className="text-[10px] font-mono uppercase text-white/45 block">Released / Graded</span>
                  <span className="text-base font-extrabold text-emerald-400">{gradedCount}</span>
                </div>
              </div>

              {attempts.length === 0 ? (
                <div className="p-12 text-center rounded-2xl bg-white/[0.015] border border-dashed border-white/10 space-y-2 text-xs text-white/45">
                  <Users size={26} className="mx-auto text-white/25" />
                  <p>No students have started or submitted attempts for this examination yet.</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                  {/* Left: Attempts List */}
                  <div className="lg:col-span-4 space-y-2 max-h-[520px] overflow-y-auto pr-1">
                    {attempts.map((att) => {
                      const isSel = att.id === selectedAttemptId;
                      const badgeCls =
                        att.resultsReleased
                          ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                          : att.status === "Pending Evaluation"
                            ? "bg-amber-500/15 text-amber-300 border-amber-500/30"
                            : "bg-indigo-500/15 text-indigo-300 border-indigo-500/30";
                      return (
                        <button
                          key={att.id}
                          type="button"
                          onClick={() => setSelectedAttemptId(att.id)}
                          className={`w-full text-left p-3.5 rounded-2xl border transition-all cursor-pointer space-y-1.5 ${
                            isSel
                              ? "bg-indigo-500/10 border-indigo-500/45"
                              : "bg-white/[0.02] border-white/[0.06] hover:border-white/20"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span dir="auto" className="text-xs font-bold text-white truncate">
                              {att.studentName}
                            </span>
                            <span className={`px-2 py-0.5 rounded-full text-[9px] font-mono font-bold border shrink-0 ${badgeCls}`}>
                              {att.resultsReleased ? "Graded" : att.status}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-white/50">
                            <span>Attempt #{att.attemptNumber}{att.isLate ? " · Late" : ""}{att.autoSubmitted ? " · Auto" : ""}</span>
                            {att.status !== "In Progress" && (
                              <span className="text-white font-bold">
                                {att.totalScore} / {att.maxPoints}
                              </span>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {/* Right: Attempt Inspector & Grading */}
                  <div className="lg:col-span-8 p-5 rounded-2xl bg-white/[0.02] border border-white/[0.06] space-y-4">
                    {detailLoading ? (
                      <div className="py-16 flex flex-col items-center justify-center gap-2 text-xs font-mono text-white/45">
                        <RefreshCw size={20} className="animate-spin text-indigo-400" />
                        <span>Loading attempt answers...</span>
                      </div>
                    ) : !attemptDetail ? (
                      <div className="py-16 text-center text-xs text-white/45">
                        Select a student attempt to inspect answers and record manual grades.
                      </div>
                    ) : (
                      <div className="space-y-4">
                        <div className="pb-3 border-b border-white/[0.06] flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <h4 dir="auto" className="text-sm font-bold text-white">
                              {attemptDetail.studentName} — Attempt #{attemptDetail.attemptNumber}
                            </h4>
                            <p className="text-[11px] font-mono text-white/45">
                              {attemptDetail.studentEmail}
                              {attemptDetail.submittedAt
                                ? ` · Submitted ${String(attemptDetail.submittedAt).slice(0, 16).replace("T", " ")}`
                                : " · In Progress"}
                            </p>
                          </div>
                          <div className="flex items-center gap-2 text-xs font-mono">
                            <span className="px-2.5 py-1 rounded-xl bg-black/40 border border-white/10 text-white">
                              Auto: <strong className="text-indigo-300">{attemptDetail.autoScore}</strong>
                            </span>
                            <span className="px-2.5 py-1 rounded-xl bg-black/40 border border-white/10 text-white">
                              Manual: <strong className="text-amber-300">{attemptDetail.manualScore}</strong>
                            </span>
                            <span className="px-2.5 py-1 rounded-xl bg-black/40 border border-white/10 text-white">
                              Total: <strong className="text-emerald-300">{attemptDetail.totalScore} / {attemptDetail.maxPoints}</strong>
                            </span>
                          </div>
                        </div>

                        {saveError && (
                          <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/25 text-rose-300 text-xs flex items-center gap-2">
                            <AlertCircle size={14} className="shrink-0" />
                            <span>{saveError}</span>
                          </div>
                        )}
                        {saveSuccess && (
                          <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-emerald-300 text-xs flex items-center gap-2">
                            <CheckCircle2 size={14} className="shrink-0" />
                            <span>{saveSuccess}</span>
                          </div>
                        )}

                        {attemptDetail.status === "In Progress" ? (
                          <div className="p-6 rounded-2xl bg-black/30 border border-white/10 text-center space-y-2 text-xs text-white/60">
                            <Clock size={22} className="mx-auto text-indigo-400" />
                            <p>This attempt is still in progress. Grading is enabled once the student submits or the timer expires.</p>
                          </div>
                        ) : (
                          <>
                            <div className="space-y-3 max-h-[360px] overflow-y-auto pr-1">
                              {(attemptDetail.items || []).map((item: any, idx: number) => {
                                const ans = item.answer || {};
                                const isManual = Boolean(ans.requiresManualGrading);
                                return (
                                  <div
                                    key={item.questionId}
                                    className="p-4 rounded-2xl bg-black/35 border border-white/[0.07] space-y-3"
                                  >
                                    <div className="flex flex-wrap items-start justify-between gap-2">
                                      <div className="space-y-1 flex-1 min-w-0">
                                        <div className="flex items-center gap-2 text-[10px] font-mono text-white/50">
                                          <span>Q{idx + 1} · {item.questionType.replace("_", " ")}</span>
                                          {ans.isAutoGraded && ans.isCorrect !== null && (
                                            <span
                                              className={`px-2 py-0.5 rounded-full font-bold ${
                                                ans.isCorrect
                                                  ? "bg-emerald-500/15 text-emerald-300"
                                                  : "bg-rose-500/15 text-rose-300"
                                              }`}
                                            >
                                              {ans.isCorrect ? "Correct" : "Incorrect"}
                                            </span>
                                          )}
                                          {isManual && (
                                            <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 font-bold">
                                              {ans.isManuallyGraded ? "Manually Graded" : "Needs Manual Grading"}
                                            </span>
                                          )}
                                        </div>
                                        <p dir="auto" className="text-xs font-bold text-white leading-relaxed">
                                          {item.prompt}
                                        </p>
                                      </div>

                                      {/* Score Input (Matching AssignmentSubmissionsModal compact no-number-spinner style) */}
                                      <div className="relative w-28 shrink-0">
                                        <input
                                          type="number"
                                          inputMode="decimal"
                                          min={0}
                                          max={item.points}
                                          step="any"
                                          placeholder="0"
                                          value={qScores[item.questionId] ?? ""}
                                          onChange={(e) =>
                                            setQScores((prev) => ({
                                              ...prev,
                                              [item.questionId]: e.target.value,
                                            }))
                                          }
                                          className="no-number-spinner w-full h-9 bg-[#07080d] border border-white/15 rounded-xl pl-2.5 pr-11 text-xs text-white font-mono font-bold focus:outline-none focus:border-indigo-500"
                                        />
                                        <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] font-mono text-white/40 pointer-events-none">
                                          / {item.points}
                                        </span>
                                      </div>
                                    </div>

                                    {/* Student Response Rendering */}
                                    {(item.questionType === "multiple_choice" ||
                                      item.questionType === "multiple_select") && (
                                      <div className="space-y-1.5 text-xs">
                                        {(item.options || []).map((opt: any) => {
                                          const picked = (ans.selectedOptionIds || []).includes(opt.id);
                                          return (
                                            <div
                                              key={opt.id}
                                              className={`px-3 py-2 rounded-xl border flex items-center justify-between gap-2 ${
                                                picked && opt.isCorrect
                                                  ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-200"
                                                  : picked && !opt.isCorrect
                                                    ? "bg-rose-500/15 border-rose-500/40 text-rose-200"
                                                    : opt.isCorrect
                                                      ? "bg-emerald-500/5 border-emerald-500/25 text-emerald-300/80"
                                                      : "bg-white/[0.02] border-white/[0.05] text-white/60"
                                              }`}
                                            >
                                              <span dir="auto">{opt.optionText}</span>
                                              <div className="flex items-center gap-1.5 text-[10px] font-mono shrink-0">
                                                {picked && <span className="text-white/80">[Selected]</span>}
                                                {opt.isCorrect && <CheckCircle2 size={12} className="text-emerald-400" />}
                                                {picked && !opt.isCorrect && <XCircle size={12} className="text-rose-400" />}
                                              </div>
                                            </div>
                                          );
                                        })}
                                      </div>
                                    )}

                                    {item.questionType === "true_false" && (
                                      <div className="flex flex-wrap items-center gap-3 text-xs font-mono">
                                        <span className="text-white/60">
                                          Student Answer:{" "}
                                          <strong className="text-white">
                                            {ans.booleanAnswer === null || ans.booleanAnswer === undefined
                                              ? "No answer"
                                              : ans.booleanAnswer
                                                ? "True"
                                                : "False"}
                                          </strong>
                                        </span>
                                        <span className="text-emerald-300">
                                          Correct Key: <strong>{item.correctBoolean ? "True" : "False"}</strong>
                                        </span>
                                      </div>
                                    )}

                                    {(item.questionType === "short_answer" ||
                                      item.questionType === "descriptive") && (
                                      <div className="space-y-2">
                                        <div className="p-3 rounded-xl bg-white/[0.03] border border-white/10 text-xs text-white/85 whitespace-pre-wrap" dir="auto">
                                          {ans.textAnswer ? ans.textAnswer : <span className="text-white/35 italic">No response submitted.</span>}
                                        </div>
                                        {item.gradingRubric && (
                                          <div className="text-[11px] text-white/50" dir="auto">
                                            <strong className="text-white/65">Rubric:</strong> {item.gradingRubric}
                                          </div>
                                        )}
                                        {Array.isArray(item.acceptedAnswers) && item.acceptedAnswers.length > 0 && (
                                          <div className="text-[11px] font-mono text-emerald-300/80">
                                            Accepted: {item.acceptedAnswers.join(" | ")}
                                          </div>
                                        )}
                                      </div>
                                    )}

                                    <input
                                      type="text"
                                      dir="auto"
                                      value={qFeedbacks[item.questionId] ?? ""}
                                      onChange={(e) =>
                                        setQFeedbacks((prev) => ({
                                          ...prev,
                                          [item.questionId]: e.target.value,
                                        }))
                                      }
                                      placeholder="Optional question feedback..."
                                      className="w-full h-8 bg-[#07080d] border border-white/10 rounded-lg px-3 text-[11px] text-white placeholder-white/25 focus:outline-none focus:border-indigo-500"
                                    />
                                  </div>
                                );
                              })}
                            </div>

                            {/* Compact Evaluation & Grading Card matching AssignmentSubmissionsModal */}
                            <div className="p-4 rounded-2xl bg-black/30 border border-white/[0.08] space-y-3">
                              <div className="flex items-center justify-between">
                                <h5 className="text-[11px] font-bold uppercase tracking-wider text-white/70 flex items-center gap-1.5">
                                  <Award size={13} className="text-emerald-400" />
                                  <span>Overall Evaluation &amp; Result Publication</span>
                                </h5>
                                <span className="text-[10px] font-mono text-white/45">
                                  {attemptDetail.resultsReleased ? "Published to Student" : "Hidden Until Published"}
                                </span>
                              </div>

                              <textarea
                                rows={2}
                                dir="auto"
                                value={teacherFeedback}
                                onChange={(e) => setTeacherFeedback(e.target.value)}
                                placeholder="Overall instructor feedback for this student attempt..."
                                className="w-full bg-[#07080d] border border-white/10 rounded-xl px-3 py-2 text-xs text-white placeholder-white/25 focus:outline-none focus:border-indigo-500 resize-none"
                              />

                              <div className="flex flex-wrap items-center justify-end gap-2">
                                <button
                                  type="button"
                                  disabled={isSaving}
                                  onClick={() => handleSaveGrades(false)}
                                  className="px-4 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-xs font-bold text-white cursor-pointer"
                                >
                                  {isSaving ? "Saving..." : "Save Draft Grades"}
                                </button>
                                <button
                                  type="button"
                                  disabled={isSaving}
                                  onClick={() => handleSaveGrades(true)}
                                  className="px-4 py-2 rounded-xl bg-indigo-500 hover:bg-indigo-400 text-xs font-bold text-white flex items-center gap-1.5 shadow-lg shadow-indigo-500/20 cursor-pointer"
                                >
                                  <CheckCircle2 size={14} />
                                  <span>{isSaving ? "Saving..." : "Save & Publish Student Result"}</span>
                                </button>
                              </div>
                            </div>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <>
      {typeof document !== "undefined" ? createPortal(modal, document.body) : null}
      <UnsavedChangesDialog
        isOpen={showDiscardConfirm}
        onKeepEditing={cancelDiscard}
        onDiscard={confirmDiscard}
      />
    </>
  );
}
