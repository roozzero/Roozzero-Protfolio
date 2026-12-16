export interface AdminUser {
  id: string;
  name: string;
  username?: string;
  email: string;
  phone: string;
  role: "super-admin" | "admin" | "teacher" | "student" | "user" | string;
  roleId?: number;
  roleName?: string;
  status: "Active" | "Inactive" | "Suspended" | string;
  lastLogin?: string;
  joinedDate?: string;
  avatar?: string;
}

export interface AdminUserProfile {
  id: string;
  name: string;
  username?: string | null;
  email: string;
  phone?: string | null;
  role: "admin" | "teacher" | "student" | "user" | string;
  roleId: number;
  roleName: string;
  status: "Active" | "Inactive" | "Suspended" | string;
  avatarUrl?: string | null;
  bio?: string | null;
  department?: string | null;
  titlePrefix?: string | null;
  specialization?: string | null;
  provider?: string | null;
  joinedDate?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
  lastLoginAt?: string | null;
  enrolledCoursesCount?: number;
  assignedCoursesCount?: number;
}

export interface DashboardStats {
  totalUsers: number;
  normalUsers: number;
  students: number;
  teachers: number;
  administrators: number;
  activeStudents: number;
  totalCourses: number;
  activeEnrollments: number;
  unreadMessages: number;
  totalCertificates: number;
}

export interface CourseRequest {
  id: string;
  teacherId: string;
  teacherName: string;
  type: string;
  title: string;
  details: string;
  status: "Pending" | "Approved" | "Rejected" | "Revision Needed" | string;
  date: string;
  notes?: string;
}

export interface Enrollment {
  id: string;
  studentId: string;
  studentName: string;
  courseId: string;
  courseTitle: string;
  seasonId: string;
  seasonName: string;
  enrollmentDate: string;
  paymentStatus: "Paid" | "Pending" | "Unpaid" | string;
  courseStatus: "Enrolled" | "Completed" | "Dropped" | string;
}

export type ExamQuestionType =
  | "multiple_choice"
  | "multiple_select"
  | "true_false"
  | "short_answer"
  | "descriptive";

export interface ExamOption {
  id?: string;
  optionText: string;
  isCorrect: boolean;
  sortOrder?: number;
}

export interface ExamQuestion {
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
  gradingRubric?: string;
  explanation?: string;
  options: ExamOption[];
}

export interface Exam {
  id: string;
  title: string;
  description?: string;
  instructions?: string;
  examType?: string;
  courseId: string;
  courseTitle: string;
  teacherId?: string | null;
  teacherName?: string;
  durationMinutes?: number;
  dueDate: string;
  startAt?: string | null;
  endAt?: string | null;
  maxPoints: number;
  passingScore?: number;
  passPercentage?: number;
  maxAttempts?: number;
  randomizeQuestions?: boolean;
  randomizeOptions?: boolean;
  allowBackNavigation?: boolean;
  showCorrectAnswers?: boolean;
  showImmediateResults?: boolean;
  requireTeacherGrading?: boolean;
  allowLateSubmissions?: boolean;
  partialCreditMultiSelect?: boolean;
  questionsCount?: number;
  totalQuestionPoints?: number;
  attemptsCount?: number;
  inProgressCount?: number;
  pendingGradingCount?: number;
  gradedCount?: number;
  passRate?: number;
  avgScore?: number;
  status: "Published" | "Draft" | "Pending Approval" | "Closed" | "Graded" | string;
  approvalStatus?: "Approved" | "Pending Approval" | "Rejected" | "Draft" | string;
  approvalNotes?: string;
  resultsPublished?: boolean;
  questions?: ExamQuestion[];
}

export interface ActivityLog {
  id: string;
  timestamp: string;
  username: string;
  role: string;
  action: string;
  module: string;
  status: "Success" | "Warning" | "Error" | string;
}

export interface RolePermission {
  role: "super-admin" | "admin" | "teacher" | "student" | string;
  permissions: {
    certificateApproval?: boolean;
    courseManagement?: boolean;
    userManagement?: boolean;
    systemSettings?: boolean;
    [key: string]: boolean | undefined;
  };
}
