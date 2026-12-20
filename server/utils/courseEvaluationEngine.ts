import crypto from "crypto";
import { query } from "../db/pool";

export interface GradeScaleBand {
  letter: string;
  minScore: number;
  gpa: number;
}

export interface CourseEvaluationConfig {
  configured: boolean;
  courseId: string;
  examWeight: number;
  assignmentWeight: number;
  attendanceWeight: number;
  passingScore: number;
  certificateMinScore: number;
  allowMissingComponentOverride: boolean;
  gradeScale: GradeScaleBand[];
  updatedBy: string | null;
  updatedAt: string | null;
}

export const DEFAULT_GRADE_SCALE: GradeScaleBand[] = [
  { letter: "A", minScore: 90, gpa: 4.0 },
  { letter: "B", minScore: 80, gpa: 3.0 },
  { letter: "C", minScore: 70, gpa: 2.0 },
  { letter: "D", minScore: 60, gpa: 1.0 },
  { letter: "F", minScore: 0, gpa: 0.0 },
];

export const VALID_ATTENDANCE_STATUSES = ["Present", "Absent", "Late", "Excused"] as const;
export type AttendanceStatus = (typeof VALID_ATTENDANCE_STATUSES)[number];

export type OverrideCalculationMethod =
  | "weighted_complete"
  | "available_weights_redistributed"
  | "manual_score"
  | "zero_for_missing";

export function isFailedStatus(status: string | null | undefined): boolean {
  return String(status || "").trim().toLowerCase() === "failed";
}

export function round2(val: number): number {
  return Math.round((Number(val) + Number.EPSILON) * 100) / 100;
}

export function normalizeGradeScale(raw: any): GradeScaleBand[] {
  let arr: any[] = [];
  if (Array.isArray(raw)) {
    arr = raw;
  } else if (typeof raw === "string" && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) arr = parsed;
    } catch {
      arr = [];
    }
  }

  const cleaned: GradeScaleBand[] = arr
    .map((item) => ({
      letter: String(item?.letter || "").trim().slice(0, 10),
      minScore: Number(item?.minScore),
      gpa: Number(item?.gpa ?? 0),
    }))
    .filter(
      (b) =>
        b.letter.length > 0 &&
        Number.isFinite(b.minScore) &&
        b.minScore >= 0 &&
        b.minScore <= 100 &&
        Number.isFinite(b.gpa) &&
        b.gpa >= 0 &&
        b.gpa <= 4
    )
    .sort((a, b) => b.minScore - a.minScore);

  if (cleaned.length === 0) return DEFAULT_GRADE_SCALE;
  return cleaned;
}

export function validateEvaluationConfigInput(body: any): {
  valid: boolean;
  message?: string;
  config?: {
    examWeight: number;
    assignmentWeight: number;
    attendanceWeight: number;
    passingScore: number;
    certificateMinScore: number;
    allowMissingComponentOverride: boolean;
    gradeScale: GradeScaleBand[];
  };
} {
  const examWeight = Number(body?.examWeight);
  const assignmentWeight = Number(body?.assignmentWeight);
  const attendanceWeight = Number(body?.attendanceWeight);
  const passingScore = Number(body?.passingScore ?? 60);
  const certificateMinScore = Number(body?.certificateMinScore ?? 75);
  const allowMissingComponentOverride = Boolean(body?.allowMissingComponentOverride);

  if (
    !Number.isFinite(examWeight) ||
    !Number.isFinite(assignmentWeight) ||
    !Number.isFinite(attendanceWeight)
  ) {
    return { valid: false, message: "All evaluation weights must be valid numbers." };
  }
  if (examWeight < 0 || assignmentWeight < 0 || attendanceWeight < 0) {
    return { valid: false, message: "Evaluation weights cannot be negative." };
  }
  const total = round2(examWeight + assignmentWeight + attendanceWeight);
  if (Math.abs(total - 100) > 0.01) {
    return {
      valid: false,
      message: `Evaluation weights must total exactly 100%. Current total: ${total}%.`,
    };
  }
  if (!Number.isFinite(passingScore) || passingScore < 0 || passingScore > 100) {
    return { valid: false, message: "Passing score must be between 0 and 100." };
  }
  if (!Number.isFinite(certificateMinScore) || certificateMinScore < 0 || certificateMinScore > 100) {
    return { valid: false, message: "Certificate minimum score must be between 0 and 100." };
  }

  let gradeScale: GradeScaleBand[];
  if (body?.gradeScale === undefined || body?.gradeScale === null) {
    gradeScale = DEFAULT_GRADE_SCALE;
  } else {
    if (!Array.isArray(body.gradeScale) || body.gradeScale.length < 2) {
      return { valid: false, message: "Grading scale must contain at least 2 grade bands." };
    }
    const seenLetters = new Set<string>();
    const seenScores = new Set<number>();
    const parsedBands: GradeScaleBand[] = [];
    for (const band of body.gradeScale) {
      const letter = String(band?.letter || "").trim();
      const minScore = Number(band?.minScore);
      const gpa = Number(band?.gpa ?? 0);
      if (!letter || letter.length > 10) {
        return { valid: false, message: "Each grade band must have a valid label (1–10 chars)." };
      }
      if (!Number.isFinite(minScore) || minScore < 0 || minScore > 100) {
        return { valid: false, message: `Minimum score for grade "${letter}" must be between 0 and 100.` };
      }
      if (!Number.isFinite(gpa) || gpa < 0 || gpa > 4) {
        return { valid: false, message: `GPA for grade "${letter}" must be between 0 and 4.` };
      }
      const key = letter.toUpperCase();
      if (seenLetters.has(key)) {
        return { valid: false, message: `Duplicate grade letter "${letter}" in grading scale.` };
      }
      if (seenScores.has(round2(minScore))) {
        return { valid: false, message: `Duplicate minimum score boundary (${minScore}) in grading scale.` };
      }
      seenLetters.add(key);
      seenScores.add(round2(minScore));
      parsedBands.push({ letter, minScore: round2(minScore), gpa: round2(gpa) });
    }
    parsedBands.sort((a, b) => b.minScore - a.minScore);
    if (parsedBands[parsedBands.length - 1].minScore !== 0) {
      return { valid: false, message: "The lowest grade band in the grading scale must start at 0." };
    }
    gradeScale = parsedBands;
  }

  return {
    valid: true,
    config: {
      examWeight: round2(examWeight),
      assignmentWeight: round2(assignmentWeight),
      attendanceWeight: round2(attendanceWeight),
      passingScore: round2(passingScore),
      certificateMinScore: round2(certificateMinScore),
      allowMissingComponentOverride,
      gradeScale,
    },
  };
}

export function resolveLetterGrade(
  score: number | null | undefined,
  gradeScale: GradeScaleBand[]
): { letter: string; gpa: number } | null {
  if (score === null || score === undefined || !Number.isFinite(Number(score))) {
    return null;
  }
  const s = Number(score);
  const bands = [...(gradeScale?.length ? gradeScale : DEFAULT_GRADE_SCALE)].sort(
    (a, b) => b.minScore - a.minScore
  );
  for (const band of bands) {
    if (s >= band.minScore) {
      return { letter: band.letter, gpa: round2(band.gpa) };
    }
  }
  const last = bands[bands.length - 1];
  return last ? { letter: last.letter, gpa: round2(last.gpa) } : { letter: "F", gpa: 0 };
}

export async function getCourseEvaluationConfig(courseId: string): Promise<CourseEvaluationConfig> {
  const [rows]: [any[], any] = await query(
    `SELECT * FROM course_evaluation_configs WHERE course_id = ? LIMIT 1`,
    [courseId]
  );
  if (!rows || rows.length === 0) {
    return {
      configured: false,
      courseId,
      examWeight: 50,
      assignmentWeight: 30,
      attendanceWeight: 20,
      passingScore: 60,
      certificateMinScore: 75,
      allowMissingComponentOverride: false,
      gradeScale: DEFAULT_GRADE_SCALE,
      updatedBy: null,
      updatedAt: null,
    };
  }
  const r = rows[0];
  return {
    configured: true,
    courseId,
    examWeight: round2(Number(r.exam_weight)),
    assignmentWeight: round2(Number(r.assignment_weight)),
    attendanceWeight: round2(Number(r.attendance_weight)),
    passingScore: round2(Number(r.passing_score)),
    certificateMinScore: round2(Number(r.certificate_min_score)),
    allowMissingComponentOverride: Boolean(r.allow_missing_component_override),
    gradeScale: normalizeGradeScale(r.grade_scale_json),
    updatedBy: r.updated_by || null,
    updatedAt: r.updated_at ? String(r.updated_at) : null,
  };
}

export interface StudentAttendanceStats {
  totalSessions: number;
  recordedSessions: number;
  missingSessions: number;
  presentCount: number;
  lateCount: number;
  excusedCount: number;
  absentCount: number;
  percentage: number | null;
  hasData: boolean;
  dataStatus: "complete" | "partial" | "missing" | "no_sessions";
}

export function computeAttendanceStats(
  activeSessionIds: string[],
  recordsBySessionId: Map<string, string>
): StudentAttendanceStats {
  const totalSessions = activeSessionIds.length;
  let presentCount = 0;
  let lateCount = 0;
  let excusedCount = 0;
  let absentCount = 0;

  for (const sid of activeSessionIds) {
    const raw = recordsBySessionId.get(String(sid));
    if (!raw || raw === "Pending") continue;
    if (raw === "Present") presentCount++;
    else if (raw === "Late") lateCount++;
    else if (raw === "Excused") excusedCount++;
    else if (raw === "Absent") absentCount++;
  }

  const recordedSessions = presentCount + lateCount + excusedCount + absentCount;
  const missingSessions = Math.max(0, totalSessions - recordedSessions);

  if (totalSessions === 0) {
    return {
      totalSessions: 0,
      recordedSessions: 0,
      missingSessions: 0,
      presentCount: 0,
      lateCount: 0,
      excusedCount: 0,
      absentCount: 0,
      percentage: null,
      hasData: false,
      dataStatus: "no_sessions",
    };
  }

  if (recordedSessions === 0) {
    return {
      totalSessions,
      recordedSessions: 0,
      missingSessions: totalSessions,
      presentCount: 0,
      lateCount: 0,
      excusedCount: 0,
      absentCount: 0,
      percentage: null,
      hasData: false,
      dataStatus: "missing",
    };
  }

  const attended = presentCount + lateCount + excusedCount;
  const percentage = round2((attended / recordedSessions) * 100);
  return {
    totalSessions,
    recordedSessions,
    missingSessions,
    presentCount,
    lateCount,
    excusedCount,
    absentCount,
    percentage,
    hasData: true,
    dataStatus: missingSessions === 0 ? "complete" : "partial",
  };
}

export async function syncEnrollmentAttendancePercentage(
  courseId: string,
  studentId: string,
  execFn: (sql: string, params?: any[]) => Promise<any> = query
): Promise<StudentAttendanceStats> {
  const [sessionRows]: [any[], any] = await execFn(
    `SELECT id FROM sessions WHERE course_id = ? AND deleted_at IS NULL AND COALESCE(status, '') != 'Cancelled'`,
    [courseId]
  );
  const activeSessionIds = (sessionRows || []).map((s: any) => String(s.id));
  const [attRows]: [any[], any] = await execFn(
    `SELECT att.session_id, att.status
     FROM session_attendance att
     INNER JOIN sessions s ON s.id = att.session_id
     WHERE att.student_id = ? AND s.course_id = ? AND s.deleted_at IS NULL AND COALESCE(s.status, '') != 'Cancelled'`,
    [studentId, courseId]
  );
  const map = new Map<string, string>();
  for (const r of attRows || []) {
    map.set(String(r.session_id), String(r.status || ""));
  }
  const stats = computeAttendanceStats(activeSessionIds, map);
  await execFn(
    `UPDATE enrollments SET attendance_percentage = ? WHERE course_id = ? AND student_id = ?`,
    [stats.percentage !== null ? stats.percentage : 0, courseId, studentId]
  );
  return stats;
}

export interface ExamEvaluationItem {
  examId: string;
  title: string;
  examType: string;
  status: string;
  maxPoints: number;
  resultsPublished: boolean;
  score: number | null;
  percentage: number | null;
  includedInAverage: boolean;
  exclusionReason: string | null;
  attemptStatus: string | null;
  submittedAt: string | null;
  gradedAt: string | null;
}

export interface AssignmentEvaluationItem {
  assignmentId: string;
  title: string;
  maxPoints: number;
  dueDate: string | null;
  submissionStatus: string;
  grade: number | null;
  percentage: number | null;
  includedInAverage: boolean;
  submittedAt: string | null;
}

export interface MissingComponentDetail {
  component: "exams" | "assignments" | "attendance";
  label: string;
  labelFa: string;
  reasonCode:
    | "no_exams_configured"
    | "pending_grading"
    | "unpublished_results"
    | "not_attempted"
    | "no_assignments_configured"
    | "no_submissions"
    | "ungraded_submissions"
    | "no_sessions_configured"
    | "sessions_without_records";
  reasonMessage: string;
  reasonMessageFa: string;
  configuredWeight: number;
}

export interface OverrideCalculationPreview {
  availableWeightsRedistributed: {
    supported: boolean;
    adjustedWeights: {
      examWeight: number;
      assignmentWeight: number;
      attendanceWeight: number;
    };
    score: number | null;
    letterGrade: string | null;
    gpa: number | null;
    note: string;
  };
  zeroForMissing: {
    score: number;
    letterGrade: string | null;
    gpa: number | null;
    zeroedComponents: Array<"exams" | "assignments" | "attendance">;
    warning: string;
  };
  manualScore: {
    allowed: boolean;
  };
}

export interface ProvisionalCalculation {
  examComponentScore: number | null;
  assignmentComponentScore: number | null;
  attendanceComponentScore: number | null;
  weightedExamContribution: number | null;
  weightedAssignmentContribution: number | null;
  weightedAttendanceContribution: number | null;
  finalScore: number | null;
  availableOnlyScore: number | null;
  letterGrade: string | null;
  gpa: number | null;
  isComplete: boolean;
  missingComponents: Array<"exams" | "assignments" | "attendance">;
  missingComponentDetails: MissingComponentDetail[];
  overrideOptions: OverrideCalculationPreview | null;
}

export function calculateWeightedProvisionalScore(
  examAvg: number | null,
  assignmentAvg: number | null,
  attendancePct: number | null,
  config: CourseEvaluationConfig
): ProvisionalCalculation {
  const missingComponents: Array<"exams" | "assignments" | "attendance"> = [];
  if (config.examWeight > 0 && examAvg === null) missingComponents.push("exams");
  if (config.assignmentWeight > 0 && assignmentAvg === null) missingComponents.push("assignments");
  if (config.attendanceWeight > 0 && attendancePct === null) missingComponents.push("attendance");

  const wE = config.examWeight / 100;
  const wA = config.assignmentWeight / 100;
  const wAtt = config.attendanceWeight / 100;

  const weightedExam = examAvg !== null ? round2(examAvg * wE) : null;
  const weightedAssign = assignmentAvg !== null ? round2(assignmentAvg * wA) : null;
  const weightedAtt = attendancePct !== null ? round2(attendancePct * wAtt) : null;

  let availableSum = 0;
  let availableWeight = 0;
  if (config.examWeight > 0 && examAvg !== null) {
    availableSum += examAvg * config.examWeight;
    availableWeight += config.examWeight;
  }
  if (config.assignmentWeight > 0 && assignmentAvg !== null) {
    availableSum += assignmentAvg * config.assignmentWeight;
    availableWeight += config.assignmentWeight;
  }
  if (config.attendanceWeight > 0 && attendancePct !== null) {
    availableSum += attendancePct * config.attendanceWeight;
    availableWeight += config.attendanceWeight;
  }
  const availableOnlyScore = availableWeight > 0 ? round2(availableSum / availableWeight) : null;

  if (missingComponents.length > 0) {
    return {
      examComponentScore: examAvg,
      assignmentComponentScore: assignmentAvg,
      attendanceComponentScore: attendancePct,
      weightedExamContribution: weightedExam,
      weightedAssignmentContribution: weightedAssign,
      weightedAttendanceContribution: weightedAtt,
      finalScore: null,
      availableOnlyScore,
      letterGrade: null,
      gpa: null,
      isComplete: false,
      missingComponents,
      missingComponentDetails: [],
      overrideOptions: calculateOverridePreview(
        examAvg,
        assignmentAvg,
        attendancePct,
        missingComponents,
        config
      ),
    };
  }

  const finalScore = round2(
    (weightedExam ?? 0) + (weightedAssign ?? 0) + (weightedAtt ?? 0)
  );
  const clamped = Math.max(0, Math.min(100, finalScore));
  const grade = resolveLetterGrade(clamped, config.gradeScale);
  return {
    examComponentScore: examAvg,
    assignmentComponentScore: assignmentAvg,
    attendanceComponentScore: attendancePct,
    weightedExamContribution: weightedExam,
    weightedAssignmentContribution: weightedAssign,
    weightedAttendanceContribution: weightedAtt,
    finalScore: clamped,
    availableOnlyScore: clamped,
    letterGrade: grade?.letter ?? null,
    gpa: grade?.gpa ?? null,
    isComplete: true,
    missingComponents: [],
    missingComponentDetails: [],
    overrideOptions: null,
  };
}

export function calculateOverridePreview(
  examAvg: number | null,
  assignmentAvg: number | null,
  attendancePct: number | null,
  missingComponents: Array<"exams" | "assignments" | "attendance">,
  config: CourseEvaluationConfig
): OverrideCalculationPreview {
  const hasExam = config.examWeight > 0 && examAvg !== null;
  const hasAssign = config.assignmentWeight > 0 && assignmentAvg !== null;
  const hasAtt = config.attendanceWeight > 0 && attendancePct !== null;

  const availWeight =
    (hasExam ? config.examWeight : 0) +
    (hasAssign ? config.assignmentWeight : 0) +
    (hasAtt ? config.attendanceWeight : 0);

  let redistributed: OverrideCalculationPreview["availableWeightsRedistributed"];
  if (availWeight > 0) {
    const adjExam = hasExam ? round2((config.examWeight / availWeight) * 100) : 0;
    const adjAssign = hasAssign ? round2((config.assignmentWeight / availWeight) * 100) : 0;
    let adjAtt = hasAtt ? round2((config.attendanceWeight / availWeight) * 100) : 0;
    // Normalize floating-point rounding drift onto the last active component
    const diff = round2(100 - (adjExam + adjAssign + adjAtt));
    if (Math.abs(diff) > 0 && Math.abs(diff) <= 0.05) {
      if (hasAtt) adjAtt = round2(adjAtt + diff);
    }
    const rawScore =
      ((hasExam ? examAvg! * config.examWeight : 0) +
        (hasAssign ? assignmentAvg! * config.assignmentWeight : 0) +
        (hasAtt ? attendancePct! * config.attendanceWeight : 0)) /
      availWeight;
    const clampedScore = Math.max(0, Math.min(100, round2(rawScore)));
    const grade = resolveLetterGrade(clampedScore, config.gradeScale);
    redistributed = {
      supported: true,
      adjustedWeights: {
        examWeight: adjExam,
        assignmentWeight: adjAssign,
        attendanceWeight: adjAtt,
      },
      score: clampedScore,
      letterGrade: grade?.letter ?? null,
      gpa: grade?.gpa ?? null,
      note: `Original weights are preserved in history; score is computed by redistributing ${round2(availWeight)}% of available component weight to 100%.`,
    };
  } else {
    redistributed = {
      supported: false,
      adjustedWeights: { examWeight: 0, assignmentWeight: 0, attendanceWeight: 0 },
      score: null,
      letterGrade: null,
      gpa: null,
      note: "No weighted component has recorded data. Enter an explicit manual score instead.",
    };
  }

  const zeroScoreRaw =
    (hasExam ? (examAvg! * config.examWeight) / 100 : 0) +
    (hasAssign ? (assignmentAvg! * config.assignmentWeight) / 100 : 0) +
    (hasAtt ? (attendancePct! * config.attendanceWeight) / 100 : 0);
  const zeroScore = Math.max(0, Math.min(100, round2(zeroScoreRaw)));
  const zeroGrade = resolveLetterGrade(zeroScore, config.gradeScale);

  return {
    availableWeightsRedistributed: redistributed,
    zeroForMissing: {
      score: zeroScore,
      letterGrade: zeroGrade?.letter ?? null,
      gpa: zeroGrade?.gpa ?? null,
      zeroedComponents: [...missingComponents],
      warning: `Explicitly treats missing component(s) (${missingComponents.join(", ")}) as 0%.`,
    },
    manualScore: {
      allowed: true,
    },
  };
}

export function buildMissingComponentDetails(params: {
  missingComponents: Array<"exams" | "assignments" | "attendance">;
  config: CourseEvaluationConfig;
  attendance: StudentAttendanceStats;
  assignments: { total: number; submitted: number; graded: number; ungraded: number; missing: number };
  exams: { total: number; validIncluded: number; pendingGrading: number; unpublished: number };
}): MissingComponentDetail[] {
  const details: MissingComponentDetail[] = [];
  for (const comp of params.missingComponents) {
    if (comp === "assignments") {
      if (params.assignments.total === 0) {
        details.push({
          component: "assignments",
          label: "Assignments",
          labelFa: "تکالیف",
          reasonCode: "no_assignments_configured",
          reasonMessage: "No published assignments are configured for this course.",
          reasonMessageFa: "هیچ تکلیف فعالی برای این دوره تعریف نشده است.",
          configuredWeight: params.config.assignmentWeight,
        });
      } else if (params.assignments.submitted === 0) {
        details.push({
          component: "assignments",
          label: "Assignments",
          labelFa: "تکالیف",
          reasonCode: "no_submissions",
          reasonMessage: `${params.assignments.total} assignment(s) exist, but this student has not submitted any.`,
          reasonMessageFa: `${params.assignments.total} تکلیف تعریف شده اما دانشجو هنوز هیچ تکلیفی ارسال نکرده است.`,
          configuredWeight: params.config.assignmentWeight,
        });
      } else {
        details.push({
          component: "assignments",
          label: "Assignments",
          labelFa: "تکالیف",
          reasonCode: "ungraded_submissions",
          reasonMessage: `${params.assignments.submitted} submission(s) exist (${params.assignments.ungraded} ungraded), so none are graded yet.`,
          reasonMessageFa: `${params.assignments.submitted} ارسال وجود دارد (${params.assignments.ungraded} بدون نمره) اما هنوز نمره‌دهی نشده‌اند.`,
          configuredWeight: params.config.assignmentWeight,
        });
      }
    } else if (comp === "attendance") {
      if (params.attendance.totalSessions === 0) {
        details.push({
          component: "attendance",
          label: "Attendance",
          labelFa: "حضور و غیاب",
          reasonCode: "no_sessions_configured",
          reasonMessage: "No active class sessions are configured for this course.",
          reasonMessageFa: "هیچ جلسه کلاسی فعالی برای این دوره تعریف نشده است.",
          configuredWeight: params.config.attendanceWeight,
        });
      } else {
        details.push({
          component: "attendance",
          label: "Attendance",
          labelFa: "حضور و غیاب",
          reasonCode: "sessions_without_records",
          reasonMessage: `${params.attendance.totalSessions} class session(s) exist, but no attendance records have been entered for this student.`,
          reasonMessageFa: `${params.attendance.totalSessions} جلسه کلاسی وجود دارد اما هیچ رکورد حضور و غیابی برای این دانشجو ثبت نشده است.`,
          configuredWeight: params.config.attendanceWeight,
        });
      }
    } else if (comp === "exams") {
      if (params.exams.total === 0) {
        details.push({
          component: "exams",
          label: "Exams",
          labelFa: "آزمون‌ها",
          reasonCode: "no_exams_configured",
          reasonMessage: "No published exams are configured for this course.",
          reasonMessageFa: "هیچ آزمون فعالی برای این دوره تعریف نشده است.",
          configuredWeight: params.config.examWeight,
        });
      } else if (params.exams.pendingGrading > 0) {
        details.push({
          component: "exams",
          label: "Exams",
          labelFa: "آزمون‌ها",
          reasonCode: "pending_grading",
          reasonMessage: `${params.exams.pendingGrading} exam attempt(s) are awaiting manual grading.`,
          reasonMessageFa: `${params.exams.pendingGrading} آزمون در انتظار تصحیح دستی است.`,
          configuredWeight: params.config.examWeight,
        });
      } else if (params.exams.unpublished > 0) {
        details.push({
          component: "exams",
          label: "Exams",
          labelFa: "آزمون‌ها",
          reasonCode: "unpublished_results",
          reasonMessage: `${params.exams.unpublished} graded exam result(s) have not been published yet.`,
          reasonMessageFa: `${params.exams.unpublished} نتیجه آزمون هنوز منتشر نشده است.`,
          configuredWeight: params.config.examWeight,
        });
      } else {
        details.push({
          component: "exams",
          label: "Exams",
          labelFa: "آزمون‌ها",
          reasonCode: "not_attempted",
          reasonMessage: `${params.exams.total} exam(s) exist, but this student has no completed attempt.`,
          reasonMessageFa: `${params.exams.total} آزمون تعریف شده اما دانشجو هنوز در هیچ آزمونی شرکت نکرده است.`,
          configuredWeight: params.config.examWeight,
        });
      }
    }
  }
  return details;
}

function formatDateOnly(val: any): string | null {
  if (!val) return null;
  if (val instanceof Date) return val.toISOString().split("T")[0];
  return String(val).split("T")[0].split(" ")[0] || null;
}

export interface StudentEvaluationRow {
  enrollmentId: number | null;
  studentId: string;
  studentName: string;
  studentEmail: string;
  username: string;
  avatarUrl: string | null;
  enrollmentStatus: string;
  progress: number;
  joinedDate: string | null;
  completedAt: string | null;
  attendance: StudentAttendanceStats;
  assignments: {
    total: number;
    submitted: number;
    graded: number;
    ungraded: number;
    missing: number;
    average: number | null;
    items: AssignmentEvaluationItem[];
  };
  exams: {
    total: number;
    validIncluded: number;
    pendingGrading: number;
    unpublished: number;
    average: number | null;
    items: ExamEvaluationItem[];
  };
  provisional: ProvisionalCalculation;
  evaluation: {
    id: string | null;
    status: string;
    proposedScore: number | null;
    proposedGrade: string | null;
    teacherNotes: string | null;
    overrideReason: string | null;
    teacherId: string | null;
    teacherName: string | null;
    submittedAt: string | null;
    approvedScore: number | null;
    approvedGrade: string | null;
    approvedGpa: number | null;
    adminId: string | null;
    adminName: string | null;
    adminNotes: string | null;
    reviewedAt: string | null;
    approvedAt: string | null;
    completedAt: string | null;
    version: number;
    weightsSnapshot: any | null;
    overrideUsed: boolean;
    calculationMethod: string | null;
    missingComponentsSnapshot: MissingComponentDetail[] | null;
    adjustedWeights: { examWeight: number; assignmentWeight: number; attendanceWeight: number } | null;
    failureReason: string | null;
    failureReasonVisible: boolean;
    failedBy: string | null;
    failedAt: string | null;
    decisionDate: string | null;
  };
  certificate: {
    id: string;
    certificateNumber: string;
    verificationCode: string;
    status: string;
    finalGrade: number | null;
    finalLetterGrade: string | null;
    gpa: string | null;
    issueDate: string | null;
    completionDate: string | null;
    revoked: boolean;
    revokedAt: string | null;
    revocationReason: string | null;
  } | null;
  displayStatus: string;
  history: any[];
}

export function deriveStudentDisplayStatus(
  enrollmentStatus: string,
  evalStatus: string,
  hasCertificate: boolean
): string {
  if (isFailedStatus(enrollmentStatus) || isFailedStatus(evalStatus)) {
    return "Failed";
  }
  if (enrollmentStatus === "Completed" || evalStatus === "Approved") {
    return hasCertificate ? "Completed" : "Completed";
  }
  if (evalStatus === "Pending Admin Approval") return "Awaiting Admin Approval";
  if (evalStatus === "Revision Requested") return "Awaiting Instructor Evaluation";
  if (evalStatus === "Rejected") return "In Progress";
  return "In Progress";
}

export async function buildCourseEvaluationOverview(
  courseId: string,
  options: {
    studentIdFilter?: string;
    includeHistory?: boolean;
    viewerRole?: "admin" | "teacher" | "student";
  } = {}
): Promise<{
  course: any;
  config: CourseEvaluationConfig;
  sessions: any[];
  students: StudentEvaluationRow[];
  summary: {
    totalStudents: number;
    completedStudents: number;
    failedStudentsCount: number;
    overrideApprovedCount: number;
    pendingApprovalCount: number;
    revisionRequestedCount: number;
    certificatesIssuedCount: number;
    missingAttendanceStudentsCount: number;
    averageProvisionalScore: number | null;
    averageApprovedScore: number | null;
  };
}> {
  const viewerRole = options.viewerRole || "admin";

  const [courseRows]: [any[], any] = await query(
    `SELECT c.id, c.title, c.code, c.teacher_id, c.status, c.start_date, c.end_date,
            u.name as teacher_name
     FROM courses c
     LEFT JOIN users u ON c.teacher_id = u.id
     WHERE c.id = ? AND c.deleted_at IS NULL
     LIMIT 1`,
    [courseId]
  );
  if (!courseRows || courseRows.length === 0) {
    throw Object.assign(new Error("Course not found."), { statusCode: 404, code: "COURSE_NOT_FOUND" });
  }
  const course = courseRows[0];
  const config = await getCourseEvaluationConfig(courseId);

  // Active enrollments (exclude Pending/Rejected enrollment requests)
  const enrollParams: any[] = [courseId];
  let enrollWhere = `e.course_id = ? AND u.deleted_at IS NULL AND COALESCE(e.status, 'Active') NOT IN ('Pending', 'Rejected', 'Cancelled')`;
  if (options.studentIdFilter) {
    enrollWhere += ` AND e.student_id = ?`;
    enrollParams.push(options.studentIdFilter);
  }

  const [enrollments]: [any[], any] = await query(
    `SELECT e.id as enrollment_id, e.student_id, e.status as enrollment_status,
            e.progress, e.attendance_percentage, e.avg_grade, e.final_letter_grade,
            e.joined_date, e.completed_at as enrollment_completed_at,
            e.failed_at as enrollment_failed_at,
            e.failure_reason as enrollment_failure_reason,
            e.failure_reason_visible as enrollment_failure_reason_visible,
            u.name as student_name, u.email as student_email, u.username, u.avatar_url
     FROM enrollments e
     INNER JOIN users u ON e.student_id = u.id
     WHERE ${enrollWhere}
     ORDER BY u.name ASC`,
    enrollParams
  );

  // Active non-cancelled class sessions
  const [sessions]: [any[], any] = await query(
    `SELECT id, title, date, time, duration, status, timezone
     FROM sessions
     WHERE course_id = ? AND deleted_at IS NULL AND COALESCE(status, '') != 'Cancelled'
     ORDER BY date ASC, time ASC, created_at ASC`,
    [courseId]
  );
  const activeSessionIds = (sessions || []).map((s: any) => String(s.id));

  // Attendance records
  const [attRows]: [any[], any] = await query(
    `SELECT att.session_id, att.student_id, att.status, att.notes, att.recorded_by, att.updated_at
     FROM session_attendance att
     INNER JOIN sessions s ON s.id = att.session_id
     WHERE s.course_id = ? AND s.deleted_at IS NULL AND COALESCE(s.status, '') != 'Cancelled'`,
    [courseId]
  );
  const attByStudent = new Map<string, Map<string, string>>();
  for (const r of attRows || []) {
    const sid = String(r.student_id);
    if (!attByStudent.has(sid)) attByStudent.set(sid, new Map());
    attByStudent.get(sid)!.set(String(r.session_id), String(r.status || ""));
  }

  // Active assignments (exclude Draft/Archived)
  const [assignments]: [any[], any] = await query(
    `SELECT id, title, due_date, max_points, status
     FROM assignments
     WHERE course_id = ? AND deleted_at IS NULL AND COALESCE(status, 'Published') NOT IN ('Draft', 'Archived')
     ORDER BY due_date ASC, created_at ASC`,
    [courseId]
  );

  const [assignmentSubs]: [any[], any] = await query(
    `SELECT s.assignment_id, s.student_id, s.status, s.grade, s.submitted_at
     FROM assignment_submissions s
     INNER JOIN assignments a ON a.id = s.assignment_id
     WHERE a.course_id = ? AND a.deleted_at IS NULL`,
    [courseId]
  );
  const assignSubMap = new Map<string, any>();
  for (const s of assignmentSubs || []) {
    assignSubMap.set(`${s.student_id}::${s.assignment_id}`, s);
  }

  // Active exams (exclude Draft/Archived/Rejected)
  const [exams]: [any[], any] = await query(
    `SELECT id, title, exam_type, status, max_points, pass_percentage, passing_score,
            results_published, require_teacher_grading
     FROM exams
     WHERE course_id = ? AND deleted_at IS NULL AND COALESCE(status, 'Published') NOT IN ('Draft', 'Archived', 'Rejected')
     ORDER BY created_at ASC`,
    [courseId]
  );

  const [examAttempts]: [any[], any] = await query(
    `SELECT ea.id, ea.exam_id, ea.student_id, ea.status, ea.total_score, ea.max_points,
            ea.requires_manual_grading, ea.results_released, ea.submitted_at, ea.graded_at
     FROM exam_attempts ea
     INNER JOIN exams ex ON ex.id = ea.exam_id
     WHERE ex.course_id = ? AND ex.deleted_at IS NULL`,
    [courseId]
  );
  const attemptsByKey = new Map<string, any[]>();
  for (const ea of examAttempts || []) {
    const key = `${ea.student_id}::${ea.exam_id}`;
    if (!attemptsByKey.has(key)) attemptsByKey.set(key, []);
    attemptsByKey.get(key)!.push(ea);
  }

  const [legacyExamSubs]: [any[], any] = await query(
    `SELECT es.exam_id, es.student_id, es.score, es.max_points, es.status,
            es.results_released, es.submitted_at, es.graded_at
     FROM exam_submissions es
     INNER JOIN exams ex ON ex.id = es.exam_id
     WHERE ex.course_id = ? AND ex.deleted_at IS NULL`,
    [courseId]
  );
  const legacySubByKey = new Map<string, any>();
  for (const es of legacyExamSubs || []) {
    legacySubByKey.set(`${es.student_id}::${es.exam_id}`, es);
  }

  // Existing final evaluations
  const [evalRows]: [any[], any] = await query(
    `SELECT cfe.*,
            tu.name as teacher_name,
            au.name as admin_name
     FROM course_final_evaluations cfe
     LEFT JOIN users tu ON cfe.teacher_id = tu.id
     LEFT JOIN users au ON cfe.admin_id = au.id
     WHERE cfe.course_id = ?`,
    [courseId]
  );
  const evalByStudent = new Map<string, any>();
  for (const er of evalRows || []) {
    evalByStudent.set(String(er.student_id), er);
  }

  // Existing certificates
  const [certRows]: [any[], any] = await query(
    `SELECT * FROM certificates WHERE course_id = ?`,
    [courseId]
  );
  const certByStudent = new Map<string, any>();
  for (const cr of certRows || []) {
    certByStudent.set(String(cr.student_id), cr);
  }

  // Optional evaluation history
  const historyByStudent = new Map<string, any[]>();
  if (options.includeHistory && viewerRole !== "student") {
    const [histRows]: [any[], any] = await query(
      `SELECT h.*, u.name as actor_name
       FROM course_evaluation_history h
       LEFT JOIN users u ON h.actor_id = u.id
       WHERE h.course_id = ?
       ORDER BY h.created_at DESC`,
      [courseId]
    );
    for (const h of histRows || []) {
      const sid = String(h.student_id);
      if (!historyByStudent.has(sid)) historyByStudent.set(sid, []);
      historyByStudent.get(sid)!.push({
        id: h.id,
        action: h.action,
        actorId: h.actor_id,
        actorName: h.actor_name || "System",
        actorRole: h.actor_role,
        previousStatus: h.previous_status,
        newStatus: h.new_status,
        score: h.score !== null && h.score !== undefined ? Number(h.score) : null,
        grade: h.grade || null,
        provisionalScore:
          h.provisional_score !== null && h.provisional_score !== undefined
            ? Number(h.provisional_score)
            : null,
        notes: h.notes || null,
        createdAt: h.created_at ? String(h.created_at) : null,
      });
    }
  }

  const students: StudentEvaluationRow[] = [];

  for (const enr of enrollments || []) {
    const studentId = String(enr.student_id);

    // 1. Attendance stats
    const attendance = computeAttendanceStats(
      activeSessionIds,
      attByStudent.get(studentId) || new Map()
    );

    // 2. Assignment stats (only graded assignments included in average)
    const assignItems: AssignmentEvaluationItem[] = [];
    let assignSubmitted = 0;
    let assignGraded = 0;
    let assignUngraded = 0;
    let assignMissing = 0;
    const assignPercentages: number[] = [];

    for (const a of assignments || []) {
      const maxPts = Math.max(1, Number(a.max_points || 100));
      const sub = assignSubMap.get(`${studentId}::${a.id}`);
      if (!sub) {
        assignMissing++;
        assignItems.push({
          assignmentId: String(a.id),
          title: a.title,
          maxPoints: maxPts,
          dueDate: formatDateOnly(a.due_date),
          submissionStatus: "Missing",
          grade: null,
          percentage: null,
          includedInAverage: false,
          submittedAt: null,
        });
        continue;
      }
      assignSubmitted++;
      const hasNumericGrade = sub.grade !== null && sub.grade !== undefined && sub.grade !== "";
      const isGraded = hasNumericGrade && (sub.status === "Graded" || hasNumericGrade);
      if (isGraded) {
        const g = Number(sub.grade);
        const pct = Math.max(0, Math.min(100, round2((g / maxPts) * 100)));
        assignGraded++;
        assignPercentages.push(pct);
        assignItems.push({
          assignmentId: String(a.id),
          title: a.title,
          maxPoints: maxPts,
          dueDate: formatDateOnly(a.due_date),
          submissionStatus: "Graded",
          grade: g,
          percentage: pct,
          includedInAverage: true,
          submittedAt: sub.submitted_at ? String(sub.submitted_at) : null,
        });
      } else {
        assignUngraded++;
        assignItems.push({
          assignmentId: String(a.id),
          title: a.title,
          maxPoints: maxPts,
          dueDate: formatDateOnly(a.due_date),
          submissionStatus: sub.status || "Pending",
          grade: null,
          percentage: null,
          includedInAverage: false,
          submittedAt: sub.submitted_at ? String(sub.submitted_at) : null,
        });
      }
    }

    const assignmentAvg =
      assignPercentages.length > 0
        ? round2(assignPercentages.reduce((a, b) => a + b, 0) / assignPercentages.length)
        : null;

    // 3. Exam stats (respect publication & manual grading rules)
    const examItems: ExamEvaluationItem[] = [];
    let validExamCount = 0;
    let pendingExamGrading = 0;
    let unpublishedExamCount = 0;
    const examPercentages: number[] = [];

    for (const ex of exams || []) {
      const maxPts = Math.max(1, Number(ex.max_points || 100));
      const examResultsPublished = Boolean(ex.results_published);
      const attempts = attemptsByKey.get(`${studentId}::${ex.id}`) || [];
      const legacySub = legacySubByKey.get(`${studentId}::${ex.id}`);

      if (attempts.length > 0) {
        // Choose highest-scoring finalized attempt, otherwise latest attempt
        const finished = attempts.filter(
          (at) => !["In Progress", "Started"].includes(String(at.status || ""))
        );
        const target =
          finished.length > 0
            ? [...finished].sort(
                (a, b) => Number(b.total_score || 0) - Number(a.total_score || 0)
              )[0]
            : attempts[attempts.length - 1];

        const needsManual =
          Boolean(target.requires_manual_grading) && String(target.status) !== "Graded";
        const isInProgress = ["In Progress", "Started"].includes(String(target.status || ""));
        const released = examResultsPublished || Boolean(target.results_released);

        if (isInProgress) {
          examItems.push({
            examId: String(ex.id),
            title: ex.title,
            examType: ex.exam_type || "Quiz",
            status: ex.status,
            maxPoints: maxPts,
            resultsPublished: released,
            score: null,
            percentage: null,
            includedInAverage: false,
            exclusionReason: "Attempt still in progress",
            attemptStatus: target.status,
            submittedAt: null,
            gradedAt: null,
          });
        } else if (needsManual) {
          pendingExamGrading++;
          examItems.push({
            examId: String(ex.id),
            title: ex.title,
            examType: ex.exam_type || "Quiz",
            status: ex.status,
            maxPoints: maxPts,
            resultsPublished: released,
            score: null,
            percentage: null,
            includedInAverage: false,
            exclusionReason: "Awaiting instructor manual grading",
            attemptStatus: target.status,
            submittedAt: target.submitted_at ? String(target.submitted_at) : null,
            gradedAt: null,
          });
        } else if (!released) {
          unpublishedExamCount++;
          examItems.push({
            examId: String(ex.id),
            title: ex.title,
            examType: ex.exam_type || "Quiz",
            status: ex.status,
            maxPoints: maxPts,
            resultsPublished: false,
            score: viewerRole === "student" ? null : Number(target.total_score ?? 0),
            percentage:
              viewerRole === "student"
                ? null
                : Math.max(
                    0,
                    Math.min(
                      100,
                      round2((Number(target.total_score ?? 0) / Math.max(1, Number(target.max_points || maxPts))) * 100)
                    )
                  ),
            includedInAverage: false,
            exclusionReason: "Results not yet published",
            attemptStatus: target.status,
            submittedAt: target.submitted_at ? String(target.submitted_at) : null,
            gradedAt: target.graded_at ? String(target.graded_at) : null,
          });
        } else {
          const score = Number(target.total_score ?? 0);
          const denom = Math.max(1, Number(target.max_points || maxPts));
          const pct = Math.max(0, Math.min(100, round2((score / denom) * 100)));
          validExamCount++;
          examPercentages.push(pct);
          examItems.push({
            examId: String(ex.id),
            title: ex.title,
            examType: ex.exam_type || "Quiz",
            status: ex.status,
            maxPoints: denom,
            resultsPublished: true,
            score: round2(score),
            percentage: pct,
            includedInAverage: true,
            exclusionReason: null,
            attemptStatus: target.status,
            submittedAt: target.submitted_at ? String(target.submitted_at) : null,
            gradedAt: target.graded_at ? String(target.graded_at) : null,
          });
        }
      } else if (legacySub) {
        const released = examResultsPublished || Boolean(legacySub.results_released);
        const hasScore = legacySub.score !== null && legacySub.score !== undefined;
        const isPending = !hasScore || legacySub.status === "Pending" || legacySub.status === "Submitted";
        if (isPending) {
          pendingExamGrading++;
          examItems.push({
            examId: String(ex.id),
            title: ex.title,
            examType: ex.exam_type || "Quiz",
            status: ex.status,
            maxPoints: maxPts,
            resultsPublished: released,
            score: null,
            percentage: null,
            includedInAverage: false,
            exclusionReason: "Awaiting grading",
            attemptStatus: legacySub.status,
            submittedAt: legacySub.submitted_at ? String(legacySub.submitted_at) : null,
            gradedAt: null,
          });
        } else if (!released) {
          unpublishedExamCount++;
          examItems.push({
            examId: String(ex.id),
            title: ex.title,
            examType: ex.exam_type || "Quiz",
            status: ex.status,
            maxPoints: maxPts,
            resultsPublished: false,
            score: viewerRole === "student" ? null : Number(legacySub.score),
            percentage: null,
            includedInAverage: false,
            exclusionReason: "Results not yet published",
            attemptStatus: legacySub.status,
            submittedAt: legacySub.submitted_at ? String(legacySub.submitted_at) : null,
            gradedAt: legacySub.graded_at ? String(legacySub.graded_at) : null,
          });
        } else {
          const denom = Math.max(1, Number(legacySub.max_points || maxPts));
          const score = Number(legacySub.score);
          const pct = Math.max(0, Math.min(100, round2((score / denom) * 100)));
          validExamCount++;
          examPercentages.push(pct);
          examItems.push({
            examId: String(ex.id),
            title: ex.title,
            examType: ex.exam_type || "Quiz",
            status: ex.status,
            maxPoints: denom,
            resultsPublished: true,
            score: round2(score),
            percentage: pct,
            includedInAverage: true,
            exclusionReason: null,
            attemptStatus: legacySub.status,
            submittedAt: legacySub.submitted_at ? String(legacySub.submitted_at) : null,
            gradedAt: legacySub.graded_at ? String(legacySub.graded_at) : null,
          });
        }
      } else {
        examItems.push({
          examId: String(ex.id),
          title: ex.title,
          examType: ex.exam_type || "Quiz",
          status: ex.status,
          maxPoints: maxPts,
          resultsPublished: examResultsPublished,
          score: null,
          percentage: null,
          includedInAverage: false,
          exclusionReason: "Not attempted",
          attemptStatus: null,
          submittedAt: null,
          gradedAt: null,
        });
      }
    }

    const examAvg =
      examPercentages.length > 0
        ? round2(examPercentages.reduce((a, b) => a + b, 0) / examPercentages.length)
        : null;

    // 4. Provisional weighted calculation (using current course config — does NOT mutate approved history)
    const provisionalBase = calculateWeightedProvisionalScore(
      examAvg,
      assignmentAvg,
      attendance.percentage,
      config
    );
    const provisional: ProvisionalCalculation = {
      ...provisionalBase,
      missingComponentDetails: buildMissingComponentDetails({
        missingComponents: provisionalBase.missingComponents,
        config,
        attendance,
        assignments: {
          total: (assignments || []).length,
          submitted: assignSubmitted,
          graded: assignGraded,
          ungraded: assignUngraded,
          missing: assignMissing,
        },
        exams: {
          total: (exams || []).length,
          validIncluded: validExamCount,
          pendingGrading: pendingExamGrading,
          unpublished: unpublishedExamCount,
        },
      }),
    };

    const evalRow = evalByStudent.get(studentId);
    const certRow = certByStudent.get(studentId);

    const rawEvalStatus = evalRow?.status || (
      isFailedStatus(enr.enrollment_status)
        ? "failed"
        : enr.enrollment_status === "Completed"
          ? "Approved"
          : "Not Evaluated"
    );
    const isFailed = isFailedStatus(enr.enrollment_status) || isFailedStatus(rawEvalStatus);
    const evalStatus = isFailed ? "failed" : rawEvalStatus;

    const approvedScore =
      evalRow?.approved_score !== null && evalRow?.approved_score !== undefined
        ? Number(evalRow.approved_score)
        : (enr.enrollment_status === "Completed" || isFailed) && enr.avg_grade !== null && enr.avg_grade !== undefined
          ? Number(enr.avg_grade)
          : null;
    const approvedGrade =
      evalRow?.approved_grade ||
      enr.final_letter_grade ||
      (approvedScore !== null ? resolveLetterGrade(approvedScore, config.gradeScale)?.letter ?? null : null);

    let weightsSnapshot: any = null;
    if (evalRow?.weights_snapshot_json) {
      try {
        weightsSnapshot = JSON.parse(evalRow.weights_snapshot_json);
      } catch {
        weightsSnapshot = null;
      }
    }

    let missingComponentsSnapshot: MissingComponentDetail[] | null = null;
    if (evalRow?.missing_components_json) {
      try {
        missingComponentsSnapshot = JSON.parse(evalRow.missing_components_json);
      } catch {
        missingComponentsSnapshot = null;
      }
    }

    let adjustedWeights: { examWeight: number; assignmentWeight: number; attendanceWeight: number } | null = null;
    if (evalRow?.adjusted_weights_json) {
      try {
        adjustedWeights = JSON.parse(evalRow.adjusted_weights_json);
      } catch {
        adjustedWeights = null;
      }
    }

    const failureReasonRaw: string | null =
      evalRow?.failure_reason || enr.enrollment_failure_reason || null;
    const failureReasonVisible = Boolean(
      evalRow?.failure_reason_visible || enr.enrollment_failure_reason_visible
    );
    const failedAt =
      evalRow?.failed_at || enr.enrollment_failed_at
        ? String(evalRow?.failed_at || enr.enrollment_failed_at)
        : null;
    const decisionDate = isFailed
      ? formatDateOnly(failedAt || evalRow?.reviewed_at)
      : formatDateOnly(evalRow?.approved_at || evalRow?.completed_at || enr.enrollment_completed_at);

    const certRevoked = Boolean(certRow?.revoked_at);
    const certObj = certRow
      ? {
          id: String(certRow.id),
          certificateNumber: certRow.certificate_number || "",
          verificationCode: certRow.verification_token || certRow.certificate_number || "",
          status: certRevoked ? "Revoked" : certRow.status || "Draft",
          finalGrade:
            certRow.final_grade !== null && certRow.final_grade !== undefined
              ? Number(certRow.final_grade)
              : null,
          finalLetterGrade: certRow.final_letter_grade || null,
          gpa: certRow.gpa !== null && certRow.gpa !== undefined ? String(certRow.gpa) : null,
          issueDate: formatDateOnly(certRow.issue_date),
          completionDate: formatDateOnly(certRow.completion_date),
          revoked: certRevoked,
          revokedAt: certRow.revoked_at ? String(certRow.revoked_at) : null,
          revocationReason: viewerRole === "student" ? null : certRow.revocation_reason || null,
        }
      : null;

    const displayStatus = deriveStudentDisplayStatus(
      String(enr.enrollment_status || "Active"),
      evalStatus,
      Boolean(certObj && certObj.status === "Approved" && !certObj.revoked)
    );

    // Privacy scoping: never expose provisional teacher drafts, override reasons, or admin-only notes to students
    const safeEvaluation =
      viewerRole === "student"
        ? {
            id: evalRow?.id || null,
            status: isFailed
              ? "failed"
              : evalStatus === "Approved" || enr.enrollment_status === "Completed"
                ? "Approved"
                : evalStatus,
            proposedScore: null,
            proposedGrade: null,
            teacherNotes: null,
            overrideReason: null,
            teacherId: null,
            teacherName: null,
            submittedAt: null,
            approvedScore:
              isFailed || enr.enrollment_status === "Completed" || evalStatus === "Approved"
                ? approvedScore
                : null,
            approvedGrade:
              isFailed || enr.enrollment_status === "Completed" || evalStatus === "Approved"
                ? approvedGrade
                : null,
            approvedGpa:
              (enr.enrollment_status === "Completed" || evalStatus === "Approved") &&
              !isFailed &&
              evalRow?.approved_gpa !== null &&
              evalRow?.approved_gpa !== undefined
                ? Number(evalRow.approved_gpa)
                : null,
            adminId: null,
            adminName: null,
            adminNotes: null,
            reviewedAt: null,
            approvedAt: !isFailed && evalRow?.approved_at ? String(evalRow.approved_at) : null,
            completedAt:
              !isFailed && (evalRow?.completed_at || enr.enrollment_completed_at)
                ? String(evalRow?.completed_at || enr.enrollment_completed_at)
                : null,
            version: Number(evalRow?.version || 0),
            weightsSnapshot: null,
            overrideUsed: Boolean(evalRow?.override_used),
            calculationMethod: null,
            missingComponentsSnapshot: null,
            adjustedWeights: null,
            failureReason: isFailed && failureReasonVisible ? failureReasonRaw : null,
            failureReasonVisible: isFailed ? failureReasonVisible : false,
            failedBy: null,
            failedAt: isFailed ? failedAt : null,
            decisionDate,
          }
        : {
            id: evalRow?.id || null,
            status: evalStatus,
            proposedScore:
              evalRow?.proposed_score !== null && evalRow?.proposed_score !== undefined
                ? Number(evalRow.proposed_score)
                : null,
            proposedGrade: evalRow?.proposed_grade || null,
            teacherNotes: evalRow?.teacher_notes || null,
            overrideReason: evalRow?.override_reason || null,
            teacherId: evalRow?.teacher_id || null,
            teacherName: evalRow?.teacher_name || null,
            submittedAt: evalRow?.submitted_at ? String(evalRow.submitted_at) : null,
            approvedScore,
            approvedGrade,
            approvedGpa:
              evalRow?.approved_gpa !== null && evalRow?.approved_gpa !== undefined
                ? Number(evalRow.approved_gpa)
                : null,
            adminId: evalRow?.admin_id || null,
            adminName: evalRow?.admin_name || null,
            adminNotes: evalRow?.admin_notes || null,
            reviewedAt: evalRow?.reviewed_at ? String(evalRow.reviewed_at) : null,
            approvedAt: evalRow?.approved_at ? String(evalRow.approved_at) : null,
            completedAt:
              evalRow?.completed_at || enr.enrollment_completed_at
                ? String(evalRow?.completed_at || enr.enrollment_completed_at)
                : null,
            version: Number(evalRow?.version || 0),
            weightsSnapshot,
            overrideUsed: Boolean(evalRow?.override_used),
            calculationMethod: evalRow?.calculation_method || null,
            missingComponentsSnapshot,
            adjustedWeights,
            failureReason: failureReasonRaw,
            failureReasonVisible,
            failedBy: evalRow?.failed_by || null,
            failedAt,
            decisionDate,
          };

    students.push({
      enrollmentId: enr.enrollment_id ? Number(enr.enrollment_id) : null,
      studentId,
      studentName: enr.student_name,
      studentEmail: enr.student_email || "",
      username: enr.username || "",
      avatarUrl: enr.avatar_url || null,
      enrollmentStatus: String(enr.enrollment_status || "Active"),
      progress: Number(enr.progress || 0),
      joinedDate: formatDateOnly(enr.joined_date),
      completedAt: formatDateOnly(enr.enrollment_completed_at || evalRow?.completed_at),
      attendance,
      assignments: {
        total: (assignments || []).length,
        submitted: assignSubmitted,
        graded: assignGraded,
        ungraded: assignUngraded,
        missing: assignMissing,
        average: assignmentAvg,
        items: assignItems,
      },
      exams: {
        total: (exams || []).length,
        validIncluded: validExamCount,
        pendingGrading: pendingExamGrading,
        unpublished: unpublishedExamCount,
        average: examAvg,
        items: examItems,
      },
      provisional:
        viewerRole === "student"
          ? {
              ...provisional,
              finalScore: null,
              availableOnlyScore: null,
              letterGrade: null,
              gpa: null,
              overrideOptions: null,
            }
          : provisional,
      evaluation: safeEvaluation,
      certificate:
        certObj && (viewerRole !== "student" || (!isFailed && certObj.status === "Approved" && !certObj.revoked))
          ? certObj
          : null,
      displayStatus,
      history: viewerRole === "student" ? [] : historyByStudent.get(studentId) || [],
    });
  }

  // Summary metrics
  const failedStudentsCount = students.filter(
    (s) => isFailedStatus(s.enrollmentStatus) || isFailedStatus(s.evaluation.status)
  ).length;
  const completedStudents = students.filter(
    (s) =>
      !isFailedStatus(s.enrollmentStatus) &&
      !isFailedStatus(s.evaluation.status) &&
      (s.enrollmentStatus === "Completed" || s.evaluation.status === "Approved")
  ).length;
  const overrideApprovedCount = students.filter((s) => s.evaluation.overrideUsed).length;
  const pendingApprovalCount = students.filter(
    (s) => s.evaluation.status === "Pending Admin Approval"
  ).length;
  const revisionRequestedCount = students.filter(
    (s) => s.evaluation.status === "Revision Requested"
  ).length;
  const certificatesIssuedCount = students.filter(
    (s) => s.certificate && s.certificate.status === "Approved" && !s.certificate.revoked
  ).length;
  const missingAttendanceStudentsCount = students.filter((s) => !s.attendance.hasData).length;
  const provScores = students
    .map((s) => s.provisional.finalScore)
    .filter((v): v is number => v !== null);
  const appScores = students
    .filter((s) => !isFailedStatus(s.evaluation.status))
    .map((s) => s.evaluation.approvedScore)
    .filter((v): v is number => v !== null);

  return {
    course: {
      id: String(course.id),
      title: course.title,
      code: course.code,
      teacherId: course.teacher_id || null,
      teacherName: course.teacher_name || "Unassigned",
      status: course.status,
      startDate: formatDateOnly(course.start_date),
      endDate: formatDateOnly(course.end_date),
    },
    config,
    sessions: (sessions || []).map((s: any) => ({
      id: String(s.id),
      title: s.title,
      date: formatDateOnly(s.date),
      time: s.time || "",
      duration: s.duration || "",
      status: s.status || "Scheduled",
      timezone: s.timezone || "Asia/Tehran",
    })),
    students,
    summary: {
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
    },
  };
}

export async function recordEvaluationHistory(
  execFn: (sql: string, params?: any[]) => Promise<any>,
  entry: {
    evaluationId: string;
    courseId: string;
    studentId: string;
    action: string;
    actorId: string;
    actorRole: string;
    previousStatus: string | null;
    newStatus: string;
    score?: number | null;
    grade?: string | null;
    provisionalScore?: number | null;
    notes?: string | null;
    snapshot?: any;
  }
): Promise<void> {
  const id = `ceh-${Date.now()}-${crypto.randomBytes(4).toString("hex")}`;
  await execFn(
    `INSERT INTO course_evaluation_history (
      id, evaluation_id, course_id, student_id, action, actor_id, actor_role,
      previous_status, new_status, score, grade, provisional_score, notes, snapshot_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      entry.evaluationId,
      entry.courseId,
      entry.studentId,
      entry.action,
      entry.actorId,
      entry.actorRole,
      entry.previousStatus,
      entry.newStatus,
      entry.score ?? null,
      entry.grade ?? null,
      entry.provisionalScore ?? null,
      entry.notes ?? null,
      entry.snapshot ? JSON.stringify(entry.snapshot) : null,
    ]
  );
}

/**
 * Transaction-safe, idempotent certificate issuance for an approved, completed enrollment.
 * Never duplicates an already-issued certificate for the same (student_id, course_id).
 */
export async function issueCertificateTransactional(
  execFn: (sql: string, params?: any[]) => Promise<any>,
  params: {
    studentId: string;
    studentName: string;
    courseId: string;
    courseTitle: string;
    enrollmentId: number | null;
    evaluationId: string | null;
    approvedBy: string;
    finalScore: number;
    finalLetterGrade: string;
    gpa: number;
    completionDate: string;
  }
): Promise<{
  id: string;
  certificateNumber: string;
  verificationCode: string;
  alreadyIssued: boolean;
  issueDate: string;
  status: string;
}> {
  // Authoritative safeguard: never issue or re-approve certificates for failed students
  const [enrCheck]: [any[], any] = await execFn(
    `SELECT status FROM enrollments WHERE student_id = ? AND course_id = ? LIMIT 1 FOR UPDATE`,
    [params.studentId, params.courseId]
  );
  if (enrCheck?.[0] && isFailedStatus(enrCheck[0].status)) {
    throw Object.assign(
      new Error("امکان صدور گواهینامه برای دانشجوی مردود وجود ندارد. / Cannot issue certificate for a failed student."),
      { statusCode: 400, code: "STUDENT_FAILED" }
    );
  }
  const [evalCheck]: [any[], any] = await execFn(
    `SELECT status FROM course_final_evaluations WHERE student_id = ? AND course_id = ? LIMIT 1 FOR UPDATE`,
    [params.studentId, params.courseId]
  );
  if (evalCheck?.[0] && isFailedStatus(evalCheck[0].status)) {
    throw Object.assign(
      new Error("امکان صدور گواهینامه برای دانشجوی مردود وجود ندارد. / Cannot issue certificate for a failed student."),
      { statusCode: 400, code: "STUDENT_FAILED" }
    );
  }

  const [existingRows]: [any[], any] = await execFn(
    `SELECT * FROM certificates WHERE student_id = ? AND course_id = ? LIMIT 1 FOR UPDATE`,
    [params.studentId, params.courseId]
  );

  const todayStr = new Date().toISOString().split("T")[0];

  if (existingRows && existingRows.length > 0) {
    const existing = existingRows[0];
    if (existing.status === "Approved") {
      return {
        id: String(existing.id),
        certificateNumber: existing.certificate_number || "",
        verificationCode: existing.verification_token || existing.certificate_number || "",
        alreadyIssued: true,
        issueDate: formatDateOnly(existing.issue_date) || todayStr,
        status: "Approved",
      };
    }

    const certNumber =
      existing.certificate_number ||
      `RZ-${new Date().getFullYear()}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
    const verifToken =
      existing.verification_token || `VRF-${crypto.randomBytes(6).toString("hex").toUpperCase()}`;

    await execFn(
      `UPDATE certificates
       SET status = 'Approved',
           revoked_at = NULL,
           revoked_by = NULL,
           revocation_reason = NULL,
           issue_date = COALESCE(issue_date, ?),
           completion_date = COALESCE(completion_date, ?),
           certificate_number = ?,
           verification_token = ?,
           final_grade = ?,
           final_letter_grade = ?,
           gpa = ?,
           enrollment_id = COALESCE(enrollment_id, ?),
           evaluation_id = COALESCE(evaluation_id, ?),
           approved_by = ?
       WHERE id = ?`,
      [
        todayStr,
        params.completionDate,
        certNumber,
        verifToken,
        round2(params.finalScore),
        params.finalLetterGrade,
        round2(params.gpa),
        params.enrollmentId,
        params.evaluationId,
        params.approvedBy,
        existing.id,
      ]
    );

    return {
      id: String(existing.id),
      certificateNumber: certNumber,
      verificationCode: verifToken,
      alreadyIssued: false,
      issueDate: formatDateOnly(existing.issue_date) || todayStr,
      status: "Approved",
    };
  }

  const newCertId = `cert-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`;
  const certNumber = `RZ-${new Date().getFullYear()}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
  const verifToken = `VRF-${crypto.randomBytes(6).toString("hex").toUpperCase()}`;

  try {
    await execFn(
      `INSERT INTO certificates (
        id, student_id, student_name, course_id, course_title,
        certificate_number, verification_token, final_grade, final_letter_grade,
        gpa, issue_date, completion_date, enrollment_id, evaluation_id, approved_by, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Approved')`,
      [
        newCertId,
        params.studentId,
        params.studentName,
        params.courseId,
        params.courseTitle,
        certNumber,
        verifToken,
        round2(params.finalScore),
        params.finalLetterGrade,
        round2(params.gpa),
        todayStr,
        params.completionDate,
        params.enrollmentId,
        params.evaluationId,
        params.approvedBy,
      ]
    );
  } catch (err: any) {
    const isDup =
      err?.code === "ER_DUP_ENTRY" ||
      /UNIQUE constraint failed|Duplicate entry/i.test(String(err?.message || ""));
    if (!isDup) throw err;

    const [dupRows]: [any[], any] = await execFn(
      `SELECT * FROM certificates WHERE student_id = ? AND course_id = ? LIMIT 1`,
      [params.studentId, params.courseId]
    );
    if (dupRows && dupRows.length > 0) {
      const existing = dupRows[0];
      return {
        id: String(existing.id),
        certificateNumber: existing.certificate_number || "",
        verificationCode: existing.verification_token || existing.certificate_number || "",
        alreadyIssued: true,
        issueDate: formatDateOnly(existing.issue_date) || todayStr,
        status: existing.status || "Approved",
      };
    }
    throw err;
  }

  return {
    id: newCertId,
    certificateNumber: certNumber,
    verificationCode: verifToken,
    alreadyIssued: false,
    issueDate: todayStr,
    status: "Approved",
  };
}
