import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Award,
  CheckCircle2,
  ClipboardList,
  Clock,
  FileText,
  History,
  Lock,
  RefreshCw,
  Send,
  X,
  XCircle,
} from "lucide-react";
import { studentApi } from "../../lib/api";
import { formatLocalDate } from "../../lib/dateTimeUtils";
import { createSafeBackdropProps, useGlobalModalEscape } from "../common/modalDismiss";

interface StudentExamWorkspaceProps {
  exams: any[];
  isLoading: boolean;
  onReloadExams: () => Promise<void>;
  showCustomToast: (msg: string, type?: "success" | "warning") => void;
}

const ACTIVE_ATTEMPT_STORAGE_KEY = "roozzero_active_exam_attempt";

type LocalAnswerMap = Record<
  string,
  {
    selectedOptionIds?: string[];
    booleanAnswer?: boolean | null;
    textAnswer?: string;
  }
>;

function formatTimer(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return hrs > 0 ? `${pad(hrs)}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}

function isQuestionAnswered(question: any, ans: LocalAnswerMap[string] | undefined): boolean {
  if (!ans) return false;
  if (question.questionType === "multiple_choice" || question.questionType === "multiple_select") {
    return Array.isArray(ans.selectedOptionIds) && ans.selectedOptionIds.length > 0;
  }
  if (question.questionType === "true_false") {
    return ans.booleanAnswer === true || ans.booleanAnswer === false;
  }
  return Boolean(ans.textAnswer && ans.textAnswer.trim().length > 0);
}

export default function StudentExamWorkspace({
  exams,
  isLoading,
  onReloadExams,
  showCustomToast,
}: StudentExamWorkspaceProps) {
  const [courseFilter, setCourseFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");

  // Pre-exam detail modal state
  const [selectedExamId, setSelectedExamId] = useState<string | null>(null);
  const detailBackdropRef = useRef(false);
  const submitConfirmBackdropRef = useRef(false);
  const reviewBackdropRef = useRef(false);
  const [examDetail, setExamDetail] = useState<any | null>(null);
  const [isLoadingDetail, setIsLoadingDetail] = useState(false);
  const [isStartingAttempt, setIsStartingAttempt] = useState(false);

  // Active exam-taking workspace state
  const [activeSession, setActiveSession] = useState<{
    exam: any;
    attempt: any;
    questions: any[];
  } | null>(null);
  const [answers, setAnswers] = useState<LocalAnswerMap>({});
  const [currentIdx, setCurrentIdx] = useState(0);
  const [furthestIdx, setFurthestIdx] = useState(0);
  const [saveStatus, setSaveStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const [showSubmitConfirm, setShowSubmitConfirm] = useState(false);
  const [isSubmittingAttempt, setIsSubmittingAttempt] = useState(false);
  const serverOffsetMsRef = useRef<number>(0);
  const autoSubmitTriggeredRef = useRef<boolean>(false);
  const textDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const restoredAttemptRef = useRef<boolean>(false);

  // Attempt Result & Review Modal state
  const [reviewDetail, setReviewDetail] = useState<any | null>(null);
  const [isLoadingReview, setIsLoadingReview] = useState(false);

  useGlobalModalEscape(
    Boolean(selectedExamId),
    () => {
      setSelectedExamId(null);
      setExamDetail(null);
    }
  );
  useGlobalModalEscape(
    Boolean(showSubmitConfirm),
    () => setShowSubmitConfirm(false),
    isSubmittingAttempt
  );
  useGlobalModalEscape(
    Boolean(reviewDetail || isLoadingReview),
    () => setReviewDetail(null),
    isLoadingReview
  );

  const courseOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const ex of exams || []) {
      if (ex.courseId && ex.courseTitle) {
        map.set(String(ex.courseId), String(ex.courseTitle));
      }
    }
    return Array.from(map.entries()).map(([id, title]) => ({ id, title }));
  }, [exams]);

  const filteredExams = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return (exams || []).filter((ex) => {
      if (courseFilter !== "all" && String(ex.courseId) !== String(courseFilter)) return false;
      if (statusFilter !== "all") {
        if (statusFilter === "open" && ex.availability !== "open" && ex.availability !== "in_progress") return false;
        if (statusFilter === "pending" && ex.submission?.status !== "Pending Evaluation") return false;
        if (statusFilter === "graded" && !ex.submission?.resultsReleased) return false;
      }
      if (q) {
        const hit =
          String(ex.title || "").toLowerCase().includes(q) ||
          String(ex.courseTitle || "").toLowerCase().includes(q) ||
          String(ex.examType || "").toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [exams, courseFilter, statusFilter, searchQuery]);

  const openExamDetails = async (examId: string) => {
    setSelectedExamId(examId);
    setIsLoadingDetail(true);
    try {
      const res = await studentApi.getExamDetail(examId);
      if (res.success && res.data) {
        setExamDetail(res.data);
      }
    } catch (err: any) {
      showCustomToast(err?.message || "Failed to load exam details.", "warning");
      setSelectedExamId(null);
    } finally {
      setIsLoadingDetail(false);
    }
  };

  const hydrateAttemptWorkspace = (data: { attempt: any; exam: any }) => {
    const { attempt, exam } = data;
    const items = Array.isArray(attempt?.items) ? attempt.items : [];
    const questions =
      items.length > 0
        ? items.map((it: any) => ({
            id: it.questionId,
            questionType: it.questionType,
            prompt: it.prompt,
            points: it.points,
            isRequired: it.isRequired,
            options: it.options || [],
          }))
        : exam.questions || [];

    const initialAnswers: LocalAnswerMap = {};
    for (const it of items) {
      if (it.answer) {
        initialAnswers[it.questionId] = {
          selectedOptionIds: it.answer.selectedOptionIds || [],
          booleanAnswer: it.answer.booleanAnswer ?? null,
          textAnswer: it.answer.textAnswer || "",
        };
      }
    }

    const serverNowMs = attempt.serverNow ? new Date(attempt.serverNow).getTime() : Date.now();
    serverOffsetMsRef.current = serverNowMs - Date.now();
    autoSubmitTriggeredRef.current = false;

    const startIdx = Math.max(
      0,
      Math.min(Math.max(0, questions.length - 1), Number(attempt.currentQuestionIndex || 0))
    );

    setAnswers(initialAnswers);
    setCurrentIdx(startIdx);
    setFurthestIdx(startIdx);
    setSaveStatus("idle");
    setShowSubmitConfirm(false);
    setSelectedExamId(null);
    setActiveSession({ exam, attempt, questions });

    try {
      sessionStorage.setItem(
        ACTIVE_ATTEMPT_STORAGE_KEY,
        JSON.stringify({ examId: exam.id, attemptId: attempt.id })
      );
    } catch {
      // ignore storage failure
    }
  };

  // Restore active exam session automatically on page refresh if student was in progress
  useEffect(() => {
    if (restoredAttemptRef.current || activeSession || !exams || exams.length === 0) return;
    let saved: { examId?: string; attemptId?: string } | null = null;
    try {
      const raw = sessionStorage.getItem(ACTIVE_ATTEMPT_STORAGE_KEY);
      if (raw) saved = JSON.parse(raw);
    } catch {
      saved = null;
    }
    if (!saved?.examId) return;
    const match = exams.find(
      (e) => String(e.id) === String(saved!.examId) && e.availability === "in_progress" && e.activeAttemptId
    );
    if (!match) {
      try {
        sessionStorage.removeItem(ACTIVE_ATTEMPT_STORAGE_KEY);
      } catch {}
      return;
    }
    restoredAttemptRef.current = true;
    studentApi
      .startExamAttempt(match.id)
      .then((res) => {
        if (res.success && res.data?.attempt && res.data?.exam) {
          hydrateAttemptWorkspace(res.data);
          showCustomToast("Your active examination session was restored.", "success");
        }
      })
      .catch(() => {});
  }, [exams, activeSession]);

  const handleStartOrResume = async (examId: string) => {
    if (isStartingAttempt) return;
    setIsStartingAttempt(true);
    try {
      const res = await studentApi.startExamAttempt(examId);
      if (res.success && res.data?.attempt && res.data?.exam) {
        hydrateAttemptWorkspace(res.data);
      } else {
        showCustomToast((res as any).error?.message || "Could not start examination.", "warning");
      }
    } catch (err: any) {
      showCustomToast(err?.message || "Could not start examination.", "warning");
      await onReloadExams();
    } finally {
      setIsStartingAttempt(false);
    }
  };

  const persistSingleAnswer = async (
    questionId: string,
    val: LocalAnswerMap[string],
    navIndex?: number
  ) => {
    if (!activeSession) return;
    setSaveStatus("saving");
    try {
      await studentApi.saveExamAnswer(activeSession.exam.id, activeSession.attempt.id, {
        questionId,
        selectedOptionIds: val.selectedOptionIds,
        booleanAnswer: val.booleanAnswer,
        textAnswer: val.textAnswer,
        currentQuestionIndex: navIndex ?? currentIdx,
      });
      setSaveStatus("saved");
    } catch (err: any) {
      if (err?.code === "ATTEMPT_EXPIRED") {
        setSaveStatus("error");
        showCustomToast("Exam timer expired. Your saved answers were automatically submitted.", "warning");
        clearSessionAndShowResult(activeSession.exam.id, activeSession.attempt.id);
      } else {
        setSaveStatus("error");
      }
    }
  };

  const clearSessionAndShowResult = async (examId: string, attemptId: string) => {
    try {
      sessionStorage.removeItem(ACTIVE_ATTEMPT_STORAGE_KEY);
    } catch {}
    setActiveSession(null);
    setShowSubmitConfirm(false);
    setSecondsLeft(null);
    await onReloadExams();
    await openReviewAttempt(examId, attemptId);
  };

  const handleFinalizeSubmit = async (autoSubmitted = false) => {
    if (!activeSession || isSubmittingAttempt) return;
    if (textDebounceRef.current) {
      clearTimeout(textDebounceRef.current);
      textDebounceRef.current = null;
    }
    setIsSubmittingAttempt(true);
    try {
      const res = await studentApi.submitExamAttempt(
        activeSession.exam.id,
        activeSession.attempt.id,
        {
          answers,
          autoSubmitted,
        }
      );
      if (res.success) {
        showCustomToast(res.message || "Examination submitted successfully.", "success");
        await clearSessionAndShowResult(activeSession.exam.id, activeSession.attempt.id);
      } else {
        showCustomToast((res as any).error?.message || "Failed to submit examination.", "warning");
      }
    } catch (err: any) {
      showCustomToast(err?.message || "Failed to submit examination.", "warning");
    } finally {
      setIsSubmittingAttempt(false);
    }
  };

  // Live server-synced countdown timer
  useEffect(() => {
    if (!activeSession?.attempt?.expiresAt) {
      setSecondsLeft(null);
      return;
    }
    const expiresMs = new Date(activeSession.attempt.expiresAt).getTime();
    if (isNaN(expiresMs)) return;

    const tick = () => {
      const syncedNow = Date.now() + serverOffsetMsRef.current;
      const rem = Math.max(0, Math.floor((expiresMs - syncedNow) / 1000));
      setSecondsLeft(rem);
      if (rem <= 0 && !autoSubmitTriggeredRef.current) {
        autoSubmitTriggeredRef.current = true;
        handleFinalizeSubmit(true);
      }
    };

    tick();
    const interval = setInterval(tick, 500);
    return () => clearInterval(interval);
  }, [activeSession?.attempt?.id, activeSession?.attempt?.expiresAt]);

  const openReviewAttempt = async (examId: string, attemptId: string) => {
    setIsLoadingReview(true);
    try {
      const res = await studentApi.getExamAttempt(examId, attemptId);
      if (res.success && res.data) {
        setReviewDetail(res.data);
      }
    } catch (err: any) {
      showCustomToast(err?.message || "Failed to load exam attempt details.", "warning");
    } finally {
      setIsLoadingReview(false);
    }
  };

  const navigateToQuestion = (targetIdx: number) => {
    if (!activeSession) return;
    const { exam, questions } = activeSession;
    if (targetIdx < 0 || targetIdx >= questions.length) return;
    if (!exam.allowBackNavigation && targetIdx < furthestIdx) {
      showCustomToast("Returning to previous questions is disabled for this examination.", "warning");
      return;
    }
    const curQ = questions[currentIdx];
    const nextFurthest = Math.max(furthestIdx, targetIdx);
    setFurthestIdx(nextFurthest);
    setCurrentIdx(targetIdx);
    if (curQ) {
      persistSingleAnswer(curQ.id, answers[curQ.id] || {}, targetIdx);
    }
  };

  const getAvailabilityBadge = (ex: any) => {
    if (ex.availability === "in_progress") {
      return (
        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/15 text-amber-300 border border-amber-500/30">
          In Progress
        </span>
      );
    }
    if (ex.submission?.resultsReleased) {
      return ex.submission.passed ? (
        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
          Passed
        </span>
      ) : (
        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-rose-500/15 text-rose-300 border border-rose-500/30">
          Not Passed
        </span>
      );
    }
    if (ex.submission?.status === "Pending Evaluation") {
      return (
        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">
          Waiting for Teacher Evaluation
        </span>
      );
    }
    if (ex.availability === "upcoming") {
      return (
        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-sky-500/15 text-sky-300 border border-sky-500/30">
          Upcoming
        </span>
      );
    }
    if (ex.availability === "closed") {
      return (
        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-white/10 text-white/55 border border-white/15">
          Closed
        </span>
      );
    }
    if (ex.availability === "limit_reached") {
      return (
        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-white/10 text-white/55 border border-white/15">
          Completed
        </span>
      );
    }
    return (
      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/10 text-emerald-300 border border-emerald-500/25">
        Available
      </span>
    );
  };

  return (
    <div className="space-y-6 animate-fade-in text-left">
      {/* Header (Refresh button deliberately omitted as requested) */}
      <div className="border-b border-white/[0.05] pb-4 space-y-1">
        <span className="text-[10px] text-indigo-400 font-bold uppercase tracking-wider block font-mono">
          Academic Assessments
        </span>
        <h2 className="font-sans text-xl sm:text-2xl font-black text-white tracking-tight flex items-center gap-2">
          <ClipboardList className="text-indigo-400" size={24} />
          <span>Examinations &amp; Tests</span>
        </h2>
        <p className="text-xs text-white/45 max-w-2xl leading-relaxed">
          View published course exams, check availability and attempt limits, take timed tests, and review graded results with instructor feedback.
        </p>
      </div>

      {/* Filters */}
      {exams.length > 0 && (
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search exams by title or course..."
            className="flex-1 max-w-xs h-9 bg-white/[0.03] border border-white/10 rounded-xl px-3.5 text-xs text-white placeholder-white/35 focus:outline-none focus:border-indigo-500"
          />
          {courseOptions.length > 1 && (
            <select
              value={courseFilter}
              onChange={(e) => setCourseFilter(e.target.value)}
              className="h-9 bg-[#0d0e14] border border-white/10 rounded-xl px-3 text-xs text-white focus:outline-none focus:border-indigo-500 cursor-pointer"
            >
              <option value="all">All Enrolled Courses</option>
              {courseOptions.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </select>
          )}
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-9 bg-[#0d0e14] border border-white/10 rounded-xl px-3 text-xs text-white focus:outline-none focus:border-indigo-500 cursor-pointer"
          >
            <option value="all">All Statuses</option>
            <option value="open">Available / In Progress</option>
            <option value="pending">Waiting for Teacher Evaluation</option>
            <option value="graded">Graded Results</option>
          </select>
        </div>
      )}

      {/* Exams Listing */}
      {isLoading ? (
        <div className="py-20 text-center flex flex-col items-center justify-center space-y-3">
          <RefreshCw className="animate-spin text-indigo-400" size={24} />
          <p className="text-xs text-white/45">Loading your examination schedule...</p>
        </div>
      ) : filteredExams.length === 0 ? (
        <div className="py-20 text-center border border-dashed border-white/10 rounded-3xl bg-white/[0.01] space-y-3">
          <div className="h-12 w-12 rounded-full bg-white/[0.03] border border-white/10 flex items-center justify-center mx-auto text-white/30">
            <ClipboardList size={22} />
          </div>
          <h4 className="text-sm font-bold text-white">No Examinations Found</h4>
          <p className="text-xs text-white/40 max-w-sm mx-auto">
            {exams.length === 0
              ? "When instructors publish exams for your enrolled courses, they will appear here."
              : "No examinations match your current search or filter."}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredExams.map((exam) => {
            const sub = exam.submission;
            const released = Boolean(sub?.resultsReleased);
            const hasActive = exam.availability === "in_progress" && exam.activeAttemptId;
            return (
              <div
                key={exam.id}
                className="bg-[#08080c] border border-white/[0.06] hover:border-indigo-500/30 rounded-3xl p-5 transition-all flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold bg-indigo-500/10 text-indigo-300 border border-indigo-500/20 truncate max-w-[170px]">
                      {exam.courseTitle || "Course"}
                    </span>
                    {getAvailabilityBadge(exam)}
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center gap-2 text-[10px] font-mono text-white/45">
                      <span>{exam.examType || "Quiz"}</span>
                      <span>·</span>
                      <span>{exam.questionsCount ?? 0} questions</span>
                    </div>
                    <h3 dir="auto" className="font-sans text-sm font-bold text-white leading-snug">
                      {exam.title}
                    </h3>
                    {exam.description && (
                      <p dir="auto" className="text-xs text-white/45 line-clamp-2 leading-relaxed">
                        {exam.description}
                      </p>
                    )}
                  </div>

                  <div className="pt-3 border-t border-white/[0.05] grid grid-cols-2 gap-2.5 text-[11px] font-mono">
                    <div className="p-2 rounded-xl bg-white/[0.02]">
                      <span className="text-[9px] text-white/35 block">Duration</span>
                      <span className="text-white font-bold">{exam.durationMinutes || 60} mins</span>
                    </div>
                    <div className="p-2 rounded-xl bg-white/[0.02]">
                      <span className="text-[9px] text-white/35 block">Pass / Total</span>
                      <span className="text-white font-bold">
                        {exam.passingScore ?? 60} / {exam.maxPoints ?? 100}
                      </span>
                    </div>
                    <div className="p-2 rounded-xl bg-white/[0.02]">
                      <span className="text-[9px] text-white/35 block">Attempts</span>
                      <span className="text-indigo-300 font-bold">
                        {exam.usedAttempts ?? 0} / {exam.maxAttempts ?? 1}
                      </span>
                    </div>
                    <div className="p-2 rounded-xl bg-white/[0.02]">
                      <span className="text-[9px] text-white/35 block">Window / Due</span>
                      <span className="text-white/80 font-bold truncate block" dir="ltr">
                        {exam.endAt
                          ? formatLocalDate(exam.endAt)
                          : exam.dueDate || "Flexible"}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Card Footer */}
                <div className="pt-3 border-t border-white/[0.05] space-y-2.5">
                  {released ? (
                    <div className="flex items-center justify-between text-xs">
                      <div>
                        <span className="text-[10px] text-white/40 block font-mono">Published Score</span>
                        <span
                          className={`text-sm font-black font-mono ${
                            sub.passed ? "text-emerald-400" : "text-amber-400"
                          }`}
                        >
                          {sub.score} / {exam.maxPoints || 100}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => openExamDetails(exam.id)}
                        className="px-3 py-1.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-xs font-bold text-white cursor-pointer"
                      >
                        Details &amp; Results
                      </button>
                    </div>
                  ) : sub?.status === "Pending Evaluation" ? (
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[11px] text-indigo-300 font-semibold">
                        Waiting for Teacher Evaluation
                      </span>
                      <button
                        type="button"
                        onClick={() => openExamDetails(exam.id)}
                        className="px-3 py-1.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-xs font-bold text-white cursor-pointer"
                      >
                        View Status
                      </button>
                    </div>
                  ) : null}

                  <button
                    type="button"
                    onClick={() =>
                      hasActive ? handleStartOrResume(exam.id) : openExamDetails(exam.id)
                    }
                    className={`w-full py-2.5 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                      hasActive
                        ? "bg-amber-500 hover:bg-amber-400 text-black"
                        : exam.availability === "open"
                          ? "bg-indigo-600 hover:bg-indigo-500 text-white shadow-md shadow-indigo-600/20"
                          : "bg-white/[0.05] hover:bg-white/[0.1] text-white/85 border border-white/10"
                    }`}
                  >
                    <span>
                      {hasActive
                        ? "Resume Active Exam"
                        : exam.availability === "open"
                          ? "View Details & Start Exam"
                          : "View Exam Details"}
                    </span>
                    <ArrowRight size={13} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* PRE-EXAM DETAIL & HISTORY MODAL */}
      {selectedExamId &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            {...createSafeBackdropProps(() => {
              setSelectedExamId(null);
              setExamDetail(null);
            }, detailBackdropRef)}
            className="fixed inset-0 z-[85] flex items-center justify-center p-4 bg-black/85 backdrop-blur-sm"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-2xl max-h-[90vh] bg-[#090a0e] border border-white/10 rounded-3xl shadow-2xl flex flex-col overflow-hidden text-left font-sans"
            >
              <div className="px-6 py-4 border-b border-white/[0.08] flex items-center justify-between">
                <div className="min-w-0">
                  <span className="text-[10px] font-mono uppercase text-indigo-400 font-bold block">
                    {examDetail?.courseTitle || "Examination"}
                  </span>
                  <h3 dir="auto" className="text-base font-extrabold text-white truncate">
                    {examDetail?.title || "Loading Exam..."}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedExamId(null);
                    setExamDetail(null);
                  }}
                  className="p-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] text-white/60 hover:text-white cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-6 space-y-5">
                {isLoadingDetail || !examDetail ? (
                  <div className="py-12 flex flex-col items-center justify-center gap-2 text-xs text-white/50">
                    <RefreshCw size={20} className="animate-spin text-indigo-400" />
                    <span>Loading exam details...</span>
                  </div>
                ) : (
                  <>
                    {/* Summary Grid */}
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                      <div className="p-3 rounded-xl bg-white/[0.02] border border-white/[0.06]">
                        <span className="text-[10px] text-white/40 block font-mono">Exam Type</span>
                        <strong className="text-white">{examDetail.examType || "Quiz"}</strong>
                      </div>
                      <div className="p-3 rounded-xl bg-white/[0.02] border border-white/[0.06]">
                        <span className="text-[10px] text-white/40 block font-mono">Duration</span>
                        <strong className="text-white">{examDetail.durationMinutes} mins</strong>
                      </div>
                      <div className="p-3 rounded-xl bg-white/[0.02] border border-white/[0.06]">
                        <span className="text-[10px] text-white/40 block font-mono">Questions</span>
                        <strong className="text-white">{examDetail.questionsCount} questions</strong>
                      </div>
                      <div className="p-3 rounded-xl bg-white/[0.02] border border-white/[0.06]">
                        <span className="text-[10px] text-white/40 block font-mono">Total / Pass</span>
                        <strong className="text-emerald-300">
                          {examDetail.passingScore} / {examDetail.maxPoints} pts
                        </strong>
                      </div>
                      <div className="p-3 rounded-xl bg-white/[0.02] border border-white/[0.06]">
                        <span className="text-[10px] text-white/40 block font-mono">Attempts Used</span>
                        <strong className="text-indigo-300">
                          {examDetail.usedAttempts} / {examDetail.maxAttempts}
                        </strong>
                      </div>
                      <div className="p-3 rounded-xl bg-white/[0.02] border border-white/[0.06]">
                        <span className="text-[10px] text-white/40 block font-mono">Navigation</span>
                        <strong className="text-white">
                          {examDetail.allowBackNavigation ? "Free Navigation" : "Forward Only"}
                        </strong>
                      </div>
                    </div>

                    {(examDetail.startAt || examDetail.endAt || examDetail.dueDate) && (
                      <div className="p-3.5 rounded-2xl bg-white/[0.02] border border-white/[0.06] flex flex-wrap gap-4 text-xs text-white/75 font-mono">
                        {examDetail.startAt && (
                          <span>Opens: {new Date(examDetail.startAt).toLocaleString()}</span>
                        )}
                        {examDetail.endAt && (
                          <span>Closes: {new Date(examDetail.endAt).toLocaleString()}</span>
                        )}
                        {!examDetail.endAt && examDetail.dueDate && (
                          <span>Due Date: {examDetail.dueDate}</span>
                        )}
                      </div>
                    )}

                    {examDetail.description && (
                      <div className="space-y-1">
                        <span className="text-[10px] font-mono uppercase text-white/45 font-bold block">
                          Description
                        </span>
                        <p dir="auto" className="text-xs text-white/80 leading-relaxed whitespace-pre-wrap">
                          {examDetail.description}
                        </p>
                      </div>
                    )}

                    {examDetail.instructions && (
                      <div className="p-4 rounded-2xl bg-indigo-500/10 border border-indigo-500/25 space-y-1.5">
                        <span className="text-[10px] font-mono uppercase text-indigo-300 font-bold block">
                          Exam Instructions
                        </span>
                        <p dir="auto" className="text-xs text-white/85 leading-relaxed whitespace-pre-wrap">
                          {examDetail.instructions}
                        </p>
                      </div>
                    )}

                    {/* Student Attempt History */}
                    {Array.isArray(examDetail.attempts) && examDetail.attempts.length > 0 && (
                      <div className="space-y-2.5">
                        <h4 className="text-xs font-bold uppercase tracking-wider text-white/60 flex items-center gap-1.5">
                          <History size={13} className="text-indigo-400" />
                          <span>Your Attempt History</span>
                        </h4>
                        <div className="space-y-2">
                          {examDetail.attempts.map((att: any) => (
                            <div
                              key={att.id}
                              className="p-3.5 rounded-2xl bg-black/35 border border-white/[0.07] flex flex-wrap items-center justify-between gap-3 text-xs"
                            >
                              <div className="space-y-0.5">
                                <div className="flex items-center gap-2 font-bold text-white">
                                  <span>Attempt #{att.attemptNumber}</span>
                                  <span
                                    className={`px-2 py-0.5 rounded-full text-[10px] font-mono ${
                                      att.resultsReleased
                                        ? att.passed
                                          ? "bg-emerald-500/15 text-emerald-300"
                                          : "bg-rose-500/15 text-rose-300"
                                        : att.status === "In Progress"
                                          ? "bg-amber-500/15 text-amber-300"
                                          : "bg-indigo-500/15 text-indigo-300"
                                    }`}
                                  >
                                    {att.resultsReleased
                                      ? att.passed
                                        ? "Passed"
                                        : "Not Passed"
                                      : att.status}
                                  </span>
                                </div>
                                <span className="text-[11px] font-mono text-white/45 block">
                                  {att.submittedAt
                                    ? `Submitted: ${new Date(att.submittedAt).toLocaleString()}`
                                    : att.startedAt
                                      ? `Started: ${new Date(att.startedAt).toLocaleString()}`
                                      : ""}
                                </span>
                              </div>

                              <div className="flex items-center gap-3">
                                {att.resultsReleased ? (
                                  <span className="font-mono font-extrabold text-white">
                                    {att.score} / {att.maxPoints}
                                  </span>
                                ) : att.status === "Pending Evaluation" ? (
                                  <span className="text-[11px] text-indigo-300">
                                    Waiting for Teacher Evaluation
                                  </span>
                                ) : null}

                                {att.status !== "In Progress" && (
                                  <button
                                    type="button"
                                    onClick={() => openReviewAttempt(examDetail.id, att.id)}
                                    className="px-3 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-[11px] font-bold text-white cursor-pointer"
                                  >
                                    Review
                                  </button>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>

              {examDetail && (
                <div className="px-6 py-4 border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-3 bg-white/[0.015]">
                  <div className="text-xs text-white/55">
                    {examDetail.availability === "upcoming" &&
                      "This exam has not opened yet."}
                    {examDetail.availability === "closed" &&
                      "This examination window is closed."}
                    {examDetail.availability === "limit_reached" &&
                      `Maximum attempts (${examDetail.maxAttempts}) completed.`}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedExamId(null);
                        setExamDetail(null);
                      }}
                      className="px-4 py-2 rounded-xl border border-white/10 text-xs font-bold text-white/70 hover:text-white cursor-pointer"
                    >
                      Close
                    </button>
                    {(examDetail.availability === "open" ||
                      examDetail.availability === "in_progress") && (
                      <button
                        type="button"
                        disabled={isStartingAttempt}
                        onClick={() => handleStartOrResume(examDetail.id)}
                        className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-xs font-bold text-white flex items-center gap-1.5 shadow-lg shadow-indigo-600/20 cursor-pointer"
                      >
                        <CheckCircle2 size={14} />
                        <span>
                          {isStartingAttempt
                            ? "Preparing..."
                            : examDetail.availability === "in_progress"
                              ? "Resume Exam"
                              : "Start Exam"}
                        </span>
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>,
          document.body
        )}

      {/* ACTIVE EXAM TAKING WORKSPACE */}
      {activeSession &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            data-student-exam-taking="true"
            className="fixed inset-0 z-[95] bg-[#05060a] flex flex-col text-left font-sans"
          >
            {/* Top Sticky Exam Bar */}
            <div className="px-4 sm:px-8 py-3.5 border-b border-white/[0.08] bg-[#090a10] flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <span className="text-[10px] font-mono uppercase text-indigo-400 font-bold block">
                  {activeSession.exam.courseTitle} · Attempt #{activeSession.attempt.attemptNumber}
                </span>
                <h2 dir="auto" className="text-sm sm:text-base font-extrabold text-white truncate">
                  {activeSession.exam.title}
                </h2>
              </div>

              <div className="flex items-center gap-3 shrink-0">
                <span className="text-[11px] font-mono text-white/50 hidden sm:inline">
                  {saveStatus === "saving"
                    ? "Saving..."
                    : saveStatus === "saved"
                      ? "Answers saved"
                      : saveStatus === "error"
                        ? "Retry pending"
                        : ""}
                </span>

                {secondsLeft !== null && (
                  <div
                    data-exam-timer="true"
                    className={`px-3.5 py-1.5 rounded-xl border font-mono text-sm font-black flex items-center gap-2 ${
                      secondsLeft <= 60
                        ? "bg-rose-500/20 border-rose-500/40 text-rose-300 animate-pulse"
                        : secondsLeft <= 300
                          ? "bg-amber-500/15 border-amber-500/35 text-amber-300"
                          : "bg-white/[0.04] border-white/15 text-white"
                    }`}
                  >
                    <Clock size={14} />
                    <span>{formatTimer(secondsLeft)}</span>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => setShowSubmitConfirm(true)}
                  className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
                >
                  <Send size={13} />
                  <span>Submit Exam</span>
                </button>
              </div>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-8">
              <div className="max-w-4xl mx-auto space-y-6">
                {/* Progress Bar & Question Navigator */}
                {(() => {
                  const totalQ = activeSession.questions.length;
                  const answeredCount = activeSession.questions.filter((q) =>
                    isQuestionAnswered(q, answers[q.id])
                  ).length;
                  const pct = totalQ > 0 ? Math.round((answeredCount / totalQ) * 100) : 0;

                  return (
                    <div className="p-4 rounded-2xl bg-[#090a10] border border-white/[0.07] space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
                        <span className="text-white/75">
                          Question <strong className="text-white">{currentIdx + 1}</strong> of{" "}
                          <strong className="text-white">{totalQ}</strong>
                        </span>
                        <span className="text-indigo-300 font-bold">
                          {answeredCount} / {totalQ} answered ({pct}%)
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-white/[0.06] overflow-hidden">
                        <div
                          className="h-full bg-indigo-500 transition-all duration-300"
                          style={{ width: `${pct}%` }}
                        />
                      </div>

                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {activeSession.questions.map((q, idx) => {
                          const answered = isQuestionAnswered(q, answers[q.id]);
                          const isCur = idx === currentIdx;
                          const lockedBack =
                            !activeSession.exam.allowBackNavigation && idx < furthestIdx;
                          return (
                            <button
                              key={q.id}
                              type="button"
                              disabled={lockedBack}
                              onClick={() => navigateToQuestion(idx)}
                              title={lockedBack ? "Back navigation disabled" : `Question ${idx + 1}`}
                              className={`w-8 h-8 rounded-lg text-xs font-mono font-bold border flex items-center justify-center transition-all ${
                                isCur
                                  ? "bg-indigo-600 border-indigo-400 text-white"
                                  : lockedBack
                                    ? "bg-white/[0.02] border-white/[0.05] text-white/25 cursor-not-allowed"
                                    : answered
                                      ? "bg-emerald-500/15 border-emerald-500/35 text-emerald-300 cursor-pointer"
                                      : "bg-white/[0.03] border-white/10 text-white/60 hover:text-white cursor-pointer"
                              }`}
                            >
                              {lockedBack ? <Lock size={11} /> : idx + 1}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })()}

                {/* Current Question Card */}
                {activeSession.questions[currentIdx] &&
                  (() => {
                    const q = activeSession.questions[currentIdx];
                    const curAns = answers[q.id] || {};
                    return (
                      <div className="p-6 rounded-3xl bg-[#090a10] border border-white/[0.08] space-y-5 shadow-xl">
                        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/[0.06]">
                          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold bg-indigo-500/15 text-indigo-300 border border-indigo-500/25 uppercase">
                            {q.questionType.replace("_", " ")}
                          </span>
                          <span className="text-xs font-mono font-bold text-white/70">
                            {q.points} pts
                          </span>
                        </div>

                        <p dir="auto" className="text-base font-bold text-white leading-relaxed">
                          {q.prompt}
                        </p>

                        {(q.questionType === "multiple_choice" ||
                          q.questionType === "multiple_select") && (
                          <div className="space-y-2.5">
                            {(q.options || []).map((opt: any) => {
                              const selectedIds = curAns.selectedOptionIds || [];
                              const checked = selectedIds.includes(opt.id);
                              return (
                                <button
                                  key={opt.id}
                                  type="button"
                                  onClick={() => {
                                    const nextIds =
                                      q.questionType === "multiple_choice"
                                        ? [opt.id]
                                        : checked
                                          ? selectedIds.filter((x) => x !== opt.id)
                                          : [...selectedIds, opt.id];
                                    const nextVal = { ...curAns, selectedOptionIds: nextIds };
                                    setAnswers((prev) => ({ ...prev, [q.id]: nextVal }));
                                    persistSingleAnswer(q.id, nextVal);
                                  }}
                                  className={`w-full text-left p-4 rounded-2xl border text-sm flex items-center gap-3 transition-all cursor-pointer ${
                                    checked
                                      ? "bg-indigo-500/15 border-indigo-400 text-white"
                                      : "bg-white/[0.02] border-white/10 hover:border-white/25 text-white/80"
                                  }`}
                                >
                                  <span
                                    className={`w-5 h-5 ${
                                      q.questionType === "multiple_choice" ? "rounded-full" : "rounded-md"
                                    } border flex items-center justify-center shrink-0 ${
                                      checked ? "border-indigo-400 bg-indigo-500" : "border-white/30"
                                    }`}
                                  >
                                    {checked && <CheckCircle2 size={12} className="text-white" />}
                                  </span>
                                  <span dir="auto" className="leading-relaxed">
                                    {opt.optionText}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        )}

                        {q.questionType === "true_false" && (
                          <div className="grid grid-cols-2 gap-3 max-w-sm">
                            {[true, false].map((val) => {
                              const active = curAns.booleanAnswer === val;
                              return (
                                <button
                                  key={String(val)}
                                  type="button"
                                  onClick={() => {
                                    const nextVal = { ...curAns, booleanAnswer: val };
                                    setAnswers((prev) => ({ ...prev, [q.id]: nextVal }));
                                    persistSingleAnswer(q.id, nextVal);
                                  }}
                                  className={`py-3.5 px-5 rounded-2xl border text-sm font-bold transition-all cursor-pointer ${
                                    active
                                      ? "bg-indigo-500/20 border-indigo-400 text-white"
                                      : "bg-white/[0.02] border-white/10 hover:border-white/25 text-white/75"
                                  }`}
                                >
                                  {val ? "True" : "False"}
                                </button>
                              );
                            })}
                          </div>
                        )}

                        {q.questionType === "short_answer" && (
                          <input
                            type="text"
                            dir="auto"
                            value={curAns.textAnswer || ""}
                            onChange={(e) => {
                              const nextVal = { ...curAns, textAnswer: e.target.value };
                              setAnswers((prev) => ({ ...prev, [q.id]: nextVal }));
                              if (textDebounceRef.current) clearTimeout(textDebounceRef.current);
                              textDebounceRef.current = setTimeout(() => {
                                persistSingleAnswer(q.id, nextVal);
                              }, 550);
                            }}
                            onBlur={() => persistSingleAnswer(q.id, answers[q.id] || {})}
                            placeholder="Type your short answer..."
                            className="w-full h-11 bg-white/[0.03] border border-white/15 rounded-2xl px-4 text-sm text-white placeholder-white/30 focus:outline-none focus:border-indigo-500"
                          />
                        )}

                        {q.questionType === "descriptive" && (
                          <textarea
                            rows={6}
                            dir="auto"
                            value={curAns.textAnswer || ""}
                            onChange={(e) => {
                              const nextVal = { ...curAns, textAnswer: e.target.value };
                              setAnswers((prev) => ({ ...prev, [q.id]: nextVal }));
                              if (textDebounceRef.current) clearTimeout(textDebounceRef.current);
                              textDebounceRef.current = setTimeout(() => {
                                persistSingleAnswer(q.id, nextVal);
                              }, 650);
                            }}
                            onBlur={() => persistSingleAnswer(q.id, answers[q.id] || {})}
                            placeholder="Write your complete response here..."
                            className="w-full bg-white/[0.03] border border-white/15 rounded-2xl p-4 text-sm text-white placeholder-white/30 focus:outline-none focus:border-indigo-500 leading-relaxed resize-y"
                          />
                        )}

                        {/* Prev / Next Bar */}
                        <div className="pt-4 border-t border-white/[0.06] flex items-center justify-between gap-3">
                          <button
                            type="button"
                            disabled={!activeSession.exam.allowBackNavigation || currentIdx === 0}
                            onClick={() => navigateToQuestion(currentIdx - 1)}
                            className="px-4 py-2.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] disabled:opacity-30 text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer"
                          >
                            <ArrowLeft size={14} />
                            <span>Previous</span>
                          </button>

                          {currentIdx < activeSession.questions.length - 1 ? (
                            <button
                              type="button"
                              onClick={() => navigateToQuestion(currentIdx + 1)}
                              className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer"
                            >
                              <span>Next Question</span>
                              <ArrowRight size={14} />
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setShowSubmitConfirm(true)}
                              className="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-xs font-extrabold text-black flex items-center gap-1.5 cursor-pointer"
                            >
                              <Send size={13} />
                              <span>Finish &amp; Submit</span>
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })()}
              </div>
            </div>

            {/* Submit Confirmation Modal */}
            {showSubmitConfirm && (
              <div
                {...createSafeBackdropProps(
                  () => setShowSubmitConfirm(false),
                  submitConfirmBackdropRef,
                  isSubmittingAttempt
                )}
                className="fixed inset-0 z-[98] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
              >
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="w-full max-w-md bg-[#0b0c12] border border-white/15 rounded-3xl p-6 space-y-4 shadow-2xl"
                >
                  {(() => {
                    const totalQ = activeSession.questions.length;
                    const answeredCount = activeSession.questions.filter((q) =>
                      isQuestionAnswered(q, answers[q.id])
                    ).length;
                    const unansweredCount = totalQ - answeredCount;
                    return (
                      <>
                        <div className="flex items-start gap-3">
                          <div className="p-2.5 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-300 shrink-0">
                            <AlertTriangle size={20} />
                          </div>
                          <div>
                            <h4 className="text-base font-extrabold text-white">
                              Confirm Exam Submission
                            </h4>
                            <p className="text-xs text-white/60 mt-1">
                              Once submitted, you cannot modify your answers for this attempt.
                            </p>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-3 text-xs font-mono">
                          <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25">
                            <span className="text-[10px] text-emerald-300/75 block">Answered</span>
                            <strong className="text-base text-emerald-300">{answeredCount}</strong>
                          </div>
                          <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25">
                            <span className="text-[10px] text-amber-300/75 block">Unanswered</span>
                            <strong className="text-base text-amber-300">{unansweredCount}</strong>
                          </div>
                        </div>

                        <div className="flex justify-end gap-2 pt-2">
                          <button
                            type="button"
                            disabled={isSubmittingAttempt}
                            onClick={() => setShowSubmitConfirm(false)}
                            className="px-4 py-2 rounded-xl border border-white/10 text-xs font-bold text-white/75 hover:text-white cursor-pointer"
                          >
                            Continue Exam
                          </button>
                          <button
                            type="button"
                            disabled={isSubmittingAttempt}
                            onClick={() => handleFinalizeSubmit(false)}
                            className="px-5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-xs font-extrabold text-black cursor-pointer"
                          >
                            {isSubmittingAttempt ? "Submitting..." : "Confirm & Submit"}
                          </button>
                        </div>
                      </>
                    );
                  })()}
                </div>
              </div>
            )}
          </div>,
          document.body
        )}

      {/* RESULT & REVIEW MODAL */}
      {(reviewDetail || isLoadingReview) &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            {...createSafeBackdropProps(() => setReviewDetail(null), reviewBackdropRef, isLoadingReview)}
            className="fixed inset-0 z-[96] flex items-center justify-center p-4 bg-black/85 backdrop-blur-sm"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-3xl max-h-[90vh] bg-[#090a0e] border border-white/10 rounded-3xl shadow-2xl flex flex-col overflow-hidden text-left font-sans"
            >
              <div className="px-6 py-4 border-b border-white/[0.08] flex items-center justify-between">
                <div className="min-w-0">
                  <span className="text-[10px] font-mono uppercase text-indigo-400 font-bold block">
                    {reviewDetail?.courseTitle || "Examination Review"}
                  </span>
                  <h3 dir="auto" className="text-base font-extrabold text-white truncate">
                    {reviewDetail?.examTitle || "Loading Results..."}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setReviewDetail(null)}
                  className="p-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] text-white/60 hover:text-white cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-6 space-y-5">
                {isLoadingReview || !reviewDetail ? (
                  <div className="py-16 flex flex-col items-center justify-center gap-2 text-xs text-white/50">
                    <RefreshCw size={20} className="animate-spin text-indigo-400" />
                    <span>Loading attempt results...</span>
                  </div>
                ) : (
                  <>
                    {/* Summary Card */}
                    {reviewDetail.resultsReleased ? (
                      <div className="p-4 rounded-2xl bg-white/[0.025] border border-white/[0.08] flex flex-wrap items-center justify-between gap-4">
                        <div className="space-y-1">
                          <span className="text-[10px] font-mono uppercase text-white/45 block">
                            Attempt #{reviewDetail.attemptNumber} · Final Score
                          </span>
                          <div className="text-2xl font-black font-mono text-white">
                            {reviewDetail.totalScore}{" "}
                            <span className="text-sm text-white/45">/ {reviewDetail.maxPoints}</span>
                          </div>
                          <span className="text-[11px] font-mono text-white/50 block">
                            Auto: {reviewDetail.autoScore} · Manual: {reviewDetail.manualScore} · Passing: {reviewDetail.passingScore}
                          </span>
                        </div>

                        <div className="flex flex-col items-end gap-2">
                          <span
                            className={`px-3 py-1 rounded-full text-xs font-bold border ${
                              reviewDetail.passed
                                ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                                : "bg-rose-500/15 text-rose-300 border-rose-500/30"
                            }`}
                          >
                            {reviewDetail.passed ? "Passed" : "Not Passed"}
                          </span>
                          {reviewDetail.submittedAt && (
                            <span className="text-[10px] font-mono text-white/40">
                              Submitted {new Date(reviewDetail.submittedAt).toLocaleString()}
                            </span>
                          )}
                        </div>
                      </div>
                    ) : (
                      <div className="p-5 rounded-2xl bg-indigo-500/10 border border-indigo-500/25 flex items-start gap-3">
                        <Clock size={18} className="text-indigo-300 shrink-0 mt-0.5" />
                        <div className="space-y-1 text-xs">
                          <h4 className="font-bold text-indigo-200 text-sm">
                            Waiting for Teacher Evaluation
                          </h4>
                          <p className="text-white/75 leading-relaxed">
                            Your attempt has been recorded and is waiting for teacher evaluation and result release. Your final score and pass status will appear here once published.
                          </p>
                        </div>
                      </div>
                    )}

                    {reviewDetail.resultsReleased && reviewDetail.teacherFeedback && (
                      <div className="p-4 rounded-2xl bg-indigo-950/20 border border-indigo-500/25 space-y-1 text-xs">
                        <span className="text-[10px] font-mono uppercase text-indigo-300 font-bold block">
                          Instructor Feedback
                        </span>
                        <p dir="auto" className="text-white/85 whitespace-pre-wrap leading-relaxed">
                          {reviewDetail.teacherFeedback}
                        </p>
                      </div>
                    )}

                    {reviewDetail.resultsReleased && !reviewDetail.showCorrectAnswers && (
                      <div className="p-3 rounded-xl bg-white/[0.02] border border-white/[0.06] text-[11px] text-white/55">
                        Correct answer keys are hidden for this examination by instructor settings.
                      </div>
                    )}

                    {/* Per-question Breakdown */}
                    <div className="space-y-3">
                      {(reviewDetail.items || []).map((item: any, idx: number) => {
                        const ans = item.answer || {};
                        const showKeys = Boolean(
                          reviewDetail.resultsReleased && reviewDetail.showCorrectAnswers
                        );
                        return (
                          <div
                            key={item.questionId}
                            className="p-4 rounded-2xl bg-black/35 border border-white/[0.07] space-y-3"
                          >
                            <div className="flex items-start justify-between gap-3">
                              <div className="space-y-1">
                                <span className="text-[10px] font-mono text-white/45">
                                  Q{idx + 1} · {item.questionType.replace("_", " ")}
                                </span>
                                <p dir="auto" className="text-xs font-bold text-white leading-relaxed">
                                  {item.prompt}
                                </p>
                              </div>
                              {reviewDetail.resultsReleased &&
                                ans.awardedScore !== null &&
                                ans.awardedScore !== undefined && (
                                  <span
                                    className={`px-2.5 py-1 rounded-xl text-[11px] font-mono font-bold shrink-0 ${
                                      Number(ans.awardedScore) >= Number(item.points)
                                        ? "bg-emerald-500/15 text-emerald-300"
                                        : Number(ans.awardedScore) > 0
                                          ? "bg-amber-500/15 text-amber-300"
                                          : "bg-rose-500/15 text-rose-300"
                                    }`}
                                  >
                                    {ans.awardedScore} / {item.points}
                                  </span>
                                )}
                            </div>

                            {(item.questionType === "multiple_choice" ||
                              item.questionType === "multiple_select") && (
                              <div className="space-y-1.5 text-xs">
                                {(item.options || []).map((opt: any) => {
                                  const picked = (ans.selectedOptionIds || []).includes(opt.id);
                                  const isKey = showKeys && opt.isCorrect;
                                  return (
                                    <div
                                      key={opt.id}
                                      className={`px-3 py-2 rounded-xl border flex items-center justify-between gap-2 ${
                                        showKeys && picked && opt.isCorrect
                                          ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-200"
                                          : showKeys && picked && !opt.isCorrect
                                            ? "bg-rose-500/15 border-rose-500/40 text-rose-200"
                                            : isKey
                                              ? "bg-emerald-500/5 border-emerald-500/25 text-emerald-300"
                                              : picked
                                                ? "bg-indigo-500/15 border-indigo-400/40 text-white"
                                                : "bg-white/[0.02] border-white/[0.05] text-white/55"
                                      }`}
                                    >
                                      <span dir="auto">{opt.optionText}</span>
                                      <span className="text-[10px] font-mono shrink-0">
                                        {picked ? "Your Answer" : isKey ? "Correct Answer" : ""}
                                      </span>
                                    </div>
                                  );
                                })}
                              </div>
                            )}

                            {item.questionType === "true_false" && (
                              <div className="flex flex-wrap gap-3 text-xs font-mono">
                                <span className="text-white/70">
                                  Your Answer:{" "}
                                  <strong className="text-white">
                                    {ans.booleanAnswer === null || ans.booleanAnswer === undefined
                                      ? "Unanswered"
                                      : ans.booleanAnswer
                                        ? "True"
                                        : "False"}
                                  </strong>
                                </span>
                                {showKeys && (
                                  <span className="text-emerald-300">
                                    Correct: <strong>{item.correctBoolean ? "True" : "False"}</strong>
                                  </span>
                                )}
                              </div>
                            )}

                            {(item.questionType === "short_answer" ||
                              item.questionType === "descriptive") && (
                              <div className="space-y-1.5 text-xs">
                                <div className="p-3 rounded-xl bg-white/[0.03] border border-white/10 text-white/85 whitespace-pre-wrap" dir="auto">
                                  {ans.textAnswer || <span className="text-white/35 italic">No response submitted.</span>}
                                </div>
                                {showKeys &&
                                  Array.isArray(item.acceptedAnswers) &&
                                  item.acceptedAnswers.length > 0 && (
                                    <div className="text-[11px] font-mono text-emerald-300">
                                      Accepted Answer(s): {item.acceptedAnswers.join(" | ")}
                                    </div>
                                  )}
                              </div>
                            )}

                            {reviewDetail.resultsReleased && ans.graderFeedback && (
                              <div className="text-[11px] text-indigo-300 bg-indigo-500/10 border border-indigo-500/20 rounded-lg px-3 py-1.5" dir="auto">
                                <strong>Feedback:</strong> {ans.graderFeedback}
                              </div>
                            )}

                            {showKeys && item.explanation && (
                              <div className="text-[11px] text-emerald-200/80 bg-emerald-500/5 border border-emerald-500/15 rounded-lg px-3 py-1.5" dir="auto">
                                <strong>Explanation:</strong> {item.explanation}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </>
                )}
              </div>

              <div className="px-6 py-4 border-t border-white/[0.08] flex justify-end">
                <button
                  type="button"
                  onClick={() => setReviewDetail(null)}
                  className="px-4 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-xs font-bold text-white cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
