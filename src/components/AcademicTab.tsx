import React, { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import { motion, AnimatePresence } from "motion/react";
import { 
  Plus, Edit2, Trash2, Check, X, Shield, BookOpen, Clock, Users, Award, 
  Copy, CheckCircle2, AlertTriangle, Layers, Calendar, Search, RefreshCw,
  Globe, Eye, EyeOff, ArrowLeft, UserPlus, UserMinus, Sparkles, Filter,
  Crop, Upload, ExternalLink, ListChecks, DollarSign, CheckCircle, Video, AlertCircle,
  FileText, Download, MessageSquare, Send, Lock, Unlock, Star, Link2, Paperclip, ClipboardList, MessageCircle
} from "lucide-react";
import { CourseRequest, Enrollment, AdminUser } from "./AdminDashboard/types";
import { Course, Student } from "../types/teacher";
import { adminApi, teacherApi, downloadProtectedFile } from "../lib/api";
import { getSessionAvailability, getLocalTodayDateOnly, normalizeDateOnlyInput } from "../lib/sessionWindow";
import ImageCropperModal from "./common/ImageCropperModal";
import CourseSyllabusModal, { SyllabusItem } from "./common/CourseSyllabusModal";
import DeleteConfirmModal from "./common/DeleteConfirmModal";
import { CourseCoverImage } from "./common/CourseCoverImage";
import AssignmentsSection from "./common/AssignmentsSection";
import ResourcesSection from "./common/ResourcesSection";
import AssignmentSubmissionsModal from "./common/AssignmentSubmissionsModal";
import { createSafeBackdropProps, useGlobalModalEscape, useModalDismiss, UnsavedChangesDialog } from "./common/modalDismiss";
import {
  ResourceFilterBar,
  ResourceFileCategory,
  filterResourcesList,
  getResourceIconBadge
} from "./common/ResourceFilterBar";
import CourseWorkspaceTitle from "./common/CourseWorkspaceTitle";
import FinalEvaluationSection from "./common/FinalEvaluationSection";

interface AcademicTabProps {
  courses: any[];
  seasons?: any[];
  requests?: any[];
  enrollments?: any[];
  students?: any[];
  users?: AdminUser[];
  sessions?: any[];
  activeSubTab?: string;
  isLoading?: boolean;
  loadError?: string | null;
  onAddCourse: (course: any) => Promise<any> | void;
  onUpdateCourse: (id: string, course: any) => Promise<any> | void;
  onDeleteCourse: (id: string) => Promise<any> | void;
  onDuplicateCourse?: (id: string) => void;
  onApproveSeason?: (id: string) => void;
  onCancelSeason?: (id: string) => void;
  onUpdateEnrollmentPayment?: (id: string, payStatus: "Paid" | "Pending" | "Unpaid") => void;
  onUpdateEnrollmentStatus?: (id: string, status: "Enrolled" | "Completed" | "Dropped") => void;
  onApproveRequest?: (id: string) => Promise<any> | void;
  onRejectRequest?: (id: string, notes?: string) => Promise<any> | void;
  onApproveEnrollment?: (id: string) => Promise<any> | void;
  onRejectEnrollment?: (id: string, reason?: string) => Promise<any> | void;
  onAddSeason?: (season: any) => void;
  onReloadData?: () => void;
  showCustomToast?: (msg: string, type?: "success" | "info" | "warning") => void;
}

export default function AcademicTab({
  courses,
  seasons = [],
  requests = [],
  enrollments = [],
  students = [],
  users = [],
  sessions = [],
  activeSubTab,
  isLoading = false,
  loadError = null,
  onAddCourse,
  onUpdateCourse,
  onDeleteCourse,
  onDuplicateCourse,
  onUpdateEnrollmentPayment,
  onUpdateEnrollmentStatus,
  onApproveRequest,
  onRejectRequest,
  onApproveEnrollment,
  onRejectEnrollment,
  onReloadData,
  showCustomToast
}: AcademicTabProps) {
  const [subTab, setSubTab] = useState<"catalog" | "sessions" | "requests" | "enrollments">("catalog");
  const [catalogSearch, setCatalogSearch] = useState("");
  const [sessionCourseFilter, setSessionCourseFilter] = useState("all");

  useEffect(() => {
    if (activeSubTab && ["catalog", "sessions", "requests", "enrollments"].includes(activeSubTab)) {
      setSubTab(activeSubTab as any);
      setSelectedCourseId(null);
    }
  }, [activeSubTab]);

  // Teachers list derived from registered users
  const teachersList = users.filter((u) => {
    const rId = Number(u.roleId ?? (u as any).role_id);
    const rName = (u.roleName || u.role || "").toLowerCase();
    return rId === 2 || rName === "teacher" || rName === "instructor";
  });

  // Selected Course for deep management (students, syllabus, sessions, resources, assignments, discussions, feedback workspace)
  const [selectedCourseId, setSelectedCourseId] = useState<string | null>(null);
  const [selectedAssignmentModal, setSelectedAssignmentModal] = useState<any | null>(null);
  const [courseDetailData, setCourseDetailData] = useState<any | null>(null);
  const [isLoadingDetail, setIsLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [courseWorkspaceTab, setCourseWorkspaceTab] = useState<
    "overview" | "students" | "syllabus" | "sessions" | "resources" | "assignments" | "discussions" | "feedback" | "evaluation"
  >("overview");
  const [resourceSearch, setResourceSearch] = useState("");
  const [resourceTypeFilter, setResourceTypeFilter] = useState<ResourceFileCategory>("all");

  // Load course full details when selected
  const loadSelectedCourseDetail = async (courseId: string) => {
    setIsLoadingDetail(true);
    setDetailError(null);
    try {
      const res = await adminApi.getCourseDetail(courseId);
      if (res.success && res.data) {
        setCourseDetailData(res.data);
      }
    } catch (err: any) {
      console.error("Failed to load course details", err);
      setDetailError(err?.message || "Failed to load course workspace data from database.");
    } finally {
      setIsLoadingDetail(false);
    }
  };

  const handleJoinAdminSession = async (sess: any) => {
    const avail = getSessionAvailability(sess);
    if (!avail.canJoin) {
      showCustomToast?.(avail.message, "warning");
      return;
    }
    try {
      const res = await adminApi.joinSession(String(sess.id));
      const targetUrl = res?.data?.link || sess.link;
      if (targetUrl) {
        window.open(targetUrl, "_blank", "noopener,noreferrer");
      } else {
        showCustomToast?.("No live classroom link configured for this session.", "warning");
      }
    } catch (err: any) {
      showCustomToast?.(err?.message || avail.message, "warning");
    }
  };

  const handleDownloadProtected = async (url: string, fallbackName: string) => {
    if (!url) return;
    try {
      await downloadProtectedFile(url, fallbackName);
    } catch (err: any) {
      showCustomToast?.(err?.message || "Failed to download file.", "warning");
    }
  };

  useEffect(() => {
    if (selectedCourseId) {
      loadSelectedCourseDetail(selectedCourseId);
    } else {
      setCourseDetailData(null);
    }
  }, [selectedCourseId]);

  // Add / Edit Course Modal State
  const [showCourseModal, setShowCourseModal] = useState(false);
  const [editingCourseId, setEditingCourseId] = useState<string | null>(null);
  const [courseModalAlert, setCourseModalAlert] = useState<{ type: "error" | "success"; text: string } | null>(null);
  const [courseForm, setCourseForm] = useState<{
    title: string;
    code: string;
    teacherId: string;
    categoryId: number;
    price: string | number;
    sessionsCount: number;
    description: string;
    shortDescription: string;
    status: string;
    image: string;
    startDate: string;
    endDate: string;
    isPublished: boolean;
    syllabus: SyllabusItem[];
  }>({
    title: "",
    code: "",
    teacherId: "",
    categoryId: 1,
    price: "$199",
    sessionsCount: 12,
    description: "",
    shortDescription: "",
    status: "Active",
    image: "",
    startDate: "",
    endDate: "",
    isPublished: false,
    syllabus: []
  });
  const [isSubmittingCourse, setIsSubmittingCourse] = useState(false);

  // Inline Syllabus Module Builder inside Course Modal
  const [inlineModTitle, setInlineModTitle] = useState("");
  const [inlineModDuration, setInlineModDuration] = useState("4 hours");
  const [inlineModDesc, setInlineModDesc] = useState("");

  // Image Cropper Modal State
  const [showCropperModal, setShowCropperModal] = useState(false);

  // Form Syllabus Modal State (when adding/editing a course inside modal)
  const [showFormSyllabusModal, setShowFormSyllabusModal] = useState(false);

  // Syllabus Modal State (from Course Card)
  const [syllabusTargetCourse, setSyllabusTargetCourse] = useState<{
    id: string;
    title: string;
    syllabus: SyllabusItem[];
  } | null>(null);

  // Admin Session Modal State (Create / Edit Session)
  const [showSessionModal, setShowSessionModal] = useState(false);
  const [editingSessionId, setEditingSessionId] = useState<string | null>(null);
  const [sessionModalAlert, setSessionModalAlert] = useState<{ type: "error" | "success"; text: string } | null>(null);
  const [isSavingSession, setIsSavingSession] = useState(false);
  const [sessionForm, setSessionForm] = useState({
    courseId: "",
    title: "",
    date: "",
    time: "18:00",
    duration: "2 hours",
    link: "",
    status: "Scheduled"
  });

  // Delete Confirmation Modal State
  const [deleteModalState, setDeleteModalState] = useState<{
    isOpen: boolean;
    type: "course" | "student" | "request" | "session" | "resource" | "assignment" | "discussion" | "feedback";
    id: string;
    name: string;
    studentId?: string;
  }>({
    isOpen: false,
    type: "course",
    id: "",
    name: ""
  });
  const [isDeletingItem, setIsDeletingItem] = useState(false);

  // Course Proposal Rejection Modal State (requires non-empty rejection reason)
  const [rejectProposalModal, setRejectProposalModal] = useState<{
    isOpen: boolean;
    id: string;
    title: string;
    reason: string;
    error: string | null;
    isSubmitting: boolean;
  }>({
    isOpen: false,
    id: "",
    title: "",
    reason: "",
    error: null,
    isSubmitting: false
  });

  // Course Proposal Details Modal State (Item 4)
  const [proposalDetailModal, setProposalDetailModal] = useState<{
    isOpen: boolean;
    proposal: any | null;
    isLoading: boolean;
    error: string | null;
  }>({
    isOpen: false,
    proposal: null,
    isLoading: false,
    error: null
  });

  // Enrollment Approve / Reject State & Confirmation Modal (Item 5)
  const [enrollmentActionId, setEnrollmentActionId] = useState<string | null>(null);
  const [rejectEnrollmentModal, setRejectEnrollmentModal] = useState<{
    isOpen: boolean;
    enrollmentId: string;
    studentName: string;
    courseTitle: string;
    reason: string;
    error: string | null;
    isSubmitting: boolean;
  }>({
    isOpen: false,
    enrollmentId: "",
    studentName: "",
    courseTitle: "",
    reason: "",
    error: null,
    isSubmitting: false
  });

  const handleOpenProposalDetails = async (proposalRow: any) => {
    const targetId = String(proposalRow?.courseId || proposalRow?.id || "");
    setProposalDetailModal({
      isOpen: true,
      proposal: proposalRow,
      isLoading: Boolean(targetId),
      error: null
    });
    if (!targetId) return;
    try {
      const res = await adminApi.getCourseDetail(targetId);
      if (res.success && res.data) {
        setProposalDetailModal((prev) =>
          prev.isOpen && String(prev.proposal?.courseId || prev.proposal?.id) === targetId
            ? { ...prev, proposal: { ...proposalRow, ...res.data }, isLoading: false, error: null }
            : prev
        );
      } else {
        setProposalDetailModal((prev) => ({ ...prev, isLoading: false }));
      }
    } catch (err: any) {
      setProposalDetailModal((prev) => ({
        ...prev,
        isLoading: false,
        error: err?.message || "Could not load full proposal details."
      }));
    }
  };

  const handleApproveRosterEnrollment = async (enrollmentId: string, studentName?: string) => {
    if (!enrollmentId || enrollmentActionId) return;
    setEnrollmentActionId(enrollmentId);
    try {
      if (onApproveEnrollment) {
        await onApproveEnrollment(enrollmentId);
      } else {
        await adminApi.approveEnrollment(enrollmentId);
        showCustomToast?.(
          studentName ? `Approved enrollment for ${studentName}.` : "Student enrollment approved.",
          "success"
        );
        await onReloadData?.();
        window.dispatchEvent(new CustomEvent("courses_updated"));
      }
      if (selectedCourseId) {
        await loadSelectedCourseDetail(selectedCourseId);
      }
    } catch (err: any) {
      showCustomToast?.(err?.message || "Failed to approve student enrollment.", "warning");
    } finally {
      setEnrollmentActionId(null);
    }
  };

  const openRejectEnrollmentConfirm = (enrollmentId: string, studentName: string, courseTitle: string) => {
    setRejectEnrollmentModal({
      isOpen: true,
      enrollmentId,
      studentName: studentName || "Student",
      courseTitle: courseTitle || "Course",
      reason: "",
      error: null,
      isSubmitting: false
    });
  };

  const handleConfirmRejectEnrollment = async () => {
    const { enrollmentId, reason } = rejectEnrollmentModal;
    if (!enrollmentId || rejectEnrollmentModal.isSubmitting) return;
    const cleanReason = reason.trim();
    setRejectEnrollmentModal((prev) => ({ ...prev, isSubmitting: true, error: null }));
    setEnrollmentActionId(enrollmentId);
    try {
      if (onRejectEnrollment) {
        await onRejectEnrollment(enrollmentId, cleanReason || undefined);
      } else {
        await adminApi.rejectEnrollment(enrollmentId, cleanReason || undefined);
        showCustomToast?.("Student enrollment request rejected.", "info");
        await onReloadData?.();
        window.dispatchEvent(new CustomEvent("courses_updated"));
      }
      if (selectedCourseId) {
        await loadSelectedCourseDetail(selectedCourseId);
      }
      setRejectEnrollmentModal({
        isOpen: false,
        enrollmentId: "",
        studentName: "",
        courseTitle: "",
        reason: "",
        error: null,
        isSubmitting: false
      });
    } catch (err: any) {
      setRejectEnrollmentModal((prev) => ({
        ...prev,
        isSubmitting: false,
        error: err?.message || "Failed to reject enrollment request."
      }));
    } finally {
      setEnrollmentActionId(null);
    }
  };

  // Syllabus Revision Review State (Phase 5)
  const [syllabusReviewActionId, setSyllabusReviewActionId] = useState<string | null>(null);
  const [rejectRevisionState, setRejectRevisionState] = useState<{
    revisionId: string | null;
    reason: string;
    error: string | null;
  }>({
    revisionId: null,
    reason: "",
    error: null
  });

  const handleApprovePendingSyllabusRevision = async (courseId: string, revisionId: string) => {
    setSyllabusReviewActionId(revisionId);
    try {
      const res = await adminApi.approveSyllabusRevision(courseId, revisionId);
      if (!res?.success) {
        throw new Error((res as any)?.error?.message || "Failed to approve syllabus revision.");
      }
      showCustomToast?.(res.message || "Syllabus revision approved and published.", "success");
      setRejectRevisionState({ revisionId: null, reason: "", error: null });
      await loadSelectedCourseDetail(courseId);
      await onReloadData?.();
      window.dispatchEvent(new CustomEvent("courses_updated"));
    } catch (err: any) {
      showCustomToast?.(err?.message || "Failed to approve syllabus revision.", "warning");
    } finally {
      setSyllabusReviewActionId(null);
    }
  };

  const handleRejectPendingSyllabusRevision = async (courseId: string, revisionId: string) => {
    const cleanReason = rejectRevisionState.reason.trim();
    if (!cleanReason) {
      setRejectRevisionState(prev => ({ ...prev, error: "Please provide a clear rejection reason for the instructor." }));
      return;
    }
    setSyllabusReviewActionId(revisionId);
    try {
      const res = await adminApi.rejectSyllabusRevision(courseId, revisionId, cleanReason);
      if (!res?.success) {
        throw new Error((res as any)?.error?.message || "Failed to reject syllabus revision.");
      }
      showCustomToast?.(res.message || "Syllabus revision rejected. Approved syllabus remains unchanged.", "info");
      setRejectRevisionState({ revisionId: null, reason: "", error: null });
      await loadSelectedCourseDetail(courseId);
      await onReloadData?.();
    } catch (err: any) {
      setRejectRevisionState(prev => ({ ...prev, error: err?.message || "Failed to reject syllabus revision." }));
      showCustomToast?.(err?.message || "Failed to reject syllabus revision.", "warning");
    } finally {
      setSyllabusReviewActionId(null);
    }
  };

  const handleConfirmRejectProposal = async () => {
    const cleanReason = rejectProposalModal.reason.trim();
    if (!cleanReason) {
      setRejectProposalModal(prev => ({ ...prev, error: "A rejection reason is required before rejecting this course proposal." }));
      return;
    }
    setRejectProposalModal(prev => ({ ...prev, isSubmitting: true, error: null }));
    try {
      if (onRejectRequest) {
        await onRejectRequest(rejectProposalModal.id, cleanReason);
      } else {
        await adminApi.rejectCourseProposal(rejectProposalModal.id, cleanReason);
        await onReloadData?.();
      }
      showCustomToast?.(`Course proposal "${rejectProposalModal.title}" rejected with reason saved.`, "info");
      setProposalDetailModal((prev) =>
        prev.isOpen && String(prev.proposal?.id || prev.proposal?.courseId) === String(rejectProposalModal.id)
          ? { ...prev, isOpen: false }
          : prev
      );
      setRejectProposalModal({
        isOpen: false,
        id: "",
        title: "",
        reason: "",
        error: null,
        isSubmitting: false
      });
    } catch (err: any) {
      setRejectProposalModal(prev => ({
        ...prev,
        isSubmitting: false,
        error: err?.message || "Failed to reject course proposal."
      }));
    }
  };

  // Course Resource Modal State
  const [showResourceModal, setShowResourceModal] = useState(false);
  const [showDiscardResourceConfirm, setShowDiscardResourceConfirm] = useState(false);
  const [editingResourceId, setEditingResourceId] = useState<string | null>(null);
  const [resourceModalAlert, setResourceModalAlert] = useState<{ type: "error" | "success"; text: string } | null>(null);
  const [isSavingResource, setIsSavingResource] = useState(false);
  const [resourceFile, setResourceFile] = useState<File | null>(null);
  const [resourceForm, setResourceForm] = useState({
    title: "",
    description: "",
    externalUrl: "",
    fileType: "pdf",
    visibility: "Visible"
  });
  const [resourceInitialSnapshot, setResourceInitialSnapshot] = useState({
    title: "",
    description: "",
    externalUrl: "",
    fileType: "pdf",
    visibility: "Visible"
  });

  // Course Assignment Modal State
  const [showAssignmentModal, setShowAssignmentModal] = useState(false);
  const [editingAssignmentId, setEditingAssignmentId] = useState<string | null>(null);
  const [assignmentModalAlert, setAssignmentModalAlert] = useState<{ type: "error" | "success"; text: string } | null>(null);
  const [isSavingAssignment, setIsSavingAssignment] = useState(false);
  const [assignmentFile, setAssignmentFile] = useState<File | null>(null);
  const [assignmentForm, setAssignmentForm] = useState({
    title: "",
    description: "",
    instructions: "",
    publishDate: "",
    dueDate: "",
    maxPoints: 100,
    status: "Published",
    attachmentUrl: "",
    attachmentName: ""
  });

  // Course Discussion Modal & Reply State
  const [showDiscussionModal, setShowDiscussionModal] = useState(false);
  const [discussionModalAlert, setDiscussionModalAlert] = useState<{ type: "error" | "success"; text: string } | null>(null);
  const [isSavingDiscussion, setIsSavingDiscussion] = useState(false);
  const [discussionForm, setDiscussionForm] = useState({
    title: "",
    text: ""
  });
  const [replyTexts, setReplyTexts] = useState<Record<string, string>>({});
  const [replyingThreadId, setReplyingThreadId] = useState<string | null>(null);
  const [togglingThreadId, setTogglingThreadId] = useState<string | null>(null);

  // Course Feedback Modal State (Admin Feedback)
  const [showFeedbackModal, setShowFeedbackModal] = useState(false);
  const [editingFeedbackId, setEditingFeedbackId] = useState<string | null>(null);
  const [feedbackModalAlert, setFeedbackModalAlert] = useState<{ type: "error" | "success"; text: string } | null>(null);
  const [isSavingFeedback, setIsSavingFeedback] = useState(false);
  const [feedbackForm, setFeedbackForm] = useState<{
    title: string;
    content: string;
    visibility: "Visible" | "Internal";
  }>({
    title: "",
    content: "",
    visibility: "Visible"
  });

  // Toggle publish state loading tracking
  const [publishingCourseId, setPublishingCourseId] = useState<string | null>(null);

  // Add student to course modal
  const [showAddStudentModal, setShowAddStudentModal] = useState(false);
  const [availableStudents, setAvailableStudents] = useState<any[]>([]);
  const [isLoadingAvailableStudents, setIsLoadingAvailableStudents] = useState(false);
  const [studentSearchTerm, setStudentSearchTerm] = useState("");
  const [enrollingStudentId, setEnrollingStudentId] = useState<string | null>(null);
  const [studentModalAlert, setStudentModalAlert] = useState<{ type: "error" | "success"; text: string } | null>(null);

  const courseModalDismiss = useModalDismiss({
    isOpen: showCourseModal,
    onClose: () => setShowCourseModal(false),
    isDirty: Boolean(courseForm?.title?.trim?.() || courseForm?.description?.trim?.()),
  });
  const sessionModalDismiss = useModalDismiss({
    isOpen: showSessionModal,
    onClose: () => setShowSessionModal(false),
    isDirty: Boolean(sessionForm?.title?.trim?.() || sessionForm?.description?.trim?.()),
  });
  const rejectProposalDismiss = useModalDismiss({
    isOpen: rejectProposalModal.isOpen,
    onClose: () => setRejectProposalModal((p) => ({ ...p, isOpen: false })),
    isDirty: Boolean(rejectProposalModal.reason?.trim?.()),
    disabled: Boolean(rejectProposalModal.isSubmitting),
  });
  const proposalDetailBackdropRef = React.useRef(false);
  const rejectEnrollmentBackdropRef = React.useRef(false);
  const academicResourceBackdropRef = React.useRef(false);
  useGlobalModalEscape(
    proposalDetailModal.isOpen,
    () => setProposalDetailModal({ isOpen: false, proposal: null, isLoading: false, error: null })
  );
  useGlobalModalEscape(
    rejectEnrollmentModal.isOpen,
    () => setRejectEnrollmentModal((prev) => ({ ...prev, isOpen: false })),
    Boolean(rejectEnrollmentModal.isSubmitting)
  );
  const assignmentModalDismiss = useModalDismiss({
    isOpen: showAssignmentModal,
    onClose: () => setShowAssignmentModal(false),
    isDirty: Boolean(assignmentForm?.title?.trim?.() || assignmentForm?.description?.trim?.()),
  });
  const discussionModalDismiss = useModalDismiss({
    isOpen: showDiscussionModal,
    onClose: () => setShowDiscussionModal(false),
    isDirty: Boolean(discussionForm?.title?.trim?.() || discussionForm?.text?.trim?.()),
  });
  const feedbackModalDismiss = useModalDismiss({
    isOpen: showFeedbackModal,
    onClose: () => setShowFeedbackModal(false),
    isDirty: Boolean(feedbackForm.title.trim() || feedbackForm.content.trim()),
    disabled: isSavingFeedback,
  });
  const addStudentBackdropRef = React.useRef(false);
  useGlobalModalEscape(showAddStudentModal, () => setShowAddStudentModal(false));

  // Open Add Course Modal
  const handleOpenAddCourse = () => {
    setEditingCourseId(null);
    setCourseModalAlert(null);
    setInlineModTitle("");
    setInlineModDuration("4 hours");
    setInlineModDesc("");
    const today = new Date();
    const futureDate = new Date();
    futureDate.setDate(today.getDate() + 90);

    setCourseForm({
      title: "",
      code: `CRS-${Math.floor(100 + Math.random() * 900)}`,
      teacherId: teachersList[0]?.id || "",
      categoryId: 1,
      price: "$199",
      sessionsCount: 16,
      description: "",
      shortDescription: "",
      status: "Active",
      image: "https://images.unsplash.com/photo-1555066931-4365d14bab8c?q=80&w=800&auto=format&fit=crop",
      startDate: today.toISOString().split("T")[0],
      endDate: futureDate.toISOString().split("T")[0],
      isPublished: true,
      syllabus: []
    });
    setShowCourseModal(true);
  };

  // Open Edit Course Modal (Supports Admin-created and Teacher-created/requested courses)
  const handleOpenEditCourse = (course: any) => {
    setEditingCourseId(course.id);
    setCourseModalAlert(null);
    setInlineModTitle("");
    setInlineModDuration("4 hours");
    setInlineModDesc("");
    const isPub = Boolean(course.isPublished || course.status === "Published" || course.is_published);
    let existingSyl: SyllabusItem[] = [];
    if (Array.isArray(course.syllabusJson)) {
      existingSyl = course.syllabusJson;
    } else if (Array.isArray(course.syllabus)) {
      existingSyl = course.syllabus;
    } else if (typeof course.syllabus_json === "string") {
      try {
        existingSyl = JSON.parse(course.syllabus_json);
      } catch {}
    }
    setCourseForm({
      title: course.title || course.courseName || "",
      code: course.code || "",
      teacherId: course.teacherId || course.teacher_id || "",
      categoryId: course.categoryId || course.category_id || 1,
      price: course.price || "$0",
      sessionsCount: course.sessionsCount || course.sessions_count || 12,
      description: course.description || "",
      shortDescription: course.shortDescription || course.short_description || "",
      status: course.status || "Active",
      image: course.image || course.courseImage || "",
      startDate: course.startDate || course.start_date ? String(course.startDate || course.start_date).split("T")[0] : "",
      endDate: course.endDate || course.end_date ? String(course.endDate || course.end_date).split("T")[0] : "",
      isPublished: isPub,
      syllabus: existingSyl
    });
    setShowCourseModal(true);
  };

  const handleAddInlineSyllabusModule = () => {
    if (!inlineModTitle.trim()) {
      setCourseModalAlert({ type: "error", text: "Please enter a Module Title before clicking Add Module." });
      return;
    }
    const newMod: SyllabusItem = {
      id: `mod-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      title: inlineModTitle.trim(),
      duration: inlineModDuration.trim() || "4 hours",
      description: inlineModDesc.trim(),
      lessonsCount: 4,
      topics: []
    };
    setCourseForm((prev) => ({
      ...prev,
      syllabus: [...prev.syllabus, newMod]
    }));
    setInlineModTitle("");
    setInlineModDuration("4 hours");
    setInlineModDesc("");
    setCourseModalAlert({ type: "success", text: `Added module "${newMod.title}" (${courseForm.syllabus.length + 1} total).` });
  };

  const handleRemoveInlineSyllabusModule = (idx: number) => {
    setCourseForm((prev) => ({
      ...prev,
      syllabus: prev.syllabus.filter((_, i) => i !== idx)
    }));
  };

  // Save Course (Create or Update with AJAX & Database sync)
  const handleCourseSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCourseModalAlert(null);

    if (!courseForm.title.trim()) {
      setCourseModalAlert({ type: "error", text: "Course title is required." });
      showCustomToast?.("Course title is required.", "warning");
      return;
    }

    // Auto-include any pending inline module that the user typed but didn't click "+ Add Module" on
    let finalSyllabus = [...courseForm.syllabus];
    if (inlineModTitle.trim()) {
      finalSyllabus.push({
        id: `mod-${Date.now()}`,
        title: inlineModTitle.trim(),
        duration: inlineModDuration.trim() || "4 hours",
        description: inlineModDesc.trim(),
        lessonsCount: 4,
        topics: []
      });
      setInlineModTitle("");
      setInlineModDesc("");
    }

    if (finalSyllabus.length === 0) {
      setCourseModalAlert({
        type: "error",
        text: "At least one Syllabus Module is required before creating a course. Please add a module in the Syllabus section below."
      });
      showCustomToast?.("Please add at least one syllabus module before creating the course.", "warning");
      return;
    }

    setIsSubmittingCourse(true);
    try {
      const payload = {
        title: courseForm.title.trim(),
        code: courseForm.code.trim(),
        teacherId: courseForm.teacherId || null,
        categoryId: Number(courseForm.categoryId),
        price: typeof courseForm.price === "number" ? `$${courseForm.price}` : courseForm.price,
        sessionsCount: Number(courseForm.sessionsCount),
        description: courseForm.description,
        shortDescription: courseForm.shortDescription || courseForm.description,
        status: courseForm.isPublished ? "Published" : courseForm.status,
        image: courseForm.image,
        startDate: courseForm.startDate || null,
        endDate: courseForm.endDate || null,
        isPublished: courseForm.isPublished,
        syllabusJson: finalSyllabus,
        syllabus: finalSyllabus
      };

      if (editingCourseId) {
        await onUpdateCourse(editingCourseId, payload);
        if (selectedCourseId === editingCourseId) {
          await loadSelectedCourseDetail(editingCourseId);
        }
        showCustomToast?.(`Course "${payload.title}" updated in database.`, "success");
      } else {
        await onAddCourse(payload);
        showCustomToast?.(`Course "${payload.title}" created in database successfully.`, "success");
      }

      setShowCourseModal(false);
      window.dispatchEvent(new Event("courses_updated"));
      if (onReloadData) await onReloadData();
    } catch (err: any) {
      console.error("Failed to save course:", err);
      setCourseModalAlert({
        type: "error",
        text: err?.message || "Failed to save course to database. Please verify all fields."
      });
      showCustomToast?.(err.message || "Failed to save course.", "warning");
    } finally {
      setIsSubmittingCourse(false);
    }
  };

  // Quick Toggle Publish State to Landing Page
  const handleTogglePublish = async (course: any, e: React.MouseEvent) => {
    e.stopPropagation();
    const currentPub = Boolean(course.isPublished || course.status === "Published" || course.is_published);
    const targetPub = !currentPub;
    setPublishingCourseId(course.id);

    try {
      const res = await adminApi.togglePublishCourse(course.id, targetPub);
      if (res.success) {
        if (selectedCourseId === course.id) {
          await loadSelectedCourseDetail(course.id);
        }
        if (onReloadData) await onReloadData();
        window.dispatchEvent(new CustomEvent("courses_updated"));
        showCustomToast?.(
          targetPub
            ? `Course "${course.title}" is now Published on Landing Page.`
            : `Course "${course.title}" set to Draft (hidden from Landing Page).`,
          "success"
        );
      } else {
        showCustomToast?.((res as any)?.error?.message || "Failed to update publish state.", "warning");
      }
    } catch (err: any) {
      console.error("Failed to toggle publish status:", err);
      showCustomToast?.(err?.message || "Failed to update publish state.", "warning");
    } finally {
      setPublishingCourseId(null);
    }
  };

  // Open Syllabus Modal for a Course
  const handleOpenSyllabusModal = (course: any, e: React.MouseEvent) => {
    e.stopPropagation();
    let initialSyllabus: SyllabusItem[] = [];
    if (Array.isArray(course.syllabusJson)) {
      initialSyllabus = course.syllabusJson;
    } else if (Array.isArray(course.syllabus)) {
      initialSyllabus = course.syllabus;
    }
    setSyllabusTargetCourse({
      id: course.id,
      title: course.title || course.courseName || "Course Syllabus",
      syllabus: initialSyllabus
    });
  };

  // Save Syllabus result from modal
  const handleSyllabusSaved = async (newSyllabus: SyllabusItem[]) => {
    const targetId = syllabusTargetCourse?.id;
    setSyllabusTargetCourse(null);
    if (targetId && selectedCourseId === targetId) {
      await loadSelectedCourseDetail(targetId);
    }
    if (onReloadData) await onReloadData();
    window.dispatchEvent(new CustomEvent("courses_updated"));
  };

  // Admin Session Handlers
  const handleOpenAddSession = (defaultCourseId?: string) => {
    setEditingSessionId(null);
    setSessionModalAlert(null);
    const today = getLocalTodayDateOnly();
    setSessionForm({
      courseId: defaultCourseId || selectedCourseId || courses[0]?.id || "",
      title: "",
      date: today,
      time: "18:00",
      duration: "2 hours",
      link: "https://meet.google.com/new",
      status: "Scheduled"
    });
    setShowSessionModal(true);
  };

  const handleOpenEditSession = (sess: any) => {
    setEditingSessionId(sess.id);
    setSessionModalAlert(null);
    setSessionForm({
      courseId: sess.courseId || sess.course_id || "",
      title: sess.title || "",
      date: normalizeDateOnlyInput(sess.date),
      time: sess.time || "18:00",
      duration: sess.duration || "2 hours",
      link: sess.link || "",
      status: sess.status || "Scheduled"
    });
    setShowSessionModal(true);
  };

  const handleSaveSession = async (e: React.FormEvent) => {
    e.preventDefault();
    setSessionModalAlert(null);
    if (!sessionForm.courseId) {
      setSessionModalAlert({ type: "error", text: "Please select a course for this session." });
      return;
    }
    if (!sessionForm.title.trim() || !sessionForm.date || !sessionForm.time) {
      setSessionModalAlert({ type: "error", text: "Session title, date, and time are required." });
      return;
    }

    setIsSavingSession(true);
    try {
      if (editingSessionId) {
        await teacherApi.updateSession(editingSessionId, {
          title: sessionForm.title.trim(),
          date: sessionForm.date,
          time: sessionForm.time,
          duration: sessionForm.duration,
          link: sessionForm.link,
          status: sessionForm.status
        });
        showCustomToast?.(`Session "${sessionForm.title}" updated in database.`, "success");
      } else {
        await teacherApi.createSession(sessionForm.courseId, {
          title: sessionForm.title.trim(),
          date: sessionForm.date,
          time: sessionForm.time,
          duration: sessionForm.duration,
          link: sessionForm.link,
          status: sessionForm.status
        });
        showCustomToast?.(`Session "${sessionForm.title}" scheduled in database.`, "success");
      }
      setShowSessionModal(false);
      if (selectedCourseId) await loadSelectedCourseDetail(selectedCourseId);
      if (onReloadData) await onReloadData();
      window.dispatchEvent(new CustomEvent("courses_updated"));
    } catch (err: any) {
      setSessionModalAlert({ type: "error", text: err?.message || "Failed to save session." });
    } finally {
      setIsSavingSession(false);
    }
  };

  // Delete Action with 2nd Confirmation
  const handleRequestDeleteCourse = (course: any, e: React.MouseEvent) => {
    e.stopPropagation();
    setDeleteModalState({
      isOpen: true,
      type: "course",
      id: course.id,
      name: course.title || course.courseName || course.id
    });
  };

  const handleConfirmDelete = async () => {
    setIsDeletingItem(true);
    try {
      if (deleteModalState.type === "course") {
        await onDeleteCourse(deleteModalState.id);
        showCustomToast?.(`Course "${deleteModalState.name}" removed from database.`, "success");
        if (selectedCourseId === deleteModalState.id) {
          setSelectedCourseId(null);
        }
        if (onReloadData) await onReloadData();
        window.dispatchEvent(new CustomEvent("courses_updated"));
      } else if (deleteModalState.type === "student" && deleteModalState.studentId) {
        await adminApi.removeStudentFromCourse(deleteModalState.id, deleteModalState.studentId);
        showCustomToast?.(`Student removed from course roster.`, "success");
        if (selectedCourseId) await loadSelectedCourseDetail(selectedCourseId);
        if (onReloadData) await onReloadData();
        window.dispatchEvent(new CustomEvent("courses_updated"));
      } else if (deleteModalState.type === "request") {
        if (onRejectRequest) await onRejectRequest(deleteModalState.id, "Rejected by administrator");
        showCustomToast?.(`Course proposal rejected.`, "info");
        if (onReloadData) await onReloadData();
      } else if (deleteModalState.type === "session") {
        await teacherApi.deleteSession(deleteModalState.id);
        showCustomToast?.(`Session "${deleteModalState.name}" deleted from database.`, "success");
        if (selectedCourseId) await loadSelectedCourseDetail(selectedCourseId);
        if (onReloadData) await onReloadData();
      } else if (deleteModalState.type === "resource" && selectedCourseId) {
        await adminApi.deleteCourseResource(selectedCourseId, deleteModalState.id);
        showCustomToast?.(`Resource "${deleteModalState.name}" deleted from course.`, "success");
        await loadSelectedCourseDetail(selectedCourseId);
      } else if (deleteModalState.type === "assignment" && selectedCourseId) {
        await adminApi.deleteCourseAssignment(selectedCourseId, deleteModalState.id);
        showCustomToast?.(`Assignment "${deleteModalState.name}" deleted from course.`, "success");
        await loadSelectedCourseDetail(selectedCourseId);
      } else if (deleteModalState.type === "discussion" && selectedCourseId) {
        await adminApi.deleteCourseDiscussion(selectedCourseId, deleteModalState.id);
        showCustomToast?.(`Discussion thread "${deleteModalState.name}" deleted.`, "success");
        await loadSelectedCourseDetail(selectedCourseId);
      } else if (deleteModalState.type === "feedback" && selectedCourseId) {
        await adminApi.deleteCourseFeedback(selectedCourseId, deleteModalState.id);
        showCustomToast?.(`Administrator feedback deleted.`, "success");
        await loadSelectedCourseDetail(selectedCourseId);
      }
      setDeleteModalState({ isOpen: false, type: "course", id: "", name: "" });
    } catch (err: any) {
      console.error("Failed to delete item:", err);
      showCustomToast?.(err.message || "Failed to delete item.", "warning");
    } finally {
      setIsDeletingItem(false);
    }
  };

  // --- COURSE RESOURCES HANDLERS ---
  const hasUnsavedResourceChanges =
    Boolean(resourceFile) ||
    resourceForm.title.trim() !== resourceInitialSnapshot.title.trim() ||
    resourceForm.description.trim() !== resourceInitialSnapshot.description.trim() ||
    resourceForm.externalUrl.trim() !== resourceInitialSnapshot.externalUrl.trim() ||
    resourceForm.fileType !== resourceInitialSnapshot.fileType ||
    resourceForm.visibility !== resourceInitialSnapshot.visibility;

  const forceCloseResourceModal = () => {
    setShowDiscardResourceConfirm(false);
    setShowResourceModal(false);
    setResourceFile(null);
    setResourceModalAlert(null);
  };

  const handleAttemptCloseResourceModal = () => {
    if (isSavingResource) return;
    if (hasUnsavedResourceChanges) {
      setShowDiscardResourceConfirm(true);
      return;
    }
    forceCloseResourceModal();
  };

  useEffect(() => {
    if (!showResourceModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        if (showDiscardResourceConfirm) {
          setShowDiscardResourceConfirm(false);
        } else {
          handleAttemptCloseResourceModal();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [showResourceModal, showDiscardResourceConfirm, hasUnsavedResourceChanges, isSavingResource]);

  const handleOpenAddResource = () => {
    const emptyState = {
      title: "",
      description: "",
      externalUrl: "",
      fileType: "pdf",
      visibility: "Visible"
    };
    setEditingResourceId(null);
    setResourceModalAlert(null);
    setResourceFile(null);
    setShowDiscardResourceConfirm(false);
    setResourceForm(emptyState);
    setResourceInitialSnapshot(emptyState);
    setShowResourceModal(true);
  };

  const handleOpenEditResource = (resItem: any) => {
    const initialState = {
      title: resItem.title || "",
      description: resItem.description || "",
      externalUrl: resItem.externalUrl || "",
      fileType: resItem.fileType || "pdf",
      visibility: resItem.visibility || "Visible"
    };
    setEditingResourceId(resItem.id);
    setResourceModalAlert(null);
    setResourceFile(null);
    setShowDiscardResourceConfirm(false);
    setResourceForm(initialState);
    setResourceInitialSnapshot(initialState);
    setShowResourceModal(true);
  };

  const handleSaveResource = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCourseId || isSavingResource) return;

    if (!resourceForm.title.trim()) {
      setResourceModalAlert({ type: "error", text: "Resource title is required." });
      return;
    }

    if (!editingResourceId && !resourceFile && !resourceForm.externalUrl.trim()) {
      setResourceModalAlert({ type: "error", text: "Please upload a file or enter an external resource URL." });
      return;
    }

    setIsSavingResource(true);
    setResourceModalAlert(null);
    try {
      let payload: FormData | any;
      if (resourceFile) {
        const fd = new FormData();
        fd.append("title", resourceForm.title.trim());
        fd.append("description", resourceForm.description.trim());
        fd.append("externalUrl", resourceForm.externalUrl.trim());
        fd.append("fileType", resourceForm.fileType);
        fd.append("visibility", resourceForm.visibility);
        fd.append("file", resourceFile);
        payload = fd;
      } else {
        payload = {
          title: resourceForm.title.trim(),
          description: resourceForm.description.trim(),
          externalUrl: resourceForm.externalUrl.trim(),
          fileType: resourceForm.fileType,
          visibility: resourceForm.visibility
        };
      }

      if (editingResourceId) {
        await adminApi.updateCourseResource(selectedCourseId, editingResourceId, payload);
        showCustomToast?.("Course resource updated successfully.", "success");
      } else {
        await adminApi.createCourseResource(selectedCourseId, payload);
        showCustomToast?.("Course resource added successfully.", "success");
      }

      setShowResourceModal(false);
      await loadSelectedCourseDetail(selectedCourseId);
    } catch (err: any) {
      setResourceModalAlert({ type: "error", text: err?.message || "Failed to save resource." });
      showCustomToast?.(err?.message || "Failed to save resource.", "warning");
    } finally {
      setIsSavingResource(false);
    }
  };

  // --- COURSE ASSIGNMENTS HANDLERS ---
  const handleOpenAddAssignment = () => {
    const today = new Date().toISOString().split("T")[0];
    const nextWeek = new Date(Date.now() + 7 * 86400000).toISOString().split("T")[0];
    setEditingAssignmentId(null);
    setAssignmentModalAlert(null);
    setAssignmentFile(null);
    setAssignmentForm({
      title: "",
      description: "",
      instructions: "",
      publishDate: today,
      dueDate: nextWeek,
      maxPoints: 100,
      status: "Published",
      attachmentUrl: "",
      attachmentName: ""
    });
    setShowAssignmentModal(true);
  };

  const handleOpenEditAssignment = (asg: any) => {
    setEditingAssignmentId(asg.id);
    setAssignmentModalAlert(null);
    setAssignmentFile(null);
    setAssignmentForm({
      title: asg.title || "",
      description: asg.description || "",
      instructions: asg.instructions || "",
      publishDate: asg.publishDate || asg.startDate || new Date().toISOString().split("T")[0],
      dueDate: asg.dueDate || "",
      maxPoints: Number(asg.maxPoints ?? 100),
      status: asg.status || "Published",
      attachmentUrl: asg.attachmentUrl || "",
      attachmentName: asg.attachmentName || ""
    });
    setShowAssignmentModal(true);
  };

  const handleSaveAssignment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCourseId || isSavingAssignment) return;

    if (!assignmentForm.title.trim()) {
      setAssignmentModalAlert({ type: "error", text: "Assignment title is required." });
      return;
    }
    if (!assignmentForm.dueDate) {
      setAssignmentModalAlert({ type: "error", text: "Due date is required." });
      return;
    }
    if (assignmentForm.publishDate && assignmentForm.dueDate < assignmentForm.publishDate) {
      setAssignmentModalAlert({ type: "error", text: "Due date cannot be earlier than publish/start date." });
      return;
    }

    setIsSavingAssignment(true);
    setAssignmentModalAlert(null);
    try {
      let payload: FormData | any;
      if (assignmentFile) {
        const fd = new FormData();
        fd.append("title", assignmentForm.title.trim());
        fd.append("description", assignmentForm.description.trim());
        fd.append("instructions", assignmentForm.instructions.trim());
        fd.append("publishDate", assignmentForm.publishDate);
        fd.append("dueDate", assignmentForm.dueDate);
        fd.append("maxPoints", String(assignmentForm.maxPoints || 100));
        fd.append("status", assignmentForm.status);
        fd.append("attachmentUrl", assignmentForm.attachmentUrl.trim());
        fd.append("attachmentName", assignmentForm.attachmentName.trim());
        fd.append("file", assignmentFile);
        payload = fd;
      } else {
        payload = {
          title: assignmentForm.title.trim(),
          description: assignmentForm.description.trim(),
          instructions: assignmentForm.instructions.trim(),
          publishDate: assignmentForm.publishDate,
          dueDate: assignmentForm.dueDate,
          maxPoints: Number(assignmentForm.maxPoints || 100),
          status: assignmentForm.status,
          attachmentUrl: assignmentForm.attachmentUrl.trim(),
          attachmentName: assignmentForm.attachmentName.trim()
        };
      }

      if (editingAssignmentId) {
        await adminApi.updateCourseAssignment(selectedCourseId, editingAssignmentId, payload);
        showCustomToast?.("Assignment updated successfully.", "success");
      } else {
        await adminApi.createCourseAssignment(selectedCourseId, payload);
        showCustomToast?.("Assignment created successfully.", "success");
      }

      setShowAssignmentModal(false);
      await loadSelectedCourseDetail(selectedCourseId);
    } catch (err: any) {
      setAssignmentModalAlert({ type: "error", text: err?.message || "Failed to save assignment." });
      showCustomToast?.(err?.message || "Failed to save assignment.", "warning");
    } finally {
      setIsSavingAssignment(false);
    }
  };

  // --- COURSE DISCUSSIONS HANDLERS ---
  const handleOpenAddDiscussion = () => {
    setDiscussionModalAlert(null);
    setDiscussionForm({ title: "", text: "" });
    setShowDiscussionModal(true);
  };

  const handleSaveDiscussion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCourseId || isSavingDiscussion) return;

    if (!discussionForm.title.trim() || !discussionForm.text.trim()) {
      setDiscussionModalAlert({ type: "error", text: "Topic title and message are required." });
      return;
    }

    setIsSavingDiscussion(true);
    setDiscussionModalAlert(null);
    try {
      await adminApi.createCourseDiscussion(selectedCourseId, {
        title: discussionForm.title.trim(),
        text: discussionForm.text.trim()
      });
      showCustomToast?.("Discussion topic created.", "success");
      setShowDiscussionModal(false);
      await loadSelectedCourseDetail(selectedCourseId);
    } catch (err: any) {
      setDiscussionModalAlert({ type: "error", text: err?.message || "Failed to create discussion topic." });
      showCustomToast?.(err?.message || "Failed to create discussion topic.", "warning");
    } finally {
      setIsSavingDiscussion(false);
    }
  };

  const handleSendDiscussionReply = async (threadId: string) => {
    if (!selectedCourseId || replyingThreadId) return;
    const text = (replyTexts[threadId] || "").trim();
    if (!text) {
      showCustomToast?.("Please enter a reply message.", "warning");
      return;
    }

    setReplyingThreadId(threadId);
    try {
      await adminApi.replyCourseDiscussion(selectedCourseId, threadId, text);
      setReplyTexts((prev) => ({ ...prev, [threadId]: "" }));
      showCustomToast?.("Reply posted to discussion.", "success");
      await loadSelectedCourseDetail(selectedCourseId);
    } catch (err: any) {
      showCustomToast?.(err?.message || "Failed to post reply.", "warning");
    } finally {
      setReplyingThreadId(null);
    }
  };

  const handleToggleDiscussionStatus = async (thread: any) => {
    if (!selectedCourseId || togglingThreadId) return;
    const nextStatus = thread.status === "Closed" ? "Open" : "Closed";
    setTogglingThreadId(thread.id);
    try {
      await adminApi.updateCourseDiscussionStatus(selectedCourseId, thread.id, nextStatus);
      showCustomToast?.(
        nextStatus === "Closed" ? "Discussion thread closed." : "Discussion thread reopened.",
        "info"
      );
      await loadSelectedCourseDetail(selectedCourseId);
    } catch (err: any) {
      showCustomToast?.(err?.message || "Failed to update discussion status.", "warning");
    } finally {
      setTogglingThreadId(null);
    }
  };

  // --- COURSE FEEDBACK HANDLERS ---
  const handleOpenAddFeedback = () => {
    setEditingFeedbackId(null);
    setFeedbackModalAlert(null);
    setFeedbackForm({
      title: "",
      content: "",
      visibility: "Visible"
    });
    setShowFeedbackModal(true);
  };

  const handleOpenEditFeedback = (fb: any) => {
    setEditingFeedbackId(fb.id);
    setFeedbackModalAlert(null);
    setFeedbackForm({
      title: fb.title || "",
      content: fb.content || "",
      visibility: fb.visibility === "Internal" ? "Internal" : "Visible"
    });
    setShowFeedbackModal(true);
  };

  const handleSaveFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCourseId || isSavingFeedback) return;

    if (!feedbackForm.content.trim()) {
      setFeedbackModalAlert({ type: "error", text: "Feedback or note content is required." });
      return;
    }

    setIsSavingFeedback(true);
    setFeedbackModalAlert(null);
    try {
      if (editingFeedbackId) {
        await adminApi.updateCourseFeedback(selectedCourseId, editingFeedbackId, {
          title: feedbackForm.title.trim(),
          content: feedbackForm.content.trim(),
          visibility: feedbackForm.visibility
        });
        showCustomToast?.("Administrator feedback updated.", "success");
      } else {
        await adminApi.createCourseFeedback(selectedCourseId, {
          title: feedbackForm.title.trim(),
          content: feedbackForm.content.trim(),
          visibility: feedbackForm.visibility
        });
        showCustomToast?.("Administrator feedback added to course.", "success");
      }

      setShowFeedbackModal(false);
      await loadSelectedCourseDetail(selectedCourseId);
    } catch (err: any) {
      setFeedbackModalAlert({ type: "error", text: err?.message || "Failed to save course feedback." });
      showCustomToast?.(err?.message || "Failed to save course feedback.", "warning");
    } finally {
      setIsSavingFeedback(false);
    }
  };

  // Approve & Publish Teacher Proposal
  const handleApproveTeacherProposal = async (reqId: string, courseId: string, title: string) => {
    try {
      const res = await adminApi.approveCourseProposal(courseId, true);
      if (res.success) {
        if (selectedCourseId === courseId) {
          await loadSelectedCourseDetail(courseId);
        }
        if (onReloadData) await onReloadData();
        window.dispatchEvent(new CustomEvent("courses_updated"));
        showCustomToast?.(`Course proposal "${title}" approved and published to landing page!`, "success");
      }
    } catch (err: any) {
      console.error("Failed to approve course proposal:", err);
      showCustomToast?.(err?.message || "Failed to approve course proposal.", "warning");
    }
  };

  // Student Enrollment handlers
  const handleOpenAddStudent = async () => {
    if (!selectedCourseId) return;
    setStudentModalAlert(null);
    setShowAddStudentModal(true);
    setIsLoadingAvailableStudents(true);
    try {
      const res = await adminApi.getAvailableStudents(selectedCourseId);
      if (res.success && Array.isArray(res.data)) {
        setAvailableStudents(res.data);
      }
    } catch (err: any) {
      console.error("Failed to load available students", err);
      setStudentModalAlert({ type: "error", text: err?.message || "Failed to load available students." });
    } finally {
      setIsLoadingAvailableStudents(false);
    }
  };

  const handleEnrollStudent = async (studentId: string) => {
    if (!selectedCourseId) return;
    setEnrollingStudentId(studentId);
    setStudentModalAlert(null);
    try {
      const res = await adminApi.enrollStudent(selectedCourseId, studentId);
      if (res.success) {
        setAvailableStudents((prev) => prev.filter((s) => s.id !== studentId));
        await loadSelectedCourseDetail(selectedCourseId);
        if (onReloadData) await onReloadData();
        window.dispatchEvent(new CustomEvent("courses_updated"));
        setStudentModalAlert({ type: "success", text: "Student enrolled into course successfully!" });
        showCustomToast?.("Student enrolled into course successfully.", "success");
      }
    } catch (err: any) {
      console.error("Failed to enroll student", err);
      setStudentModalAlert({ type: "error", text: err?.message || "Failed to enroll student." });
      showCustomToast?.(err.message || "Failed to enroll student.", "warning");
    } finally {
      setEnrollingStudentId(null);
    }
  };

  const handleRemoveStudentClick = (studentId: string, studentName: string) => {
    if (!selectedCourseId) return;
    setDeleteModalState({
      isOpen: true,
      type: "student",
      id: selectedCourseId,
      studentId,
      name: studentName
    });
  };

  // Filtered courses
  const filteredCourses = courses.filter((c) =>
    (c.title || c.courseName || "").toLowerCase().includes(catalogSearch.toLowerCase()) ||
    (c.code || "").toLowerCase().includes(catalogSearch.toLowerCase()) ||
    (c.instructor || c.teacherName || "").toLowerCase().includes(catalogSearch.toLowerCase())
  );

  const catalogCourse = courses.find((c) => c.id === selectedCourseId);
  const currentCourse =
    courseDetailData && catalogCourse && String(courseDetailData.id) === String(selectedCourseId)
      ? { ...catalogCourse, ...courseDetailData }
      : (catalogCourse || courseDetailData);
  const currentCourseSessions =
    courseDetailData && String(courseDetailData.id) === String(selectedCourseId) && Array.isArray(courseDetailData.sessions)
      ? courseDetailData.sessions
      : sessions.filter((s: any) => s.courseId === selectedCourseId);

  const currentCourseResources: any[] =
    courseDetailData && String(courseDetailData.id) === String(selectedCourseId) && Array.isArray(courseDetailData.resources)
      ? courseDetailData.resources
      : [];
  const currentCourseAssignments: any[] =
    courseDetailData && String(courseDetailData.id) === String(selectedCourseId) && Array.isArray(courseDetailData.assignments)
      ? courseDetailData.assignments
      : [];
  const currentCourseDiscussions: any[] =
    courseDetailData && String(courseDetailData.id) === String(selectedCourseId) && Array.isArray(courseDetailData.discussions)
      ? courseDetailData.discussions
      : [];
  const currentCourseAdminFeedback: any[] =
    courseDetailData && String(courseDetailData.id) === String(selectedCourseId) && Array.isArray(courseDetailData.feedback?.adminFeedback)
      ? courseDetailData.feedback.adminFeedback
      : [];
  const currentCourseStudentFeedback: any[] =
    courseDetailData && String(courseDetailData.id) === String(selectedCourseId) && Array.isArray(courseDetailData.feedback?.studentFeedback)
      ? courseDetailData.feedback.studentFeedback
      : [];

  return (
    <div className="space-y-6 text-left">
      {/* If Course Workspace is Open */}
      {selectedCourseId && currentCourse ? (
        <div className="space-y-6 animate-fade-in">
          {/* Top Breadcrumb, Title & Actions Bar */}
          <div className="flex flex-col gap-4 p-5 rounded-3xl bg-[#08080c] border border-white/[0.06] backdrop-blur-md">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <button
                onClick={() => setSelectedCourseId(null)}
                className="p-2.5 rounded-2xl bg-white/[0.02] border border-white/10 text-white/60 hover:text-white hover:bg-white/[0.06] transition-all cursor-pointer flex items-center gap-2 text-xs font-bold shrink-0"
              >
                <ArrowLeft size={14} />
                <span>Back to Catalog</span>
              </button>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={() => loadSelectedCourseDetail(selectedCourseId)}
                  className="p-2.5 rounded-xl bg-white/[0.02] border border-white/10 text-white/60 hover:text-white transition-all cursor-pointer"
                  title="Refresh Course Data"
                >
                  <RefreshCw size={14} className={isLoadingDetail ? "animate-spin" : ""} />
                </button>
                <button
                  onClick={() => handleOpenAddSession(selectedCourseId)}
                  className="px-3.5 py-2 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/30 text-emerald-300 text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer"
                >
                  <Calendar size={13} />
                  <span>+ Schedule Session</span>
                </button>
                <button
                  onClick={(e) => handleOpenSyllabusModal(currentCourse, e)}
                  className="px-3.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-white text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer"
                >
                  <Layers size={13} className="text-indigo-400" />
                  <span>Manage Syllabus</span>
                </button>
                <button
                  onClick={() => handleOpenEditCourse(currentCourse)}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition-all flex items-center gap-1.5 shadow-md shadow-indigo-600/20 cursor-pointer"
                >
                  <Edit2 size={13} />
                  <span>Edit Course Settings</span>
                </button>
              </div>
            </div>

            <div className="pt-3 border-t border-white/[0.05]">
              <CourseWorkspaceTitle
                as="h2"
                title={currentCourse.title || currentCourse.courseName}
                badges={
                  <>
                    <span className="font-mono text-[10px] text-indigo-400 font-bold bg-indigo-500/10 border border-indigo-500/20 px-2.5 py-0.5 rounded-full">
                      {currentCourse.code}
                    </span>
                    <span
                      className={`text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full ${
                        currentCourse.isPublished || currentCourse.status === "Published"
                          ? "bg-emerald-500/15 text-emerald-400 border border-emerald-500/30"
                          : "bg-white/[0.04] text-white/50 border border-white/10"
                      }`}
                    >
                      {currentCourse.isPublished || currentCourse.status === "Published" ? "Published" : (currentCourse.status || "Draft")}
                    </span>
                  </>
                }
              />
            </div>
          </div>

          {detailError && (
            <div className="p-4 rounded-2xl border border-rose-500/30 bg-rose-500/10 text-rose-200 flex items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2">
                <AlertCircle size={16} className="text-rose-400 shrink-0" />
                <span>{detailError}</span>
              </div>
              <button
                type="button"
                onClick={() => loadSelectedCourseDetail(selectedCourseId)}
                className="px-3 py-1.5 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/30 text-white font-bold cursor-pointer shrink-0"
              >
                Retry
              </button>
            </div>
          )}

          {/* Course Workspace Sub-Tabs — Identical styling & spacing to Teacher Course Workspace */}
          <div className="flex border-b border-white/[0.06] gap-4 sm:gap-5 text-xs overflow-x-auto scrollbar-none">
            {[
              { id: "overview" as const, label: "Course Info", icon: BookOpen, alertBadge: false },
              { id: "students" as const, label: `Enrolled Students (${courseDetailData?.students?.length ?? currentCourse.studentsCount ?? 0})`, icon: Users, alertBadge: false },
              {
                id: "syllabus" as const,
                label: `Syllabus (${(courseDetailData?.syllabus || currentCourse.syllabusJson || currentCourse.syllabus || []).length})`,
                icon: Layers,
                alertBadge: Boolean(courseDetailData?.pendingSyllabusRevision || currentCourse.hasPendingSyllabusRevision)
              },
              { id: "sessions" as const, label: `Class Sessions (${currentCourseSessions.length})`, icon: Calendar, alertBadge: false },
              { id: "resources" as const, label: `Resources (${currentCourseResources.length})`, icon: FileText, alertBadge: false },
              { id: "assignments" as const, label: `Assignments (${currentCourseAssignments.length})`, icon: ClipboardList, alertBadge: false },
              { id: "discussions" as const, label: `Support Tickets (${currentCourseDiscussions.length})`, icon: MessageSquare, alertBadge: false },
              { id: "feedback" as const, label: `Feedback (${currentCourseAdminFeedback.length + currentCourseStudentFeedback.length})`, icon: MessageCircle, alertBadge: false },
              { id: "evaluation" as const, label: "Final Evaluation & Certification", icon: Award, alertBadge: false }
            ].map((tab) => {
              const Icon = tab.icon;
              const isActive = courseWorkspaceTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setCourseWorkspaceTab(tab.id)}
                  className={`pb-3 font-bold tracking-wide transition-all relative flex items-center gap-1.5 shrink-0 cursor-pointer ${
                    isActive ? "text-indigo-400" : "text-white/45 hover:text-white"
                  }`}
                >
                  <Icon size={14} />
                  <span>{tab.label}</span>
                  {tab.alertBadge && (
                    <span className="px-1.5 py-0.5 rounded-full bg-amber-500/20 border border-amber-500/40 text-amber-300 text-[9px] font-bold">
                      Pending
                    </span>
                  )}
                  {isActive && (
                    <div className="absolute bottom-0 left-0 right-0 h-[2px] bg-indigo-400" />
                  )}
                </button>
              );
            })}
          </div>

          {/* TAB 1: COURSE INFO (Aligned with Teacher Course Info layout + Admin controls) */}
          {courseWorkspaceTab === "overview" && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch animate-fade-in">
              {/* Left Column: Course Cover Image + Key-Value Metadata + Publishing Control */}
              <div className="bg-[#08080c] border border-white/[0.06] rounded-3xl p-5 flex flex-col justify-between gap-4">
                <div className="space-y-4">
                  <CourseCoverImage
                    src={currentCourse.image || currentCourse.courseImage}
                    alt={currentCourse.title || currentCourse.courseName}
                    aspectClass="aspect-[16/10]"
                    roundedClass="rounded-2xl"
                  />

                  <div className="space-y-2 text-xs">
                    <div className="flex justify-between gap-2 text-white/60">
                      <span>Category</span>
                      <span className="text-white font-semibold truncate">{currentCourse.categoryName || "General"}</span>
                    </div>
                    <div className="flex justify-between gap-2 text-white/60">
                      <span>Code</span>
                      <span className="text-indigo-300 font-mono font-semibold">{currentCourse.code}</span>
                    </div>
                    <div className="flex justify-between gap-2 text-white/60">
                      <span>Price</span>
                      <span className="text-emerald-400 font-mono font-bold">{currentCourse.price || "Free"}</span>
                    </div>
                    <div className="flex justify-between gap-2 text-white/60">
                      <span>Start Date</span>
                      <span className="text-white font-mono">{currentCourse.startDate || currentCourse.start_date || "TBD"}</span>
                    </div>
                    <div className="flex justify-between gap-2 text-white/60">
                      <span>End Date</span>
                      <span className="text-white font-mono">{currentCourse.endDate || currentCourse.end_date || "TBD"}</span>
                    </div>
                    <div className="flex justify-between gap-2 text-white/60">
                      <span>Students</span>
                      <span className="text-emerald-400 font-mono font-bold">
                        {courseDetailData?.students?.length ?? currentCourse.studentsCount ?? 0}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2 text-white/60 pt-2 border-t border-white/[0.05]">
                      <span>Instructor</span>
                      <span dir="auto" className="text-white font-semibold truncate max-w-[180px]" title={currentCourse.teacherEmail || ""}>
                        {currentCourse.teacherName || currentCourse.instructor || "Unassigned"}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="pt-3 border-t border-white/[0.05] flex items-center justify-between gap-2">
                  <span className="text-[11px] text-white/55">Landing Page Publishing</span>
                  <button
                    type="button"
                    onClick={(e) => handleTogglePublish(currentCourse, e)}
                    className={`px-3 py-1.5 rounded-xl text-[11px] font-bold border transition-all cursor-pointer ${
                      currentCourse.isPublished || currentCourse.status === "Published"
                        ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/30 hover:bg-emerald-500/20"
                        : "bg-white/5 text-zinc-400 border-white/10 hover:text-white"
                    }`}
                  >
                    {currentCourse.isPublished || currentCourse.status === "Published" ? "Published (Live)" : "Draft (Hidden)"}
                  </button>
                </div>
              </div>

              {/* Right Column: Description + 4-Tile KPI Summary Grid */}
              <div className="lg:col-span-2 bg-[#08080c] border border-white/[0.06] rounded-3xl p-6 flex flex-col justify-between gap-5">
                <div className="space-y-3">
                  <h3 className="text-sm font-bold text-white flex items-center gap-2 border-b border-white/[0.04] pb-3">
                    <BookOpen size={15} className="text-indigo-400" />
                    <span>Course Description</span>
                  </h3>
                  <p dir="auto" className="text-xs text-white/75 leading-relaxed whitespace-pre-wrap font-sans">
                    {courseDetailData?.description || currentCourse.description || "No detailed description provided yet."}
                  </p>
                </div>

                <div className="space-y-4">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-4 border-t border-white/[0.05]">
                    <div className="p-3.5 rounded-2xl bg-white/[0.02] border border-white/[0.05]">
                      <div className="text-[10px] font-mono text-white/40 uppercase">Modules</div>
                      <div className="text-lg font-black text-white mt-0.5">
                        {Array.isArray(currentCourse.syllabus || currentCourse.syllabusJson)
                          ? (currentCourse.syllabus || currentCourse.syllabusJson).length
                          : 0}
                      </div>
                    </div>
                    <div className="p-3.5 rounded-2xl bg-white/[0.02] border border-white/[0.05]">
                      <div className="text-[10px] font-mono text-white/40 uppercase">Sessions</div>
                      <div className="text-lg font-black text-white mt-0.5">
                        {currentCourseSessions.length || currentCourse.sessionsCount || 0}
                      </div>
                    </div>
                    <div className="p-3.5 rounded-2xl bg-white/[0.02] border border-white/[0.05]">
                      <div className="text-[10px] font-mono text-white/40 uppercase">Resources</div>
                      <div className="text-lg font-black text-white mt-0.5">
                        {currentCourseResources.length}
                      </div>
                    </div>
                    <div className="p-3.5 rounded-2xl bg-white/[0.02] border border-white/[0.05]">
                      <div className="text-[10px] font-mono text-white/40 uppercase">Assignments</div>
                      <div className="text-lg font-black text-white mt-0.5">
                        {currentCourseAssignments.length}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: ENROLLED STUDENTS & PENDING ENROLLMENT REQUESTS */}
          {courseWorkspaceTab === "students" && (() => {
            const rosterStudents: any[] = courseDetailData?.students || [];
            const pendingCount = rosterStudents.filter((s: any) => String(s.enrollment_status || "").toLowerCase() === "pending").length;
            const approvedCount = rosterStudents.filter((s: any) => ["active", "completed"].includes(String(s.enrollment_status || "").toLowerCase())).length;

            return (
              <div className="space-y-4 animate-fade-in">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-bold text-white">Course Student Roster</h3>
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/25">
                        {approvedCount} Approved
                      </span>
                      {pendingCount > 0 && (
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-amber-500/15 text-amber-300 border border-amber-500/30">
                          {pendingCount} Pending {pendingCount === 1 ? "Request" : "Requests"}
                        </span>
                      )}
                    </div>
                    <p className="text-[10px] text-white/40">
                      Review pending enrollment requests, approve or reject student access, and manage active participants.
                    </p>
                  </div>

                  <button
                    onClick={handleOpenAddStudent}
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition-all shadow-md shadow-emerald-600/20 flex items-center gap-1.5 cursor-pointer self-start sm:self-center"
                  >
                    <UserPlus size={14} />
                    <span>Enroll Student into Course</span>
                  </button>
                </div>

                {/* Enrolled Students Table */}
                <div className="rounded-3xl border border-white/[0.06] bg-[#08080c] overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-white/[0.02] border-b border-white/[0.05] text-white/40 uppercase font-mono text-[10px]">
                        <tr>
                          <th className="py-3 px-4">Student</th>
                          <th className="py-3 px-4">Email Address</th>
                          <th className="py-3 px-4">Phone Number</th>
                          <th className="py-3 px-4">Request / Enrollment Date</th>
                          <th className="py-3 px-4">Status</th>
                          <th className="py-3 px-4 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/[0.02]">
                        {rosterStudents.length === 0 ? (
                          <tr>
                            <td colSpan={6} className="py-12 text-center text-white/30 font-mono text-xs">
                              No students or enrollment requests found for this course. Click &ldquo;Enroll Student into Course&rdquo; to register students.
                            </td>
                          </tr>
                        ) : (
                          rosterStudents.map((st: any) => {
                            const rawStatus = String(st.enrollment_status || "Active");
                            const statusLower = rawStatus.toLowerCase();
                            const isPending = statusLower === "pending";
                            const isRejected = statusLower === "rejected";
                            const enrollmentId = String(st.enrollment_id || "");
                            const isBusy = Boolean(enrollmentId && enrollmentActionId === enrollmentId);
                            const studentDisplayName = st.student_name || st.studentName || "Student";

                            return (
                              <tr key={st.enrollment_id || st.student_id} className="hover:bg-white/[0.01] transition-colors">
                                <td className="py-3 px-4">
                                  <div className="flex items-center gap-2.5">
                                    <div className="h-7 w-7 rounded-full bg-indigo-500/20 border border-indigo-500/30 flex items-center justify-center font-bold text-indigo-300 text-[10px] shrink-0">
                                      {studentDisplayName.substring(0, 2).toUpperCase()}
                                    </div>
                                    <span className="font-bold text-white">{studentDisplayName}</span>
                                  </div>
                                </td>
                                <td className="py-3 px-4 font-mono text-white/60">{st.student_email || st.studentEmail}</td>
                                <td className="py-3 px-4 font-mono text-white/60">
                                  {(st.studentPhone || st.student_phone || st.phone || "").trim() || "Not provided"}
                                </td>
                                <td className="py-3 px-4 font-mono text-white/40">
                                  {st.joined_date ? new Date(st.joined_date).toLocaleDateString() : "Recent"}
                                </td>
                                <td className="py-3 px-4">
                                  <span
                                    className={`px-2 py-0.5 rounded-md text-[10px] font-mono font-bold border ${
                                      isPending
                                        ? "bg-amber-500/15 text-amber-300 border-amber-500/30"
                                        : isRejected
                                        ? "bg-rose-500/15 text-rose-300 border-rose-500/30"
                                        : "bg-emerald-500/15 text-emerald-400 border-emerald-500/30"
                                    }`}
                                    title={isRejected && st.rejection_reason ? `Reason: ${st.rejection_reason}` : undefined}
                                  >
                                    {isPending ? "Pending Approval" : rawStatus === "Active" ? "Approved" : rawStatus}
                                  </span>
                                </td>
                                <td className="py-3 px-4 text-right">
                                  <div className="inline-flex items-center justify-end gap-1.5">
                                    {isPending && enrollmentId && (
                                      <>
                                        <button
                                          type="button"
                                          disabled={isBusy}
                                          onClick={() => handleApproveRosterEnrollment(enrollmentId, studentDisplayName)}
                                          className="px-2.5 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-black text-[11px] font-bold transition-all cursor-pointer flex items-center gap-1"
                                        >
                                          <Check size={11} />
                                          <span>Approve</span>
                                        </button>
                                        <button
                                          type="button"
                                          disabled={isBusy}
                                          onClick={() =>
                                            openRejectEnrollmentConfirm(
                                              enrollmentId,
                                              studentDisplayName,
                                              currentCourse?.title || currentCourse?.courseName || "this course"
                                            )
                                          }
                                          className="px-2.5 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500 disabled:opacity-50 text-rose-300 hover:text-white border border-rose-500/30 text-[11px] font-bold transition-all cursor-pointer flex items-center gap-1"
                                        >
                                          <X size={11} />
                                          <span>Reject</span>
                                        </button>
                                      </>
                                    )}
                                    {isRejected && enrollmentId && (
                                      <button
                                        type="button"
                                        disabled={isBusy}
                                        onClick={() => handleApproveRosterEnrollment(enrollmentId, studentDisplayName)}
                                        className="px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500 disabled:opacity-50 text-emerald-300 hover:text-black border border-emerald-500/30 text-[11px] font-bold transition-all cursor-pointer flex items-center gap-1"
                                      >
                                        <Check size={11} />
                                        <span>Approve</span>
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() => handleRemoveStudentClick(st.student_id, studentDisplayName)}
                                      className="px-2.5 py-1 rounded-lg bg-red-500/10 hover:bg-red-500 disabled:opacity-50 text-red-400 hover:text-black text-[11px] font-bold border border-red-500/25 transition-all cursor-pointer flex items-center gap-1"
                                    >
                                      <UserMinus size={11} />
                                      <span>Remove</span>
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* TAB 3: SYLLABUS & MODULES */}
          {courseWorkspaceTab === "syllabus" && (
            <div className="space-y-5 animate-fade-in">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-white">Curriculum Modules & Lessons</h3>
                  <p className="text-[10px] text-white/40">Manage official approved modules and review instructor syllabus update proposals for {currentCourse.title}.</p>
                </div>
                <button
                  type="button"
                  onClick={(e) => handleOpenSyllabusModal(currentCourse, e)}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition-all flex items-center gap-1.5 shadow-md shadow-indigo-600/20 cursor-pointer"
                >
                  <Layers size={14} />
                  <span>Open Syllabus Manager</span>
                </button>
              </div>

              {/* Pending Teacher Syllabus Revision Review Panel (Phase 5) */}
              {courseDetailData?.pendingSyllabusRevision && (() => {
                const pendingRev = courseDetailData.pendingSyllabusRevision;
                const currentApprovedList = courseDetailData?.syllabus || currentCourse.syllabusJson || currentCourse.syllabus || [];
                const proposedList = Array.isArray(pendingRev.proposedSyllabus) ? pendingRev.proposedSyllabus : [];
                const isRejectFormOpen = rejectRevisionState.revisionId === pendingRev.id;
                const isProcessing = syllabusReviewActionId === pendingRev.id;

                return (
                  <div className="p-5 rounded-3xl bg-amber-500/[0.06] border border-amber-500/35 space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-amber-500/20 pb-3">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-amber-500/20 text-amber-300 border border-amber-500/35">
                            Pending Syllabus Revision
                          </span>
                          <span className="text-[11px] text-white/50 font-mono">
                            Submitted by {pendingRev.submittedByName || "Instructor"} • {pendingRev.createdAt ? new Date(pendingRev.createdAt).toLocaleString() : ""}
                          </span>
                        </div>
                        <h4 className="text-sm font-bold text-white">
                          Instructor proposed an updated syllabus ({proposedList.length} modules). The approved syllabus remains live until you approve or reject.
                        </h4>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={isProcessing}
                          onClick={() => handleApprovePendingSyllabusRevision(currentCourse.id, pendingRev.id)}
                          className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-bold transition-all cursor-pointer disabled:opacity-50"
                        >
                          {isProcessing ? "Processing..." : "Approve & Publish Revision"}
                        </button>
                        <button
                          type="button"
                          disabled={isProcessing}
                          onClick={() =>
                            setRejectRevisionState({
                              revisionId: isRejectFormOpen ? null : pendingRev.id,
                              reason: "",
                              error: null
                            })
                          }
                          className="px-3.5 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/35 text-rose-300 text-xs font-bold transition-all cursor-pointer disabled:opacity-50"
                        >
                          Reject Revision
                        </button>
                      </div>
                    </div>

                    {isRejectFormOpen && (
                      <div className="p-4 rounded-2xl bg-black/40 border border-rose-500/30 space-y-3">
                        <label className="text-[10px] font-mono uppercase text-rose-300 font-bold block">
                          Rejection Reason (Required — sent to instructor)
                        </label>
                        <textarea
                          rows={2}
                          value={rejectRevisionState.reason}
                          onChange={(e) => setRejectRevisionState(prev => ({ ...prev, reason: e.target.value, error: null }))}
                          placeholder="Explain why this syllabus revision is rejected and what changes are needed..."
                          className="w-full bg-zinc-950 border border-white/10 rounded-xl p-3 text-xs text-white focus:outline-none focus:border-rose-500/60"
                        />
                        {rejectRevisionState.error && (
                          <p className="text-xs text-rose-400">{rejectRevisionState.error}</p>
                        )}
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setRejectRevisionState({ revisionId: null, reason: "", error: null })}
                            className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-xs text-white/70 cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={isProcessing}
                            onClick={() => handleRejectPendingSyllabusRevision(currentCourse.id, pendingRev.id)}
                            className="px-4 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                          >
                            {isProcessing ? "Rejecting..." : "Confirm Rejection"}
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Side-by-side comparison: Current Approved vs Proposed */}
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                      <div className="p-4 rounded-2xl bg-[#08080c] border border-white/10 space-y-2.5">
                        <div className="flex items-center justify-between border-b border-white/[0.06] pb-2">
                          <span className="text-[11px] font-bold text-emerald-300 uppercase font-mono">Current Approved Syllabus (Live)</span>
                          <span className="text-[10px] font-mono text-white/40">{currentApprovedList.length} Modules</span>
                        </div>
                        {currentApprovedList.length === 0 ? (
                          <p className="text-xs text-white/40 py-4 text-center">No modules currently published.</p>
                        ) : (
                          <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                            {currentApprovedList.map((mod: any, idx: number) => (
                              <div key={idx} className="p-2.5 rounded-xl bg-white/[0.02] border border-white/[0.05] text-xs space-y-1">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-bold text-white">{idx + 1}. {mod.title}</span>
                                  <span className="text-[10px] font-mono text-zinc-400">{mod.duration || ""}</span>
                                </div>
                                {mod.description && <p className="text-[11px] text-zinc-400">{mod.description}</p>}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="p-4 rounded-2xl bg-[#08080c] border border-amber-500/30 space-y-2.5">
                        <div className="flex items-center justify-between border-b border-amber-500/20 pb-2">
                          <span className="text-[11px] font-bold text-amber-300 uppercase font-mono">Proposed Instructor Revision</span>
                          <span className="text-[10px] font-mono text-amber-200/70">{proposedList.length} Modules</span>
                        </div>
                        {proposedList.length === 0 ? (
                          <p className="text-xs text-white/40 py-4 text-center">Empty revision.</p>
                        ) : (
                          <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                            {proposedList.map((mod: any, idx: number) => (
                              <div key={idx} className="p-2.5 rounded-xl bg-amber-500/[0.04] border border-amber-500/20 text-xs space-y-1">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-bold text-white">{idx + 1}. {mod.title}</span>
                                  <span className="text-[10px] font-mono text-amber-300/80">{mod.duration || ""}</span>
                                </div>
                                {mod.description && <p className="text-[11px] text-zinc-300">{mod.description}</p>}
                                {Array.isArray(mod.topics) && mod.topics.length > 0 && (
                                  <ul className="list-disc pl-4 text-[10px] text-zinc-400">
                                    {mod.topics.map((t: string, ti: number) => <li key={ti}>{t}</li>)}
                                  </ul>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* Official Approved Syllabus List */}
              {((courseDetailData?.syllabus || currentCourse.syllabusJson || currentCourse.syllabus || []).length === 0) ? (
                <div className="p-12 text-center rounded-3xl border border-dashed border-white/10 bg-white/[0.01] text-zinc-400 space-y-2">
                  <Layers size={24} className="mx-auto text-zinc-600" />
                  <p className="text-xs">No syllabus modules defined yet. Click &ldquo;Open Syllabus Manager&rdquo; to add modules.</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {(courseDetailData?.syllabus || currentCourse.syllabusJson || currentCourse.syllabus || []).map((mod: any, idx: number) => (
                    <div key={idx} className="p-4 rounded-2xl bg-[#08080c] border border-white/[0.06] space-y-2">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-3">
                          <span className="h-6 w-6 rounded-lg bg-indigo-500/10 text-indigo-400 text-xs font-mono font-bold flex items-center justify-center">
                            {idx + 1}
                          </span>
                          <h4 className="text-xs font-bold text-white">{mod.title}</h4>
                        </div>
                        <span className="text-[10px] font-mono text-zinc-400">{mod.duration || "4 hrs"}</span>
                      </div>
                      {mod.description && <p className="text-[11px] text-zinc-400">{mod.description}</p>}
                      {Array.isArray(mod.topics) && mod.topics.length > 0 && (
                        <ul className="list-disc pl-6 text-[11px] text-zinc-400 space-y-0.5">
                          {mod.topics.map((t: string, ti: number) => <li key={ti}>{t}</li>)}
                        </ul>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {/* Past Syllabus Revision History */}
              {Array.isArray(courseDetailData?.syllabusRevisions) && courseDetailData.syllabusRevisions.filter((r: any) => r.status !== "Pending").length > 0 && (
                <div className="pt-4 border-t border-white/[0.06] space-y-2.5">
                  <h4 className="text-xs font-bold uppercase font-mono text-white/50">Syllabus Revision History</h4>
                  <div className="space-y-2">
                    {courseDetailData.syllabusRevisions.filter((r: any) => r.status !== "Pending").slice(0, 5).map((rev: any) => (
                      <div key={rev.id} className="p-3 rounded-xl bg-white/[0.02] border border-white/[0.06] flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-2">
                            <span className={`px-2 py-0.5 rounded-full text-[9px] font-bold uppercase border ${
                              rev.status === "Approved"
                                ? "bg-emerald-500/15 border-emerald-500/30 text-emerald-300"
                                : "bg-rose-500/15 border-rose-500/30 text-rose-300"
                            }`}>
                              {rev.status}
                            </span>
                            <span className="text-white/80 font-medium">
                              Submitted by {rev.submittedByName || "Instructor"} ({Array.isArray(rev.proposedSyllabus) ? rev.proposedSyllabus.length : 0} modules)
                            </span>
                          </div>
                          {rev.rejectionReason && (
                            <p className="text-[11px] text-rose-300/90">Reason: {rev.rejectionReason}</p>
                          )}
                        </div>
                        <span className="text-[10px] font-mono text-white/40">
                          {rev.reviewedAt ? new Date(rev.reviewedAt).toLocaleString() : ""}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 4: CLASS SESSIONS FOR THIS COURSE */}
          {courseWorkspaceTab === "sessions" && (
            <div className="space-y-4 animate-fade-in">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h3 className="text-sm font-bold text-white">Course Live Class Sessions</h3>
                  <p className="text-[10px] text-white/40">View and manage all sessions scheduled by the instructor or administrator for this course.</p>
                </div>
                <button
                  type="button"
                  onClick={() => handleOpenAddSession(selectedCourseId)}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition-all flex items-center gap-1.5 shadow-md shadow-indigo-600/20 cursor-pointer"
                >
                  <Plus size={14} />
                  <span>Schedule New Session</span>
                </button>
              </div>

              {currentCourseSessions.length === 0 ? (
                <div className="p-12 text-center rounded-3xl border border-dashed border-white/10 bg-white/[0.01] text-zinc-400 space-y-2">
                  <Calendar size={24} className="mx-auto text-zinc-600" />
                  <p className="text-xs">No class sessions scheduled for this course yet.</p>
                </div>
              ) : (
                <div className="rounded-3xl border border-white/[0.06] bg-[#08080c] overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-white/[0.02] border-b border-white/[0.05] text-white/40 uppercase font-mono text-[10px]">
                        <tr>
                          <th className="py-3 px-4">Session Title</th>
                          <th className="py-3 px-4">Instructor</th>
                          <th className="py-3 px-4">Date & Time</th>
                          <th className="py-3 px-4">Duration</th>
                          <th className="py-3 px-4">Status</th>
                          <th className="py-3 px-4">Class Link</th>
                          <th className="py-3 px-4 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/[0.03]">
                        {currentCourseSessions.map((sess: any) => (
                          <tr key={sess.id} className="hover:bg-white/[0.01] transition-colors">
                            <td className="py-3.5 px-4 font-bold text-white">{sess.title}</td>
                            <td className="py-3.5 px-4 text-white/70">{sess.teacherName || currentCourse.teacherName || "Instructor"}</td>
                            <td className="py-3.5 px-4 font-mono text-indigo-300">{sess.date} &bull; {sess.time}</td>
                            <td className="py-3.5 px-4 font-mono text-white/50">{sess.duration || "2 hours"}</td>
                            <td className="py-3.5 px-4">
                              <span className={`px-2 py-0.5 rounded-full text-[9px] font-mono font-bold ${
                                sess.status === "Completed"
                                  ? "bg-emerald-500/15 text-emerald-400 border border-emerald-500/30"
                                  : sess.status === "Cancelled"
                                  ? "bg-rose-500/15 text-rose-400 border border-rose-500/30"
                                  : "bg-indigo-500/15 text-indigo-300 border border-indigo-500/30"
                              }`}>
                                {sess.status || "Scheduled"}
                              </span>
                            </td>
                            <td className="py-3.5 px-4">
                              {(() => {
                                const avail = getSessionAvailability(sess);
                                if (!sess.link) {
                                  return <span className="text-white/30 font-mono text-[10px]">No link</span>;
                                }
                                return (
                                  <div className="space-y-1">
                                    <button
                                      type="button"
                                      disabled={!avail.canJoin}
                                      onClick={() => handleJoinAdminSession(sess)}
                                      title={avail.message}
                                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10px] font-bold border transition-all ${
                                        avail.canJoin
                                          ? "bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border-emerald-500/30 cursor-pointer"
                                          : "bg-white/[0.03] text-white/35 border-white/10 cursor-not-allowed"
                                      }`}
                                    >
                                      <Video size={11} />
                                      <span>{avail.canJoin ? "Join Class" : avail.label}</span>
                                    </button>
                                    {!avail.canJoin && (
                                      <div className="text-[9px] text-amber-300/75 max-w-[180px] leading-tight">
                                        {avail.message}
                                      </div>
                                    )}
                                  </div>
                                );
                              })()}
                            </td>
                            <td className="py-3.5 px-4 text-right">
                              <div className="flex items-center justify-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleOpenEditSession(sess)}
                                  className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-white/60 hover:text-white cursor-pointer"
                                  title="Edit Session"
                                >
                                  <Edit2 size={12} />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDeleteModalState({ isOpen: true, type: "session", id: sess.id, name: sess.title })}
                                  className="p-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 cursor-pointer"
                                  title="Delete Session"
                                >
                                  <Trash2 size={12} />
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}
          {/* TAB 5: COURSE RESOURCES (SHARED COMPONENT) */}
          {courseWorkspaceTab === "resources" && (
            <div className="animate-fade-in">
              <ResourcesSection
                role="admin"
                scope="course"
                resources={currentCourseResources}
                courseName={currentCourse.title}
                loading={isLoadingDetail && !courseDetailData}
                onCreateClick={handleOpenAddResource}
                createLabel="Add Resource"
                onDownload={(resItem) =>
                  handleDownloadProtected(
                    resItem.downloadUrl || resItem.fileUrl || resItem.externalUrl || "",
                    resItem.fileName || resItem.title
                  )
                }
                onEdit={(resItem) => handleOpenEditResource(resItem)}
                onDelete={(resItem) =>
                  setDeleteModalState({
                    isOpen: true,
                    type: "resource",
                    id: resItem.id,
                    name: resItem.title
                  })
                }
              />
            </div>
          )}

          {/* TAB 6: COURSE ASSIGNMENTS (SHARED COMPONENT MATCHING TEACHER DESIGN) */}
          {courseWorkspaceTab === "assignments" && (
            <div className="animate-fade-in">
              <AssignmentsSection
                role="admin"
                scope="course"
                assignments={currentCourseAssignments}
                title={`Course Assignments (${currentCourseAssignments.length})`}
                subtitle={`Click any assignment card to inspect student submissions, download reference files, and manage grades for ${currentCourse.title}.`}
                loading={isLoadingDetail && !courseDetailData}
                onCreateClick={handleOpenAddAssignment}
                createLabel="Create Assignment"
                onSelectAssignment={(asg) =>
                  setSelectedAssignmentModal({
                    ...asg,
                    courseId: currentCourse.id,
                    courseTitle: currentCourse.title
                  })
                }
                onEditAssignment={(asg) => handleOpenEditAssignment(asg)}
                onDeleteAssignment={(asg) =>
                  setDeleteModalState({
                    isOpen: true,
                    type: "assignment",
                    id: asg.id,
                    name: asg.title
                  })
                }
                onDownloadAttachment={(url, fileName) => handleDownloadProtected(url, fileName)}
              />
            </div>
          )}

          {/* TAB 7: COURSE DISCUSSIONS */}
          {courseWorkspaceTab === "discussions" && (
            <div className="space-y-4 animate-fade-in">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h3 className="text-sm font-bold text-white">Course Discussion Threads</h3>
                  <p className="text-[10px] text-white/40">
                    Create discussion topics, reply to student questions, and moderate threads for {currentCourse.title}.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleOpenAddDiscussion}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition-all flex items-center gap-1.5 shadow-md shadow-indigo-600/20 cursor-pointer self-start sm:self-center"
                >
                  <Plus size={14} />
                  <span>New Discussion Topic</span>
                </button>
              </div>

              {isLoadingDetail && !courseDetailData ? (
                <div className="p-12 text-center rounded-3xl border border-white/10 bg-white/[0.01] text-zinc-400 space-y-2">
                  <RefreshCw size={22} className="mx-auto text-indigo-400 animate-spin" />
                  <p className="text-xs">Loading course discussions...</p>
                </div>
              ) : currentCourseDiscussions.length === 0 ? (
                <div className="p-12 text-center rounded-3xl border border-dashed border-white/10 bg-white/[0.01] text-zinc-400 space-y-2">
                  <MessageSquare size={24} className="mx-auto text-zinc-600" />
                  <p className="text-xs">No discussion threads for this course yet. Click &ldquo;New Discussion Topic&rdquo; to start a conversation.</p>
                </div>
              ) : (
                <div className="space-y-4">
                  {currentCourseDiscussions.map((thread: any) => {
                    const isClosed = thread.status === "Closed";
                    return (
                      <div
                        key={thread.id}
                        className="p-5 rounded-3xl bg-[#08080c] border border-white/[0.06] space-y-4"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <h4 dir="auto" className="text-sm font-bold text-white">
                                {thread.title}
                              </h4>
                              <span
                                className={`px-2 py-0.5 rounded-full text-[9px] font-mono font-bold ${
                                  isClosed
                                    ? "bg-rose-500/15 text-rose-400 border border-rose-500/30"
                                    : thread.status === "Replied"
                                    ? "bg-emerald-500/15 text-emerald-400 border border-emerald-500/30"
                                    : "bg-indigo-500/15 text-indigo-300 border border-indigo-500/30"
                                }`}
                              >
                                {thread.status || "New"}
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-2 text-[10px] font-mono text-white/45">
                              <span>
                                By <strong className="text-white/80">{thread.authorName || thread.studentName || "User"}</strong>
                              </span>
                              <span className="px-1.5 py-0.2 rounded bg-white/[0.04] text-indigo-300">
                                {thread.authorRole || "Student"}
                              </span>
                              <span>&bull; {thread.time || (thread.createdAt ? new Date(thread.createdAt).toLocaleDateString() : "Recent")}</span>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              disabled={togglingThreadId === thread.id}
                              onClick={() => handleToggleDiscussionStatus(thread)}
                              className={`px-3 py-1.5 rounded-xl text-[11px] font-bold border transition-all flex items-center gap-1 cursor-pointer ${
                                isClosed
                                  ? "bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 border-emerald-500/30"
                                  : "bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border-amber-500/30"
                              }`}
                            >
                              {isClosed ? <Unlock size={12} /> : <Lock size={12} />}
                              <span>{isClosed ? "Reopen" : "Close"}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setDeleteModalState({
                                  isOpen: true,
                                  type: "discussion",
                                  id: thread.id,
                                  name: thread.title
                                })
                              }
                              className="p-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 cursor-pointer"
                              title="Delete Discussion Thread"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </div>

                        <p dir="auto" className="text-xs text-white/75 leading-relaxed whitespace-pre-wrap bg-white/[0.02] border border-white/[0.04] p-3.5 rounded-2xl">
                          {thread.text}
                        </p>

                        {/* Replies List */}
                        {Array.isArray(thread.replies) && thread.replies.length > 0 && (
                          <div className="space-y-2.5 pl-4 border-l-2 border-indigo-500/20">
                            {thread.replies.map((rep: any) => (
                              <div key={rep.id} className="p-3 rounded-2xl bg-white/[0.02] border border-white/[0.05] space-y-1">
                                <div className="flex items-center justify-between text-[10px] font-mono">
                                  <div className="flex items-center gap-2">
                                    <span className="font-bold text-white">{rep.sender || rep.senderName}</span>
                                    <span className="px-1.5 py-0.5 rounded bg-indigo-500/15 text-indigo-300 text-[9px] font-bold">
                                      {rep.role || "Administrator"}
                                    </span>
                                  </div>
                                  <span className="text-white/40">{rep.time || "Recent"}</span>
                                </div>
                                <p dir="auto" className="text-xs text-white/70 whitespace-pre-wrap">
                                  {rep.text}
                                </p>
                              </div>
                            ))}
                          </div>
                        )}

                        {/* Reply Input */}
                        {!isClosed ? (
                          <div className="flex items-center gap-2 pt-2">
                            <input
                              type="text"
                              dir="auto"
                              placeholder="Write an official reply to this thread..."
                              value={replyTexts[thread.id] || ""}
                              onChange={(e) => setReplyTexts((prev) => ({ ...prev, [thread.id]: e.target.value }))}
                              onKeyDown={(e) => {
                                if (e.key === "Enter" && !e.shiftKey) {
                                  e.preventDefault();
                                  handleSendDiscussionReply(thread.id);
                                }
                              }}
                              className="flex-1 bg-white/[0.02] border border-white/10 rounded-xl px-3.5 py-2 text-xs text-white placeholder-white/30 focus:outline-none focus:border-indigo-500"
                            />
                            <button
                              type="button"
                              disabled={replyingThreadId === thread.id || !(replyTexts[thread.id] || "").trim()}
                              onClick={() => handleSendDiscussionReply(thread.id)}
                              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0"
                            >
                              {replyingThreadId === thread.id ? (
                                <RefreshCw size={12} className="animate-spin" />
                              ) : (
                                <Send size={12} />
                              )}
                              <span>Reply</span>
                            </button>
                          </div>
                        ) : (
                          <div className="text-[11px] font-mono text-rose-300/70 pt-1">
                            This discussion is closed. Reopen the thread to post additional replies.
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB 8: COURSE FEEDBACK (Admin Feedback Separated from Student Feedback) */}
          {courseWorkspaceTab === "feedback" && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch animate-fade-in">
              {/* Section 1: Administrator Course Feedback & Notes */}
              <div className="flex flex-col h-full">
                <div className="flex-1 flex flex-col justify-between p-6 rounded-3xl bg-[#08080c] border border-white/[0.06] space-y-4">
                  <div className="space-y-4">
                    <div className="flex items-center justify-between gap-3 border-b border-white/[0.05] pb-3">
                      <div>
                        <h3 className="text-sm font-bold text-white flex items-center gap-2">
                          <MessageCircle size={16} className="text-indigo-400" />
                          <span>Administrator Course Feedback & Notes ({currentCourseAdminFeedback.length})</span>
                        </h3>
                        <p className="text-[10px] text-white/40 mt-0.5">
                          Official course-level feedback and notes authored by administrators.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={handleOpenAddFeedback}
                        className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition-all flex items-center gap-1.5 shadow-md shadow-indigo-600/20 cursor-pointer shrink-0"
                      >
                        <Plus size={13} />
                        <span>Add Feedback</span>
                      </button>
                    </div>

                    {currentCourseAdminFeedback.length === 0 ? (
                      <div className="py-12 text-center rounded-2xl border border-dashed border-white/10 bg-white/[0.01] text-zinc-400 space-y-2">
                        <MessageCircle size={22} className="mx-auto text-zinc-600" />
                        <p className="text-xs">No administrator feedback or notes recorded for this course yet.</p>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {currentCourseAdminFeedback.map((fb: any) => (
                          <div
                            key={fb.id}
                            className="p-4 rounded-2xl bg-white/[0.02] border border-white/[0.06] space-y-2"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                {fb.title && (
                                  <h4 dir="auto" className="text-xs font-bold text-white">
                                    {fb.title}
                                  </h4>
                                )}
                                <div className="flex flex-wrap items-center gap-2 text-[10px] font-mono text-white/45 mt-0.5">
                                  <span>{fb.authorName || "Administrator"}</span>
                                  <span>&bull; {fb.createdAt ? new Date(fb.createdAt).toLocaleDateString() : "Recent"}</span>
                                  <span
                                    className={`px-2 py-0.5 rounded-full text-[9px] font-bold ${
                                      fb.visibility === "Internal"
                                        ? "bg-amber-500/15 text-amber-300 border border-amber-500/30"
                                        : "bg-emerald-500/15 text-emerald-400 border border-emerald-500/30"
                                    }`}
                                  >
                                    {fb.visibility === "Internal" ? "Internal Note" : "Visible to Course"}
                                  </span>
                                </div>
                              </div>

                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => handleOpenEditFeedback(fb)}
                                  className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-white/60 hover:text-white cursor-pointer"
                                  title="Edit Feedback"
                                >
                                  <Edit2 size={12} />
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setDeleteModalState({
                                      isOpen: true,
                                      type: "feedback",
                                      id: fb.id,
                                      name: fb.title || "Administrator Feedback"
                                    })
                                  }
                                  className="p-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 cursor-pointer"
                                  title="Delete Feedback"
                                >
                                  <Trash2 size={12} />
                                </button>
                              </div>
                            </div>

                            <p dir="auto" className="text-xs text-white/75 whitespace-pre-wrap leading-relaxed">
                              {fb.content}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Section 2: Student-Submitted Course Feedback (Preserved Separately) */}
              <div className="flex flex-col h-full">
                <div className="flex-1 flex flex-col justify-between p-6 rounded-3xl bg-[#08080c] border border-white/[0.06] space-y-4">
                  <div className="space-y-4">
                    <div className="border-b border-white/[0.05] pb-3">
                      <h3 className="text-sm font-bold text-white flex items-center gap-2">
                        <Star size={16} className="text-emerald-400" />
                        <span>Student-Submitted Course Feedback ({currentCourseStudentFeedback.length})</span>
                      </h3>
                      <p className="text-[10px] text-white/40 mt-0.5">
                        Feedback submitted by enrolled students is preserved separately and never overwritten by admin notes.
                      </p>
                    </div>

                    {currentCourseStudentFeedback.length === 0 ? (
                      <div className="py-12 text-center rounded-2xl border border-dashed border-white/10 bg-white/[0.01] text-zinc-400 space-y-2">
                        <Star size={22} className="mx-auto text-zinc-600" />
                        <p className="text-xs">No student feedback submitted for this course yet.</p>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {currentCourseStudentFeedback.map((sfb: any) => (
                          <div
                            key={sfb.id}
                            className="p-4 rounded-2xl bg-white/[0.02] border border-white/[0.06] space-y-2"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div>
                                <h4 dir="auto" className="text-xs font-bold text-white">
                                  {sfb.title || sfb.authorName || "Student Feedback"}
                                </h4>
                                <span className="text-[10px] font-mono text-white/45">
                                  By {sfb.authorName || "Student"} &bull; {sfb.createdAt ? new Date(sfb.createdAt).toLocaleDateString() : "Recent"}
                                </span>
                              </div>
                              {sfb.rating && (
                                <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-[10px] font-mono font-bold">
                                  {sfb.rating} / 5 ★
                                </span>
                              )}
                            </div>
                            <p dir="auto" className="text-xs text-white/75 whitespace-pre-wrap leading-relaxed">
                              {sfb.content}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 9: FINAL EVALUATION & CERTIFICATION */}
          {courseWorkspaceTab === "evaluation" && (
            <FinalEvaluationSection
              courseId={selectedCourseId}
              role="admin"
              courseTitle={currentCourse?.title}
              onNotify={(msg, type) =>
                showCustomToast?.(
                  msg,
                  type === "error" ? "warning" : type === "info" ? "info" : "success"
                )
              }
              onEvaluationUpdated={() => {
                if (selectedCourseId) {
                  void loadSelectedCourseDetail(selectedCourseId);
                }
                void onReloadData?.();
              }}
            />
          )}
        </div>
      ) : (
        /* Regular Catalog View */
        <>
          {/* Sub tabs switcher */}
          <div className="flex border-b border-white/[0.05] gap-6 text-xs overflow-x-auto scrollbar-none">
            {[
              { id: "catalog", label: `Curriculum Catalog (${courses.length})` },
              { id: "sessions", label: `Class Sessions (${sessions.length})` },
              { id: "requests", label: `Instructor Proposals (${requests.length})` },
              { id: "enrollments", label: `Student Registrations (${enrollments.length})` }
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => setSubTab(tab.id as any)}
                className={`pb-3 font-extrabold tracking-wider uppercase transition-all relative cursor-pointer shrink-0 ${
                  subTab === tab.id 
                    ? "text-indigo-400" 
                    : "text-white/40 hover:text-white"
                }`}
              >
                {tab.label}
                {subTab === tab.id && (
                  <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-indigo-400" />
                )}
              </button>
            ))}
          </div>

          {/* RENDER SUB-TAB: CURRICULUM CATALOG */}
          {subTab === "catalog" && (
            <div className="space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-left">
                <div>
                  <h3 className="text-sm font-black text-white uppercase tracking-wider">Course Catalog Management</h3>
                  <p className="text-[10px] text-white/40">Create courses with required syllabus modules, assign instructors, and toggle landing page publishing.</p>
                </div>

                <div className="flex items-center gap-3">
                  <div className="relative w-64">
                    <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-white/30" />
                    <input
                      type="text"
                      placeholder="Search courses by name or code..."
                      value={catalogSearch}
                      onChange={(e) => setCatalogSearch(e.target.value)}
                      className="w-full bg-white/[0.02] border border-white/10 rounded-xl pl-9 pr-3 py-1.5 text-xs text-white placeholder-white/30 focus:outline-none focus:border-indigo-500"
                    />
                  </div>

                  <button 
                    onClick={handleOpenAddCourse}
                    className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition-all flex items-center gap-1.5 shadow-md shadow-indigo-600/20 cursor-pointer shrink-0"
                  >
                    <Plus size={14} />
                    <span>Create Course</span>
                  </button>
                </div>
              </div>

              {loadError ? (
                <div className="p-8 rounded-3xl border border-rose-500/30 bg-rose-500/10 text-rose-200 flex flex-col items-center justify-center text-center space-y-3">
                  <AlertCircle size={32} className="text-rose-400" />
                  <h4 className="text-sm font-bold text-white">Failed to Load Courses from Database</h4>
                  <p className="text-xs text-rose-300/90 max-w-md">{loadError}</p>
                  {onReloadData && (
                    <button
                      type="button"
                      onClick={onReloadData}
                      className="px-4 py-2 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-all"
                    >
                      <RefreshCw size={13} />
                      <span>Retry Loading Courses</span>
                    </button>
                  )}
                </div>
              ) : isLoading && courses.length === 0 ? (
                <div className="py-16 text-center border border-white/10 rounded-3xl bg-white/[0.01] text-zinc-400 space-y-3">
                  <RefreshCw size={28} className="mx-auto text-indigo-400 animate-spin" />
                  <h4 className="text-sm font-bold text-white">Loading Course Catalog...</h4>
                  <p className="text-xs text-zinc-500 max-w-sm mx-auto">
                    Retrieving course records from the database.
                  </p>
                </div>
              ) : filteredCourses.length === 0 ? (
                <div className="py-16 text-center border border-dashed border-white/10 rounded-3xl bg-white/[0.01] text-zinc-400 space-y-3">
                  <BookOpen size={32} className="mx-auto text-zinc-600" />
                  <h4 className="text-sm font-bold text-white">No Courses Found in Catalog</h4>
                  <p className="text-xs text-zinc-500 max-w-sm mx-auto">
                    Click &ldquo;Create Course&rdquo; above to deploy a new course directly into the database.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 items-stretch">
                  {filteredCourses.map((course) => {
                    const isPub = Boolean(course.isPublished || course.status === "Published" || course.is_published);
                    const isTeacherProposal = Boolean(course.requestedBy || course.approvalStatus === "Pending");
                    const courseSessionsCount = sessions.filter((s: any) => s.courseId === course.id).length;
                    const totalPlannedSessions = course.sessionsCount || course.sessions || 12;
                    const openCourseWorkspace = () => {
                      setSelectedCourseId(course.id);
                      setCourseWorkspaceTab("overview");
                    };

                    return (
                      <div
                        key={course.id}
                        role="button"
                        tabIndex={0}
                        data-admin-course-card="true"
                        onClick={openCourseWorkspace}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            openCourseWorkspace();
                          }
                        }}
                        className="bg-[#08080c] border border-white/[0.06] hover:border-indigo-500/45 hover:bg-[#0b0b12] rounded-2xl p-4 transition-all flex flex-col justify-between group relative h-full cursor-pointer focus:outline-none focus:ring-2 focus:ring-indigo-500/40 shadow-lg hover:shadow-indigo-500/10"
                      >
                        <div className="space-y-3">
                          {/* Compact Uncropped Course Cover Image */}
                          <CourseCoverImage
                            src={course.image || course.courseImage}
                            alt={course.title || course.courseName}
                            aspectClass="aspect-[16/9]"
                            roundedClass="rounded-xl"
                          >
                            <span className="absolute top-2.5 left-2.5 z-10 bg-black/80 backdrop-blur-md px-2 py-0.5 rounded-full text-[9px] font-mono text-indigo-300 font-bold border border-white/10">
                              {course.code}
                            </span>

                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleTogglePublish(course, e);
                              }}
                              disabled={publishingCourseId === course.id}
                              className={`absolute top-2.5 right-2.5 z-10 px-2.5 py-0.5 rounded-full text-[9px] font-bold tracking-wider uppercase border backdrop-blur-md transition-all cursor-pointer flex items-center gap-1.5 shadow-lg ${
                                isPub
                                  ? "bg-emerald-500/90 hover:bg-emerald-400 text-black border-emerald-400/50"
                                  : "bg-black/80 hover:bg-black text-zinc-400 hover:text-white border-white/20"
                              }`}
                              title={isPub ? "Click to Unpublish from Landing Page" : "Click to Publish to Landing Page"}
                            >
                              <span className={`h-1.5 w-1.5 rounded-full ${isPub ? "bg-black" : "bg-zinc-500"}`} />
                              <span>{isPub ? "Published" : "Draft"}</span>
                            </button>

                            <div className="absolute bottom-2.5 left-2.5 right-2.5 z-10 flex flex-wrap items-center gap-1.5 pointer-events-none">
                              {course.approvalStatus === "Rejected" ? (
                                <span className="bg-rose-600/90 text-white px-2 py-0.5 rounded-md text-[9px] font-bold font-mono">
                                  Rejected Proposal
                                </span>
                              ) : isTeacherProposal ? (
                                <span className="bg-amber-500/90 text-black px-2 py-0.5 rounded-md text-[9px] font-bold font-mono">
                                  Teacher Proposal
                                </span>
                              ) : null}
                              {(course.hasPendingSyllabusRevision || Number(course.pendingSyllabusRevisionCount || 0) > 0) && (
                                <span className="bg-amber-500/95 text-black px-2 py-0.5 rounded-md text-[9px] font-bold font-mono">
                                  Syllabus Update Pending
                                </span>
                              )}
                            </div>
                          </CourseCoverImage>

                          {/* Compact Course Title, Description & Key Metrics */}
                          <div className="space-y-2.5">
                            <div className="flex items-start justify-between gap-2">
                              <h4
                                dir="auto"
                                className="font-extrabold text-sm text-white group-hover:text-indigo-300 transition-colors line-clamp-1"
                              >
                                {course.title || course.courseName}
                              </h4>
                              <span className="px-2 py-0.5 rounded-lg bg-indigo-500/15 border border-indigo-500/30 font-mono font-extrabold text-indigo-300 text-[11px] shrink-0">
                                {course.price || "Free"}
                              </span>
                            </div>

                            <p dir="auto" className="text-[11px] text-zinc-400 line-clamp-2 leading-relaxed">
                              {course.shortDescription || course.description || "No description provided."}
                            </p>

                            <div className="grid grid-cols-2 gap-2 text-[10px] font-mono">
                              <div className="flex items-center justify-between px-2.5 py-1.5 rounded-xl bg-white/[0.02] border border-white/[0.05]">
                                <span className="text-white/45 flex items-center gap-1">
                                  <Users size={11} className="text-emerald-400" /> Students
                                </span>
                                <span className="font-bold text-white">{course.studentsCount || 0}</span>
                              </div>
                              <div className="flex items-center justify-between px-2.5 py-1.5 rounded-xl bg-white/[0.02] border border-white/[0.05]">
                                <span className="text-white/45 flex items-center gap-1">
                                  <Calendar size={11} className="text-indigo-400" /> Classes
                                </span>
                                <span className="font-bold text-white">
                                  {courseSessionsCount}/{totalPlannedSessions}
                                </span>
                              </div>
                            </div>

                            {(course.startDate || course.endDate) && (
                              <div className="flex items-center justify-between text-[10px] font-mono text-zinc-400 px-0.5">
                                <span className="flex items-center gap-1 text-white/40">
                                  <Clock size={10} /> Schedule
                                </span>
                                <span>
                                  {course.startDate || "TBD"} &rarr; {course.endDate || "TBD"}
                                </span>
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Compact Footer Actions (Stop Propagation so Whole Card Navigates Safely) */}
                        <div
                          className="mt-3 pt-3 border-t border-white/[0.05] flex items-center justify-between gap-2"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openCourseWorkspace();
                            }}
                            className="flex-1 py-1.5 px-3 bg-indigo-600/15 group-hover:bg-indigo-600 text-indigo-300 group-hover:text-white border border-indigo-500/25 group-hover:border-transparent rounded-xl font-bold text-[11px] transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <span>Open Workspace</span>
                          </button>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleOpenSyllabusModal(course, e);
                            }}
                            className="py-1.5 px-2.5 rounded-xl bg-white/[0.03] hover:bg-white/[0.08] border border-white/10 text-white/75 hover:text-white text-[11px] font-bold transition-all flex items-center gap-1 cursor-pointer"
                            title="Manage Syllabus Modules"
                          >
                            <Layers size={12} className="text-indigo-400" />
                            <span>{(course.syllabusJson || course.syllabus || []).length}</span>
                          </button>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleOpenEditCourse(course);
                            }}
                            className="p-1.5 rounded-xl bg-white/[0.03] border border-white/[0.06] text-white/55 hover:text-indigo-400 hover:bg-indigo-500/10 transition-all cursor-pointer"
                            title="Edit Course Parameters"
                          >
                            <Edit2 size={13} />
                          </button>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleRequestDeleteCourse(course, e);
                            }}
                            className="p-1.5 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 hover:bg-red-500 hover:text-black transition-all cursor-pointer"
                            title="Permanently Delete Course from Database"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* RENDER SUB-TAB: CLASS SESSIONS (ALL INSTRUCTOR & ADMIN SESSIONS) */}
          {subTab === "sessions" && (
            <div className="space-y-5 text-left">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h3 className="text-sm font-black text-white uppercase tracking-wider">Academy Class Sessions</h3>
                  <p className="text-[10px] text-white/40">
                    All live class sessions defined by instructors and administrators across every course.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <select
                    value={sessionCourseFilter}
                    onChange={(e) => setSessionCourseFilter(e.target.value)}
                    className="bg-[#08080c] border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
                  >
                    <option value="all">All Courses ({sessions.length})</option>
                    {courses.map((c) => (
                      <option key={c.id} value={c.id}>{c.title || c.courseName}</option>
                    ))}
                  </select>

                  <button
                    type="button"
                    onClick={() => handleOpenAddSession(sessionCourseFilter !== "all" ? sessionCourseFilter : undefined)}
                    className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition-all flex items-center gap-1.5 shadow-md shadow-indigo-600/20 cursor-pointer"
                  >
                    <Plus size={14} />
                    <span>Schedule Session</span>
                  </button>
                </div>
              </div>

              <div className="rounded-3xl border border-white/[0.06] bg-[#08080c] overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-white/[0.02] border-b border-white/[0.05] text-white/40 uppercase font-mono text-[10px]">
                      <tr>
                        <th className="py-3.5 px-4">Course</th>
                        <th className="py-3.5 px-4">Session Topic</th>
                        <th className="py-3.5 px-4">Instructor</th>
                        <th className="py-3.5 px-4">Date & Time</th>
                        <th className="py-3.5 px-4">Duration</th>
                        <th className="py-3.5 px-4">Status</th>
                        <th className="py-3.5 px-4">Live Link</th>
                        <th className="py-3.5 px-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.03]">
                      {sessions
                        .filter((s: any) => sessionCourseFilter === "all" || s.courseId === sessionCourseFilter)
                        .map((sess: any) => (
                          <tr key={sess.id} className="hover:bg-white/[0.015] transition-colors">
                            <td className="py-3.5 px-4">
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedCourseId(sess.courseId);
                                  setCourseWorkspaceTab("sessions");
                                }}
                                className="font-bold text-indigo-400 hover:text-indigo-300 text-left cursor-pointer"
                              >
                                {sess.courseTitle || "Course"}
                              </button>
                            </td>
                            <td className="py-3.5 px-4 font-bold text-white">{sess.title}</td>
                            <td className="py-3.5 px-4 text-white/70">{sess.teacherName || "Instructor"}</td>
                            <td className="py-3.5 px-4 font-mono text-white/80">{sess.date} &bull; {sess.time}</td>
                            <td className="py-3.5 px-4 font-mono text-white/50">{sess.duration || "2 hours"}</td>
                            <td className="py-3.5 px-4">
                              <span className={`px-2 py-0.5 rounded-full text-[9px] font-mono font-bold ${
                                sess.status === "Completed"
                                  ? "bg-emerald-500/15 text-emerald-400 border border-emerald-500/30"
                                  : sess.status === "Cancelled"
                                  ? "bg-rose-500/15 text-rose-400 border border-rose-500/30"
                                  : "bg-indigo-500/15 text-indigo-300 border border-indigo-500/30"
                              }`}>
                                {sess.status || "Scheduled"}
                              </span>
                            </td>
                            <td className="py-3.5 px-4">
                              {(() => {
                                const avail = getSessionAvailability(sess);
                                if (!sess.link) {
                                  return <span className="text-white/30 font-mono text-[10px]">—</span>;
                                }
                                return (
                                  <div className="space-y-1">
                                    <button
                                      type="button"
                                      disabled={!avail.canJoin}
                                      onClick={() => handleJoinAdminSession(sess)}
                                      title={avail.message}
                                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10px] font-bold border transition-all ${
                                        avail.canJoin
                                          ? "bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border-emerald-500/30 cursor-pointer"
                                          : "bg-white/[0.03] text-white/35 border-white/10 cursor-not-allowed"
                                      }`}
                                    >
                                      <Video size={11} />
                                      <span>{avail.canJoin ? "Join Class" : avail.label}</span>
                                    </button>
                                    {!avail.canJoin && (
                                      <div className="text-[9px] text-amber-300/75 max-w-[180px] leading-tight">
                                        {avail.message}
                                      </div>
                                    )}
                                  </div>
                                );
                              })()}
                            </td>
                            <td className="py-3.5 px-4 text-right">
                              <div className="flex items-center justify-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleOpenEditSession(sess)}
                                  className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-white/60 hover:text-white cursor-pointer"
                                  title="Edit Session"
                                >
                                  <Edit2 size={12} />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDeleteModalState({ isOpen: true, type: "session", id: sess.id, name: sess.title })}
                                  className="p-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 cursor-pointer"
                                  title="Delete Session"
                                >
                                  <Trash2 size={12} />
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}

                      {sessions.filter((s: any) => sessionCourseFilter === "all" || s.courseId === sessionCourseFilter).length === 0 && (
                        <tr>
                          <td colSpan={8} className="py-12 text-center text-white/35 font-mono text-xs">
                            No class sessions found. When instructors schedule sessions, they appear here automatically.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* RENDER SUB-TAB: INSTRUCTOR REQUESTS & PROPOSALS */}
          {subTab === "requests" && (
            <div className="space-y-4 text-left">
              <div>
                <h3 className="text-sm font-black text-white uppercase tracking-wider">Teacher Course Proposals & Requests</h3>
                <p className="text-[10px] text-white/40">Review, modify, and publish course proposals submitted by faculty instructors.</p>
              </div>

              {requests.length === 0 ? (
                <div className="p-12 text-center rounded-3xl border border-dashed border-white/10 bg-white/[0.01] text-zinc-400 text-xs font-mono">
                  No pending course proposals from faculty members.
                </div>
              ) : (
                <div className="p-6 rounded-3xl border border-white/[0.06] bg-[#08080c] overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-white/[0.05] text-white/30 uppercase tracking-widest text-[9px] font-black">
                        <th className="pb-3">Course / Proposal</th>
                        <th className="pb-3">Instructor</th>
                        <th className="pb-3">Syllabus</th>
                        <th className="pb-3">Price</th>
                        <th className="pb-3">Status</th>
                        <th className="pb-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.02]">
                      {requests.map((req: any) => (
                        <tr
                          key={req.id}
                          data-proposal-row="true"
                          tabIndex={0}
                          onClick={() => handleOpenProposalDetails(req)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              handleOpenProposalDetails(req);
                            }
                          }}
                          className="hover:bg-white/[0.03] transition-all cursor-pointer group"
                        >
                          <td className="py-3.5">
                            <span dir="auto" className="font-bold text-white group-hover:text-indigo-300 transition-colors block">
                              {req.title || req.proposedTitle || req.courseName}
                            </span>
                            <span className="font-mono text-[10px] text-zinc-500">{req.code || req.courseId || "PROPOSAL"}</span>
                          </td>
                          <td className="py-3.5 font-bold text-white/80">{req.teacherName || req.instructor || "Instructor"}</td>
                          <td className="py-3.5 font-mono text-indigo-300">
                            {(req.syllabusJson || req.syllabus || []).length} Modules
                          </td>
                          <td className="py-3.5 font-bold text-white">{req.price || "Free"}</td>
                          <td className="py-3.5">
                            <span className="px-2 py-0.5 rounded-full text-[9px] font-mono bg-amber-500/10 text-amber-400 border border-amber-500/20">
                              {req.approvalStatus || req.status || "Pending"}
                            </span>
                          </td>
                          <td className="py-3.5 text-right" onClick={(e) => e.stopPropagation()}>
                            <div className="inline-flex items-center justify-end gap-2">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleOpenProposalDetails(req);
                                }}
                                className="px-2.5 py-1 bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-300 rounded-lg text-[10px] font-bold border border-indigo-500/25 cursor-pointer inline-flex items-center gap-1"
                                title="View proposal details"
                              >
                                <Eye size={11} />
                                <span>View Details</span>
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleOpenEditCourse(req);
                                }}
                                className="px-2.5 py-1 bg-white/5 hover:bg-white/10 text-white rounded-lg text-[10px] font-bold border border-white/10 cursor-pointer"
                                title="Edit proposal details"
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleApproveTeacherProposal(req.id, req.courseId || req.id, req.title || req.courseName);
                                }}
                                className="px-3 py-1 bg-emerald-500 hover:bg-emerald-400 text-black font-bold rounded-lg text-[10px] cursor-pointer"
                              >
                                Approve &amp; Publish
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setRejectProposalModal({
                                    isOpen: true,
                                    id: req.id,
                                    title: req.title || req.proposedTitle || req.courseName || "Course Proposal",
                                    reason: "",
                                    error: null,
                                    isSubmitting: false
                                  });
                                }}
                                className="px-2.5 py-1 bg-red-500/10 hover:bg-red-500 text-red-400 hover:text-black font-bold rounded-lg text-[10px] border border-red-500/20 cursor-pointer"
                              >
                                Reject
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* RENDER SUB-TAB: STUDENT REGISTRATIONS */}
          {subTab === "enrollments" && (
            <div className="space-y-4 text-left">
              <div>
                <h3 className="text-sm font-black text-white uppercase tracking-wider">Student Course Enrollments</h3>
                <p className="text-[10px] text-white/40">Audit active academy enrollments, payment standing, and progression across courses.</p>
              </div>

              <div className="p-6 rounded-3xl border border-white/[0.06] bg-[#08080c] overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-white/[0.05] text-white/30 uppercase tracking-widest text-[9px] font-black">
                      <th className="pb-3">Student Name</th>
                      <th className="pb-3">Phone Number</th>
                      <th className="pb-3">Enrolled Course</th>
                      <th className="pb-3">Tuition Payment</th>
                      <th className="pb-3 text-center">Progress</th>
                      <th className="pb-3">Joined Date</th>
                      <th className="pb-3 text-right">Academic Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.02]">
                    {enrollments.map((en: any) => {
                      const st = en.status || en.courseStatus || "Pending";
                      const isPending = String(st).toLowerCase() === "pending";
                      const isRejected = String(st).toLowerCase() === "rejected";
                      return (
                        <tr key={en.id} className="hover:bg-white/[0.01] transition-all">
                          <td className="py-3.5 font-bold text-white">
                            <div>{en.studentName || en.student_name}</div>
                            {(en.studentEmail || en.student_email) && (
                              <div className="text-[10px] font-mono text-white/40 font-normal">{en.studentEmail || en.student_email}</div>
                            )}
                          </td>
                          <td className="py-3.5 font-mono text-[11px] text-white/60">
                            {(en.studentPhone || en.student_phone || en.phone || "").trim() || "Not provided"}
                          </td>
                          <td className="py-3.5 font-mono text-indigo-400 text-[10px]">{en.courseTitle || en.course_title}</td>
                          <td className="py-3.5">
                            <span className={`px-2 py-0.5 rounded-full text-[9px] font-mono ${
                              en.paymentStatus === "Paid" ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20" : "bg-amber-500/10 text-amber-400 border border-amber-500/20"
                            }`}>
                              {en.paymentStatus || "Pending"}
                            </span>
                          </td>
                          <td className="py-3.5 text-center font-mono">{en.progress || 0}%</td>
                          <td className="py-3.5 font-mono text-[10px] text-white/40">
                            {(en.joinedDate || en.enrollmentDate)
                              ? new Date(en.joinedDate || en.enrollmentDate).toLocaleDateString()
                              : "Recent"}
                          </td>
                          <td className="py-3.5 text-right">
                            <div className="inline-flex items-center justify-end gap-2">
                              <span className={`px-2 py-0.5 rounded-full text-[9px] font-mono font-bold border ${
                                isPending
                                  ? "bg-amber-500/15 text-amber-300 border-amber-500/30"
                                  : isRejected
                                  ? "bg-rose-500/15 text-rose-300 border-rose-500/30"
                                  : "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                              }`}>
                                {isPending ? "Pending Approval" : st}
                              </span>
                              {isPending && (
                                <>
                                  <button
                                    type="button"
                                    disabled={enrollmentActionId === String(en.id)}
                                    onClick={() => handleApproveRosterEnrollment(String(en.id), en.studentName || en.student_name)}
                                    className="px-2.5 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-black font-bold text-[10px] cursor-pointer"
                                  >
                                    Approve
                                  </button>
                                  <button
                                    type="button"
                                    disabled={enrollmentActionId === String(en.id)}
                                    onClick={() =>
                                      openRejectEnrollmentConfirm(
                                        String(en.id),
                                        en.studentName || en.student_name || "Student",
                                        en.courseTitle || en.course_title || "Course"
                                      )
                                    }
                                    className="px-2.5 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500 disabled:opacity-50 text-rose-300 hover:text-white border border-rose-500/30 font-bold text-[10px] cursor-pointer"
                                  >
                                    Reject
                                  </button>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                    {enrollments.length === 0 && (
                      <tr>
                        <td colSpan={7} className="py-10 text-center text-white/35 font-mono text-xs">
                          No student course enrollments found in the database.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}

      {/* CREATE & EDIT COURSE MODAL */}
      <AnimatePresence>
        {showCourseModal && (
          <div
            {...courseModalDismiss.backdropProps}
            className="fixed inset-0 bg-black/85 backdrop-blur-md flex items-center justify-center z-50 p-4"
          >
            <motion.div
              {...courseModalDismiss.dialogProps}
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 10 }}
              className="w-full max-w-3xl bg-[#0d0d12] border border-white/10 rounded-3xl p-6 text-left space-y-4 shadow-2xl max-h-[92vh] overflow-y-auto"
            >
              <div className="flex justify-between items-center border-b border-white/[0.05] pb-3">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-xl bg-indigo-500/10 border border-indigo-500/20 text-indigo-400">
                    <BookOpen size={16} />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-white">
                      {editingCourseId ? "Edit Course Configurations & Syllabus" : "Create New Course & Syllabus"}
                    </h3>
                    <p className="text-[11px] text-zinc-400">Persisted immediately to database and synchronized with Landing Page</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowCourseModal(false)}
                  className="p-1 rounded-lg text-white/40 hover:text-white cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>

              {courseModalAlert && (
                <div className={`p-3.5 rounded-2xl border text-xs flex items-center justify-between gap-3 ${
                  courseModalAlert.type === "error"
                    ? "bg-rose-500/10 border-rose-500/30 text-rose-300"
                    : "bg-emerald-500/10 border-emerald-500/30 text-emerald-300"
                }`}>
                  <div className="flex items-center gap-2">
                    <AlertCircle size={15} className="shrink-0" />
                    <span>{courseModalAlert.text}</span>
                  </div>
                  <button type="button" onClick={() => setCourseModalAlert(null)} className="text-white/40 hover:text-white">
                    <X size={14} />
                  </button>
                </div>
              )}

              <form onSubmit={handleCourseSubmit} className="space-y-4 text-xs">
                {/* Title & Code */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2 space-y-1">
                    <label className="text-[10px] text-white/50 uppercase font-mono font-bold">Course Title *</label>
                    <input 
                      type="text" 
                      placeholder="e.g. Full-Stack Reactive Web Architecture"
                      value={courseForm.title}
                      onChange={(e) => setCourseForm({ ...courseForm, title: e.target.value })}
                      className="w-full bg-white/[0.02] border border-white/10 rounded-xl py-2 px-3 text-white focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] text-white/50 uppercase font-mono font-bold">Course Code</label>
                    <input 
                      type="text" 
                      placeholder="CRS-101"
                      value={courseForm.code}
                      onChange={(e) => setCourseForm({ ...courseForm, code: e.target.value })}
                      className="w-full bg-white/[0.02] border border-white/10 rounded-xl py-2 px-3 text-white focus:outline-none focus:border-indigo-500 font-mono"
                    />
                  </div>
                </div>

                {/* Teacher & Category & Price */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="space-y-1">
                    <label className="text-[10px] text-white/50 uppercase font-mono font-bold">Instructor</label>
                    <select
                      value={courseForm.teacherId}
                      onChange={(e) => setCourseForm({ ...courseForm, teacherId: e.target.value })}
                      className="w-full bg-zinc-900 border border-white/10 rounded-xl py-2 px-3 text-white focus:outline-none focus:border-indigo-500"
                    >
                      <option value="">Unassigned</option>
                      {teachersList.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="text-[10px] text-white/50 uppercase font-mono font-bold">Category</label>
                    <select
                      value={courseForm.categoryId}
                      onChange={(e) => setCourseForm({ ...courseForm, categoryId: parseInt(e.target.value, 10) || 1 })}
                      className="w-full bg-zinc-900 border border-white/10 rounded-xl py-2 px-3 text-white focus:outline-none focus:border-indigo-500"
                    >
                      <option value="1">Web Development</option>
                      <option value="2">Cybersecurity</option>
                      <option value="3">CMS & Architecture</option>
                      <option value="4">UI/UX & Design Systems</option>
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="text-[10px] text-white/50 uppercase font-mono font-bold">Price</label>
                    <input
                      type="text"
                      placeholder="$199 or Free"
                      value={courseForm.price}
                      onChange={(e) => setCourseForm({ ...courseForm, price: e.target.value })}
                      className="w-full bg-white/[0.02] border border-white/10 rounded-xl py-2 px-3 text-white focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                </div>

                {/* Start Date, End Date, Sessions */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="space-y-1">
                    <label className="text-[10px] text-white/50 uppercase font-mono font-bold">Start Date *</label>
                    <input
                      type="date"
                      value={courseForm.startDate}
                      onChange={(e) => setCourseForm({ ...courseForm, startDate: e.target.value })}
                      className="w-full bg-white/[0.02] border border-white/10 rounded-xl py-2 px-3 text-white focus:outline-none focus:border-indigo-500"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-[10px] text-white/50 uppercase font-mono font-bold">End Date *</label>
                    <input
                      type="date"
                      value={courseForm.endDate}
                      onChange={(e) => setCourseForm({ ...courseForm, endDate: e.target.value })}
                      className="w-full bg-white/[0.02] border border-white/10 rounded-xl py-2 px-3 text-white focus:outline-none focus:border-indigo-500"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-[10px] text-white/50 uppercase font-mono font-bold">Total Sessions</label>
                    <input
                      type="number"
                      min="1"
                      value={courseForm.sessionsCount}
                      onChange={(e) => setCourseForm({ ...courseForm, sessionsCount: parseInt(e.target.value, 10) || 12 })}
                      className="w-full bg-white/[0.02] border border-white/10 rounded-xl py-2 px-3 text-white focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                </div>

                {/* Publish to Landing Switch */}
                <div className="p-3 rounded-2xl bg-white/[0.02] border border-white/[0.05] flex items-center justify-between">
                  <div>
                    <h4 className="text-xs font-bold text-white flex items-center gap-2">
                      <Globe size={14} className="text-emerald-400" />
                      <span>Publish on Academy Landing Page</span>
                    </h4>
                    <p className="text-[10px] text-zinc-400">
                      When enabled, this course and its syllabus are displayed immediately on the public landing page.
                    </p>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      checked={courseForm.isPublished}
                      onChange={(e) => setCourseForm({ ...courseForm, isPublished: e.target.checked })}
                      className="sr-only peer"
                    />
                    <div className="w-11 h-6 bg-zinc-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-500"></div>
                  </label>
                </div>

                {/* Description */}
                <div className="space-y-1">
                  <label className="text-[10px] text-white/50 uppercase font-mono font-bold">Description & Overview</label>
                  <textarea
                    rows={2}
                    placeholder="Provide curriculum scope, learning objectives, and prerequisites..."
                    value={courseForm.description}
                    onChange={(e) => setCourseForm({ ...courseForm, description: e.target.value })}
                    className="w-full bg-white/[0.02] border border-white/10 rounded-xl py-2 px-3 text-white focus:outline-none focus:border-indigo-500 leading-relaxed resize-none"
                  />
                </div>

                {/* INLINE COURSE SYLLABUS BUILDER (REQUIRED) */}
                <div className="p-4 rounded-2xl bg-indigo-500/[0.04] border border-indigo-500/25 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-white/10 pb-2.5">
                    <div>
                      <h4 className="text-xs font-bold text-white flex items-center gap-2">
                        <Layers size={14} className="text-indigo-400" />
                        <span>Course Syllabus Modules * ({courseForm.syllabus.length} Added)</span>
                      </h4>
                      <p className="text-[10px] text-zinc-400">
                        Add at least one syllabus module below before creating the course.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowFormSyllabusModal(true)}
                      className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-indigo-300 text-[11px] font-bold cursor-pointer shrink-0"
                    >
                      Advanced Syllabus Editor
                    </button>
                  </div>

                  {/* Quick Add Module Inputs */}
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                    <div className="sm:col-span-5">
                      <label className="text-[10px] font-mono text-zinc-400 block mb-1">Module Title *</label>
                      <input
                        type="text"
                        placeholder="e.g. Module 1: Architecture & Setup"
                        value={inlineModTitle}
                        onChange={(e) => setInlineModTitle(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            handleAddInlineSyllabusModule();
                          }
                        }}
                        className="w-full bg-zinc-900 border border-white/15 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
                      />
                    </div>
                    <div className="sm:col-span-4">
                      <label className="text-[10px] font-mono text-zinc-400 block mb-1">Module Summary</label>
                      <input
                        type="text"
                        placeholder="Core topics covered..."
                        value={inlineModDesc}
                        onChange={(e) => setInlineModDesc(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            handleAddInlineSyllabusModule();
                          }
                        }}
                        className="w-full bg-zinc-900 border border-white/15 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
                      />
                    </div>
                    <div className="sm:col-span-3 flex gap-1.5">
                      <input
                        type="text"
                        placeholder="4 hrs"
                        value={inlineModDuration}
                        onChange={(e) => setInlineModDuration(e.target.value)}
                        className="w-16 bg-zinc-900 border border-white/15 rounded-xl px-2 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
                      />
                      <button
                        type="button"
                        onClick={handleAddInlineSyllabusModule}
                        className="flex-1 py-2 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs flex items-center justify-center gap-1 cursor-pointer shadow-md shadow-indigo-600/20"
                      >
                        <Plus size={13} />
                        <span>Add</span>
                      </button>
                    </div>
                  </div>

                  {/* Added Modules List */}
                  {courseForm.syllabus.length > 0 ? (
                    <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1 pt-1">
                      {courseForm.syllabus.map((mod, idx) => (
                        <div
                          key={mod.id || idx}
                          className="p-2.5 rounded-xl bg-black/40 border border-white/10 flex items-center justify-between gap-2"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className="h-5 w-5 rounded-md bg-indigo-500/20 text-indigo-300 font-mono text-[10px] font-bold flex items-center justify-center shrink-0">
                              {idx + 1}
                            </span>
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-white truncate">{mod.title}</p>
                              {mod.description && (
                                <p className="text-[10px] text-zinc-400 truncate">{mod.description}</p>
                              )}
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="text-[10px] font-mono text-zinc-400">{mod.duration || "4 hrs"}</span>
                            <button
                              type="button"
                              onClick={() => handleRemoveInlineSyllabusModule(idx)}
                              className="p-1 rounded-lg text-zinc-400 hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-[11px] text-amber-300/80 font-mono">
                      * No modules added yet. Enter a Module Title above and click &ldquo;+ Add&rdquo;.
                    </p>
                  )}
                </div>

                {/* Cover Image with Upload & Cropper */}
                <div className="space-y-2 p-3.5 rounded-2xl bg-white/[0.02] border border-white/[0.05]">
                  <label className="text-[10px] text-white/50 uppercase font-mono font-bold block">
                    Course Artwork & Cover Photo
                  </label>

                  <div className="flex flex-col sm:flex-row items-center gap-3">
                    {courseForm.image ? (
                      <div className="w-36 shrink-0">
                        <CourseCoverImage
                          src={courseForm.image}
                          alt="Cover Preview"
                          aspectClass="aspect-[16/10]"
                          roundedClass="rounded-xl"
                        />
                      </div>
                    ) : (
                      <div className="aspect-[16/10] w-36 rounded-xl border border-dashed border-white/15 bg-white/[0.02] flex items-center justify-center text-zinc-500 text-[10px] shrink-0">
                        No image
                      </div>
                    )}

                    <div className="flex-1 space-y-2 w-full">
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => setShowCropperModal(true)}
                          className="px-3.5 py-2 rounded-xl bg-indigo-600/20 hover:bg-indigo-600/30 border border-indigo-500/40 text-indigo-300 hover:text-white text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer"
                        >
                          <Crop size={14} />
                          <span>Upload & Crop Image</span>
                        </button>
                      </div>

                      <input
                        type="text"
                        placeholder="Or enter direct image URL..."
                        value={courseForm.image}
                        onChange={(e) => setCourseForm({ ...courseForm, image: e.target.value })}
                        className="w-full bg-zinc-900 border border-white/10 rounded-xl px-3 py-1.5 text-xs text-white focus:outline-none focus:border-indigo-500 font-mono text-[11px]"
                      />
                    </div>
                  </div>
                </div>

                <div className="pt-3 flex gap-2 border-t border-white/10">
                  <button
                    type="button"
                    onClick={() => setShowCourseModal(false)}
                    className="px-4 py-2.5 rounded-xl bg-white/[0.04] hover:bg-white/10 text-white/60 hover:text-white font-bold text-xs cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button 
                    type="submit"
                    disabled={isSubmittingCourse}
                    className="flex-1 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs transition-all flex items-center justify-center gap-1.5 cursor-pointer shadow-md shadow-indigo-600/20 disabled:opacity-50"
                  >
                    <CheckCircle2 size={14} />
                    <span>{isSubmittingCourse ? "Saving to Database..." : (editingCourseId ? "Save Modifications to Database" : "Create Course & Save Syllabus")}</span>
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* FORM SYLLABUS MODAL (Opened from inside Create/Edit Course Modal) */}
      <CourseSyllabusModal
        isOpen={showFormSyllabusModal}
        courseId="draft"
        courseTitle={courseForm.title || "New Course"}
        initialSyllabus={courseForm.syllabus}
        onSaveSyllabus={(updated) => {
          setCourseForm((prev) => ({ ...prev, syllabus: updated }));
          setShowFormSyllabusModal(false);
        }}
        onClose={() => setShowFormSyllabusModal(false)}
        showCustomToast={showCustomToast}
      />

      {/* SCHEDULE / EDIT SESSION MODAL */}
      <AnimatePresence>
        {showSessionModal && (
          <div
            {...sessionModalDismiss.backdropProps}
            className="fixed inset-0 bg-black/85 backdrop-blur-md flex items-center justify-center z-50 p-4"
          >
            <motion.div
              {...sessionModalDismiss.dialogProps}
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 10 }}
              className="w-full max-w-lg bg-[#0d0d12] border border-white/10 rounded-3xl p-6 text-left space-y-4 shadow-2xl"
            >
              <div className="flex justify-between items-center border-b border-white/[0.06] pb-3">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-xl bg-indigo-500/10 border border-indigo-500/20 text-indigo-400">
                    <Calendar size={16} />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-white">
                      {editingSessionId ? "Edit Class Session" : "Schedule New Class Session"}
                    </h3>
                    <p className="text-[11px] text-zinc-400">Synchronized across Admin, Instructor, and Student portals</p>
                  </div>
                </div>
                <button type="button" onClick={() => setShowSessionModal(false)} className="text-white/40 hover:text-white cursor-pointer">
                  <X size={16} />
                </button>
              </div>

              {sessionModalAlert && (
                <div className={`p-3 rounded-xl border text-xs flex items-center justify-between gap-2 ${
                  sessionModalAlert.type === "error"
                    ? "bg-rose-500/10 border-rose-500/30 text-rose-300"
                    : "bg-emerald-500/10 border-emerald-500/30 text-emerald-300"
                }`}>
                  <div className="flex items-center gap-2">
                    <AlertCircle size={14} />
                    <span>{sessionModalAlert.text}</span>
                  </div>
                  <button type="button" onClick={() => setSessionModalAlert(null)} className="text-white/40 hover:text-white">
                    <X size={13} />
                  </button>
                </div>
              )}

              <form onSubmit={handleSaveSession} className="space-y-4 text-xs">
                {!editingSessionId && (
                  <div className="space-y-1">
                    <label className="text-[10px] text-white/50 uppercase font-mono font-bold">Target Course *</label>
                    <select
                      value={sessionForm.courseId}
                      onChange={(e) => setSessionForm({ ...sessionForm, courseId: e.target.value })}
                      className="w-full bg-zinc-900 border border-white/10 rounded-xl py-2.5 px-3 text-white focus:outline-none focus:border-indigo-500"
                    >
                      <option value="">-- Select Course --</option>
                      {courses.map((c) => (
                        <option key={c.id} value={c.id}>{c.title || c.courseName} ({c.code})</option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="space-y-1">
                  <label className="text-[10px] text-white/50 uppercase font-mono font-bold">Session Title / Topic *</label>
                  <input
                    type="text"
                    placeholder="e.g. Session 1: Architecture & Live Coding"
                    value={sessionForm.title}
                    onChange={(e) => setSessionForm({ ...sessionForm, title: e.target.value })}
                    className="w-full bg-white/[0.02] border border-white/10 rounded-xl py-2.5 px-3 text-white focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div className="space-y-1">
                    <label className="text-[10px] text-white/50 uppercase font-mono font-bold">Date *</label>
                    <input
                      type="date"
                      value={sessionForm.date}
                      onChange={(e) => setSessionForm({ ...sessionForm, date: e.target.value })}
                      className="w-full bg-white/[0.02] border border-white/10 rounded-xl py-2 px-3 text-white focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] text-white/50 uppercase font-mono font-bold">Time *</label>
                    <input
                      type="time"
                      value={sessionForm.time}
                      onChange={(e) => setSessionForm({ ...sessionForm, time: e.target.value })}
                      className="w-full bg-white/[0.02] border border-white/10 rounded-xl py-2 px-3 text-white focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] text-white/50 uppercase font-mono font-bold">Duration</label>
                    <input
                      type="text"
                      placeholder="2 hours"
                      value={sessionForm.duration}
                      onChange={(e) => setSessionForm({ ...sessionForm, duration: e.target.value })}
                      className="w-full bg-white/[0.02] border border-white/10 rounded-xl py-2 px-3 text-white focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2 space-y-1">
                    <label className="text-[10px] text-white/50 uppercase font-mono font-bold">Live Classroom Link (Meet / Zoom)</label>
                    <input
                      type="text"
                      placeholder="https://meet.google.com/..."
                      value={sessionForm.link}
                      onChange={(e) => setSessionForm({ ...sessionForm, link: e.target.value })}
                      className="w-full bg-white/[0.02] border border-white/10 rounded-xl py-2 px-3 text-white focus:outline-none focus:border-indigo-500 font-mono"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] text-white/50 uppercase font-mono font-bold">Status</label>
                    <select
                      value={sessionForm.status}
                      onChange={(e) => setSessionForm({ ...sessionForm, status: e.target.value })}
                      className="w-full bg-zinc-900 border border-white/10 rounded-xl py-2 px-3 text-white focus:outline-none focus:border-indigo-500"
                    >
                      <option value="Scheduled">Scheduled</option>
                      <option value="Completed">Completed</option>
                      <option value="Cancelled">Cancelled</option>
                    </select>
                  </div>
                </div>

                <div className="pt-3 flex justify-end gap-2 border-t border-white/10">
                  <button
                    type="button"
                    onClick={() => setShowSessionModal(false)}
                    className="px-4 py-2 rounded-xl bg-white/[0.04] hover:bg-white/10 text-white/60 hover:text-white font-bold text-xs cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSavingSession}
                    className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer shadow-md shadow-indigo-600/20 disabled:opacity-50"
                  >
                    <CheckCircle2 size={14} />
                    <span>{isSavingSession ? "Saving..." : (editingSessionId ? "Save Changes" : "Schedule Session")}</span>
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* IMAGE CROPPER MODAL */}
      <ImageCropperModal
        isOpen={showCropperModal}
        initialImageUrl={courseForm.image}
        aspectRatio="16:9"
        onCropComplete={(croppedDataUrl) => {
          setCourseForm((prev) => ({ ...prev, image: croppedDataUrl }));
          showCustomToast?.("Image cropped and attached.", "success");
        }}
        onClose={() => setShowCropperModal(false)}
      />

      {/* COURSE SYLLABUS MODAL */}
      {syllabusTargetCourse && (
        <CourseSyllabusModal
          isOpen={true}
          courseId={syllabusTargetCourse.id}
          courseTitle={syllabusTargetCourse.title}
          initialSyllabus={syllabusTargetCourse.syllabus}
          onSaveSyllabus={handleSyllabusSaved}
          onClose={() => setSyllabusTargetCourse(null)}
          showCustomToast={showCustomToast}
        />
      )}

      {/* UNIVERSAL DELETE SECOND CONFIRMATION MODAL */}
      <DeleteConfirmModal
        isOpen={deleteModalState.isOpen}
        title={
          deleteModalState.type === "course"
            ? "Delete Course from Catalog"
            : deleteModalState.type === "student"
            ? "Remove Student from Course"
            : deleteModalState.type === "session"
            ? "Delete Class Session"
            : deleteModalState.type === "resource"
            ? "Delete Course Resource"
            : deleteModalState.type === "assignment"
            ? "Delete Course Assignment"
            : deleteModalState.type === "discussion"
            ? "Delete Discussion Thread"
            : deleteModalState.type === "feedback"
            ? "Delete Administrator Feedback"
            : "Reject Teacher Proposal"
        }
        itemName={deleteModalState.name}
        message={
          deleteModalState.type === "course"
            ? "This course will be removed from the active catalog and unpublished from the landing page while preserving existing student enrollments, lessons, assignments, and exams. Are you sure you want to proceed?"
            : "This action will remove the record from the course workspace in the database. Are you sure you want to proceed?"
        }
        isDeleting={isDeletingItem}
        onConfirm={handleConfirmDelete}
        onClose={() => setDeleteModalState({ isOpen: false, type: "course", id: "", name: "" })}
      />

      {/* REJECT COURSE PROPOSAL MODAL (REQUIRED REASON — PHASE 6) */}
      <AnimatePresence>
        {rejectProposalModal.isOpen && (
          <div
            {...rejectProposalDismiss.backdropProps}
            className="fixed inset-0 bg-black/85 backdrop-blur-md flex items-center justify-center z-50 p-4"
          >
            <motion.div
              {...rejectProposalDismiss.dialogProps}
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-full max-w-md bg-[#0d0d12] border border-rose-500/30 rounded-3xl p-6 text-left space-y-4 shadow-2xl"
            >
              <div className="flex items-start justify-between gap-3 border-b border-white/[0.06] pb-3">
                <div>
                  <span className="text-[10px] font-mono uppercase tracking-wider text-rose-400 font-bold block">
                    Course Proposal Rejection
                  </span>
                  <h3 className="text-base font-extrabold text-white mt-0.5">
                    Reject &ldquo;{rejectProposalModal.title}&rdquo;
                  </h3>
                </div>
                <button
                  type="button"
                  disabled={rejectProposalModal.isSubmitting}
                  onClick={() => setRejectProposalModal(prev => ({ ...prev, isOpen: false }))}
                  className="text-white/40 hover:text-white cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>

              <p className="text-xs text-white/60 leading-relaxed">
                Please provide a clear rejection reason. This reason will be stored in the database and displayed to the instructor so they can revise and resubmit the proposal.
              </p>

              <div className="space-y-1.5">
                <label className="text-[10px] font-mono uppercase text-white/50 font-bold block">
                  Rejection Reason *
                </label>
                <textarea
                  rows={4}
                  value={rejectProposalModal.reason}
                  disabled={rejectProposalModal.isSubmitting}
                  onChange={(e) => setRejectProposalModal(prev => ({ ...prev, reason: e.target.value, error: null }))}
                  placeholder="e.g. Please expand Module 3 topics, clarify session prerequisites, and update the cover image."
                  className="w-full bg-zinc-950 border border-white/10 rounded-xl p-3 text-xs text-white placeholder-white/30 focus:outline-none focus:border-rose-500/60"
                />
                {rejectProposalModal.error && (
                  <p className="text-xs text-rose-400 flex items-center gap-1.5">
                    <AlertCircle size={13} />
                    <span>{rejectProposalModal.error}</span>
                  </p>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/[0.06]">
                <button
                  type="button"
                  disabled={rejectProposalModal.isSubmitting}
                  onClick={() => setRejectProposalModal(prev => ({ ...prev, isOpen: false }))}
                  className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-xs font-bold text-white/70 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={rejectProposalModal.isSubmitting || !rejectProposalModal.reason.trim()}
                  onClick={handleConfirmRejectProposal}
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold cursor-pointer disabled:opacity-40 shadow-lg shadow-rose-600/20"
                >
                  {rejectProposalModal.isSubmitting ? "Rejecting..." : "Confirm Rejection"}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* COURSE PROPOSAL DETAILS MODAL (ITEM 4) */}
      <AnimatePresence>
        {proposalDetailModal.isOpen && proposalDetailModal.proposal && (() => {
          const prop = proposalDetailModal.proposal;
          const propId = String(prop.courseId || prop.id || "");
          const propTitle = prop.title || prop.proposedTitle || prop.courseName || "Course Proposal";
          const syllabusList: any[] = Array.isArray(prop.syllabus)
            ? prop.syllabus
            : Array.isArray(prop.syllabusJson)
            ? prop.syllabusJson
            : [];
          const rejectionHistory: any[] = Array.isArray(prop.rejectionHistory) ? prop.rejectionHistory : [];

          return (
            <div
              data-proposal-detail-modal="true"
              {...createSafeBackdropProps(
                () => setProposalDetailModal({ isOpen: false, proposal: null, isLoading: false, error: null }),
                proposalDetailBackdropRef
              )}
              className="fixed inset-0 bg-black/85 backdrop-blur-md flex items-center justify-center z-50 p-4"
            >
              <motion.div
                initial={{ opacity: 0, scale: 0.96, y: 8 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.96, y: 8 }}
                className="w-full max-w-3xl bg-[#0d0d12] border border-white/10 rounded-3xl p-6 text-left space-y-5 shadow-2xl max-h-[90vh] overflow-y-auto"
              >
                <div className="flex items-start justify-between gap-4 border-b border-white/[0.06] pb-4">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/30 text-amber-300 text-[10px] font-mono font-bold">
                        {prop.approvalStatus || prop.status || "Pending Proposal"}
                      </span>
                      <span className="text-[10px] font-mono text-indigo-300 font-bold">
                        {prop.code || propId}
                      </span>
                    </div>
                    <h3 dir="auto" className="text-lg font-extrabold text-white leading-snug">
                      {propTitle}
                    </h3>
                    <p className="text-xs text-white/50">
                      Submitted by{" "}
                      <span className="text-white/85 font-semibold">
                        {prop.teacherName || prop.requestedByName || prop.instructor || "Instructor"}
                      </span>
                      {prop.teacherEmail ? ` (${prop.teacherEmail})` : ""}
                      {prop.createdAt ? ` • ${new Date(prop.createdAt).toLocaleDateString()}` : ""}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setProposalDetailModal({ isOpen: false, proposal: null, isLoading: false, error: null })}
                    className="p-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] text-white/50 hover:text-white cursor-pointer shrink-0"
                    aria-label="Close proposal details"
                  >
                    <X size={16} />
                  </button>
                </div>

                {proposalDetailModal.error && (
                  <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/25 text-xs text-rose-300 flex items-center gap-2">
                    <AlertCircle size={14} className="shrink-0" />
                    <span>{proposalDetailModal.error}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
                  <div className="md:col-span-5">
                    <CourseCoverImage
                      src={prop.image || prop.courseImage}
                      alt={propTitle}
                      aspectClass="aspect-[16/10]"
                      roundedClass="rounded-2xl"
                    />
                  </div>
                  <div className="md:col-span-7 grid grid-cols-2 gap-3 text-xs">
                    <div className="p-3 rounded-xl bg-white/[0.02] border border-white/[0.05]">
                      <span className="block text-[9px] uppercase font-mono text-white/40">Category</span>
                      <span className="font-bold text-white mt-0.5 block">{prop.categoryName || "General"}</span>
                    </div>
                    <div className="p-3 rounded-xl bg-white/[0.02] border border-white/[0.05]">
                      <span className="block text-[9px] uppercase font-mono text-white/40">Tuition / Price</span>
                      <span className="font-bold text-indigo-300 font-mono mt-0.5 block">{prop.price || "Free"}</span>
                    </div>
                    <div className="p-3 rounded-xl bg-white/[0.02] border border-white/[0.05]">
                      <span className="block text-[9px] uppercase font-mono text-white/40">Planned Sessions</span>
                      <span className="font-bold text-white mt-0.5 block">{prop.sessionsCount || prop.sessions || 12} Sessions</span>
                    </div>
                    <div className="p-3 rounded-xl bg-white/[0.02] border border-white/[0.05]">
                      <span className="block text-[9px] uppercase font-mono text-white/40">Schedule</span>
                      <span className="font-mono text-white/80 text-[11px] mt-0.5 block">
                        {prop.startDate || "TBD"} &rarr; {prop.endDate || "TBD"}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="space-y-2 p-4 rounded-2xl bg-white/[0.02] border border-white/[0.05]">
                  <h4 className="text-[10px] font-mono uppercase tracking-wider text-white/45 font-bold">
                    Course Description
                  </h4>
                  <p dir="auto" className="text-xs text-white/80 leading-relaxed whitespace-pre-line">
                    {prop.description || prop.shortDescription || "No detailed description was provided for this proposal."}
                  </p>
                </div>

                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="text-[10px] font-mono uppercase tracking-wider text-white/45 font-bold">
                      Proposed Syllabus Modules ({syllabusList.length})
                    </h4>
                    {proposalDetailModal.isLoading && (
                      <span className="text-[10px] font-mono text-indigo-400 flex items-center gap-1">
                        <RefreshCw size={11} className="animate-spin" /> Loading full syllabus...
                      </span>
                    )}
                  </div>
                  {syllabusList.length === 0 ? (
                    <p className="text-xs text-white/40 italic p-4 rounded-2xl border border-dashed border-white/10">
                      No syllabus modules defined in this proposal.
                    </p>
                  ) : (
                    <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                      {syllabusList.map((mod: any, idx: number) => (
                        <div key={mod.id || idx} className="p-3.5 rounded-2xl bg-white/[0.02] border border-white/[0.06] space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span dir="auto" className="text-xs font-bold text-white">
                              Module {mod.moduleNumber || idx + 1}: {mod.title}
                            </span>
                            {mod.duration && (
                              <span className="text-[10px] font-mono text-indigo-300 shrink-0">{mod.duration}</span>
                            )}
                          </div>
                          {mod.description && (
                            <p dir="auto" className="text-[11px] text-white/60 leading-relaxed">{mod.description}</p>
                          )}
                          {Array.isArray(mod.topics) && mod.topics.length > 0 && (
                            <div className="flex flex-wrap gap-1.5 pt-1">
                              {mod.topics.map((t: string, tidx: number) => (
                                <span key={tidx} dir="auto" className="px-2 py-0.5 rounded-md bg-white/[0.04] border border-white/10 text-[10px] text-white/75">
                                  {t}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {(prop.rejectionReason || rejectionHistory.length > 0) && (
                  <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/25 space-y-2">
                    <h4 className="text-[10px] font-mono uppercase tracking-wider text-rose-300 font-bold">
                      Previous Review Notes
                    </h4>
                    {prop.rejectionReason && (
                      <p dir="auto" className="text-xs text-rose-200">{prop.rejectionReason}</p>
                    )}
                    {rejectionHistory.length > 0 && (
                      <ul className="space-y-1 text-[11px] text-rose-200/80">
                        {rejectionHistory.map((item: any, idx: number) => (
                          <li key={idx}>
                            {item.rejectedAt ? `${new Date(item.rejectedAt).toLocaleDateString()}: ` : ""}
                            {item.reason}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-white/[0.06]">
                  <button
                    type="button"
                    onClick={() => setProposalDetailModal({ isOpen: false, proposal: null, isLoading: false, error: null })}
                    className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-xs font-bold text-white/75 cursor-pointer"
                  >
                    Close
                  </button>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setProposalDetailModal({ isOpen: false, proposal: null, isLoading: false, error: null });
                        handleOpenEditCourse(prop);
                      }}
                      className="px-3.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold text-white cursor-pointer"
                    >
                      Edit Proposal
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setRejectProposalModal({
                          isOpen: true,
                          id: propId,
                          title: propTitle,
                          reason: "",
                          error: null,
                          isSubmitting: false
                        });
                      }}
                      className="px-3.5 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500 text-rose-300 hover:text-white border border-rose-500/30 text-xs font-bold cursor-pointer"
                    >
                      Reject
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await handleApproveTeacherProposal(String(prop.id || propId), propId, propTitle);
                        setProposalDetailModal({ isOpen: false, proposal: null, isLoading: false, error: null });
                      }}
                      className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-bold cursor-pointer shadow-lg shadow-emerald-500/20"
                    >
                      Approve &amp; Publish
                    </button>
                  </div>
                </div>
              </motion.div>
            </div>
          );
        })()}
      </AnimatePresence>

      {/* REJECT ENROLLMENT CONFIRMATION MODAL (ITEM 5) */}
      <AnimatePresence>
        {rejectEnrollmentModal.isOpen && (
          <div
            data-reject-enrollment-modal="true"
            {...createSafeBackdropProps(
              () => setRejectEnrollmentModal((prev) => ({ ...prev, isOpen: false })),
              rejectEnrollmentBackdropRef,
              Boolean(rejectEnrollmentModal.isSubmitting)
            )}
            className="fixed inset-0 bg-black/85 backdrop-blur-md flex items-center justify-center z-50 p-4"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-full max-w-md bg-[#0d0d12] border border-rose-500/30 rounded-3xl p-6 text-left space-y-4 shadow-2xl"
            >
              <div className="flex items-start justify-between gap-3 border-b border-white/[0.06] pb-3">
                <div>
                  <span className="text-[10px] font-mono uppercase tracking-wider text-rose-400 font-bold block">
                    Confirm Enrollment Rejection
                  </span>
                  <h3 className="text-base font-extrabold text-white mt-0.5">
                    Reject {rejectEnrollmentModal.studentName}
                  </h3>
                </div>
                <button
                  type="button"
                  disabled={rejectEnrollmentModal.isSubmitting}
                  onClick={() => setRejectEnrollmentModal((prev) => ({ ...prev, isOpen: false }))}
                  className="text-white/40 hover:text-white cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>

              <p className="text-xs text-white/65 leading-relaxed">
                Are you sure you want to reject <span className="text-white font-semibold">{rejectEnrollmentModal.studentName}</span>&rsquo;s enrollment request for{" "}
                <span className="text-white font-semibold">{rejectEnrollmentModal.courseTitle}</span>? The student will not be granted access to the course.
              </p>

              <div className="space-y-1.5">
                <label className="text-[10px] font-mono uppercase text-white/50 font-bold block">
                  Rejection Reason (Optional)
                </label>
                <textarea
                  rows={3}
                  value={rejectEnrollmentModal.reason}
                  disabled={rejectEnrollmentModal.isSubmitting}
                  onChange={(e) => setRejectEnrollmentModal((prev) => ({ ...prev, reason: e.target.value, error: null }))}
                  placeholder="Optional message shown to the student..."
                  className="w-full bg-zinc-950 border border-white/10 rounded-xl p-3 text-xs text-white placeholder-white/30 focus:outline-none focus:border-rose-500/60"
                />
                {rejectEnrollmentModal.error && (
                  <p className="text-xs text-rose-400 flex items-center gap-1.5">
                    <AlertCircle size={13} />
                    <span>{rejectEnrollmentModal.error}</span>
                  </p>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/[0.06]">
                <button
                  type="button"
                  disabled={rejectEnrollmentModal.isSubmitting}
                  onClick={() => setRejectEnrollmentModal((prev) => ({ ...prev, isOpen: false }))}
                  className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-xs font-bold text-white/70 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={rejectEnrollmentModal.isSubmitting}
                  onClick={handleConfirmRejectEnrollment}
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold cursor-pointer disabled:opacity-40 shadow-lg shadow-rose-600/20"
                >
                  {rejectEnrollmentModal.isSubmitting ? "Rejecting..." : "Confirm Rejection"}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* COURSE RESOURCE MODAL (ADD / EDIT) */}
      {typeof document !== "undefined" &&
        createPortal(
          <AnimatePresence>
            {showResourceModal && (
              <motion.div
                key="admin-course-resource-modal-backdrop"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.14 }}
                data-add-resource-modal="true"
                {...createSafeBackdropProps(handleAttemptCloseResourceModal, academicResourceBackdropRef)}
                className="fixed inset-0 bg-black/85 backdrop-blur-md flex items-center justify-center z-[120] p-4"
              >
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              transition={{ duration: 0.16 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg bg-[#0d0d12] border border-white/10 rounded-3xl p-6 text-left space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto"
            >
              <div className="flex justify-between items-center border-b border-white/[0.05] pb-3">
                <div>
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    <FileText size={16} className="text-indigo-400" />
                    <span>{editingResourceId ? "Edit Course Resource" : "Add Course Resource"}</span>
                  </h3>
                  <p className="text-[10px] text-white/40">
                    Upload a learning material file or attach an external resource URL.
                  </p>
                </div>
                <button
                  type="button"
                  aria-label="Close Add Resource modal"
                  onClick={handleAttemptCloseResourceModal}
                  className="p-1 rounded-lg text-white/40 hover:text-white hover:bg-white/[0.06] cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>

              {showDiscardResourceConfirm && (
                <div
                  data-unsaved-confirm="true"
                  className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/30 space-y-2.5 text-xs"
                >
                  <p className="text-amber-200 font-semibold">
                    You have unsaved resource changes. Discard them and close?
                  </p>
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowDiscardResourceConfirm(false)}
                      className="px-3 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-white text-xs font-bold cursor-pointer"
                    >
                      Keep Editing
                    </button>
                    <button
                      type="button"
                      onClick={forceCloseResourceModal}
                      className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold cursor-pointer"
                    >
                      Discard &amp; Close
                    </button>
                  </div>
                </div>
              )}

              {resourceModalAlert && (
                <div className="p-3 rounded-xl border bg-rose-500/10 border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
                  <AlertCircle size={14} />
                  <span>{resourceModalAlert.text}</span>
                </div>
              )}

              <form onSubmit={handleSaveResource} className="space-y-4">
                <div>
                  <label className="block text-[10px] font-mono uppercase text-white/50 mb-1">Resource Title *</label>
                  <input
                    type="text"
                    dir="auto"
                    required
                    value={resourceForm.title}
                    onChange={(e) => setResourceForm((p) => ({ ...p, title: e.target.value }))}
                    placeholder="e.g. Week 1 Lecture Slides & Starter Kit"
                    className="w-full bg-white/[0.02] border border-white/10 rounded-xl px-3.5 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-mono uppercase text-white/50 mb-1">Description</label>
                  <textarea
                    rows={3}
                    dir="auto"
                    value={resourceForm.description}
                    onChange={(e) => setResourceForm((p) => ({ ...p, description: e.target.value }))}
                    placeholder="Brief explanation of this learning resource..."
                    className="w-full bg-white/[0.02] border border-white/10 rounded-xl px-3.5 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] font-mono uppercase text-white/50 mb-1">Resource Type</label>
                    <select
                      value={resourceForm.fileType}
                      onChange={(e) => setResourceForm((p) => ({ ...p, fileType: e.target.value }))}
                      className="w-full bg-[#08080c] border border-white/10 rounded-xl px-3.5 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
                    >
                      <option value="pdf">PDF Document</option>
                      <option value="slides">Presentation Slides</option>
                      <option value="zip">Source Code / Archive (ZIP)</option>
                      <option value="doc">Document / Notes</option>
                      <option value="video">Video Recording</option>
                      <option value="link">External Web Link</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] font-mono uppercase text-white/50 mb-1">Visibility</label>
                    <select
                      value={resourceForm.visibility}
                      onChange={(e) => setResourceForm((p) => ({ ...p, visibility: e.target.value }))}
                      className="w-full bg-[#08080c] border border-white/10 rounded-xl px-3.5 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
                    >
                      <option value="Visible">Visible to Enrolled Students</option>
                      <option value="Hidden">Hidden (Draft)</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] font-mono uppercase text-white/50 mb-1">
                    Upload File {editingResourceId ? "(Leave empty to keep existing file)" : ""}
                  </label>
                  <input
                    type="file"
                    onChange={(e) => setResourceFile(e.target.files?.[0] || null)}
                    className="w-full bg-white/[0.02] border border-white/10 rounded-xl px-3 py-2 text-xs text-white/70 file:mr-3 file:py-1 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-bold file:bg-indigo-600/20 file:text-indigo-300"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-mono uppercase text-white/50 mb-1">
                    Or External Resource URL
                  </label>
                  <input
                    type="url"
                    value={resourceForm.externalUrl}
                    onChange={(e) => setResourceForm((p) => ({ ...p, externalUrl: e.target.value }))}
                    placeholder="https://github.com/... or https://docs.google.com/..."
                    className="w-full bg-white/[0.02] border border-white/10 rounded-xl px-3.5 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div className="pt-3 border-t border-white/[0.05] flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={handleAttemptCloseResourceModal}
                    className="px-4 py-2 rounded-xl bg-white/[0.04] text-white/60 hover:text-white text-xs font-bold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSavingResource}
                    className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    {isSavingResource && <RefreshCw size={12} className="animate-spin" />}
                    <span>{editingResourceId ? "Save Changes" : "Add Resource"}</span>
                  </button>
                </div>
              </form>
            </motion.div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}

      {/* COURSE ASSIGNMENT MODAL (CREATE / EDIT) */}
      <AnimatePresence>
        {showAssignmentModal && (
          <div
            {...assignmentModalDismiss.backdropProps}
            className="fixed inset-0 bg-black/85 backdrop-blur-md flex items-center justify-center z-50 p-4"
          >
            <motion.div
              {...assignmentModalDismiss.dialogProps}
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-full max-w-xl bg-[#0d0d12] border border-white/10 rounded-3xl p-6 text-left space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto"
            >
              <div className="flex justify-between items-center border-b border-white/[0.05] pb-3">
                <div>
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    <ClipboardList size={16} className="text-indigo-400" />
                    <span>{editingAssignmentId ? "Edit Course Assignment" : "Create Course Assignment"}</span>
                  </h3>
                  <p className="text-[10px] text-white/40">
                    Configure assignment requirements, instructions, dates, and optional attachments.
                  </p>
                </div>
                <button onClick={() => setShowAssignmentModal(false)} className="text-white/40 hover:text-white cursor-pointer">
                  <X size={16} />
                </button>
              </div>

              {assignmentModalAlert && (
                <div className="p-3 rounded-xl border bg-rose-500/10 border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
                  <AlertCircle size={14} />
                  <span>{assignmentModalAlert.text}</span>
                </div>
              )}

              <form onSubmit={handleSaveAssignment} className="space-y-4">
                <div>
                  <label className="block text-[10px] font-mono uppercase text-white/50 mb-1">Assignment Title *</label>
                  <input
                    type="text"
                    dir="auto"
                    required
                    value={assignmentForm.title}
                    onChange={(e) => setAssignmentForm((p) => ({ ...p, title: e.target.value }))}
                    placeholder="e.g. Project 1: Responsive Grid Architecture"
                    className="w-full bg-white/[0.02] border border-white/10 rounded-xl px-3.5 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-mono uppercase text-white/50 mb-1">Overview Description</label>
                  <textarea
                    rows={2}
                    dir="auto"
                    value={assignmentForm.description}
                    onChange={(e) => setAssignmentForm((p) => ({ ...p, description: e.target.value }))}
                    placeholder="Summary of the assignment objectives..."
                    className="w-full bg-white/[0.02] border border-white/10 rounded-xl px-3.5 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-mono uppercase text-white/50 mb-1">Detailed Instructions & Deliverables</label>
                  <textarea
                    rows={3}
                    dir="auto"
                    value={assignmentForm.instructions}
                    onChange={(e) => setAssignmentForm((p) => ({ ...p, instructions: e.target.value }))}
                    placeholder="Step-by-step instructions, grading criteria, and submission format..."
                    className="w-full bg-white/[0.02] border border-white/10 rounded-xl px-3.5 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] font-mono uppercase text-white/50 mb-1">Start / Publish Date</label>
                    <input
                      type="date"
                      value={assignmentForm.publishDate}
                      onChange={(e) => setAssignmentForm((p) => ({ ...p, publishDate: e.target.value }))}
                      className="w-full bg-white/[0.02] border border-white/10 rounded-xl px-3.5 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-mono uppercase text-white/50 mb-1">Due Date *</label>
                    <input
                      type="date"
                      required
                      value={assignmentForm.dueDate}
                      onChange={(e) => setAssignmentForm((p) => ({ ...p, dueDate: e.target.value }))}
                      className="w-full bg-white/[0.02] border border-white/10 rounded-xl px-3.5 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] font-mono uppercase text-white/50 mb-1">Max Points</label>
                    <input
                      type="number"
                      min={1}
                      max={1000}
                      value={assignmentForm.maxPoints}
                      onChange={(e) => setAssignmentForm((p) => ({ ...p, maxPoints: Number(e.target.value) || 100 }))}
                      className="w-full bg-white/[0.02] border border-white/10 rounded-xl px-3.5 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-mono uppercase text-white/50 mb-1">Status</label>
                    <select
                      value={assignmentForm.status}
                      onChange={(e) => setAssignmentForm((p) => ({ ...p, status: e.target.value }))}
                      className="w-full bg-[#08080c] border border-white/10 rounded-xl px-3.5 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
                    >
                      <option value="Published">Published (Active for Students)</option>
                      <option value="Draft">Draft (Hidden)</option>
                      <option value="Archived">Archived</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] font-mono uppercase text-white/50 mb-1">
                    Upload Attachment / Starter File (Optional)
                  </label>
                  <input
                    type="file"
                    onChange={(e) => setAssignmentFile(e.target.files?.[0] || null)}
                    className="w-full bg-white/[0.02] border border-white/10 rounded-xl px-3 py-2 text-xs text-white/70 file:mr-3 file:py-1 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-bold file:bg-indigo-600/20 file:text-indigo-300"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] font-mono uppercase text-white/50 mb-1">Or Attachment / Resource URL</label>
                    <input
                      type="url"
                      value={assignmentForm.attachmentUrl}
                      onChange={(e) => setAssignmentForm((p) => ({ ...p, attachmentUrl: e.target.value }))}
                      placeholder="https://..."
                      className="w-full bg-white/[0.02] border border-white/10 rounded-xl px-3.5 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-mono uppercase text-white/50 mb-1">Attachment Label</label>
                    <input
                      type="text"
                      dir="auto"
                      value={assignmentForm.attachmentName}
                      onChange={(e) => setAssignmentForm((p) => ({ ...p, attachmentName: e.target.value }))}
                      placeholder="e.g. Starter Repository"
                      className="w-full bg-white/[0.02] border border-white/10 rounded-xl px-3.5 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                </div>

                <div className="pt-3 border-t border-white/[0.05] flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowAssignmentModal(false)}
                    className="px-4 py-2 rounded-xl bg-white/[0.04] text-white/60 hover:text-white text-xs font-bold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSavingAssignment}
                    className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    {isSavingAssignment && <RefreshCw size={12} className="animate-spin" />}
                    <span>{editingAssignmentId ? "Save Assignment" : "Create Assignment"}</span>
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* COURSE DISCUSSION TOPIC MODAL */}
      <AnimatePresence>
        {showDiscussionModal && (
          <div
            {...discussionModalDismiss.backdropProps}
            className="fixed inset-0 bg-black/85 backdrop-blur-md flex items-center justify-center z-50 p-4"
          >
            <motion.div
              {...discussionModalDismiss.dialogProps}
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-full max-w-lg bg-[#0d0d12] border border-white/10 rounded-3xl p-6 text-left space-y-4 shadow-2xl"
            >
              <div className="flex justify-between items-center border-b border-white/[0.05] pb-3">
                <div>
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    <MessageSquare size={16} className="text-indigo-400" />
                    <span>Create Course Discussion Topic</span>
                  </h3>
                  <p className="text-[10px] text-white/40">
                    Start a new discussion thread for {currentCourse?.title || currentCourse?.courseName}.
                  </p>
                </div>
                <button onClick={() => setShowDiscussionModal(false)} className="text-white/40 hover:text-white cursor-pointer">
                  <X size={16} />
                </button>
              </div>

              {discussionModalAlert && (
                <div className="p-3 rounded-xl border bg-rose-500/10 border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
                  <AlertCircle size={14} />
                  <span>{discussionModalAlert.text}</span>
                </div>
              )}

              <form onSubmit={handleSaveDiscussion} className="space-y-4">
                <div>
                  <label className="block text-[10px] font-mono uppercase text-white/50 mb-1">Topic Title *</label>
                  <input
                    type="text"
                    dir="auto"
                    required
                    value={discussionForm.title}
                    onChange={(e) => setDiscussionForm((p) => ({ ...p, title: e.target.value }))}
                    placeholder="e.g. Q&A Thread: Module 1 Architecture & Setup"
                    className="w-full bg-white/[0.02] border border-white/10 rounded-xl px-3.5 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-mono uppercase text-white/50 mb-1">Discussion Message *</label>
                  <textarea
                    rows={4}
                    dir="auto"
                    required
                    value={discussionForm.text}
                    onChange={(e) => setDiscussionForm((p) => ({ ...p, text: e.target.value }))}
                    placeholder="Write the discussion prompt or topic details..."
                    className="w-full bg-white/[0.02] border border-white/10 rounded-xl px-3.5 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div className="pt-3 border-t border-white/[0.05] flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowDiscussionModal(false)}
                    className="px-4 py-2 rounded-xl bg-white/[0.04] text-white/60 hover:text-white text-xs font-bold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSavingDiscussion}
                    className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    {isSavingDiscussion && <RefreshCw size={12} className="animate-spin" />}
                    <span>Post Discussion Topic</span>
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* COURSE FEEDBACK MODAL (ADMIN FEEDBACK / NOTE) */}
      <AnimatePresence>
        {showFeedbackModal && (
          <div
            {...feedbackModalDismiss.backdropProps}
            className="fixed inset-0 bg-black/85 backdrop-blur-md flex items-center justify-center z-50 p-4"
          >
            <motion.div
              {...feedbackModalDismiss.dialogProps}
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-full max-w-lg bg-[#0d0d12] border border-white/10 rounded-3xl p-6 text-left space-y-4 shadow-2xl"
            >
              <div className="flex justify-between items-center border-b border-white/[0.05] pb-3">
                <div>
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    <MessageCircle size={16} className="text-indigo-400" />
                    <span>{editingFeedbackId ? "Edit Administrator Course Feedback" : "Add Administrator Course Feedback"}</span>
                  </h3>
                  <p className="text-[10px] text-white/40">
                    Record official administrator feedback or internal curriculum notes for this course.
                  </p>
                </div>
                <button onClick={() => setShowFeedbackModal(false)} className="text-white/40 hover:text-white cursor-pointer">
                  <X size={16} />
                </button>
              </div>

              {feedbackModalAlert && (
                <div className="p-3 rounded-xl border bg-rose-500/10 border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
                  <AlertCircle size={14} />
                  <span>{feedbackModalAlert.text}</span>
                </div>
              )}

              <form onSubmit={handleSaveFeedback} className="space-y-4">
                <div>
                  <label className="block text-[10px] font-mono uppercase text-white/50 mb-1">Title / Subject (Optional)</label>
                  <input
                    type="text"
                    dir="auto"
                    value={feedbackForm.title}
                    onChange={(e) => setFeedbackForm((p) => ({ ...p, title: e.target.value }))}
                    placeholder="e.g. Mid-Cohort Curriculum Review & Guidance"
                    className="w-full bg-white/[0.02] border border-white/10 rounded-xl px-3.5 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-mono uppercase text-white/50 mb-1">Visibility</label>
                  <select
                    value={feedbackForm.visibility}
                    onChange={(e) => setFeedbackForm((p) => ({ ...p, visibility: e.target.value as "Visible" | "Internal" }))}
                    className="w-full bg-[#08080c] border border-white/10 rounded-xl px-3.5 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
                  >
                    <option value="Visible">Visible to Enrolled Students</option>
                    <option value="Internal">Internal Administrator Note Only</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] font-mono uppercase text-white/50 mb-1">Feedback / Note Content *</label>
                  <textarea
                    rows={4}
                    dir="auto"
                    required
                    value={feedbackForm.content}
                    onChange={(e) => setFeedbackForm((p) => ({ ...p, content: e.target.value }))}
                    placeholder="Enter course feedback, evaluation notes, or student guidance..."
                    className="w-full bg-white/[0.02] border border-white/10 rounded-xl px-3.5 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div className="pt-3 border-t border-white/[0.05] flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowFeedbackModal(false)}
                    className="px-4 py-2 rounded-xl bg-white/[0.04] text-white/60 hover:text-white text-xs font-bold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSavingFeedback}
                    className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    {isSavingFeedback && <RefreshCw size={12} className="animate-spin" />}
                    <span>{editingFeedbackId ? "Save Changes" : "Save Feedback"}</span>
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ENROLL STUDENT MODAL */}
      <AnimatePresence>
        {showAddStudentModal && (
          <div
            {...createSafeBackdropProps(() => setShowAddStudentModal(false), addStudentBackdropRef)}
            className="fixed inset-0 bg-black/85 backdrop-blur-md flex items-center justify-center z-50 p-4"
          >
            <motion.div
              onClick={(e) => e.stopPropagation()}
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-full max-w-lg bg-[#0d0d12] border border-white/10 rounded-3xl p-6 text-left space-y-4 shadow-2xl max-h-[85vh] flex flex-col"
            >
              <div className="flex justify-between items-center border-b border-white/[0.05] pb-3">
                <div>
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    <UserPlus size={16} className="text-emerald-400" />
                    <span>Enroll Student into {currentCourse?.title || currentCourse?.courseName}</span>
                  </h3>
                  <p className="text-[10px] text-white/40">Select a registered student who is not yet enrolled in this course.</p>
                </div>
                <button onClick={() => setShowAddStudentModal(false)} className="text-white/40 hover:text-white cursor-pointer">
                  <X size={16} />
                </button>
              </div>

              {studentModalAlert && (
                <div className={`p-3 rounded-xl border text-xs flex items-center justify-between gap-2 ${
                  studentModalAlert.type === "error"
                    ? "bg-rose-500/10 border-rose-500/30 text-rose-300"
                    : "bg-emerald-500/10 border-emerald-500/30 text-emerald-300"
                }`}>
                  <div className="flex items-center gap-2">
                    <AlertCircle size={14} />
                    <span>{studentModalAlert.text}</span>
                  </div>
                  <button type="button" onClick={() => setStudentModalAlert(null)} className="text-white/40 hover:text-white">
                    <X size={13} />
                  </button>
                </div>
              )}

              {/* Search Available Students */}
              <div className="relative">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-white/40" />
                <input
                  type="text"
                  placeholder="Search students by name or email..."
                  value={studentSearchTerm}
                  onChange={(e) => setStudentSearchTerm(e.target.value)}
                  className="w-full bg-white/[0.02] border border-white/10 rounded-xl pl-9 pr-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500/50"
                />
              </div>

              {/* Available Students List */}
              <div className="flex-1 overflow-y-auto space-y-2 max-h-[350px] pr-1">
                {isLoadingAvailableStudents ? (
                  <div className="py-12 text-center flex flex-col items-center justify-center space-y-2">
                    <RefreshCw className="animate-spin text-emerald-400" size={20} />
                    <span className="text-xs text-white/40">Searching academy roster...</span>
                  </div>
                ) : (() => {
                  const filtered = availableStudents.filter(s =>
                    (s.name && s.name.toLowerCase().includes(studentSearchTerm.toLowerCase())) ||
                    (s.email && s.email.toLowerCase().includes(studentSearchTerm.toLowerCase()))
                  );

                  if (filtered.length === 0) {
                    return (
                      <div className="py-12 text-center text-white/40 text-xs">
                        No available students found to enroll.
                      </div>
                    );
                  }

                  return filtered.map((s) => (
                    <div
                      key={s.id}
                      className="p-3.5 rounded-2xl bg-white/[0.02] border border-white/[0.05] flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="h-8 w-8 rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 flex items-center justify-center text-xs font-bold shrink-0">
                          {(s.name || "ST").substring(0, 2).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <h4 className="text-xs font-bold text-white truncate">{s.name}</h4>
                          <p className="text-[10px] text-white/40 font-mono truncate">
                            {s.email} {s.phone ? `• ${s.phone}` : "• Phone: Not provided"}
                          </p>
                        </div>
                      </div>

                      <button
                        onClick={() => handleEnrollStudent(s.id)}
                        disabled={enrollingStudentId === s.id}
                        className="px-3.5 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-bold transition-all disabled:opacity-40 cursor-pointer flex items-center gap-1 shrink-0"
                      >
                        {enrollingStudentId === s.id ? (
                          <RefreshCw className="animate-spin" size={12} />
                        ) : (
                          <UserPlus size={12} />
                        )}
                        <span>Enroll</span>
                      </button>
                    </div>
                  ));
                })()}
              </div>

              <div className="pt-2 border-t border-white/[0.05] flex justify-end">
                <button
                  onClick={() => setShowAddStudentModal(false)}
                  className="px-4 py-2 rounded-xl bg-white/[0.04] text-white/60 hover:text-white text-xs font-bold cursor-pointer"
                >
                  Done
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Shared Assignment Submissions & Grading Modal */}
      <AssignmentSubmissionsModal
        assignment={selectedAssignmentModal}
        onClose={() => setSelectedAssignmentModal(null)}
        onGraded={() => {
          if (selectedCourseId) loadSelectedCourseDetail(selectedCourseId);
        }}
        onNotify={(msg, type) => showCustomToast?.(msg, type === "error" ? "warning" : "success")}
      />

      <UnsavedChangesDialog
        isOpen={courseModalDismiss.showDiscardConfirm}
        onKeepEditing={courseModalDismiss.cancelDiscard}
        onDiscard={courseModalDismiss.confirmDiscard}
      />
      <UnsavedChangesDialog
        isOpen={sessionModalDismiss.showDiscardConfirm}
        onKeepEditing={sessionModalDismiss.cancelDiscard}
        onDiscard={sessionModalDismiss.confirmDiscard}
      />
      <UnsavedChangesDialog
        isOpen={rejectProposalDismiss.showDiscardConfirm}
        onKeepEditing={rejectProposalDismiss.cancelDiscard}
        onDiscard={rejectProposalDismiss.confirmDiscard}
      />
      <UnsavedChangesDialog
        isOpen={assignmentModalDismiss.showDiscardConfirm}
        onKeepEditing={assignmentModalDismiss.cancelDiscard}
        onDiscard={assignmentModalDismiss.confirmDiscard}
      />
      <UnsavedChangesDialog
        isOpen={discussionModalDismiss.showDiscardConfirm}
        onKeepEditing={discussionModalDismiss.cancelDiscard}
        onDiscard={discussionModalDismiss.confirmDiscard}
      />
      <UnsavedChangesDialog
        isOpen={feedbackModalDismiss.showDiscardConfirm}
        onKeepEditing={feedbackModalDismiss.cancelDiscard}
        onDiscard={feedbackModalDismiss.confirmDiscard}
      />
    </div>
  );
}
