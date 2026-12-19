import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Copy,
  Eye,
  FileText,
  HelpCircle,
  Lock,
  Plus,
  RefreshCw,
  Save,
  Send,
  Settings,
  Sliders,
  Trash2,
  X,
} from "lucide-react";
import { adminApi, teacherApi } from "../../lib/api";
import { getLocalTimezoneLabel, isoToLocalInput, localInputToOffsetIso } from "../../lib/dateTimeUtils";
import { ExamQuestion, ExamQuestionType } from "../AdminDashboard/types";

interface ExamBuilderModalProps {
  isOpen: boolean;
  role: "admin" | "teacher";
  examId?: string | null;
  initialTab?: "info" | "questions" | "settings" | "preview";
  courses: Array<{ id: string; title: string; code?: string }>;
  defaultCourseId?: string;
  onClose: () => void;
  onSaved: (savedExam?: any) => Promise<void> | void;
  onNotify?: (msg: string, type?: "success" | "error" | "info") => void;
}

const QUESTION_TYPE_META: Record<
  ExamQuestionType,
  { label: string; badgeClass: string; hint: string }
> = {
  multiple_choice: {
    label: "Multiple Choice",
    badgeClass: "bg-indigo-500/15 text-indigo-300 border-indigo-500/30",
    hint: "Single correct option (auto-graded)",
  },
  multiple_select: {
    label: "Multiple Select",
    badgeClass: "bg-violet-500/15 text-violet-300 border-violet-500/30",
    hint: "Multiple correct options (auto-graded)",
  },
  true_false: {
    label: "True / False",
    badgeClass: "bg-sky-500/15 text-sky-300 border-sky-500/30",
    hint: "Binary True or False answer (auto-graded)",
  },
  short_answer: {
    label: "Short Answer",
    badgeClass: "bg-amber-500/15 text-amber-300 border-amber-500/30",
    hint: "Text input (auto-graded via accepted answers or manual)",
  },
  descriptive: {
    label: "Descriptive / Essay",
    badgeClass: "bg-rose-500/15 text-rose-300 border-rose-500/30",
    hint: "Long response graded manually by instructor",
  },
};

const EXAM_TIMEZONE_LABEL = getLocalTimezoneLabel();

function createEmptyQuestion(type: ExamQuestionType, index: number): ExamQuestion {
  const uid = `tmp-q-${Date.now()}-${index}-${Math.random().toString(36).slice(2, 6)}`;
  if (type === "multiple_choice" || type === "multiple_select") {
    return {
      id: uid,
      questionType: type,
      prompt: "",
      points: 10,
      isRequired: true,
      partialCredit: false,
      explanation: "",
      options: [
        { id: `tmp-o-${Date.now()}-1`, optionText: "", isCorrect: true },
        { id: `tmp-o-${Date.now()}-2`, optionText: "", isCorrect: false },
        { id: `tmp-o-${Date.now()}-3`, optionText: "", isCorrect: false },
        { id: `tmp-o-${Date.now()}-4`, optionText: "", isCorrect: false },
      ],
    };
  }
  if (type === "true_false") {
    return {
      id: uid,
      questionType: "true_false",
      prompt: "",
      points: 10,
      isRequired: true,
      correctBoolean: true,
      explanation: "",
      options: [],
    };
  }
  if (type === "short_answer") {
    return {
      id: uid,
      questionType: "short_answer",
      prompt: "",
      points: 10,
      isRequired: true,
      acceptedAnswers: [""],
      shortAnswerAutoGrade: true,
      shortAnswerCaseSensitive: false,
      explanation: "",
      options: [],
    };
  }
  return {
    id: uid,
    questionType: "descriptive",
    prompt: "",
    points: 20,
    isRequired: true,
    gradingRubric: "",
    explanation: "",
    options: [],
  };
}

export default function ExamBuilderModal({
  isOpen,
  role,
  examId,
  initialTab = "info",
  courses,
  defaultCourseId,
  onClose,
  onSaved,
  onNotify,
}: ExamBuilderModalProps) {
  const [activeTab, setActiveTab] = useState<"info" | "questions" | "settings" | "preview">(initialTab);
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Exam metadata
  const [title, setTitle] = useState("");
  const [courseId, setCourseId] = useState(defaultCourseId || courses[0]?.id || "");
  const [examType, setExamType] = useState("Quiz");
  const [description, setDescription] = useState("");
  const [instructions, setInstructions] = useState("");
  const [durationMinutes, setDurationMinutes] = useState<string>("45");
  const [maxPoints, setMaxPoints] = useState<string>("100");
  const [passingScore, setPassingScore] = useState<string>("60");
  const [maxAttempts, setMaxAttempts] = useState<string>("1");
  const [startAtLocal, setStartAtLocal] = useState("");
  const [endAtLocal, setEndAtLocal] = useState("");
  const [status, setStatus] = useState("Draft");
  const [approvalStatus, setApprovalStatus] = useState("Draft");
  const [approvalNotes, setApprovalNotes] = useState("");
  const [attemptsCount, setAttemptsCount] = useState(0);

  // Exam behavioral settings
  const [randomizeQuestions, setRandomizeQuestions] = useState(false);
  const [randomizeOptions, setRandomizeOptions] = useState(false);
  const [allowBackNavigation, setAllowBackNavigation] = useState(true);
  const [showCorrectAnswers, setShowCorrectAnswers] = useState(false);
  const [showImmediateResults, setShowImmediateResults] = useState(true);
  const [requireTeacherGrading, setRequireTeacherGrading] = useState(false);
  const [allowLateSubmissions, setAllowLateSubmissions] = useState(false);
  const [partialCreditMultiSelect, setPartialCreditMultiSelect] = useState(false);

  // Questions
  const [questions, setQuestions] = useState<ExamQuestion[]>([]);
  const [selectedQuestionIdx, setSelectedQuestionIdx] = useState(0);

  // Unsaved-changes guard & safe backdrop close
  const [showDiscardConfirm, setShowDiscardConfirm] = useState(false);
  const [initialSnapshot, setInitialSnapshot] = useState<string>("");
  const backdropMouseDownRef = useRef(false);

  // Client-only preview answers state (never saved to DB)
  const [previewAnswers, setPreviewAnswers] = useState<Record<string, any>>({});
  const [previewIdx, setPreviewIdx] = useState(0);

  const api = role === "admin" ? adminApi : teacherApi;

  const buildSnapshot = (data: {
    title: string;
    courseId: string;
    examType: string;
    description: string;
    instructions: string;
    durationMinutes: string;
    maxPoints: string;
    passingScore: string;
    maxAttempts: string;
    startAtLocal: string;
    endAtLocal: string;
    randomizeQuestions: boolean;
    randomizeOptions: boolean;
    allowBackNavigation: boolean;
    showCorrectAnswers: boolean;
    showImmediateResults: boolean;
    requireTeacherGrading: boolean;
    allowLateSubmissions: boolean;
    partialCreditMultiSelect: boolean;
    questions: ExamQuestion[];
  }) =>
    JSON.stringify({
      title: data.title,
      courseId: String(data.courseId || ""),
      examType: data.examType,
      description: data.description,
      instructions: data.instructions,
      durationMinutes: String(data.durationMinutes),
      maxPoints: String(data.maxPoints),
      passingScore: String(data.passingScore),
      maxAttempts: String(data.maxAttempts),
      startAtLocal: data.startAtLocal,
      endAtLocal: data.endAtLocal,
      randomizeQuestions: Boolean(data.randomizeQuestions),
      randomizeOptions: Boolean(data.randomizeOptions),
      allowBackNavigation: Boolean(data.allowBackNavigation),
      showCorrectAnswers: Boolean(data.showCorrectAnswers),
      showImmediateResults: Boolean(data.showImmediateResults),
      requireTeacherGrading: Boolean(data.requireTeacherGrading),
      allowLateSubmissions: Boolean(data.allowLateSubmissions),
      partialCreditMultiSelect: Boolean(data.partialCreditMultiSelect),
      questions: (data.questions || []).map((q) => ({
        id: q.id,
        questionType: q.questionType,
        prompt: q.prompt || "",
        points: Number(q.points) || 0,
        isRequired: q.isRequired !== false,
        correctBoolean: Boolean(q.correctBoolean),
        acceptedAnswers: q.acceptedAnswers || [],
        shortAnswerAutoGrade: q.shortAnswerAutoGrade !== false,
        shortAnswerCaseSensitive: Boolean(q.shortAnswerCaseSensitive),
        partialCredit: Boolean(q.partialCredit),
        gradingRubric: q.gradingRubric || "",
        explanation: q.explanation || "",
        options: (q.options || []).map((o) => ({
          id: o.id,
          optionText: o.optionText || "",
          isCorrect: Boolean(o.isCorrect),
        })),
      })),
    });

  const resetForCreate = () => {
    const initCourse = defaultCourseId || courses[0]?.id || "";
    const initQuestions = [createEmptyQuestion("multiple_choice", 0)];
    setTitle("");
    setCourseId(initCourse);
    setExamType("Quiz");
    setDescription("");
    setInstructions("");
    setDurationMinutes("45");
    setMaxPoints("100");
    setPassingScore("60");
    setMaxAttempts("1");
    setStartAtLocal("");
    setEndAtLocal("");
    setStatus("Draft");
    setApprovalStatus("Draft");
    setApprovalNotes("");
    setAttemptsCount(0);
    setRandomizeQuestions(false);
    setRandomizeOptions(false);
    setAllowBackNavigation(true);
    setShowCorrectAnswers(false);
    setShowImmediateResults(true);
    setRequireTeacherGrading(false);
    setAllowLateSubmissions(false);
    setPartialCreditMultiSelect(false);
    setQuestions(initQuestions);
    setSelectedQuestionIdx(0);
    setPreviewAnswers({});
    setPreviewIdx(0);
    setErrorMessage(null);
    setShowDiscardConfirm(false);
    setInitialSnapshot(
      buildSnapshot({
        title: "",
        courseId: initCourse,
        examType: "Quiz",
        description: "",
        instructions: "",
        durationMinutes: "45",
        maxPoints: "100",
        passingScore: "60",
        maxAttempts: "1",
        startAtLocal: "",
        endAtLocal: "",
        randomizeQuestions: false,
        randomizeOptions: false,
        allowBackNavigation: true,
        showCorrectAnswers: false,
        showImmediateResults: true,
        requireTeacherGrading: false,
        allowLateSubmissions: false,
        partialCreditMultiSelect: false,
        questions: initQuestions,
      })
    );
  };

  useEffect(() => {
    if (!isOpen) return;
    setActiveTab(initialTab);
    setErrorMessage(null);
    setPreviewAnswers({});
    setPreviewIdx(0);
    setSelectedQuestionIdx(0);
    setShowDiscardConfirm(false);

    if (!examId) {
      resetForCreate();
      return;
    }

    let mounted = true;
    setIsLoading(true);
    api
      .getExamById(examId)
      .then((res) => {
        if (!mounted || !res.success || !res.data) return;
        const e = res.data;
        setTitle(e.title || "");
        setCourseId(e.courseId || courses[0]?.id || "");
        setExamType(e.examType || "Quiz");
        setDescription(e.description || "");
        setInstructions(e.instructions || "");
        setDurationMinutes(String(e.durationMinutes ?? 60));
        setMaxPoints(String(e.maxPoints ?? 100));
        setPassingScore(String(e.passingScore ?? 60));
        setMaxAttempts(String(e.maxAttempts ?? 1));
        setStartAtLocal(isoToLocalInput(e.startAt));
        setEndAtLocal(isoToLocalInput(e.endAt));
        setStatus(e.status || "Draft");
        setApprovalStatus(e.approvalStatus || "Approved");
        setApprovalNotes(e.approvalNotes || "");
        setAttemptsCount(Number(e.attemptsCount || 0) + Number(e.inProgressCount || 0));
        setRandomizeQuestions(Boolean(e.randomizeQuestions));
        setRandomizeOptions(Boolean(e.randomizeOptions));
        setAllowBackNavigation(e.allowBackNavigation !== false);
        setShowCorrectAnswers(Boolean(e.showCorrectAnswers));
        setShowImmediateResults(e.showImmediateResults !== false);
        setRequireTeacherGrading(Boolean(e.requireTeacherGrading));
        setAllowLateSubmissions(Boolean(e.allowLateSubmissions));
        setPartialCreditMultiSelect(Boolean(e.partialCreditMultiSelect));
        const loadedQuestions: ExamQuestion[] =
          Array.isArray(e.questions) && e.questions.length > 0
            ? e.questions.map((q: any) => ({
                id: q.id,
                questionType: q.questionType || "multiple_choice",
                prompt: q.prompt || "",
                points: Number(q.points ?? 10),
                isRequired: q.isRequired !== false,
                correctBoolean: q.correctBoolean ?? true,
                acceptedAnswers: Array.isArray(q.acceptedAnswers) ? q.acceptedAnswers : [""],
                shortAnswerAutoGrade: q.shortAnswerAutoGrade !== false,
                shortAnswerCaseSensitive: Boolean(q.shortAnswerCaseSensitive),
                partialCredit: Boolean(q.partialCredit),
                gradingRubric: q.gradingRubric || "",
                explanation: q.explanation || "",
                options: Array.isArray(q.options) ? q.options : [],
              }))
            : [];
        const loadedStart = isoToLocalInput(e.startAt);
        const loadedEnd = isoToLocalInput(e.endAt);
        const loadedCourseId = e.courseId || courses[0]?.id || "";
        const loadedDur = String(e.durationMinutes ?? 60);
        const loadedMaxP = String(e.maxPoints ?? 100);
        const loadedPassS = String(e.passingScore ?? 60);
        const loadedMaxAtt = String(e.maxAttempts ?? 1);
        setQuestions(loadedQuestions);
        setSelectedQuestionIdx(0);
        setInitialSnapshot(
          buildSnapshot({
            title: e.title || "",
            courseId: loadedCourseId,
            examType: e.examType || "Quiz",
            description: e.description || "",
            instructions: e.instructions || "",
            durationMinutes: loadedDur,
            maxPoints: loadedMaxP,
            passingScore: loadedPassS,
            maxAttempts: loadedMaxAtt,
            startAtLocal: loadedStart,
            endAtLocal: loadedEnd,
            randomizeQuestions: Boolean(e.randomizeQuestions),
            randomizeOptions: Boolean(e.randomizeOptions),
            allowBackNavigation: e.allowBackNavigation !== false,
            showCorrectAnswers: Boolean(e.showCorrectAnswers),
            showImmediateResults: e.showImmediateResults !== false,
            requireTeacherGrading: Boolean(e.requireTeacherGrading),
            allowLateSubmissions: Boolean(e.allowLateSubmissions),
            partialCreditMultiSelect: Boolean(e.partialCreditMultiSelect),
            questions: loadedQuestions,
          })
        );
      })
      .catch((err: any) => {
        if (mounted) {
          setErrorMessage(err?.message || "Failed to load exam details.");
        }
      })
      .finally(() => {
        if (mounted) setIsLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, [isOpen, examId, initialTab]);

  const currentSnapshot = useMemo(
    () =>
      buildSnapshot({
        title,
        courseId,
        examType,
        description,
        instructions,
        durationMinutes,
        maxPoints,
        passingScore,
        maxAttempts,
        startAtLocal,
        endAtLocal,
        randomizeQuestions,
        randomizeOptions,
        allowBackNavigation,
        showCorrectAnswers,
        showImmediateResults,
        requireTeacherGrading,
        allowLateSubmissions,
        partialCreditMultiSelect,
        questions,
      }),
    [
      title,
      courseId,
      examType,
      description,
      instructions,
      durationMinutes,
      maxPoints,
      passingScore,
      maxAttempts,
      startAtLocal,
      endAtLocal,
      randomizeQuestions,
      randomizeOptions,
      allowBackNavigation,
      showCorrectAnswers,
      showImmediateResults,
      requireTeacherGrading,
      allowLateSubmissions,
      partialCreditMultiSelect,
      questions,
    ]
  );

  const isDirty = Boolean(isOpen && !isLoading && initialSnapshot && currentSnapshot !== initialSnapshot);

  const requestClose = () => {
    if (isSaving) return;
    if (isDirty) {
      setShowDiscardConfirm(true);
      return;
    }
    setShowDiscardConfirm(false);
    onClose();
  };

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isSaving) {
        if (showDiscardConfirm) {
          setShowDiscardConfirm(false);
        } else {
          requestClose();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, isSaving, isDirty, showDiscardConfirm, onClose]);

  const totalQuestionPoints = useMemo(() => {
    const sum = questions.reduce((acc, q) => acc + (Number(q.points) || 0), 0);
    return Math.round((sum + Number.EPSILON) * 100) / 100;
  }, [questions]);

  const numericMaxPoints = Number(maxPoints) || 0;
  const numericPassingScore = Number(passingScore) || 0;
  const pointsMatched = Math.abs(totalQuestionPoints - numericMaxPoints) <= 0.01;
  const hasAttempts = attemptsCount > 0;
  const hasManualQuestions = questions.some(
    (q) => q.questionType === "descriptive" || (q.questionType === "short_answer" && !q.shortAnswerAutoGrade)
  );

  if (!isOpen) return null;

  const addQuestion = (type: ExamQuestionType) => {
    if (hasAttempts) return;
    setQuestions((prev) => {
      const next = [...prev, createEmptyQuestion(type, prev.length)];
      setSelectedQuestionIdx(next.length - 1);
      return next;
    });
  };

  const updateQuestion = (index: number, patch: Partial<ExamQuestion>) => {
    setQuestions((prev) =>
      prev.map((q, idx) => (idx === index ? { ...q, ...patch } : q))
    );
  };

  const moveQuestion = (index: number, dir: -1 | 1) => {
    if (hasAttempts) return;
    const target = index + dir;
    if (target < 0 || target >= questions.length) return;
    setQuestions((prev) => {
      const next = [...prev];
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item);
      return next;
    });
    setSelectedQuestionIdx(target);
  };

  const duplicateQuestion = (index: number) => {
    if (hasAttempts) return;
    const src = questions[index];
    if (!src) return;
    const copy: ExamQuestion = {
      ...src,
      id: `tmp-q-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      options: (src.options || []).map((o, oi) => ({
        ...o,
        id: `tmp-o-${Date.now()}-${oi}-${Math.random().toString(36).slice(2, 5)}`,
      })),
      acceptedAnswers: [...(src.acceptedAnswers || [])],
    };
    setQuestions((prev) => {
      const next = [...prev];
      next.splice(index + 1, 0, copy);
      return next;
    });
    setSelectedQuestionIdx(index + 1);
  };

  const deleteQuestion = (index: number) => {
    if (hasAttempts) return;
    setQuestions((prev) => {
      const next = prev.filter((_, idx) => idx !== index);
      setSelectedQuestionIdx((curr) => Math.max(0, Math.min(curr, next.length - 1)));
      return next;
    });
  };

  const addOption = (qIndex: number) => {
    setQuestions((prev) =>
      prev.map((q, idx) => {
        if (idx !== qIndex) return q;
        return {
          ...q,
          options: [
            ...(q.options || []),
            { id: `tmp-o-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`, optionText: "", isCorrect: false },
          ],
        };
      })
    );
  };

  const removeOption = (qIndex: number, optIndex: number) => {
    setQuestions((prev) =>
      prev.map((q, idx) => {
        if (idx !== qIndex) return q;
        if ((q.options || []).length <= 2) return q;
        return {
          ...q,
          options: (q.options || []).filter((_, oi) => oi !== optIndex),
        };
      })
    );
  };

  const updateOption = (qIndex: number, optIndex: number, optionText: string) => {
    setQuestions((prev) =>
      prev.map((q, idx) => {
        if (idx !== qIndex) return q;
        return {
          ...q,
          options: (q.options || []).map((o, oi) => (oi === optIndex ? { ...o, optionText } : o)),
        };
      })
    );
  };

  const toggleOptionCorrect = (qIndex: number, optIndex: number) => {
    setQuestions((prev) =>
      prev.map((q, idx) => {
        if (idx !== qIndex) return q;
        if (q.questionType === "multiple_choice") {
          return {
            ...q,
            options: (q.options || []).map((o, oi) => ({ ...o, isCorrect: oi === optIndex })),
          };
        }
        return {
          ...q,
          options: (q.options || []).map((o, oi) =>
            oi === optIndex ? { ...o, isCorrect: !o.isCorrect } : o
          ),
        };
      })
    );
  };

  const handleSave = async (intent: "draft" | "publish" | "submit_approval" | "close") => {
    if (isSaving) return;
    setErrorMessage(null);

    if (!title.trim()) {
      setErrorMessage("Exam title is required.");
      setActiveTab("info");
      return;
    }
    if (!courseId) {
      setErrorMessage("Please select an associated course.");
      setActiveTab("info");
      return;
    }

    const dur = Number(durationMinutes);
    const maxP = Number(maxPoints);
    const passS = Number(passingScore);
    const maxAtt = Number(maxAttempts);

    if (!Number.isFinite(dur) || dur < 1 || dur > 1440) {
      setErrorMessage("Duration must be between 1 and 1440 minutes.");
      setActiveTab("info");
      return;
    }
    if (!Number.isFinite(maxP) || maxP <= 0) {
      setErrorMessage("Total exam score must be greater than 0.");
      setActiveTab("info");
      return;
    }
    if (!Number.isFinite(passS) || passS < 0 || passS > maxP) {
      setErrorMessage(`Passing score must be between 0 and ${maxP}.`);
      setActiveTab("info");
      return;
    }
    if (!Number.isFinite(maxAtt) || maxAtt < 1) {
      setErrorMessage("Maximum attempts must be at least 1.");
      setActiveTab("info");
      return;
    }

    const startIso = startAtLocal.trim() ? localInputToOffsetIso(startAtLocal) : null;
    const endIso = endAtLocal.trim() ? localInputToOffsetIso(endAtLocal) : null;
    if (startAtLocal.trim() && !startIso) {
      setErrorMessage("Please enter a valid availability start date and time.");
      setActiveTab("info");
      return;
    }
    if (endAtLocal.trim() && !endIso) {
      setErrorMessage("Please enter a valid availability end date and time.");
      setActiveTab("info");
      return;
    }
    if (startIso && endIso && new Date(endIso).getTime() <= new Date(startIso).getTime()) {
      setErrorMessage("Availability end date/time must be after the start date/time.");
      setActiveTab("info");
      return;
    }

    const targetStatus =
      intent === "draft"
        ? "Draft"
        : intent === "close"
          ? "Closed"
          : intent === "submit_approval"
            ? "Pending Approval"
            : "Published";

    const payload = {
      title: title.trim(),
      courseId,
      examType,
      description: description.trim(),
      instructions: instructions.trim(),
      durationMinutes: Math.round(dur),
      maxPoints: maxP,
      passingScore: passS,
      maxAttempts: Math.round(maxAtt),
      startAt: startIso,
      endAt: endIso,
      randomizeQuestions,
      randomizeOptions,
      allowBackNavigation,
      showCorrectAnswers,
      showImmediateResults,
      requireTeacherGrading,
      allowLateSubmissions,
      partialCreditMultiSelect,
      status: targetStatus,
      intent,
      questions: questions.map((q, idx) => ({
        ...q,
        sortOrder: idx,
        points: Number(q.points) || 0,
        acceptedAnswers:
          q.questionType === "short_answer"
            ? (q.acceptedAnswers || []).map((a) => a.trim()).filter(Boolean)
            : [],
      })),
    };

    setIsSaving(true);
    try {
      const res = examId
        ? await api.updateExam(examId, payload)
        : await api.createExam(payload);
      if (res.success) {
        onNotify?.(res.message || "Examination saved successfully.", "success");
        await onSaved(res.data);
        onClose();
      } else {
        setErrorMessage((res as any).error?.message || "Failed to save examination.");
      }
    } catch (err: any) {
      setErrorMessage(err?.message || "Failed to save examination.");
    } finally {
      setIsSaving(false);
    }
  };

  const selectedCourseTitle =
    courses.find((c) => String(c.id) === String(courseId))?.title || "Selected Course";

  const modalContent = (
    <div
      data-exam-builder-backdrop="true"
      onMouseDown={(e) => {
        backdropMouseDownRef.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && backdropMouseDownRef.current) {
          requestClose();
        }
        backdropMouseDownRef.current = false;
      }}
      className="fixed inset-0 z-[90] flex items-center justify-center p-3 sm:p-5 bg-black/85 backdrop-blur-sm"
    >
      <div
        data-exam-builder-dialog="true"
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-6xl max-h-[92vh] bg-[#090a0e] border border-white/10 rounded-3xl shadow-2xl flex flex-col overflow-hidden text-left"
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-3 bg-white/[0.015]">
          <div className="min-w-0">
            <h3 className="text-base font-extrabold text-white flex items-center gap-2">
              <Sliders size={18} className="text-indigo-400 shrink-0" />
              <span className="truncate">
                {examId ? `Exam Builder — ${title || "Edit Exam"}` : "Create New Examination"}
              </span>
            </h3>
            <p className="text-[11px] font-mono text-white/45 mt-0.5">
              {role === "admin"
                ? "Configure questions, answer keys, timing, attempts, and publication settings."
                : "Design exam questions and submit for administrator approval or save as draft."}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {isDirty && (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-amber-500/15 text-amber-300 border border-amber-500/30">
                Unsaved changes
              </span>
            )}
            <span
              className={`px-2.5 py-1 rounded-full text-[10px] font-mono font-bold border ${
                status === "Published"
                  ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                  : status === "Pending Approval"
                    ? "bg-amber-500/15 text-amber-300 border-amber-500/30"
                    : status === "Closed"
                      ? "bg-white/10 text-white/60 border-white/15"
                      : "bg-indigo-500/15 text-indigo-300 border-indigo-500/30"
              }`}
            >
              {status}
            </span>
            <button
              type="button"
              onClick={requestClose}
              disabled={isSaving}
              aria-label="Close Exam Builder"
              className="p-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] text-white/60 hover:text-white cursor-pointer"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="px-6 pt-3 border-b border-white/[0.06] flex flex-wrap items-center justify-between gap-3 bg-black/20">
          <div className="flex items-center gap-1 overflow-x-auto pb-2 sm:pb-0">
            {[
              { id: "info", label: "1. Basic Information", icon: FileText },
              { id: "questions", label: `2. Questions (${questions.length})`, icon: ClipboardList },
              { id: "settings", label: "3. Exam Settings", icon: Settings },
              { id: "preview", label: "4. Preview", icon: Eye },
            ].map((t) => {
              const Icon = t.icon;
              const isAct = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id as any)}
                  className={`px-3.5 py-2.5 text-xs font-bold flex items-center gap-1.5 border-b-2 transition-all whitespace-nowrap cursor-pointer ${
                    isAct
                      ? "border-indigo-400 text-indigo-300 bg-indigo-500/10 rounded-t-xl"
                      : "border-transparent text-white/50 hover:text-white"
                  }`}
                >
                  <Icon size={13} />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>

          <div
            className={`px-3 py-1 rounded-xl border text-[11px] font-mono font-bold mb-2 sm:mb-1 ${
              pointsMatched
                ? "bg-emerald-500/10 border-emerald-500/25 text-emerald-300"
                : "bg-amber-500/10 border-amber-500/25 text-amber-300"
            }`}
          >
            Points: {totalQuestionPoints} / {numericMaxPoints || 0}
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {isLoading ? (
            <div className="py-16 flex flex-col items-center justify-center gap-3 text-xs font-mono text-white/50">
              <RefreshCw size={22} className="animate-spin text-indigo-400" />
              <span>Loading exam builder...</span>
            </div>
          ) : (
            <>
              {errorMessage && (
                <div className="p-3.5 rounded-2xl bg-rose-500/10 border border-rose-500/25 text-rose-300 text-xs flex items-start gap-2.5">
                  <AlertCircle size={15} className="shrink-0 mt-0.5" />
                  <span>{errorMessage}</span>
                </div>
              )}

              {approvalStatus === "Rejected" && approvalNotes && (
                <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/25 text-amber-200 text-xs flex items-start gap-2.5">
                  <AlertCircle size={15} className="shrink-0 mt-0.5 text-amber-400" />
                  <div>
                    <strong className="block text-amber-300">Administrator Revision Feedback:</strong>
                    <span dir="auto">{approvalNotes}</span>
                  </div>
                </div>
              )}

              {hasAttempts && (
                <div className="p-3 rounded-2xl bg-indigo-500/10 border border-indigo-500/25 text-indigo-200 text-xs flex items-center gap-2.5">
                  <Lock size={14} className="shrink-0 text-indigo-300" />
                  <span>
                    {attemptsCount} student attempt(s) already exist for this exam. Adding or deleting questions is locked to preserve student response integrity; wording, settings, and availability remain editable.
                  </span>
                </div>
              )}

              {/* TAB 1: INFO & SCHEDULE */}
              {activeTab === "info" && (
                <div className="grid grid-cols-1 md:grid-cols-12 gap-4 text-xs">
                  <div className="md:col-span-7 space-y-1.5">
                    <label className="text-[10px] font-mono uppercase tracking-wider text-white/55 font-bold block">
                      Exam Title *
                    </label>
                    <input
                      type="text"
                      dir="auto"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="e.g. Midterm Comprehensive Assessment"
                      className="w-full h-10 bg-white/[0.03] border border-white/10 rounded-xl px-3.5 text-white placeholder-white/30 focus:outline-none focus:border-indigo-500"
                    />
                  </div>

                  <div className="md:col-span-5 space-y-1.5">
                    <label className="text-[10px] font-mono uppercase tracking-wider text-white/55 font-bold block">
                      Associated Course *
                    </label>
                    <select
                      value={courseId}
                      onChange={(e) => setCourseId(e.target.value)}
                      className="w-full h-10 bg-[#12131a] border border-white/10 rounded-xl px-3 text-white focus:outline-none focus:border-indigo-500 cursor-pointer"
                    >
                      {courses.length === 0 ? (
                        <option value="">No courses available</option>
                      ) : (
                        courses.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.title}
                          </option>
                        ))
                      )}
                    </select>
                  </div>

                  <div className="md:col-span-3 space-y-1.5">
                    <label className="text-[10px] font-mono uppercase tracking-wider text-white/55 font-bold block">
                      Exam Type
                    </label>
                    <select
                      value={examType}
                      onChange={(e) => setExamType(e.target.value)}
                      className="w-full h-10 bg-[#12131a] border border-white/10 rounded-xl px-3 text-white focus:outline-none focus:border-indigo-500 cursor-pointer"
                    >
                      <option value="Quiz">Quiz</option>
                      <option value="Midterm">Midterm</option>
                      <option value="Final">Final Exam</option>
                      <option value="Practice">Practice Test</option>
                      <option value="Diagnostic">Diagnostic</option>
                      <option value="Assessment">Assessment</option>
                    </select>
                  </div>

                  <div className="md:col-span-2 space-y-1.5">
                    <label className="text-[10px] font-mono uppercase tracking-wider text-white/55 font-bold block">
                      Duration (min)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={1440}
                      value={durationMinutes}
                      onChange={(e) => setDurationMinutes(e.target.value)}
                      className="no-number-spinner w-full h-10 bg-white/[0.03] border border-white/10 rounded-xl px-3 text-white font-mono focus:outline-none focus:border-indigo-500"
                    />
                  </div>

                  <div className="md:col-span-2 space-y-1.5">
                    <label className="text-[10px] font-mono uppercase tracking-wider text-white/55 font-bold block">
                      Total Score
                    </label>
                    <input
                      type="number"
                      min={1}
                      step="any"
                      value={maxPoints}
                      onChange={(e) => setMaxPoints(e.target.value)}
                      className="no-number-spinner w-full h-10 bg-white/[0.03] border border-white/10 rounded-xl px-3 text-white font-mono focus:outline-none focus:border-indigo-500"
                    />
                  </div>

                  <div className="md:col-span-3 space-y-1.5">
                    <label className="text-[10px] font-mono uppercase tracking-wider text-white/55 font-bold block">
                      Passing Score ({numericMaxPoints > 0 ? Math.round((numericPassingScore / numericMaxPoints) * 100) : 0}%)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={numericMaxPoints || 10000}
                      step="any"
                      value={passingScore}
                      onChange={(e) => setPassingScore(e.target.value)}
                      className="no-number-spinner w-full h-10 bg-white/[0.03] border border-white/10 rounded-xl px-3 text-white font-mono focus:outline-none focus:border-indigo-500"
                    />
                  </div>

                  <div className="md:col-span-2 space-y-1.5">
                    <label className="text-[10px] font-mono uppercase tracking-wider text-white/55 font-bold block">
                      Max Attempts
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={50}
                      value={maxAttempts}
                      onChange={(e) => setMaxAttempts(e.target.value)}
                      className="no-number-spinner w-full h-10 bg-white/[0.03] border border-white/10 rounded-xl px-3 text-white font-mono focus:outline-none focus:border-indigo-500"
                    />
                  </div>

                  <div className="md:col-span-6 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-[10px] font-mono uppercase tracking-wider text-white/55 font-bold block">
                        Availability Start (Optional)
                      </label>
                      <span className="text-[9px] font-mono text-white/35" dir="ltr">
                        {EXAM_TIMEZONE_LABEL}
                      </span>
                    </div>
                    <input
                      type="datetime-local"
                      value={startAtLocal}
                      onChange={(e) => setStartAtLocal(e.target.value)}
                      dir="ltr"
                      className="w-full h-10 bg-white/[0.03] border border-white/10 rounded-xl px-3 text-white font-mono focus:outline-none focus:border-indigo-500 [color-scheme:dark]"
                    />
                  </div>

                  <div className="md:col-span-6 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-[10px] font-mono uppercase tracking-wider text-white/55 font-bold block">
                        Availability End / Deadline (Optional)
                      </label>
                      <span className="text-[9px] font-mono text-white/35" dir="ltr">
                        {EXAM_TIMEZONE_LABEL}
                      </span>
                    </div>
                    <input
                      type="datetime-local"
                      value={endAtLocal}
                      onChange={(e) => setEndAtLocal(e.target.value)}
                      dir="ltr"
                      className="w-full h-10 bg-white/[0.03] border border-white/10 rounded-xl px-3 text-white font-mono focus:outline-none focus:border-indigo-500 [color-scheme:dark]"
                    />
                  </div>

                  <div className="md:col-span-6 space-y-1.5">
                    <label className="text-[10px] font-mono uppercase tracking-wider text-white/55 font-bold block">
                      Description / Topics Covered
                    </label>
                    <textarea
                      rows={4}
                      dir="auto"
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="Summarize what topics and chapters this examination assesses..."
                      className="w-full bg-white/[0.03] border border-white/10 rounded-xl px-3.5 py-2.5 text-white placeholder-white/30 focus:outline-none focus:border-indigo-500 resize-none leading-relaxed"
                    />
                  </div>

                  <div className="md:col-span-6 space-y-1.5">
                    <label className="text-[10px] font-mono uppercase tracking-wider text-white/55 font-bold block">
                      Instructions for Students
                    </label>
                    <textarea
                      rows={4}
                      dir="auto"
                      value={instructions}
                      onChange={(e) => setInstructions(e.target.value)}
                      placeholder="Guidelines shown to students before clicking Start Exam (e.g., rules, calculator policy, navigation rules)..."
                      className="w-full bg-white/[0.03] border border-white/10 rounded-xl px-3.5 py-2.5 text-white placeholder-white/30 focus:outline-none focus:border-indigo-500 resize-none leading-relaxed"
                    />
                  </div>
                </div>
              )}

              {/* TAB 2: QUESTION EDITOR */}
              {activeTab === "questions" && (
                <div className="space-y-4">
                  {/* Points Reconciliation & Quick Add Bar */}
                  <div className="p-4 rounded-2xl bg-white/[0.02] border border-white/[0.06] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 text-xs font-bold text-white">
                        <span>Question Bank Builder</span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-mono border ${
                            pointsMatched
                              ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                              : "bg-amber-500/15 text-amber-300 border-amber-500/30"
                          }`}
                        >
                          {pointsMatched
                            ? "Total score matches question points"
                            : `Question points (${totalQuestionPoints}) ≠ Total score (${numericMaxPoints})`}
                        </span>
                      </div>
                      <p className="text-[11px] text-white/45">
                        Add objective auto-graded questions or descriptive manual-review questions.
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {!pointsMatched && questions.length > 0 && totalQuestionPoints > 0 && (
                        <button
                          type="button"
                          onClick={() => setMaxPoints(String(totalQuestionPoints))}
                          className="px-3 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-300 text-[11px] font-bold cursor-pointer"
                        >
                          Sync Total Score to {totalQuestionPoints}
                        </button>
                      )}
                      {(Object.keys(QUESTION_TYPE_META) as ExamQuestionType[]).map((qt) => (
                        <button
                          key={qt}
                          type="button"
                          disabled={hasAttempts}
                          onClick={() => addQuestion(qt)}
                          className="px-2.5 py-1.5 rounded-xl bg-indigo-500/15 hover:bg-indigo-500/25 disabled:opacity-40 border border-indigo-500/30 text-indigo-200 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <Plus size={12} />
                          <span>{QUESTION_TYPE_META[qt].label}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {questions.length === 0 ? (
                    <div className="p-10 rounded-2xl border border-dashed border-white/10 text-center space-y-2 text-xs text-white/45">
                      <HelpCircle size={26} className="mx-auto text-white/25" />
                      <p>No questions added yet. Choose a question type above to start building your exam.</p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                      {/* Question Navigator Sidebar */}
                      <div
                        data-exam-question-navigator="true"
                        className="lg:col-span-4 rounded-2xl bg-black/30 border border-white/[0.07] overflow-hidden flex flex-col max-h-[54vh] lg:max-h-[60vh]"
                      >
                        <div className="px-3.5 py-2.5 border-b border-white/[0.06] bg-white/[0.02] flex items-center justify-between text-[11px] font-mono">
                          <span className="text-white/65 font-bold uppercase tracking-wider">
                            Questions ({questions.length})
                          </span>
                          <span className="text-indigo-300 font-bold">
                            {totalQuestionPoints} pts
                          </span>
                        </div>
                        <div className="overflow-y-auto divide-y divide-white/[0.05] p-2 space-y-1.5">
                          {questions.map((item, idx) => {
                            const active = idx === Math.min(selectedQuestionIdx, questions.length - 1);
                            const qMeta = QUESTION_TYPE_META[item.questionType];
                            const missingPrompt = !String(item.prompt || "").trim();
                            const missingKey =
                              (item.questionType === "multiple_choice" || item.questionType === "multiple_select") &&
                              !(item.options || []).some((o) => o.isCorrect);
                            const hasWarn = missingPrompt || missingKey;

                            return (
                              <button
                                key={item.id || idx}
                                type="button"
                                onClick={() => setSelectedQuestionIdx(idx)}
                                className={`w-full text-left p-2.5 rounded-xl border transition-all cursor-pointer space-y-1.5 ${
                                  active
                                    ? "bg-indigo-500/15 border-indigo-400/60 text-white"
                                    : "bg-white/[0.02] hover:bg-white/[0.05] border-white/[0.05] text-white/75"
                                }`}
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <div className="flex items-center gap-1.5 min-w-0">
                                    <span
                                      className={`w-5 h-5 rounded-md text-[10px] font-mono font-bold flex items-center justify-center shrink-0 ${
                                        active
                                          ? "bg-indigo-500 text-white"
                                          : "bg-white/[0.08] text-white/80"
                                      }`}
                                    >
                                      {idx + 1}
                                    </span>
                                    <span
                                      className={`px-1.5 py-0.5 rounded text-[9px] font-mono font-bold border truncate ${qMeta.badgeClass}`}
                                    >
                                      {qMeta.label}
                                    </span>
                                  </div>
                                  <div className="flex items-center gap-1 shrink-0">
                                    {hasWarn && (
                                      <AlertCircle
                                        size={12}
                                        className="text-amber-400"
                                        aria-label={missingPrompt ? "Missing question prompt" : "Missing correct answer"}
                                      />
                                    )}
                                    <span className="text-[10px] font-mono font-bold text-white/70">
                                      {item.points} pts
                                    </span>
                                  </div>
                                </div>
                                <p
                                  dir="auto"
                                  className={`text-[11px] truncate ${
                                    missingPrompt ? "text-amber-300/75 italic" : "text-white/65"
                                  }`}
                                >
                                  {item.prompt?.trim() || "Untitled question prompt..."}
                                </p>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Focused Active Question Editor */}
                      <div className="lg:col-span-8 min-w-0">
                        {(() => {
                          const qIndex = Math.min(selectedQuestionIdx, questions.length - 1);
                          const q = questions[qIndex];
                          if (!q) return null;
                          const meta = QUESTION_TYPE_META[q.questionType];
                          return (
                            <div
                              key={q.id || qIndex}
                              className="p-4 sm:p-5 rounded-2xl bg-black/35 border border-white/[0.08] space-y-4"
                            >
                              {/* Question Top Bar */}
                              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/[0.06]">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="w-6 h-6 rounded-lg bg-indigo-500/20 border border-indigo-400/40 text-indigo-200 text-xs font-mono font-bold flex items-center justify-center">
                                    {qIndex + 1}
                                  </span>
                                  <span
                                    className={`px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold border ${meta.badgeClass}`}
                                  >
                                    {meta.label}
                                  </span>
                                  <span className="text-[11px] text-white/40 hidden sm:inline">
                                    {meta.hint}
                                  </span>
                                </div>

                                <div className="flex flex-wrap items-center gap-1.5">
                                  <div className="flex items-center gap-1 bg-white/[0.03] border border-white/10 rounded-xl px-2 py-1">
                                    <span className="text-[10px] font-mono text-white/45">Pts</span>
                                    <input
                                      type="number"
                                      min={0.5}
                                      step="any"
                                      value={q.points}
                                      onChange={(e) =>
                                        updateQuestion(qIndex, { points: Number(e.target.value) || 0 })
                                      }
                                      className="no-number-spinner w-12 bg-transparent text-xs font-mono font-bold text-white focus:outline-none text-center"
                                    />
                                  </div>

                                  <button
                                    type="button"
                                    disabled={qIndex === 0}
                                    onClick={() => setSelectedQuestionIdx((i) => Math.max(0, i - 1))}
                                    title="Previous Question"
                                    className="p-1.5 rounded-lg bg-white/[0.04] hover:bg-white/10 disabled:opacity-30 text-white/75 cursor-pointer"
                                  >
                                    <ChevronLeft size={13} />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={qIndex >= questions.length - 1}
                                    onClick={() =>
                                      setSelectedQuestionIdx((i) => Math.min(questions.length - 1, i + 1))
                                    }
                                    title="Next Question"
                                    className="p-1.5 rounded-lg bg-white/[0.04] hover:bg-white/10 disabled:opacity-30 text-white/75 cursor-pointer"
                                  >
                                    <ChevronRight size={13} />
                                  </button>

                                  <button
                                    type="button"
                                    disabled={hasAttempts || qIndex === 0}
                                    onClick={() => moveQuestion(qIndex, -1)}
                                    title="Move Up"
                                    className="p-1.5 rounded-lg bg-white/[0.04] hover:bg-white/10 disabled:opacity-30 text-white/70 cursor-pointer"
                                  >
                                    <ArrowUp size={13} />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={hasAttempts || qIndex === questions.length - 1}
                                    onClick={() => moveQuestion(qIndex, 1)}
                                    title="Move Down"
                                    className="p-1.5 rounded-lg bg-white/[0.04] hover:bg-white/10 disabled:opacity-30 text-white/70 cursor-pointer"
                                  >
                                    <ArrowDown size={13} />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={hasAttempts}
                                    onClick={() => duplicateQuestion(qIndex)}
                                    title="Duplicate Question"
                                    className="p-1.5 rounded-lg bg-white/[0.04] hover:bg-white/10 disabled:opacity-30 text-white/70 cursor-pointer"
                                  >
                                    <Copy size={13} />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={hasAttempts}
                                    onClick={() => deleteQuestion(qIndex)}
                                    title="Delete Question"
                                    className="p-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 disabled:opacity-30 text-rose-300 cursor-pointer"
                                  >
                                    <Trash2 size={13} />
                                  </button>
                                </div>
                              </div>

                            {/* Prompt */}
                            <div className="space-y-1.5">
                              <label className="text-[10px] font-mono uppercase text-white/45 font-bold block">
                                Question Prompt *
                              </label>
                              <textarea
                                rows={2}
                                dir="auto"
                                value={q.prompt}
                                onChange={(e) => updateQuestion(qIndex, { prompt: e.target.value })}
                                placeholder="Enter the question text..."
                                className="w-full bg-white/[0.03] border border-white/10 rounded-xl px-3.5 py-2.5 text-xs text-white placeholder-white/30 focus:outline-none focus:border-indigo-500 resize-none"
                              />
                            </div>

                            {/* Type-Specific Answer Config */}
                            {(q.questionType === "multiple_choice" || q.questionType === "multiple_select") && (
                              <div className="space-y-2.5">
                                <div className="flex items-center justify-between">
                                  <span className="text-[10px] font-mono uppercase text-white/45 font-bold">
                                    Answer Options (click mark to set correct answer{q.questionType === "multiple_select" ? "s" : ""})
                                  </span>
                                  {q.questionType === "multiple_select" && (
                                    <label className="flex items-center gap-1.5 text-[11px] text-white/70 cursor-pointer">
                                      <input
                                        type="checkbox"
                                        checked={Boolean(q.partialCredit)}
                                        onChange={(e) =>
                                          updateQuestion(qIndex, { partialCredit: e.target.checked })
                                        }
                                        className="accent-indigo-500"
                                      />
                                      <span>Allow partial credit</span>
                                    </label>
                                  )}
                                </div>

                                <div className="space-y-2">
                                  {(q.options || []).map((opt, oIdx) => (
                                    <div key={opt.id || oIdx} className="flex items-center gap-2">
                                      <button
                                        type="button"
                                        onClick={() => toggleOptionCorrect(qIndex, oIdx)}
                                        title={opt.isCorrect ? "Marked as correct" : "Mark as correct"}
                                        className={`w-7 h-7 rounded-lg border flex items-center justify-center shrink-0 cursor-pointer transition-all ${
                                          opt.isCorrect
                                            ? "bg-emerald-500/20 border-emerald-400 text-emerald-300"
                                            : "bg-white/[0.03] border-white/10 text-white/30 hover:text-white/70"
                                        }`}
                                      >
                                        <CheckCircle2 size={14} />
                                      </button>
                                      <input
                                        type="text"
                                        dir="auto"
                                        value={opt.optionText}
                                        onChange={(e) => updateOption(qIndex, oIdx, e.target.value)}
                                        placeholder={`Option ${oIdx + 1}`}
                                        className="flex-1 h-9 bg-white/[0.03] border border-white/10 rounded-xl px-3 text-xs text-white placeholder-white/30 focus:outline-none focus:border-indigo-500"
                                      />
                                      <button
                                        type="button"
                                        disabled={(q.options || []).length <= 2}
                                        onClick={() => removeOption(qIndex, oIdx)}
                                        className="p-1.5 rounded-lg bg-white/[0.04] hover:bg-rose-500/15 disabled:opacity-25 text-white/50 hover:text-rose-300 cursor-pointer"
                                      >
                                        <X size={13} />
                                      </button>
                                    </div>
                                  ))}
                                </div>

                                <button
                                  type="button"
                                  onClick={() => addOption(qIndex)}
                                  className="px-3 py-1.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 text-[11px] font-bold text-white/75 flex items-center gap-1 cursor-pointer"
                                >
                                  <Plus size={12} />
                                  <span>Add Option</span>
                                </button>
                              </div>
                            )}

                            {q.questionType === "true_false" && (
                              <div className="space-y-2">
                                <span className="text-[10px] font-mono uppercase text-white/45 font-bold block">
                                  Correct Answer
                                </span>
                                <div className="flex items-center gap-3">
                                  {[true, false].map((val) => {
                                    const active = q.correctBoolean === val;
                                    return (
                                      <button
                                        key={String(val)}
                                        type="button"
                                        onClick={() => updateQuestion(qIndex, { correctBoolean: val })}
                                        className={`px-4 py-2 rounded-xl border text-xs font-bold cursor-pointer transition-all ${
                                          active
                                            ? "bg-emerald-500/20 border-emerald-400 text-emerald-300"
                                            : "bg-white/[0.03] border-white/10 text-white/60 hover:text-white"
                                        }`}
                                      >
                                        {val ? "True" : "False"}
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            )}

                            {q.questionType === "short_answer" && (
                              <div className="space-y-3">
                                <div className="flex flex-wrap items-center gap-4">
                                  <label className="flex items-center gap-2 text-xs text-white/80 cursor-pointer">
                                    <input
                                      type="checkbox"
                                      checked={q.shortAnswerAutoGrade !== false}
                                      onChange={(e) =>
                                        updateQuestion(qIndex, { shortAnswerAutoGrade: e.target.checked })
                                      }
                                      className="accent-indigo-500"
                                    />
                                    <span>Auto-grade using accepted answers</span>
                                  </label>
                                  {q.shortAnswerAutoGrade !== false && (
                                    <label className="flex items-center gap-2 text-xs text-white/70 cursor-pointer">
                                      <input
                                        type="checkbox"
                                        checked={Boolean(q.shortAnswerCaseSensitive)}
                                        onChange={(e) =>
                                          updateQuestion(qIndex, {
                                            shortAnswerCaseSensitive: e.target.checked,
                                          })
                                        }
                                        className="accent-indigo-500"
                                      />
                                      <span>Case-sensitive matching</span>
                                    </label>
                                  )}
                                </div>

                                {q.shortAnswerAutoGrade !== false ? (
                                  <div className="space-y-1.5">
                                    <label className="text-[10px] font-mono uppercase text-white/45 font-bold block">
                                      Accepted Answers (one per line)
                                    </label>
                                    <textarea
                                      rows={2}
                                      dir="auto"
                                      value={(q.acceptedAnswers || []).join("\n")}
                                      onChange={(e) =>
                                        updateQuestion(qIndex, {
                                          acceptedAnswers: e.target.value.split("\n"),
                                        })
                                      }
                                      placeholder="Enter one or more acceptable answers, one per line..."
                                      className="w-full bg-white/[0.03] border border-white/10 rounded-xl px-3 py-2 text-xs text-white placeholder-white/30 focus:outline-none focus:border-indigo-500 resize-none"
                                    />
                                  </div>
                                ) : (
                                  <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-[11px] text-amber-200">
                                    Student responses for this short-answer question will be queued for manual grading.
                                  </div>
                                )}
                              </div>
                            )}

                            {q.questionType === "descriptive" && (
                              <div className="space-y-1.5">
                                <label className="text-[10px] font-mono uppercase text-white/45 font-bold block">
                                  Instructor Grading Rubric / Reference Criteria (Optional)
                                </label>
                                <textarea
                                  rows={2}
                                  dir="auto"
                                  value={q.gradingRubric || ""}
                                  onChange={(e) =>
                                    updateQuestion(qIndex, { gradingRubric: e.target.value })
                                  }
                                  placeholder="Key points to look for when manually grading this essay response..."
                                  className="w-full bg-white/[0.03] border border-white/10 rounded-xl px-3 py-2 text-xs text-white placeholder-white/30 focus:outline-none focus:border-indigo-500 resize-none"
                                />
                              </div>
                            )}

                            {/* Explanation */}
                            <div className="space-y-1">
                              <label className="text-[10px] font-mono uppercase text-white/40 block">
                                Answer Explanation (shown if correct answers review is enabled)
                              </label>
                              <input
                                type="text"
                                dir="auto"
                                value={q.explanation || ""}
                                onChange={(e) =>
                                  updateQuestion(qIndex, { explanation: e.target.value })
                                }
                                placeholder="Optional explanation displayed after result release..."
                                className="w-full h-9 bg-white/[0.02] border border-white/10 rounded-xl px-3 text-xs text-white/80 placeholder-white/25 focus:outline-none focus:border-indigo-500"
                              />
                            </div>
                          </div>
                          );
                        })()}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* TAB 3: EXAM SETTINGS */}
              {activeTab === "settings" && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  {[
                    {
                      label: "Randomize Question Order",
                      desc: "Each student receives questions in a shuffled order.",
                      value: randomizeQuestions,
                      onChange: setRandomizeQuestions,
                    },
                    {
                      label: "Randomize Answer Options",
                      desc: "Shuffle choice order in Multiple Choice & Multiple Select questions.",
                      value: randomizeOptions,
                      onChange: setRandomizeOptions,
                    },
                    {
                      label: "Allow Back Navigation",
                      desc: "Allow students to return to earlier questions before submitting.",
                      value: allowBackNavigation,
                      onChange: setAllowBackNavigation,
                    },
                    {
                      label: "Show Immediate Results (Objective Exams)",
                      desc: "Release auto-graded scores immediately on submission when no manual grading is required.",
                      value: showImmediateResults,
                      onChange: setShowImmediateResults,
                    },
                    {
                      label: "Show Correct Answers After Release",
                      desc: "Reveal answer keys and explanations once results are published.",
                      value: showCorrectAnswers,
                      onChange: setShowCorrectAnswers,
                    },
                    {
                      label: "Require Teacher Grading Before Publication",
                      desc: "Hold student results in Pending Evaluation until instructor reviews and publishes.",
                      value: requireTeacherGrading || hasManualQuestions,
                      disabled: hasManualQuestions,
                      onChange: setRequireTeacherGrading,
                    },
                    {
                      label: "Allow Late Submissions",
                      desc: "Allow students to start and submit after the End Date (marked as Late).",
                      value: allowLateSubmissions,
                      onChange: setAllowLateSubmissions,
                    },
                    {
                      label: "Partial Credit on Multiple Select",
                      desc: "Award proportional points for partially correct multi-select selections.",
                      value: partialCreditMultiSelect,
                      onChange: setPartialCreditMultiSelect,
                    },
                  ].map((item, idx) => (
                    <label
                      key={idx}
                      className={`p-4 rounded-2xl border transition-all flex items-start justify-between gap-3 cursor-pointer ${
                        item.value
                          ? "bg-indigo-500/10 border-indigo-500/35"
                          : "bg-white/[0.02] border-white/[0.06]"
                      }`}
                    >
                      <div className="space-y-1">
                        <span className="text-xs font-bold text-white block">{item.label}</span>
                        <span className="text-[11px] text-white/50 block leading-relaxed">
                          {item.desc}
                        </span>
                      </div>
                      <input
                        type="checkbox"
                        disabled={item.disabled}
                        checked={item.value}
                        onChange={(e) => item.onChange(e.target.checked)}
                        className="mt-1 w-4 h-4 accent-indigo-500 shrink-0"
                      />
                    </label>
                  ))}
                </div>
              )}

              {/* TAB 4: PREVIEW EXAM (Client-side preview only) */}
              {activeTab === "preview" && (
                <div className="space-y-5">
                  <div className="p-4 rounded-2xl bg-indigo-500/10 border border-indigo-500/25 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <span className="text-[10px] font-mono uppercase text-indigo-300 font-bold block">
                        Read-Only Student Preview Mode (No Attempt Created)
                      </span>
                      <h4 dir="auto" className="text-sm font-extrabold text-white mt-0.5">
                        {title || "Untitled Exam"} — {selectedCourseTitle}
                      </h4>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono text-white/75">
                      <span>Duration: {durationMinutes}m</span>
                      <span>Total: {maxPoints} pts</span>
                      <span>Pass: {passingScore} pts</span>
                      <span>Attempts: {maxAttempts}</span>
                    </div>
                  </div>

                  {instructions && (
                    <div className="p-4 rounded-2xl bg-white/[0.02] border border-white/[0.06] text-xs text-white/80 whitespace-pre-wrap" dir="auto">
                      <strong className="block text-[10px] font-mono uppercase text-white/45 mb-1">
                        Instructions
                      </strong>
                      {instructions}
                    </div>
                  )}

                  {questions.length === 0 ? (
                    <div className="p-10 text-center rounded-2xl border border-dashed border-white/10 text-xs text-white/45">
                      Add at least one question in Tab 2 to preview the student exam interface.
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {(() => {
                        const safeIdx = Math.min(previewIdx, questions.length - 1);
                        const pq = questions[safeIdx];
                        const pAns = previewAnswers[pq.id || String(safeIdx)] || {};
                        return (
                          <div className="p-5 rounded-2xl bg-black/40 border border-white/[0.08] space-y-4">
                            <div className="flex items-center justify-between text-xs font-mono text-white/55">
                              <span>
                                Question {safeIdx + 1} of {questions.length}
                              </span>
                              <span>{pq.points} pts</span>
                            </div>

                            <p dir="auto" className="text-sm font-bold text-white leading-relaxed">
                              {pq.prompt || "(No question prompt entered yet)"}
                            </p>

                            {(pq.questionType === "multiple_choice" ||
                              pq.questionType === "multiple_select") && (
                              <div className="space-y-2">
                                {(pq.options || []).map((opt, oi) => {
                                  const selectedIds: string[] = pAns.selectedOptionIds || [];
                                  const checked = selectedIds.includes(opt.id || String(oi));
                                  return (
                                    <button
                                      key={opt.id || oi}
                                      type="button"
                                      onClick={() => {
                                        const key = pq.id || String(safeIdx);
                                        const oid = opt.id || String(oi);
                                        const nextIds =
                                          pq.questionType === "multiple_choice"
                                            ? [oid]
                                            : checked
                                              ? selectedIds.filter((x) => x !== oid)
                                              : [...selectedIds, oid];
                                        setPreviewAnswers((prev) => ({
                                          ...prev,
                                          [key]: { selectedOptionIds: nextIds },
                                        }));
                                      }}
                                      className={`w-full text-left p-3 rounded-xl border text-xs flex items-center gap-3 cursor-pointer ${
                                        checked
                                          ? "bg-indigo-500/15 border-indigo-400 text-white"
                                          : "bg-white/[0.02] border-white/10 text-white/75"
                                      }`}
                                    >
                                      <span className="w-4 h-4 rounded-full border border-white/30 flex items-center justify-center shrink-0">
                                        {checked && (
                                          <span className="w-2 h-2 rounded-full bg-indigo-400" />
                                        )}
                                      </span>
                                      <span dir="auto">{opt.optionText || `Option ${oi + 1}`}</span>
                                    </button>
                                  );
                                })}
                              </div>
                            )}

                            {pq.questionType === "true_false" && (
                              <div className="flex gap-3">
                                {[true, false].map((bVal) => (
                                  <button
                                    key={String(bVal)}
                                    type="button"
                                    onClick={() =>
                                      setPreviewAnswers((prev) => ({
                                        ...prev,
                                        [pq.id || String(safeIdx)]: { booleanAnswer: bVal },
                                      }))
                                    }
                                    className={`px-5 py-2.5 rounded-xl border text-xs font-bold cursor-pointer ${
                                      pAns.booleanAnswer === bVal
                                        ? "bg-indigo-500/20 border-indigo-400 text-white"
                                        : "bg-white/[0.02] border-white/10 text-white/70"
                                    }`}
                                  >
                                    {bVal ? "True" : "False"}
                                  </button>
                                ))}
                              </div>
                            )}

                            {(pq.questionType === "short_answer" ||
                              pq.questionType === "descriptive") && (
                              <textarea
                                rows={pq.questionType === "descriptive" ? 5 : 2}
                                dir="auto"
                                value={pAns.textAnswer || ""}
                                onChange={(e) =>
                                  setPreviewAnswers((prev) => ({
                                    ...prev,
                                    [pq.id || String(safeIdx)]: { textAnswer: e.target.value },
                                  }))
                                }
                                placeholder="Student response input preview..."
                                className="w-full bg-white/[0.03] border border-white/10 rounded-xl px-3.5 py-2.5 text-xs text-white placeholder-white/30 focus:outline-none focus:border-indigo-500"
                              />
                            )}

                            <div className="flex items-center justify-between pt-3 border-t border-white/[0.06]">
                              <button
                                type="button"
                                disabled={!allowBackNavigation || safeIdx === 0}
                                onClick={() => setPreviewIdx((i) => Math.max(0, i - 1))}
                                className="px-4 py-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] disabled:opacity-35 text-xs font-bold text-white cursor-pointer"
                              >
                                Previous
                              </button>
                              <button
                                type="button"
                                disabled={safeIdx >= questions.length - 1}
                                onClick={() =>
                                  setPreviewIdx((i) => Math.min(questions.length - 1, i + 1))
                                }
                                className="px-4 py-2 rounded-xl bg-indigo-500 hover:bg-indigo-400 disabled:opacity-35 text-xs font-bold text-white cursor-pointer"
                              >
                                Next Question
                              </button>
                            </div>
                          </div>
                        );
                      })()}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-6 py-4 border-t border-white/[0.08] bg-white/[0.015] flex flex-wrap items-center justify-between gap-3">
          <div className="text-[11px] font-mono text-white/45">
            {questions.length} question(s) · {totalQuestionPoints} / {numericMaxPoints || 0} pts
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={requestClose}
              disabled={isSaving}
              className="px-4 py-2 rounded-xl border border-white/10 text-xs font-bold text-white/70 hover:text-white cursor-pointer"
            >
              Cancel
            </button>

            <button
              type="button"
              disabled={isSaving || isLoading}
              onClick={() => handleSave("draft")}
              className="px-4 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer"
            >
              <Save size={13} />
              <span>Save Draft</span>
            </button>

            {role === "admin" ? (
              <>
                {status === "Published" && (
                  <button
                    type="button"
                    disabled={isSaving || isLoading}
                    onClick={() => handleSave("close")}
                    className="px-4 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-300 text-xs font-bold cursor-pointer"
                  >
                    Close Exam
                  </button>
                )}
                <button
                  type="button"
                  disabled={isSaving || isLoading}
                  onClick={() => handleSave("publish")}
                  className="px-5 py-2 rounded-xl bg-indigo-500 hover:bg-indigo-400 text-white text-xs font-bold flex items-center gap-1.5 shadow-lg shadow-indigo-500/20 cursor-pointer"
                >
                  <CheckCircle2 size={14} />
                  <span>{status === "Published" ? "Save & Keep Published" : "Publish Exam"}</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={isSaving || isLoading}
                onClick={() =>
                  handleSave(status === "Published" ? "publish" : "submit_approval")
                }
                className="px-5 py-2 rounded-xl bg-indigo-500 hover:bg-indigo-400 text-white text-xs font-bold flex items-center gap-1.5 shadow-lg shadow-indigo-500/20 cursor-pointer"
              >
                <Send size={13} />
                <span>
                  {status === "Published" ? "Save Changes" : "Submit for Admin Approval"}
                </span>
              </button>
            )}
          </div>
        </div>

        {/* Unsaved Changes Discard Confirmation */}
        {showDiscardConfirm && (
          <div
            data-exam-discard-confirm="true"
            className="absolute inset-0 z-20 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-full max-w-sm rounded-2xl bg-[#101219] border border-white/15 p-5 space-y-4 shadow-2xl">
              <div className="flex items-start gap-3">
                <div className="p-2 rounded-xl bg-amber-500/15 text-amber-400 shrink-0">
                  <AlertCircle size={18} />
                </div>
                <div className="space-y-1">
                  <h4 className="text-sm font-bold text-white">Discard Unsaved Changes?</h4>
                  <p className="text-xs text-white/60 leading-relaxed">
                    You have unsaved changes in this exam. Closing now will discard them.
                  </p>
                </div>
              </div>
              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowDiscardConfirm(false)}
                  className="px-4 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-xs font-bold text-white cursor-pointer"
                >
                  Keep Editing
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowDiscardConfirm(false);
                    onClose();
                  }}
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-bold text-white cursor-pointer"
                >
                  Discard Changes
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );

  return typeof document !== "undefined" ? createPortal(modalContent, document.body) : null;
}
