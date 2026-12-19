import crypto from "crypto";
import { query, getDbPool } from "../db/pool";

export type ExamQuestionType =
  | "multiple_choice"
  | "multiple_select"
  | "true_false"
  | "short_answer"
  | "descriptive";

export const VALID_QUESTION_TYPES: ExamQuestionType[] = [
  "multiple_choice",
  "multiple_select",
  "true_false",
  "short_answer",
  "descriptive",
];

export interface ExamOptionDTO {
  id?: string;
  optionText: string;
  isCorrect: boolean;
  sortOrder?: number;
}

export interface ExamQuestionDTO {
  id?: string;
  questionType: ExamQuestionType;
  prompt: string;
  points: number;
  sortOrder?: number;
  isRequired?: boolean;
  correctBoolean?: boolean | null;
  acceptedAnswers?: string[];
  shortAnswerCaseSensitive?: boolean;
  shortAnswerAutoGrade?: boolean;
  partialCredit?: boolean;
  gradingRubric?: string | null;
  explanation?: string | null;
  options?: ExamOptionDTO[];
}

export function parseJsonSafe<T>(val: any, fallback: T): T {
  if (val === null || val === undefined || val === "") return fallback;
  if (typeof val !== "string") return val as T;
  try {
    return JSON.parse(val) as T;
  } catch {
    return fallback;
  }
}

function isValidDateTimeParts(y: number, m: number, d: number, hh = 0, mm = 0, ss = 0): boolean {
  if (m < 1 || m > 12 || d < 1 || d > 31 || hh < 0 || hh > 23 || mm < 0 || mm > 59 || ss < 0 || ss > 59) {
    return false;
  }
  const check = new Date(Date.UTC(y, m - 1, d, hh, mm, ss));
  return (
    !isNaN(check.getTime()) &&
    check.getUTCFullYear() === y &&
    check.getUTCMonth() === m - 1 &&
    check.getUTCDate() === d &&
    check.getUTCHours() === hh &&
    check.getUTCMinutes() === mm &&
    check.getUTCSeconds() === ss
  );
}

/**
 * Extracts the wall-clock calendar date (YYYY-MM-DD) from an offset-aware ISO timestamp
 * (e.g. `2026-12-20T23:30:00+03:30` -> `2026-12-20`) so fallback due_date does not shift
 * across midnight when converted to UTC.
 */
export function extractOffsetDateYmd(input: any): string | null {
  if (input === null || input === undefined) return null;
  const raw = String(input).trim();
  const m = raw.match(/^(\d{4})-(\d{2})-(\d{2})[T ]\d{2}:\d{2}(?::\d{2})?(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?$/i);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (!isValidDateTimeParts(y, mo, d)) return null;
  return `${m[1]}-${m[2]}-${m[3]}`;
}

export function toSqlDateTime(input: any): string | null {
  if (input === null || input === undefined || String(input).trim() === "") return null;
  if (input instanceof Date) {
    return isNaN(input.getTime()) ? null : input.toISOString().slice(0, 19).replace("T", " ");
  }
  const raw = String(input).trim();

  // Date-only YYYY-MM-DD
  const dateOnlyMatch = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (dateOnlyMatch) {
    const [, y, mo, d] = dateOnlyMatch;
    if (!isValidDateTimeParts(Number(y), Number(mo), Number(d))) return null;
    return `${y}-${mo}-${d} 00:00:00`;
  }

  // Naive YYYY-MM-DD HH:MM(:SS)? or YYYY-MM-DDTHH:MM(:SS)? (no offset -> treat strictly as UTC)
  const naiveMatch = raw.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (naiveMatch) {
    const [, y, mo, d, hh, mm, ss = "00"] = naiveMatch;
    if (!isValidDateTimeParts(Number(y), Number(mo), Number(d), Number(hh), Number(mm), Number(ss))) {
      return null;
    }
    return `${y}-${mo}-${d} ${hh}:${mm}:${ss}`;
  }

  // Offset-aware ISO 8601 (e.g. 2026-12-20T14:30:00+03:30 or 2026-12-20T11:00:00.000Z)
  const isoMatch = raw.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?(Z|[+-]\d{2}:?\d{2})$/i);
  if (isoMatch) {
    const [, y, mo, d, hh, mm, ss = "00"] = isoMatch;
    if (!isValidDateTimeParts(Number(y), Number(mo), Number(d), Number(hh), Number(mm), Number(ss))) {
      return null;
    }
    const offsetRaw = isoMatch[7].toUpperCase();
    const normalizedOffset = offsetRaw === "Z"
      ? "Z"
      : offsetRaw.includes(":")
        ? offsetRaw
        : `${offsetRaw.slice(0, 3)}:${offsetRaw.slice(3)}`;
    if (normalizedOffset !== "Z") {
      const offH = Number(normalizedOffset.slice(1, 3));
      const offM = Number(normalizedOffset.slice(4, 6));
      if (offH > 14 || offM > 59) return null;
    }
    const dt = new Date(`${y}-${mo}-${d}T${hh}:${mm}:${ss}${normalizedOffset}`);
    return isNaN(dt.getTime()) ? null : dt.toISOString().slice(0, 19).replace("T", " ");
  }

  return null;
}

export function dbDateTimeToIso(val: any): string | null {
  if (!val) return null;
  if (val instanceof Date) {
    return isNaN(val.getTime()) ? null : val.toISOString();
  }
  const s = String(val).trim();
  if (!s) return null;
  const sqlMatch = s.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (sqlMatch) {
    const [, y, mo, d, hh, mm, ss = "00"] = sqlMatch;
    if (!isValidDateTimeParts(Number(y), Number(mo), Number(d), Number(hh), Number(mm), Number(ss))) {
      return null;
    }
    const dt = new Date(`${y}-${mo}-${d}T${hh}:${mm}:${ss}.000Z`);
    return isNaN(dt.getTime()) ? null : dt.toISOString();
  }
  const dt = new Date(s);
  return isNaN(dt.getTime()) ? null : dt.toISOString();
}

export function dbDateToYmd(val: any): string {
  if (!val) return "";
  if (val instanceof Date) return isNaN(val.getTime()) ? "" : val.toISOString().split("T")[0];
  return String(val).split("T")[0].split(" ")[0];
}

function roundScore(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function shuffleArray<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function formatExamRowBase(r: any) {
  const maxPoints = Number(r.max_points ?? 100);
  const passingScore =
    r.passing_score !== null && r.passing_score !== undefined
      ? Number(r.passing_score)
      : roundScore((maxPoints * Number(r.pass_percentage ?? 60)) / 100);
  const passPercentage =
    maxPoints > 0 ? Math.round((passingScore / maxPoints) * 100) : Number(r.pass_percentage ?? 60);

  return {
    id: String(r.id),
    title: r.title || "",
    description: r.description || "",
    instructions: r.instructions || "",
    examType: r.exam_type || "Quiz",
    courseId: String(r.course_id || ""),
    courseTitle: r.course_title || "Course",
    teacherId: r.teacher_id || r.course_teacher_id || null,
    teacherName: r.teacher_name || "Instructor",
    durationMinutes: Number(r.duration_minutes ?? 60),
    dueDate: dbDateToYmd(r.due_date),
    startAt: dbDateTimeToIso(r.start_at),
    endAt: dbDateTimeToIso(r.end_at),
    maxPoints,
    passingScore,
    passPercentage,
    maxAttempts: Math.max(1, Number(r.max_attempts ?? 1)),
    randomizeQuestions: Boolean(Number(r.randomize_questions || 0)),
    randomizeOptions: Boolean(Number(r.randomize_options || 0)),
    allowBackNavigation: r.allow_back_navigation === undefined || r.allow_back_navigation === null
      ? true
      : Boolean(Number(r.allow_back_navigation)),
    showCorrectAnswers: Boolean(Number(r.show_correct_answers || 0)),
    showImmediateResults: r.show_immediate_results === undefined || r.show_immediate_results === null
      ? true
      : Boolean(Number(r.show_immediate_results)),
    requireTeacherGrading: Boolean(Number(r.require_teacher_grading || 0)),
    allowLateSubmissions: Boolean(Number(r.allow_late_submissions || 0)),
    partialCreditMultiSelect: Boolean(Number(r.partial_credit_multi_select || 0)),
    status: r.status || "Draft",
    approvalStatus: r.approval_status || "Approved",
    approvalNotes: r.approval_notes || "",
    resultsPublished: Boolean(Number(r.results_published || 0)),
    createdBy: r.created_by || null,
    createdByRole: r.created_by_role || null,
    publishedAt: dbDateTimeToIso(r.published_at),
    createdAt: dbDateTimeToIso(r.created_at),
    updatedAt: dbDateTimeToIso(r.updated_at),
  };
}

export async function getExamStatsMap(examIds: string[]) {
  const stats = new Map<string, {
    questionsCount: number;
    totalQuestionPoints: number;
    attemptsCount: number;
    inProgressCount: number;
    pendingGradingCount: number;
    gradedCount: number;
    avgScore: number | null;
    passRate: number | null;
  }>();

  if (examIds.length === 0) return stats;

  for (const id of examIds) {
    stats.set(id, {
      questionsCount: 0,
      totalQuestionPoints: 0,
      attemptsCount: 0,
      inProgressCount: 0,
      pendingGradingCount: 0,
      gradedCount: 0,
      avgScore: null,
      passRate: null,
    });
  }

  const placeholders = examIds.map(() => "?").join(",");

  const [qRows]: [any[], any] = await query(
    `SELECT exam_id, COUNT(*) as q_count, COALESCE(SUM(points), 0) as sum_points
     FROM exam_questions
     WHERE exam_id IN (${placeholders})
     GROUP BY exam_id`,
    examIds
  ).catch(() => [[], null]);

  for (const r of qRows || []) {
    const entry = stats.get(String(r.exam_id));
    if (entry) {
      entry.questionsCount = Number(r.q_count || 0);
      entry.totalQuestionPoints = roundScore(Number(r.sum_points || 0));
    }
  }

  const [aRows]: [any[], any] = await query(
    `SELECT exam_id, status, results_released, total_score, passed
     FROM exam_attempts
     WHERE exam_id IN (${placeholders})`,
    examIds
  ).catch(() => [[], null]);

  const byExam = new Map<string, any[]>();
  for (const r of aRows || []) {
    const eid = String(r.exam_id);
    if (!byExam.has(eid)) byExam.set(eid, []);
    byExam.get(eid)!.push(r);
  }

  // Fallback for legacy exam_submissions without linked attempt_id
  const [legacyRows]: [any[], any] = await query(
    `SELECT exam_id, score, passed, status, results_released
     FROM exam_submissions
     WHERE exam_id IN (${placeholders}) AND (attempt_id IS NULL OR attempt_id = '')`,
    examIds
  ).catch(() => [[], null]);

  for (const eid of examIds) {
    const entry = stats.get(eid)!;
    const attempts = byExam.get(eid) || [];
    const legacy = (legacyRows || []).filter((l: any) => String(l.exam_id) === eid);

    if (attempts.length > 0) {
      entry.inProgressCount = attempts.filter((a) => a.status === "In Progress").length;
      const submitted = attempts.filter((a) => a.status !== "In Progress");
      entry.attemptsCount = submitted.length;
      entry.pendingGradingCount = submitted.filter((a) => a.status === "Pending Evaluation" || !Number(a.results_released)).length;
      const released = submitted.filter((a) => Number(a.results_released) === 1 || a.status === "Graded");
      entry.gradedCount = released.length;
      if (released.length > 0) {
        const sumScore = released.reduce((acc, a) => acc + Number(a.total_score || 0), 0);
        const passedCount = released.filter((a) => Number(a.passed) === 1).length;
        entry.avgScore = roundScore(sumScore / released.length);
        entry.passRate = Math.round((passedCount / released.length) * 100);
      }
    } else if (legacy.length > 0) {
      entry.attemptsCount = legacy.length;
      const gradedLegacy = legacy.filter((l) => l.status === "Graded" && l.score !== null && l.score !== undefined);
      entry.gradedCount = gradedLegacy.length;
      entry.pendingGradingCount = legacy.length - gradedLegacy.length;
      if (gradedLegacy.length > 0) {
        const sumScore = gradedLegacy.reduce((acc, l) => acc + Number(l.score || 0), 0);
        const passedCount = gradedLegacy.filter((l) => Number(l.passed) === 1).length;
        entry.avgScore = roundScore(sumScore / gradedLegacy.length);
        entry.passRate = Math.round((passedCount / gradedLegacy.length) * 100);
      }
    }
  }

  return stats;
}

export async function getExamWithQuestions(examId: string) {
  const [rows]: [any[], any] = await query(
    `SELECT e.*, c.title as course_title, c.teacher_id as course_teacher_id, u.name as teacher_name
     FROM exams e
     LEFT JOIN courses c ON e.course_id = c.id
     LEFT JOIN users u ON COALESCE(e.teacher_id, c.teacher_id) = u.id
     WHERE e.id = ? AND e.deleted_at IS NULL
     LIMIT 1`,
    [examId]
  );
  if (rows.length === 0) return null;

  const base = formatExamRowBase(rows[0]);

  const [qRows]: [any[], any] = await query(
    `SELECT * FROM exam_questions WHERE exam_id = ? ORDER BY sort_order ASC, created_at ASC`,
    [examId]
  );

  const [optRows]: [any[], any] = await query(
    `SELECT * FROM exam_question_options WHERE exam_id = ? ORDER BY sort_order ASC, created_at ASC`,
    [examId]
  );

  const optsByQ = new Map<string, any[]>();
  for (const o of optRows || []) {
    const qid = String(o.question_id);
    if (!optsByQ.has(qid)) optsByQ.set(qid, []);
    optsByQ.get(qid)!.push({
      id: String(o.id),
      optionText: o.option_text || "",
      isCorrect: Boolean(Number(o.is_correct || 0)),
      sortOrder: Number(o.sort_order ?? 0),
    });
  }

  const questions = (qRows || []).map((q: any) => ({
    id: String(q.id),
    questionType: (q.question_type || "multiple_choice") as ExamQuestionType,
    prompt: q.prompt || "",
    points: Number(q.points ?? 1),
    sortOrder: Number(q.sort_order ?? 0),
    isRequired: q.is_required === undefined || q.is_required === null ? true : Boolean(Number(q.is_required)),
    correctBoolean:
      q.correct_boolean === null || q.correct_boolean === undefined ? null : Boolean(Number(q.correct_boolean)),
    acceptedAnswers: parseJsonSafe<string[]>(q.accepted_answers_json, []),
    shortAnswerCaseSensitive: Boolean(Number(q.short_answer_case_sensitive || 0)),
    shortAnswerAutoGrade:
      q.short_answer_auto_grade === undefined || q.short_answer_auto_grade === null
        ? true
        : Boolean(Number(q.short_answer_auto_grade)),
    partialCredit: Boolean(Number(q.partial_credit || 0)),
    gradingRubric: q.grading_rubric || "",
    explanation: q.explanation || "",
    options: optsByQ.get(String(q.id)) || [],
  }));

  const statsMap = await getExamStatsMap([examId]);
  const stats = statsMap.get(examId)!;

  return {
    ...base,
    questions,
    ...stats,
  };
}

export function sanitizeExamForStudent(fullExam: any, attemptOrder?: { questionOrder?: string[]; optionOrder?: Record<string, string[]> }) {
  let questions = Array.isArray(fullExam.questions) ? [...fullExam.questions] : [];

  if (attemptOrder?.questionOrder && attemptOrder.questionOrder.length > 0) {
    const pos = new Map<string, number>();
    attemptOrder.questionOrder.forEach((qid, idx) => pos.set(String(qid), idx));
    questions.sort((a, b) => (pos.get(a.id) ?? 9999) - (pos.get(b.id) ?? 9999));
  }

  const sanitizedQuestions = questions.map((q: any) => {
    let opts = Array.isArray(q.options) ? [...q.options] : [];
    const optOrder = attemptOrder?.optionOrder?.[q.id];
    if (Array.isArray(optOrder) && optOrder.length > 0) {
      const pos = new Map<string, number>();
      optOrder.forEach((oid, idx) => pos.set(String(oid), idx));
      opts.sort((a, b) => (pos.get(a.id) ?? 9999) - (pos.get(b.id) ?? 9999));
    }

    return {
      id: q.id,
      questionType: q.questionType,
      prompt: q.prompt,
      points: q.points,
      sortOrder: q.sortOrder,
      isRequired: q.isRequired,
      options: opts.map((o: any) => ({
        id: o.id,
        optionText: o.optionText,
        sortOrder: o.sortOrder,
      })),
    };
  });

  return {
    id: fullExam.id,
    title: fullExam.title,
    description: fullExam.description,
    instructions: fullExam.instructions,
    examType: fullExam.examType,
    courseId: fullExam.courseId,
    courseTitle: fullExam.courseTitle,
    teacherName: fullExam.teacherName,
    durationMinutes: fullExam.durationMinutes,
    dueDate: fullExam.dueDate,
    startAt: fullExam.startAt,
    endAt: fullExam.endAt,
    maxPoints: fullExam.maxPoints,
    passingScore: fullExam.passingScore,
    passPercentage: fullExam.passPercentage,
    maxAttempts: fullExam.maxAttempts,
    allowBackNavigation: fullExam.allowBackNavigation,
    showCorrectAnswers: fullExam.showCorrectAnswers,
    showImmediateResults: fullExam.showImmediateResults,
    requireTeacherGrading: fullExam.requireTeacherGrading,
    allowLateSubmissions: fullExam.allowLateSubmissions,
    questionsCount: sanitizedQuestions.length,
    questions: sanitizedQuestions,
  };
}

export function validateExamPayload(
  payload: any,
  opts: { requireComplete: boolean }
): { valid: boolean; message?: string; normalized?: any } {
  const title = String(payload?.title || "").trim();
  const courseId = String(payload?.courseId || "").trim();

  if (!title) {
    return { valid: false, message: "Exam title is required." };
  }
  if (!courseId) {
    return { valid: false, message: "Please select an associated course." };
  }

  const durationMinutes = Number(payload?.durationMinutes ?? 60);
  if (!Number.isFinite(durationMinutes) || durationMinutes < 1 || durationMinutes > 1440) {
    return { valid: false, message: "Duration must be between 1 and 1440 minutes." };
  }

  const maxPoints = Number(payload?.maxPoints ?? 100);
  if (!Number.isFinite(maxPoints) || maxPoints <= 0 || maxPoints > 10000) {
    return { valid: false, message: "Total exam score must be greater than 0." };
  }

  let passingScore: number;
  if (payload?.passingScore !== undefined && payload?.passingScore !== null && payload?.passingScore !== "") {
    passingScore = Number(payload.passingScore);
  } else {
    const pct = Number(payload?.passPercentage ?? 60);
    passingScore = roundScore((maxPoints * pct) / 100);
  }
  if (!Number.isFinite(passingScore) || passingScore < 0 || passingScore > maxPoints) {
    return { valid: false, message: `Passing score must be between 0 and ${maxPoints}.` };
  }
  const passPercentage = maxPoints > 0 ? Math.round((passingScore / maxPoints) * 100) : 60;

  const maxAttempts = Number(payload?.maxAttempts ?? 1);
  if (!Number.isInteger(maxAttempts) || maxAttempts < 1 || maxAttempts > 100) {
    return { valid: false, message: "Maximum attempts must be an integer between 1 and 100." };
  }

  const startAtSql = toSqlDateTime(payload?.startAt);
  const endAtSql = toSqlDateTime(payload?.endAt);
  if (payload?.startAt && !startAtSql) {
    return { valid: false, message: "Invalid start date/time format." };
  }
  if (payload?.endAt && !endAtSql) {
    return { valid: false, message: "Invalid end date/time format." };
  }
  if (startAtSql && endAtSql) {
    const startMs = new Date(`${startAtSql.replace(" ", "T")}Z`).getTime();
    const endMs = new Date(`${endAtSql.replace(" ", "T")}Z`).getTime();
    if (endMs <= startMs) {
      return { valid: false, message: "Exam end date/time must be after the start date/time." };
    }
  }

  const rawQuestions = Array.isArray(payload?.questions) ? payload.questions : [];
  const normalizedQuestions: ExamQuestionDTO[] = [];

  for (let i = 0; i < rawQuestions.length; i++) {
    const q = rawQuestions[i];
    const qType = String(q?.questionType || "multiple_choice") as ExamQuestionType;
    if (!VALID_QUESTION_TYPES.includes(qType)) {
      return { valid: false, message: `Question #${i + 1} has an unsupported type "${qType}".` };
    }

    const prompt = String(q?.prompt || "").trim();
    const points = Number(q?.points ?? 0);

    if (opts.requireComplete) {
      if (!prompt) {
        return { valid: false, message: `Question #${i + 1} must have question text.` };
      }
      if (!Number.isFinite(points) || points <= 0) {
        return { valid: false, message: `Question #${i + 1} must have points greater than 0.` };
      }
    }

    const rawOptions = Array.isArray(q?.options) ? q.options : [];
    const normalizedOptions: ExamOptionDTO[] = rawOptions
      .map((o: any, oIdx: number) => ({
        id: o?.id ? String(o.id) : undefined,
        optionText: String(o?.optionText || "").trim(),
        isCorrect: Boolean(o?.isCorrect),
        sortOrder: oIdx,
      }))
      .filter((o: ExamOptionDTO) => (opts.requireComplete ? true : o.optionText.length > 0 || rawOptions.length > 0));

    if (opts.requireComplete) {
      if (qType === "multiple_choice") {
        if (normalizedOptions.length < 2 || normalizedOptions.some((o) => !o.optionText)) {
          return {
            valid: false,
            message: `Question #${i + 1} (Multiple Choice) requires at least 2 non-empty options.`,
          };
        }
        const correctCount = normalizedOptions.filter((o) => o.isCorrect).length;
        if (correctCount !== 1) {
          return {
            valid: false,
            message: `Question #${i + 1} (Multiple Choice) must have exactly 1 correct option.`,
          };
        }
      } else if (qType === "multiple_select") {
        if (normalizedOptions.length < 2 || normalizedOptions.some((o) => !o.optionText)) {
          return {
            valid: false,
            message: `Question #${i + 1} (Multiple Select) requires at least 2 non-empty options.`,
          };
        }
        const correctCount = normalizedOptions.filter((o) => o.isCorrect).length;
        if (correctCount < 1) {
          return {
            valid: false,
            message: `Question #${i + 1} (Multiple Select) must have at least 1 correct option.`,
          };
        }
      } else if (qType === "true_false") {
        if (q?.correctBoolean !== true && q?.correctBoolean !== false) {
          return {
            valid: false,
            message: `Question #${i + 1} (True / False) must specify whether True or False is correct.`,
          };
        }
      } else if (qType === "short_answer") {
        const autoGrade = q?.shortAnswerAutoGrade !== false;
        const accepted = (Array.isArray(q?.acceptedAnswers) ? q.acceptedAnswers : [])
          .map((a: any) => String(a || "").trim())
          .filter(Boolean);
        if (autoGrade && accepted.length === 0) {
          return {
            valid: false,
            message: `Question #${i + 1} (Short Answer with auto-grading) requires at least 1 accepted answer.`,
          };
        }
      }
    }

    const acceptedAnswers = (Array.isArray(q?.acceptedAnswers) ? q.acceptedAnswers : [])
      .map((a: any) => String(a || "").trim())
      .filter(Boolean);

    normalizedQuestions.push({
      id: q?.id ? String(q.id) : undefined,
      questionType: qType,
      prompt: prompt || `Question ${i + 1}`,
      points: Number.isFinite(points) && points > 0 ? roundScore(points) : 1,
      sortOrder: i,
      isRequired: q?.isRequired !== false,
      correctBoolean:
        qType === "true_false"
          ? q?.correctBoolean === true
            ? true
            : q?.correctBoolean === false
              ? false
              : null
          : null,
      acceptedAnswers,
      shortAnswerCaseSensitive: Boolean(q?.shortAnswerCaseSensitive),
      shortAnswerAutoGrade: q?.shortAnswerAutoGrade !== false,
      partialCredit: Boolean(q?.partialCredit),
      gradingRubric: q?.gradingRubric ? String(q.gradingRubric).trim() : null,
      explanation: q?.explanation ? String(q.explanation).trim() : null,
      options: normalizedOptions,
    });
  }

  if (opts.requireComplete) {
    if (normalizedQuestions.length === 0) {
      return {
        valid: false,
        message: "Cannot publish an exam without at least 1 question. Add questions or save as Draft.",
      };
    }
    const sumPoints = roundScore(normalizedQuestions.reduce((acc, q) => acc + Number(q.points || 0), 0));
    if (Math.abs(sumPoints - roundScore(maxPoints)) > 0.01) {
      return {
        valid: false,
        message: `Sum of question points (${sumPoints}) must equal the exam Total Score (${maxPoints}) before publishing.`,
      };
    }
  }

  const dueDate =
    payload?.dueDate && String(payload.dueDate).trim()
      ? String(payload.dueDate).trim().slice(0, 10)
      : extractOffsetDateYmd(payload?.endAt) || (endAtSql ? endAtSql.slice(0, 10) : null);

  return {
    valid: true,
    normalized: {
      title,
      courseId,
      teacherId: payload?.teacherId ? String(payload.teacherId) : null,
      description: String(payload?.description || "").trim(),
      instructions: String(payload?.instructions || "").trim(),
      examType: String(payload?.examType || "Quiz").trim() || "Quiz",
      durationMinutes: Math.round(durationMinutes),
      dueDate,
      startAtSql,
      endAtSql,
      maxPoints: roundScore(maxPoints),
      passingScore: roundScore(passingScore),
      passPercentage,
      maxAttempts,
      randomizeQuestions: payload?.randomizeQuestions ? 1 : 0,
      randomizeOptions: payload?.randomizeOptions ? 1 : 0,
      allowBackNavigation: payload?.allowBackNavigation === false ? 0 : 1,
      showCorrectAnswers: payload?.showCorrectAnswers ? 1 : 0,
      showImmediateResults: payload?.showImmediateResults === false ? 0 : 1,
      requireTeacherGrading: payload?.requireTeacherGrading ? 1 : 0,
      allowLateSubmissions: payload?.allowLateSubmissions ? 1 : 0,
      partialCreditMultiSelect: payload?.partialCreditMultiSelect ? 1 : 0,
      questions: normalizedQuestions,
    },
  };
}

export async function replaceExamQuestions(conn: any, examId: string, questions: ExamQuestionDTO[]) {
  await conn.query("DELETE FROM exam_question_options WHERE exam_id = ?", [examId]);
  await conn.query("DELETE FROM exam_questions WHERE exam_id = ?", [examId]);

  for (let i = 0; i < questions.length; i++) {
    const q = questions[i];
    const qId =
      q.id && !String(q.id).startsWith("tmp-")
        ? String(q.id)
        : `eq-${Date.now()}-${i}-${crypto.randomBytes(3).toString("hex")}`;

    await conn.query(
      `INSERT INTO exam_questions (
        id, exam_id, question_type, prompt, points, sort_order, is_required,
        correct_boolean, accepted_answers_json, short_answer_case_sensitive,
        short_answer_auto_grade, partial_credit, grading_rubric, explanation
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        qId,
        examId,
        q.questionType,
        q.prompt,
        q.points,
        i,
        q.isRequired !== false ? 1 : 0,
        q.questionType === "true_false" && q.correctBoolean !== null && q.correctBoolean !== undefined
          ? q.correctBoolean
            ? 1
            : 0
          : null,
        q.questionType === "short_answer" ? JSON.stringify(q.acceptedAnswers || []) : null,
        q.shortAnswerCaseSensitive ? 1 : 0,
        q.shortAnswerAutoGrade !== false ? 1 : 0,
        q.partialCredit ? 1 : 0,
        q.gradingRubric || null,
        q.explanation || null,
      ]
    );

    if (q.questionType === "multiple_choice" || q.questionType === "multiple_select") {
      const opts = Array.isArray(q.options) ? q.options : [];
      for (let j = 0; j < opts.length; j++) {
        const opt = opts[j];
        const oId =
          opt.id && !String(opt.id).startsWith("tmp-")
            ? String(opt.id)
            : `eqo-${Date.now()}-${i}-${j}-${crypto.randomBytes(2).toString("hex")}`;
        await conn.query(
          `INSERT INTO exam_question_options (id, question_id, exam_id, option_text, is_correct, sort_order)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [oId, qId, examId, opt.optionText, opt.isCorrect ? 1 : 0, j]
        );
      }
    }
  }
}

export async function syncExamSummarySubmission(conn: any, examId: string, studentId: string) {
  const [attemptRows]: [any[], any] = await conn.query(
    `SELECT * FROM exam_attempts
     WHERE exam_id = ? AND student_id = ? AND status != 'In Progress'
     ORDER BY attempt_number DESC`,
    [examId, studentId]
  );
  if (!attemptRows || attemptRows.length === 0) return;

  // Prefer the best released attempt; otherwise latest submitted attempt
  const released = attemptRows.filter((a) => Number(a.results_released) === 1 || a.status === "Graded");
  const chosen =
    released.length > 0
      ? released.sort((a, b) => Number(b.total_score || 0) - Number(a.total_score || 0))[0]
      : attemptRows[0];

  const isReleased = Number(chosen.results_released) === 1 || chosen.status === "Graded";
  const [existing]: [any[], any] = await conn.query(
    "SELECT id FROM exam_submissions WHERE exam_id = ? AND student_id = ? LIMIT 1",
    [examId, studentId]
  );

  if (existing.length > 0) {
    await conn.query(
      `UPDATE exam_submissions
       SET attempt_id = ?,
           score = ?,
           max_points = ?,
           passed = ?,
           feedback = ?,
           status = ?,
           results_released = ?,
           submitted_at = ?,
           graded_at = ?
       WHERE id = ?`,
      [
        chosen.id,
        isReleased ? Number(chosen.total_score || 0) : null,
        Number(chosen.max_points || 100),
        isReleased && Number(chosen.passed) === 1 ? 1 : 0,
        isReleased ? chosen.teacher_feedback || null : null,
        isReleased ? "Graded" : "Pending Evaluation",
        isReleased ? 1 : 0,
        chosen.submitted_at || toSqlDateTime(new Date()),
        isReleased ? chosen.graded_at || toSqlDateTime(new Date()) : null,
        existing[0].id,
      ]
    );
  } else {
    const subId = `exsub-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`;
    await conn.query(
      `INSERT INTO exam_submissions (
        id, exam_id, student_id, attempt_id, score, max_points, passed, feedback, status, results_released, submitted_at, graded_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        subId,
        examId,
        studentId,
        chosen.id,
        isReleased ? Number(chosen.total_score || 0) : null,
        Number(chosen.max_points || 100),
        isReleased && Number(chosen.passed) === 1 ? 1 : 0,
        isReleased ? chosen.teacher_feedback || null : null,
        isReleased ? "Graded" : "Pending Evaluation",
        isReleased ? 1 : 0,
        chosen.submitted_at || toSqlDateTime(new Date()),
        isReleased ? chosen.graded_at || toSqlDateTime(new Date()) : null,
      ]
    );
  }
}

export async function evaluateAttemptSubmission(
  conn: any,
  fullExam: any,
  attemptId: string,
  opts: { isLate?: boolean; autoSubmitted?: boolean; submittedAtSql?: string } = {}
) {
  const [attemptRows]: [any[], any] = await conn.query(
    "SELECT * FROM exam_attempts WHERE id = ? LIMIT 1",
    [attemptId]
  );
  if (attemptRows.length === 0) throw new Error("Attempt not found.");
  const attempt = attemptRows[0];

  const [ansRows]: [any[], any] = await conn.query(
    "SELECT * FROM exam_attempt_answers WHERE attempt_id = ?",
    [attemptId]
  );
  const ansByQ = new Map<string, any>();
  for (const a of ansRows || []) {
    ansByQ.set(String(a.question_id), a);
  }

  const questions: any[] = Array.isArray(fullExam.questions) ? fullExam.questions : [];
  let autoScore = 0;
  let requiresManual = false;
  const nowSql = opts.submittedAtSql || toSqlDateTime(new Date())!;

  for (const q of questions) {
    const ans = ansByQ.get(String(q.id));
    const selectedOptionIds = ans ? parseJsonSafe<string[]>(ans.selected_option_ids_json, []) : [];
    const booleanAnswer =
      ans && ans.boolean_answer !== null && ans.boolean_answer !== undefined
        ? Boolean(Number(ans.boolean_answer))
        : null;
    const textAnswer = ans?.text_answer ? String(ans.text_answer) : "";

    let isAutoGraded = 0;
    let isCorrect: number | null = null;
    let awardedScore: number | null = null;
    let qRequiresManual = 0;

    if (q.questionType === "multiple_choice") {
      isAutoGraded = 1;
      const correctOpt = (q.options || []).find((o: any) => o.isCorrect);
      const hit = correctOpt && selectedOptionIds.length === 1 && String(selectedOptionIds[0]) === String(correctOpt.id);
      isCorrect = hit ? 1 : 0;
      awardedScore = hit ? Number(q.points) : 0;
      autoScore += awardedScore;
    } else if (q.questionType === "multiple_select") {
      isAutoGraded = 1;
      const correctSet = new Set((q.options || []).filter((o: any) => o.isCorrect).map((o: any) => String(o.id)));
      const selSet = new Set(selectedOptionIds.map((id) => String(id)));
      let correctSelected = 0;
      let wrongSelected = 0;
      for (const sid of selSet) {
        if (correctSet.has(sid)) correctSelected++;
        else wrongSelected++;
      }
      const exactMatch = correctSet.size > 0 && correctSelected === correctSet.size && wrongSelected === 0;
      isCorrect = exactMatch ? 1 : 0;
      if (q.partialCredit || fullExam.partialCreditMultiSelect) {
        if (correctSet.size === 0) {
          awardedScore = 0;
        } else {
          const ratio = Math.max(0, (correctSelected - wrongSelected) / correctSet.size);
          awardedScore = roundScore(ratio * Number(q.points));
        }
      } else {
        awardedScore = exactMatch ? Number(q.points) : 0;
      }
      autoScore += awardedScore;
    } else if (q.questionType === "true_false") {
      isAutoGraded = 1;
      const hit = booleanAnswer !== null && q.correctBoolean !== null && booleanAnswer === Boolean(q.correctBoolean);
      isCorrect = hit ? 1 : 0;
      awardedScore = hit ? Number(q.points) : 0;
      autoScore += awardedScore;
    } else if (q.questionType === "short_answer") {
      if (q.shortAnswerAutoGrade && Array.isArray(q.acceptedAnswers) && q.acceptedAnswers.length > 0) {
        isAutoGraded = 1;
        const normalize = (s: string) => {
          const collapsed = s.trim().replace(/\s+/g, " ");
          return q.shortAnswerCaseSensitive ? collapsed : collapsed.toLowerCase();
        };
        const studentNorm = normalize(textAnswer);
        const hit =
          studentNorm.length > 0 &&
          q.acceptedAnswers.some((acc: string) => normalize(acc) === studentNorm);
        isCorrect = hit ? 1 : 0;
        awardedScore = hit ? Number(q.points) : 0;
        autoScore += awardedScore;
      } else {
        qRequiresManual = 1;
        requiresManual = true;
      }
    } else if (q.questionType === "descriptive") {
      qRequiresManual = 1;
      requiresManual = true;
    }

    if (ans) {
      await conn.query(
        `UPDATE exam_attempt_answers
         SET is_auto_graded = ?, is_correct = ?, awarded_score = ?, max_points = ?, requires_manual_grading = ?
         WHERE id = ?`,
        [isAutoGraded, isCorrect, awardedScore, Number(q.points), qRequiresManual, ans.id]
      );
    } else {
      const ansId = `eaa-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`;
      await conn.query(
        `INSERT INTO exam_attempt_answers (
          id, attempt_id, exam_id, question_id, is_auto_graded, is_correct, awarded_score, max_points, requires_manual_grading
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [ansId, attemptId, fullExam.id, q.id, isAutoGraded, isCorrect, awardedScore, Number(q.points), qRequiresManual]
      );
    }
  }

  autoScore = roundScore(autoScore);
  const needsTeacherApprovalToRelease =
    requiresManual || Boolean(fullExam.requireTeacherGrading) || !Boolean(fullExam.showImmediateResults);

  const nextStatus = needsTeacherApprovalToRelease ? "Pending Evaluation" : "Graded";
  const resultsReleased = needsTeacherApprovalToRelease ? 0 : 1;
  const totalScore = autoScore;
  const passingScore = Number(fullExam.passingScore ?? 60);
  const passed = resultsReleased ? (totalScore >= passingScore ? 1 : 0) : null;

  await conn.query(
    `UPDATE exam_attempts
     SET status = ?,
         submitted_at = ?,
         is_late = ?,
         auto_submitted = ?,
         auto_score = ?,
         manual_score = 0,
         total_score = ?,
         max_points = ?,
         passed = ?,
         requires_manual_grading = ?,
         results_released = ?,
         graded_at = ?
     WHERE id = ?`,
    [
      nextStatus,
      nowSql,
      opts.isLate ? 1 : Number(attempt.is_late || 0),
      opts.autoSubmitted ? 1 : 0,
      autoScore,
      totalScore,
      Number(fullExam.maxPoints || 100),
      passed,
      requiresManual || Boolean(fullExam.requireTeacherGrading) ? 1 : 0,
      resultsReleased,
      resultsReleased ? nowSql : null,
      attemptId,
    ]
  );

  await syncExamSummarySubmission(conn, fullExam.id, String(attempt.student_id));

  return {
    attemptId,
    status: nextStatus,
    autoScore,
    totalScore,
    maxPoints: Number(fullExam.maxPoints || 100),
    passed: passed === null ? null : Boolean(passed),
    requiresManualGrading: requiresManual || Boolean(fullExam.requireTeacherGrading),
    resultsReleased: Boolean(resultsReleased),
    submittedAt: dbDateTimeToIso(nowSql),
  };
}

export async function expireAttemptIfTimedOut(examId: string, attemptRow: any) {
  if (!attemptRow || attemptRow.status !== "In Progress") return null;
  const expiresIso = dbDateTimeToIso(attemptRow.expires_at);
  if (!expiresIso) return null;
  if (Date.now() <= new Date(expiresIso).getTime()) return null;

  const fullExam = await getExamWithQuestions(examId);
  if (!fullExam) return null;

  const pool = getDbPool();
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const res = await evaluateAttemptSubmission(conn, fullExam, String(attemptRow.id), {
      autoSubmitted: true,
      submittedAtSql: toSqlDateTime(expiresIso) || toSqlDateTime(new Date())!,
    });
    await conn.commit();
    return res;
  } catch (err) {
    await conn.rollback().catch(() => {});
    throw err;
  } finally {
    conn.release();
  }
}

export async function getAttemptDetail(
  attemptId: string,
  opts: { includeAnswerKeys: boolean; forStudent?: boolean }
) {
  const [attemptRows]: [any[], any] = await query(
    `SELECT a.*, u.name as student_name, u.email as student_email
     FROM exam_attempts a
     LEFT JOIN users u ON a.student_id = u.id
     WHERE a.id = ?
     LIMIT 1`,
    [attemptId]
  );
  if (attemptRows.length === 0) return null;
  const att = attemptRows[0];

  const fullExam = await getExamWithQuestions(String(att.exam_id));
  if (!fullExam) return null;

  const [ansRows]: [any[], any] = await query(
    "SELECT * FROM exam_attempt_answers WHERE attempt_id = ?",
    [attemptId]
  );
  const ansByQ = new Map<string, any>();
  for (const r of ansRows || []) {
    ansByQ.set(String(r.question_id), r);
  }

  const questionOrder = parseJsonSafe<string[]>(att.question_order_json, []);
  const optionOrder = parseJsonSafe<Record<string, string[]>>(att.option_order_json, {});

  let orderedQuestions = [...fullExam.questions];
  if (questionOrder.length > 0) {
    const pos = new Map<string, number>();
    questionOrder.forEach((qid, idx) => pos.set(String(qid), idx));
    orderedQuestions.sort((a, b) => (pos.get(a.id) ?? 9999) - (pos.get(b.id) ?? 9999));
  }

  const resultsReleased = Boolean(Number(att.results_released || 0));
  const canExposeCorrectKeys =
    opts.includeAnswerKeys || (resultsReleased && Boolean(fullExam.showCorrectAnswers));

  const items = orderedQuestions.map((q: any) => {
    const ans = ansByQ.get(q.id);
    let qOpts = [...(q.options || [])];
    const oOrder = optionOrder[q.id];
    if (Array.isArray(oOrder) && oOrder.length > 0) {
      const pos = new Map<string, number>();
      oOrder.forEach((oid, idx) => pos.set(String(oid), idx));
      qOpts.sort((a, b) => (pos.get(a.id) ?? 9999) - (pos.get(b.id) ?? 9999));
    }

    const canRevealItemScores = !opts.forStudent || resultsReleased;

    return {
      questionId: q.id,
      questionType: q.questionType,
      prompt: q.prompt,
      points: q.points,
      isRequired: q.isRequired,
      options: qOpts.map((o: any) => ({
        id: o.id,
        optionText: o.optionText,
        ...(canExposeCorrectKeys ? { isCorrect: o.isCorrect } : {}),
      })),
      ...(canExposeCorrectKeys
        ? {
            correctBoolean: q.correctBoolean,
            acceptedAnswers: q.acceptedAnswers,
            explanation: q.explanation,
          }
        : {}),
      ...(opts.includeAnswerKeys ? { gradingRubric: q.gradingRubric, partialCredit: q.partialCredit } : {}),
      answer: {
        selectedOptionIds: ans ? parseJsonSafe<string[]>(ans.selected_option_ids_json, []) : [],
        booleanAnswer:
          ans && ans.boolean_answer !== null && ans.boolean_answer !== undefined
            ? Boolean(Number(ans.boolean_answer))
            : null,
        textAnswer: ans?.text_answer || "",
        answeredAt: dbDateTimeToIso(ans?.answered_at),
        requiresManualGrading: Boolean(Number(ans?.requires_manual_grading || 0)),
        isManuallyGraded: Boolean(Number(ans?.is_manually_graded || 0)),
        ...(canRevealItemScores
          ? {
              isAutoGraded: Boolean(Number(ans?.is_auto_graded || 0)),
              isCorrect:
                ans && ans.is_correct !== null && ans.is_correct !== undefined
                  ? Boolean(Number(ans.is_correct))
                  : null,
              awardedScore:
                ans && ans.awarded_score !== null && ans.awarded_score !== undefined
                  ? Number(ans.awarded_score)
                  : null,
              graderFeedback: ans?.grader_feedback || "",
            }
          : {}),
      },
    };
  });

  const canRevealSummaryScores = !opts.forStudent || resultsReleased;

  return {
    id: String(att.id),
    examId: String(att.exam_id),
    examTitle: fullExam.title,
    courseId: fullExam.courseId,
    courseTitle: fullExam.courseTitle,
    studentId: String(att.student_id),
    studentName: att.student_name || "Student",
    studentEmail: att.student_email || "",
    attemptNumber: Number(att.attempt_number || 1),
    status: att.status,
    startedAt: dbDateTimeToIso(att.started_at),
    expiresAt: dbDateTimeToIso(att.expires_at),
    submittedAt: dbDateTimeToIso(att.submitted_at),
    serverNow: new Date().toISOString(),
    isLate: Boolean(Number(att.is_late || 0)),
    autoSubmitted: Boolean(Number(att.auto_submitted || 0)),
    currentQuestionIndex: Number(att.current_question_index || 0),
    allowBackNavigation: fullExam.allowBackNavigation,
    showCorrectAnswers: fullExam.showCorrectAnswers,
    maxPoints: Number(att.max_points ?? fullExam.maxPoints),
    passingScore: fullExam.passingScore,
    requiresManualGrading: Boolean(Number(att.requires_manual_grading || 0)),
    resultsReleased,
    ...(canRevealSummaryScores
      ? {
          autoScore: Number(att.auto_score || 0),
          manualScore: Number(att.manual_score || 0),
          totalScore: Number(att.total_score || 0),
          passed: att.passed === null || att.passed === undefined ? null : Boolean(Number(att.passed)),
          teacherFeedback: att.teacher_feedback || "",
          gradedAt: dbDateTimeToIso(att.graded_at),
        }
      : {
          autoScore: null,
          manualScore: null,
          totalScore: null,
          passed: null,
          teacherFeedback: "",
          gradedAt: null,
        }),
    items,
  };
}

export function buildAttemptOrder(fullExam: any) {
  const questions = Array.isArray(fullExam.questions) ? fullExam.questions : [];
  const orderedQuestions = fullExam.randomizeQuestions ? shuffleArray(questions) : questions;
  const questionOrder = orderedQuestions.map((q: any) => String(q.id));
  const optionOrder: Record<string, string[]> = {};
  for (const q of orderedQuestions) {
    const opts = Array.isArray(q.options) ? q.options : [];
    const orderedOpts = fullExam.randomizeOptions ? shuffleArray(opts) : opts;
    optionOrder[String(q.id)] = orderedOpts.map((o: any) => String(o.id));
  }
  return { questionOrder, optionOrder };
}

export async function gradeAttemptManualAndSync(
  examId: string,
  attemptId: string,
  graderId: string,
  payload: {
    questionGrades?: Array<{ questionId: string; score: number; feedback?: string }>;
    teacherFeedback?: string;
    publishResults?: boolean;
  }
) {
  const fullExam = await getExamWithQuestions(examId);
  if (!fullExam) {
    return { ok: false, status: 404, code: "NOT_FOUND", message: "Exam not found." };
  }

  const [attemptRows]: [any[], any] = await query(
    "SELECT * FROM exam_attempts WHERE id = ? AND exam_id = ? LIMIT 1",
    [attemptId, examId]
  );
  if (attemptRows.length === 0) {
    return { ok: false, status: 404, code: "NOT_FOUND", message: "Exam attempt not found." };
  }
  const attempt = attemptRows[0];
  if (attempt.status === "In Progress") {
    return {
      ok: false,
      status: 400,
      code: "ATTEMPT_IN_PROGRESS",
      message: "Cannot grade an attempt that is still in progress.",
    };
  }

  const qById = new Map<string, any>();
  for (const q of fullExam.questions || []) {
    qById.set(String(q.id), q);
  }

  const gradesList = Array.isArray(payload.questionGrades) ? payload.questionGrades : [];
  for (const g of gradesList) {
    const q = qById.get(String(g.questionId));
    if (!q) {
      return {
        ok: false,
        status: 400,
        code: "INVALID_QUESTION",
        message: `Question ${g.questionId} does not belong to this exam.`,
      };
    }
    const score = Number(g.score);
    if (!Number.isFinite(score) || score < 0 || score > Number(q.points)) {
      return {
        ok: false,
        status: 400,
        code: "INVALID_SCORE",
        message: `Score for question "${q.prompt.slice(0, 40)}" must be between 0 and ${q.points}.`,
      };
    }
  }

  const pool = getDbPool();
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const nowSql = toSqlDateTime(new Date())!;

    for (const g of gradesList) {
      const score = roundScore(Number(g.score));
      const fb = g.feedback !== undefined ? String(g.feedback).trim() : null;
      const [existingAns]: [any[], any] = await conn.query(
        "SELECT id FROM exam_attempt_answers WHERE attempt_id = ? AND question_id = ? LIMIT 1",
        [attemptId, String(g.questionId)]
      );
      if (existingAns.length > 0) {
        await conn.query(
          `UPDATE exam_attempt_answers
           SET awarded_score = ?,
               is_manually_graded = 1,
               grader_feedback = ?,
               graded_by = ?,
               graded_at = ?
           WHERE id = ?`,
          [score, fb, graderId, nowSql, existingAns[0].id]
        );
      } else {
        const q = qById.get(String(g.questionId));
        const ansId = `eaa-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`;
        await conn.query(
          `INSERT INTO exam_attempt_answers (
            id, attempt_id, exam_id, question_id, awarded_score, max_points,
            requires_manual_grading, is_manually_graded, grader_feedback, graded_by, graded_at
          ) VALUES (?, ?, ?, ?, ?, ?, 1, 1, ?, ?, ?)`,
          [ansId, attemptId, examId, String(g.questionId), score, Number(q?.points || 0), fb, graderId, nowSql]
        );
      }
    }

    const [allAns]: [any[], any] = await conn.query(
      "SELECT * FROM exam_attempt_answers WHERE attempt_id = ?",
      [attemptId]
    );

    let autoScore = 0;
    let manualScore = 0;
    let ungradedManualCount = 0;

    for (const a of allAns || []) {
      if (Number(a.requires_manual_grading) === 1) {
        if (Number(a.is_manually_graded) === 1 && a.awarded_score !== null && a.awarded_score !== undefined) {
          manualScore += Number(a.awarded_score);
        } else {
          ungradedManualCount++;
        }
      } else if (a.awarded_score !== null && a.awarded_score !== undefined) {
        autoScore += Number(a.awarded_score);
      }
    }

    autoScore = roundScore(autoScore);
    manualScore = roundScore(manualScore);
    const totalScore = roundScore(autoScore + manualScore);

    const publishRequested = Boolean(payload.publishResults);
    if (publishRequested && ungradedManualCount > 0) {
      await conn.rollback();
      return {
        ok: false,
        status: 400,
        code: "MANUAL_GRADING_INCOMPLETE",
        message: `${ungradedManualCount} manually graded question(s) still require a score before publishing this student's result.`,
      };
    }

    const currentlyReleased = Number(attempt.results_released) === 1;
    const nextReleased = publishRequested || (currentlyReleased && ungradedManualCount === 0) ? 1 : 0;
    const nextStatus = nextReleased ? "Graded" : "Pending Evaluation";
    const passed = nextReleased ? (totalScore >= Number(fullExam.passingScore ?? 60) ? 1 : 0) : null;
    const nextTeacherFeedback =
      payload.teacherFeedback !== undefined
        ? String(payload.teacherFeedback).trim()
        : attempt.teacher_feedback || "";

    await conn.query(
      `UPDATE exam_attempts
       SET auto_score = ?,
           manual_score = ?,
           total_score = ?,
           passed = ?,
           status = ?,
           results_released = ?,
           teacher_feedback = ?,
           graded_by = ?,
           graded_at = ?
       WHERE id = ?`,
      [
        autoScore,
        manualScore,
        totalScore,
        passed,
        nextStatus,
        nextReleased,
        nextTeacherFeedback || null,
        graderId,
        nowSql,
        attemptId,
      ]
    );

    await syncExamSummarySubmission(conn, examId, String(attempt.student_id));
    await conn.commit();

    const detail = await getAttemptDetail(attemptId, { includeAnswerKeys: true });
    return {
      ok: true,
      data: detail,
      ungradedManualCount,
      message: nextReleased
        ? "Grades saved and exam result published to student."
        : "Manual grades saved as draft. Publish results when ready.",
    };
  } catch (err) {
    await conn.rollback().catch(() => {});
    throw err;
  } finally {
    conn.release();
  }
}

export async function releaseResultsForExam(examId: string, graderId: string) {
  const fullExam = await getExamWithQuestions(examId);
  if (!fullExam) {
    return { ok: false, status: 404, code: "NOT_FOUND", message: "Exam not found." };
  }

  const [attempts]: [any[], any] = await query(
    "SELECT * FROM exam_attempts WHERE exam_id = ? AND status != 'In Progress'",
    [examId]
  );

  // Check if any submitted attempt still has ungraded manual questions
  const pool = getDbPool();
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const nowSql = toSqlDateTime(new Date())!;
    let releasedCount = 0;
    let blockedCount = 0;

    for (const att of attempts || []) {
      const [pendingManual]: [any[], any] = await conn.query(
        `SELECT COUNT(*) as cnt
         FROM exam_attempt_answers
         WHERE attempt_id = ? AND requires_manual_grading = 1 AND is_manually_graded = 0`,
        [att.id]
      );
      if (Number(pendingManual[0]?.cnt || 0) > 0) {
        blockedCount++;
        continue;
      }

      const totalScore = roundScore(Number(att.auto_score || 0) + Number(att.manual_score || 0));
      const passed = totalScore >= Number(fullExam.passingScore ?? 60) ? 1 : 0;

      await conn.query(
        `UPDATE exam_attempts
         SET total_score = ?, passed = ?, status = 'Graded', results_released = 1,
             graded_by = COALESCE(graded_by, ?), graded_at = COALESCE(graded_at, ?)
         WHERE id = ?`,
        [totalScore, passed, graderId, nowSql, att.id]
      );
      await syncExamSummarySubmission(conn, examId, String(att.student_id));
      releasedCount++;
    }

    if (blockedCount > 0 && releasedCount === 0) {
      await conn.rollback();
      return {
        ok: false,
        status: 400,
        code: "PENDING_MANUAL_GRADING",
        message: `${blockedCount} submitted attempt(s) still contain ungraded manual questions. Please grade them first.`,
      };
    }

    if (blockedCount === 0) {
      await conn.query("UPDATE exams SET results_published = 1 WHERE id = ?", [examId]);
    }

    // Legacy fallback: if exam had legacy exam_submissions without attempts
    await conn.query(
      "UPDATE exam_submissions SET status = 'Graded', results_released = 1, graded_at = COALESCE(graded_at, ?) WHERE exam_id = ? AND (attempt_id IS NULL OR attempt_id = '')",
      [nowSql, examId]
    );

    await conn.commit();
    return {
      ok: true,
      releasedCount,
      blockedCount,
      message:
        blockedCount > 0
          ? `Published results for ${releasedCount} graded attempt(s). ${blockedCount} attempt(s) still await manual grading.`
          : `All exam results (${releasedCount} attempt(s)) published successfully.`,
    };
  } catch (err) {
    await conn.rollback().catch(() => {});
    throw err;
  } finally {
    conn.release();
  }
}

