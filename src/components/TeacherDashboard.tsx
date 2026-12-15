import React, { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "motion/react";
import {
  LayoutDashboard, BookOpen, Users, Calendar, Award, MessageSquare,
  FolderOpen, Settings, LogOut, Home, CheckCircle2, Clock, Plus,
  Search, Filter, Bell, ChevronRight, FileText, Check, X, Shield,
  Sparkles, Send, Trash2, Edit3, Save, ExternalLink, HelpCircle,
  Menu, User, Upload, ArrowRight, Eye, EyeOff, AlertCircle, Mail,
  ArrowLeft, Camera, Lock, Palette, Moon, Sun, Monitor, RefreshCw,
  ClipboardList, Key, Folder, Video, Layers, MessageCircle, RotateCcw,
  Paperclip, Download, Link2, Ticket, Star
} from "lucide-react";
import { Course, Student, Session, Assignment, Resource } from "../types/teacher";
import { teacherApi, authApi, getAuthToken, downloadProtectedFile } from "../lib/api";
import { getSessionAvailability } from "../lib/sessionWindow";
import ImageCropperModal from "./common/ImageCropperModal";
import CourseSyllabusModal, { SyllabusItem, SyllabusSaveMeta } from "./common/CourseSyllabusModal";
import DeleteConfirmModal from "./common/DeleteConfirmModal";
import { CourseCoverImage } from "./common/CourseCoverImage";
import {
  ResourceFilterBar,
  ResourceFileCategory,
  filterResourcesList,
  getResourceIconBadge
} from "./common/ResourceFilterBar";

interface TeacherDashboardProps {
  currentUser?: any;
  onLogout: () => void;
  onGoHome: () => void;
}

export default function TeacherDashboard({ currentUser, onLogout, onGoHome }: TeacherDashboardProps) {
  // Navigation tabs - exact existing tabs preserved
  const [activeTab, setActiveTab] = useState<
    "overview" | "courses" | "students" | "sessions" | "assignments" | "discussions" | "messages" | "resources" | "settings"
  >("overview");
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  // Selected Course Workspace state (when teacher clicks on a course)
  const [selectedCourseId, setSelectedCourseId] = useState<string | null>(null);
  const [selectedCourseSubTab, setSelectedCourseSubTab] = useState<
    "info" | "students" | "syllabus" | "sessions" | "resources" | "assignments" | "discussions" | "feedback"
  >("info");
  const [courseWorkspaceData, setCourseWorkspaceData] = useState<any | null>(null);
  const [isLoadingWorkspace, setIsLoadingWorkspace] = useState(false);

  // Course workspace inline creation/edit states (Resources)
  const [wsResourceForm, setWsResourceForm] = useState({
    title: "",
    externalUrl: "",
    fileType: "pdf",
    category: "Course Material",
    visibility: "Visible",
    description: ""
  });
  const [wsResourceFile, setWsResourceFile] = useState<File | null>(null);
  const [editingWsResourceId, setEditingWsResourceId] = useState<string | null>(null);
  const [isSavingWsResource, setIsSavingWsResource] = useState(false);
  const [wsResourceSearch, setWsResourceSearch] = useState("");
  const [wsResourceTypeFilter, setWsResourceTypeFilter] = useState<ResourceFileCategory>("all");

  // Standalone Teacher Resources search, filter & upload modal states
  const [globalResourceSearch, setGlobalResourceSearch] = useState("");
  const [globalResourceTypeFilter, setGlobalResourceTypeFilter] = useState<ResourceFileCategory>("all");
  const [globalResourceCourseFilter, setGlobalResourceCourseFilter] = useState("all");
  const [showGlobalResourceModal, setShowGlobalResourceModal] = useState(false);
  const [editingGlobalResource, setEditingGlobalResource] = useState<any | null>(null);
  const [globalResourceForm, setGlobalResourceForm] = useState({
    courseId: "",
    title: "",
    description: "",
    externalUrl: "",
    fileType: "pdf",
    visibility: "Visible"
  });
  const [globalResourceFile, setGlobalResourceFile] = useState<File | null>(null);
  const [isSavingGlobalResource, setIsSavingGlobalResource] = useState(false);
  const [globalResourceError, setGlobalResourceError] = useState<string | null>(null);

  // Assignment Details & Student Submissions Grading Modal states
  const [assignmentSearchQuery, setAssignmentSearchQuery] = useState("");
  const [assignmentCourseFilter, setAssignmentCourseFilter] = useState("all");
  const [selectedAssignmentModal, setSelectedAssignmentModal] = useState<any | null>(null);
  const [assignmentSubmissionsData, setAssignmentSubmissionsData] = useState<any | null>(null);
  const [isLoadingAssignmentSubmissions, setIsLoadingAssignmentSubmissions] = useState(false);
  const [selectedStudentRow, setSelectedStudentRow] = useState<any | null>(null);
  const [submissionGradeInput, setSubmissionGradeInput] = useState("");
  const [submissionFeedbackInput, setSubmissionFeedbackInput] = useState("");
  const [isSavingSubmissionGrade, setIsSavingSubmissionGrade] = useState(false);
  const [submissionGradeError, setSubmissionGradeError] = useState<string | null>(null);

  // Strictly separated Support Tickets states:
  // 1) globalSupportTickets -> ONLY Teacher-to-Admin global support tickets (ticket_type = 'teacher_support')
  // 2) studentCourseTickets -> ONLY Course-specific student tickets (ticket_type = 'student_course')
  const [globalSupportTickets, setGlobalSupportTickets] = useState<any[]>([]);
  const [studentCourseTickets, setStudentCourseTickets] = useState<any[]>([]);
  const [selectedGlobalTicketId, setSelectedGlobalTicketId] = useState<string | null>(null);
  const [selectedGlobalTicketDetail, setSelectedGlobalTicketDetail] = useState<any | null>(null);
  const [selectedCourseTicketId, setSelectedCourseTicketId] = useState<string | null>(null);
  const [selectedCourseTicketDetail, setSelectedCourseTicketDetail] = useState<any | null>(null);
  const [isLoadingTicketDetail, setIsLoadingTicketDetail] = useState(false);
  const [globalTicketStatusFilter, setGlobalTicketStatusFilter] = useState<string>("all");
  const [globalTicketPriorityFilter, setGlobalTicketPriorityFilter] = useState<string>("all");
  const [globalTicketCategoryFilter, setGlobalTicketCategoryFilter] = useState<string>("all");
  const [globalTicketSearchQuery, setGlobalTicketSearchQuery] = useState("");
  const [courseTicketStatusFilter, setCourseTicketStatusFilter] = useState<string>("all");
  const [courseTicketSearchQuery, setCourseTicketSearchQuery] = useState("");
  const [ticketReplyMessage, setTicketReplyMessage] = useState("");
  const [ticketReplyFile, setTicketReplyFile] = useState<File | null>(null);
  const [isSendingTicketReply, setIsSendingTicketReply] = useState(false);
  const [isUpdatingTicketStatus, setIsUpdatingTicketStatus] = useState(false);
  const [showCreateTicketModal, setShowCreateTicketModal] = useState(false);
  const [newTicketForm, setNewTicketForm] = useState({
    subject: "",
    category: "General Support",
    priority: "Normal",
    courseId: "",
    message: ""
  });
  const [newTicketFile, setNewTicketFile] = useState<File | null>(null);
  const [isCreatingTicket, setIsCreatingTicket] = useState(false);
  const [createTicketError, setCreateTicketError] = useState<string | null>(null);
  const [joiningSessionId, setJoiningSessionId] = useState<string | null>(null);
  const [resourcesLoadError, setResourcesLoadError] = useState<string | null>(null);
  const [showDiscardAssignmentConfirm, setShowDiscardAssignmentConfirm] = useState(false);
  const assignmentInitialSnapshotRef = useRef<string>("");

  const [editingCourseSyllabusTarget, setEditingCourseSyllabusTarget] = useState<{
    id: string;
    title: string;
    syllabus: SyllabusItem[];
    isApproved?: boolean;
  } | null>(null);

  // Inline modal status/error banner (shown inside modals)
  const [modalAlert, setModalAlert] = useState<{ text: string; type: "error" | "success" } | null>(null);

  // Inline syllabus module builder inside Propose New Course Modal
  const [inlineModTitle, setInlineModTitle] = useState("");
  const [inlineModDuration, setInlineModDuration] = useState("2 Weeks");
  const [inlineModDesc, setInlineModDesc] = useState("");

  // Session delete confirmation state
  const [sessionToDelete, setSessionToDelete] = useState<Session | null>(null);
  const [isDeletingSession, setIsDeletingSession] = useState(false);

  // Proposal edit/delete/resubmit states (Phases 4 & 6)
  const [editingProposalId, setEditingProposalId] = useState<string | null>(null);
  const [proposalToDelete, setProposalToDelete] = useState<any | null>(null);
  const [isDeletingProposal, setIsDeletingProposal] = useState(false);
  const [resubmittingCourseId, setResubmittingCourseId] = useState<string | null>(null);

  // Authenticated Teacher Profile State
  const [profile, setProfile] = useState<any>(currentUser || null);
  const [isLoadingProfile, setIsLoadingProfile] = useState(!currentUser);

  // Teacher Data from authoritative MySQL Backend
  const [courses, setCourses] = useState<Course[]>([]);
  const [proposedCourses, setProposedCourses] = useState<any[]>([]);
  const [rejectedCourses, setRejectedCourses] = useState<any[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [messages, setMessages] = useState<any[]>([]);
  const [selectedMessageId, setSelectedMessageId] = useState<string | null>(null);
  const [threadMessages, setThreadMessages] = useState<any[]>([]);
  const [threadConversationStatus, setThreadConversationStatus] = useState<"open" | "closed">("open");
  const [isLoadingThread, setIsLoadingThread] = useState(false);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const [teacherReplyText, setTeacherReplyText] = useState("");
  const [isSendingTeacherReply, setIsSendingTeacherReply] = useState(false);

  // Course Request Modal State (for teacher proposing or editing a course proposal)
  const [showCourseRequestModal, setShowCourseRequestModal] = useState(false);
  const [showCourseCropperModal, setShowCourseCropperModal] = useState(false);
  const [showCourseSyllabusModal, setShowCourseSyllabusModal] = useState(false);
  const [isSubmittingCourseRequest, setIsSubmittingCourseRequest] = useState(false);
  const [courseRequestForm, setCourseRequestForm] = useState<{
    title: string;
    code: string;
    categoryId: number;
    price: string;
    sessionsCount: number;
    description: string;
    shortDescription: string;
    image: string;
    startDate: string;
    endDate: string;
    syllabus: SyllabusItem[];
  }>({
    title: "",
    code: "",
    categoryId: 1,
    price: "$199",
    sessionsCount: 16,
    description: "",
    shortDescription: "",
    image: "https://images.unsplash.com/photo-1555066931-4365d14bab8c?q=80&w=800&auto=format&fit=crop",
    startDate: new Date().toISOString().split("T")[0],
    endDate: new Date(Date.now() + 90 * 86400000).toISOString().split("T")[0],
    syllabus: []
  });

  const [messageSearch, setMessageSearch] = useState("");
  const [resources, setResources] = useState<Resource[]>([]);
  const [dashboardStats, setDashboardStats] = useState<any>(null);
  const [isLoadingData, setIsLoadingData] = useState(true);

  // Modals (Create / Edit Session & Create / Edit Assignment)
  const [showCreateSessionModal, setShowCreateSessionModal] = useState(false);
  const [editingSessionId, setEditingSessionId] = useState<string | null>(null);
  const [newSessionData, setNewSessionData] = useState({
    courseId: "",
    title: "",
    description: "",
    date: "",
    time: "",
    duration: "1.5 hours",
    link: "",
    status: "Scheduled"
  });

  const [showCreateAssignmentModal, setShowCreateAssignmentModal] = useState(false);
  const [editingAssignmentId, setEditingAssignmentId] = useState<string | null>(null);
  const [isSavingAssignment, setIsSavingAssignment] = useState(false);
  const [assignmentFiles, setAssignmentFiles] = useState<File[]>([]);
  const [existingAssignmentAttachments, setExistingAssignmentAttachments] = useState<any[]>([]);
  const [removeAttachmentIds, setRemoveAttachmentIds] = useState<string[]>([]);
  const [newAssignmentData, setNewAssignmentData] = useState({
    courseId: "",
    title: "",
    description: "",
    startDate: "",
    dueDate: "",
    maxPoints: 100,
    submissionType: "File",
    status: "Published"
  });

  const [gradingSubmission, setGradingSubmission] = useState<{
    submissionId: string;
    studentName: string;
    assignmentTitle: string;
    grade: number;
    feedback: string;
  } | null>(null);

  // Alert/Toast
  const [toastMsg, setToastMsg] = useState<{ text: string; type: "success" | "error" | "info" } | null>(null);
  const showToast = (text: string, type: "success" | "error" | "info" = "success") => {
    setToastMsg({ text, type });
    setTimeout(() => setToastMsg(null), 3500);
  };

  // Search query
  const [searchQuery, setSearchQuery] = useState("");

  // =========================================================================
  // Settings Hub States (matching Student Settings identical architecture)
  // =========================================================================
  const [settingsActiveTab, setSettingsActiveTab] = useState<"Account" | "Profile" | "Appearance" | "Security">("Account");
  
  // Account tab states
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [username, setUsername] = useState("");
  const [emailAddress, setEmailAddress] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [isSavingAccount, setIsSavingAccount] = useState(false);
  const [accountSubmittedErrors, setAccountSubmittedErrors] = useState<Record<string, string>>({});

  // Profile tab states
  const [draftProfilePic, setDraftProfilePic] = useState("");
  const [draftBio, setDraftBio] = useState("");
  const [specialization, setSpecialization] = useState("");
  const [department, setDepartment] = useState("");
  const [isPhotoUploading, setIsPhotoUploading] = useState(false);
  const [photoUploadProgress, setPhotoUploadProgress] = useState(0);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [isSavingProfileTab, setIsSavingProfileTab] = useState(false);
  const bioTextareaRef = useRef<HTMLTextAreaElement>(null);

  // Appearance tab states
  const [draftTheme, setDraftTheme] = useState<"dark" | "light" | "system">("dark");

  // Security tab states
  const [isGoogleAccount, setIsGoogleAccount] = useState(false);
  const [secCurrentPassword, setSecCurrentPassword] = useState("");
  const [secNewPassword, setSecNewPassword] = useState("");
  const [secConfirmPassword, setSecConfirmPassword] = useState("");
  const [secShowCurrent, setSecShowCurrent] = useState(false);
  const [secShowNew, setSecShowNew] = useState(false);
  const [secShowConfirm, setSecShowConfirm] = useState(false);
  const [isSavingSecurity, setIsSavingSecurity] = useState(false);

  // Synchronize profile data into settings states
  const syncProfileState = (u: any) => {
    if (!u) return;
    setProfile(u);
    const parts = (u.name || "").trim().split(" ");
    setFirstName(u.firstName || parts[0] || "");
    setLastName(u.lastName || parts.slice(1).join(" ") || "");
    setUsername(u.username || "");
    setEmailAddress(u.email || "");
    setPhoneNumber((u.phone || "").replace(/\D/g, ""));
    setDraftBio(u.bio || "");
    setSpecialization(u.specialization || "");
    setDepartment(u.department || "");
    setDraftProfilePic(u.avatarUrl || u.avatar_url || u.photo || "");
  };

  // Load authoritative teacher profile
  useEffect(() => {
    let isMounted = true;
    authApi.getMe()
      .then((res) => {
        if (!isMounted) return;
        if (res.success && res.data?.user) {
          syncProfileState(res.data.user);
        }
      })
      .catch((err) => {
        console.warn("Teacher profile sync warning:", err);
      })
      .finally(() => {
        if (isMounted) setIsLoadingProfile(false);
      });

    return () => { isMounted = false; };
  }, []);

  // Load all teacher modules from backend
  const loadTeacherData = async () => {
    setIsLoadingData(true);
    setResourcesLoadError(null);
    try {
      const [dashRes, cRes, sRes, sessRes, aRes, globalTktRes, courseTktRes, rRes, msgRes] = await Promise.all([
        teacherApi.getDashboard().catch(() => ({ success: false, data: null })),
        teacherApi.getCourses().catch(() => ({ success: false, data: [] })),
        teacherApi.getStudents().catch(() => ({ success: false, data: [] })),
        teacherApi.getSessions().catch(() => ({ success: false, data: [] })),
        teacherApi.getAssignments().catch(() => ({ success: false, data: [] })),
        teacherApi.getTickets({ ticketType: "teacher_support" }).catch(() => ({ success: false, data: [] })),
        teacherApi.getTickets({ ticketType: "student_course" }).catch(() => ({ success: false, data: [] })),
        teacherApi.getResources().catch((err: any) => ({
          success: false,
          data: [],
          errorMessage: err?.message || "Failed to load resources from server."
        })),
        teacherApi.getMessages().catch(() => ({ success: false, data: [] }))
      ]);

      if (dashRes.success && dashRes.data) {
        setDashboardStats(dashRes.data);
      }
      if (cRes.success && Array.isArray(cRes.data)) {
        const pendingProposals = cRes.data.filter(
          (c: any) => c.approvalStatus === "Pending" || c.status === "PendingApproval"
        );
        const rejectedList = cRes.data.filter(
          (c: any) => c.approvalStatus === "Rejected" || c.status === "Rejected"
        );
        const activeTeaching = cRes.data.filter(
          (c: any) =>
            c.approvalStatus !== "Pending" &&
            c.status !== "PendingApproval" &&
            c.approvalStatus !== "Rejected" &&
            c.status !== "Rejected"
        );
        setCourses(activeTeaching);
        setProposedCourses(pendingProposals);
        setRejectedCourses(rejectedList);
        if (activeTeaching.length > 0) {
          setNewSessionData((prev) => ({ ...prev, courseId: prev.courseId || activeTeaching[0].id }));
          setNewAssignmentData((prev) => ({ ...prev, courseId: prev.courseId || activeTeaching[0].id }));
        }
      }
      if (sRes.success && Array.isArray(sRes.data)) setStudents(sRes.data);
      if (sessRes.success && Array.isArray(sessRes.data)) setSessions(sessRes.data);
      if (aRes.success && Array.isArray(aRes.data)) setAssignments(aRes.data);
      if (globalTktRes.success && Array.isArray(globalTktRes.data)) {
        setGlobalSupportTickets(globalTktRes.data.filter((t: any) => t.ticketType === "teacher_support"));
      }
      if (courseTktRes.success && Array.isArray(courseTktRes.data)) {
        setStudentCourseTickets(
          courseTktRes.data.filter((t: any) => (t.ticketType || "student_course") === "student_course")
        );
      }
      if (rRes.success && Array.isArray(rRes.data)) {
        setResources(rRes.data);
        setResourcesLoadError(null);
      } else if ((rRes as any).errorMessage) {
        setResourcesLoadError((rRes as any).errorMessage);
      }
      if (msgRes.success && Array.isArray(msgRes.data)) {
        setMessages(msgRes.data);
        if (msgRes.data.length > 0 && !selectedMessageId) {
          setSelectedMessageId(msgRes.data[0].id);
        }
      }
    } catch (err) {
      console.warn("Teacher backend data sync warning:", err);
    } finally {
      setIsLoadingData(false);
    }
  };

  useEffect(() => {
    loadTeacherData();
  }, []);

  // Assignment modal unsaved-change snapshot & Escape key support
  const forceCloseAssignmentModal = () => {
    setShowDiscardAssignmentConfirm(false);
    setShowCreateAssignmentModal(false);
    setEditingAssignmentId(null);
    setAssignmentFiles([]);
    setExistingAssignmentAttachments([]);
    setRemoveAttachmentIds([]);
    setModalAlert(null);
  };

  const hasUnsavedAssignmentChanges = () => {
    if (assignmentFiles.length > 0 || removeAttachmentIds.length > 0) return true;
    const currentSnapshot = JSON.stringify(newAssignmentData);
    return Boolean(assignmentInitialSnapshotRef.current && currentSnapshot !== assignmentInitialSnapshotRef.current);
  };

  const requestCloseAssignmentModal = () => {
    if (isSavingAssignment) return;
    if (hasUnsavedAssignmentChanges()) {
      setShowDiscardAssignmentConfirm(true);
    } else {
      forceCloseAssignmentModal();
    }
  };

  useEffect(() => {
    if (showCreateAssignmentModal) {
      assignmentInitialSnapshotRef.current = JSON.stringify(newAssignmentData);
      setShowDiscardAssignmentConfirm(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showCreateAssignmentModal]);

  useEffect(() => {
    if (!showCreateAssignmentModal) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        if (showDiscardAssignmentConfirm) {
          setShowDiscardAssignmentConfirm(false);
        } else {
          requestCloseAssignmentModal();
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  });

  // Load aligned Teacher Course Workspace data whenever a course is opened
  const loadCourseWorkspace = async (courseId: string) => {
    setIsLoadingWorkspace(true);
    try {
      const res = await teacherApi.getCourseWorkspace(courseId);
      if (res.success && res.data) {
        setCourseWorkspaceData(res.data);
      }
    } catch (err) {
      console.warn("Teacher course workspace load warning:", err);
    } finally {
      setIsLoadingWorkspace(false);
    }
  };

  useEffect(() => {
    if (selectedCourseId) {
      loadCourseWorkspace(selectedCourseId);
    } else {
      setCourseWorkspaceData(null);
    }
  }, [selectedCourseId]);

  // Load message thread for active conversation
  useEffect(() => {
    if (selectedMessageId) {
      setIsLoadingThread(true);
      const baseMsg = messages.find(m => m.id === selectedMessageId);
      setThreadConversationStatus(baseMsg?.conversationStatus === "closed" ? "closed" : "open");
      teacherApi.getMessageThread(selectedMessageId)
        .then((res) => {
          if (res.conversationStatus === "closed" || res.conversationStatus === "open") {
            setThreadConversationStatus(res.conversationStatus);
          }
          if (res.success && Array.isArray(res.data) && res.data.length > 0) {
            setThreadMessages(res.data);
          } else {
            const base = messages.find(m => m.id === selectedMessageId);
            if (base) {
              setThreadMessages([{
                id: base.id,
                senderName: base.from || "Administrator",
                senderRole: "admin",
                content: base.body || base.content || "",
                timestamp: base.date || "Today",
                isFromMe: false
              }]);
            }
          }
        })
        .catch(() => {
          const base = messages.find(m => m.id === selectedMessageId);
          if (base) {
            setThreadMessages([{
              id: base.id,
              senderName: base.from || "Administrator",
              senderRole: "admin",
              content: base.body || base.content || "",
              timestamp: base.date || "Today",
              isFromMe: false
            }]);
          }
        })
        .finally(() => {
          setIsLoadingThread(false);
          setTimeout(() => chatEndRef.current?.scrollIntoView({ behavior: "smooth" }), 100);
        });
    }
  }, [selectedMessageId, messages]);

  const handleSendTeacherReply = async (msgId: string) => {
    if (!teacherReplyText.trim() || isSendingTeacherReply) return;
    const baseMsg = messages.find(m => m.id === msgId);
    if (baseMsg?.conversationStatus === "closed" || threadConversationStatus === "closed") {
      showToast("This conversation has been closed by an administrator.", "error");
      return;
    }
    const textToSend = teacherReplyText.trim();
    setIsSendingTeacherReply(true);
    try {
      await teacherApi.replyMessage(msgId, textToSend);
      showToast("Reply sent successfully and synced with database.", "success");
      setTeacherReplyText("");
      // Instant AJAX append to chat thread
      const newReply = {
        id: `rep-${Date.now()}`,
        senderName: profile?.name || "You",
        senderRole: "teacher",
        content: textToSend,
        timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        isFromMe: true
      };
      setThreadMessages(prev => [...prev, newReply]);
      setTimeout(() => chatEndRef.current?.scrollIntoView({ behavior: "smooth" }), 100);

      const mRes = await teacherApi.getMessages();
      if (mRes.success && Array.isArray(mRes.data)) {
        setMessages(mRes.data);
      }
    } catch (err: any) {
      showToast(err.message || "Failed to send reply.", "error");
      if (err?.code === "CONVERSATION_CLOSED") {
        setThreadConversationStatus("closed");
        const mRes = await teacherApi.getMessages().catch(() => null);
        if (mRes?.success && Array.isArray(mRes.data)) setMessages(mRes.data);
      }
    } finally {
      setIsSendingTeacherReply(false);
    }
  };

  // Open Course Proposal Modal for Teacher (Create New)
  const handleOpenRequestCourse = () => {
    const today = new Date();
    const futureDate = new Date();
    futureDate.setDate(today.getDate() + 90);

    setEditingProposalId(null);
    setModalAlert(null);
    setInlineModTitle("");
    setInlineModDuration("2 Weeks");
    setInlineModDesc("");
    setCourseRequestForm({
      title: "",
      code: `CRS-${Math.floor(100 + Math.random() * 900)}`,
      categoryId: 1,
      price: "$199",
      sessionsCount: 16,
      description: "",
      shortDescription: "",
      image: "https://images.unsplash.com/photo-1555066931-4365d14bab8c?q=80&w=800&auto=format&fit=crop",
      startDate: today.toISOString().split("T")[0],
      endDate: futureDate.toISOString().split("T")[0],
      syllabus: []
    });
    setShowCourseRequestModal(true);
  };

  // Open Course Proposal Modal to Edit Existing Pending or Rejected Proposal (Phase 4 & 6)
  const handleOpenEditProposal = (proposal: any, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setEditingProposalId(proposal.id);
    setModalAlert(null);
    setInlineModTitle("");
    setInlineModDuration("2 Weeks");
    setInlineModDesc("");
    setCourseRequestForm({
      title: proposal.title || "",
      code: proposal.code || "",
      categoryId: Number(proposal.categoryId || 1),
      price: proposal.price || "$199",
      sessionsCount: Number(proposal.sessionsCount || 16),
      description: proposal.description || "",
      shortDescription: proposal.shortDescription || proposal.description || "",
      image: proposal.image || "https://images.unsplash.com/photo-1555066931-4365d14bab8c?q=80&w=800&auto=format&fit=crop",
      startDate: proposal.startDate || new Date().toISOString().split("T")[0],
      endDate: proposal.endDate || new Date(Date.now() + 90 * 86400000).toISOString().split("T")[0],
      syllabus: Array.isArray(proposal.syllabus) ? proposal.syllabus : []
    });
    setShowCourseRequestModal(true);
  };

  const handleConfirmDeleteProposal = async () => {
    if (!proposalToDelete) return;
    setIsDeletingProposal(true);
    try {
      const res = await teacherApi.deleteCourseProposal(proposalToDelete.id);
      if (!res?.success) {
        throw new Error((res as any)?.error?.message || "Failed to delete proposal.");
      }
      showToast(res.message || "Course proposal deleted successfully.", "success");
      if (selectedCourseId === proposalToDelete.id) {
        setSelectedCourseId(null);
      }
      setProposalToDelete(null);
      await loadTeacherData();
    } catch (err: any) {
      showToast(err?.message || "Failed to delete course proposal.", "error");
    } finally {
      setIsDeletingProposal(false);
    }
  };

  const handleResubmitRejectedCourse = async (course: any, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setResubmittingCourseId(course.id);
    try {
      const res = await teacherApi.resubmitCourseProposal(course.id);
      if (!res?.success) {
        throw new Error((res as any)?.error?.message || "Failed to resubmit course proposal.");
      }
      showToast(res.message || "Course proposal resubmitted for administrator review.", "success");
      await loadTeacherData();
      if (selectedCourseId === course.id) {
        await loadCourseWorkspace(course.id);
      }
    } catch (err: any) {
      showToast(err?.message || "Failed to resubmit course proposal.", "error");
    } finally {
      setResubmittingCourseId(null);
    }
  };

  // Authenticated download helper preserving UTF-8 / Persian filenames via RFC 5987
  const handleDownloadProtected = async (url: string, fallbackName: string) => {
    if (!url) return;
    try {
      await downloadProtectedFile(url, fallbackName);
    } catch (err: any) {
      showToast(err?.message || "Failed to download file.", "error");
    }
  };

  // Verified Join Live Class handler (enforces server-side scheduled date/time window)
  const handleJoinLiveSession = async (sess: any) => {
    const avail = getSessionAvailability(sess);
    if (!avail.canJoin) {
      showToast(avail.message, "info");
      return;
    }
    setJoiningSessionId(String(sess.id));
    try {
      const res = await teacherApi.joinSession(String(sess.id));
      const targetUrl = res?.data?.link || sess.link;
      if (targetUrl) {
        window.open(targetUrl, "_blank", "noopener,noreferrer");
      } else {
        showToast("No live classroom link configured for this session.", "info");
      }
    } catch (err: any) {
      showToast(err?.message || avail.message, "error");
    } finally {
      setJoiningSessionId(null);
    }
  };

  // Teacher Course Workspace: Create or Update Resource (supports direct local file upload & external URL)
  const handleWsCreateResource = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCourseId || !wsResourceForm.title.trim()) {
      showToast("Resource title is required.", "error");
      return;
    }
    if (!editingWsResourceId && !wsResourceFile && !wsResourceForm.externalUrl.trim()) {
      showToast("Please upload a file from your computer or provide an external URL.", "error");
      return;
    }
    setIsSavingWsResource(true);
    try {
      const formData = new FormData();
      formData.append("title", wsResourceForm.title.trim());
      formData.append("description", wsResourceForm.description.trim());
      formData.append("externalUrl", wsResourceForm.externalUrl.trim());
      formData.append("fileType", wsResourceForm.fileType);
      formData.append("category", wsResourceForm.category || "Course Material");
      formData.append("visibility", wsResourceForm.visibility || "Visible");
      if (wsResourceFile) {
        formData.append("file", wsResourceFile, wsResourceFile.name);
      }

      const res = editingWsResourceId
        ? await teacherApi.updateResource(selectedCourseId, editingWsResourceId, formData)
        : await teacherApi.uploadResource(selectedCourseId, formData);

      if (!res?.success) throw new Error((res as any)?.error?.message || "Failed to save resource.");
      showToast(
        editingWsResourceId ? "Course resource updated successfully." : "Course resource uploaded successfully.",
        "success"
      );
      setWsResourceForm({
        title: "",
        externalUrl: "",
        fileType: "pdf",
        category: "Course Material",
        visibility: "Visible",
        description: ""
      });
      setWsResourceFile(null);
      setEditingWsResourceId(null);
      await Promise.all([loadCourseWorkspace(selectedCourseId), loadTeacherData()]);
    } catch (err: any) {
      showToast(err?.message || "Failed to save resource.", "error");
    } finally {
      setIsSavingWsResource(false);
    }
  };

  const handleStartEditWsResource = (res: any) => {
    setEditingWsResourceId(String(res.id));
    setWsResourceFile(null);
    setWsResourceForm({
      title: res.title || "",
      externalUrl: res.externalUrl || "",
      fileType: res.fileType || "pdf",
      category: res.category || "Course Material",
      visibility: res.visibility || "Visible",
      description: res.description || ""
    });
  };

  const handleWsDeleteResource = async (resourceId: string) => {
    if (!selectedCourseId) return;
    try {
      await teacherApi.deleteCourseResource(selectedCourseId, resourceId);
      if (editingWsResourceId === String(resourceId)) {
        setEditingWsResourceId(null);
        setWsResourceFile(null);
        setWsResourceForm({
          title: "",
          externalUrl: "",
          fileType: "pdf",
          category: "Course Material",
          visibility: "Visible",
          description: ""
        });
      }
      showToast("Resource removed from course.", "success");
      await Promise.all([loadCourseWorkspace(selectedCourseId), loadTeacherData()]);
    } catch (err: any) {
      showToast(err?.message || "Failed to delete resource.", "error");
    }
  };

  const handleWsDeleteAssignment = async (assignmentId: string, explicitCourseId?: string) => {
    const targetCourseId = explicitCourseId || selectedCourseId;
    if (!targetCourseId) return;
    try {
      await teacherApi.deleteCourseAssignment(targetCourseId, assignmentId);
      showToast("Assignment removed from course.", "success");
      await Promise.all([
        selectedCourseId ? loadCourseWorkspace(selectedCourseId) : Promise.resolve(),
        loadTeacherData()
      ]);
    } catch (err: any) {
      showToast(err?.message || "Failed to delete assignment.", "error");
    }
  };

  // Standalone Resources tab: Upload / Edit / Delete Resource for Teacher's Assigned Courses
  const handleOpenGlobalResourceModal = (existing?: any) => {
    setGlobalResourceError(null);
    setGlobalResourceFile(null);
    if (existing) {
      setEditingGlobalResource(existing);
      setGlobalResourceForm({
        courseId: String(existing.courseId || courses[0]?.id || ""),
        title: existing.title || "",
        description: existing.description || "",
        externalUrl: existing.externalUrl || "",
        fileType: existing.fileType || "pdf",
        visibility: existing.visibility || "Visible"
      });
    } else {
      setEditingGlobalResource(null);
      setGlobalResourceForm({
        courseId: String(courses[0]?.id || ""),
        title: "",
        description: "",
        externalUrl: "",
        fileType: "pdf",
        visibility: "Visible"
      });
    }
    setShowGlobalResourceModal(true);
  };

  const handleSaveGlobalResource = async (e: React.FormEvent) => {
    e.preventDefault();
    setGlobalResourceError(null);
    const targetCourseId = globalResourceForm.courseId || courses[0]?.id;
    if (!targetCourseId) {
      setGlobalResourceError("Please select one of your assigned courses.");
      return;
    }
    if (!globalResourceForm.title.trim()) {
      setGlobalResourceError("Resource title is required.");
      return;
    }
    if (!editingGlobalResource && !globalResourceFile && !globalResourceForm.externalUrl.trim()) {
      setGlobalResourceError("Please upload a file from your computer or provide an external URL.");
      return;
    }

    setIsSavingGlobalResource(true);
    try {
      const fd = new FormData();
      fd.append("title", globalResourceForm.title.trim());
      fd.append("description", globalResourceForm.description.trim());
      fd.append("externalUrl", globalResourceForm.externalUrl.trim());
      fd.append("fileType", globalResourceForm.fileType || "pdf");
      fd.append("visibility", globalResourceForm.visibility || "Visible");
      if (globalResourceFile) {
        fd.append("file", globalResourceFile, globalResourceFile.name);
      }

      const res = editingGlobalResource
        ? await teacherApi.updateResource(String(editingGlobalResource.courseId || targetCourseId), String(editingGlobalResource.id), fd)
        : await teacherApi.uploadResource(String(targetCourseId), fd);

      if (!res?.success) {
        throw new Error((res as any)?.error?.message || "Failed to save resource.");
      }

      showToast(editingGlobalResource ? "Resource updated successfully." : "Resource uploaded successfully.", "success");
      setShowGlobalResourceModal(false);
      setEditingGlobalResource(null);
      setGlobalResourceFile(null);
      await Promise.all([
        loadTeacherData(),
        selectedCourseId ? loadCourseWorkspace(selectedCourseId) : Promise.resolve()
      ]);
    } catch (err: any) {
      setGlobalResourceError(err?.message || "Failed to save resource.");
    } finally {
      setIsSavingGlobalResource(false);
    }
  };

  const handleDeleteGlobalResource = async (resItem: any) => {
    const targetCourseId = String(resItem.courseId || selectedCourseId || "");
    if (!targetCourseId) return;
    try {
      await teacherApi.deleteCourseResource(targetCourseId, String(resItem.id));
      showToast("Resource removed.", "success");
      await Promise.all([
        loadTeacherData(),
        selectedCourseId ? loadCourseWorkspace(selectedCourseId) : Promise.resolve()
      ]);
    } catch (err: any) {
      showToast(err?.message || "Failed to delete resource.", "error");
    }
  };

  // Assignment Details & Student Submissions Grading Modal handlers
  const handleSelectStudentSubmissionRow = (row: any) => {
    setSelectedStudentRow(row);
    setSubmissionGradeError(null);
    if (row && row.submissionId) {
      setSubmissionGradeInput(row.grade !== null && row.grade !== undefined ? String(row.grade) : "");
      setSubmissionFeedbackInput(row.feedback || "");
    } else {
      setSubmissionGradeInput("");
      setSubmissionFeedbackInput("");
    }
  };

  const handleOpenAssignmentDetails = async (assignment: any) => {
    setSelectedAssignmentModal(assignment);
    setAssignmentSubmissionsData(null);
    setSelectedStudentRow(null);
    setSubmissionGradeError(null);
    setIsLoadingAssignmentSubmissions(true);
    try {
      const res = await teacherApi.getAssignmentSubmissions(String(assignment.id));
      if (res.success && res.data) {
        setAssignmentSubmissionsData(res.data);
        const rows = Array.isArray(res.data.submissions) ? res.data.submissions : [];
        const firstSubmitted = rows.find((r: any) => Boolean(r.submissionId)) || rows[0] || null;
        if (firstSubmitted) {
          handleSelectStudentSubmissionRow(firstSubmitted);
        }
      } else {
        showToast((res as any)?.error?.message || "Failed to load assignment submissions.", "error");
      }
    } catch (err: any) {
      showToast(err?.message || "Failed to load assignment submissions.", "error");
    } finally {
      setIsLoadingAssignmentSubmissions(false);
    }
  };

  const handleSaveSubmissionGrade = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedStudentRow?.submissionId || !assignmentSubmissionsData?.assignment) return;
    setSubmissionGradeError(null);

    const maxPts = Number(assignmentSubmissionsData.assignment.maxPoints || 100);
    const parsedScore = Number(submissionGradeInput);
    if (submissionGradeInput.trim() === "" || Number.isNaN(parsedScore)) {
      setSubmissionGradeError("Please enter a valid numeric score.");
      return;
    }
    if (parsedScore < 0 || parsedScore > maxPts) {
      setSubmissionGradeError(`Score must be between 0 and ${maxPts}.`);
      return;
    }

    setIsSavingSubmissionGrade(true);
    try {
      const res = await teacherApi.gradeSubmission(
        String(selectedStudentRow.submissionId),
        parsedScore,
        submissionFeedbackInput.trim()
      );
      if (!res?.success) {
        throw new Error((res as any)?.error?.message || "Failed to save grade.");
      }
      showToast("Grade and feedback saved.", "success");
      const refreshed = await teacherApi.getAssignmentSubmissions(String(assignmentSubmissionsData.assignment.id));
      if (refreshed.success && refreshed.data) {
        setAssignmentSubmissionsData(refreshed.data);
        const updatedRow = (refreshed.data.submissions || []).find(
          (r: any) => String(r.submissionId) === String(selectedStudentRow.submissionId)
        );
        if (updatedRow) handleSelectStudentSubmissionRow(updatedRow);
      }
      await Promise.all([
        loadTeacherData(),
        selectedCourseId ? loadCourseWorkspace(selectedCourseId) : Promise.resolve()
      ]);
    } catch (err: any) {
      setSubmissionGradeError(err?.message || "Failed to save grade.");
    } finally {
      setIsSavingSubmissionGrade(false);
    }
  };

  // Strictly Separated Private Support Tickets handlers
  const loadTicketDetail = async (ticketId: string, scope: "global" | "course") => {
    if (scope === "global") {
      setSelectedGlobalTicketId(ticketId);
    } else {
      setSelectedCourseTicketId(ticketId);
    }
    setIsLoadingTicketDetail(true);
    try {
      const res = await teacherApi.getTicketById(ticketId);
      if (res.success && res.data) {
        if (scope === "global") {
          setSelectedGlobalTicketDetail(res.data);
        } else {
          setSelectedCourseTicketDetail(res.data);
        }
      }
    } catch (err: any) {
      showToast(err?.message || "Failed to load support ticket.", "error");
    } finally {
      setIsLoadingTicketDetail(false);
    }
  };

  const handleOpenCreateTicketModal = () => {
    setCreateTicketError(null);
    setNewTicketFile(null);
    setNewTicketForm({
      subject: "",
      category: "General Support",
      priority: "Normal",
      courseId: "",
      message: ""
    });
    setShowCreateTicketModal(true);
  };

  const handleCreateTeacherTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateTicketError(null);
    if (!newTicketForm.subject.trim() || !newTicketForm.message.trim()) {
      setCreateTicketError("Subject and message are required.");
      return;
    }

    setIsCreatingTicket(true);
    try {
      const fd = new FormData();
      fd.append("subject", newTicketForm.subject.trim());
      fd.append("message", newTicketForm.message.trim());
      fd.append("category", newTicketForm.category || "General Support");
      fd.append("priority", newTicketForm.priority || "Normal");
      if (newTicketForm.courseId) {
        fd.append("courseId", newTicketForm.courseId);
      }
      if (newTicketFile) {
        fd.append("attachment", newTicketFile, newTicketFile.name);
      }

      const res = await teacherApi.createTicket(fd);
      if (!res?.success) {
        throw new Error((res as any)?.error?.message || "Failed to create support ticket.");
      }

      setShowCreateTicketModal(false);
      setNewTicketFile(null);
      setNewTicketForm({
        subject: "",
        category: "General Support",
        priority: "Normal",
        courseId: "",
        message: ""
      });
      showToast("Support ticket submitted to Academy Administration.", "success");
      await loadTeacherData();
      if (res.data?.id) {
        await loadTicketDetail(String(res.data.id), "global");
      }
    } catch (err: any) {
      setCreateTicketError(err?.message || "Failed to create support ticket.");
    } finally {
      setIsCreatingTicket(false);
    }
  };

  const handleSendTicketReply = async (e: React.FormEvent, scope: "global" | "course") => {
    e.preventDefault();
    const targetId = scope === "global" ? selectedGlobalTicketId : selectedCourseTicketId;
    if (!targetId || !ticketReplyMessage.trim()) return;
    setIsSendingTicketReply(true);
    try {
      const formData = new FormData();
      formData.append("message", ticketReplyMessage.trim());
      if (ticketReplyFile) {
        formData.append("attachment", ticketReplyFile, ticketReplyFile.name);
      }
      const res = await teacherApi.replyTicket(targetId, formData);
      if (!res?.success) throw new Error((res as any)?.error?.message || "Failed to send reply.");
      setTicketReplyMessage("");
      setTicketReplyFile(null);
      showToast("Reply sent.", "success");
      await Promise.all([
        loadTicketDetail(targetId, scope),
        loadTeacherData(),
        scope === "course" && selectedCourseId ? loadCourseWorkspace(selectedCourseId) : Promise.resolve()
      ]);
    } catch (err: any) {
      showToast(err?.message || "Failed to send ticket reply.", "error");
    } finally {
      setIsSendingTicketReply(false);
    }
  };

  const handleChangeTicketStatus = async (
    ticketId: string,
    status: "Open" | "Waiting for Teacher" | "Waiting for Student" | "Waiting for Admin" | "Resolved" | "Closed",
    scope: "global" | "course"
  ) => {
    setIsUpdatingTicketStatus(true);
    try {
      const res = await teacherApi.updateTicketStatus(ticketId, status as any);
      if (!res?.success) throw new Error((res as any)?.error?.message || "Failed to update status.");
      if (scope === "global") {
        setGlobalSupportTickets((prev) => prev.map((t) => (String(t.id) === String(ticketId) ? { ...t, status } : t)));
        if (selectedGlobalTicketDetail && String(selectedGlobalTicketDetail.id) === String(ticketId)) {
          setSelectedGlobalTicketDetail((prev: any) => (prev ? { ...prev, status } : prev));
        }
      } else {
        setStudentCourseTickets((prev) => prev.map((t) => (String(t.id) === String(ticketId) ? { ...t, status } : t)));
        if (selectedCourseTicketDetail && String(selectedCourseTicketDetail.id) === String(ticketId)) {
          setSelectedCourseTicketDetail((prev: any) => (prev ? { ...prev, status } : prev));
        }
        if (selectedCourseId) {
          await loadCourseWorkspace(selectedCourseId);
        }
      }
      showToast(`Ticket status updated to "${status}".`, "success");
    } catch (err: any) {
      showToast(err?.message || "Failed to update ticket status.", "error");
    } finally {
      setIsUpdatingTicketStatus(false);
    }
  };

  const handleAddInlineSyllabusModule = () => {
    if (!inlineModTitle.trim()) {
      setModalAlert({ text: "Please enter a module title before adding to the syllabus.", type: "error" });
      return;
    }
    const newItem: SyllabusItem = {
      id: `mod-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      moduleNumber: courseRequestForm.syllabus.length + 1,
      title: inlineModTitle.trim(),
      duration: inlineModDuration.trim() || "2 Weeks",
      description: inlineModDesc.trim() || "Core instructional module and practical exercises."
    };
    setCourseRequestForm((prev) => ({
      ...prev,
      syllabus: [...prev.syllabus, newItem]
    }));
    setInlineModTitle("");
    setInlineModDuration("2 Weeks");
    setInlineModDesc("");
    setModalAlert({ text: `Added module "${newItem.title}" to course syllabus.`, type: "success" });
  };

  // Submit Course Proposal to Admin
  const handleCourseRequestSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalAlert(null);
    if (!courseRequestForm.title.trim()) {
      const msg = "Course title is required.";
      setModalAlert({ text: msg, type: "error" });
      showToast(msg, "error");
      return;
    }

    // Auto-include any pending typed inline syllabus module
    let finalSyllabus = [...courseRequestForm.syllabus];
    if (inlineModTitle.trim()) {
      finalSyllabus.push({
        id: `mod-${Date.now()}`,
        moduleNumber: finalSyllabus.length + 1,
        title: inlineModTitle.trim(),
        duration: inlineModDuration.trim() || "2 Weeks",
        description: inlineModDesc.trim() || "Core instructional module and practical exercises."
      });
      setInlineModTitle("");
      setInlineModDesc("");
    }

    if (finalSyllabus.length === 0) {
      const msg = "Please add at least 1 syllabus module before submitting your course proposal.";
      setModalAlert({ text: msg, type: "error" });
      showToast(msg, "error");
      return;
    }

    setIsSubmittingCourseRequest(true);
    try {
      const payload = {
        title: courseRequestForm.title.trim(),
        code: courseRequestForm.code.trim(),
        categoryId: Number(courseRequestForm.categoryId),
        price: courseRequestForm.price,
        sessionsCount: Number(courseRequestForm.sessionsCount),
        description: courseRequestForm.description,
        shortDescription: courseRequestForm.shortDescription || courseRequestForm.description,
        image: courseRequestForm.image,
        startDate: courseRequestForm.startDate || null,
        endDate: courseRequestForm.endDate || null,
        syllabusJson: finalSyllabus
      };

      if (editingProposalId) {
        const res = await teacherApi.updateCourseProposal(editingProposalId, payload);
        if (res.success) {
          showToast(res.message || "Course proposal updated successfully.", "success");
          setShowCourseRequestModal(false);
          setEditingProposalId(null);
          setModalAlert(null);
          await loadTeacherData();
          if (selectedCourseId === editingProposalId) {
            await loadCourseWorkspace(editingProposalId);
          }
        }
      } else {
        const res = await teacherApi.requestNewCourse(payload);
        if (res.success) {
          const createdProposal = res.data || {
            id: `req-${Date.now()}`,
            title: payload.title,
            code: payload.code,
            price: payload.price,
            sessionsCount: payload.sessionsCount,
            status: "PendingApproval",
            approvalStatus: "Pending",
            image: payload.image,
            startDate: payload.startDate,
            endDate: payload.endDate,
            description: payload.description,
            syllabus: finalSyllabus
          };
          setModalAlert({ text: "Course proposal submitted to Administrator for review and publication!", type: "success" });
          showToast("Course proposal submitted to Administrator for review and publication.", "success");
          setProposedCourses(prev => [createdProposal, ...prev.filter(p => p.id !== createdProposal.id)]);
          setShowCourseRequestModal(false);
          setModalAlert(null);
          loadTeacherData();
        }
      }
    } catch (err: any) {
      const errMsg = err.message || "Failed to save course proposal.";
      setModalAlert({ text: errMsg, type: "error" });
      showToast(errMsg, "error");
    } finally {
      setIsSubmittingCourseRequest(false);
    }
  };

  // Open Edit Session modal with existing session fields
  const handleOpenEditSession = (sess: any) => {
    setModalAlert(null);
    setEditingSessionId(String(sess.id));
    setNewSessionData({
      courseId: String(sess.courseId || selectedCourseId || courses[0]?.id || ""),
      title: sess.title || "",
      description: sess.description || "",
      date: sess.date || "",
      time: sess.time || "18:00",
      duration: sess.duration || "1.5 hours",
      link: sess.link || "",
      status: sess.status || "Scheduled"
    });
    setShowCreateSessionModal(true);
  };

  // Create or Update session handler
  const handleCreateSession = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalAlert(null);
    const targetCourseId = newSessionData.courseId || selectedCourseId || courses[0]?.id || "";
    if (!targetCourseId || !newSessionData.title.trim() || !newSessionData.date) {
      const msg = "Please fill in all required session fields (Course, Title, and Date).";
      setModalAlert({ text: msg, type: "error" });
      showToast(msg, "error");
      return;
    }

    try {
      if (editingSessionId) {
        const res = await teacherApi.updateSession(editingSessionId, {
          title: newSessionData.title.trim(),
          description: newSessionData.description.trim(),
          date: newSessionData.date,
          time: newSessionData.time,
          duration: newSessionData.duration,
          link: newSessionData.link.trim(),
          status: newSessionData.status || "Scheduled"
        });
        if (res.success) {
          setShowCreateSessionModal(false);
          setEditingSessionId(null);
          setModalAlert(null);
          showToast("Class session updated and synced with Administrator & Students.", "success");
          await Promise.all([
            loadTeacherData(),
            selectedCourseId ? loadCourseWorkspace(selectedCourseId) : Promise.resolve()
          ]);
        }
      } else {
        const res = await teacherApi.createSession(targetCourseId, {
          ...newSessionData,
          courseId: targetCourseId
        });
        if (res.success && res.data) {
          setSessions((prev) => [res.data, ...prev]);
          setShowCreateSessionModal(false);
          setEditingSessionId(null);
          setModalAlert(null);
          setNewSessionData({
            courseId: selectedCourseId || courses[0]?.id || "",
            title: "",
            description: "",
            date: "",
            time: "",
            duration: "1.5 hours",
            link: "",
            status: "Scheduled"
          });
          showToast("Live session scheduled successfully and synced with Administrator.", "success");
          if (selectedCourseId) {
            await loadCourseWorkspace(selectedCourseId);
          }
        }
      }
    } catch (err: any) {
      const errMsg = err.message || "Failed to save session.";
      setModalAlert({ text: errMsg, type: "error" });
      showToast(errMsg, "error");
    }
  };

  // Confirm delete session handler
  const handleConfirmDeleteSession = async () => {
    if (!sessionToDelete) return;
    setIsDeletingSession(true);
    try {
      await teacherApi.deleteSession(sessionToDelete.id);
      setSessions((prev) => prev.filter((s) => s.id !== sessionToDelete.id));
      setSessionToDelete(null);
      showToast("Session cancelled and removed from database.", "info");
      if (selectedCourseId) {
        await loadCourseWorkspace(selectedCourseId);
      }
    } catch (err: any) {
      showToast(err.message || "Failed to cancel session.", "error");
    } finally {
      setIsDeletingSession(false);
    }
  };

  // Open Edit Assignment modal without affecting student submissions or grades
  const handleOpenEditAssignment = (a: any) => {
    setModalAlert(null);
    setEditingAssignmentId(String(a.id));
    setAssignmentFiles([]);
    setRemoveAttachmentIds([]);
    setExistingAssignmentAttachments(Array.isArray(a.attachments) ? a.attachments : []);
    setNewAssignmentData({
      courseId: String(a.courseId || selectedCourseId || courses[0]?.id || ""),
      title: a.title || "",
      description: a.description || "",
      startDate: a.startDate || "",
      dueDate: a.dueDate || "",
      maxPoints: Number(a.maxPoints) || 100,
      submissionType: a.submissionType || "File",
      status: a.status || "Published"
    });
    setShowCreateAssignmentModal(true);
  };

  // Create or Update assignment handler (supports multiple attachments via FormData)
  const handleCreateAssignment = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalAlert(null);
    const targetCourseId = newAssignmentData.courseId || selectedCourseId || courses[0]?.id || "";
    if (!targetCourseId || !newAssignmentData.title.trim() || !newAssignmentData.dueDate) {
      const msg = "Please fill in all required assignment fields (Course, Title, and Due Date).";
      setModalAlert({ text: msg, type: "error" });
      showToast(msg, "error");
      return;
    }

    setIsSavingAssignment(true);
    try {
      const formData = new FormData();
      formData.append("title", newAssignmentData.title.trim());
      formData.append("description", newAssignmentData.description.trim());
      if (newAssignmentData.startDate) formData.append("startDate", newAssignmentData.startDate);
      formData.append("dueDate", newAssignmentData.dueDate);
      formData.append("maxPoints", String(newAssignmentData.maxPoints || 100));
      formData.append("submissionType", newAssignmentData.submissionType || "File");
      formData.append("status", newAssignmentData.status || "Published");
      for (const file of assignmentFiles) {
        formData.append("attachments", file);
      }
      if (editingAssignmentId && removeAttachmentIds.length > 0) {
        formData.append("removeAttachmentIds", JSON.stringify(removeAttachmentIds));
      }

      const res = editingAssignmentId
        ? await teacherApi.updateAssignment(editingAssignmentId, formData)
        : await teacherApi.createAssignment(targetCourseId, formData);

      if (res.success) {
        setShowCreateAssignmentModal(false);
        setEditingAssignmentId(null);
        setAssignmentFiles([]);
        setExistingAssignmentAttachments([]);
        setRemoveAttachmentIds([]);
        setModalAlert(null);
        setNewAssignmentData({
          courseId: selectedCourseId || courses[0]?.id || "",
          title: "",
          description: "",
          startDate: "",
          dueDate: "",
          maxPoints: 100,
          submissionType: "File",
          status: "Published"
        });
        showToast(
          editingAssignmentId
            ? "Assignment updated successfully (student submissions preserved)."
            : "Assignment published successfully.",
          "success"
        );
        await Promise.all([
          loadTeacherData(),
          selectedCourseId ? loadCourseWorkspace(selectedCourseId) : Promise.resolve()
        ]);
      }
    } catch (err: any) {
      const errMsg = err.message || "Failed to save assignment.";
      setModalAlert({ text: errMsg, type: "error" });
      showToast(errMsg, "error");
    } finally {
      setIsSavingAssignment(false);
    }
  };

  // Grade submission handler
  const handleSaveGrade = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!gradingSubmission) return;
    setModalAlert(null);

    try {
      await teacherApi.gradeSubmission(
        gradingSubmission.submissionId,
        gradingSubmission.grade,
        gradingSubmission.feedback
      );

      setAssignments((prev) =>
        prev.map((a) => {
          if (!a.submissions) return a;
          const updatedSubs = a.submissions.map((sub) => {
            if (sub.id === gradingSubmission.submissionId) {
              return {
                ...sub,
                grade: gradingSubmission.grade,
                feedback: gradingSubmission.feedback
              };
            }
            return sub;
          });
          return { ...a, submissions: updatedSubs };
        })
      );

      setGradingSubmission(null);
      setModalAlert(null);
      showToast("Grade and feedback recorded.", "success");
    } catch (err: any) {
      const errMsg = err.message || "Failed to save grade.";
      setModalAlert({ text: errMsg, type: "error" });
      showToast(errMsg, "error");
    }
  };

  // =========================================================================
  // Settings Handlers (matching Student Dashboard architecture exactly)
  // =========================================================================

  // Handle Account Form Save
  const handleSaveAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    const errors: Record<string, string> = {};
    if (!firstName.trim()) errors.firstName = "First name is required.";
    if (!lastName.trim()) errors.lastName = "Last name is required.";
    if (!emailAddress.trim() || !emailAddress.includes("@")) errors.email = "Valid email is required.";
    if (!phoneNumber.trim()) errors.phoneNumber = "Phone number is required.";

    if (Object.keys(errors).length > 0) {
      setAccountSubmittedErrors(errors);
      showToast("Please fix the validation errors.", "error");
      return;
    }
    setAccountSubmittedErrors({});
    setIsSavingAccount(true);

    try {
      const fullName = `${firstName.trim()} ${lastName.trim()}`.trim();
      const res = await teacherApi.updateProfile({
        name: fullName,
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        username: username.trim(),
        email: emailAddress.trim(),
        phone: phoneNumber.trim()
      });

      if (res.success) {
        showToast("Account settings saved successfully!", "success");
        setProfile((prev: any) => ({
          ...prev,
          name: fullName,
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          username: username.trim(),
          email: emailAddress.trim(),
          phone: phoneNumber.trim()
        }));
      } else {
        showToast((res as any).error?.message || "Failed to save account settings.", "error");
      }
    } catch (err: any) {
      showToast(err.message || "Failed to save account settings.", "error");
    } finally {
      setIsSavingAccount(false);
    }
  };

  // Handle Avatar Image Upload
  const handleUploadAvatarFile = async (file: File) => {
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setPhotoError("Image size must be less than 2 MB.");
      return;
    }
    setPhotoError(null);
    setIsPhotoUploading(true);
    setPhotoUploadProgress(25);

    try {
      const formData = new FormData();
      formData.append("avatar", file);
      setPhotoUploadProgress(65);
      const res = await teacherApi.uploadAvatar(formData);
      setPhotoUploadProgress(100);

      if (res.success && res.data?.avatarUrl) {
        const url = res.data.avatarUrl;
        setDraftProfilePic(url);
        setProfile((prev: any) => ({ ...prev, avatarUrl: url }));
        showToast("Profile photo uploaded successfully!", "success");
      } else {
        setPhotoError("Failed to upload profile photo.");
      }
    } catch (err: any) {
      setPhotoError(err.message || "Upload failed.");
    } finally {
      setIsPhotoUploading(false);
    }
  };

  // Handle Avatar Removal
  const handleRemoveAvatar = async () => {
    try {
      await teacherApi.removeAvatar();
      setDraftProfilePic("");
      setProfile((prev: any) => ({ ...prev, avatarUrl: "" }));
      showToast("Profile photo removed.", "info");
    } catch (err: any) {
      showToast(err.message || "Failed to remove avatar.", "error");
    }
  };

  // Handle Public Profile Details Save (Bio, Specialization, Department)
  const handleSaveProfileMetadata = async () => {
    setIsSavingProfileTab(true);
    try {
      const res = await teacherApi.updateProfile({
        bio: draftBio.trim(),
        specialization: specialization.trim(),
        department: department.trim()
      });

      if (res.success) {
        setProfile((prev: any) => ({
          ...prev,
          bio: draftBio.trim(),
          specialization: specialization.trim(),
          department: department.trim()
        }));
        showToast("Public profile updated successfully!", "success");
      } else {
        showToast("Failed to update public profile.", "error");
      }
    } catch (err: any) {
      showToast(err.message || "Failed to update public profile.", "error");
    } finally {
      setIsSavingProfileTab(false);
    }
  };

  // Handle Password / Credential Change
  const handleSavePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isGoogleAccount) {
      showToast("Google Workspace managed accounts use Google SSO.", "info");
      return;
    }
    if (!secCurrentPassword) {
      showToast("Current password is required.", "error");
      return;
    }
    if (secNewPassword.length < 6) {
      showToast("New password must be at least 6 characters.", "error");
      return;
    }
    if (secNewPassword !== secConfirmPassword) {
      showToast("New password confirmation does not match.", "error");
      return;
    }

    setIsSavingSecurity(true);
    try {
      const res = await teacherApi.changePassword(secCurrentPassword, secNewPassword);
      if (res.success) {
        showToast("Password updated successfully!", "success");
        setSecCurrentPassword("");
        setSecNewPassword("");
        setSecConfirmPassword("");
      } else {
        showToast((res as any).error?.message || "Failed to update password.", "error");
      }
    } catch (err: any) {
      showToast(err.message || "Failed to update password.", "error");
    } finally {
      setIsSavingSecurity(false);
    }
  };

  // Teacher display identity
  const teacherDisplayName = (profile?.name && profile.name.trim().length > 0) ? profile.name.trim() : "Instructor";
  const teacherAvatarInitial = teacherDisplayName.charAt(0).toUpperCase();

  // Sidebar navigation menu items (clean navigation without numeric clutter badges)
  const sidebarItems = [
    { id: "overview", label: "Overview", icon: LayoutDashboard },
    { id: "courses", label: "My Courses", icon: BookOpen },
    { id: "students", label: "Students", icon: Users },
    { id: "sessions", label: "Live Sessions", icon: Calendar },
    { id: "assignments", label: "Assignments", icon: FileText },
    { id: "discussions", label: "Support Tickets", icon: Ticket },
    { id: "messages", label: "Messages & Inbox", icon: Mail },
    { id: "resources", label: "Resources", icon: FolderOpen },
    { id: "settings", label: "Settings", icon: Settings },
  ] as const;

  const getTicketStatusBadge = (status: string) => {
    switch (status) {
      case "Open":
        return "bg-emerald-500/15 text-emerald-300 border-emerald-500/30";
      case "Waiting for Admin":
        return "bg-violet-500/15 text-violet-300 border-violet-500/30";
      case "Waiting for Teacher":
        return "bg-indigo-500/15 text-indigo-300 border-indigo-500/30";
      case "Waiting for Student":
        return "bg-amber-500/15 text-amber-300 border-amber-500/30";
      case "Resolved":
        return "bg-sky-500/15 text-sky-300 border-sky-500/30";
      case "Closed":
        return "bg-white/5 text-white/45 border-white/10";
      default:
        return "bg-white/5 text-white/60 border-white/10";
    }
  };

  const getTicketPriorityBadge = (priority: string) => {
    switch (priority) {
      case "Urgent":
        return "bg-rose-500/15 text-rose-300 border-rose-500/30";
      case "High":
        return "bg-amber-500/15 text-amber-300 border-amber-500/30";
      case "Low":
        return "bg-white/5 text-white/50 border-white/10";
      default:
        return "bg-indigo-500/10 text-indigo-300 border-indigo-500/20";
    }
  };

  // Strictly Separated Support Tickets Panel (Aligned with Admin Support Tickets visual design)
  // mode === "global" -> ONLY Teacher-to-Admin global support tickets (ticketType === "teacher_support")
  // mode === "course" -> ONLY Course-specific student tickets (ticketType === "student_course")
  const renderTeacherTicketsPanel = (
    mode: "global" | "course",
    ticketsSource: any[],
    scopedCourseTitle?: string
  ) => {
    const isGlobal = mode === "global";

    // Strict defensive separation guard: never mix global support tickets with course student tickets
    const strictlyScopedTickets = (ticketsSource || []).filter((t) => {
      const tType = t.ticketType || "student_course";
      return isGlobal ? tType === "teacher_support" : tType === "student_course";
    });

    const searchValue = isGlobal ? globalTicketSearchQuery : courseTicketSearchQuery;
    const statusValue = isGlobal ? globalTicketStatusFilter : courseTicketStatusFilter;
    const activeDetailRaw = isGlobal ? selectedGlobalTicketDetail : selectedCourseTicketDetail;
    const activeDetail =
      activeDetailRaw && strictlyScopedTickets.some((t) => String(t.id) === String(activeDetailRaw.id))
        ? activeDetailRaw
        : null;

    const filteredTickets = strictlyScopedTickets.filter((t) => {
      if (statusValue !== "all" && t.status !== statusValue) return false;
      if (isGlobal && globalTicketPriorityFilter !== "all" && (t.priority || "Normal") !== globalTicketPriorityFilter) {
        return false;
      }
      if (isGlobal && globalTicketCategoryFilter !== "all" && (t.category || "General Support") !== globalTicketCategoryFilter) {
        return false;
      }
      const q = searchValue.trim().toLowerCase();
      if (q) {
        const hit =
          String(t.subject || "").toLowerCase().includes(q) ||
          String(t.ticketNumber || "").toLowerCase().includes(q) ||
          String(t.studentName || "").toLowerCase().includes(q) ||
          String(t.category || "").toLowerCase().includes(q) ||
          String(t.courseTitle || "").toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });

    const clearSelectedDetail = () => {
      if (isGlobal) {
        setSelectedGlobalTicketId(null);
        setSelectedGlobalTicketDetail(null);
      } else {
        setSelectedCourseTicketId(null);
        setSelectedCourseTicketDetail(null);
      }
      setTicketReplyMessage("");
      setTicketReplyFile(null);
    };

    return (
      <div className="space-y-4 text-left">
        {/* Section Heading */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h4 className="text-base font-extrabold text-white flex items-center gap-2">
              <Ticket size={16} className="text-indigo-400" />
              <span>
                {isGlobal
                  ? "Support Tickets"
                  : `Course Support Tickets — ${scopedCourseTitle || "Course"}`}
              </span>
            </h4>
            <p className="text-xs text-white/45 mt-0.5">
              {isGlobal
                ? "Submit and track your private administrative support tickets directly with Academy Support."
                : "Private support tickets submitted by enrolled students for this course."}
            </p>
          </div>
          <span className="text-[11px] font-mono text-white/45 self-start sm:self-center">
            {filteredTickets.length} of {strictlyScopedTickets.length} ticket(s)
          </span>
        </div>

        {/* Clean Horizontal Desktop Toolbar (Aligned with Admin InboxTab Tickets Filter Bar) */}
        <div className="bg-[#090a10] border border-white/[0.06] rounded-2xl p-4">
          <div className="flex flex-col xl:flex-row xl:items-center gap-3">
            {/* Search Input — generous width on desktop */}
            <div className="relative flex-1 min-w-0">
              <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-white/35 pointer-events-none" />
              <input
                type="text"
                dir="auto"
                value={searchValue}
                onChange={(e) =>
                  isGlobal
                    ? setGlobalTicketSearchQuery(e.target.value)
                    : setCourseTicketSearchQuery(e.target.value)
                }
                placeholder={
                  isGlobal
                    ? "Search ticket #, subject, category..."
                    : "Search ticket #, subject, student..."
                }
                className="w-full h-10 bg-white/[0.03] border border-white/10 rounded-xl pl-10 pr-3.5 text-xs text-white placeholder-white/30 focus:outline-none focus:border-indigo-500/60 transition-colors"
              />
            </div>

            {/* Filters & Primary CTA */}
            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <select
                value={statusValue}
                onChange={(e) =>
                  isGlobal
                    ? setGlobalTicketStatusFilter(e.target.value)
                    : setCourseTicketStatusFilter(e.target.value)
                }
                className="h-10 bg-[#0d0e17] border border-white/10 rounded-xl px-3 text-xs text-white focus:outline-none focus:border-indigo-500/60"
              >
                <option value="all" className="bg-[#0d0e17]">All Statuses</option>
                <option value="Open" className="bg-[#0d0e17]">Open</option>
                {isGlobal ? (
                  <>
                    <option value="Waiting for Admin" className="bg-[#0d0e17]">Waiting for Admin</option>
                    <option value="Waiting for Teacher" className="bg-[#0d0e17]">Waiting for Teacher</option>
                  </>
                ) : (
                  <>
                    <option value="Waiting for Teacher" className="bg-[#0d0e17]">Waiting for Teacher</option>
                    <option value="Waiting for Student" className="bg-[#0d0e17]">Waiting for Student</option>
                  </>
                )}
                <option value="Resolved" className="bg-[#0d0e17]">Resolved</option>
                <option value="Closed" className="bg-[#0d0e17]">Closed</option>
              </select>

              {isGlobal && (
                <>
                  <select
                    value={globalTicketPriorityFilter}
                    onChange={(e) => setGlobalTicketPriorityFilter(e.target.value)}
                    className="h-10 bg-[#0d0e17] border border-white/10 rounded-xl px-3 text-xs text-white focus:outline-none focus:border-indigo-500/60"
                  >
                    <option value="all" className="bg-[#0d0e17]">All Priorities</option>
                    <option value="Low" className="bg-[#0d0e17]">Low</option>
                    <option value="Normal" className="bg-[#0d0e17]">Normal</option>
                    <option value="High" className="bg-[#0d0e17]">High</option>
                    <option value="Urgent" className="bg-[#0d0e17]">Urgent</option>
                  </select>

                  <select
                    value={globalTicketCategoryFilter}
                    onChange={(e) => setGlobalTicketCategoryFilter(e.target.value)}
                    className="h-10 bg-[#0d0e17] border border-white/10 rounded-xl px-3 text-xs text-white focus:outline-none focus:border-indigo-500/60"
                  >
                    <option value="all" className="bg-[#0d0e17]">All Categories</option>
                    <option value="General Support" className="bg-[#0d0e17]">General Support</option>
                    <option value="Technical Issue" className="bg-[#0d0e17]">Technical Issue</option>
                    <option value="Course Approval" className="bg-[#0d0e17]">Course Approval</option>
                    <option value="Scheduling" className="bg-[#0d0e17]">Scheduling &amp; Sessions</option>
                    <option value="Student Issue" className="bg-[#0d0e17]">Student / Enrollment Issue</option>
                    <option value="Account / Billing" className="bg-[#0d0e17]">Account &amp; Payout</option>
                  </select>

                  <button
                    type="button"
                    onClick={() => handleOpenCreateTicketModal()}
                    className="h-10 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold flex items-center gap-1.5 shadow-md shadow-indigo-600/20 cursor-pointer shrink-0 transition-colors"
                  >
                    <Plus size={14} />
                    <span>Create Support Ticket</span>
                  </button>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Ticket Detail View OR Ticket Cards List (Matched with Admin InboxTab Tickets Design) */}
        {isLoadingTicketDetail ? (
          <div className="p-12 text-center bg-[#090a10] border border-white/[0.06] rounded-3xl text-xs font-mono text-white/45">
            Loading private ticket conversation...
          </div>
        ) : activeDetail ? (
          <div className="bg-[#090a10] border border-white/[0.07] rounded-3xl p-5 sm:p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-4 border-b border-white/[0.06]">
              <div className="space-y-1.5 min-w-0">
                <button
                  type="button"
                  onClick={clearSelectedDetail}
                  className="inline-flex items-center gap-1.5 text-xs text-indigo-400 hover:text-indigo-300 font-semibold cursor-pointer mb-1"
                >
                  <ArrowLeft size={13} />
                  <span>{isGlobal ? "Back to Support Tickets" : "Back to Course Tickets"}</span>
                </button>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-[11px] font-bold text-indigo-300">{activeDetail.ticketNumber}</span>
                  <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${getTicketStatusBadge(activeDetail.status)}`}>
                    {activeDetail.status}
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-white/5 text-white/70 border border-white/10">
                    {isGlobal ? "Teacher Support Ticket" : "Student Course Ticket"}
                  </span>
                  {activeDetail.priority && (
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${getTicketPriorityBadge(activeDetail.priority)}`}>
                      {activeDetail.priority}
                    </span>
                  )}
                </div>
                <h3 dir="auto" className="text-base font-black text-white">{activeDetail.subject}</h3>
                <p className="text-xs text-white/45">
                  {isGlobal ? (
                    <>
                      To <strong className="text-white/80">Academy Administration</strong>
                      {activeDetail.category ? ` • ${activeDetail.category}` : ""}
                      {activeDetail.courseTitle && activeDetail.courseTitle !== "Academy Support" ? ` • Ref: ${activeDetail.courseTitle}` : ""}
                    </>
                  ) : (
                    <>
                      From <strong className="text-white/80">{activeDetail.studentName || "Student"}</strong>
                      {activeDetail.studentEmail ? ` (${activeDetail.studentEmail})` : ""} &bull; {activeDetail.courseTitle || scopedCourseTitle}
                    </>
                  )}
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <select
                  value={activeDetail.status || "Open"}
                  disabled={isUpdatingTicketStatus}
                  onChange={(e) =>
                    handleChangeTicketStatus(
                      String(activeDetail.id),
                      e.target.value as any,
                      mode
                    )
                  }
                  className="bg-[#0d0e17] border border-white/15 rounded-xl px-3 py-2 text-xs text-white font-semibold focus:outline-none focus:border-indigo-500"
                >
                  <option value="Open" className="bg-[#0d0e17]">Open</option>
                  {isGlobal ? (
                    <>
                      <option value="Waiting for Admin" className="bg-[#0d0e17]">Waiting for Admin</option>
                      <option value="Waiting for Teacher" className="bg-[#0d0e17]">Waiting for Teacher</option>
                    </>
                  ) : (
                    <>
                      <option value="Waiting for Teacher" className="bg-[#0d0e17]">Waiting for Teacher</option>
                      <option value="Waiting for Student" className="bg-[#0d0e17]">Waiting for Student</option>
                    </>
                  )}
                  <option value="Resolved" className="bg-[#0d0e17]">Resolved</option>
                  <option value="Closed" className="bg-[#0d0e17]">Closed</option>
                </select>
              </div>
            </div>

            {/* Conversation Messages (Matched with Admin InboxTab Thread Styling) */}
            <div className="space-y-3 max-h-[420px] overflow-y-auto pr-1">
              {(activeDetail.messages || []).map((msg: any) => {
                const isSelfTeacher = msg.senderRole === "Teacher";
                const attachUrl = msg.attachmentUrl || msg.attachment?.url || null;
                const attachName = msg.attachmentName || msg.attachment?.fileName || "Download Attachment";
                const attachSize = msg.attachmentSize || msg.attachment?.fileSize || null;
                return (
                  <div
                    key={msg.id}
                    className={`p-4 rounded-2xl border ${
                      isSelfTeacher
                        ? "bg-indigo-500/[0.07] border-indigo-500/20 ml-6"
                        : "bg-white/[0.02] border-white/[0.06] mr-6"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-white">{msg.senderName}</span>
                        <span className="px-2 py-0.5 rounded-md text-[9px] font-mono uppercase bg-white/5 text-white/55">
                          {msg.senderRole}
                        </span>
                      </div>
                      <span className="text-[10px] font-mono text-white/35">
                        {msg.createdAt ? new Date(msg.createdAt).toLocaleString() : ""}
                      </span>
                    </div>
                    <p dir="auto" className="text-xs text-white/80 whitespace-pre-wrap leading-relaxed">
                      {msg.message}
                    </p>
                    {attachUrl && (
                      <div className="mt-2.5 pt-2 border-t border-white/[0.05]">
                        <button
                          type="button"
                          onClick={() => handleDownloadProtected(attachUrl, attachName)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 text-indigo-300 text-[11px] font-semibold cursor-pointer"
                        >
                          <Download size={12} />
                          <span dir="auto">{attachName}</span>
                          {attachSize && <span className="text-white/40 font-mono text-[10px]">({attachSize})</span>}
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Reply Composer */}
            {activeDetail.status === "Closed" ? (
              <div className="p-3.5 rounded-2xl bg-white/[0.02] border border-white/10 text-xs text-white/50">
                This ticket is closed. Change status above to reopen and reply.
              </div>
            ) : (
              <form onSubmit={(e) => handleSendTicketReply(e, mode)} className="space-y-3 pt-3 border-t border-white/[0.06]">
                <textarea
                  rows={3}
                  dir="auto"
                  required
                  value={ticketReplyMessage}
                  onChange={(e) => setTicketReplyMessage(e.target.value)}
                  placeholder={
                    isGlobal
                      ? "Write a follow-up message to Academy Administration..."
                      : "Write your private reply to the student..."
                  }
                  className="w-full bg-[#050508] border border-white/10 rounded-2xl p-3.5 text-xs text-white placeholder-white/30 focus:outline-none focus:border-indigo-500/60 resize-none"
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.03] hover:bg-white/[0.06] border border-white/10 text-xs text-white/70 cursor-pointer">
                      <Paperclip size={13} />
                      <span dir="auto" className="truncate max-w-[220px]">
                        {ticketReplyFile ? ticketReplyFile.name : "Attach File (Optional)"}
                      </span>
                      <input
                        type="file"
                        className="hidden"
                        onChange={(e) => setTicketReplyFile(e.target.files?.[0] || null)}
                      />
                    </label>
                    {ticketReplyFile && (
                      <button
                        type="button"
                        onClick={() => setTicketReplyFile(null)}
                        className="text-[11px] text-rose-400 hover:text-rose-300 cursor-pointer"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                  <button
                    type="submit"
                    disabled={isSendingTicketReply || !ticketReplyMessage.trim()}
                    className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Send size={13} />
                    <span>{isSendingTicketReply ? "Sending..." : "Send Reply"}</span>
                  </button>
                </div>
              </form>
            )}
          </div>
        ) : filteredTickets.length === 0 ? (
          <div className="p-12 text-center bg-[#090a10] border border-dashed border-white/10 rounded-3xl space-y-3">
            <Ticket size={28} className="mx-auto text-white/25" />
            <p className="text-xs text-white/45">
              {isGlobal
                ? "No administrative support tickets match the current filter."
                : "No student support tickets have been submitted for this course yet."}
            </p>
            {isGlobal && (
              <button
                type="button"
                onClick={() => handleOpenCreateTicketModal()}
                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus size={13} />
                <span>Create Support Ticket</span>
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            {filteredTickets.map((t: any) => (
              <div
                key={t.id}
                onClick={() => loadTicketDetail(String(t.id), mode)}
                className="p-4 sm:p-5 rounded-2xl bg-[#090a10] border border-white/[0.06] hover:border-indigo-500/35 transition-all cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-[10px] font-bold text-indigo-400">
                      {t.ticketNumber || `TKT-${t.id}`}
                    </span>
                    <span className={`px-2 py-0.5 rounded-full text-[9px] font-bold border ${getTicketStatusBadge(t.status)}`}>
                      {t.status || "Open"}
                    </span>
                    {isGlobal ? (
                      <span className="px-2 py-0.5 rounded-full text-[9px] font-bold border bg-violet-500/15 text-violet-300 border-violet-500/30">
                        {t.category || "General Support"}
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-full text-[9px] font-bold border bg-cyan-500/15 text-cyan-300 border-cyan-500/30">
                        Student Course Ticket
                      </span>
                    )}
                    {t.priority && (
                      <span className={`px-2 py-0.5 rounded-full text-[9px] font-bold border ${getTicketPriorityBadge(t.priority)}`}>
                        {t.priority}
                      </span>
                    )}
                  </div>
                  <h5 dir="auto" className="text-sm font-bold text-white truncate">{t.subject}</h5>
                  <p className="text-[11px] text-white/45 truncate">
                    {isGlobal ? (
                      <>
                        Academy Support
                        {t.courseTitle && t.courseTitle !== "Academy Support" ? ` • ${t.courseTitle}` : ""}
                      </>
                    ) : (
                      <>
                        Student: <strong className="text-white/75">{t.studentName || "Enrolled Student"}</strong>
                        {t.courseTitle ? ` • ${t.courseTitle}` : ""}
                      </>
                    )}
                  </p>
                </div>

                <div className="flex sm:flex-col items-center sm:items-end justify-between gap-1.5 shrink-0 text-[10px] font-mono text-white/40">
                  <span>{(t.messages?.length ?? t.messageCount ?? 1)} message(s)</span>
                  <span>
                    {t.lastMessageAt || t.createdAt
                      ? new Date(t.lastMessageAt || t.createdAt).toLocaleDateString()
                      : ""}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  // Filtered students by search
  const filteredStudents = students.filter((s) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      (s.name && s.name.toLowerCase().includes(q)) ||
      (s.email && s.email.toLowerCase().includes(q)) ||
      (s.courseTitle && s.courseTitle.toLowerCase().includes(q))
    );
  });

  // Current formatted date matching student dashboard topbar
  const formattedDate = new Date().toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric"
  });

  return (
    <div className={`min-h-screen w-full bg-[#030304] text-white flex relative overflow-hidden font-sans ${draftTheme === "light" ? "theme-light text-slate-900" : ""}`}>
      {/* Background Glowing Ambient Backdrops - identical to Student Dashboard */}
      <div className="absolute top-1/4 right-1/4 w-[500px] h-[300px] pointer-events-none blur-[150px] bg-gradient-to-tr from-indigo-500/[0.02] to-cyan-500/[0.02] rounded-full z-0" />
      <div className="absolute bottom-1/4 left-1/3 w-[400px] h-[300px] pointer-events-none blur-[150px] bg-gradient-to-tr from-[#10b981]/[0.02] to-emerald-600/[0.015] rounded-full z-0" />

      {/* Toast Alert Notification */}
      <AnimatePresence>
        {toastMsg && (
          <motion.div
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            className={`fixed top-5 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-2xl border text-xs font-bold shadow-2xl flex items-center gap-2 ${
              toastMsg.type === "success"
                ? "bg-emerald-500/15 border-emerald-500/30 text-emerald-400"
                : toastMsg.type === "info"
                ? "bg-indigo-500/15 border-indigo-500/30 text-indigo-400"
                : "bg-red-500/15 border-red-500/30 text-red-400"
            }`}
          >
            {toastMsg.type === "success" ? <CheckCircle2 size={15} /> : <AlertCircle size={15} />}
            <span>{toastMsg.text}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 1. DESKTOP SIDEBAR NAVIGATION PANEL (100% matched with Student Dashboard) */}
      <aside className="hidden md:flex flex-col w-64 bg-[#060609]/95 backdrop-blur-md border-r border-white/[0.05] h-screen sticky top-0 shrink-0 z-20 p-5 justify-between">
        <div className="space-y-6">
          {/* Instructor Profile Details Header at top of sidebar */}
          <div className="flex items-center justify-between p-2 rounded-2xl bg-white/[0.02] border border-white/[0.05] hover:border-white/10 transition-all duration-300">
            <div className="flex items-center gap-3">
              <button 
                onClick={() => setActiveTab("settings")}
                className="relative group focus:outline-none cursor-pointer"
                title="Profile & Settings"
              >
                <div className="h-11 w-11 rounded-full bg-gradient-to-tr from-indigo-500 via-cyan-400 to-emerald-400 p-[1.5px] flex items-center justify-center shadow-md transition-transform duration-300 group-hover:scale-105">
                  <div className="h-full w-full rounded-full bg-[#0d0d12] flex items-center justify-center overflow-hidden">
                    {draftProfilePic || profile?.avatarUrl ? (
                      <img src={draftProfilePic || profile?.avatarUrl} alt={teacherDisplayName} className="h-full w-full object-cover" />
                    ) : (
                      <span className="text-xs font-bold text-white">{teacherAvatarInitial}</span>
                    )}
                  </div>
                </div>
                <span className="absolute bottom-0 right-0 h-3 w-3 rounded-full bg-emerald-500 border border-[#060609] shadow-sm animate-pulse" />
              </button>
              
              <div className="flex flex-col text-left">
                <span className="font-sans text-xs font-semibold text-white/90 leading-tight block truncate max-w-[110px]" title={teacherDisplayName}>
                  {teacherDisplayName}
                </span>
                <span className="font-sans text-[9px] text-emerald-400 font-bold tracking-wider uppercase leading-none mt-1">
                  Instructor
                </span>
              </div>
            </div>
            
            {/* Quick logout trigger icon */}
            <button 
              onClick={onLogout}
              className="p-2 rounded-xl text-white/40 hover:text-red-400 hover:bg-white/[0.04] transition-all border border-transparent hover:border-white/[0.05] cursor-pointer"
              title="Logout Account"
            >
              <LogOut size={14} />
            </button>
          </div>

          {/* Navigation Items */}
          <div className="space-y-1">
            <span className="px-2 text-[9px] font-bold text-white/30 tracking-widest uppercase block mb-3">PORTAL MENU</span>
            
            {sidebarItems.map((item) => {
              const isActive = activeTab === item.id;
              const IconComp = item.icon;
              return (
                <button
                  key={item.id}
                  onClick={() => setActiveTab(item.id as any)}
                  className={`flex items-center gap-3 w-full px-3.5 py-3 rounded-xl font-sans text-xs font-semibold relative transition-all duration-300 cursor-pointer ${
                    isActive 
                      ? "text-white bg-white/[0.04] border border-white/[0.05] shadow-[0_4px_12px_rgba(0,0,0,0.4)]" 
                      : "text-white/60 hover:text-white hover:bg-white/[0.02]"
                  }`}
                >
                  {isActive && (
                    <motion.div
                      layoutId="active-teacher-sidebar-pill"
                      className="absolute left-0 top-1/4 bottom-1/4 w-[3px] bg-gradient-to-b from-indigo-500 to-emerald-400 rounded-r-md"
                      transition={{ type: "spring", stiffness: 300, damping: 30 }}
                    />
                  )}
                  <IconComp size={15} className={`${isActive ? "text-indigo-400" : "opacity-70"}`} />
                  <span className="flex-1 text-left">{item.label}</span>
                </button>
              );
            })}
          </div>

          {/* Quick Go-Home shortcut at bottom of list */}
          <div className="pt-2 border-t border-white/[0.03]">
            <button 
              onClick={onGoHome}
              className="flex items-center gap-3 w-full px-3.5 py-2.5 rounded-xl font-sans text-xs font-semibold text-white/40 hover:text-white/80 hover:bg-white/[0.02] transition-all cursor-pointer"
            >
              <ArrowLeft size={13} className="opacity-70" />
              <span>Back to Landing</span>
            </button>
          </div>
        </div>

        {/* BOTTOM SIDEBAR AREA - Branding Card identical to Student Panel */}
        <div className="space-y-4">
          <div className="p-4 rounded-2xl border border-white/[0.05] bg-gradient-to-b from-white/[0.02] to-transparent text-left relative overflow-hidden select-none">
            <div className="absolute top-0 right-0 h-10 w-10 pointer-events-none blur-xl bg-indigo-500/20 rounded-full" />
            <span className="font-sans text-xs font-black text-white block mb-1 uppercase tracking-wider">ROOZZERO</span>
            <p className="font-sans text-[10px] text-white/35 leading-relaxed font-normal">
              Premium client academic environment. Optimized layout.
            </p>
          </div>
        </div>
      </aside>

      {/* 2. MOBILE DRAWER (Exact matching style) */}
      <AnimatePresence>
        {isMobileMenuOpen && (
          <div className="fixed inset-0 z-40 md:hidden">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsMobileMenuOpen(false)}
              className="absolute inset-0 bg-black/80 backdrop-blur-sm"
            />
            <motion.div 
              initial={{ x: "-100%" }}
              animate={{ x: 0 }}
              exit={{ x: "-100%" }}
              transition={{ type: "spring", bounce: 0.1, duration: 0.4 }}
              className="absolute left-0 top-0 bottom-0 w-72 bg-[#060609] border-r border-white/10 p-5 flex flex-col justify-between"
            >
              <div className="space-y-6">
                <div className="flex items-center justify-between">
                  <span className="font-sans text-[10px] font-black tracking-widest text-white/40 uppercase">NAVIGATION</span>
                  <button 
                    onClick={() => setIsMobileMenuOpen(false)}
                    className="p-1 rounded-lg border border-white/10 bg-white/[0.02] text-white/60 hover:text-white"
                  >
                    <X size={15} />
                  </button>
                </div>

                <div className="flex items-center justify-between p-2.5 rounded-2xl bg-white/[0.02] border border-white/[0.05]">
                  <div className="flex items-center gap-3">
                    <div className="h-10 w-10 rounded-full bg-gradient-to-tr from-indigo-500 via-cyan-400 to-emerald-400 p-[1.5px] flex items-center justify-center">
                      <div className="h-full w-full rounded-full bg-[#0d0d12] flex items-center justify-center overflow-hidden">
                        {draftProfilePic || profile?.avatarUrl ? (
                          <img src={draftProfilePic || profile?.avatarUrl} alt={teacherDisplayName} className="h-full w-full object-cover" />
                        ) : (
                          <span className="text-xs font-bold text-white">{teacherAvatarInitial}</span>
                        )}
                      </div>
                    </div>
                    <div className="flex flex-col text-left">
                      <span className="font-sans text-xs font-bold text-white leading-tight block truncate max-w-[120px]">{teacherDisplayName}</span>
                      <span className="font-sans text-[9px] text-emerald-400 font-bold tracking-wider uppercase leading-none mt-0.5">Instructor</span>
                    </div>
                  </div>
                  <button 
                    onClick={() => {
                      setIsMobileMenuOpen(false);
                      onLogout();
                    }}
                    className="p-2 rounded-xl text-white/40 hover:text-red-400 hover:bg-white/[0.04] transition-all"
                  >
                    <LogOut size={14} />
                  </button>
                </div>

                <div className="space-y-1">
                  {sidebarItems.map((item) => {
                    const isActive = activeTab === item.id;
                    const IconComp = item.icon;
                    return (
                      <button
                        key={item.id}
                        onClick={() => {
                          setActiveTab(item.id as any);
                          setIsMobileMenuOpen(false);
                        }}
                        className={`flex items-center gap-3 w-full px-3.5 py-2.5 rounded-xl font-sans text-xs font-semibold ${
                          isActive ? "text-white bg-white/[0.08]" : "text-white/60 hover:text-white"
                        }`}
                      >
                        <IconComp size={15} className={`${isActive ? "text-indigo-400" : "opacity-70"}`} />
                        <span className="flex-1 text-left">{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="pt-2 border-t border-white/[0.03]">
                <button 
                  onClick={() => {
                    setIsMobileMenuOpen(false);
                    onGoHome();
                  }}
                  className="flex items-center gap-3 w-full px-3.5 py-2.5 rounded-xl font-sans text-xs font-semibold text-white/40 hover:text-white/80 hover:bg-white/[0.02] transition-all"
                >
                  <ArrowLeft size={13} className="opacity-70" />
                  <span>Back to Landing</span>
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* 3. MAIN PRIMARY CONTENT VIEWPORT */}
      <main className="flex-1 min-h-screen overflow-y-auto pb-16 relative z-10 flex flex-col">
        {/* TOPBAR HEADER - Matched identically with Student Dashboard */}
        <header className="sticky top-0 z-30 w-full border-b border-white/[0.05] bg-[#060609]/90 backdrop-blur-md px-6 py-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setIsMobileMenuOpen(true)}
              className="md:hidden p-2 rounded-xl border border-white/10 bg-white/[0.02] text-white/60 hover:text-white hover:bg-white/[0.04] transition-all shrink-0"
              title="Open Navigation Menu"
            >
              <Menu size={16} />
            </button>
            <div className="flex flex-col text-left">
              <span className="font-sans text-[11px] font-normal text-white/40 tracking-wider uppercase font-mono leading-none">
                {formattedDate}
              </span>
              <h1 className="font-sans text-base sm:text-lg font-extrabold text-white tracking-tight leading-none mt-1">
                Hello, {teacherDisplayName.split(" ")[0]}
              </h1>
            </div>
          </div>

          {/* Search container */}
          <div className="flex-1 max-w-md relative mx-1 sm:mx-3">
            <div className="relative group">
              <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-white/30 group-focus-within:text-indigo-400 transition-colors" />
              <input
                type="text"
                placeholder="Search courses, students, messages..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full bg-white/[0.02] border border-white/10 rounded-full pl-9 pr-9 py-2 text-xs text-white placeholder-white/30 focus:outline-none focus:border-indigo-500/30 focus:bg-white/[0.04] focus:shadow-[0_0_15px_rgba(99,102,241,0.1)] transition-all"
              />
            </div>
          </div>

          {/* Topbar Right - Actions & Profile Avatar */}
          <div className="flex items-center gap-3 self-end md:self-auto">
            <button
              onClick={onGoHome}
              className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 border border-white/10 hover:bg-white/5 rounded-xl text-xs text-white/70 hover:text-white font-bold transition-all cursor-pointer"
            >
              <Home size={13} />
              <span>Landing</span>
            </button>

            <div 
              onClick={() => setActiveTab("settings")}
              className="flex items-center gap-2.5 text-left cursor-pointer group"
              title="Instructor Profile Settings"
            >
              <div className="h-9 w-9 rounded-full bg-gradient-to-tr from-indigo-500 via-cyan-400 to-emerald-400 p-[1.5px] flex items-center justify-center shadow-md group-hover:scale-105 transition-transform">
                <div className="h-full w-full rounded-full bg-[#0d0d12] flex items-center justify-center overflow-hidden">
                  {draftProfilePic || profile?.avatarUrl ? (
                    <img src={draftProfilePic || profile?.avatarUrl} alt={teacherDisplayName} className="h-full w-full object-cover" />
                  ) : (
                    <span className="text-xs font-bold text-white">{teacherAvatarInitial}</span>
                  )}
                </div>
              </div>
              <div className="hidden sm:block">
                <p className="text-xs font-bold leading-tight truncate max-w-[120px]">{teacherDisplayName}</p>
                <p className="text-[9px] text-white/40">Faculty Portal</p>
              </div>
            </div>
          </div>
        </header>

        {/* Scrollable Body Content */}
        <div className="flex-1 overflow-y-auto p-6 md:p-8 space-y-6 scrollbar-thin text-left">
          
          {/* TAB 1: OVERVIEW */}
          {activeTab === "overview" && (
            <div className="space-y-6">
              {/* Welcome banner matching student style */}
              <div className="p-6 md:p-8 rounded-3xl bg-gradient-to-br from-indigo-500/10 via-emerald-500/5 to-cyan-500/10 border border-white/[0.08] backdrop-blur-xl relative overflow-hidden">
                <div className="relative z-10 space-y-2">
                  <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/[0.04] border border-white/[0.08] text-[11px] text-indigo-400 font-bold">
                    <Sparkles size={13} />
                    <span>Instructor Portal</span>
                  </div>
                  <h1 className="text-xl md:text-2xl font-black text-white tracking-tight">
                    Welcome back, {teacherDisplayName}
                  </h1>
                  <p className="text-xs md:text-sm text-white/70 leading-relaxed max-w-2xl">
                    Teaching management system for monitoring student progress, scheduling online sessions, and grading coursework.
                  </p>
                </div>
              </div>

              {/* Statistics Metrics Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div
                  onClick={() => setActiveTab("courses")}
                  className="p-5 rounded-2xl bg-white/[0.02] border border-white/[0.06] hover:border-indigo-500/30 transition-all cursor-pointer backdrop-blur-md"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-white/40">My Courses</span>
                    <div className="p-2 rounded-xl bg-indigo-500/10 text-indigo-400">
                      <BookOpen size={16} />
                    </div>
                  </div>
                  <div className="mt-3 flex items-baseline justify-between">
                    <span className="text-3xl font-black text-white font-mono">{courses.length}</span>
                    <span className="text-[10px] text-indigo-400 font-bold">View Courses</span>
                  </div>
                </div>

                <div
                  onClick={() => setActiveTab("students")}
                  className="p-5 rounded-2xl bg-white/[0.02] border border-white/[0.06] hover:border-emerald-500/30 transition-all cursor-pointer backdrop-blur-md"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-white/40">Active Students</span>
                    <div className="p-2 rounded-xl bg-emerald-500/10 text-emerald-400">
                      <Users size={16} />
                    </div>
                  </div>
                  <div className="mt-3 flex items-baseline justify-between">
                    <span className="text-3xl font-black text-white font-mono">{students.length}</span>
                    <span className="text-[10px] text-emerald-400 font-bold">View Roster</span>
                  </div>
                </div>

                <div
                  onClick={() => setActiveTab("sessions")}
                  className="p-5 rounded-2xl bg-white/[0.02] border border-white/[0.06] hover:border-cyan-500/30 transition-all cursor-pointer backdrop-blur-md"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-white/40">Live Sessions</span>
                    <div className="p-2 rounded-xl bg-cyan-500/10 text-cyan-400">
                      <Calendar size={16} />
                    </div>
                  </div>
                  <div className="mt-3 flex items-baseline justify-between">
                    <span className="text-3xl font-black text-white font-mono">{sessions.length}</span>
                    <span className="text-[10px] text-cyan-400 font-bold">Session Schedule</span>
                  </div>
                </div>

                <div
                  onClick={() => setActiveTab("assignments")}
                  className="p-5 rounded-2xl bg-white/[0.02] border border-white/[0.06] hover:border-indigo-500/30 transition-all cursor-pointer backdrop-blur-md"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-white/40">Assignments</span>
                    <div className="p-2 rounded-xl bg-indigo-500/10 text-indigo-400">
                      <FileText size={16} />
                    </div>
                  </div>
                  <div className="mt-3 flex items-baseline justify-between">
                    <span className="text-3xl font-black text-white font-mono">{assignments.length}</span>
                    <span className="text-[10px] text-indigo-400 font-bold">Review & Grade</span>
                  </div>
                </div>
              </div>

              {/* Quick Action & Courses Snapshot */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Courses Snapshot */}
                <div className="p-6 rounded-2xl bg-white/[0.02] border border-white/[0.06] backdrop-blur-md space-y-4">
                  <div className="flex items-center justify-between border-b border-white/[0.04] pb-3">
                    <h3 className="text-sm font-bold text-white flex items-center gap-2">
                      <BookOpen size={16} className="text-indigo-400" />
                      <span>Active Teaching Courses</span>
                    </h3>
                    <button onClick={() => setActiveTab("courses")} className="text-xs text-indigo-400 hover:underline">
                      View All
                    </button>
                  </div>

                  {courses.length === 0 ? (
                    <p className="text-center py-8 text-xs text-white/30 font-mono">
                      No courses have been assigned to your account yet.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {courses.slice(0, 3).map((c) => (
                        <div
                          key={c.id}
                          onClick={() => {
                            setSelectedCourseId(c.id);
                            setSelectedCourseSubTab("info");
                            setActiveTab("courses");
                          }}
                          className="p-3.5 rounded-xl bg-white/[0.015] border border-white/[0.04] hover:border-indigo-500/40 hover:bg-white/[0.03] transition-all flex items-center justify-between cursor-pointer group"
                        >
                          <div>
                            <span className="text-[10px] font-mono text-indigo-400 px-2 py-0.5 rounded bg-indigo-500/10 font-bold">{c.code}</span>
                            <h4 className="text-xs font-bold text-white group-hover:text-indigo-300 transition-colors mt-1">{c.title}</h4>
                          </div>
                          <div className="text-right font-mono text-xs text-white/60 flex items-center gap-2">
                            <span>{c.studentsCount} Students</span>
                            <ChevronRight size={14} className="text-white/30 group-hover:text-indigo-400 transition-colors" />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Upcoming Live Sessions Snapshot */}
                <div className="p-6 rounded-2xl bg-white/[0.02] border border-white/[0.06] backdrop-blur-md space-y-4">
                  <div className="flex items-center justify-between border-b border-white/[0.04] pb-3">
                    <h3 className="text-sm font-bold text-white flex items-center gap-2">
                      <Calendar size={16} className="text-cyan-400" />
                      <span>Upcoming Live Sessions</span>
                    </h3>
                    <button onClick={() => setActiveTab("sessions")} className="text-xs text-cyan-400 hover:underline">
                      Full Schedule
                    </button>
                  </div>

                  {sessions.length === 0 ? (
                    <p className="text-center py-8 text-xs text-white/30 font-mono">
                      No live sessions scheduled.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {sessions.slice(0, 3).map((sess) => (
                        <div key={sess.id} className="p-3.5 rounded-xl bg-white/[0.015] border border-white/[0.04] flex items-center justify-between">
                          <div>
                            <span className="text-[9px] font-mono text-cyan-400 px-2 py-0.5 rounded bg-cyan-500/10 font-bold">{sess.status}</span>
                            <h4 className="text-xs font-bold text-white mt-1">{sess.title}</h4>
                            <p className="text-[10px] text-white/40 font-mono">{sess.courseTitle}</p>
                          </div>
                          <div className="text-left font-mono text-xs text-white/60">
                            <span className="block">{sess.date}</span>
                            <span className="text-[10px] text-white/40 block">{sess.time}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: MY COURSES & DEDICATED COURSE WORKSPACE */}
          {activeTab === "courses" && (
            <div className="space-y-6">
              {(() => {
                const baseCourse: any =
                  courses.find((c) => c.id === selectedCourseId) ||
                  proposedCourses.find((c) => c.id === selectedCourseId) ||
                  rejectedCourses.find((c) => c.id === selectedCourseId);

                const activeCourse: any =
                  courseWorkspaceData && baseCourse && String(courseWorkspaceData.id) === String(baseCourse.id)
                    ? { ...baseCourse, ...courseWorkspaceData }
                    : baseCourse;

                if (activeCourse) {
                  const isCourseApproved =
                    String(activeCourse.approvalStatus || "Approved") === "Approved" &&
                    activeCourse.status !== "PendingApproval" &&
                    activeCourse.status !== "Rejected";
                  const isRejectedCourse =
                    activeCourse.approvalStatus === "Rejected" || activeCourse.status === "Rejected";

                  const courseStudents = Array.isArray(courseWorkspaceData?.students) && String(courseWorkspaceData?.id) === String(activeCourse.id)
                    ? courseWorkspaceData.students
                    : students.filter(
                        (s: any) =>
                          String(s.courseId) === String(activeCourse.id) ||
                          s.courseTitle === activeCourse.title
                      );

                  const courseSessions = Array.isArray(courseWorkspaceData?.sessions) && String(courseWorkspaceData?.id) === String(activeCourse.id)
                    ? courseWorkspaceData.sessions
                    : sessions.filter(
                        (sess: any) =>
                          String(sess.courseId) === String(activeCourse.id) ||
                          sess.courseTitle === activeCourse.title
                      );

                  const courseResources = Array.isArray(courseWorkspaceData?.resources) && String(courseWorkspaceData?.id) === String(activeCourse.id)
                    ? courseWorkspaceData.resources
                    : resources.filter((r: any) => String(r.courseId) === String(activeCourse.id));

                  const courseAssignments = Array.isArray(courseWorkspaceData?.assignments) && String(courseWorkspaceData?.id) === String(activeCourse.id)
                    ? courseWorkspaceData.assignments
                    : assignments.filter((a: any) => String(a.courseId) === String(activeCourse.id));

                  const courseTickets = (
                    Array.isArray(courseWorkspaceData?.tickets) && String(courseWorkspaceData?.id) === String(activeCourse.id)
                      ? courseWorkspaceData.tickets
                      : studentCourseTickets.filter((t: any) => String(t.courseId) === String(activeCourse.id))
                  ).filter((t: any) => (t.ticketType || "student_course") === "student_course");

                  const courseAdminFeedback = Array.isArray(courseWorkspaceData?.feedback?.adminFeedback)
                    ? courseWorkspaceData.feedback.adminFeedback
                    : [];
                  const courseStudentFeedback = Array.isArray(courseWorkspaceData?.feedback?.studentFeedback)
                    ? courseWorkspaceData.feedback.studentFeedback
                    : [];

                  const courseSyllabus: SyllabusItem[] = Array.isArray(activeCourse.syllabus)
                    ? activeCourse.syllabus
                    : [];
                  const pendingSyllabusRev = activeCourse.pendingSyllabusRevision || null;
                  const latestSyllabusRev = activeCourse.latestSyllabusRevision || null;

                  return (
                    <div className="space-y-6 animate-fade-in">
                      {/* Back Navigation & Course Header */}
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-white/[0.06]">
                        <div className="flex items-center gap-3">
                          <button
                            type="button"
                            onClick={() => setSelectedCourseId(null)}
                            className="p-2.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 text-white/80 hover:text-white transition-all cursor-pointer flex items-center gap-1.5 text-xs font-bold"
                          >
                            <ArrowLeft size={14} />
                            <span>All Courses</span>
                          </button>
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-300 border border-indigo-500/30 font-bold">
                                {activeCourse.code || "CRS"}
                              </span>
                              <span className={`text-[10px] font-mono uppercase px-2 py-0.5 rounded-full border font-bold ${
                                isRejectedCourse
                                  ? "bg-rose-500/15 text-rose-300 border-rose-500/35"
                                  : !isCourseApproved
                                    ? "bg-amber-500/15 text-amber-300 border-amber-500/35"
                                    : "bg-emerald-500/15 text-emerald-400 border-emerald-500/30"
                              }`}>
                                {isRejectedCourse ? "Rejected" : !isCourseApproved ? "Pending Approval" : (activeCourse.status || "Approved")}
                              </span>
                              {pendingSyllabusRev && (
                                <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/35 font-bold">
                                  Syllabus Update Pending
                                </span>
                              )}
                            </div>
                            <h3 className="text-lg font-extrabold text-white mt-1">{activeCourse.title}</h3>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          {!isCourseApproved && (
                            <button
                              type="button"
                              onClick={() => handleOpenEditProposal(activeCourse)}
                              className="px-3.5 py-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-white text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer"
                            >
                              <Edit3 size={14} />
                              <span>Edit Proposal</span>
                            </button>
                          )}
                          {isRejectedCourse && (
                            <button
                              type="button"
                              disabled={resubmittingCourseId === activeCourse.id}
                              onClick={() => handleResubmitRejectedCourse(activeCourse)}
                              className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-black text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                            >
                              <RotateCcw size={14} />
                              <span>{resubmittingCourseId === activeCourse.id ? "Resubmitting..." : "Resubmit for Review"}</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              setEditingCourseSyllabusTarget({
                                id: activeCourse.id,
                                title: activeCourse.title,
                                syllabus: pendingSyllabusRev?.proposedSyllabus || courseSyllabus,
                                isApproved: isCourseApproved
                              })
                            }
                            className="px-3.5 py-2 rounded-xl bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-500/30 text-indigo-300 hover:text-white text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer"
                          >
                            <Layers size={14} />
                            <span>{isCourseApproved ? "Propose Syllabus Update" : `Edit Syllabus (${courseSyllabus.length})`}</span>
                          </button>
                          <button
                            type="button"
                            disabled={!isCourseApproved}
                            title={
                              isCourseApproved
                                ? "Schedule a new live class session"
                                : "Class scheduling becomes available after administrator approval."
                            }
                            onClick={() => {
                              if (!isCourseApproved) {
                                showToast("Class scheduling becomes available after administrator approval.", "info");
                                return;
                              }
                              setModalAlert(null);
                              setEditingSessionId(null);
                              setNewSessionData({
                                courseId: activeCourse.id,
                                title: `${activeCourse.title} - Live Lecture`,
                                description: "",
                                date: new Date().toISOString().split("T")[0],
                                time: "18:00",
                                duration: "1.5 hours",
                                link: "https://meet.google.com/new",
                                status: "Scheduled"
                              });
                              setShowCreateSessionModal(true);
                            }}
                            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${
                              isCourseApproved
                                ? "bg-emerald-500 hover:bg-emerald-400 text-black cursor-pointer shadow-md shadow-emerald-500/20"
                                : "bg-white/[0.04] text-white/35 border border-white/10 cursor-not-allowed"
                            }`}
                          >
                            <Video size={14} />
                            <span>Hold / Schedule Class</span>
                          </button>
                        </div>
                      </div>

                      {!isCourseApproved && (
                        <div className={`p-4 rounded-2xl border text-xs flex items-start gap-3 ${
                          isRejectedCourse
                            ? "bg-rose-500/10 border-rose-500/35 text-rose-200"
                            : "bg-amber-500/10 border-amber-500/30 text-amber-200"
                        }`}>
                          <AlertCircle size={16} className={`shrink-0 mt-0.5 ${isRejectedCourse ? "text-rose-400" : "text-amber-400"}`} />
                          <div className="space-y-1">
                            <p className="font-bold">
                              {isRejectedCourse
                                ? "This course proposal was rejected by the administrator."
                                : "Class scheduling becomes available after administrator approval."}
                            </p>
                            {isRejectedCourse && activeCourse.rejectionReason && (
                              <p className="text-rose-200/90">
                                <strong>Rejection Reason:</strong> {activeCourse.rejectionReason}
                              </p>
                            )}
                            {isRejectedCourse && (
                              <p className="text-rose-200/70">
                                Edit your proposal to address the feedback above, then click <strong>Resubmit for Review</strong>.
                              </p>
                            )}
                          </div>
                        </div>
                      )}

                      {/* Aligned 8-Tab Course Workspace Bar (matching Admin Course Workspace, scoped to Teacher permissions) */}
                      <div className="flex border-b border-white/[0.06] gap-4 sm:gap-5 text-xs overflow-x-auto scrollbar-none">
                        {[
                          { id: "info" as const, label: "Course Info", icon: BookOpen, badge: false },
                          { id: "students" as const, label: `Enrolled Students (${courseStudents.length})`, icon: Users, badge: false },
                          { id: "syllabus" as const, label: `Syllabus (${courseSyllabus.length})`, icon: Layers, badge: Boolean(pendingSyllabusRev) },
                          { id: "sessions" as const, label: `Class Sessions (${courseSessions.length})`, icon: Calendar, badge: false },
                          { id: "resources" as const, label: `Resources (${courseResources.length})`, icon: FileText, badge: false },
                          { id: "assignments" as const, label: `Assignments (${courseAssignments.length})`, icon: ClipboardList, badge: false },
                          { id: "discussions" as const, label: `Support Tickets (${courseTickets.length})`, icon: Ticket, badge: false },
                          { id: "feedback" as const, label: `Feedback (${courseStudentFeedback.length + courseAdminFeedback.length})`, icon: MessageCircle, badge: false }
                        ].map((tab) => {
                          const Icon = tab.icon;
                          const isActive = selectedCourseSubTab === tab.id;
                          return (
                            <button
                              key={tab.id}
                              type="button"
                              onClick={() => setSelectedCourseSubTab(tab.id)}
                              className={`pb-3 font-bold tracking-wide transition-all relative flex items-center gap-1.5 shrink-0 cursor-pointer ${
                                isActive ? "text-indigo-400" : "text-white/45 hover:text-white"
                              }`}
                            >
                              <Icon size={14} />
                              <span>{tab.label}</span>
                              {tab.badge && (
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

                      {/* SUB-TAB 1: COURSE INFO */}
                      {selectedCourseSubTab === "info" && (
                        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                          <div className="lg:col-span-1 p-5 rounded-2xl bg-white/[0.02] border border-white/[0.06] space-y-4">
                            <CourseCoverImage
                              src={activeCourse.image}
                              alt={activeCourse.title}
                              aspectClass="aspect-[16/10]"
                              roundedClass="rounded-xl"
                            />
                            <div className="space-y-2.5 text-xs font-mono">
                              <div className="flex justify-between">
                                <span className="text-white/40">Course Code:</span>
                                <span className="text-white font-bold">{activeCourse.code || "CRS"}</span>
                              </div>
                              <div className="flex justify-between">
                                <span className="text-white/40">Tuition Fee:</span>
                                <span className="text-emerald-400 font-bold">{activeCourse.price || "$199"}</span>
                              </div>
                              <div className="flex justify-between">
                                <span className="text-white/40">Start Date:</span>
                                <span className="text-white">{activeCourse.startDate || "Flexible"}</span>
                              </div>
                              <div className="flex justify-between">
                                <span className="text-white/40">End Date:</span>
                                <span className="text-white">{activeCourse.endDate || "Flexible"}</span>
                              </div>
                              <div className="flex justify-between">
                                <span className="text-white/40">Planned Sessions:</span>
                                <span className="text-white">{activeCourse.sessionsCount || 16} Sessions</span>
                              </div>
                              <div className="flex justify-between">
                                <span className="text-white/40">Enrolled Students:</span>
                                <span className="text-indigo-400 font-bold">{courseStudents.length} Students</span>
                              </div>
                            </div>
                          </div>

                          <div className="lg:col-span-2 p-6 rounded-2xl bg-white/[0.02] border border-white/[0.06] space-y-5 text-left">
                            <div>
                              <h4 className="text-sm font-bold text-white border-b border-white/[0.06] pb-2.5">Course Description & Overview</h4>
                              <p dir="auto" className="text-xs text-white/75 mt-3 leading-relaxed whitespace-pre-wrap">
                                {activeCourse.description ||
                                  activeCourse.shortDescription ||
                                  "No course description has been provided yet."}
                              </p>
                            </div>

                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
                              <div className="p-3.5 rounded-xl bg-black/30 border border-white/[0.05]">
                                <span className="text-[10px] font-mono uppercase text-white/40 block">Modules</span>
                                <span className="text-base font-extrabold text-white">{courseSyllabus.length}</span>
                              </div>
                              <div className="p-3.5 rounded-xl bg-black/30 border border-white/[0.05]">
                                <span className="text-[10px] font-mono uppercase text-white/40 block">Sessions</span>
                                <span className="text-base font-extrabold text-cyan-300">{courseSessions.length}</span>
                              </div>
                              <div className="p-3.5 rounded-xl bg-black/30 border border-white/[0.05]">
                                <span className="text-[10px] font-mono uppercase text-white/40 block">Resources</span>
                                <span className="text-base font-extrabold text-emerald-300">{courseResources.length}</span>
                              </div>
                              <div className="p-3.5 rounded-xl bg-black/30 border border-white/[0.05]">
                                <span className="text-[10px] font-mono uppercase text-white/40 block">Assignments</span>
                                <span className="text-base font-extrabold text-indigo-300">{courseAssignments.length}</span>
                              </div>
                            </div>
                          </div>
                        </div>
                      )}

                      {/* SUB-TAB 2: ENROLLED STUDENTS */}
                      {selectedCourseSubTab === "students" && (
                        <div className="space-y-4">
                          <div className="flex items-center justify-between">
                            <div>
                              <h4 className="text-sm font-bold text-white">
                                Enrolled Students in {activeCourse.title} ({courseStudents.length})
                              </h4>
                              <p className="text-xs text-white/40">
                                Track student attendance, average grades, and individual course completion
                              </p>
                            </div>
                          </div>

                          {courseStudents.length === 0 ? (
                            <div className="p-10 text-center rounded-2xl bg-white/[0.02] border border-white/[0.06] text-white/40 text-xs font-mono">
                              No students are currently enrolled in this course.
                            </div>
                          ) : (
                            <div className="rounded-2xl border border-white/[0.06] bg-white/[0.02] overflow-hidden">
                              <div className="overflow-x-auto">
                                <table className="w-full text-left text-xs text-white/80">
                                  <thead className="bg-white/[0.03] border-b border-white/[0.06] text-white/40 uppercase font-mono text-[10px]">
                                    <tr>
                                      <th className="py-3 px-4">Student Name</th>
                                      <th className="py-3 px-4">Email</th>
                                      <th className="py-3 px-4">Phone</th>
                                      <th className="py-3 px-4">Attendance</th>
                                      <th className="py-3 px-4">Avg Score</th>
                                      <th className="py-3 px-4">Course Progress</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-white/[0.04]">
                                    {courseStudents.map((stu: any) => (
                                      <tr key={stu.id} className="hover:bg-white/[0.02] transition-colors">
                                        <td className="py-3.5 px-4 font-bold text-white">{stu.name}</td>
                                        <td className="py-3.5 px-4 font-mono text-white/60">{stu.email}</td>
                                        <td className="py-3.5 px-4 font-mono text-white/60">{stu.phone || "Not provided"}</td>
                                        <td className="py-3.5 px-4 font-mono text-emerald-400 font-bold">{stu.attendance ?? 0}%</td>
                                        <td className="py-3.5 px-4 font-mono text-white font-bold">{stu.avgGrade ?? 0} / 100</td>
                                        <td className="py-3.5 px-4">
                                          <div className="flex items-center gap-2">
                                            <div className="w-24 h-1.5 rounded-full bg-white/10 overflow-hidden">
                                              <div
                                                className="h-full bg-indigo-500 rounded-full"
                                                style={{ width: `${stu.progress || 0}%` }}
                                              />
                                            </div>
                                            <span className="font-mono text-[11px] text-white/70">{stu.progress || 0}%</span>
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

                      {/* SUB-TAB 3: SYLLABUS / CURRICULUM (WITH SAFE REVISION APPROVAL STATUS — PHASE 5) */}
                      {selectedCourseSubTab === "syllabus" && (
                        <div className="space-y-4">
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <div>
                              <h4 className="text-sm font-bold text-white flex items-center gap-2">
                                <Layers size={16} className="text-indigo-400" />
                                <span>Official Course Syllabus ({courseSyllabus.length} Modules)</span>
                              </h4>
                              <p className="text-xs text-white/40 mt-0.5">
                                {isCourseApproved
                                  ? "Edits to an approved course's syllabus are submitted to the administrator for review before replacing the live syllabus."
                                  : "You can edit the syllabus directly while this proposal is awaiting approval."}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                setEditingCourseSyllabusTarget({
                                  id: activeCourse.id,
                                  title: activeCourse.title,
                                  syllabus: pendingSyllabusRev?.proposedSyllabus || courseSyllabus,
                                  isApproved: isCourseApproved
                                })
                              }
                              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5"
                            >
                              <Edit3 size={13} />
                              <span>{isCourseApproved ? "Propose Syllabus Update" : "Manage Syllabus"}</span>
                            </button>
                          </div>

                          {/* Pending Syllabus Revision Banner */}
                          {pendingSyllabusRev && (
                            <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/35 space-y-2.5 text-left">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                                  <Clock size={14} />
                                  <span>Syllabus Revision Pending Administrator Approval</span>
                                </span>
                                <span className="text-[10px] font-mono text-amber-200/70">
                                  {Array.isArray(pendingSyllabusRev.proposedSyllabus) ? pendingSyllabusRev.proposedSyllabus.length : 0} proposed modules
                                </span>
                              </div>
                              <p className="text-xs text-amber-100/80">
                                Your proposed syllabus changes are awaiting administrator review. The approved syllabus shown below remains live for students until approved.
                              </p>
                            </div>
                          )}

                          {/* Rejected Syllabus Revision Feedback Banner */}
                          {!pendingSyllabusRev && latestSyllabusRev?.status === "Rejected" && (
                            <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/35 space-y-1.5 text-left">
                              <span className="text-xs font-bold text-rose-300 flex items-center gap-1.5">
                                <AlertCircle size={14} />
                                <span>Last Syllabus Revision Was Rejected</span>
                              </span>
                              {latestSyllabusRev.rejectionReason && (
                                <p className="text-xs text-rose-200">
                                  <strong>Administrator Feedback:</strong> {latestSyllabusRev.rejectionReason}
                                </p>
                              )}
                              <p className="text-[11px] text-rose-200/70">
                                The approved syllabus remains unchanged. You may submit a revised syllabus update anytime.
                              </p>
                            </div>
                          )}

                          {courseSyllabus.length === 0 ? (
                            <div className="p-8 text-center rounded-2xl bg-white/[0.01] border border-dashed border-white/10 space-y-2">
                              <p className="text-xs text-white/40 font-mono">No syllabus modules have been defined yet.</p>
                            </div>
                          ) : (
                            <div className="space-y-3">
                              {courseSyllabus.map((mod, idx) => (
                                <div
                                  key={mod.id || idx}
                                  className="p-4 rounded-xl bg-white/[0.02] border border-white/[0.06] space-y-1.5 text-left"
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <div className="flex items-center gap-2">
                                      <span className="px-2 py-0.5 rounded bg-indigo-500/15 text-indigo-400 font-mono text-[10px] font-bold">
                                        Module {mod.moduleNumber || idx + 1}
                                      </span>
                                      <h5 className="text-xs font-bold text-white">{mod.title}</h5>
                                    </div>
                                    <span className="text-[10px] font-mono text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded">
                                      {mod.duration || "2 Weeks"}
                                    </span>
                                  </div>
                                  {mod.description && (
                                    <p className="text-xs text-white/60 leading-relaxed">{mod.description}</p>
                                  )}
                                  {Array.isArray(mod.topics) && mod.topics.length > 0 && (
                                    <ul className="list-disc pl-5 text-[11px] text-white/55 space-y-0.5 pt-1">
                                      {mod.topics.map((t, ti) => <li key={ti}>{t}</li>)}
                                    </ul>
                                  )}
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}

                      {/* SUB-TAB 4: CLASS SESSIONS (ALIGNED WITH ADMIN COURSE LIVE CLASS SESSIONS + SCHEDULED JOIN WINDOW + EDIT/DELETE) */}
                      {selectedCourseSubTab === "sessions" && (
                        <div className="space-y-4">
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <div>
                              <h4 className="text-sm font-bold text-white">
                                Class Sessions & Live Classroom ({courseSessions.length})
                              </h4>
                              <p className="text-xs text-white/40">
                                Schedule, edit, and launch live class sessions. Join links unlock automatically on the scheduled date and time window.
                              </p>
                            </div>
                            <button
                              type="button"
                              disabled={!isCourseApproved}
                              title={
                                isCourseApproved
                                  ? "Schedule a new class session"
                                  : "Class scheduling becomes available after administrator approval."
                              }
                              onClick={() => {
                                if (!isCourseApproved) {
                                  showToast("Class scheduling becomes available after administrator approval.", "info");
                                  return;
                                }
                                setModalAlert(null);
                                setEditingSessionId(null);
                                setNewSessionData({
                                  courseId: activeCourse.id,
                                  title: `${activeCourse.title} - Session #${courseSessions.length + 1}`,
                                  description: "",
                                  date: new Date().toISOString().split("T")[0],
                                  time: "18:00",
                                  duration: "1.5 hours",
                                  link: "https://meet.google.com/new",
                                  status: "Scheduled"
                                });
                                setShowCreateSessionModal(true);
                              }}
                              className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 self-start sm:self-center ${
                                isCourseApproved
                                  ? "bg-emerald-500 hover:bg-emerald-400 text-black cursor-pointer shadow-md shadow-emerald-500/20"
                                  : "bg-white/[0.04] text-white/35 border border-white/10 cursor-not-allowed"
                              }`}
                            >
                              <Plus size={14} />
                              <span>Schedule New Session</span>
                            </button>
                          </div>

                          {!isCourseApproved && (
                            <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-200 text-xs flex items-center gap-2.5">
                              <Lock size={15} className="text-amber-400 shrink-0" />
                              <span>Class scheduling becomes available after administrator approval.</span>
                            </div>
                          )}

                          {courseSessions.length === 0 ? (
                            <div className="p-10 text-center rounded-2xl bg-white/[0.02] border border-white/[0.06] space-y-3">
                              <p className="text-xs text-white/40 font-mono">
                                No class sessions have been scheduled for {activeCourse.title} yet.
                              </p>
                              {isCourseApproved && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setModalAlert(null);
                                    setEditingSessionId(null);
                                    setNewSessionData({
                                      courseId: activeCourse.id,
                                      title: `${activeCourse.title} - Session #1`,
                                      description: "",
                                      date: new Date().toISOString().split("T")[0],
                                      time: "18:00",
                                      duration: "1.5 hours",
                                      link: "https://meet.google.com/new",
                                      status: "Scheduled"
                                    });
                                    setShowCreateSessionModal(true);
                                  }}
                                  className="px-4 py-2 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/30 text-emerald-300 text-xs font-bold cursor-pointer"
                                >
                                  + Schedule First Class Session
                                </button>
                              )}
                            </div>
                          ) : (
                            <div className="rounded-2xl border border-white/[0.06] bg-white/[0.02] overflow-hidden">
                              <div className="overflow-x-auto">
                                <table className="w-full text-left text-xs text-white/80">
                                  <thead className="bg-white/[0.03] border-b border-white/[0.06] text-white/40 uppercase font-mono text-[10px]">
                                    <tr>
                                      <th className="py-3 px-4">Session Title</th>
                                      <th className="py-3 px-4">Date & Time</th>
                                      <th className="py-3 px-4">Duration</th>
                                      <th className="py-3 px-4">Status</th>
                                      <th className="py-3 px-4">Class Link</th>
                                      <th className="py-3 px-4 text-right">Actions</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-white/[0.04]">
                                    {courseSessions.map((sess: any) => {
                                      const avail = getSessionAvailability(sess);
                                      const isJoining = joiningSessionId === String(sess.id);
                                      return (
                                        <tr key={sess.id} className="hover:bg-white/[0.02] transition-colors">
                                          <td className="py-3.5 px-4">
                                            <div className="font-bold text-white">{sess.title}</div>
                                            {sess.description && (
                                              <div className="text-[11px] text-white/45 line-clamp-1 mt-0.5">
                                                {sess.description}
                                              </div>
                                            )}
                                          </td>
                                          <td className="py-3.5 px-4 font-mono text-white/75 whitespace-nowrap">
                                            {sess.date} · <strong className="text-white">{sess.time}</strong>
                                          </td>
                                          <td className="py-3.5 px-4 font-mono text-white/60 whitespace-nowrap">
                                            {sess.duration || "1.5 hours"}
                                          </td>
                                          <td className="py-3.5 px-4">
                                            <span
                                              className={`text-[10px] font-mono uppercase px-2.5 py-0.5 rounded-full border font-bold ${
                                                avail.state === "live"
                                                  ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/35"
                                                  : sess.status === "Cancelled"
                                                    ? "bg-rose-500/15 text-rose-300 border-rose-500/30"
                                                    : "bg-cyan-500/15 text-cyan-300 border-cyan-500/30"
                                              }`}
                                            >
                                              {avail.state === "live" ? "Live Now" : (sess.status || "Scheduled")}
                                            </span>
                                          </td>
                                          <td className="py-3.5 px-4">
                                            {sess.link ? (
                                              avail.canJoin ? (
                                                <button
                                                  type="button"
                                                  disabled={isJoining}
                                                  onClick={() => handleJoinLiveSession(sess)}
                                                  className="px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black text-[11px] font-bold inline-flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-50"
                                                >
                                                  <Video size={12} />
                                                  <span>{isJoining ? "Verifying..." : "Join Class"}</span>
                                                  <ExternalLink size={10} />
                                                </button>
                                              ) : (
                                                <div className="space-y-1">
                                                  <button
                                                    type="button"
                                                    disabled
                                                    title={avail.message}
                                                    className="px-3 py-1.5 rounded-xl bg-white/[0.04] border border-white/10 text-white/35 text-[11px] font-bold inline-flex items-center gap-1.5 cursor-not-allowed"
                                                  >
                                                    <Clock size={12} />
                                                    <span>{avail.label || "Join Class"}</span>
                                                  </button>
                                                  <p className="text-[10px] text-amber-300/75 font-mono max-w-[200px]">
                                                    {avail.message}
                                                  </p>
                                                </div>
                                              )
                                            ) : (
                                              <span className="text-[11px] font-mono text-white/35">No link set</span>
                                            )}
                                          </td>
                                          <td className="py-3.5 px-4 text-right whitespace-nowrap">
                                            <div className="inline-flex items-center gap-1.5">
                                              <button
                                                type="button"
                                                onClick={() => handleOpenEditSession(sess)}
                                                className="p-1.5 rounded-lg bg-white/[0.04] hover:bg-indigo-500/20 text-white/60 hover:text-indigo-300 border border-white/10 transition-colors cursor-pointer"
                                                title="Edit Session"
                                              >
                                                <Edit3 size={13} />
                                              </button>
                                              <button
                                                type="button"
                                                onClick={() => setSessionToDelete(sess)}
                                                className="p-1.5 rounded-lg bg-white/[0.04] hover:bg-rose-500/20 text-white/50 hover:text-rose-400 border border-white/10 transition-colors cursor-pointer"
                                                title="Delete Session"
                                              >
                                                <Trash2 size={13} />
                                              </button>
                                            </div>
                                          </td>
                                        </tr>
                                      );
                                    })}
                                  </tbody>
                                </table>
                              </div>
                            </div>
                          )}
                        </div>
                      )}

                      {/* SUB-TAB 5: COURSE RESOURCES (MATCHES ADMIN RESOURCES WITH SEARCH, FILE-TYPE FILTERS & UTF-8 PERSIAN FILENAMES) */}
                      {selectedCourseSubTab === "resources" && (() => {
                        const filteredWsResources = filterResourcesList(
                          courseResources,
                          wsResourceSearch,
                          wsResourceTypeFilter
                        );
                        return (
                          <div className="space-y-5">
                            <form onSubmit={handleWsCreateResource} className="p-5 rounded-2xl bg-[#08080c] border border-white/[0.06] space-y-3.5 text-left">
                              <div className="flex items-center justify-between gap-2">
                                <h4 className="text-xs font-bold uppercase tracking-wider text-indigo-300 flex items-center gap-2">
                                  <Upload size={14} />
                                  <span>{editingWsResourceId ? "Edit Course Resource" : "Upload Course Resource"}</span>
                                </h4>
                                {editingWsResourceId && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingWsResourceId(null);
                                      setWsResourceFile(null);
                                      setWsResourceForm({
                                        title: "",
                                        externalUrl: "",
                                        fileType: "pdf",
                                        category: "Course Material",
                                        visibility: "Visible",
                                        description: ""
                                      });
                                    }}
                                    className="text-[11px] font-bold text-white/55 hover:text-white cursor-pointer"
                                  >
                                    Cancel Edit
                                  </button>
                                )}
                              </div>

                              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                                <input
                                  type="text"
                                  dir="auto"
                                  required
                                  placeholder="Resource Title (e.g. Week 2 Slides or برنامه امتحانات) *"
                                  value={wsResourceForm.title}
                                  onChange={(e) => setWsResourceForm((prev) => ({ ...prev, title: e.target.value }))}
                                  className="bg-black/40 border border-white/10 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-indigo-500"
                                />
                                <select
                                  value={wsResourceForm.fileType}
                                  onChange={(e) => setWsResourceForm((prev) => ({ ...prev, fileType: e.target.value }))}
                                  className="bg-zinc-900 border border-white/10 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-indigo-500"
                                >
                                  <option value="pdf">PDF Document</option>
                                  <option value="doc">Word / Document</option>
                                  <option value="slides">PowerPoint / Slides</option>
                                  <option value="excel">Excel / Spreadsheet</option>
                                  <option value="image">Diagram / Image</option>
                                  <option value="video">Video Lecture</option>
                                  <option value="audio">Audio Recording</option>
                                  <option value="archive">ZIP / Archive</option>
                                  <option value="code">Code / Exercise</option>
                                  <option value="link">External Link</option>
                                </select>
                                <select
                                  value={wsResourceForm.visibility}
                                  onChange={(e) => setWsResourceForm((prev) => ({ ...prev, visibility: e.target.value }))}
                                  className="bg-zinc-900 border border-white/10 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-indigo-500"
                                >
                                  <option value="Visible">Visible to Enrolled Students</option>
                                  <option value="Hidden">Hidden (Draft / Instructor Only)</option>
                                </select>
                              </div>

                              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                                <label className="flex items-center justify-between gap-2 bg-black/40 border border-dashed border-indigo-500/40 hover:border-indigo-400 rounded-xl px-3.5 py-2 text-white/80 cursor-pointer">
                                  <span className="flex items-center gap-2 min-w-0">
                                    <Upload size={14} className="text-indigo-400 shrink-0" />
                                    <span dir="auto" className="truncate">
                                      {wsResourceFile
                                        ? wsResourceFile.name
                                        : editingWsResourceId
                                          ? "Upload Replacement File (Optional)"
                                          : "Upload File from Computer (PDF, Word, PPT, Excel, ZIP, Media...)"}
                                    </span>
                                  </span>
                                  <input
                                    type="file"
                                    className="hidden"
                                    accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.zip,.rar,.7z,.tar,.gz,.txt,.md,.csv,.jpg,.jpeg,.png,.webp,.gif,.svg,.mp4,.webm,.mov,.mp3,.wav,.ogg,.m4a,.js,.ts,.py,.html,.css,.json"
                                    onChange={(e) => setWsResourceFile(e.target.files?.[0] || null)}
                                  />
                                </label>
                                <div className="relative">
                                  <Link2 size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-white/35" />
                                  <input
                                    type="url"
                                    placeholder="Optional External Resource URL (https://...)"
                                    value={wsResourceForm.externalUrl}
                                    onChange={(e) => setWsResourceForm((prev) => ({ ...prev, externalUrl: e.target.value }))}
                                    className="w-full bg-black/40 border border-white/10 rounded-xl pl-9 pr-3 py-2 text-white focus:outline-none focus:border-indigo-500"
                                  />
                                </div>
                              </div>

                              <div className="flex flex-col sm:flex-row gap-3 text-xs">
                                <input
                                  type="text"
                                  dir="auto"
                                  placeholder="Short description or learning notes (optional)..."
                                  value={wsResourceForm.description}
                                  onChange={(e) => setWsResourceForm((prev) => ({ ...prev, description: e.target.value }))}
                                  className="flex-1 bg-black/40 border border-white/10 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-indigo-500"
                                />
                                <button
                                  type="submit"
                                  disabled={isSavingWsResource}
                                  className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold cursor-pointer disabled:opacity-50 shrink-0"
                                >
                                  {isSavingWsResource
                                    ? "Saving..."
                                    : editingWsResourceId
                                      ? "Update Resource"
                                      : "Upload Resource"}
                                </button>
                              </div>
                            </form>

                            <ResourceFilterBar
                              searchQuery={wsResourceSearch}
                              onSearchChange={setWsResourceSearch}
                              selectedType={wsResourceTypeFilter}
                              onTypeChange={setWsResourceTypeFilter}
                              totalCount={courseResources.length}
                              filteredCount={filteredWsResources.length}
                            />

                            {courseResources.length === 0 ? (
                              <div className="p-10 text-center rounded-2xl border border-dashed border-white/10 bg-white/[0.01] text-white/45 text-xs space-y-2">
                                <FolderOpen size={24} className="mx-auto text-white/25" />
                                <p>No learning resources attached to this course yet.</p>
                              </div>
                            ) : filteredWsResources.length === 0 ? (
                              <div className="p-10 text-center rounded-2xl border border-dashed border-white/10 bg-white/[0.01] text-white/45 text-xs space-y-3">
                                <Search size={22} className="mx-auto text-white/25" />
                                <p>No resources match your search or selected file-type filter.</p>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setWsResourceSearch("");
                                    setWsResourceTypeFilter("all");
                                  }}
                                  className="px-3.5 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-xs text-white cursor-pointer"
                                >
                                  Clear Filters
                                </button>
                              </div>
                            ) : (
                              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 items-stretch">
                                {filteredWsResources.map((res: any) => {
                                  const badge = getResourceIconBadge(res);
                                  const BadgeIcon = badge.Icon;
                                  return (
                                    <div
                                      key={res.id}
                                      className="p-5 rounded-2xl bg-[#08080c] border border-white/[0.06] hover:border-white/15 transition-all flex flex-col justify-between gap-4 text-left"
                                    >
                                      <div className="space-y-2.5">
                                        <div className="flex items-start justify-between gap-3">
                                          <div className="flex items-center gap-2.5 min-w-0">
                                            <div className={`h-9 w-9 rounded-xl border flex items-center justify-center shrink-0 ${badge.colorClass}`}>
                                              <BadgeIcon size={16} />
                                            </div>
                                            <div className="min-w-0">
                                              <h5 dir="auto" className="text-xs font-bold text-white truncate">
                                                {res.title}
                                              </h5>
                                              <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono text-white/45 mt-0.5">
                                                <span className="uppercase text-indigo-300 font-bold">{badge.label}</span>
                                                {res.fileSize && <span>&bull; {res.fileSize}</span>}
                                              </div>
                                            </div>
                                          </div>
                                          <span
                                            className={`px-2 py-0.5 rounded-full text-[9px] font-mono font-bold shrink-0 ${
                                              res.visibility === "Hidden"
                                                ? "bg-amber-500/15 text-amber-300 border border-amber-500/30"
                                                : "bg-emerald-500/15 text-emerald-400 border border-emerald-500/30"
                                            }`}
                                          >
                                            {res.visibility || "Visible"}
                                          </span>
                                        </div>

                                        {res.fileName && (
                                          <div
                                            dir="auto"
                                            title={res.fileName}
                                            className="text-[11px] font-sans text-white/75 truncate bg-white/[0.02] border border-white/[0.05] rounded-lg px-2.5 py-1.5"
                                          >
                                            {res.fileName}
                                          </div>
                                        )}

                                        {res.description && (
                                          <p dir="auto" className="text-[11px] text-white/60 leading-relaxed line-clamp-3">
                                            {res.description}
                                          </p>
                                        )}
                                      </div>

                                      <div className="pt-3 border-t border-white/[0.04] flex items-center justify-between gap-2">
                                        <div className="flex items-center gap-2">
                                          {(res.hasUploadedFile || (res.downloadUrl && !/^https?:\/\//i.test(res.downloadUrl)) || res.fileUrl) && (
                                            <button
                                              type="button"
                                              onClick={() => handleDownloadProtected(res.downloadUrl || res.fileUrl, res.fileName || res.title)}
                                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 text-indigo-300 text-[11px] font-bold transition-all cursor-pointer"
                                            >
                                              <Download size={12} />
                                              <span>Download</span>
                                            </button>
                                          )}
                                          {res.externalUrl && (
                                            <a
                                              href={res.externalUrl}
                                              target="_blank"
                                              rel="noopener noreferrer"
                                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 text-cyan-300 text-[11px] font-bold"
                                            >
                                              <ExternalLink size={11} />
                                              <span>Link</span>
                                            </a>
                                          )}
                                        </div>
                                        <div className="flex items-center gap-1.5">
                                          <span className="text-[9px] font-mono text-white/35">{res.uploadDate || res.uploadedAt || ""}</span>
                                          <button
                                            type="button"
                                            onClick={() => handleStartEditWsResource(res)}
                                            className="p-1.5 rounded-lg bg-white/[0.04] hover:bg-indigo-500/20 text-white/60 hover:text-indigo-300 transition-colors cursor-pointer"
                                            title="Edit Resource"
                                          >
                                            <Edit3 size={12} />
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => handleWsDeleteResource(res.id)}
                                            className="p-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 transition-colors cursor-pointer"
                                            title="Delete Resource"
                                          >
                                            <Trash2 size={12} />
                                          </button>
                                        </div>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        );
                      })()}

                      {/* SUB-TAB 6: COURSE ASSIGNMENTS (UNIFIED CARD DESIGN MATCHING RESOURCES + CLICK TO REVIEW & GRADE) */}
                      {selectedCourseSubTab === "assignments" && (
                        <div className="space-y-4">
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <div>
                              <h4 className="text-sm font-bold text-white">Course Assignments ({courseAssignments.length})</h4>
                              <p className="text-xs text-white/45">
                                Click any assignment card to inspect student submissions, download files, and record grades.
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                setModalAlert(null);
                                setEditingAssignmentId(null);
                                setAssignmentFiles([]);
                                setExistingAssignmentAttachments([]);
                                setRemoveAttachmentIds([]);
                                setNewAssignmentData({
                                  courseId: activeCourse.id,
                                  title: "",
                                  description: "",
                                  startDate: new Date().toISOString().split("T")[0],
                                  dueDate: new Date(Date.now() + 7 * 86400000).toISOString().split("T")[0],
                                  maxPoints: 100,
                                  submissionType: "File",
                                  status: "Published"
                                });
                                setShowCreateAssignmentModal(true);
                              }}
                              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                            >
                              <Plus size={14} />
                              <span>Create Assignment</span>
                            </button>
                          </div>

                          {courseAssignments.length === 0 ? (
                            <div className="p-10 text-center rounded-2xl border border-dashed border-white/10 bg-white/[0.01] text-white/45 text-xs space-y-2">
                              <ClipboardList size={24} className="mx-auto text-white/25" />
                              <p>No assignments created for this course yet.</p>
                            </div>
                          ) : (
                            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 items-stretch">
                              {courseAssignments.map((a: any) => (
                                <div
                                  key={a.id}
                                  onClick={() => handleOpenAssignmentDetails(a)}
                                  className="p-5 rounded-2xl bg-[#08080c] border border-white/[0.06] hover:border-indigo-500/40 transition-all flex flex-col justify-between gap-4 text-left cursor-pointer group"
                                >
                                  <div className="space-y-2.5">
                                    <div className="flex items-start justify-between gap-3">
                                      <div className="flex items-center gap-2.5 min-w-0">
                                        <div className="h-9 w-9 rounded-xl border bg-indigo-500/15 text-indigo-300 border-indigo-500/30 flex items-center justify-center shrink-0">
                                          <ClipboardList size={16} />
                                        </div>
                                        <div className="min-w-0">
                                          <h5 dir="auto" className="text-xs font-bold text-white group-hover:text-indigo-300 transition-colors truncate">
                                            {a.title}
                                          </h5>
                                          <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono text-white/45 mt-0.5">
                                            <span className="text-indigo-300 font-bold">Max {a.maxPoints || 100} pts</span>
                                            <span>&bull; Due {a.dueDate || "TBD"}</span>
                                          </div>
                                        </div>
                                      </div>
                                      <span
                                        className={`px-2 py-0.5 rounded-full text-[9px] font-mono font-bold shrink-0 ${
                                          a.status === "Draft"
                                            ? "bg-amber-500/15 text-amber-300 border border-amber-500/30"
                                            : a.status === "Closed"
                                              ? "bg-white/10 text-white/55 border border-white/15"
                                              : "bg-emerald-500/15 text-emerald-400 border border-emerald-500/30"
                                        }`}
                                      >
                                        {a.status || "Published"}
                                      </span>
                                    </div>

                                    {a.description && (
                                      <p dir="auto" className="text-[11px] text-white/60 leading-relaxed line-clamp-3">
                                        {a.description}
                                      </p>
                                    )}

                                    {Array.isArray(a.attachments) && a.attachments.length > 0 && (
                                      <div className="flex flex-wrap gap-1.5 pt-0.5" onClick={(e) => e.stopPropagation()}>
                                        {a.attachments.map((att: any) => (
                                          <button
                                            key={att.id}
                                            type="button"
                                            onClick={() => handleDownloadProtected(att.downloadUrl || att.fileUrl, att.fileName)}
                                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/[0.03] hover:bg-indigo-500/15 border border-white/10 text-[10px] font-sans text-cyan-300 cursor-pointer max-w-full"
                                          >
                                            <Paperclip size={10} className="shrink-0" />
                                            <span dir="auto" className="max-w-[150px] truncate">{att.fileName}</span>
                                          </button>
                                        ))}
                                      </div>
                                    )}

                                    <div className="grid grid-cols-2 gap-2 pt-1">
                                      <div className="px-2.5 py-1.5 rounded-lg bg-white/[0.02] border border-white/[0.05] text-[10px] font-mono text-white/60">
                                        Submissions: <strong className="text-white">{a.submissionsCount ?? 0}</strong>
                                      </div>
                                      <div className="px-2.5 py-1.5 rounded-lg bg-white/[0.02] border border-white/[0.05] text-[10px] font-mono text-white/60">
                                        Graded: <strong className="text-emerald-400">{a.gradedCount ?? 0}</strong>
                                      </div>
                                    </div>
                                  </div>

                                  <div className="pt-3 border-t border-white/[0.04] flex items-center justify-between gap-2">
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleOpenAssignmentDetails(a);
                                      }}
                                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-500/30 text-indigo-300 text-[11px] font-bold transition-all cursor-pointer"
                                    >
                                      <Award size={12} />
                                      <span>Submissions & Grading</span>
                                    </button>
                                    <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                                      <button
                                        type="button"
                                        onClick={() => handleOpenEditAssignment(a)}
                                        className="p-1.5 rounded-lg bg-white/[0.04] hover:bg-indigo-500/20 text-white/60 hover:text-indigo-300 cursor-pointer"
                                        title="Edit Assignment"
                                      >
                                        <Edit3 size={12} />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleWsDeleteAssignment(a.id, activeCourse.id)}
                                        className="p-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 cursor-pointer"
                                        title="Delete Assignment"
                                      >
                                        <Trash2 size={12} />
                                      </button>
                                    </div>
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}

                      {/* SUB-TAB 7: PRIVATE COURSE SUPPORT TICKETS (STRICTLY STUDENT COURSE TICKETS ONLY) */}
                      {selectedCourseSubTab === "discussions" &&
                        renderTeacherTicketsPanel("course", courseTickets, activeCourse.title)}

                      {/* SUB-TAB 8: FEEDBACK (ALIGNED WITH ADMIN COURSE FEEDBACK DESIGN — READ-ONLY FOR INSTRUCTORS) */}
                      {selectedCourseSubTab === "feedback" && (
                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch animate-fade-in text-left">
                          {/* Column 1: Student-Submitted Course Feedback */}
                          <div className="flex flex-col h-full">
                            <div className="flex-1 flex flex-col justify-between p-6 rounded-3xl bg-[#08080c] border border-white/[0.06] space-y-4">
                              <div className="space-y-4">
                                <div className="border-b border-white/[0.05] pb-3">
                                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                                    <Star size={16} className="text-emerald-400" />
                                    <span>Student-Submitted Course Feedback ({courseStudentFeedback.length})</span>
                                  </h3>
                                  <p className="text-[10px] text-white/40 mt-0.5">
                                    Authentic feedback submitted by enrolled students. Read-only for instructors.
                                  </p>
                                </div>

                                {courseStudentFeedback.length === 0 ? (
                                  <div className="py-12 text-center rounded-2xl border border-dashed border-white/10 bg-white/[0.01] text-zinc-400 space-y-2">
                                    <Star size={22} className="mx-auto text-zinc-600" />
                                    <p className="text-xs">No student feedback submitted for this course yet.</p>
                                  </div>
                                ) : (
                                  <div className="space-y-3">
                                    {courseStudentFeedback.map((sfb: any) => (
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
                                            <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-[10px] font-mono font-bold shrink-0">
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

                          {/* Column 2: Administrator & Academy Course Notes */}
                          <div className="flex flex-col h-full">
                            <div className="flex-1 flex flex-col justify-between p-6 rounded-3xl bg-[#08080c] border border-white/[0.06] space-y-4">
                              <div className="space-y-4">
                                <div className="border-b border-white/[0.05] pb-3">
                                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                                    <MessageCircle size={16} className="text-indigo-400" />
                                    <span>Administrator Course Feedback &amp; Notes ({courseAdminFeedback.length})</span>
                                  </h3>
                                  <p className="text-[10px] text-white/40 mt-0.5">
                                    Official course-level feedback and notes shared by Academy Administration.
                                  </p>
                                </div>

                                {courseAdminFeedback.length === 0 ? (
                                  <div className="py-12 text-center rounded-2xl border border-dashed border-white/10 bg-white/[0.01] text-zinc-400 space-y-2">
                                    <MessageCircle size={22} className="mx-auto text-zinc-600" />
                                    <p className="text-xs">No administrator notes shared for this course yet.</p>
                                  </div>
                                ) : (
                                  <div className="space-y-3">
                                    {courseAdminFeedback.map((fb: any) => (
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
                                              <span className="px-2 py-0.5 rounded-full text-[9px] font-bold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                                                Official Note
                                              </span>
                                            </div>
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
                        </div>
                      )}
                    </div>
                  );
                }

                // Default Courses List View
                return (
                  <>
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <h3 className="text-base font-bold text-white">My Teaching Courses</h3>
                        <p className="text-xs text-white/40 mt-0.5">
                          Click on any course below to access its full workspace, syllabus, enrolled students, live sessions, resources, assignments, discussions, and feedback
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={handleOpenRequestCourse}
                        className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-bold transition-all shadow-md shadow-indigo-600/20 flex items-center gap-1.5 cursor-pointer self-start sm:self-center"
                      >
                        <Plus size={14} />
                        <span>Propose New Course</span>
                      </button>
                    </div>

                    {/* Proposed Courses Section (Pending Admin Review — Edit & Delete Enabled, Phase 4) */}
                    {proposedCourses.length > 0 && (
                      <div className="space-y-3 p-5 rounded-2xl bg-amber-500/[0.03] border border-amber-500/20 text-left">
                        <div className="flex items-center gap-2">
                          <Clock size={15} className="text-amber-400" />
                          <h4 className="text-xs font-bold text-amber-300 uppercase tracking-wider">
                            Pending Course Proposals ({proposedCourses.length})
                          </h4>
                        </div>
                        <p className="text-[11px] text-white/50">
                          These proposals are awaiting administrator approval. You may edit or delete a pending proposal before approval. Class scheduling unlocks once approved.
                        </p>
                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 pt-1 items-stretch">
                          {proposedCourses.map((req) => (
                            <div
                              key={req.id}
                              onClick={() => {
                                setSelectedCourseId(req.id);
                                setSelectedCourseSubTab("info");
                              }}
                              className="p-4 rounded-2xl bg-[#08080c] border border-amber-500/25 hover:border-amber-400/50 transition-all flex flex-col justify-between gap-3 cursor-pointer group"
                            >
                              <div className="space-y-3">
                                <CourseCoverImage
                                  src={req.image}
                                  alt={req.title}
                                  aspectClass="aspect-[16/10]"
                                  roundedClass="rounded-xl"
                                >
                                  <span className="absolute top-2.5 left-2.5 z-10 text-[9px] font-mono px-2 py-0.5 rounded-full bg-black/80 text-amber-300 border border-amber-500/30 font-bold uppercase">
                                    {req.code || "PROPOSAL"}
                                  </span>
                                  <span className="absolute top-2.5 right-2.5 z-10 text-[9px] font-mono px-2 py-0.5 rounded-full bg-amber-500/90 text-black font-bold">
                                    Pending Review
                                  </span>
                                </CourseCoverImage>

                                <div>
                                  <h5 className="text-sm font-bold text-white group-hover:text-amber-200 line-clamp-1">
                                    {req.title}
                                  </h5>
                                  <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono text-white/50 mt-1.5">
                                    <span>Price: <strong className="text-white">{req.price || "$199"}</strong></span>
                                    <span>Sessions: <strong className="text-white">{req.sessionsCount || 16}</strong></span>
                                    <span>Syllabus: <strong className="text-indigo-400">{Array.isArray(req.syllabus) ? req.syllabus.length : 0}</strong></span>
                                  </div>
                                </div>
                              </div>

                              <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-white/[0.06]" onClick={(e) => e.stopPropagation()}>
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={(e) => handleOpenEditProposal(req, e)}
                                    className="px-2.5 py-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.12] border border-white/10 text-white/80 hover:text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                                  >
                                    <Edit3 size={11} />
                                    <span>Edit</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setProposalToDelete(req)}
                                    className="px-2.5 py-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/25 text-rose-400 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                                  >
                                    <Trash2 size={11} />
                                    <span>Delete</span>
                                  </button>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedCourseId(req.id);
                                    setSelectedCourseSubTab("info");
                                  }}
                                  className="text-amber-300 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                                >
                                  Open <ChevronRight size={12} />
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Approved / Active Teaching Courses */}
                    {courses.length === 0 ? (
                      <div className="p-12 text-center rounded-2xl bg-white/[0.02] border border-white/[0.06] text-white/40 text-xs font-mono">
                        No approved courses have been assigned to your account yet. You can propose a new course above.
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 items-stretch">
                        {courses.map((course: any) => {
                          const courseStuCount = students.filter(
                            (s: any) => String(s.courseId) === String(course.id) || s.courseTitle === course.title
                          ).length || course.studentsCount || 0;
                          const courseSessCount = sessions.filter(
                            (sess: any) => String(sess.courseId) === String(course.id) || sess.courseTitle === course.title
                          ).length;
                          const syllabusCount = Array.isArray(course.syllabus) ? course.syllabus.length : 0;

                          return (
                            <div
                              key={course.id}
                              onClick={() => {
                                setSelectedCourseId(course.id);
                                setSelectedCourseSubTab("info");
                              }}
                              className="p-5 rounded-3xl bg-[#08080c] border border-white/[0.06] backdrop-blur-md flex flex-col justify-between gap-4 hover:border-indigo-500/40 transition-all text-left cursor-pointer group h-full"
                            >
                              <div className="space-y-3.5">
                                <CourseCoverImage
                                  src={course.image}
                                  alt={course.title}
                                  aspectClass="aspect-[16/10]"
                                  roundedClass="rounded-2xl"
                                >
                                  <span className="absolute top-2.5 left-2.5 z-10 text-[9px] font-mono uppercase px-2 py-0.5 rounded-full bg-black/80 text-indigo-300 border border-white/10 font-bold">
                                    {course.code}
                                  </span>
                                  <span className="absolute top-2.5 right-2.5 z-10 text-[9px] font-mono uppercase px-2 py-0.5 rounded-full bg-emerald-500/90 text-black font-bold">
                                    {course.status || "Approved"}
                                  </span>
                                  {course.pendingSyllabusRevision && (
                                    <span className="absolute bottom-2.5 left-2.5 z-10 text-[9px] font-mono px-2 py-0.5 rounded-md bg-amber-500/90 text-black font-bold">
                                      Syllabus Update Pending
                                    </span>
                                  )}
                                </CourseCoverImage>

                                <div>
                                  <h4 className="text-sm font-bold text-white group-hover:text-indigo-300 transition-colors line-clamp-1">
                                    {course.title}
                                  </h4>
                                  <p className="text-[11px] text-white/45 line-clamp-2 mt-1">
                                    {course.shortDescription || course.description || "Manage course curriculum, sessions, resources, and students."}
                                  </p>
                                </div>

                                <div className="space-y-1.5">
                                  <div className="flex justify-between text-[11px] font-mono text-white/50">
                                    <span>Curriculum Progress</span>
                                    <span className="text-white">{course.progress || 0}%</span>
                                  </div>
                                  <div className="w-full h-1.5 rounded-full bg-white/5 overflow-hidden">
                                    <div
                                      className="h-full bg-gradient-to-r from-indigo-500 to-emerald-400 rounded-full transition-all"
                                      style={{ width: `${course.progress || 0}%` }}
                                    />
                                  </div>
                                </div>
                              </div>

                              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-white/50 pt-3 border-t border-white/[0.05]">
                                <div className="flex items-center gap-2">
                                  <span>{courseStuCount} Students</span>
                                  <span>·</span>
                                  <span>{courseSessCount} Sessions</span>
                                  <span>·</span>
                                  <span className="text-indigo-400">{syllabusCount} Mod</span>
                                </div>
                                <span className="text-indigo-400 font-sans font-bold text-xs flex items-center gap-1 group-hover:translate-x-0.5 transition-transform">
                                  Workspace <ChevronRight size={13} />
                                </span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Rejected Course Proposals Section — Displayed at the END of Teacher Courses (Phase 6) */}
                    {rejectedCourses.length > 0 && (
                      <div className="space-y-3 p-5 rounded-3xl bg-rose-500/[0.04] border border-rose-500/35 text-left">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <AlertCircle size={16} className="text-rose-400" />
                            <h4 className="text-xs font-extrabold text-rose-300 uppercase tracking-wider">
                              Rejected Course Proposals ({rejectedCourses.length})
                            </h4>
                          </div>
                          <span className="text-[10px] font-mono text-rose-300/70">Action Required</span>
                        </div>
                        <p className="text-[11px] text-rose-200/70">
                          Review the administrator&apos;s feedback below. You can edit the proposal to resolve the issues and resubmit it for review, or delete it.
                        </p>

                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 pt-1 items-stretch">
                          {rejectedCourses.map((rej: any) => (
                            <div
                              key={rej.id}
                              onClick={() => {
                                setSelectedCourseId(rej.id);
                                setSelectedCourseSubTab("info");
                              }}
                              className="p-4 rounded-2xl bg-[#0c0709] border-2 border-rose-500/45 hover:border-rose-400/70 transition-all flex flex-col justify-between gap-3 cursor-pointer group"
                            >
                              <div className="space-y-3">
                                <CourseCoverImage
                                  src={rej.image}
                                  alt={rej.title}
                                  aspectClass="aspect-[16/10]"
                                  roundedClass="rounded-xl"
                                  className="border-rose-500/20"
                                >
                                  <span className="absolute top-2.5 left-2.5 z-10 text-[9px] font-mono px-2 py-0.5 rounded-full bg-black/80 text-rose-300 border border-rose-500/35 font-bold uppercase">
                                    {rej.code || "REJECTED"}
                                  </span>
                                  <span className="absolute top-2.5 right-2.5 z-10 text-[9px] font-mono px-2.5 py-0.5 rounded-full bg-rose-600 text-white font-bold uppercase">
                                    Rejected
                                  </span>
                                </CourseCoverImage>

                                <div className="space-y-2">
                                  <h5 className="text-sm font-bold text-white line-clamp-1">{rej.title}</h5>
                                  <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/25 space-y-1">
                                    <span className="text-[9px] font-mono uppercase text-rose-300 font-bold block">
                                      Rejection Reason {rej.rejectedAt ? `• ${new Date(rej.rejectedAt).toLocaleDateString()}` : ""}
                                    </span>
                                    <p className="text-xs text-rose-100 leading-relaxed">
                                      {rej.rejectionReason || "No reason recorded."}
                                    </p>
                                  </div>
                                </div>
                              </div>

                              <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-rose-500/20" onClick={(e) => e.stopPropagation()}>
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={(e) => handleOpenEditProposal(rej, e)}
                                    className="px-2.5 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                                  >
                                    <Edit3 size={11} />
                                    <span>Edit</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setProposalToDelete(rej)}
                                    className="px-2.5 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                                  >
                                    <Trash2 size={11} />
                                    <span>Delete</span>
                                  </button>
                                </div>
                                <button
                                  type="button"
                                  disabled={resubmittingCourseId === rej.id}
                                  onClick={(e) => handleResubmitRejectedCourse(rej, e)}
                                  className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-black text-[11px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                                >
                                  <RotateCcw size={11} />
                                  <span>{resubmittingCourseId === rej.id ? "Resubmitting..." : "Resubmit"}</span>
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </>
                );
              })()}
            </div>
          )}

          {/* TAB 3: STUDENTS */}
          {activeTab === "students" && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-white">Course Students</h3>
                  <p className="text-xs text-white/40 mt-0.5">Monitor academic standing, attendance rates, and progress</p>
                </div>

                <div className="relative w-full sm:w-64">
                  <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-white/40" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search student or course..."
                    className="w-full bg-white/[0.03] border border-white/10 rounded-xl pl-9 pr-3 py-1.5 text-xs text-white placeholder-white/30 focus:outline-none focus:border-indigo-500/50"
                  />
                </div>
              </div>

              {filteredStudents.length === 0 ? (
                <div className="p-12 text-center rounded-2xl bg-white/[0.02] border border-white/[0.06] text-white/40 text-xs font-mono">
                  {students.length === 0 ? "No students enrolled in your courses yet." : "No students match your search criteria."}
                </div>
              ) : (
                <div className="rounded-2xl border border-white/[0.06] bg-white/[0.02] backdrop-blur-md overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs text-white/80">
                      <thead className="bg-white/[0.02] border-b border-white/[0.06] text-white/40 uppercase font-mono text-[10px]">
                        <tr>
                          <th className="py-3 px-4">Student Name</th>
                          <th className="py-3 px-4">Enrolled Course</th>
                          <th className="py-3 px-4">Attendance</th>
                          <th className="py-3 px-4">Avg Score</th>
                          <th className="py-3 px-4">Progress</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/[0.04]">
                        {filteredStudents.map((stu) => (
                          <tr key={stu.id} className="hover:bg-white/[0.015] transition-colors">
                            <td className="py-3.5 px-4">
                              <p className="font-bold text-white">{stu.name}</p>
                              <p className="text-[10px] text-white/40 font-mono">{stu.email}</p>
                            </td>
                            <td className="py-3.5 px-4 font-mono text-white/70">{stu.courseTitle}</td>
                            <td className="py-3.5 px-4 font-mono text-emerald-400">{stu.attendance}%</td>
                            <td className="py-3.5 px-4 font-mono font-bold text-white">{stu.avgGrade} / 100</td>
                            <td className="py-3.5 px-4 font-mono text-white/60">{stu.progress}%</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 4: SESSIONS (ALIGNED WITH ADMIN COURSE LIVE CLASS SESSIONS + SCHEDULED JOIN WINDOW + EDIT/DELETE) */}
          {activeTab === "sessions" && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-white">Live Classroom Sessions</h3>
                  <p className="text-xs text-white/40 mt-0.5">Schedule, edit, and manage live lectures across your approved courses. Join links unlock automatically at the scheduled time.</p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setModalAlert(null);
                    setEditingSessionId(null);
                    setNewSessionData({
                      courseId: courses[0]?.id || "",
                      title: "",
                      description: "",
                      date: new Date().toISOString().split("T")[0],
                      time: "18:00",
                      duration: "1.5 hours",
                      link: "https://meet.google.com/new",
                      status: "Scheduled"
                    });
                    setShowCreateSessionModal(true);
                  }}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-bold transition-all shadow-md shadow-emerald-500/20 cursor-pointer self-start sm:self-center"
                >
                  <Plus size={14} />
                  <span>Schedule Session</span>
                </button>
              </div>

              {sessions.length === 0 ? (
                <div className="p-12 text-center rounded-2xl bg-white/[0.02] border border-white/[0.06] text-white/40 text-xs font-mono">
                  No live sessions scheduled.
                </div>
              ) : (
                <div className="rounded-2xl border border-white/[0.06] bg-white/[0.02] overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs text-white/80">
                      <thead className="bg-white/[0.03] border-b border-white/[0.06] text-white/40 uppercase font-mono text-[10px]">
                        <tr>
                          <th className="py-3 px-4">Session Title</th>
                          <th className="py-3 px-4">Course</th>
                          <th className="py-3 px-4">Date & Time</th>
                          <th className="py-3 px-4">Duration</th>
                          <th className="py-3 px-4">Status</th>
                          <th className="py-3 px-4">Class Link</th>
                          <th className="py-3 px-4 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/[0.04]">
                        {sessions.map((sess: any) => {
                          const avail = getSessionAvailability(sess);
                          const isJoining = joiningSessionId === String(sess.id);
                          return (
                            <tr key={sess.id} className="hover:bg-white/[0.02] transition-colors">
                              <td className="py-3.5 px-4">
                                <div className="font-bold text-white">{sess.title}</div>
                                {sess.description && (
                                  <div className="text-[11px] text-white/45 line-clamp-1 mt-0.5">
                                    {sess.description}
                                  </div>
                                )}
                              </td>
                              <td className="py-3.5 px-4 font-mono text-white/60">
                                {sess.courseTitle || "Course"}
                              </td>
                              <td className="py-3.5 px-4 font-mono text-white/75 whitespace-nowrap">
                                {sess.date} · <strong className="text-white">{sess.time}</strong>
                              </td>
                              <td className="py-3.5 px-4 font-mono text-white/60 whitespace-nowrap">
                                {sess.duration || "1.5 hours"}
                              </td>
                              <td className="py-3.5 px-4">
                                <span
                                  className={`text-[10px] font-mono uppercase px-2.5 py-0.5 rounded-full border font-bold ${
                                    avail.state === "live"
                                      ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/35"
                                      : sess.status === "Cancelled"
                                        ? "bg-rose-500/15 text-rose-300 border-rose-500/30"
                                        : "bg-cyan-500/15 text-cyan-300 border-cyan-500/30"
                                  }`}
                                >
                                  {avail.state === "live" ? "Live Now" : (sess.status || "Scheduled")}
                                </span>
                              </td>
                              <td className="py-3.5 px-4">
                                {sess.link ? (
                                  avail.canJoin ? (
                                    <button
                                      type="button"
                                      disabled={isJoining}
                                      onClick={() => handleJoinLiveSession(sess)}
                                      className="px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black text-[11px] font-bold inline-flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-50"
                                    >
                                      <Video size={12} />
                                      <span>{isJoining ? "Verifying..." : "Join Class"}</span>
                                      <ExternalLink size={10} />
                                    </button>
                                  ) : (
                                    <div className="space-y-1">
                                      <button
                                        type="button"
                                        disabled
                                        title={avail.message}
                                        className="px-3 py-1.5 rounded-xl bg-white/[0.04] border border-white/10 text-white/35 text-[11px] font-bold inline-flex items-center gap-1.5 cursor-not-allowed"
                                      >
                                        <Clock size={12} />
                                        <span>{avail.label || "Join Class"}</span>
                                      </button>
                                      <p className="text-[10px] text-amber-300/75 font-mono max-w-[200px]">
                                        {avail.message}
                                      </p>
                                    </div>
                                  )
                                ) : (
                                  <span className="text-[11px] font-mono text-white/35">No link set</span>
                                )}
                              </td>
                              <td className="py-3.5 px-4 text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => handleOpenEditSession(sess)}
                                    className="p-1.5 rounded-lg bg-white/[0.04] hover:bg-indigo-500/20 text-white/60 hover:text-indigo-300 border border-white/10 transition-colors cursor-pointer"
                                    title="Edit Session"
                                  >
                                    <Edit3 size={13} />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setSessionToDelete(sess)}
                                    className="p-1.5 rounded-lg bg-white/[0.04] hover:bg-rose-500/20 text-white/50 hover:text-rose-400 border border-white/10 transition-colors cursor-pointer"
                                    title="Delete Session"
                                  >
                                    <Trash2 size={13} />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 5: ASSIGNMENTS & GRADING (UNIFIED CARD DESIGN MATCHING RESOURCES + CLICK TO INSPECT & GRADE) */}
          {activeTab === "assignments" && (() => {
            const filteredAssignments = assignments.filter((ass: any) => {
              const matchesCourse =
                assignmentCourseFilter === "all" || String(ass.courseId) === String(assignmentCourseFilter);
              const q = assignmentSearchQuery.trim().toLowerCase();
              const matchesSearch =
                !q ||
                String(ass.title || "").toLowerCase().includes(q) ||
                String(ass.description || "").toLowerCase().includes(q) ||
                String(ass.courseTitle || "").toLowerCase().includes(q);
              return matchesCourse && matchesSearch;
            });

            return (
              <div className="space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h3 className="text-base font-bold text-white">Assignments & Grading</h3>
                    <p className="text-xs text-white/45 mt-0.5">
                      Create coursework with file attachments, then click any assignment card to inspect student submissions and assign grades.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setModalAlert(null);
                      setEditingAssignmentId(null);
                      setAssignmentFiles([]);
                      setExistingAssignmentAttachments([]);
                      setRemoveAttachmentIds([]);
                      setNewAssignmentData({
                        courseId: courses[0]?.id || "",
                        title: "",
                        description: "",
                        startDate: new Date().toISOString().split("T")[0],
                        dueDate: new Date(Date.now() + 7 * 86400000).toISOString().split("T")[0],
                        maxPoints: 100,
                        submissionType: "File",
                        status: "Published"
                      });
                      setShowCreateAssignmentModal(true);
                    }}
                    className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition-all shadow-md shadow-indigo-600/20 cursor-pointer shrink-0"
                  >
                    <Plus size={14} />
                    <span>Create Assignment</span>
                  </button>
                </div>

                {/* Search & Course Filter Bar */}
                <div className="p-3.5 rounded-2xl bg-[#08080c] border border-white/[0.06] flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                  <div className="relative flex-1">
                    <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-white/40 pointer-events-none" />
                    <input
                      type="text"
                      dir="auto"
                      value={assignmentSearchQuery}
                      onChange={(e) => setAssignmentSearchQuery(e.target.value)}
                      placeholder="Search assignments by title, description, or course..."
                      className="w-full bg-white/[0.03] border border-white/10 rounded-xl pl-9 pr-3 py-2 text-xs text-white placeholder:text-white/35 focus:outline-none focus:border-indigo-500/50"
                    />
                  </div>
                  {courses.length > 0 && (
                    <select
                      value={assignmentCourseFilter}
                      onChange={(e) => setAssignmentCourseFilter(e.target.value)}
                      className="bg-[#0d0e14] border border-white/10 rounded-xl px-3 py-2 text-xs text-white/85 focus:outline-none focus:border-indigo-500/50 sm:max-w-[240px]"
                    >
                      <option value="all" className="bg-[#0d0e14]">All Assigned Courses</option>
                      {courses.map((c: any) => (
                        <option key={c.id} value={c.id} className="bg-[#0d0e14]">
                          {c.title}
                        </option>
                      ))}
                    </select>
                  )}
                  <span className="text-[11px] font-mono text-white/45 px-2 shrink-0">
                    Showing <strong className="text-white">{filteredAssignments.length}</strong> of {assignments.length}
                  </span>
                </div>

                {assignments.length === 0 ? (
                  <div className="p-12 text-center rounded-2xl border border-dashed border-white/10 bg-white/[0.01] text-white/45 text-xs space-y-2">
                    <ClipboardList size={26} className="mx-auto text-white/25" />
                    <p>No assignments created yet.</p>
                  </div>
                ) : filteredAssignments.length === 0 ? (
                  <div className="p-12 text-center rounded-2xl border border-dashed border-white/10 bg-white/[0.01] text-white/45 text-xs space-y-3">
                    <Search size={24} className="mx-auto text-white/25" />
                    <p>No assignments match your search or course filter.</p>
                    <button
                      type="button"
                      onClick={() => {
                        setAssignmentSearchQuery("");
                        setAssignmentCourseFilter("all");
                      }}
                      className="px-3.5 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-xs text-white cursor-pointer"
                    >
                      Clear Filters
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 items-stretch">
                    {filteredAssignments.map((ass: any) => (
                      <div
                        key={ass.id}
                        onClick={() => handleOpenAssignmentDetails(ass)}
                        className="p-5 rounded-2xl bg-[#08080c] border border-white/[0.06] hover:border-indigo-500/40 transition-all flex flex-col justify-between gap-4 text-left cursor-pointer group"
                      >
                        <div className="space-y-2.5">
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <div className="h-9 w-9 rounded-xl border bg-indigo-500/15 text-indigo-300 border-indigo-500/30 flex items-center justify-center shrink-0">
                                <ClipboardList size={16} />
                              </div>
                              <div className="min-w-0">
                                <h4 dir="auto" className="text-xs font-bold text-white group-hover:text-indigo-300 transition-colors truncate">
                                  {ass.title}
                                </h4>
                                <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono text-white/45 mt-0.5">
                                  <span className="text-indigo-300 font-bold">Max {ass.maxPoints || 100} pts</span>
                                  <span>&bull; Due {ass.dueDate || "TBD"}</span>
                                </div>
                              </div>
                            </div>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[9px] font-mono font-bold shrink-0 ${
                                ass.status === "Draft"
                                  ? "bg-amber-500/15 text-amber-300 border border-amber-500/30"
                                  : ass.status === "Closed"
                                    ? "bg-white/10 text-white/55 border border-white/15"
                                    : "bg-emerald-500/15 text-emerald-400 border border-emerald-500/30"
                              }`}
                            >
                              {ass.status || "Published"}
                            </span>
                          </div>

                          {ass.courseTitle && (
                            <p className="text-[10px] text-indigo-300/80 font-mono truncate">{ass.courseTitle}</p>
                          )}

                          {ass.description && (
                            <p dir="auto" className="text-[11px] text-white/60 leading-relaxed line-clamp-3">
                              {ass.description}
                            </p>
                          )}

                          {Array.isArray(ass.attachments) && ass.attachments.length > 0 && (
                            <div className="flex flex-wrap gap-1.5 pt-0.5" onClick={(e) => e.stopPropagation()}>
                              {ass.attachments.map((att: any) => (
                                <button
                                  key={att.id}
                                  type="button"
                                  onClick={() => handleDownloadProtected(att.downloadUrl || att.fileUrl, att.fileName)}
                                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/[0.03] hover:bg-indigo-500/15 border border-white/10 text-[10px] font-sans text-cyan-300 cursor-pointer max-w-full"
                                >
                                  <Paperclip size={10} className="shrink-0" />
                                  <span dir="auto" className="max-w-[150px] truncate">{att.fileName}</span>
                                </button>
                              ))}
                            </div>
                          )}

                          <div className="grid grid-cols-2 gap-2 pt-1">
                            <div className="px-2.5 py-1.5 rounded-lg bg-white/[0.02] border border-white/[0.05] text-[10px] font-mono text-white/60">
                              Submitted: <strong className="text-white">{ass.submissionsCount ?? ass.submissions?.length ?? 0}</strong>
                              {ass.enrolledCount ? <span className="text-white/35"> / {ass.enrolledCount}</span> : null}
                            </div>
                            <div className="px-2.5 py-1.5 rounded-lg bg-white/[0.02] border border-white/[0.05] text-[10px] font-mono text-white/60">
                              Graded: <strong className="text-emerald-400">{ass.gradedCount ?? 0}</strong>
                            </div>
                          </div>
                        </div>

                        <div className="pt-3 border-t border-white/[0.04] flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleOpenAssignmentDetails(ass);
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-500/30 text-indigo-300 text-[11px] font-bold transition-all cursor-pointer"
                          >
                            <Award size={12} />
                            <span>View Submissions</span>
                          </button>
                          <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                            <button
                              type="button"
                              onClick={() => handleOpenEditAssignment(ass)}
                              className="p-1.5 rounded-lg bg-white/[0.04] hover:bg-indigo-500/20 text-white/60 hover:text-indigo-300 cursor-pointer"
                              title="Edit Assignment"
                            >
                              <Edit3 size={12} />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleWsDeleteAssignment(ass.id, ass.courseId)}
                              className="p-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 cursor-pointer"
                              title="Delete Assignment"
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })()}

          {/* TAB 6: GLOBAL TEACHER-TO-ADMIN SUPPORT TICKETS (STRICTLY SEPARATED FROM COURSE TICKETS) */}
          {activeTab === "discussions" && renderTeacherTicketsPanel("global", globalSupportTickets)}

          {/* TAB 7: MESSAGES & INBOX */}
          {activeTab === "messages" && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* Mail list */}
              <div className="lg:col-span-1 bg-[#08080c] border border-white/[0.06] rounded-3xl p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="font-sans text-base font-extrabold text-white">Instructor Messages</h3>
                  <span className="bg-indigo-500/20 border border-indigo-500/30 text-indigo-400 text-[10px] px-2 py-0.5 rounded-full font-bold">
                    {messages.filter(m => !m.read).length} Unread
                  </span>
                </div>
                <div className="relative">
                  <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-white/30" />
                  <input 
                    type="text"
                    placeholder="Search messages..."
                    value={messageSearch}
                    onChange={(e) => setMessageSearch(e.target.value)}
                    className="w-full bg-white/[0.02] border border-white/10 rounded-xl pl-9 pr-4 py-2 text-xs text-white placeholder-white/30 focus:outline-none focus:border-indigo-500/40 transition-all font-sans"
                  />
                </div>
                <div className="space-y-2">
                  {(() => {
                    const filtered = messages.filter(m => 
                      (m.subject && m.subject.toLowerCase().includes(messageSearch.toLowerCase())) ||
                      (m.from && m.from.toLowerCase().includes(messageSearch.toLowerCase())) ||
                      (m.body && m.body.toLowerCase().includes(messageSearch.toLowerCase()))
                    );
                    if (filtered.length === 0) {
                      return (
                        <div className="text-center py-8 text-white/30 text-xs font-sans">
                          No messages in instructor inbox.
                        </div>
                      );
                    }
                    return filtered.map((msg) => (
                      <button
                        key={msg.id}
                        onClick={() => {
                          setSelectedMessageId(msg.id);
                          setMessages(messages.map(m => m.id === msg.id ? { ...m, read: true } : m));
                          teacherApi.markMessageRead(msg.id).catch(() => {});
                        }}
                        className={`w-full p-3.5 rounded-2xl text-left border transition-all cursor-pointer ${
                          selectedMessageId === msg.id
                            ? "bg-white/[0.04] border-indigo-500/30"
                            : "bg-transparent border-transparent hover:bg-white/[0.02]"
                        }`}
                      >
                        <div className="flex items-center justify-between mb-1.5">
                          <span className="font-sans text-xs font-bold text-white block truncate max-w-[130px]">{msg.from}</span>
                          <span className="font-mono text-[9px] text-white/40">{msg.date}</span>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className={`font-sans text-xs block truncate ${msg.read ? "text-white/60 font-normal" : "text-white font-bold"}`}>
                            {msg.subject}
                          </span>
                          {msg.conversationStatus === "closed" && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-[9px] font-bold uppercase text-amber-300 shrink-0">
                              Closed
                            </span>
                          )}
                        </div>
                      </button>
                    ));
                  })()}
                </div>
              </div>

              {/* Message Details & Chat Conversation */}
              <div className="lg:col-span-2 bg-[#08080c] border border-white/[0.06] rounded-3xl p-6 flex flex-col h-[620px] text-left">
                {(() => {
                  const currentMsg = messages.find(m => m.id === selectedMessageId) || messages[0];
                  if (!currentMsg) return <div className="text-white/40 text-sm text-left m-auto">No message selected.</div>;
                  const isClosed = currentMsg.conversationStatus === "closed" || threadConversationStatus === "closed";
                  return (
                    <div className="flex flex-col h-full space-y-4">
                      {/* Thread Top Header */}
                      <div className="border-b border-white/[0.05] pb-3 shrink-0 flex items-center justify-between">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-sans text-xs text-indigo-400 font-bold">From: {currentMsg.from || "Administrator"}</span>
                            <span className="text-[10px] text-white/30 font-mono">({currentMsg.date || "Recent"})</span>
                          </div>
                          <h2 className="font-sans text-base font-extrabold text-white leading-tight mt-0.5">{currentMsg.subject}</h2>
                        </div>
                        <span className={`px-2.5 py-1 rounded-full text-[10px] font-mono font-bold border ${
                          isClosed
                            ? "bg-amber-500/15 text-amber-300 border-amber-500/30"
                            : "bg-indigo-500/15 text-indigo-300 border-indigo-500/30"
                        }`}>
                          {isClosed ? "Closed by Admin" : "Open Chat"}
                        </span>
                      </div>

                      {/* Scrollable Chat Messages Container */}
                      <div className="flex-1 overflow-y-auto space-y-3.5 pr-2 select-text scrollbar-thin scrollbar-thumb-white/10">
                        {/* Initial Root Message from Sender */}
                        <div className="flex flex-col items-start">
                          <div className="flex items-center gap-1.5 mb-1 px-1">
                            <span className="text-[10px] font-bold text-white/60">{currentMsg.from || "Administrator"}</span>
                            <span className="text-[9px] text-white/30 font-mono">{currentMsg.date}</span>
                          </div>
                          <div className="max-w-[85%] p-4 rounded-2xl rounded-tl-none bg-[#111116] border border-white/10 text-xs text-white/90 leading-relaxed whitespace-pre-line shadow-md">
                            {currentMsg.body || currentMsg.content}
                          </div>
                        </div>

                        {/* Thread Replies (Exchanged Messages in Chat Format) */}
                        {threadMessages
                          .filter(m => m.id !== currentMsg.id && m.content !== (currentMsg.body || currentMsg.content))
                          .map((m, idx) => (
                            <div
                              key={m.id || idx}
                              className={`flex flex-col ${m.isFromMe ? "items-end" : "items-start"}`}
                            >
                              <div className="flex items-center gap-1.5 mb-1 px-1">
                                <span className={`text-[10px] font-bold ${m.isFromMe ? "text-indigo-400" : "text-white/60"}`}>
                                  {m.isFromMe ? "You (Instructor)" : (m.senderName || "Administrator")}
                                </span>
                                <span className="text-[9px] text-white/30 font-mono">
                                  {m.timestamp ? String(m.timestamp).split("T")[0] : ""}
                                </span>
                              </div>
                              <div
                                className={`max-w-[85%] p-4 rounded-2xl text-xs leading-relaxed whitespace-pre-line shadow-md ${
                                  m.isFromMe
                                    ? "bg-gradient-to-br from-indigo-600 to-indigo-700 text-white rounded-tr-none border border-indigo-400/20"
                                    : "bg-[#111116] text-white/90 rounded-tl-none border border-white/10"
                                }`}
                              >
                                {m.content}
                              </div>
                            </div>
                          ))}
                        <div ref={chatEndRef} />
                      </div>

                      {/* Attachments (if available) */}
                      {currentMsg.attachments && currentMsg.attachments.length > 0 && (
                        <div className="pt-2 border-t border-white/[0.04] shrink-0">
                          <span className="text-[9px] text-white/40 font-mono uppercase tracking-wider block font-bold mb-1.5">Attachments</span>
                          <div className="flex flex-wrap gap-2">
                            {currentMsg.attachments.map((att: any, i: number) => (
                              <button
                                type="button"
                                key={i}
                                onClick={() => showToast(`Downloading "${att.name}"...`)}
                                className="flex items-center gap-1.5 text-[11px] text-indigo-400 hover:text-indigo-300 font-sans bg-white/[0.02] border border-white/10 rounded-lg px-2.5 py-1 cursor-pointer"
                              >
                                <FileText size={12} className="text-indigo-400" />
                                <span className="underline">{att.name}</span>
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Bottom Chat Composer or Closed Notice */}
                      <div className="pt-3 border-t border-white/[0.06] shrink-0">
                        {isClosed ? (
                          <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-200 text-xs flex items-center gap-2.5">
                            <AlertCircle size={15} className="text-amber-400 shrink-0" />
                            <span>This conversation has been closed by an administrator and can no longer receive replies.</span>
                          </div>
                        ) : (
                          <div className="flex gap-2">
                            <input
                              type="text"
                              value={teacherReplyText}
                              onChange={(e) => setTeacherReplyText(e.target.value)}
                              placeholder="Write your chat response to administrator..."
                              className="flex-1 bg-white/[0.03] border border-white/10 rounded-xl px-4 py-2.5 text-xs text-white placeholder-white/30 focus:outline-none focus:border-indigo-500/50 transition-all font-sans"
                              onKeyDown={(e) => {
                                if (e.key === "Enter" && teacherReplyText.trim()) {
                                  handleSendTeacherReply(currentMsg.id);
                                }
                              }}
                            />
                            <button
                              type="button"
                              disabled={isSendingTeacherReply || !teacherReplyText.trim()}
                              onClick={() => handleSendTeacherReply(currentMsg.id)}
                              className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white text-xs font-bold transition-all shadow-md shadow-indigo-600/20 cursor-pointer flex items-center gap-1.5"
                            >
                              <Send size={13} />
                              <span>{isSendingTeacherReply ? "Sending..." : "Send"}</span>
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })()}
              </div>
            </div>
          )}

          {/* TAB 8: RESOURCES (VISUAL & FUNCTIONAL PARITY WITH ADMIN RESOURCES + DIRECT LOCAL UPLOAD) */}
          {activeTab === "resources" && (() => {
            const courseScopedResources =
              globalResourceCourseFilter && globalResourceCourseFilter !== "all"
                ? resources.filter((r: any) => String(r.courseId || r.course_id || "") === String(globalResourceCourseFilter))
                : resources;
            const filteredGlobalResources = filterResourcesList(
              courseScopedResources,
              globalResourceSearch,
              globalResourceTypeFilter
            );

            return (
              <div className="space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h3 className="text-base font-bold text-white">Course Resources & Files</h3>
                    <p className="text-xs text-white/45 mt-0.5">
                      Upload, search, filter, and manage curriculum files for your assigned courses.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleOpenGlobalResourceModal()}
                    disabled={courses.length === 0}
                    className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white text-xs font-bold transition-all shadow-md shadow-indigo-600/20 cursor-pointer shrink-0"
                  >
                    <Upload size={14} />
                    <span>Upload Resource</span>
                  </button>
                </div>

                <ResourceFilterBar
                  searchQuery={globalResourceSearch}
                  onSearchChange={setGlobalResourceSearch}
                  selectedType={globalResourceTypeFilter}
                  onTypeChange={setGlobalResourceTypeFilter}
                  totalCount={resources.length}
                  filteredCount={filteredGlobalResources.length}
                  courseFilter={globalResourceCourseFilter}
                  onCourseFilterChange={setGlobalResourceCourseFilter}
                  courses={courses.map((c: any) => ({ id: String(c.id), title: c.title }))}
                />

                {resourcesLoadError && (
                  <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/25 text-rose-300 text-xs flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <AlertCircle size={15} className="shrink-0" />
                      <span>{resourcesLoadError}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => loadTeacherData()}
                      className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-[11px] font-bold cursor-pointer shrink-0"
                    >
                      Retry
                    </button>
                  </div>
                )}

                {isLoadingData && resources.length === 0 ? (
                  <div className="p-12 text-center rounded-3xl border border-white/10 bg-[#08080c] text-white/45 text-xs space-y-2">
                    <RefreshCw size={22} className="mx-auto text-indigo-400 animate-spin" />
                    <p>Loading course resources...</p>
                  </div>
                ) : resources.length === 0 ? (
                  <div className="p-12 text-center rounded-3xl border border-dashed border-white/10 bg-white/[0.01] text-white/45 text-xs space-y-3">
                    <FolderOpen size={26} className="mx-auto text-white/25" />
                    <p>No learning resources uploaded yet for your courses.</p>
                    {courses.length > 0 && (
                      <button
                        type="button"
                        onClick={() => handleOpenGlobalResourceModal()}
                        className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Upload size={13} />
                        <span>Upload First Resource</span>
                      </button>
                    )}
                  </div>
                ) : filteredGlobalResources.length === 0 ? (
                  <div className="p-12 text-center rounded-3xl border border-dashed border-white/10 bg-white/[0.01] text-white/45 text-xs space-y-3">
                    <Search size={24} className="mx-auto text-white/25" />
                    <p>No resources match your search or selected file-type filter.</p>
                    <button
                      type="button"
                      onClick={() => {
                        setGlobalResourceSearch("");
                        setGlobalResourceTypeFilter("all");
                        setGlobalResourceCourseFilter("all");
                      }}
                      className="px-3.5 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-xs text-white cursor-pointer"
                    >
                      Clear Filters
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 items-stretch">
                    {filteredGlobalResources.map((res: any) => {
                      const badge = getResourceIconBadge(res);
                      const BadgeIcon = badge.Icon;
                      return (
                        <div
                          key={res.id}
                          className="p-5 rounded-2xl bg-[#08080c] border border-white/[0.06] hover:border-white/15 transition-all flex flex-col justify-between gap-4 text-left"
                        >
                          <div className="space-y-2.5">
                            <div className="flex items-start justify-between gap-3">
                              <div className="flex items-center gap-2.5 min-w-0">
                                <div className={`h-9 w-9 rounded-xl border flex items-center justify-center shrink-0 ${badge.colorClass}`}>
                                  <BadgeIcon size={16} />
                                </div>
                                <div className="min-w-0">
                                  <h4 dir="auto" className="text-xs font-bold text-white truncate">
                                    {res.title}
                                  </h4>
                                  <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono text-white/45 mt-0.5">
                                    <span className="uppercase text-indigo-300 font-bold">{badge.label}</span>
                                    {res.fileSize && <span>&bull; {res.fileSize}</span>}
                                  </div>
                                </div>
                              </div>
                              <span
                                className={`px-2 py-0.5 rounded-full text-[9px] font-mono font-bold shrink-0 ${
                                  res.visibility === "Hidden"
                                    ? "bg-amber-500/15 text-amber-300 border border-amber-500/30"
                                    : "bg-emerald-500/15 text-emerald-400 border border-emerald-500/30"
                                }`}
                              >
                                {res.visibility || "Visible"}
                              </span>
                            </div>

                            {res.courseTitle && (
                              <p className="text-[10px] text-indigo-300/80 font-mono truncate">{res.courseTitle}</p>
                            )}

                            {res.fileName && (
                              <div
                                dir="auto"
                                title={res.fileName}
                                className="text-[11px] font-sans text-white/75 truncate bg-white/[0.02] border border-white/[0.05] rounded-lg px-2.5 py-1.5"
                              >
                                {res.fileName}
                              </div>
                            )}

                            {res.description && (
                              <p dir="auto" className="text-[11px] text-white/60 leading-relaxed line-clamp-3">
                                {res.description}
                              </p>
                            )}
                          </div>

                          <div className="pt-3 border-t border-white/[0.04] flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              {(res.hasUploadedFile || (res.downloadUrl && !/^https?:\/\//i.test(res.downloadUrl)) || res.fileUrl) && (
                                <button
                                  type="button"
                                  onClick={() => handleDownloadProtected(res.downloadUrl || res.fileUrl, res.fileName || res.title)}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 text-indigo-300 text-[11px] font-bold transition-all cursor-pointer"
                                >
                                  <Download size={12} />
                                  <span>Download</span>
                                </button>
                              )}
                              {res.externalUrl && (
                                <a
                                  href={res.externalUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 text-cyan-300 text-[11px] font-bold"
                                >
                                  <ExternalLink size={11} />
                                  <span>Link</span>
                                </a>
                              )}
                            </div>

                            <div className="flex items-center gap-1.5">
                              <span className="text-[9px] font-mono text-white/35">{res.uploadedAt || res.uploadDate || ""}</span>
                              <button
                                type="button"
                                onClick={() => handleOpenGlobalResourceModal(res)}
                                className="p-1.5 rounded-lg bg-white/[0.04] hover:bg-indigo-500/20 text-white/60 hover:text-indigo-300 transition-colors cursor-pointer"
                                title="Edit Resource"
                              >
                                <Edit3 size={12} />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteGlobalResource(res)}
                                className="p-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 transition-colors cursor-pointer"
                                title="Delete Resource"
                              >
                                <Trash2 size={12} />
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })()}

          {/* ========================================================================= */}
          {/* TAB 9: SETTINGS - 100% IDENTICAL TO STUDENT DASHBOARD SETTINGS SECTION    */}
          {/* ========================================================================= */}
          {activeTab === "settings" && (
            <div className="space-y-6 animate-fade-in pb-10 w-full font-sans">
              
              {/* Settings Header */}
              <div className="space-y-1.5 text-left pb-2">
                <span className="text-[10px] text-indigo-400 font-bold uppercase tracking-wider block font-mono">
                  Academic Portal Workspace
                </span>
                <h2 className="font-sans text-xl sm:text-2xl font-black text-white tracking-tight flex items-center gap-2">
                  <Settings className="text-indigo-400" size={24} />
                  <span>Portal Settings</span>
                </h2>
                <p className="text-xs text-white/40 max-w-2xl leading-relaxed">
                  Redesigned dashboard settings hub. Manage your secure instructor account, edit your academy profile metadata, configure portal aesthetics, and review sign-in activity.
                </p>
              </div>

              {/* Sub-tab Navigation - Identical to Student Dashboard */}
              <div className="sticky top-0 z-20 backdrop-blur-md bg-[#040407]/80 py-3 border-b border-white/[0.04] overflow-x-auto scrollbar-none flex items-center gap-1.5 transition-all">
                {[
                  { id: "Account", label: "Account", icon: User },
                  { id: "Profile", label: "Profile", icon: ClipboardList },
                  { id: "Appearance", label: "Appearance", icon: Palette },
                  { id: "Security", label: "Security", icon: Shield }
                ].map((tab) => {
                  const isActive = settingsActiveTab === tab.id;
                  const TabIcon = tab.icon;
                  return (
                    <button
                      key={tab.id}
                      onClick={() => setSettingsActiveTab(tab.id as any)}
                      className="relative px-4 py-2.5 rounded-xl text-xs font-bold tracking-wide transition-all shrink-0 cursor-pointer flex items-center gap-2"
                      style={{ WebkitTapHighlightColor: "transparent" }}
                    >
                      {isActive && (
                        <motion.div
                          layoutId="activeTeacherSettingsTabIndicator"
                          className="absolute inset-0 bg-indigo-600 rounded-xl shadow-lg shadow-indigo-600/20"
                          transition={{ type: "spring", stiffness: 380, damping: 30 }}
                        />
                      )}
                      <TabIcon size={14} className={`relative z-10 ${isActive ? "text-white" : "text-white/40"}`} />
                      <span className={`relative z-10 transition-colors duration-200 ${isActive ? "text-white" : "text-white/40 hover:text-white/80"}`}>
                        {tab.label}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Tab Content Panels */}
              <AnimatePresence mode="wait">
                <motion.div
                  key={settingsActiveTab}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  transition={{ duration: 0.2 }}
                  className="space-y-6"
                >
                  
                  {/* SUBTAB 1: ACCOUNT */}
                  {settingsActiveTab === "Account" && (
                    <div className="max-w-3xl mx-auto bg-[#08080c] border border-white/[0.06] rounded-3xl p-6 md:p-8 space-y-6 shadow-2xl relative overflow-hidden text-left font-sans">
                      <div className="absolute -right-20 -top-20 w-44 h-44 bg-indigo-500/[0.02] rounded-full blur-3xl" />
                      
                      <div className="border-b border-white/[0.05] pb-4 flex items-center justify-between">
                        <div className="space-y-1">
                          <h3 className="font-sans text-base font-black text-white">Instructor Account Information</h3>
                          <p className="text-xs text-white/40">Update your primary registration profile identifiers</p>
                        </div>
                        <span className="text-[9px] font-bold uppercase tracking-wider text-indigo-400 bg-indigo-500/5 px-2.5 py-1 rounded-full border border-indigo-500/10 font-mono">
                          Verifiable Profile
                        </span>
                      </div>

                      <form onSubmit={handleSaveAccount} className="space-y-5">
                        {/* Name Group */}
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          {/* First Name */}
                          <div className="space-y-1.5">
                            <label className="text-[10px] text-white/50 font-bold uppercase tracking-wider block font-sans">First Name</label>
                            <input
                              type="text"
                              required
                              value={firstName}
                              onChange={(e) => setFirstName(e.target.value)}
                              className={`w-full bg-white/[0.01] hover:bg-white/[0.02] border rounded-2xl px-4 py-3 text-xs text-white placeholder-white/30 focus:outline-none transition-all ${
                                accountSubmittedErrors.firstName 
                                  ? "border-rose-500/40 focus:border-rose-500" 
                                  : "border-white/10 focus:border-indigo-500/50"
                              }`}
                              placeholder="Instructor"
                            />
                            {accountSubmittedErrors.firstName && (
                              <p className="text-[10px] text-rose-400 font-sans mt-1 animate-fade-in">⚠️ {accountSubmittedErrors.firstName}</p>
                            )}
                          </div>

                          {/* Last Name */}
                          <div className="space-y-1.5">
                            <label className="text-[10px] text-white/50 font-bold uppercase tracking-wider block font-sans">Last Name</label>
                            <input
                              type="text"
                              required
                              value={lastName}
                              onChange={(e) => setLastName(e.target.value)}
                              className={`w-full bg-white/[0.01] hover:bg-white/[0.02] border rounded-2xl px-4 py-3 text-xs text-white placeholder-white/30 focus:outline-none transition-all ${
                                accountSubmittedErrors.lastName 
                                  ? "border-rose-500/40 focus:border-rose-500" 
                                  : "border-white/10 focus:border-indigo-500/50"
                              }`}
                              placeholder="Name"
                            />
                            {accountSubmittedErrors.lastName && (
                              <p className="text-[10px] text-rose-400 font-sans mt-1 animate-fade-in">⚠️ {accountSubmittedErrors.lastName}</p>
                            )}
                          </div>
                        </div>

                        {/* Username Field */}
                        <div className="space-y-2 bg-[#0c0c14]/50 border border-white/[0.03] p-4 rounded-2xl">
                          <div className="flex items-center justify-between">
                            <label className="text-[10px] text-white/50 font-bold uppercase tracking-wider block font-sans">Username handle</label>
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-bold bg-emerald-500/5 text-emerald-400 border border-emerald-500/10">
                              Editable
                            </span>
                          </div>

                          <input
                            type="text"
                            value={username}
                            onChange={(e) => setUsername(e.target.value.replace(/\s/g, ""))}
                            className="w-full bg-white/[0.01] hover:bg-white/[0.02] border border-white/10 focus:border-indigo-500/50 rounded-2xl px-4 py-3 text-xs text-white placeholder-white/30 focus:outline-none transition-all"
                            placeholder="instructor_handle"
                          />
                        </div>

                        {/* Email Address */}
                        <div className="space-y-1.5">
                          <label className="text-[10px] text-white/50 font-bold uppercase tracking-wider block font-sans">Email Address</label>
                          <input
                            type="email"
                            required
                            value={emailAddress}
                            onChange={(e) => setEmailAddress(e.target.value)}
                            className={`w-full bg-white/[0.01] hover:bg-white/[0.02] border rounded-2xl px-4 py-3 text-xs text-white placeholder-white/30 focus:outline-none transition-all ${
                              accountSubmittedErrors.email
                                ? "border-rose-500/40 focus:border-rose-500" 
                                : "border-white/10 focus:border-indigo-500/50"
                            }`}
                            placeholder="instructor@academy.edu"
                          />
                          {accountSubmittedErrors.email && (
                            <p className="text-[10px] text-rose-400 font-sans mt-1 animate-fade-in">⚠️ {accountSubmittedErrors.email}</p>
                          )}
                        </div>

                        {/* Phone Number Group (Iran fixed) */}
                        <div className="space-y-1.5">
                          <label className="text-[10px] text-white/50 font-bold uppercase tracking-wider block font-sans">Phone Number</label>
                          <div className="flex gap-3">
                            <div className="flex items-center justify-center bg-[#0c0c14] border border-white/10 rounded-2xl px-4 py-3 text-xs text-white/80 font-sans h-11 shrink-0 select-none">
                              🇮🇷 +98 (Iran)
                            </div>
                            <input
                              type="text"
                              required
                              value={phoneNumber}
                              onChange={(e) => setPhoneNumber(e.target.value.replace(/\D/g, ""))}
                              className={`w-full bg-white/[0.01] hover:bg-white/[0.02] border rounded-2xl px-4 py-3 text-xs text-white placeholder-white/30 focus:outline-none transition-all h-11 ${
                                accountSubmittedErrors.phoneNumber 
                                  ? "border-rose-500/40 focus:border-rose-500" 
                                  : "border-white/10 focus:border-indigo-500/50"
                              }`}
                              placeholder="9123456789"
                            />
                          </div>
                          {accountSubmittedErrors.phoneNumber && (
                            <p className="text-[10px] text-rose-400 font-sans mt-1 animate-fade-in">⚠️ {accountSubmittedErrors.phoneNumber}</p>
                          )}
                        </div>

                        {/* Submit Button */}
                        <div className="pt-4 border-t border-white/[0.04] flex items-center justify-end">
                          <button
                            type="submit"
                            disabled={isSavingAccount}
                            className="flex items-center gap-2 px-6 py-3 rounded-2xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs shadow-lg shadow-indigo-600/20 transition-all cursor-pointer disabled:opacity-50"
                          >
                            <Save size={14} />
                            <span>{isSavingAccount ? "Saving..." : "Save Changes"}</span>
                          </button>
                        </div>
                      </form>
                    </div>
                  )}

                  {/* SUBTAB 2: PROFILE */}
                  {settingsActiveTab === "Profile" && (
                    <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 text-left items-start animate-fade-in font-sans">
                      {/* Profile Photo Card */}
                      <div className="xl:col-span-1 bg-[#08080c] border border-white/[0.06] rounded-3xl p-6 space-y-6 shadow-2xl relative overflow-hidden">
                        <div className="absolute -right-20 -top-20 w-44 h-44 bg-indigo-500/[0.02] rounded-full blur-3xl" />
                        
                        <div className="border-b border-white/[0.05] pb-4">
                          <h3 className="font-sans text-sm font-black text-white">Profile Photo</h3>
                          <p className="text-[10px] text-white/40 mt-0.5">Customize your instructor profile card image</p>
                        </div>

                        {/* Avatar Display */}
                        <div className="flex flex-col items-center justify-center space-y-5">
                          <div className="relative group">
                            <div className="h-32 w-32 rounded-full border-2 border-white/10 overflow-hidden bg-zinc-950 flex items-center justify-center relative shadow-inner">
                              {draftProfilePic ? (
                                <img
                                  src={draftProfilePic}
                                  alt="Profile Preview"
                                  className="h-full w-full object-cover transition-transform duration-300"
                                />
                              ) : (
                                <div className="h-full w-full bg-indigo-500/10 flex items-center justify-center text-indigo-400 text-3xl font-black font-sans">
                                  {teacherAvatarInitial}
                                </div>
                              )}

                              {isPhotoUploading && (
                                <div className="absolute inset-0 bg-black/85 backdrop-blur-sm flex flex-col items-center justify-center p-3 text-center space-y-2 z-10">
                                  <RefreshCw size={20} className="animate-spin text-indigo-400" />
                                  <div className="w-full bg-white/10 rounded-full h-1 overflow-hidden">
                                    <div 
                                      className="bg-indigo-500 h-1 rounded-full transition-all duration-300"
                                      style={{ width: `${photoUploadProgress}%` }}
                                    />
                                  </div>
                                  <span className="text-[9px] font-bold text-white/80 uppercase">Uploading {photoUploadProgress}%</span>
                                </div>
                              )}
                            </div>

                            {draftProfilePic && !isPhotoUploading && (
                              <button
                                type="button"
                                onClick={handleRemoveAvatar}
                                className="absolute -bottom-1 -right-1 p-2 bg-rose-500 hover:bg-rose-600 text-white rounded-full border border-rose-600/30 hover:scale-105 active:scale-95 transition-all shadow-lg cursor-pointer"
                                title="Remove Photo"
                              >
                                <Trash2 size={12} />
                              </button>
                            )}
                          </div>

                          {/* Drag & Drop Upload Zone */}
                          <div
                            onDragOver={(e) => {
                              e.preventDefault();
                              setDragOver(true);
                            }}
                            onDragLeave={() => setDragOver(false)}
                            onDrop={(e) => {
                              e.preventDefault();
                              setDragOver(false);
                              const file = e.dataTransfer.files?.[0];
                              if (file) handleUploadAvatarFile(file);
                            }}
                            onClick={() => {
                              const input = document.createElement("input");
                              input.type = "file";
                              input.accept = ".jpg,.jpeg,.png,.webp";
                              input.onchange = (e: any) => {
                                const file = e.target.files?.[0];
                                if (file) handleUploadAvatarFile(file);
                              };
                              input.click();
                            }}
                            className={`w-full border-2 border-dashed rounded-2xl p-4 transition-all cursor-pointer text-center space-y-1.5 select-none ${
                              dragOver
                                ? "border-indigo-500 bg-indigo-500/[0.04]"
                                : "border-white/10 hover:border-white/20 hover:bg-white/[0.01]"
                            }`}
                          >
                            <div className="h-8 w-8 rounded-full bg-white/[0.03] border border-white/10 flex items-center justify-center mx-auto text-white/60">
                              <Camera size={14} />
                            </div>
                            <div className="space-y-0.5">
                              <p className="font-sans text-[11px] font-bold text-white/80">Drag and drop photo here</p>
                              <p className="font-sans text-[9px] text-white/40">JPG, PNG, WEBP • Max 2 MB</p>
                            </div>
                          </div>

                          {photoError && (
                            <p className="text-[10px] text-rose-400 text-center font-sans font-bold leading-normal bg-rose-500/[0.04] border border-rose-500/10 px-3 py-1.5 rounded-xl w-full">
                              ⚠️ {photoError}
                            </p>
                          )}
                        </div>
                      </div>

                      {/* Bio & Department Card */}
                      <div className="xl:col-span-2 bg-[#08080c] border border-white/[0.06] rounded-3xl p-6 md:p-8 space-y-6 shadow-2xl relative overflow-hidden">
                        <div className="absolute -right-20 -top-20 w-44 h-44 bg-indigo-500/[0.02] rounded-full blur-3xl" />
                        
                        <div className="border-b border-white/[0.05] pb-4">
                          <h3 className="font-sans text-base font-black text-white">Public Profile Settings</h3>
                          <p className="text-xs text-white/40">Customize how your public bio and credentials appear in the faculty directory</p>
                        </div>

                        <div className="space-y-5">
                          {/* Specialization / Department */}
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div className="space-y-1.5">
                              <label className="text-[10px] text-white/50 font-bold uppercase tracking-wider block font-sans">
                                Specialization
                              </label>
                              <input
                                type="text"
                                value={specialization}
                                onChange={(e) => setSpecialization(e.target.value)}
                                placeholder="e.g. Full-Stack Web Development & DevOps"
                                className="w-full bg-white/[0.01] hover:bg-white/[0.02] border border-white/10 focus:border-indigo-500/50 rounded-2xl px-4 py-3 text-xs text-white placeholder-white/30 focus:outline-none transition-all"
                              />
                            </div>
                            <div className="space-y-1.5">
                              <label className="text-[10px] text-white/50 font-bold uppercase tracking-wider block font-sans">
                                Department / Faculty
                              </label>
                              <input
                                type="text"
                                value={department}
                                onChange={(e) => setDepartment(e.target.value)}
                                placeholder="e.g. Computer Science & Software Engineering"
                                className="w-full bg-white/[0.01] hover:bg-white/[0.02] border border-white/10 focus:border-indigo-500/50 rounded-2xl px-4 py-3 text-xs text-white placeholder-white/30 focus:outline-none transition-all"
                              />
                            </div>
                          </div>

                          {/* Biography Textarea */}
                          <div className="space-y-2">
                            <div className="flex justify-between items-center">
                              <label className="text-[10px] text-white/50 font-bold uppercase tracking-wider block font-sans">
                                Biography & Experience
                              </label>
                              <span className={`text-[10px] font-mono font-bold ${draftBio.length >= 300 ? "text-rose-400" : "text-white/40"}`}>
                                {draftBio.length} / 300
                              </span>
                            </div>
                            
                            <textarea
                              ref={bioTextareaRef}
                              rows={4}
                              maxLength={300}
                              value={draftBio}
                              onChange={(e) => setDraftBio(e.target.value)}
                              placeholder="Brief academic biography and teaching philosophy..."
                              className="w-full bg-white/[0.01] hover:bg-white/[0.02] focus:bg-white/[0.02] border border-white/10 rounded-2xl px-4 py-3.5 text-xs text-white placeholder-white/20 focus:outline-none focus:border-indigo-500/50 transition-all font-sans resize-none"
                            />
                          </div>

                          {/* Directory Preview Card */}
                          <div className="pt-2 border-t border-white/[0.04]">
                            <span className="text-[9px] font-bold text-white/30 tracking-widest uppercase block mb-2">DIRECTORY PREVIEW CARD</span>
                            <div className="p-4 rounded-2xl bg-white/[0.01] border border-white/[0.04] flex items-start gap-4">
                              <div className="h-12 w-12 rounded-full border border-white/10 bg-indigo-500/10 flex items-center justify-center overflow-hidden shrink-0 relative">
                                {draftProfilePic ? (
                                  <img 
                                    src={draftProfilePic} 
                                    alt="Avatar" 
                                    className="h-full w-full object-cover"
                                  />
                                ) : (
                                  <span className="text-xs font-bold text-indigo-400">
                                    {teacherAvatarInitial}
                                  </span>
                                )}
                              </div>
                              <div className="space-y-1">
                                <span className="font-sans text-xs font-black text-white block">{teacherDisplayName}</span>
                                <span className="text-[9px] font-mono text-indigo-400 block uppercase font-bold">
                                  {specialization || "Academy Instructor"}
                                </span>
                                <p className="text-[10px] text-white/50 leading-relaxed italic">
                                  "{draftBio || "No biography provided yet."}"
                                </p>
                              </div>
                            </div>
                          </div>

                          {/* Save Button */}
                          <div className="pt-2 flex justify-end">
                            <button
                              type="button"
                              onClick={handleSaveProfileMetadata}
                              disabled={isSavingProfileTab}
                              className="flex items-center gap-2 px-6 py-3 rounded-2xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs shadow-lg shadow-indigo-600/20 transition-all cursor-pointer disabled:opacity-50"
                            >
                              <Save size={14} />
                              <span>{isSavingProfileTab ? "Saving..." : "Save Profile Details"}</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* SUBTAB 3: APPEARANCE */}
                  {settingsActiveTab === "Appearance" && (
                    <div className="bg-[#08080c] border border-white/[0.06] rounded-3xl p-6 md:p-8 max-w-3xl mx-auto space-y-6 text-left shadow-2xl relative overflow-hidden font-sans animate-fade-in">
                      <div className="absolute -right-20 -top-20 w-44 h-44 bg-indigo-500/[0.02] rounded-full blur-3xl" />
                      
                      <div className="border-b border-white/[0.05] pb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                        <div className="space-y-1">
                          <span className="text-[9px] text-indigo-400 font-bold uppercase tracking-wider block font-mono">Portal Theme Engine</span>
                          <h3 className="font-sans text-base font-black text-white">Interface Look and Feel</h3>
                          <p className="text-xs text-white/40">Adjust background color accents and light/dark density modes</p>
                        </div>
                        <span className="text-[10px] self-start sm:self-center font-bold uppercase text-white/40 bg-white/[0.03] px-3 py-1 rounded-full border border-white/[0.05]">
                          Theme Settings
                        </span>
                      </div>

                      {/* Theme Selection - Modern Horizontal Row identical to student */}
                      <div className="space-y-4 pt-2">
                        <span className="text-[10px] text-white/50 font-bold uppercase tracking-wider block">Visual Theme Selector</span>
                        <div className="grid grid-cols-3 gap-3">
                          {[
                            { id: "dark", label: "Dark Mode", icon: Moon },
                            { id: "light", label: "Light Mode", icon: Sun },
                            { id: "system", label: "System Sync", icon: Monitor }
                          ].map((item) => {
                            const isSel = draftTheme === item.id;
                            const Icon = item.icon;
                            return (
                              <button
                                type="button"
                                key={item.id}
                                onClick={() => setDraftTheme(item.id as any)}
                                className={`flex flex-col sm:flex-row items-center justify-center gap-2.5 p-4 rounded-2xl border text-center sm:text-left transition-all cursor-pointer ${
                                  isSel
                                    ? "bg-indigo-600 border-indigo-500 shadow-lg shadow-indigo-600/10 text-white"
                                    : "bg-white/[0.01] hover:bg-white/[0.02] border-white/[0.06] text-white/50 hover:text-white/80"
                                }`}
                              >
                                <Icon size={16} className={isSel ? "text-white" : "text-white/60"} />
                                <span className="text-xs font-bold font-sans">{item.label}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* SUBTAB 4: SECURITY */}
                  {settingsActiveTab === "Security" && (
                    <div className="max-w-3xl mx-auto bg-[#08080c] border border-white/[0.06] rounded-3xl p-6 md:p-8 space-y-6 shadow-2xl relative overflow-hidden text-left font-sans animate-fade-in">
                      <div className="absolute -right-20 -top-20 w-44 h-44 bg-indigo-500/[0.02] rounded-full blur-3xl" />
                      
                      <div className="border-b border-white/[0.05] pb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                        <div className="space-y-1">
                          <h3 className="font-sans text-base font-black text-white">Credential Change</h3>
                          <p className="text-xs text-white/40">Secure your instructor profile with a complex master password</p>
                        </div>
                        
                        {/* Authentication Switcher */}
                        <div className="flex bg-white/[0.02] border border-white/[0.05] p-1 rounded-xl items-center shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setIsGoogleAccount(false);
                              setSecCurrentPassword("");
                              setSecNewPassword("");
                              setSecConfirmPassword("");
                            }}
                            className={`px-3 py-1.5 rounded-lg text-[10px] font-bold tracking-wide transition-all ${
                              !isGoogleAccount ? "bg-indigo-600 text-white shadow" : "text-white/40 hover:text-white/70"
                            }`}
                          >
                            Standard
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setIsGoogleAccount(true);
                              setSecCurrentPassword("");
                              setSecNewPassword("");
                              setSecConfirmPassword("");
                            }}
                            className={`px-3 py-1.5 rounded-lg text-[10px] font-bold tracking-wide transition-all ${
                              isGoogleAccount ? "bg-indigo-600 text-white shadow" : "text-white/40 hover:text-white/70"
                            }`}
                          >
                            Google SSO
                          </button>
                        </div>
                      </div>

                      {isGoogleAccount ? (
                        <div className="p-6 rounded-2xl bg-white/[0.015] border border-white/[0.04] text-center space-y-3">
                          <Shield size={32} className="mx-auto text-indigo-400" />
                          <h4 className="text-sm font-bold text-white">Managed via Google SSO</h4>
                          <p className="text-xs text-white/40 max-w-sm mx-auto">
                            Your instructor account credentials are authenticate-managed via OAuth 2.0. Password rotations must occur directly through your Google account security portal.
                          </p>
                        </div>
                      ) : (
                        <form onSubmit={handleSavePassword} className="space-y-4">
                          {/* Current Password */}
                          <div className="space-y-1.5">
                            <label className="text-[10px] text-white/50 font-bold uppercase tracking-wider block font-sans">
                              Current Password
                            </label>
                            <div className="relative">
                              <input
                                type={secShowCurrent ? "text" : "password"}
                                required
                                value={secCurrentPassword}
                                onChange={(e) => setSecCurrentPassword(e.target.value)}
                                placeholder="••••••••••••"
                                className="w-full bg-white/[0.01] hover:bg-white/[0.02] border border-white/10 focus:border-indigo-500/50 rounded-2xl px-4 py-3 pr-10 text-xs text-white placeholder-white/30 focus:outline-none transition-all"
                              />
                              <button
                                type="button"
                                onClick={() => setSecShowCurrent(!secShowCurrent)}
                                className="absolute right-3 top-1/2 -translate-y-1/2 text-white/40 hover:text-white"
                              >
                                {secShowCurrent ? <EyeOff size={14} /> : <Eye size={14} />}
                              </button>
                            </div>
                          </div>

                          {/* New Password & Confirm Password in 2 cols */}
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div className="space-y-1.5">
                              <label className="text-[10px] text-white/50 font-bold uppercase tracking-wider block font-sans">
                                New Password
                              </label>
                              <div className="relative">
                                <input
                                  type={secShowNew ? "text" : "password"}
                                  required
                                  value={secNewPassword}
                                  onChange={(e) => setSecNewPassword(e.target.value)}
                                  placeholder="••••••••••••"
                                  className="w-full bg-white/[0.01] hover:bg-white/[0.02] border border-white/10 focus:border-indigo-500/50 rounded-2xl px-4 py-3 pr-10 text-xs text-white placeholder-white/30 focus:outline-none transition-all"
                                />
                                <button
                                  type="button"
                                  onClick={() => setSecShowNew(!secShowNew)}
                                  className="absolute right-3 top-1/2 -translate-y-1/2 text-white/40 hover:text-white"
                                >
                                  {secShowNew ? <EyeOff size={14} /> : <Eye size={14} />}
                                </button>
                              </div>
                            </div>

                            <div className="space-y-1.5">
                              <label className="text-[10px] text-white/50 font-bold uppercase tracking-wider block font-sans">
                                Confirm New Password
                              </label>
                              <div className="relative">
                                <input
                                  type={secShowConfirm ? "text" : "password"}
                                  required
                                  value={secConfirmPassword}
                                  onChange={(e) => setSecConfirmPassword(e.target.value)}
                                  placeholder="••••••••••••"
                                  className="w-full bg-white/[0.01] hover:bg-white/[0.02] border border-white/10 focus:border-indigo-500/50 rounded-2xl px-4 py-3 pr-10 text-xs text-white placeholder-white/30 focus:outline-none transition-all"
                                />
                                <button
                                  type="button"
                                  onClick={() => setSecShowConfirm(!secShowConfirm)}
                                  className="absolute right-3 top-1/2 -translate-y-1/2 text-white/40 hover:text-white"
                                >
                                  {secShowConfirm ? <EyeOff size={14} /> : <Eye size={14} />}
                                </button>
                              </div>
                            </div>
                          </div>

                          {/* Submit Button */}
                          <div className="pt-4 border-t border-white/[0.04] flex justify-end">
                            <button
                              type="submit"
                              disabled={isSavingSecurity}
                              className="flex items-center gap-2 px-6 py-3 rounded-2xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs shadow-lg shadow-indigo-600/20 transition-all cursor-pointer disabled:opacity-50"
                            >
                              <Key size={14} />
                              <span>{isSavingSecurity ? "Updating..." : "Update Password"}</span>
                            </button>
                          </div>
                        </form>
                      )}
                    </div>
                  )}

                </motion.div>
              </AnimatePresence>

            </div>
          )}

        </div>
      </main>

      {/* CREATE / EDIT SESSION MODAL */}
      <AnimatePresence>
        {showCreateSessionModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-full max-w-md bg-[#090a0d] border border-white/10 rounded-2xl p-6 space-y-4 shadow-2xl text-left font-sans"
            >
              <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <Calendar size={16} className="text-cyan-400" />
                  <span>{editingSessionId ? "Edit Live Session" : "Schedule New Live Session"}</span>
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    setShowCreateSessionModal(false);
                    setEditingSessionId(null);
                    setModalAlert(null);
                  }}
                  className="text-white/40 hover:text-white cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>

              {modalAlert && (
                <div
                  className={`p-3 rounded-xl border text-xs font-bold flex items-center gap-2 ${
                    modalAlert.type === "error"
                      ? "bg-red-500/15 border-red-500/30 text-red-400"
                      : "bg-emerald-500/15 border-emerald-500/30 text-emerald-400"
                  }`}
                >
                  {modalAlert.type === "error" ? <AlertCircle size={15} /> : <CheckCircle2 size={15} />}
                  <span>{modalAlert.text}</span>
                </div>
              )}

              <form onSubmit={handleCreateSession} className="space-y-3 text-xs">
                <div>
                  <label className="text-white/70 block mb-1">Associated Course</label>
                  <select
                    disabled={Boolean(editingSessionId)}
                    value={newSessionData.courseId || courses[0]?.id || ""}
                    onChange={(e) => setNewSessionData({ ...newSessionData, courseId: e.target.value })}
                    className="w-full bg-white/[0.03] border border-white/10 rounded-xl px-3 py-2 text-white disabled:opacity-60"
                  >
                    {courses.map((c) => (
                      <option key={c.id} value={c.id} className="bg-[#121318]">
                        {c.title}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-white/70 block mb-1">Session Title *</label>
                  <input
                    type="text"
                    value={newSessionData.title}
                    onChange={(e) => setNewSessionData({ ...newSessionData, title: e.target.value })}
                    placeholder="e.g. React Architecture & Custom Hooks Deep Dive"
                    required
                    className="w-full bg-white/[0.03] border border-white/10 rounded-xl px-3 py-2 text-white"
                  />
                </div>

                <div>
                  <label className="text-white/70 block mb-1">Session Agenda / Notes</label>
                  <textarea
                    rows={2}
                    value={newSessionData.description}
                    onChange={(e) => setNewSessionData({ ...newSessionData, description: e.target.value })}
                    placeholder="Optional topics covered in this live class..."
                    className="w-full bg-white/[0.03] border border-white/10 rounded-xl px-3 py-2 text-white"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-white/70 block mb-1">Date *</label>
                    <input
                      type="date"
                      value={newSessionData.date}
                      onChange={(e) => setNewSessionData({ ...newSessionData, date: e.target.value })}
                      required
                      className="w-full bg-white/[0.03] border border-white/10 rounded-xl px-3 py-2 text-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="text-white/70 block mb-1">Scheduled Time *</label>
                    <input
                      type="time"
                      value={newSessionData.time}
                      onChange={(e) => setNewSessionData({ ...newSessionData, time: e.target.value })}
                      required
                      className="w-full bg-white/[0.03] border border-white/10 rounded-xl px-3 py-2 text-white font-mono"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-white/70 block mb-1">Duration</label>
                    <input
                      type="text"
                      value={newSessionData.duration}
                      onChange={(e) => setNewSessionData({ ...newSessionData, duration: e.target.value })}
                      placeholder="e.g. 1.5 hours or 90 min"
                      className="w-full bg-white/[0.03] border border-white/10 rounded-xl px-3 py-2 text-white font-mono"
                    />
                  </div>
                  {editingSessionId && (
                    <div>
                      <label className="text-white/70 block mb-1">Status</label>
                      <select
                        value={newSessionData.status}
                        onChange={(e) => setNewSessionData({ ...newSessionData, status: e.target.value })}
                        className="w-full bg-zinc-900 border border-white/10 rounded-xl px-3 py-2 text-white"
                      >
                        <option value="Scheduled">Scheduled</option>
                        <option value="Live">Live</option>
                        <option value="Completed">Completed</option>
                        <option value="Cancelled">Cancelled</option>
                      </select>
                    </div>
                  )}
                </div>

                <div>
                  <label className="text-white/70 block mb-1">Session URL (Google Meet, Zoom, etc.)</label>
                  <input
                    type="url"
                    value={newSessionData.link}
                    onChange={(e) => setNewSessionData({ ...newSessionData, link: e.target.value })}
                    placeholder="https://meet.google.com/..."
                    className="w-full bg-white/[0.03] border border-white/10 rounded-xl px-3 py-2 text-white font-mono"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-3 border-t border-white/[0.05]">
                  <button
                    type="button"
                    onClick={() => {
                      setShowCreateSessionModal(false);
                      setEditingSessionId(null);
                      setModalAlert(null);
                    }}
                    className="px-4 py-2 rounded-xl text-xs text-white/60 hover:text-white cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-black font-bold text-xs cursor-pointer"
                  >
                    {editingSessionId ? "Update Session" : "Save Session"}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* CREATE / EDIT ASSIGNMENT MODAL (MULTI-FILE ATTACHMENTS + BACKDROP/ESC CLOSE + UNSAVED GUARD) */}
      <AnimatePresence>
        {showCreateAssignmentModal && (
          <div
            data-assignment-modal-backdrop="true"
            onClick={(e) => {
              if (e.target === e.currentTarget) {
                requestCloseAssignmentModal();
              }
            }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              onClick={(e) => e.stopPropagation()}
              className="relative w-full max-w-lg max-h-[90vh] overflow-y-auto bg-[#090a0d] border border-white/10 rounded-2xl p-6 space-y-4 shadow-2xl text-left font-sans"
            >
              <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <FileText size={16} className="text-indigo-400" />
                  <span>{editingAssignmentId ? "Edit Assignment" : "Create Assignment"}</span>
                </h3>
                <button
                  type="button"
                  onClick={requestCloseAssignmentModal}
                  className="text-white/40 hover:text-white cursor-pointer"
                  aria-label="Close assignment modal"
                >
                  <X size={16} />
                </button>
              </div>

              {showDiscardAssignmentConfirm && (
                <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/35 text-xs space-y-2.5">
                  <div className="flex items-start gap-2 text-amber-200">
                    <AlertCircle size={15} className="shrink-0 mt-0.5 text-amber-400" />
                    <div>
                      <p className="font-bold">Discard unsaved assignment changes?</p>
                      <p className="text-amber-200/75 text-[11px] mt-0.5">
                        You have unsaved edits or selected files in this assignment form.
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowDiscardAssignmentConfirm(false)}
                      className="px-3 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-white text-[11px] font-bold cursor-pointer"
                    >
                      Keep Editing
                    </button>
                    <button
                      type="button"
                      onClick={forceCloseAssignmentModal}
                      className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-bold cursor-pointer"
                    >
                      Discard &amp; Close
                    </button>
                  </div>
                </div>
              )}

              {modalAlert && (
                <div
                  className={`p-3 rounded-xl border text-xs font-bold flex items-center gap-2 ${
                    modalAlert.type === "error"
                      ? "bg-red-500/15 border-red-500/30 text-red-400"
                      : "bg-emerald-500/15 border-emerald-500/30 text-emerald-400"
                  }`}
                >
                  {modalAlert.type === "error" ? <AlertCircle size={15} /> : <CheckCircle2 size={15} />}
                  <span>{modalAlert.text}</span>
                </div>
              )}

              <form onSubmit={handleCreateAssignment} className="space-y-3 text-xs">
                <div>
                  <label className="text-white/70 block mb-1">Associated Course</label>
                  <select
                    disabled={Boolean(editingAssignmentId)}
                    value={newAssignmentData.courseId || selectedCourseId || courses[0]?.id || ""}
                    onChange={(e) => setNewAssignmentData({ ...newAssignmentData, courseId: e.target.value })}
                    className="w-full bg-white/[0.03] border border-white/10 rounded-xl px-3 py-2 text-white disabled:opacity-60"
                  >
                    {courses.map((c) => (
                      <option key={c.id} value={c.id} className="bg-[#121318]">
                        {c.title}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-white/70 block mb-1">Assignment Title *</label>
                  <input
                    type="text"
                    value={newAssignmentData.title}
                    onChange={(e) => setNewAssignmentData({ ...newAssignmentData, title: e.target.value })}
                    placeholder="e.g. Full-Stack State Management Project"
                    required
                    className="w-full bg-white/[0.03] border border-white/10 rounded-xl px-3 py-2 text-white"
                  />
                </div>

                <div>
                  <label className="text-white/70 block mb-1">Assignment Instructions</label>
                  <textarea
                    value={newAssignmentData.description}
                    onChange={(e) => setNewAssignmentData({ ...newAssignmentData, description: e.target.value })}
                    rows={3}
                    placeholder="Detailed project guidelines and rubric..."
                    className="w-full bg-white/[0.03] border border-white/10 rounded-xl px-3 py-2 text-white leading-relaxed"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-white/70 block mb-1">Start Date</label>
                    <input
                      type="date"
                      value={newAssignmentData.startDate}
                      onChange={(e) => setNewAssignmentData({ ...newAssignmentData, startDate: e.target.value })}
                      className="w-full bg-white/[0.03] border border-white/10 rounded-xl px-3 py-2 text-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="text-white/70 block mb-1">Due Date *</label>
                    <input
                      type="date"
                      value={newAssignmentData.dueDate}
                      onChange={(e) => setNewAssignmentData({ ...newAssignmentData, dueDate: e.target.value })}
                      required
                      className="w-full bg-white/[0.03] border border-white/10 rounded-xl px-3 py-2 text-white font-mono"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-white/70 block mb-1">Maximum Score</label>
                    <input
                      type="number"
                      value={newAssignmentData.maxPoints}
                      onChange={(e) => setNewAssignmentData({ ...newAssignmentData, maxPoints: Number(e.target.value) })}
                      min={1}
                      max={1000}
                      required
                      className="w-full bg-white/[0.03] border border-white/10 rounded-xl px-3 py-2 text-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="text-white/70 block mb-1">Status</label>
                    <select
                      value={newAssignmentData.status}
                      onChange={(e) => setNewAssignmentData({ ...newAssignmentData, status: e.target.value })}
                      className="w-full bg-zinc-900 border border-white/10 rounded-xl px-3 py-2 text-white"
                    >
                      <option value="Published">Published</option>
                      <option value="Draft">Draft</option>
                    </select>
                  </div>
                </div>

                {/* Multi-file attachment upload */}
                <div className="space-y-2 pt-1">
                  <label className="text-white/70 block">Assignment Attachments (Starter Files, PDFs, Rubrics)</label>
                  <label className="flex items-center justify-center gap-2 p-3 rounded-xl bg-black/40 border border-dashed border-indigo-500/40 hover:border-indigo-400 text-white/75 cursor-pointer">
                    <Upload size={14} className="text-indigo-400" />
                    <span>Select one or more files from your computer</span>
                    <input
                      type="file"
                      multiple
                      className="hidden"
                      accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.zip,.rar,.7z,.txt,.md,.csv,.jpg,.jpeg,.png,.webp,.js,.ts,.py,.html,.css,.json"
                      onChange={(e) => {
                        const files = Array.from(e.target.files || []);
                        if (files.length > 0) {
                          setAssignmentFiles((prev) => [...prev, ...files]);
                        }
                        e.target.value = "";
                      }}
                    />
                  </label>

                  {/* Existing saved attachments when editing */}
                  {existingAssignmentAttachments.length > 0 && (
                    <div className="space-y-1.5">
                      <span className="text-[10px] font-mono uppercase text-white/45">Existing Attachments</span>
                      {existingAssignmentAttachments.map((att: any) => {
                        const markedRemoved = removeAttachmentIds.includes(String(att.id));
                        return (
                          <div
                            key={att.id}
                            className={`flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg border text-[11px] font-mono ${
                              markedRemoved
                                ? "bg-rose-500/10 border-rose-500/30 text-rose-300 line-through"
                                : "bg-white/[0.03] border-white/10 text-white/80"
                            }`}
                          >
                            <span className="truncate flex items-center gap-1.5">
                              <Paperclip size={11} />
                              {att.fileName}
                              {att.fileSize ? ` (${att.fileSize})` : ""}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setRemoveAttachmentIds((prev) =>
                                  prev.includes(String(att.id))
                                    ? prev.filter((id) => id !== String(att.id))
                                    : [...prev, String(att.id)]
                                )
                              }
                              className="text-[10px] font-bold text-rose-400 hover:text-rose-300 cursor-pointer shrink-0"
                            >
                              {markedRemoved ? "Undo" : "Remove"}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Newly selected files */}
                  {assignmentFiles.length > 0 && (
                    <div className="space-y-1.5">
                      <span className="text-[10px] font-mono uppercase text-emerald-400">Files Ready to Upload ({assignmentFiles.length})</span>
                      {assignmentFiles.map((file, idx) => (
                        <div
                          key={`${file.name}-${idx}`}
                          className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-[11px] font-mono text-emerald-200"
                        >
                          <span className="truncate flex items-center gap-1.5">
                            <Paperclip size={11} />
                            {file.name} ({Math.max(1, Math.round(file.size / 1024))} KB)
                          </span>
                          <button
                            type="button"
                            onClick={() => setAssignmentFiles((prev) => prev.filter((_, i) => i !== idx))}
                            className="text-rose-300 hover:text-rose-200 cursor-pointer shrink-0"
                          >
                            <X size={12} />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex justify-end gap-2 pt-3 border-t border-white/[0.05]">
                  <button
                    type="button"
                    onClick={requestCloseAssignmentModal}
                    className="px-4 py-2 rounded-xl text-xs text-white/60 hover:text-white cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSavingAssignment}
                    className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-bold text-xs cursor-pointer"
                  >
                    {isSavingAssignment
                      ? "Saving..."
                      : editingAssignmentId
                        ? "Update Assignment"
                        : "Create Assignment"}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* GRADING SUBMISSION MODAL */}
      <AnimatePresence>
        {gradingSubmission && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-full max-w-md bg-[#090a0d] border border-white/10 rounded-2xl p-6 space-y-4 shadow-2xl text-left font-sans"
            >
              <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <Award size={16} className="text-emerald-400" />
                  <span>Grade & Feedback</span>
                </h3>
                <button
                  onClick={() => {
                    setGradingSubmission(null);
                    setModalAlert(null);
                  }}
                  className="text-white/40 hover:text-white cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>

              {modalAlert && (
                <div
                  className={`p-3 rounded-xl border text-xs font-bold flex items-center gap-2 ${
                    modalAlert.type === "error"
                      ? "bg-red-500/15 border-red-500/30 text-red-400"
                      : "bg-emerald-500/15 border-emerald-500/30 text-emerald-400"
                  }`}
                >
                  {modalAlert.type === "error" ? <AlertCircle size={15} /> : <CheckCircle2 size={15} />}
                  <span>{modalAlert.text}</span>
                </div>
              )}

              <div className="p-3 rounded-xl bg-white/[0.02] border border-white/[0.05] text-xs space-y-1">
                <p className="text-white/60">
                  Student: <span className="text-white font-bold">{gradingSubmission.studentName}</span>
                </p>
                <p className="text-white/60">
                  Assignment: <span className="text-white">{gradingSubmission.assignmentTitle}</span>
                </p>
              </div>

              <form onSubmit={handleSaveGrade} className="space-y-3 text-xs">
                <div>
                  <label className="text-white/70 block mb-1">Grade Assigned (out of 100)</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={gradingSubmission.grade}
                    onChange={(e) =>
                      setGradingSubmission({
                        ...gradingSubmission,
                        grade: Number(e.target.value)
                      })
                    }
                    required
                    className="w-full bg-white/[0.03] border border-white/10 rounded-xl px-3 py-2 text-white font-mono text-sm"
                  />
                </div>

                <div>
                  <label className="text-white/70 block mb-1">Instructor Feedback</label>
                  <textarea
                    rows={3}
                    value={gradingSubmission.feedback}
                    onChange={(e) =>
                      setGradingSubmission({
                        ...gradingSubmission,
                        feedback: e.target.value
                      })
                    }
                    placeholder="Constructive feedback, highlights, and improvements..."
                    className="w-full bg-white/[0.03] border border-white/10 rounded-xl px-3 py-2 text-white leading-relaxed"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-3 border-t border-white/[0.05]">
                  <button
                    type="button"
                    onClick={() => {
                      setGradingSubmission(null);
                      setModalAlert(null);
                    }}
                    className="px-4 py-2 rounded-xl text-xs text-white/60 hover:text-white cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black font-bold text-xs cursor-pointer"
                  >
                    Save Grade
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ASSIGNMENT DETAILS, STUDENT SUBMISSIONS & GRADING MODAL */}
      <AnimatePresence>
        {selectedAssignmentModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md">
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              className="w-full max-w-5xl max-h-[90vh] bg-[#090a0f] border border-white/10 rounded-3xl shadow-2xl flex flex-col overflow-hidden text-left font-sans"
            >
              {/* Modal Header */}
              <div className="px-6 py-4 border-b border-white/[0.08] flex items-start justify-between gap-4 bg-white/[0.01]">
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">
                      {assignmentSubmissionsData?.assignment?.courseTitle || selectedAssignmentModal.courseTitle || "Course Assignment"}
                    </span>
                    <span className="text-[10px] font-mono text-white/50">
                      Due: <strong className="text-white">{assignmentSubmissionsData?.assignment?.dueDate || selectedAssignmentModal.dueDate || "TBD"}</strong>
                    </span>
                    <span className="text-[10px] font-mono text-white/50">
                      Max Score: <strong className="text-emerald-400">{assignmentSubmissionsData?.assignment?.maxPoints || selectedAssignmentModal.maxPoints || 100} pts</strong>
                    </span>
                  </div>
                  <h3 dir="auto" className="text-base font-bold text-white truncate">
                    {assignmentSubmissionsData?.assignment?.title || selectedAssignmentModal.title}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedAssignmentModal(null);
                    setAssignmentSubmissionsData(null);
                    setSelectedStudentRow(null);
                    setSubmissionGradeError(null);
                  }}
                  className="p-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] text-white/60 hover:text-white cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>

              {/* Modal Body */}
              <div className="flex-1 overflow-y-auto p-6 space-y-5">
                {isLoadingAssignmentSubmissions ? (
                  <div className="py-16 flex flex-col items-center justify-center gap-3 text-white/50 text-xs font-mono">
                    <RefreshCw size={22} className="animate-spin text-indigo-400" />
                    <span>Loading enrolled students & submissions...</span>
                  </div>
                ) : !assignmentSubmissionsData ? (
                  <div className="py-12 text-center text-xs text-rose-400">
                    Unable to load assignment submission data.
                  </div>
                ) : (
                  <>
                    {/* Instructions & Teacher Attachments */}
                    <div className="p-4 rounded-2xl bg-white/[0.02] border border-white/[0.06] space-y-3">
                      {assignmentSubmissionsData.assignment?.description && (
                        <p dir="auto" className="text-xs text-white/75 leading-relaxed whitespace-pre-wrap">
                          {assignmentSubmissionsData.assignment.description}
                        </p>
                      )}
                      {Array.isArray(assignmentSubmissionsData.assignment?.attachments) &&
                        assignmentSubmissionsData.assignment.attachments.length > 0 && (
                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            <span className="text-[10px] font-mono uppercase text-white/45">Reference Files:</span>
                            {assignmentSubmissionsData.assignment.attachments.map((att: any) => (
                              <button
                                key={att.id}
                                type="button"
                                onClick={() => handleDownloadProtected(att.downloadUrl || att.fileUrl, att.fileName)}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/[0.05] hover:bg-indigo-500/15 border border-white/10 text-[11px] font-sans text-cyan-300 cursor-pointer"
                              >
                                <Paperclip size={11} />
                                <span dir="auto">{att.fileName}</span>
                                <Download size={11} />
                              </button>
                            ))}
                          </div>
                        )}
                    </div>

                    {/* Summary Metrics */}
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                      <div className="p-3 rounded-xl bg-white/[0.02] border border-white/[0.06]">
                        <span className="text-[10px] font-mono uppercase text-white/45 block">Enrolled</span>
                        <span className="text-base font-extrabold text-white">{assignmentSubmissionsData.summary?.totalEnrolled ?? 0}</span>
                      </div>
                      <div className="p-3 rounded-xl bg-white/[0.02] border border-white/[0.06]">
                        <span className="text-[10px] font-mono uppercase text-white/45 block">Submitted</span>
                        <span className="text-base font-extrabold text-indigo-300">{assignmentSubmissionsData.summary?.submittedCount ?? 0}</span>
                      </div>
                      <div className="p-3 rounded-xl bg-white/[0.02] border border-white/[0.06]">
                        <span className="text-[10px] font-mono uppercase text-white/45 block">Late</span>
                        <span className="text-base font-extrabold text-amber-300">{assignmentSubmissionsData.summary?.lateCount ?? 0}</span>
                      </div>
                      <div className="p-3 rounded-xl bg-white/[0.02] border border-white/[0.06]">
                        <span className="text-[10px] font-mono uppercase text-white/45 block">Graded</span>
                        <span className="text-base font-extrabold text-emerald-400">{assignmentSubmissionsData.summary?.gradedCount ?? 0}</span>
                      </div>
                      <div className="p-3 rounded-xl bg-white/[0.02] border border-white/[0.06]">
                        <span className="text-[10px] font-mono uppercase text-white/45 block">Not Submitted</span>
                        <span className="text-base font-extrabold text-white/60">{assignmentSubmissionsData.summary?.notSubmittedCount ?? 0}</span>
                      </div>
                    </div>

                    {/* Split View: Student Roster (Left) & Submission Inspector + Grading Form (Right) */}
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                      {/* Enrolled Student Roster */}
                      <div className="lg:col-span-5 space-y-2 max-h-[380px] overflow-y-auto pr-1">
                        {(assignmentSubmissionsData.submissions || []).length === 0 ? (
                          <div className="p-8 text-center rounded-2xl bg-white/[0.02] border border-white/[0.06] text-xs text-white/45">
                            No students are currently enrolled in this course.
                          </div>
                        ) : (
                          (assignmentSubmissionsData.submissions || []).map((row: any) => {
                            const isSelected = selectedStudentRow && String(selectedStudentRow.studentId) === String(row.studentId);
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
                                onClick={() => handleSelectStudentSubmissionRow(row)}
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
                                  <span className={`px-2 py-0.5 rounded-full text-[9px] font-mono font-bold border shrink-0 ${statusBadge}`}>
                                    {row.status}
                                  </span>
                                </div>
                                <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-white/45">
                                  <span className="truncate">{row.studentEmail}</span>
                                  {row.grade !== null && row.grade !== undefined ? (
                                    <span className="text-emerald-400 font-bold shrink-0">
                                      {row.grade} / {assignmentSubmissionsData.assignment?.maxPoints || 100}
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

                      {/* Submission Inspector & Grading Panel */}
                      <div className="lg:col-span-7 p-5 rounded-2xl bg-white/[0.02] border border-white/[0.06] space-y-4">
                        {!selectedStudentRow ? (
                          <div className="h-full min-h-[260px] flex flex-col items-center justify-center text-center text-white/45 text-xs space-y-2">
                            <Users size={24} className="text-white/25" />
                            <p>Select a student from the list to inspect their submission and record a grade.</p>
                          </div>
                        ) : !selectedStudentRow.submissionId ? (
                          <div className="space-y-3">
                            <div className="pb-3 border-b border-white/[0.06]">
                              <h4 dir="auto" className="text-sm font-bold text-white">{selectedStudentRow.studentName}</h4>
                              <p className="text-[11px] font-mono text-white/45">{selectedStudentRow.studentEmail}</p>
                            </div>
                            <div className="py-10 text-center space-y-2 text-white/45 text-xs">
                              <Clock size={22} className="mx-auto text-white/25" />
                              <p className="font-bold text-white/70">Not Submitted Yet</p>
                              <p className="text-[11px] max-w-xs mx-auto">
                                This student has not uploaded a submission for this assignment yet. Grading will unlock once they submit their work.
                              </p>
                            </div>
                          </div>
                        ) : (
                          <div className="space-y-4">
                            <div className="pb-3 border-b border-white/[0.06] flex flex-wrap items-start justify-between gap-2">
                              <div>
                                <h4 dir="auto" className="text-sm font-bold text-white">{selectedStudentRow.studentName}</h4>
                                <p className="text-[11px] font-mono text-white/45">
                                  Submitted: {selectedStudentRow.submittedAt ? String(selectedStudentRow.submittedAt).replace("T", " ").slice(0, 16) : "—"}
                                </p>
                              </div>
                              <span
                                className={`px-2.5 py-1 rounded-full text-[10px] font-mono font-bold border ${
                                  selectedStudentRow.status === "Graded"
                                    ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                                    : selectedStudentRow.status === "Late submission"
                                      ? "bg-amber-500/15 text-amber-300 border-amber-500/30"
                                      : "bg-indigo-500/15 text-indigo-300 border-indigo-500/30"
                                }`}
                              >
                                {selectedStudentRow.status}
                              </span>
                            </div>

                            {/* Submitted Content */}
                            <div className="space-y-2.5">
                              {selectedStudentRow.notes && (
                                <div className="p-3 rounded-xl bg-black/35 border border-white/[0.06] space-y-1">
                                  <span className="text-[10px] font-mono uppercase text-white/45 block">Student Notes / Answer</span>
                                  <p dir="auto" className="text-xs text-white/85 whitespace-pre-wrap leading-relaxed">
                                    {selectedStudentRow.notes}
                                  </p>
                                </div>
                              )}

                              {selectedStudentRow.githubUrl && (
                                <div className="flex items-center justify-between gap-2 p-3 rounded-xl bg-black/35 border border-white/[0.06] text-xs">
                                  <span className="text-white/50 font-mono text-[11px]">Submission Link:</span>
                                  <a
                                    href={selectedStudentRow.githubUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="text-cyan-400 hover:underline inline-flex items-center gap-1 truncate max-w-[300px]"
                                  >
                                    <span className="truncate">{selectedStudentRow.githubUrl}</span>
                                    <ExternalLink size={11} className="shrink-0" />
                                  </a>
                                </div>
                              )}

                              {selectedStudentRow.submittedFileUrl && (
                                <div className="flex items-center justify-between gap-3 p-3 rounded-xl bg-black/35 border border-white/[0.06]">
                                  <div className="min-w-0">
                                    <span className="text-[10px] font-mono uppercase text-white/45 block">Uploaded Submission File</span>
                                    <span dir="auto" className="text-xs text-white/90 font-sans truncate block">
                                      {selectedStudentRow.submittedFileName || "student-submission"}
                                    </span>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleDownloadProtected(
                                        selectedStudentRow.submittedFileUrl,
                                        selectedStudentRow.submittedFileName || "submission"
                                      )
                                    }
                                    className="px-3 py-1.5 rounded-xl bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-500/30 text-indigo-300 text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                                  >
                                    <Download size={12} />
                                    <span>Download</span>
                                  </button>
                                </div>
                              )}
                            </div>

                            {/* Grading Form */}
                            <form onSubmit={handleSaveSubmissionGrade} className="pt-3 border-t border-white/[0.06] space-y-3 text-xs">
                              {submissionGradeError && (
                                <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/25 text-rose-300 text-xs flex items-center gap-2">
                                  <AlertCircle size={14} className="shrink-0" />
                                  <span>{submissionGradeError}</span>
                                </div>
                              )}

                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div>
                                  <label className="text-[11px] text-white/70 font-bold block mb-1">
                                    Score (0 – {assignmentSubmissionsData.assignment?.maxPoints || 100})
                                  </label>
                                  <input
                                    type="number"
                                    step="0.5"
                                    min={0}
                                    max={assignmentSubmissionsData.assignment?.maxPoints || 100}
                                    required
                                    value={submissionGradeInput}
                                    onChange={(e) => setSubmissionGradeInput(e.target.value)}
                                    placeholder={`0 to ${assignmentSubmissionsData.assignment?.maxPoints || 100}`}
                                    className="w-full bg-black/40 border border-white/10 rounded-xl px-3 py-2 text-white font-mono text-sm focus:outline-none focus:border-emerald-500"
                                  />
                                </div>
                                <div className="flex flex-col justify-end text-[11px] font-mono text-white/45 pb-2">
                                  {selectedStudentRow.gradedAt
                                    ? `Last graded: ${String(selectedStudentRow.gradedAt).replace("T", " ").slice(0, 16)}`
                                    : "Not yet graded"}
                                </div>
                              </div>

                              <div>
                                <label className="text-[11px] text-white/70 font-bold block mb-1">
                                  Feedback / Comment (Optional)
                                </label>
                                <textarea
                                  rows={3}
                                  dir="auto"
                                  value={submissionFeedbackInput}
                                  onChange={(e) => setSubmissionFeedbackInput(e.target.value)}
                                  placeholder="Provide constructive feedback for the student..."
                                  className="w-full bg-black/40 border border-white/10 rounded-xl px-3 py-2 text-white leading-relaxed focus:outline-none focus:border-emerald-500"
                                />
                              </div>

                              <div className="flex justify-end">
                                <button
                                  type="submit"
                                  disabled={isSavingSubmissionGrade}
                                  className="px-5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-black font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer"
                                >
                                  <CheckCircle2 size={14} />
                                  <span>{isSavingSubmissionGrade ? "Saving Grade..." : "Save Grade & Feedback"}</span>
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
          </div>
        )}
      </AnimatePresence>

      {/* STANDALONE TEACHER RESOURCE UPLOAD / EDIT MODAL */}
      <AnimatePresence>
        {showGlobalResourceModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-full max-w-lg bg-[#090a0d] border border-white/10 rounded-2xl p-6 space-y-4 shadow-2xl text-left font-sans"
            >
              <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <Upload size={16} className="text-indigo-400" />
                  <span>{editingGlobalResource ? "Edit Course Resource" : "Upload Course Resource"}</span>
                </h3>
                <button
                  type="button"
                  onClick={() => setShowGlobalResourceModal(false)}
                  className="text-white/40 hover:text-white cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>

              <form onSubmit={handleSaveGlobalResource} className="space-y-3 text-xs">
                {globalResourceError && (
                  <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/25 text-rose-300 text-xs">
                    {globalResourceError}
                  </div>
                )}

                <div>
                  <label className="text-[11px] font-mono text-white/55 block mb-1">Assigned Course *</label>
                  <select
                    required
                    disabled={Boolean(editingGlobalResource)}
                    value={globalResourceForm.courseId}
                    onChange={(e) => setGlobalResourceForm((prev) => ({ ...prev, courseId: e.target.value }))}
                    className="w-full bg-[#0d0e14] border border-white/10 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-indigo-500 disabled:opacity-60"
                  >
                    {courses.map((c: any) => (
                      <option key={c.id} value={c.id} className="bg-[#0d0e14]">
                        {c.title}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-[11px] font-mono text-white/55 block mb-1">Resource Title *</label>
                  <input
                    type="text"
                    dir="auto"
                    required
                    value={globalResourceForm.title}
                    onChange={(e) => setGlobalResourceForm((prev) => ({ ...prev, title: e.target.value }))}
                    placeholder="e.g. Week 3 Slides or برنامه امتحانات"
                    className="w-full bg-white/[0.03] border border-white/10 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-[11px] font-mono text-white/55 block mb-1">File Category</label>
                    <select
                      value={globalResourceForm.fileType}
                      onChange={(e) => setGlobalResourceForm((prev) => ({ ...prev, fileType: e.target.value }))}
                      className="w-full bg-[#0d0e14] border border-white/10 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-indigo-500"
                    >
                      <option value="pdf">PDF Document</option>
                      <option value="doc">Word / Document</option>
                      <option value="slides">PowerPoint / Slides</option>
                      <option value="excel">Excel / Spreadsheet</option>
                      <option value="image">Diagram / Image</option>
                      <option value="video">Video Lecture</option>
                      <option value="audio">Audio Recording</option>
                      <option value="archive">ZIP / Archive</option>
                      <option value="code">Code / Exercise</option>
                      <option value="link">External Link</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-[11px] font-mono text-white/55 block mb-1">Visibility</label>
                    <select
                      value={globalResourceForm.visibility}
                      onChange={(e) => setGlobalResourceForm((prev) => ({ ...prev, visibility: e.target.value }))}
                      className="w-full bg-[#0d0e14] border border-white/10 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-indigo-500"
                    >
                      <option value="Visible">Visible to Enrolled Students</option>
                      <option value="Hidden">Hidden (Instructor Only)</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="text-[11px] font-mono text-white/55 block mb-1">
                    {editingGlobalResource ? "Replace File (Optional)" : "Upload File from Computer"}
                  </label>
                  <label className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-white/[0.03] hover:bg-white/[0.06] border border-dashed border-indigo-500/40 text-xs text-white/80 cursor-pointer">
                    <span dir="auto" className="truncate">
                      {globalResourceFile
                        ? globalResourceFile.name
                        : "Choose file (PDF, Word, PPT, Excel, Image, Video, Audio, ZIP...)"}
                    </span>
                    <Upload size={14} className="text-indigo-400 shrink-0" />
                    <input
                      type="file"
                      className="hidden"
                      accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.zip,.rar,.7z,.tar,.gz,.txt,.md,.csv,.jpg,.jpeg,.png,.webp,.gif,.svg,.mp4,.webm,.mov,.mp3,.wav,.ogg,.m4a,.js,.ts,.py,.html,.css,.json"
                      onChange={(e) => setGlobalResourceFile(e.target.files?.[0] || null)}
                    />
                  </label>
                </div>

                <div>
                  <label className="text-[11px] font-mono text-white/55 block mb-1">Or External URL (Optional)</label>
                  <input
                    type="url"
                    value={globalResourceForm.externalUrl}
                    onChange={(e) => setGlobalResourceForm((prev) => ({ ...prev, externalUrl: e.target.value }))}
                    placeholder="https://..."
                    className="w-full bg-white/[0.03] border border-white/10 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="text-[11px] font-mono text-white/55 block mb-1">Description (Optional)</label>
                  <textarea
                    rows={2}
                    dir="auto"
                    value={globalResourceForm.description}
                    onChange={(e) => setGlobalResourceForm((prev) => ({ ...prev, description: e.target.value }))}
                    placeholder="Short description or learning notes..."
                    className="w-full bg-white/[0.03] border border-white/10 rounded-xl px-3 py-2 text-white resize-none focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-3 border-t border-white/[0.06]">
                  <button
                    type="button"
                    onClick={() => setShowGlobalResourceModal(false)}
                    className="px-4 py-2 rounded-xl text-xs text-white/60 hover:text-white cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSavingGlobalResource}
                    className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-bold text-xs cursor-pointer"
                  >
                    {isSavingGlobalResource
                      ? "Saving..."
                      : editingGlobalResource
                        ? "Update Resource"
                        : "Upload Resource"}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* TEACHER CREATE SUPPORT TICKET MODAL */}
      <AnimatePresence>
        {showCreateTicketModal && (
          <div
            onClick={(e) => {
              if (e.target === e.currentTarget && !isCreatingTicket) setShowCreateTicketModal(false);
            }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg bg-[#090a0d] border border-white/10 rounded-2xl p-6 space-y-4 shadow-2xl text-left font-sans"
            >
              <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <Ticket size={16} className="text-indigo-400" />
                  <span>Create Support Ticket to Academy Admin</span>
                </h3>
                <button
                  type="button"
                  onClick={() => setShowCreateTicketModal(false)}
                  className="text-white/40 hover:text-white cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>

              <form onSubmit={handleCreateTeacherTicket} className="space-y-3 text-xs">
                {createTicketError && (
                  <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/25 text-rose-300 text-xs">
                    {createTicketError}
                  </div>
                )}

                <div>
                  <label className="text-[11px] font-mono text-white/55 block mb-1">Subject *</label>
                  <input
                    type="text"
                    dir="auto"
                    required
                    value={newTicketForm.subject}
                    onChange={(e) => setNewTicketForm((prev) => ({ ...prev, subject: e.target.value }))}
                    placeholder="Brief summary of your issue or request..."
                    className="w-full bg-white/[0.03] border border-white/10 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-[11px] font-mono text-white/55 block mb-1">Category</label>
                    <select
                      value={newTicketForm.category}
                      onChange={(e) => setNewTicketForm((prev) => ({ ...prev, category: e.target.value }))}
                      className="w-full bg-[#0d0e14] border border-white/10 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-indigo-500"
                    >
                      <option value="General Support">General Support</option>
                      <option value="Technical Issue">Technical Issue</option>
                      <option value="Course Approval">Course Approval</option>
                      <option value="Scheduling">Scheduling & Sessions</option>
                      <option value="Student Issue">Student / Enrollment Issue</option>
                      <option value="Account / Billing">Account & Payout</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-[11px] font-mono text-white/55 block mb-1">Priority</label>
                    <select
                      value={newTicketForm.priority}
                      onChange={(e) => setNewTicketForm((prev) => ({ ...prev, priority: e.target.value }))}
                      className="w-full bg-[#0d0e14] border border-white/10 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-indigo-500"
                    >
                      <option value="Low">Low</option>
                      <option value="Normal">Normal</option>
                      <option value="High">High</option>
                      <option value="Urgent">Urgent</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="text-[11px] font-mono text-white/55 block mb-1">Related Course (Optional)</label>
                  <select
                    value={newTicketForm.courseId}
                    onChange={(e) => setNewTicketForm((prev) => ({ ...prev, courseId: e.target.value }))}
                    className="w-full bg-[#0d0e14] border border-white/10 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-indigo-500"
                  >
                    <option value="">Not linked to a specific course</option>
                    {[...courses, ...proposedCourses].map((c: any) => (
                      <option key={c.id} value={c.id} className="bg-[#0d0e14]">
                        {c.title}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-[11px] font-mono text-white/55 block mb-1">Message / Details *</label>
                  <textarea
                    rows={4}
                    dir="auto"
                    required
                    value={newTicketForm.message}
                    onChange={(e) => setNewTicketForm((prev) => ({ ...prev, message: e.target.value }))}
                    placeholder="Describe your question or issue in detail. Only you and Academy Administrators can view this ticket."
                    className="w-full bg-white/[0.03] border border-white/10 rounded-xl px-3 py-2 text-white leading-relaxed focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="text-[11px] font-mono text-white/55 block mb-1">Attachment (Optional)</label>
                  <label className="flex items-center justify-between gap-2 px-3.5 py-2 rounded-xl bg-white/[0.03] hover:bg-white/[0.06] border border-dashed border-white/15 text-xs text-white/75 cursor-pointer">
                    <span dir="auto" className="truncate">
                      {newTicketFile ? newTicketFile.name : "Attach a screenshot or document (Optional)"}
                    </span>
                    <Paperclip size={14} className="text-indigo-400 shrink-0" />
                    <input
                      type="file"
                      className="hidden"
                      onChange={(e) => setNewTicketFile(e.target.files?.[0] || null)}
                    />
                  </label>
                </div>

                <div className="flex justify-end gap-2 pt-3 border-t border-white/[0.06]">
                  <button
                    type="button"
                    onClick={() => setShowCreateTicketModal(false)}
                    className="px-4 py-2 rounded-xl text-xs text-white/60 hover:text-white cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isCreatingTicket}
                    className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Send size={13} />
                    <span>{isCreatingTicket ? "Submitting..." : "Submit Support Ticket"}</span>
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* TEACHER PROPOSE NEW COURSE MODAL (Matches Admin Modal with Inline Syllabus Builder) */}
      <AnimatePresence>
        {showCourseRequestModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 10 }}
              className="w-full max-w-2xl bg-[#0d0d12] border border-white/10 rounded-3xl p-6 text-left space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto font-sans"
            >
              <div className="flex justify-between items-center border-b border-white/[0.05] pb-3">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-xl bg-indigo-500/10 border border-indigo-500/20 text-indigo-400">
                    <BookOpen size={16} />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-white">
                      {editingProposalId ? "Edit Course Proposal" : "Propose New Course to Administrator"}
                    </h3>
                    <p className="text-[11px] text-zinc-400">
                      {editingProposalId
                        ? "Update proposal details, syllabus modules, dates, and artwork without creating a duplicate"
                        : "Specify curriculum syllabus, dates, and cover photo for admin approval"}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setShowCourseRequestModal(false);
                    setEditingProposalId(null);
                    setModalAlert(null);
                  }}
                  className="p-1 rounded-lg text-white/40 hover:text-white cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>

              {/* Inline Error / Status Banner inside Modal */}
              {modalAlert && (
                <div
                  className={`p-3.5 rounded-2xl border text-xs font-bold flex items-center gap-2.5 ${
                    modalAlert.type === "error"
                      ? "bg-red-500/15 border-red-500/30 text-red-400"
                      : "bg-emerald-500/15 border-emerald-500/30 text-emerald-400"
                  }`}
                >
                  {modalAlert.type === "error" ? <AlertCircle size={16} className="shrink-0" /> : <CheckCircle2 size={16} className="shrink-0" />}
                  <span>{modalAlert.text}</span>
                </div>
              )}

              <form onSubmit={handleCourseRequestSubmit} className="space-y-4 text-xs">
                {/* Title & Code */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2 space-y-1">
                    <label className="text-[10px] text-white/50 uppercase font-mono font-bold">Course Title *</label>
                    <input 
                      type="text" 
                      required
                      placeholder="e.g. Distributed Cloud Systems & Microservices"
                      value={courseRequestForm.title}
                      onChange={(e) => setCourseRequestForm({ ...courseRequestForm, title: e.target.value })}
                      className="w-full bg-white/[0.02] border border-white/10 rounded-xl py-2 px-3 text-white focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] text-white/50 uppercase font-mono font-bold">Course Code</label>
                    <input 
                      type="text" 
                      placeholder="CRS-202"
                      value={courseRequestForm.code}
                      onChange={(e) => setCourseRequestForm({ ...courseRequestForm, code: e.target.value })}
                      className="w-full bg-white/[0.02] border border-white/10 rounded-xl py-2 px-3 text-white focus:outline-none focus:border-indigo-500 font-mono"
                    />
                  </div>
                </div>

                {/* Category & Price */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-[10px] text-white/50 uppercase font-mono font-bold">Category</label>
                    <select
                      value={courseRequestForm.categoryId}
                      onChange={(e) => setCourseRequestForm({ ...courseRequestForm, categoryId: parseInt(e.target.value, 10) || 1 })}
                      className="w-full bg-zinc-900 border border-white/10 rounded-xl py-2 px-3 text-white focus:outline-none focus:border-indigo-500"
                    >
                      <option value="1">Web & Software Engineering</option>
                      <option value="2">Cybersecurity & Systems</option>
                      <option value="3">AI & Machine Learning</option>
                      <option value="4">UI/UX & Design Systems</option>
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="text-[10px] text-white/50 uppercase font-mono font-bold">Tuition / Price</label>
                    <input
                      type="text"
                      placeholder="$199 or Free"
                      value={courseRequestForm.price}
                      onChange={(e) => setCourseRequestForm({ ...courseRequestForm, price: e.target.value })}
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
                      required
                      value={courseRequestForm.startDate}
                      onChange={(e) => setCourseRequestForm({ ...courseRequestForm, startDate: e.target.value })}
                      className="w-full bg-white/[0.02] border border-white/10 rounded-xl py-2 px-3 text-white focus:outline-none focus:border-indigo-500 font-mono"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-[10px] text-white/50 uppercase font-mono font-bold">End Date *</label>
                    <input
                      type="date"
                      required
                      value={courseRequestForm.endDate}
                      onChange={(e) => setCourseRequestForm({ ...courseRequestForm, endDate: e.target.value })}
                      className="w-full bg-white/[0.02] border border-white/10 rounded-xl py-2 px-3 text-white focus:outline-none focus:border-indigo-500 font-mono"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-[10px] text-white/50 uppercase font-mono font-bold">Total Sessions</label>
                    <input
                      type="number"
                      min="1"
                      value={courseRequestForm.sessionsCount}
                      onChange={(e) => setCourseRequestForm({ ...courseRequestForm, sessionsCount: parseInt(e.target.value, 10) || 16 })}
                      className="w-full bg-white/[0.02] border border-white/10 rounded-xl py-2 px-3 text-white focus:outline-none focus:border-indigo-500 font-mono"
                    />
                  </div>
                </div>

                {/* INLINE COURSE SYLLABUS BUILDER (REQUIRED *) */}
                <div className="p-4 rounded-2xl bg-indigo-500/[0.03] border border-indigo-500/20 space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <h4 className="text-xs font-bold text-white flex items-center gap-1.5">
                        <BookOpen size={14} className="text-indigo-400" />
                        <span>Course Syllabus Modules (Required *)</span>
                      </h4>
                      <p className="text-[10px] text-zinc-400 mt-0.5">
                        Add at least 1 syllabus module below. Added modules ({courseRequestForm.syllabus.length}) will be saved with your proposal.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowCourseSyllabusModal(true)}
                      className="px-3 py-1.5 rounded-xl bg-indigo-600/20 hover:bg-indigo-600/30 border border-indigo-500/40 text-indigo-300 hover:text-white text-[11px] font-bold transition-all cursor-pointer"
                    >
                      Advanced Editor ({courseRequestForm.syllabus.length})
                    </button>
                  </div>

                  {/* Quick Add Module Inputs */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <div className="sm:col-span-2">
                      <input
                        type="text"
                        placeholder="Module Title (e.g. Week 1: Architecture & Core Concepts)"
                        value={inlineModTitle}
                        onChange={(e) => setInlineModTitle(e.target.value)}
                        className="w-full bg-white/[0.03] border border-white/10 rounded-xl py-2 px-3 text-white text-xs focus:outline-none focus:border-indigo-500"
                      />
                    </div>
                    <div>
                      <input
                        type="text"
                        placeholder="Duration (e.g. 2 Weeks)"
                        value={inlineModDuration}
                        onChange={(e) => setInlineModDuration(e.target.value)}
                        className="w-full bg-white/[0.03] border border-white/10 rounded-xl py-2 px-3 text-white text-xs font-mono focus:outline-none focus:border-indigo-500"
                      />
                    </div>
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      placeholder="Module learning objectives & topics..."
                      value={inlineModDesc}
                      onChange={(e) => setInlineModDesc(e.target.value)}
                      className="flex-1 bg-white/[0.03] border border-white/10 rounded-xl py-2 px-3 text-white text-xs focus:outline-none focus:border-indigo-500"
                    />
                    <button
                      type="button"
                      onClick={handleAddInlineSyllabusModule}
                      className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
                    >
                      <Plus size={14} />
                      <span>Add Module</span>
                    </button>
                  </div>

                  {/* List of Added Syllabus Modules */}
                  {courseRequestForm.syllabus.length > 0 && (
                    <div className="space-y-1.5 pt-2 max-h-36 overflow-y-auto pr-1">
                      {courseRequestForm.syllabus.map((mod, idx) => (
                        <div
                          key={mod.id || idx}
                          className="px-3 py-2 rounded-xl bg-white/[0.03] border border-white/10 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="truncate">
                            <span className="font-mono text-[10px] text-indigo-400 font-bold mr-2">
                              #{idx + 1} ({mod.duration || "2 Weeks"})
                            </span>
                            <span className="font-bold text-white">{mod.title}</span>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setCourseRequestForm((prev) => ({
                                ...prev,
                                syllabus: prev.syllabus
                                  .filter((_, i) => i !== idx)
                                  .map((item, i) => ({ ...item, moduleNumber: i + 1 }))
                              }))
                            }
                            className="text-white/40 hover:text-red-400 p-1 cursor-pointer shrink-0"
                            title="Remove Module"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Description */}
                <div className="space-y-1">
                  <label className="text-[10px] text-white/50 uppercase font-mono font-bold">Description & Scope</label>
                  <textarea
                    rows={3}
                    placeholder="Provide curriculum scope, learning objectives, and prerequisites..."
                    value={courseRequestForm.description}
                    onChange={(e) => setCourseRequestForm({ ...courseRequestForm, description: e.target.value })}
                    className="w-full bg-white/[0.02] border border-white/10 rounded-xl py-2 px-3 text-white focus:outline-none focus:border-indigo-500 leading-relaxed resize-none"
                  />
                </div>

                {/* Cover Photo Upload & Crop */}
                <div className="space-y-2 p-3.5 rounded-2xl bg-white/[0.02] border border-white/[0.05]">
                  <label className="text-[10px] text-white/50 uppercase font-mono font-bold block">
                    Course Artwork & Cover Photo
                  </label>

                  <div className="flex flex-col sm:flex-row items-center gap-3">
                    {courseRequestForm.image ? (
                      <div className="w-36 shrink-0">
                        <CourseCoverImage
                          src={courseRequestForm.image}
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
                          onClick={() => setShowCourseCropperModal(true)}
                          className="px-3.5 py-2 rounded-xl bg-indigo-600/20 hover:bg-indigo-600/30 border border-indigo-500/40 text-indigo-300 hover:text-white text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer"
                        >
                          <Upload size={14} />
                          <span>Upload & Crop Image</span>
                        </button>
                      </div>

                      <input
                        type="text"
                        placeholder="Or direct image URL..."
                        value={courseRequestForm.image}
                        onChange={(e) => setCourseRequestForm({ ...courseRequestForm, image: e.target.value })}
                        className="w-full bg-zinc-900 border border-white/10 rounded-xl px-3 py-1.5 text-xs text-white focus:outline-none focus:border-indigo-500 font-mono text-[11px]"
                      />
                    </div>
                  </div>
                </div>

                <div className="pt-3 flex gap-2 border-t border-white/10">
                  <button
                    type="button"
                    onClick={() => {
                      setShowCourseRequestModal(false);
                      setEditingProposalId(null);
                      setModalAlert(null);
                    }}
                    className="px-4 py-2.5 rounded-xl bg-white/[0.04] hover:bg-white/10 text-white/60 hover:text-white font-bold text-xs cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button 
                    type="submit"
                    disabled={isSubmittingCourseRequest}
                    className="flex-1 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs transition-all flex items-center justify-center gap-1.5 cursor-pointer shadow-md shadow-indigo-600/20 disabled:opacity-50"
                  >
                    <CheckCircle2 size={14} />
                    <span>
                      {isSubmittingCourseRequest
                        ? (editingProposalId ? "Saving Proposal Changes..." : "Submitting Proposal...")
                        : (editingProposalId ? "Save Proposal Changes" : "Submit Proposal to Administrator")}
                    </span>
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* IMAGE CROPPER MODAL FOR TEACHER */}
      <ImageCropperModal
        isOpen={showCourseCropperModal}
        initialImageUrl={courseRequestForm.image}
        aspectRatio="16:9"
        onCropComplete={(croppedUrl) => {
          setCourseRequestForm((prev) => ({ ...prev, image: croppedUrl }));
          setShowCourseCropperModal(false);
          showToast("Cover artwork cropped successfully.", "success");
        }}
        onClose={() => setShowCourseCropperModal(false)}
      />

      {/* COURSE SYLLABUS MODAL FOR NEW PROPOSAL DRAFT */}
      <CourseSyllabusModal
        isOpen={showCourseSyllabusModal}
        courseId="proposal"
        courseTitle={courseRequestForm.title || "Proposed Course"}
        initialSyllabus={courseRequestForm.syllabus}
        isTeacherMode={true}
        onSaveSyllabus={(newSyllabus) => {
          setCourseRequestForm((prev) => ({ ...prev, syllabus: newSyllabus }));
          setShowCourseSyllabusModal(false);
          setModalAlert({ text: `Syllabus configured with ${newSyllabus.length} module(s).`, type: "success" });
          showToast(`Syllabus configured with ${newSyllabus.length} topic(s).`, "success");
        }}
        onClose={() => setShowCourseSyllabusModal(false)}
        showCustomToast={(msg, type) => showToast(msg, type === "warning" ? "error" : "success")}
      />

      {/* COURSE SYLLABUS MODAL FOR EXISTING ASSIGNED/PROPOSED TEACHER COURSE */}
      {editingCourseSyllabusTarget && (
        <CourseSyllabusModal
          isOpen={!!editingCourseSyllabusTarget}
          courseId={editingCourseSyllabusTarget.id}
          courseTitle={editingCourseSyllabusTarget.title}
          initialSyllabus={editingCourseSyllabusTarget.syllabus}
          isTeacherMode={true}
          requiresApprovalNotice={Boolean(editingCourseSyllabusTarget.isApproved)}
          onSaveSyllabus={(newSyllabus: SyllabusItem[], meta?: SyllabusSaveMeta) => {
            const targetId = editingCourseSyllabusTarget.id;
            if (meta?.pendingApproval) {
              setCourses((prev) =>
                prev.map((c) =>
                  c.id === targetId
                    ? ({ ...c, pendingSyllabusRevision: meta.pendingRevision } as any)
                    : c
                )
              );
              showToast(
                meta.message || "Syllabus changes submitted for administrator approval. Approved syllabus remains live until approved.",
                "info"
              );
            } else {
              setCourses((prev) =>
                prev.map((c) =>
                  c.id === targetId ? ({ ...c, syllabus: newSyllabus } as any) : c
                )
              );
              setProposedCourses((prev) =>
                prev.map((c) =>
                  c.id === targetId ? { ...c, syllabus: newSyllabus } : c
                )
              );
              setRejectedCourses((prev) =>
                prev.map((c) =>
                  c.id === targetId ? { ...c, syllabus: newSyllabus } : c
                )
              );
              showToast(meta?.message || `Updated syllabus (${newSyllabus.length} modules) in database.`, "success");
            }
            setEditingCourseSyllabusTarget(null);
            loadTeacherData();
            if (selectedCourseId === targetId) {
              loadCourseWorkspace(targetId);
            }
          }}
          onClose={() => setEditingCourseSyllabusTarget(null)}
          showCustomToast={(msg, type) => showToast(msg, type === "warning" ? "error" : type === "info" ? "info" : "success")}
        />
      )}

      {/* SECOND CONFIRMATION MODAL FOR DELETING COURSE PROPOSAL (PHASE 4 & 6) */}
      <DeleteConfirmModal
        isOpen={!!proposalToDelete}
        title="Delete Course Proposal?"
        message="Are you sure you want to delete this unapproved course proposal? This removes the draft proposal from your courses list."
        itemName={proposalToDelete ? `${proposalToDelete.title} (${proposalToDelete.code || "Proposal"})` : undefined}
        isDeleting={isDeletingProposal}
        onConfirm={handleConfirmDeleteProposal}
        onClose={() => setProposalToDelete(null)}
      />

      {/* SECOND CONFIRMATION MODAL FOR DELETING CLASS SESSION */}
      <DeleteConfirmModal
        isOpen={!!sessionToDelete}
        title="Cancel & Delete Class Session?"
        message="Are you sure you want to permanently cancel and delete this live classroom session from the database? This action cannot be undone."
        itemName={sessionToDelete ? `${sessionToDelete.title} (${sessionToDelete.date})` : undefined}
        isDeleting={isDeletingSession}
        onConfirm={handleConfirmDeleteSession}
        onClose={() => setSessionToDelete(null)}
      />
    </div>
  );
}
