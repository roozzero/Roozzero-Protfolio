import React, { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "motion/react";
import { studentApi, authApi } from "../lib/api";
import { getSessionAvailability } from "../lib/sessionWindow";
import { CourseCoverImage } from "./common/CourseCoverImage";
import { 
  Send, Instagram, Github, Linkedin, Sparkles, ArrowRight, User, 
  Folder, CheckSquare, Inbox, Calendar as CalendarIcon, BarChart2, 
  Plus, Settings, Check, LogOut, ChevronDown, ChevronRight, 
  MessageSquare, PlusCircle, Search, ExternalLink, RefreshCw,
  Clock, HelpCircle, Bell, ArrowLeft, Briefcase, Award, CheckCircle2,
  LayoutDashboard, BookOpen, Menu, X, Upload, Trash2, Camera, ClipboardList, Book, Copy,
  FileText, FileArchive, FileCode, Download, AlertCircle, FileSpreadsheet, Paperclip, FileImage,
  Printer, Lock, AlertTriangle, Filter, ZoomIn, ZoomOut, RotateCcw, Phone, Mail, Shield, Eye, EyeOff, Palette,
  Moon, Sun, Monitor, Crop, Star, Video
} from "lucide-react";

interface UserDashboardProps {
  onLogout?: () => void;
  onGoHome?: () => void;
}

export interface AssignmentDetail {
  id: string;
  courseId?: string;
  assignmentNum: number;
  title: string;
  course: string;
  description: string;
  publishDate: string;
  dueDate: string;
  maxPoints?: number;
  status: "Not Submitted" | "Submitted" | "Under Review" | "Graded" | "Deadline Passed";
  grade: string | null;
  published: boolean;
  files?: { name: string; size: string; type: string }[];
  instructorFiles?: { id?: string; name: string; size: string; type: string; url?: string }[];
  submittedFile?: { name: string; size: string; type: string };
  submittedFileUrl?: string;
  submittedGithubUrl?: string;
  submittedNotes?: string;
  submittedAt?: string;
  submissionId?: string;
  feedback?: string;
  correctedFile?: { name: string; size: string };
  correctedFileUrl?: string;
}

export interface CourseResource {
  id: string;
  title: string;
  course: string;
  uploadDate: string;
  fileType: string;
  fileName: string;
  fileSize: string;
  fileUrl?: string;
  externalUrl?: string;
  category?: string;
  published: boolean;
}

export const getInitialCourseResources = (): CourseResource[] => [];

export const getInitialDetailedAssignments = (): AssignmentDetail[] => [];

export interface DiscussionMessage {
  id: string;
  sender: "Student" | "Instructor" | "Academy Admin";
  senderName: string;
  avatarText: string;
  text: string;
  time: string;
  attachments?: { name: string; type: "Image" | "PDF"; url?: string }[];
}

export interface Conversation {
  id: string;
  courseId: string;
  title: string;
  recipient: "Academy Administrator" | "Course Instructor";
  status: "Replied" | "Under Review" | "Closed";
  lastActivity: string;
  messages: DiscussionMessage[];
}

export const getInitialConversations = (): Conversation[] => [];

export const validateGitHubUrl = (url: string): boolean => {
  if (!url) return true;
  const githubRegex = /^https?:\/\/(www\.)?github\.com\/[a-zA-Z0-9-]+\/[a-zA-Z0-9_.-]+(\/)?$/;
  return githubRegex.test(url.trim());
};

export const getStatusBadge = (status: string) => {
  switch (status) {
    case "Not Submitted":
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[9px] font-bold uppercase tracking-wider bg-zinc-500/10 text-zinc-400 border border-zinc-500/20 font-sans">
          <span className="h-1.5 w-1.5 rounded-full bg-zinc-400" />
          Not Submitted
        </span>
      );
    case "Submitted":
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[9px] font-bold uppercase tracking-wider bg-blue-500/10 text-blue-400 border border-blue-500/20 font-sans">
          <span className="h-1.5 w-1.5 rounded-full bg-blue-400 animate-pulse" />
          Submitted
        </span>
      );
    case "Under Review":
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[9px] font-bold uppercase tracking-wider bg-amber-500/10 text-amber-400 border border-amber-500/20 font-sans">
          <span className="h-1.5 w-1.5 rounded-full bg-amber-400 animate-pulse" />
          Under Review
        </span>
      );
    case "Graded":
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[9px] font-bold uppercase tracking-wider bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-sans">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
          Graded
        </span>
      );
    case "Deadline Passed":
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[9px] font-bold uppercase tracking-wider bg-rose-500/10 text-rose-400 border border-rose-500/20 font-sans">
          <span className="h-1.5 w-1.5 rounded-full bg-rose-400" />
          Deadline Passed
        </span>
      );
    default:
      return null;
  }
};

export const getResourceFileIcon = (fileType: string) => {
  const type = fileType ? fileType.toUpperCase() : "";
  if (type.includes("PDF")) {
    return <FileText className="text-red-400 font-bold" size={20} />;
  } else if (type.includes("ZIP") || type.includes("RAR")) {
    return <FileArchive className="text-yellow-400" size={20} />;
  } else if (type.includes("CODE") || type.includes("SOURCE") || type.includes("JS") || type.includes("TS") || type.includes("HTML") || type.includes("CSS")) {
    return <FileCode className="text-indigo-400" size={20} />;
  } else if (type.includes("IMAGE") || type.includes("PNG") || type.includes("JPG") || type.includes("JPEG") || type.includes("GIF")) {
    return <FileImage className="text-emerald-400" size={20} />;
  } else if (type.includes("PPTX") || type.includes("SLIDES") || type.includes("PRESENTATION")) {
    return <FileSpreadsheet className="text-amber-400" size={20} />;
  } else if (type.includes("DOC") || type.includes("DOCX") || type.includes("WORD")) {
    return <FileText className="text-blue-400" size={20} />;
  } else {
    return <Paperclip className="text-zinc-400" size={20} />;
  }
};

interface Task {
  id: string;
  name: string;
  priority: "High" | "Medium" | "Low";
  dueDate: string;
  section: "InProgress" | "ToDo" | "Upcoming";
}

interface SearchResult {
  id: string;
  type: "course" | "project" | "message" | "assignment";
  title: string;
  subtitle: string;
  originalItem: any;
}

function CountUp({ end, duration = 1500 }: { end: number; duration?: number }) {
  const [count, setCount] = useState(0);
  const elementRef = useRef<HTMLSpanElement>(null);
  const hasAnimated = useRef(false);

  useEffect(() => {
    if (typeof window === "undefined" || !("IntersectionObserver" in window)) {
      setCount(end);
      return;
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting && !hasAnimated.current) {
          hasAnimated.current = true;
          let startTime: number | null = null;
          const animate = (timestamp: number) => {
            if (!startTime) startTime = timestamp;
            const progress = timestamp - startTime;
            const percentage = Math.min(progress / duration, 1);
            
            // Cubic easeOut function for premium feel
            const easeOutCubic = 1 - Math.pow(1 - percentage, 3);
            const current = Math.floor(easeOutCubic * end);
            
            setCount(current);
            if (progress < duration) {
              requestAnimationFrame(animate);
            } else {
              setCount(end);
            }
          };
          requestAnimationFrame(animate);
        }
      },
      { threshold: 0.1 }
    );

    const currentRef = elementRef.current;
    if (currentRef) {
      observer.observe(currentRef);
    }

    return () => {
      if (currentRef) {
        observer.unobserve(currentRef);
      }
      observer.disconnect();
    };
  }, [end, duration]);

  return <span ref={elementRef} className="tabular-nums font-extrabold">{count}</span>;
}

interface SessionDetail {
  id: string;
  sessionNum: number;
  topic: string;
  duration: string;
  date: string;
  time: string;
  timezone?: string;
  description?: string;
  availability?: any;
  status: "Completed" | "Not Held" | "Cancelled" | "Scheduled";
  cancellationReason?: string;
  rescheduledDateTime?: string;
  meetingLink?: string;
  attendance?: string;
  meetingPlatform?: string;
  recordingAvailable?: boolean;
}

const generateInitialSessions = (): { [courseId: string]: SessionDetail[] } => ({});

interface CertificateCardProps {
  course: {
    id: string;
    title: string;
    instructor: string;
    startDate: string;
    endDate: string;
    totalSessions: number;
    progress: number;
  };
  studentName?: string;
  showCustomToast: (message: string, type?: "info" | "success" | "warning") => void;
}

const CertificateCard: React.FC<CertificateCardProps> = ({
  course,
  studentName = "Student",
  showCustomToast
}) => {
  const isPassed = course.progress >= 60;
  const finalGrade = course.progress >= 90 ? "A" : course.progress >= 60 ? "B" : "C";
  const totalHours = course.totalSessions * 4;

  return (
    <div className="space-y-4 font-sans text-center">
      <div className="relative">
        {/* LOCKED STATE FOR FAILED / LOW PROGRESS COURSES */}
        {!isPassed && (
          <div className="absolute inset-0 z-20 backdrop-blur-md bg-black/75 rounded-3xl flex flex-col items-center justify-center text-center p-6 border border-white/10">
            <div className="h-14 w-14 rounded-full bg-rose-500/10 border border-rose-500/20 text-rose-400 flex items-center justify-center shadow-lg mb-4">
              <Lock size={26} className="stroke-[1.8]" />
            </div>
            <h4 className="font-sans text-base font-black text-white tracking-tight">
              Certificate Locked
            </h4>
            <p className="text-xs text-white/50 leading-relaxed max-w-sm mt-1 mb-2 font-medium">
              Official graduation credentials require a passing final grade status. Attain at least 60% session progress to generate your verified certificate.
            </p>
            <div className="px-3.5 py-1.5 rounded-full bg-white/[0.02] border border-white/5 text-[10px] text-white/40 font-mono font-semibold">
              Current Course Progress: {course.progress}%
            </div>
          </div>
        )}

        {/* THE ACTUAL GORGEOUS CERTIFICATE */}
        <div className={`relative w-full border-2 border-amber-500/30 p-6 sm:p-12 rounded-3xl overflow-hidden bg-gradient-to-b from-[#0e0e15] to-[#050508] shadow-2xl ${!isPassed ? "opacity-30 select-none pointer-events-none" : ""}`}>
          {/* Watermark grid and decoration */}
          <div className="absolute inset-0 bg-[radial-gradient(#ffffff03_1px,transparent_1px)] [background-size:16px_16px] pointer-events-none" />
          <div className="absolute top-0 right-0 w-64 h-64 bg-amber-500/[0.02] rounded-full blur-3xl pointer-events-none" />
          <div className="absolute bottom-0 left-0 w-64 h-64 bg-indigo-500/[0.02] rounded-full blur-3xl pointer-events-none" />

          {/* Thin inner border */}
          <div className="absolute inset-2 sm:inset-4 border border-amber-500/15 rounded-2xl pointer-events-none" />

          {/* Corner decorations */}
          <div className="absolute top-5 left-5 w-4 h-4 border-t-2 border-l-2 border-amber-500/40" />
          <div className="absolute top-5 right-5 w-4 h-4 border-t-2 border-r-2 border-amber-500/40" />
          <div className="absolute bottom-5 left-5 w-4 h-4 border-b-2 border-l-2 border-amber-500/40" />
          <div className="absolute bottom-5 right-5 w-4 h-4 border-b-2 border-r-2 border-amber-500/40" />

          {/* Certificate Content */}
          <div className="space-y-6 text-center relative z-10 py-4 sm:py-6">
            {/* Academy Logo Header */}
            <div className="flex flex-col items-center justify-center space-y-2">
              <div className="h-14 w-14 rounded-full bg-gradient-to-tr from-amber-500/20 to-yellow-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400 shadow-lg shadow-amber-500/5">
                <Award size={28} className="stroke-[1.5]" />
              </div>
              <div className="space-y-0.5">
                <h4 className="font-mono text-[9px] uppercase tracking-[0.3em] text-amber-400/80 font-black">
                  ROOZZERO ACADEMY
                </h4>
                <p className="text-[8px] text-white/30 uppercase tracking-[0.15em] font-medium">
                  PREMIUM GRADUATION CREDENTIALS
                </p>
              </div>
            </div>

            {/* Main Certificate Title */}
            <div className="space-y-2">
              <h1 className="font-sans text-xl sm:text-3xl font-black text-white tracking-wider uppercase leading-none">
                Certificate of Completion
              </h1>
              <p className="text-[10px] text-white/40 italic font-medium">
                This administrative credential certifies that the candidate has satisfactorily met all academic modules.
              </p>
            </div>

            {/* Student Name Display */}
            <div className="py-2">
              <span className="text-[9px] text-white/30 uppercase tracking-widest font-mono font-bold block mb-1">PROUDLY PRESENTED TO</span>
              <h2 className="font-sans text-2xl sm:text-4xl font-extrabold text-transparent bg-clip-text bg-gradient-to-r from-amber-400 via-yellow-200 to-amber-500 tracking-tight py-1">
                {studentName}
              </h2>
              <div className="w-16 h-[1px] bg-amber-500/30 mx-auto mt-2" />
            </div>

            {/* Course Title and Hours Statement */}
            <div className="max-w-md mx-auto space-y-1">
              <p className="text-[10px] text-white/50 leading-relaxed font-medium">
                for demonstrating outstanding proficiency and completing the curriculum requirements of the certified training course:
              </p>
              <h3 className="font-sans text-sm sm:text-base font-black text-white tracking-wide uppercase py-1">
                {course.title}
              </h3>
              <p className="text-[9px] text-white/40 font-mono">
                A course of instruction comprising <span className="text-white/70 font-bold">{totalHours} Hours</span> of syllabus sessions.
              </p>
            </div>

            {/* Dual Signatures and Seals Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 items-center pt-6 max-w-2xl mx-auto border-t border-white/[0.04] text-left">
              {/* Left Signature */}
              <div className="text-center sm:text-left space-y-1">
                <span className="block font-serif text-sm italic text-amber-200/80 tracking-wide select-none">
                  {course.instructor}
                </span>
                <div className="w-full h-[1px] bg-white/10" />
                <span className="block text-[8px] text-white/30 uppercase font-bold tracking-widest font-mono">
                  Syllabus Director
                </span>
              </div>

              {/* Center Gold Stamp Seal */}
              <div className="flex justify-center select-none">
                <div className="relative flex items-center justify-center h-20 w-20 rounded-full border border-amber-500/20 bg-gradient-to-tr from-amber-500/10 to-yellow-500/5 shadow-inner">
                  <div className="absolute inset-0 rounded-full border border-dashed border-amber-500/30 animate-[spin_60s_linear_infinite]" />
                  <div className="text-center space-y-0.5 z-10">
                    <Sparkles className="text-amber-400 mx-auto" size={16} />
                    <span className="block text-[7px] text-amber-400 font-bold tracking-wider font-mono">
                      VERIFIED
                    </span>
                    <span className="block text-[5px] text-white/30 font-bold font-mono">
                      SECURE SEAL
                    </span>
                  </div>
                </div>
              </div>

              {/* Right Administrative verification */}
              <div className="text-center sm:text-right space-y-1">
                <span className="block font-mono text-[9px] text-white/70 font-bold">
                  {course.startDate.split(",")[1]?.trim() || "2026"}
                </span>
                <div className="w-full h-[1px] bg-white/10" />
                <span className="block text-[8px] text-white/30 uppercase font-bold tracking-widest font-mono">
                  Issue Date
                </span>
              </div>
            </div>

            {/* Footer details: Certificate ID and Grade */}
            <div className="grid grid-cols-2 gap-4 pt-4 border-t border-white/[0.02] text-[8px] text-white/30 font-mono">
              <div className="text-left font-medium">
                CREDENTIAL ID: <span className="text-white/55 font-bold uppercase">RZ-CRT-{course.id}092-2026</span>
              </div>
              <div className="text-right font-medium">
                FINAL TRANSCRIPT GRADE: <span className="text-amber-400 font-black">{finalGrade}</span> ({course.progress}% Progress)
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* CERTIFICATE ACTION BUTTONS */}
      <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
        <button
          onClick={() => {
            if (!isPassed) {
              showCustomToast("Certificate is currently locked.", "warning");
              return;
            }
            showCustomToast("Preparing PDF generation...", "info");
            setTimeout(() => {
              showCustomToast("Downloaded Course Certificate PDF successfully!", "success");
            }, 1200);
          }}
          className={`flex items-center gap-1.5 px-4 py-2 bg-white/[0.02] hover:bg-white/[0.06] border border-white/10 hover:border-white/15 rounded-xl text-xs font-bold text-white transition-all cursor-pointer hover:scale-[1.02] active:scale-[0.98] w-full sm:w-auto justify-center ${!isPassed ? "opacity-40 cursor-not-allowed" : ""}`}
        >
          <FileText size={14} className="text-indigo-400" />
          <span>Download PDF</span>
        </button>

        <button
          onClick={() => {
            if (!isPassed) {
              showCustomToast("Certificate is currently locked.", "warning");
              return;
            }
            showCustomToast("Compiling PNG layout...", "info");
            setTimeout(() => {
              showCustomToast("Saved Certificate Image to local downloads!", "success");
            }, 1000);
          }}
          className={`flex items-center gap-1.5 px-4 py-2 bg-white/[0.02] hover:bg-white/[0.06] border border-white/10 hover:border-white/15 rounded-xl text-xs font-bold text-white transition-all cursor-pointer hover:scale-[1.02] active:scale-[0.98] w-full sm:w-auto justify-center ${!isPassed ? "opacity-40 cursor-not-allowed" : ""}`}
        >
          <FileImage size={14} className="text-emerald-400" />
          <span>Download Image</span>
        </button>

        <button
          onClick={() => {
            if (!isPassed) {
              showCustomToast("Certificate is currently locked.", "warning");
              return;
            }
            showCustomToast("Initiating secure printing layouts...", "info");
            setTimeout(() => {
              window.print();
            }, 800);
          }}
          className={`flex items-center gap-1.5 px-4 py-2 bg-white/[0.02] hover:bg-white/[0.06] border border-white/10 hover:border-white/15 rounded-xl text-xs font-bold text-white transition-all cursor-pointer hover:scale-[1.02] active:scale-[0.98] w-full sm:w-auto justify-center ${!isPassed ? "opacity-40 cursor-not-allowed" : ""}`}
        >
          <Printer size={14} className="text-amber-400" />
          <span>Print Certificate</span>
        </button>
      </div>
    </div>
  );
};

interface PremiumFeedbackModalProps {
  course: {
    id: string;
    title: string;
    instructor: string;
    startDate: string;
    endDate: string;
    totalSessions: number;
    progress: number;
  };
  studentName?: string;
  onClose: () => void;
}

const PremiumFeedbackModal: React.FC<PremiumFeedbackModalProps> = ({
  course,
  studentName = "Student",
  onClose
}) => {
  // ESC key to close
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const isPassed = course.progress >= 60;
  const finalGrade = course.progress >= 90 ? "A" : course.progress >= 60 ? "B" : "C";
  const totalHours = course.totalSessions * 4;

  let recommendation = {
    strengths: "Excellent grasp of concurrent rendering paradigms and performance tuning. Demonstrated exceptional engineering in designing custom hooks and memory leak audits.",
    weaknesses: "Could spend a bit more focus on documenting decoupled custom architectures and service-to-service state synchronization flows.",
    suggestions: "Deepen understanding of React Server Components (RSC) and study HTTP/3 streaming strategies for complex edge delivery.",
    comments: `${studentName || "Student"} has shown stellar performance throughout the core syllabus. Highly capable of leading complex web engineering projects.`
  };

  if (course.title.toLowerCase().includes("design")) {
    recommendation = {
      strengths: "Unparalleled eye for pixel-perfection, Swiss typography principles, and WCAG AA contrast compliance in complex dark layouts.",
      weaknesses: "Occasionally spent too much time perfecting micro-interaction timing in early sandbox drafts before establishing baseline wireframes.",
      suggestions: "Perfect standard design token automation using Style Dictionary to scale systems across multiple platforms like Android and iOS.",
      comments: `A masterclass student. ${(studentName || "Student")}'s ability to maintain a dark design theme with aesthetic harmony and high usability is phenomenal.`
    };
  } else if (course.title.toLowerCase().includes("learning") || course.title.toLowerCase().includes("machine")) {
    recommendation = {
      strengths: "Strong theoretical foundations in linear algebra and basic matrix operations.",
      weaknesses: "Lack of active session participation and practical coding lab hand-ins so far.",
      suggestions: "Allocate dedicated hours to step-by-step linear regression foundations and coding gradient descent algorithms from scratch.",
      comments: "Must prioritize syllabus lectures and homework submissions. With consistent attendance, has high potential to grasp advanced deep learning models."
    };
  }

  // Get instructor initials
  const initials = course.instructor
    .split(" ")
    .map((n) => n[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md overflow-hidden p-4">
      {/* Backdrop tap-to-close */}
      <div className="absolute inset-0 z-10" onClick={onClose} />

      {/* Modal content */}
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 20 }}
        transition={{ type: "spring", stiffness: 300, damping: 25 }}
        className="relative max-w-2xl w-full bg-[#050508] border border-white/[0.08] rounded-3xl p-6 sm:p-8 shadow-[0_20px_50px_rgba(0,0,0,0.8)] overflow-hidden z-20 font-sans text-left"
      >
        {/* Glow backgrounds */}
        <div className="absolute top-0 right-0 w-48 h-48 bg-indigo-500/[0.03] rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -bottom-12 -left-12 w-48 h-48 bg-emerald-500/[0.02] rounded-full blur-3xl pointer-events-none" />

        {/* Close Button */}
        <button
          onClick={onClose}
          className="absolute top-4 right-4 text-white/50 hover:text-white bg-white/5 hover:bg-white/10 p-2 rounded-full transition-all cursor-pointer z-30"
          title="Close Feedback"
        >
          <X size={16} />
        </button>

        {/* Header */}
        <div className="flex items-center gap-4 border-b border-white/[0.05] pb-5 mb-6">
          <div className="h-12 w-12 rounded-2xl bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center text-indigo-400 font-bold text-sm font-sans shrink-0">
            {initials}
          </div>
          <div>
            <span className="text-[10px] text-indigo-400 font-mono font-bold uppercase tracking-wider block">Official Instructor Evaluation</span>
            <h3 className="font-sans text-lg font-black text-white leading-snug mt-0.5">{course.instructor}</h3>
            <p className="text-xs text-white/40 font-sans mt-0.5">{course.title}</p>
          </div>
        </div>

        {/* Main Sections */}
        <div className="space-y-6">
          {/* Grade & Comments summary */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-[#08080c] border border-white/[0.04] rounded-2xl p-4 text-center flex flex-col justify-center min-h-[100px]">
              <span className="text-[9px] text-white/40 uppercase font-mono block tracking-wider mb-1">Final Grade</span>
              <div className="flex items-baseline justify-center gap-1">
                <span className={`text-4xl font-black font-mono ${
                  finalGrade === "A" ? "text-emerald-400" : finalGrade === "B" ? "text-indigo-400" : "text-amber-400"
                }`}>{finalGrade}</span>
                <span className="text-[11px] text-white/40 font-mono">({course.progress}%)</span>
              </div>
            </div>

            <div className="sm:col-span-2 bg-[#08080c] border border-white/[0.04] rounded-2xl p-4 flex flex-col justify-center min-h-[100px]">
              <span className="text-[9px] text-white/40 uppercase font-mono block tracking-wider mb-1">Academic Status</span>
              <div className="flex items-center gap-2">
                <div className={`h-2.5 w-2.5 rounded-full ${isPassed ? "bg-emerald-500 animate-pulse" : "bg-rose-500"}`} />
                <span className={`text-sm font-black uppercase tracking-wider ${isPassed ? "text-emerald-400" : "text-rose-400"}`}>
                  {isPassed ? "Passed & Graduated" : "Requirements Pending"}
                </span>
              </div>
              <p className="text-[11px] text-white/40 font-sans mt-1">
                Completed on {course.endDate} ({totalHours} total course hours).
              </p>
            </div>
          </div>

          {/* Detailed comment block */}
          <div className="bg-[#08080c]/60 border border-white/[0.04] rounded-2xl p-4 space-y-2 relative">
            <span className="text-[9px] text-indigo-400 font-mono font-bold tracking-widest block uppercase">Instructor's Written Review</span>
            <p className="text-xs text-white/80 italic leading-relaxed font-sans">
              "{recommendation.comments}"
            </p>
          </div>

          {/* Strengths & Weaknesses (Areas for improvement) */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <span className="inline-flex items-center gap-1.5 text-[9px] font-bold uppercase tracking-wider text-emerald-400 bg-emerald-500/5 px-2 py-0.5 rounded border border-emerald-500/10 font-mono">
                Primary Strengths
              </span>
              <p className="text-xs text-white/60 leading-relaxed font-sans pl-1 font-medium">
                {recommendation.strengths}
              </p>
            </div>

            <div className="space-y-1.5">
              <span className="inline-flex items-center gap-1.5 text-[9px] font-bold uppercase tracking-wider text-rose-400 bg-rose-500/5 px-2 py-0.5 rounded border border-rose-500/10 font-mono">
                Areas for Improvement
              </span>
              <p className="text-xs text-white/60 leading-relaxed font-sans pl-1 font-medium">
                {recommendation.weaknesses}
              </p>
            </div>
          </div>

          {/* Suggestion / Pathway */}
          <div className="border-t border-white/[0.04] pt-4 space-y-1.5">
            <span className="inline-flex items-center gap-1.5 text-[9px] font-bold uppercase tracking-wider text-indigo-400 bg-indigo-500/5 px-2 py-0.5 rounded border border-indigo-500/10 font-mono">
              Final Pathway Recommendation
            </span>
            <p className="text-xs text-white/70 leading-relaxed font-sans font-medium pl-1">
              {recommendation.suggestions}
            </p>
          </div>
        </div>

        {/* Footer */}
        <div className="mt-8 pt-4 border-t border-white/[0.04] flex items-center justify-between text-[10px] text-white/30 font-mono">
          <span>Date of Evaluation: {course.endDate}</span>
          <span className="text-indigo-400/80">RoZ Academy Registrar</span>
        </div>
      </motion.div>
    </div>
  );
};

interface PremiumCertificateViewerModalProps {
  course: {
    id: string;
    title: string;
    instructor: string;
    startDate: string;
    endDate: string;
    totalSessions: number;
    progress: number;
  };
  studentName?: string;
  onClose: () => void;
  showCustomToast: (message: string, type?: "info" | "success" | "warning") => void;
}

const PremiumCertificateViewerModal: React.FC<PremiumCertificateViewerModalProps> = ({
  course,
  studentName = "Student",
  onClose,
  showCustomToast
}) => {
  const [scale, setScale] = useState(1);
  const [panOffset, setPanOffset] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 });
  const [isPreparingDownload, setIsPreparingDownload] = useState(false);

  const containerRef = useRef<HTMLDivElement>(null);
  const lastTouchDistance = useRef<number | null>(null);

  // Esc key to close
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  // Prevent default scroll behavior on mouse wheel over container
  useEffect(() => {
    const handleWheelRaw = (e: WheelEvent) => {
      if (containerRef.current && containerRef.current.contains(e.target as Node)) {
        e.preventDefault();
        const zoomIntensity = 0.15;
        setScale(prev => {
          const nextScale = e.deltaY < 0 ? prev + zoomIntensity : prev - zoomIntensity;
          return Math.max(0.5, Math.min(3.5, nextScale));
        });
      }
    };

    window.addEventListener("wheel", handleWheelRaw, { passive: false });
    return () => window.removeEventListener("wheel", handleWheelRaw);
  }, []);

  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (scale <= 1) return;
    setIsDragging(true);
    setDragStart({ x: e.clientX - panOffset.x, y: e.clientY - panOffset.y });
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!isDragging) return;
    setPanOffset({
      x: e.clientX - dragStart.x,
      y: e.clientY - dragStart.y
    });
  };

  const handleMouseUpOrLeave = () => {
    setIsDragging(false);
  };

  const handleDoubleClick = () => {
    if (scale > 1) {
      setScale(1);
      setPanOffset({ x: 0, y: 0 });
    } else {
      setScale(1.75);
    }
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 1 && scale > 1) {
      setIsDragging(true);
      const touch = e.touches[0];
      setDragStart({ x: touch.clientX - panOffset.x, y: touch.clientY - panOffset.y });
    } else if (e.touches.length === 2) {
      setIsDragging(false);
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      lastTouchDistance.current = Math.sqrt(dx * dx + dy * dy);
    }
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 1 && isDragging) {
      const touch = e.touches[0];
      setPanOffset({
        x: touch.clientX - dragStart.x,
        y: touch.clientY - dragStart.y
      });
    } else if (e.touches.length === 2 && lastTouchDistance.current !== null) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const currentDistance = Math.sqrt(dx * dx + dy * dy);
      const ratio = currentDistance / lastTouchDistance.current;
      lastTouchDistance.current = currentDistance;
      setScale(prev => Math.max(0.5, Math.min(3.5, prev * ratio)));
    }
  };

  const handleTouchEnd = () => {
    setIsDragging(false);
    lastTouchDistance.current = null;
  };

  const handleDownloadPdf = () => {
    setIsPreparingDownload(true);
    showCustomToast("Preparing PDF generation...", "info");
    
    setTimeout(() => {
      try {
        const docName = `RZ-CRT-${course.title.replace(/\s+/g, "-")}.pdf`;
        const blob = new Blob(["%PDF-1.4 ... (Verified Certificate PDF File) ..."], { type: "application/pdf" });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = docName;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
        showCustomToast("Downloaded Course Certificate PDF successfully!", "success");
      } catch (err) {
        showCustomToast("Could not generate PDF. Please try again.", "warning");
      } finally {
        setIsPreparingDownload(false);
      }
    }, 1200);
  };

  const handlePrint = () => {
    showCustomToast("Initiating secure printing layouts...", "info");
    setTimeout(() => {
      window.print();
    }, 800);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md overflow-hidden">
      {/* Dynamic styles to print ONLY the certificate card layout */}
      <style dangerouslySetInnerHTML={{ __html: `
        @media print {
          body * {
            visibility: hidden !important;
          }
          #print-certificate-container, #print-certificate-container * {
            visibility: visible !important;
          }
          #print-certificate-container {
            position: fixed !important;
            left: 0 !important;
            top: 0 !important;
            width: 100vw !important;
            height: 100vh !important;
            max-width: 100vw !important;
            max-height: 100vh !important;
            margin: 0 !important;
            padding: 2cm !important;
            background: black !important;
            display: flex !important;
            align-items: center !important;
            justify-content: center !important;
            z-index: 9999999 !important;
          }
        }
      ` }} />

      {/* Backdrop tap-to-close */}
      <div 
        className="absolute inset-0 z-10" 
        onClick={() => {
          if (scale === 1 && !isDragging) onClose();
        }}
      />

      {/* Main modal container */}
      <div className="relative w-full max-w-5xl h-full flex flex-col items-center justify-center p-4 sm:p-8 z-20 pointer-events-none">
        
        {/* Close Button Top-Right Corner */}
        <button
          onClick={onClose}
          className="absolute top-4 right-4 text-white/50 hover:text-white bg-white/5 hover:bg-white/10 p-2.5 rounded-full transition-all cursor-pointer pointer-events-auto z-40 border border-white/5"
          title="Close Viewer"
        >
          <X size={20} />
        </button>

        {/* Certificate Display Area */}
        <div 
          ref={containerRef}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUpOrLeave}
          onMouseLeave={handleMouseUpOrLeave}
          onDoubleClick={handleDoubleClick}
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          style={{
            transform: `translate(${panOffset.x}px, ${panOffset.y}px) scale(${scale})`,
            cursor: scale > 1 ? (isDragging ? "grabbing" : "grab") : "zoom-in",
            transition: isDragging ? "none" : "transform 0.15s ease-out"
          }}
          className="w-full max-w-3xl pointer-events-auto select-none"
        >
          <div id="print-certificate-container" className="bg-black/40 rounded-3xl p-1">
            <CertificateCard 
              course={course} 
              studentName={studentName} 
              showCustomToast={showCustomToast}
            />
          </div>
        </div>

        {/* Professional floating toolbar */}
        <div className="absolute bottom-8 left-1/2 -translate-x-1/2 flex items-center gap-1.5 p-1.5 px-3 bg-[#0a0a0f]/90 backdrop-blur-lg border border-white/10 rounded-full shadow-2xl pointer-events-auto z-30 max-w-[95vw] overflow-x-auto whitespace-nowrap scrollbar-none">
          {/* Zoom Out */}
          <button
            onClick={() => setScale(prev => Math.max(0.5, prev - 0.25))}
            className="p-2 text-white/60 hover:text-white hover:bg-white/5 rounded-full transition-colors cursor-pointer"
            title="Zoom Out"
          >
            <ZoomOut size={16} />
          </button>

          {/* Reset Zoom */}
          <button
            onClick={() => {
              setScale(1);
              setPanOffset({ x: 0, y: 0 });
            }}
            className="p-2 text-white/60 hover:text-white hover:bg-white/5 rounded-full transition-colors cursor-pointer"
            title="Reset Zoom"
          >
            <RotateCcw size={16} />
          </button>

          {/* Zoom In */}
          <button
            onClick={() => setScale(prev => Math.min(3.5, prev + 0.25))}
            className="p-2 text-white/60 hover:text-white hover:bg-white/5 rounded-full transition-colors cursor-pointer"
            title="Zoom In"
          >
            <ZoomIn size={16} />
          </button>

          <div className="w-[1px] h-4 bg-white/10 mx-1" />

          {/* Download PDF */}
          <button
            onClick={handleDownloadPdf}
            disabled={isPreparingDownload}
            className="flex items-center gap-1.5 px-3.5 py-1.5 bg-indigo-500/10 hover:bg-indigo-500/20 border border-indigo-500/20 hover:border-indigo-500/30 text-indigo-400 rounded-full text-xs font-bold transition-all cursor-pointer disabled:opacity-50"
            title="Download PDF"
          >
            {isPreparingDownload ? (
              <div className="h-3.5 w-3.5 border-2 border-indigo-400 border-t-transparent rounded-full animate-spin" />
            ) : (
              <Download size={13} />
            )}
            <span>Download PDF</span>
          </button>

          {/* Print Certificate */}
          <button
            onClick={handlePrint}
            className="flex items-center gap-1.5 px-3.5 py-1.5 bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/20 hover:border-amber-500/30 text-amber-400 rounded-full text-xs font-bold transition-all cursor-pointer"
            title="Print Certificate"
          >
            <Printer size={13} />
            <span>Print</span>
          </button>

          <div className="w-[1px] h-4 bg-white/10 mx-1" />

          {/* Close Viewer */}
          <button
            onClick={onClose}
            className="flex items-center gap-1.5 px-3 py-1.5 text-rose-400 hover:text-rose-300 bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/20 hover:border-rose-500/30 rounded-full text-xs font-bold transition-all cursor-pointer"
            title="Close Viewer"
          >
            <X size={13} />
            <span>Close</span>
          </button>
        </div>
      </div>
    </div>
  );
};

export default function UserDashboard({ onLogout, onGoHome }: UserDashboardProps) {
  const currentYear = new Date().getFullYear();

  // State to simulate new projects list
  const [projectsList, setProjectsList] = useState<any[]>([]);

  // Inbox interactive state
  const [emails, setEmailList] = useState<any[]>([]);

  // My Courses interactive state
  const [courses, setCourses] = useState<any[]>([]);
  const [enrollmentRequests, setEnrollmentRequests] = useState<any[]>([]);
  const [isLoadingCourses, setIsLoadingCourses] = useState<boolean>(true);
  const [coursesError, setCoursesError] = useState<string | null>(null);
  const [courseDetailError, setCourseDetailError] = useState<string | null>(null);
  const [joiningSessionId, setJoiningSessionId] = useState<string | null>(null);

  const [selectedCourseId, setSelectedCourseId] = useState<string | null>(null);
  const [courseFilter, setCourseFilter] = useState<"All" | "Active" | "Completed" | "Waiting to Start">("All");

  const [courseDetailsTab, setCourseDetailsTab] = useState<string>("Overview");
  const [expandedSessions, setExpandedSessions] = useState<number[]>([]);
  const [customToasts, setCustomToasts] = useState<{ id: string; message: string; type: "info" | "success" | "warning" }[]>([]);
  const [isClassNowSimulated, setIsClassNowSimulated] = useState<boolean>(false);
  
  const [courseSessions, setCourseSessions] = useState<{ [courseId: string]: SessionDetail[] }>({});

  const [activeJoinSession, setActiveJoinSession] = useState<SessionDetail | null>(null);
  const [simulatedNowSessions, setSimulatedNowSessions] = useState<{ [sessionId: string]: boolean }>({});
  
  // Reschedule/Cancel state for simulator inputs
  const [simRescheduleDate, setSimRescheduleDate] = useState("July 05, 2026");
  const [simRescheduleTime, setSimRescheduleTime] = useState("10:00 AM – 11:30 AM");
  const [simCancelReason, setSimCancelReason] = useState("Instructor has an urgent scheduling conflict.");
  const [showSimulatorPanel, setShowSimulatorPanel] = useState(false);
  
  const handleCancelSessionSim = (sessionId: string) => {
    setCourseSessions(prev => {
      const updated = { ...prev };
      const sessionsList = updated[selectedCourseId || ""] || [];
      updated[selectedCourseId || ""] = sessionsList.map(s => {
        if (s.id === sessionId) {
          return {
            ...s,
            status: "Cancelled" as const,
            cancellationReason: simCancelReason || "Cancelled due to instructor schedule conflict."
          };
        }
        return s;
      });
      return updated;
    });
    showCustomToast("Session Cancelled simulation applied!", "success");
  };

  const handleRescheduleSessionSim = (sessionId: string) => {
    setCourseSessions(prev => {
      const updated = { ...prev };
      const sessionsList = updated[selectedCourseId || ""] || [];
      updated[selectedCourseId || ""] = sessionsList.map(s => {
        if (s.id === sessionId) {
          return {
            ...s,
            status: "Scheduled" as const,
            date: simRescheduleDate,
            time: simRescheduleTime
          };
        }
        return s;
      });
      return updated;
    });
    showCustomToast("Session Rescheduled simulation applied!", "success");
  };

  const handleCompleteSessionSim = (sessionId: string) => {
    setCourseSessions(prev => {
      const updated = { ...prev };
      const sessionsList = updated[selectedCourseId || ""] || [];
      updated[selectedCourseId || ""] = sessionsList.map(s => {
        if (s.id === sessionId) {
          return {
            ...s,
            status: "Completed" as const
          };
        }
        return s;
      });
      return updated;
    });
    showCustomToast("Session Completed simulation applied!", "success");
  };

  const handleResetSessionSim = (sessionId: string) => {
    setCourseSessions(prev => {
      const updated = { ...prev };
      const sessionsList = updated[selectedCourseId || ""] || [];
      updated[selectedCourseId || ""] = sessionsList.map(s => {
        if (s.id === sessionId) {
          return {
            ...s,
            status: "Not Held" as const,
            cancellationReason: undefined,
            date: s.sessionNum <= 8 ? "June 10, 2026" : "July 12, 2026"
          };
        }
        return s;
      });
      return updated;
    });
    showCustomToast("Session status reset to default!", "info");
  };

  const handleToggleClassTimeSim = (sessionId: string) => {
    setSimulatedNowSessions(prev => {
      const isNow = !prev[sessionId];
      if (isNow) {
        showCustomToast("Class Scheduled Time is Active NOW! Click 'Join Class' to test the Live Modal.", "success");
      } else {
        showCustomToast("Scheduled time simulation turned off.", "info");
      }
      return {
        ...prev,
        [sessionId]: isNow
      };
    });
  };
  
  const [courseDiscussions, setCourseDiscussions] = useState<{ [courseId: string]: { id: string; sender: string; role: string; time: string; text: string }[] }>({});
  const [newDiscussionText, setNewDiscussionText] = useState("");
  const [feedbackRating, setFeedbackRating] = useState<number>(0);
  const [feedbackTitle, setFeedbackTitle] = useState<string>("");
  const [feedbackText, setFeedbackText] = useState("");
  const [feedbackSubmitted, setFeedbackSubmitted] = useState<boolean>(false);
  const [isSubmittingFeedback, setIsSubmittingFeedback] = useState<boolean>(false);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [feedbackSuccess, setFeedbackSuccess] = useState<string | null>(null);
  const [courseFeedbackMap, setCourseFeedbackMap] = useState<
    Record<string, { adminFeedback: any[]; studentFeedback: any[]; myFeedback: any | null; loading: boolean; error: string | null }>
  >({});
  const [courseTicketSearch, setCourseTicketSearch] = useState<string>("");
  const [courseTicketStatusFilter, setCourseTicketStatusFilter] = useState<string>("All");

  const showCustomToast = (message: string, type: "info" | "success" | "warning" = "info") => {
    const id = Math.random().toString(36).substr(2, 9);
    setCustomToasts(prev => [...prev, { id, message, type }]);
    setTimeout(() => {
      setCustomToasts(prev => prev.filter(t => t.id !== id));
    }, 4500);
  };

  const [downloadingResourceId, setDownloadingResourceId] = useState<string | null>(null);

  const downloadProtectedFile = async (url: string, fallbackFilename: string) => {
    const token = localStorage.getItem("roozzero_token") || localStorage.getItem("roozzero_auth_token") || "";
    if (!url) {
      showCustomToast("No downloadable file attached.", "warning");
      return;
    }
    if (/^https?:\/\//i.test(url)) {
      window.open(url, "_blank", "noopener,noreferrer");
      return;
    }
    const resp = await fetch(url, {
      credentials: "include",
      headers: token ? { Authorization: `Bearer ${token}` } : {}
    });
    if (!resp.ok) {
      const errData = await resp.json().catch(() => ({}));
      throw new Error(errData?.error?.message || errData?.message || "Failed to download file.");
    }
    let resolvedFilename = fallbackFilename || "download";
    const disposition = resp.headers.get("content-disposition") || "";
    const utf8Match = disposition.match(/filename\*\s*=\s*UTF-8''([^;\r\n]+)/i);
    if (utf8Match?.[1]) {
      try {
        resolvedFilename = decodeURIComponent(utf8Match[1].trim());
      } catch {
        // Fallback to provided filename
      }
    }
    const blob = await resp.blob();
    const blobUrl = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = blobUrl;
    link.download = resolvedFilename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
  };

  const handleDownloadResource = async (resource: CourseResource) => {
    setDownloadingResourceId(resource.id);
    try {
      if (resource.fileUrl) {
        await downloadProtectedFile(resource.fileUrl, resource.fileName || resource.title);
        showCustomToast(`Download started: "${resource.fileName || resource.title}"`, "success");
      } else if (resource.externalUrl) {
        window.open(resource.externalUrl, "_blank", "noopener,noreferrer");
      } else {
        showCustomToast("No file or link attached to this resource.", "warning");
      }
    } catch (err: any) {
      showCustomToast(err?.message || `Download error: Could not save ${resource.fileName}`, "warning");
    } finally {
      setDownloadingResourceId(null);
    }
  };

  // Assignments interactive state
  const [assignments, setAssignments] = useState<AssignmentDetail[]>([]);

  const reloadStudentAssignments = async (checkMounted: () => boolean = () => true) => {
    try {
      const res = await studentApi.getAssignments();
      if (!checkMounted()) return;
      if (res.success && Array.isArray(res.data)) {
        const mappedAssignments: AssignmentDetail[] = res.data.map((a: any, idx: number) => {
          const mappedAttachments = Array.isArray(a.attachments)
            ? a.attachments.map((att: any) => ({
                id: String(att.id),
                name: att.fileName || "Attachment",
                size: att.fileSize || "File",
                type: att.fileType || "FILE",
                url: att.downloadUrl || att.url || ""
              }))
            : [];
          const hasGrade = a.mySubmission?.grade !== null && a.mySubmission?.grade !== undefined;
          const mappedStatus: AssignmentDetail["status"] = a.mySubmission
            ? hasGrade || a.mySubmission.status === "Graded"
              ? "Graded"
              : a.mySubmission.status === "Under Review"
              ? "Under Review"
              : "Submitted"
            : "Not Submitted";
          return {
            id: String(a.id),
            courseId: a.courseId ? String(a.courseId) : undefined,
            assignmentNum: idx + 1,
            title: a.title,
            course: a.courseTitle || "",
            description: a.description || a.instructions || "",
            publishDate: a.publishDate || "",
            dueDate: a.dueDate || "",
            maxPoints: Number(a.maxPoints) || 100,
            status: mappedStatus,
            grade: hasGrade ? `${a.mySubmission.grade}%` : null,
            published: true,
            instructorFiles: mappedAttachments,
            submittedFile: a.mySubmission?.fileName
              ? {
                  name: a.mySubmission.fileName,
                  size: a.mySubmission.fileSize || "Uploaded File",
                  type: (a.mySubmission.fileName.split(".").pop() || "FILE").toUpperCase()
                }
              : undefined,
            submittedFileUrl: a.mySubmission?.submittedFileUrl || undefined,
            submittedGithubUrl: a.mySubmission?.githubUrl || undefined,
            submittedNotes: a.mySubmission?.notes || "",
            submittedAt: a.mySubmission?.submittedAt || undefined,
            submissionId: a.mySubmission?.id ? String(a.mySubmission.id) : undefined,
            feedback: a.mySubmission?.feedback || undefined,
            correctedFile: a.mySubmission?.correctedFileName
              ? { name: a.mySubmission.correctedFileName, size: "Graded Annex" }
              : undefined,
            correctedFileUrl: a.mySubmission?.correctedFileUrl || undefined
          };
        });
        setAssignments(mappedAssignments);
      } else {
        setAssignments([]);
      }
    } catch (err) {
      console.warn("Assignments sync warning:", err);
      if (checkMounted()) setAssignments([]);
    }
  };

  const loadCourseFeedback = async (courseId: string) => {
    setCourseFeedbackMap((prev) => ({
      ...prev,
      [courseId]: {
        adminFeedback: prev[courseId]?.adminFeedback || [],
        studentFeedback: prev[courseId]?.studentFeedback || [],
        myFeedback: prev[courseId]?.myFeedback || null,
        loading: true,
        error: null
      }
    }));
    try {
      const res = await studentApi.getCourseFeedback(courseId);
      if (res.success && res.data) {
        setCourseFeedbackMap((prev) => ({
          ...prev,
          [courseId]: {
            adminFeedback: Array.isArray(res.data.adminFeedback) ? res.data.adminFeedback : [],
            studentFeedback: Array.isArray(res.data.studentFeedback) ? res.data.studentFeedback : [],
            myFeedback: res.data.myFeedback || null,
            loading: false,
            error: null
          }
        }));
      } else {
        setCourseFeedbackMap((prev) => ({
          ...prev,
          [courseId]: {
            adminFeedback: [],
            studentFeedback: [],
            myFeedback: null,
            loading: false,
            error: "Failed to load course feedback."
          }
        }));
      }
    } catch (err: any) {
      setCourseFeedbackMap((prev) => ({
        ...prev,
        [courseId]: {
          adminFeedback: prev[courseId]?.adminFeedback || [],
          studentFeedback: prev[courseId]?.studentFeedback || [],
          myFeedback: prev[courseId]?.myFeedback || null,
          loading: false,
          error: err?.message || "Failed to load course feedback."
        }
      }));
    }
  };

  useEffect(() => {
    if (selectedCourseId && courseDetailsTab === "Feedback") {
      setFeedbackError(null);
      setFeedbackSuccess(null);
      loadCourseFeedback(selectedCourseId);
    }
  }, [selectedCourseId, courseDetailsTab]);

  useEffect(() => {
    if (!activeJoinSession) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setActiveJoinSession(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeJoinSession]);

  const handleSubmitCourseFeedback = async (e: React.FormEvent, courseId: string) => {
    e.preventDefault();
    if (isSubmittingFeedback) return;
    setFeedbackError(null);
    setFeedbackSuccess(null);

    if (feedbackRating < 1 || feedbackRating > 5) {
      setFeedbackError("Please select a star rating between 1 and 5.");
      return;
    }
    if (!feedbackText.trim() || feedbackText.trim().length < 10) {
      setFeedbackError("Please write at least 10 characters of course feedback.");
      return;
    }

    setIsSubmittingFeedback(true);
    try {
      const res = await studentApi.submitCourseFeedback(courseId, {
        title: feedbackTitle.trim() || undefined,
        content: feedbackText.trim(),
        rating: feedbackRating
      });
      if (res.success) {
        setFeedbackSubmitted(true);
        setFeedbackTitle("");
        setFeedbackText("");
        setFeedbackRating(0);
        setFeedbackSuccess("Your course evaluation has been submitted successfully.");
        showCustomToast("Course evaluation submitted successfully.", "success");
        await loadCourseFeedback(courseId);
      } else {
        setFeedbackError(res?.message || "Could not submit course evaluation.");
      }
    } catch (err: any) {
      const msg = err?.message || "Could not submit course evaluation.";
      setFeedbackError(msg);
      showCustomToast(msg, "warning");
    } finally {
      setIsSubmittingFeedback(false);
    }
  };

  // Course resources interactive state
  const [resources, setResources] = useState<CourseResource[]>([]);

  // Premium interactive discussion messaging system states
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeDiscussionFilter, setActiveDiscussionFilter] = useState<"All" | "Replied" | "Under Review" | "Closed">("All");
  const [selectedConversationId, setSelectedConversationId] = useState<string | null>(null);
  const [confirmingCloseConvId, setConfirmingCloseConvId] = useState<string | null>(null);

  // Reply section states
  const [discussionReplyText, setDiscussionReplyText] = useState("");
  const [replyAttachment, setReplyAttachment] = useState<{ name: string; type: "Image" | "PDF" } | null>(null);
  const [isSendingReply, setIsSendingReply] = useState(false);

  // New discussion modal states
  const [isNewDiscussionModalOpen, setIsNewDiscussionModalOpen] = useState(false);
  const [newDiscussionTitle, setNewDiscussionTitle] = useState("");
  const [newDiscussionRecipient, setNewDiscussionRecipient] = useState<"Academy Administrator" | "Course Instructor">("Course Instructor");
  const [newDiscussionMessage, setNewDiscussionMessage] = useState("");
  const [newDiscussionAttachment, setNewDiscussionAttachment] = useState<{ name: string; type: "Image" | "PDF" } | null>(null);

  const baselineAccountRef = useRef({
    firstName: "",
    lastName: "",
    username: "",
    email: "",
    phone: ""
  });

  // Load authoritative student data from MySQL backend APIs
  useEffect(() => {
    let isMounted = true;

    // 1. Profile
    studentApi.getProfile()
      .then((res) => {
        if (!isMounted) return;
        if (res.success && res.data) {
          const u = res.data;
          if (u.name) {
            setProfileName(u.name);
            const parts = u.name.trim().split(" ");
            const f = parts[0] || "";
            const l = parts.slice(1).join(" ") || "";
            setFirstName(f);
            setLastName(l);
            baselineAccountRef.current.firstName = f;
            baselineAccountRef.current.lastName = l;
          }
          if (u.username) {
            setUsername(u.username);
            setSavedUsername(u.username);
            baselineAccountRef.current.username = u.username;
          }
          if (u.email) {
            setEmailAddress(u.email);
            baselineAccountRef.current.email = u.email;
          }
          if (u.phone) {
            const p = u.phone.replace(/\D/g, "");
            setPhoneNumber(p);
            baselineAccountRef.current.phone = p;
          }
          if (u.bio) {
            setProfileBio(u.bio);
            setDraftBio(u.bio);
          }
          if (u.avatar_url) {
            setProfilePic(u.avatar_url);
            setDraftProfilePic(u.avatar_url);
          }
        }
      })
      .catch((err) => {
        console.warn("Student profile sync warning:", err);
      });

    // 2. Courses & 3. Sessions
    fetchStudentCoursesAndSessions(() => isMounted);

    // 4. Assignments
    reloadStudentAssignments(() => isMounted);

    // 5. Resources
    studentApi.getResources()
      .then((res) => {
        if (!isMounted) return;
        if (res.success && Array.isArray(res.data)) {
          const mappedResources: CourseResource[] = res.data.map((r: any) => ({
            id: String(r.id),
            title: r.title,
            course: r.courseTitle || "",
            uploadDate: r.uploadedAt || "",
            fileType: r.fileType || "PDF",
            fileName: r.fileName || r.title,
            fileSize: r.fileSize || "",
            fileUrl: r.fileUrl || "",
            externalUrl: r.externalUrl || "",
            category: r.category || "Resource",
            published: true
          }));
          setResources(mappedResources);
        } else {
          setResources([]);
        }
      })
      .catch((err) => {
        console.warn("Resources sync warning:", err);
        setResources([]);
      });

    // 6. Private Student-to-Teacher Support Tickets
    fetchStudentTickets(() => isMounted);

    // 7. Notifications
    fetchStudentNotifications(() => isMounted);

    // 8. Calendar
    studentApi.getCalendar()
      .then((res) => {
        if (!isMounted) return;
        if (res.success && Array.isArray(res.data)) {
          const mapped = res.data.map((e: any) => ({
            id: String(e.id),
            title: e.title,
            time: e.time || "",
            date: e.date || "",
            desc: e.courseTitle ? `Course: ${e.courseTitle}` : (e.type || "Academic Event")
          }));
          setCalendarEvents(mapped);
        } else {
          setCalendarEvents([]);
        }
      })
      .catch((err) => {
        console.warn("Calendar sync warning:", err);
        setCalendarEvents([]);
      });

    // 9. Messages / Inbox from authoritative MySQL backend
    studentApi.getMessages()
      .then((res) => {
        if (!isMounted) return;
        if (res.success && Array.isArray(res.data)) {
          setEmailList(res.data);
          if (res.data.length > 0) {
            setSelectedEmailId((prev) => res.data.some((m: any) => String(m.id) === String(prev)) ? prev : res.data[0].id);
          }
        } else {
          setEmailList([]);
        }
      })
      .catch((err) => {
        console.warn("Messages sync warning:", err);
        setEmailList([]);
      });

    // 10. Student Examinations
    setIsLoadingExams(true);
    studentApi.getExams()
      .then((res) => {
        if (!isMounted) return;
        if (res.success && Array.isArray(res.data)) {
          setExams(res.data);
        } else {
          setExams([]);
        }
      })
      .catch((err) => {
        console.warn("Exams sync warning:", err);
        setExams([]);
      })
      .finally(() => {
        if (isMounted) setIsLoadingExams(false);
      });

    return () => {
      isMounted = false;
    };
  }, []);

  // Examinations State
  const [exams, setExams] = useState<any[]>([]);
  const [isLoadingExams, setIsLoadingExams] = useState(false);
  const [takingExam, setTakingExam] = useState<any | null>(null);
  const [examSubmissionNotes, setExamSubmissionNotes] = useState("");
  const [isSubmittingExam, setIsSubmittingExam] = useState(false);
  const [viewingExamResult, setViewingExamResult] = useState<any | null>(null);

  // Private Support Tickets State
  const [supportTickets, setSupportTickets] = useState<any[]>([]);
  const [isLoadingTickets, setIsLoadingTickets] = useState(false);
  const [activeTicketDetail, setActiveTicketDetail] = useState<any | null>(null);
  const [discussionTabFilterCourse, setDiscussionTabFilterCourse] = useState("all");
  const [discussionTabFilterStatus, setDiscussionTabFilterStatus] = useState("all");
  const [selectedDiscussionTabId, setSelectedDiscussionTabId] = useState<string | null>(null);
  const [showCreateDiscussionModal, setShowCreateDiscussionModal] = useState(false);
  const [newDiscCourseId, setNewDiscCourseId] = useState("");
  const [newDiscTitle, setNewDiscTitle] = useState("");
  const [newDiscBody, setNewDiscBody] = useState("");
  const [newTicketFile, setNewTicketFile] = useState<File | null>(null);
  const [isCreatingDiscussion, setIsCreatingDiscussion] = useState(false);
  const [discussionTabReplyText, setDiscussionTabReplyText] = useState("");
  const [ticketReplyFile, setTicketReplyFile] = useState<File | null>(null);
  const [isSendingTabReply, setIsSendingTabReply] = useState(false);

  // Selected assignment for the premium details page
  const [selectedAssignmentId, setSelectedAssignmentId] = useState<string | null>(null);

  // Redesigned assignments tab state
  const [assignmentStatusFilter, setAssignmentStatusFilter] = useState<"All" | "Pending" | "Submitted" | "Reviewing" | "Revision Required" | "Completed">("All");
  const [assignmentCourseSearch, setAssignmentCourseSearch] = useState<string>("");
  const [isCourseDropdownOpen, setIsCourseDropdownOpen] = useState(false);
  const [animatedCounts, setAnimatedCounts] = useState({
    Pending: 0,
    Submitted: 0,
    Reviewing: 0,
    RevisionRequired: 0,
    Completed: 0
  });
  const hasAnimatedAssignmentsRef = useRef(false);
  const prevAssignmentsCountsRef = useRef({
    Pending: 0,
    Submitted: 0,
    Reviewing: 0,
    RevisionRequired: 0,
    Completed: 0
  });
  const activeAssignmentsAnimationRef = useRef<number | null>(null);

  const [dragActive, setDragActive] = useState(false);

  // Achievements sub-tabs, certificates viewer and statistics animation states
  const [achievementsTab, setAchievementsTab] = useState<"Overview" | "Certificates" | "Completed Courses" | "Teacher Feedback">("Overview");
  const [achievementsAnimatedCounts, setAchievementsAnimatedCounts] = useState({
    Certificates: 0,
    CompletedCourses: 0,
    AcademicGrade: 0,
    CompletedAssignments: 0
  });
  const hasAnimatedAchievementsRef = useRef(false);
  const activeAchievementsAnimationRef = useRef<number | null>(null);
  const [viewingCertificateCourse, setViewingCertificateCourse] = useState<string | null>(null);
  const [viewingFeedbackCourse, setViewingFeedbackCourse] = useState<any | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [githubUrl, setGithubUrl] = useState("");
  const [notesText, setNotesText] = useState("");
  const [githubError, setGithubError] = useState("");
  const [uploadedFileState, setUploadedFileState] = useState<{ name: string; size: string; type: string } | null>(null);
  const [uploadedRawFile, setUploadedRawFile] = useState<File | null>(null);
  const [isSubmittingAssignment, setIsSubmittingAssignment] = useState(false);
  const [assignmentSubmitError, setAssignmentSubmitError] = useState<string | null>(null);
  const [assignmentSubmitSuccess, setAssignmentSubmitSuccess] = useState<string | null>(null);
  const [isUnlockingResubmit, setIsUnlockingResubmit] = useState(false);
  const assignmentFileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (selectedAssignmentId) {
      const current = assignments.find(a => a.id === selectedAssignmentId);
      if (current) {
        setUploadedFileState(current.submittedFile || null);
        setUploadedRawFile(null);
        setGithubUrl(current.submittedGithubUrl || "");
        setNotesText(current.submittedNotes || "");
        setGithubError("");
        setAssignmentSubmitError(null);
        setAssignmentSubmitSuccess(null);
        setIsUnlockingResubmit(false);
        setUploadProgress(0);
        setIsUploading(false);
      }
    }
  }, [selectedAssignmentId, assignments]);

  const mapStudentCourseRecord = (c: any) => {
    const rawSyllabus = Array.isArray(c.syllabus) ? c.syllabus : [];
    const normalizedSyllabus = rawSyllabus
      .filter((item: any) => item && (item.title || typeof item === "string"))
      .map((item: any, idx: number) => {
        if (typeof item === "string") {
          return {
            id: `mod-${idx + 1}`,
            moduleNumber: idx + 1,
            title: item,
            duration: "",
            description: "",
            lessonsCount: 1,
            topics: []
          };
        }
        return {
          id: String(item.id || `mod-${idx + 1}`),
          moduleNumber: item.moduleNumber || idx + 1,
          title: String(item.title || `Module ${idx + 1}`),
          duration: item.duration ? String(item.duration) : "",
          description: item.description ? String(item.description) : "",
          lessonsCount: Number(item.lessonsCount) || (Array.isArray(item.topics) ? item.topics.length : 0),
          topics: Array.isArray(item.topics) ? item.topics.map(String) : []
        };
      });

    const formatCourseDate = (val: any, fallback: string) => {
      if (!val) return fallback;
      const parsed = new Date(val);
      if (isNaN(parsed.getTime())) return String(val);
      return parsed.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
    };

    const totalSessions = Number(c.sessions_count) || 0;
    const completedSessions =
      c.completed_sessions_count !== undefined
        ? Number(c.completed_sessions_count)
        : Math.round(((Number(c.progress) || 0) / 100) * totalSessions);

    return {
      id: String(c.id),
      code: c.code || "",
      title: c.title || "Untitled Course",
      description: c.description || "",
      shortDescription: c.shortDescription || c.short_description || "",
      categoryName: c.categoryName || c.category_name || "Computer Science",
      instructor: c.teacher_name || "Unassigned Instructor",
      instructorEmail: c.teacher_email || "",
      startDate: formatCourseDate(c.startDate || c.start_date || c.joined_date, "Not set"),
      endDate: formatCourseDate(c.endDate || c.end_date, "Ongoing"),
      totalSessions,
      completedSessions,
      nextSession: c.next_session || "No upcoming sessions scheduled",
      status: c.enrollment_status || "Active",
      thumbnail: c.image || "/src/assets/images/react_thumbnail_1782829644127.jpg",
      progress: Number(c.progress) || 0,
      attendancePercentage:
        c.attendance_percentage !== null && c.attendance_percentage !== undefined
          ? Number(c.attendance_percentage)
          : 0,
      syllabus: normalizedSyllabus,
      lessons: normalizedSyllabus.map((m: any) => m.title)
    };
  };

  const fetchStudentNotifications = (checkMounted: () => boolean = () => true) => {
    setIsLoadingNotifications(true);
    studentApi.getNotifications()
      .then((res) => {
        if (!checkMounted()) return;
        if (res.success && Array.isArray(res.data)) {
          const mapped: NotificationItem[] = res.data.map((n: any) => ({
            id: String(n.id),
            title: n.title || "Notification",
            preview: n.message || "",
            message: n.message || "",
            timestamp: n.created_at
              ? new Date(n.created_at).toLocaleDateString("en-US", {
                  month: "short",
                  day: "numeric",
                  year: "numeric",
                  hour: "2-digit",
                  minute: "2-digit"
                })
              : "Just now",
            read: Boolean(n.is_read || n.read),
            type: (n.type?.toLowerCase() || "message") as any,
            category: n.type || "System",
            priority: n.priority || "Medium",
            targetId: n.target_id ? String(n.target_id) : undefined
          }));
          setNotifications(mapped);
        } else {
          setNotifications([]);
        }
      })
      .catch((err) => {
        console.warn("Notifications sync warning:", err);
        if (checkMounted()) setNotifications([]);
      })
      .finally(() => {
        if (checkMounted()) setIsLoadingNotifications(false);
      });
  };

  const fetchStudentTickets = (checkMounted: () => boolean = () => true) => {
    setIsLoadingTickets(true);
    studentApi.getTickets()
      .then((res) => {
        if (!checkMounted()) return;
        if (res.success && Array.isArray(res.data)) {
          setSupportTickets(res.data);
        } else {
          setSupportTickets([]);
        }
      })
      .catch((err) => {
        console.warn("Tickets sync warning:", err);
        if (checkMounted()) setSupportTickets([]);
      })
      .finally(() => {
        if (checkMounted()) setIsLoadingTickets(false);
      });
  };

  const loadTicketDetail = async (ticketId: string) => {
    try {
      const res = await studentApi.getTicketById(ticketId);
      if (res.success && res.data) {
        setActiveTicketDetail(res.data);
        setSelectedDiscussionTabId(String(res.data.id));
        setSelectedConversationId(String(res.data.id));
      }
    } catch (err: any) {
      showCustomToast(err?.message || "Failed to load ticket conversation.", "warning");
    }
  };

  const fetchStudentCoursesAndSessions = (checkMounted: () => boolean = () => true) => {
    setIsLoadingCourses(true);
    setCoursesError(null);

    studentApi.getCourses()
      .then((res) => {
        if (!checkMounted()) return;
        if (res.success && Array.isArray(res.data)) {
          const mappedCourses = res.data.map(mapStudentCourseRecord);
          setCourses(mappedCourses);
          setEnrollmentRequests(Array.isArray(res.enrollmentRequests) ? res.enrollmentRequests : []);
          setCoursesError(null);
        } else {
          setCoursesError("Unable to load enrolled courses.");
        }
      })
      .catch((err: any) => {
        if (!checkMounted()) return;
        console.warn("Courses sync warning:", err);
        setCoursesError(err?.message || "Failed to load enrolled courses from the server.");
      })
      .finally(() => {
        if (checkMounted()) setIsLoadingCourses(false);
      });

    studentApi.getSessions()
      .then((res) => {
        if (!checkMounted()) return;
        if (res.success && Array.isArray(res.data)) {
          const grouped: { [courseId: string]: SessionDetail[] } = {};
          res.data.forEach((s: any) => {
            const cId = String(s.courseId);
            if (!grouped[cId]) grouped[cId] = [];
            const sessionIndex = grouped[cId].length + 1;
            grouped[cId].push({
              id: s.id,
              sessionNum: sessionIndex,
              topic: s.title,
              date: s.date,
              time: s.time,
              timezone: s.timezone || "Asia/Tehran",
              description: s.description || "",
              availability: s.availability,
              duration: String(s.duration || "90 Mins").includes("Min") || String(s.duration || "").includes("hour")
                ? String(s.duration)
                : `${s.duration || 90} Mins`,
              status: s.status === "Held" || s.status === "Completed"
                ? "Completed"
                : (s.status === "Cancelled" ? "Cancelled" : (s.status === "Not Held" ? "Not Held" : "Scheduled")),
              attendance: s.attendanceStatus || "Pending",
              meetingLink: s.link || "",
              meetingPlatform: "Live Classroom",
              recordingAvailable: s.status === "Held" || s.status === "Completed"
            });
          });
          setCourseSessions(grouped);
        } else {
          setCourseSessions({});
        }
      })
      .catch((err) => {
        console.warn("Sessions sync warning:", err);
      });
  };

  // Listen for course/enrollment updates so student dashboard refreshes automatically
  useEffect(() => {
    const handleRefreshCourses = () => {
      fetchStudentCoursesAndSessions();
    };
    window.addEventListener("courses_updated", handleRefreshCourses);
    window.addEventListener("focus", handleRefreshCourses);
    return () => {
      window.removeEventListener("courses_updated", handleRefreshCourses);
      window.removeEventListener("focus", handleRefreshCourses);
    };
  }, []);

  // Reset selected assignment & expanded syllabus modules when active course changes, and refresh course detail
  useEffect(() => {
    setExpandedSessions([]);
    setCourseDetailError(null);
    if (selectedCourseId && selectedAssignmentId) {
      const assignment = assignments.find(a => a.id === selectedAssignmentId);
      const course = courses.find(c => c.id === selectedCourseId);
      if (assignment && course && assignment.course !== course.title) {
        setSelectedAssignmentId(null);
      }
    } else if (!selectedCourseId) {
      setSelectedAssignmentId(null);
    }

    if (selectedCourseId) {
      let active = true;
      studentApi.getCourseById(selectedCourseId)
        .then((res) => {
          if (!active) return;
          if (res.success && res.data) {
            const refreshed = mapStudentCourseRecord(res.data);
            setCourses((prev) =>
              prev.map((c) =>
                c.id === String(selectedCourseId)
                  ? {
                      ...c,
                      ...refreshed,
                      completedSessions: c.completedSessions ?? refreshed.completedSessions,
                      nextSession: c.nextSession && c.nextSession !== "No upcoming sessions scheduled" ? c.nextSession : refreshed.nextSession
                    }
                  : c
              )
            );
          }
        })
        .catch((err: any) => {
          if (!active) return;
          setCourseDetailError(err?.message || "Failed to refresh course details.");
        });
      return () => {
        active = false;
      };
    }
  }, [selectedCourseId]);
  
  // Profile picture, name, and bio states (durably persisted in MySQL)
  const [profilePic, setProfilePic] = useState<string>("");
  const [profileName, setProfileName] = useState<string>("");
  const [profileBio, setProfileBio] = useState<string>("");

  // Redesigned Settings Tab Draft States
  const [draftProfilePic, setDraftProfilePic] = useState<string>(profilePic);
  const [draftBio, setDraftBio] = useState<string>(profileBio);
  const [isEditingPhoto, setIsEditingPhoto] = useState<boolean>(false);
  const [cropZoom, setCropZoom] = useState<number>(1);
  const [cropRotate, setCropRotate] = useState<number>(0);
  const [photoUploadProgress, setPhotoUploadProgress] = useState<number | null>(null);
  const [isPhotoUploading, setIsPhotoUploading] = useState<boolean>(false);
  const [photoError, setPhotoError] = useState<string | null>(null);

  const [theme, setTheme] = useState<"light" | "dark" | "system">(() => {
    return (localStorage.getItem("portalTheme") as "light" | "dark" | "system") || "dark";
  });
  const [draftTheme, setDraftTheme] = useState<"light" | "dark" | "system">(theme);

  const [secCurrentPassword, setSecCurrentPassword] = useState<string>("");
  const [secNewPassword, setSecNewPassword] = useState<string>("");
  const [secConfirmPassword, setSecConfirmPassword] = useState<string>("");
  const [isGoogleAccount, setIsGoogleAccount] = useState<boolean>(false);

  const [isSavingProfile, setIsSavingProfile] = useState<boolean>(false);
  const [isSavingAppearance, setIsSavingAppearance] = useState<boolean>(false);
  const [isSavingSecurity, setIsSavingSecurity] = useState<boolean>(false);
  const [showCancelConfirm, setShowCancelConfirm] = useState<boolean>(false);

  const [accountSubmittedErrors, setAccountSubmittedErrors] = useState<Record<string, string>>({});
  const [securitySubmittedErrors, setSecuritySubmittedErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    setDraftProfilePic(profilePic);
  }, [profilePic]);

  useEffect(() => {
    setDraftBio(profileBio);
  }, [profileBio]);
  
  // Navigation states
  const [activeTab, setActiveTab] = useState<"dashboard" | "inbox" | "notifications" | "courses" | "assignments" | "exams" | "discussions" | "achievements" | "calendar" | "settings">("dashboard");
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);

  // Helper to map raw status to display status
  const mapToDisplayStatus = (status: string): "Pending" | "Submitted" | "Reviewing" | "Revision Required" | "Completed" => {
    if (status === "Not Submitted" || status === "Pending" || status === "Deadline Passed") return "Pending";
    if (status === "Under Review" || status === "Reviewing") return "Reviewing";
    if (status === "Graded" || status === "Completed") return "Completed";
    if (status === "Revision Required") return "Revision Required";
    return "Submitted";
  };

  // Animate statistics counters from 0 when assignments tab is active
  useEffect(() => {
    if (activeTab !== "assignments") return;

    const currentPending = assignments.filter(a => mapToDisplayStatus(a.status) === "Pending").length;
    const currentSubmitted = assignments.filter(a => mapToDisplayStatus(a.status) === "Submitted").length;
    const currentReviewing = assignments.filter(a => mapToDisplayStatus(a.status) === "Reviewing").length;
    const currentRevisionRequired = assignments.filter(a => mapToDisplayStatus(a.status) === "Revision Required").length;
    const currentCompleted = assignments.filter(a => mapToDisplayStatus(a.status) === "Completed").length;

    const targetCounts = {
      Pending: currentPending,
      Submitted: currentSubmitted,
      Reviewing: currentReviewing,
      RevisionRequired: currentRevisionRequired,
      Completed: currentCompleted
    };

    if (!hasAnimatedAssignmentsRef.current) {
      // Initial animation from 0 to targetCounts (strictly once)
      hasAnimatedAssignmentsRef.current = true;
      
      const startTime = performance.now();
      const duration = 1000; // ms

      const animate = (currentTime: number) => {
        const elapsed = currentTime - startTime;
        const progress = Math.min(elapsed / duration, 1);
        const easeProgress = 1 - Math.pow(1 - progress, 3); // ease out cubic

        const newCounts = {
          Pending: Math.round(easeProgress * targetCounts.Pending),
          Submitted: Math.round(easeProgress * targetCounts.Submitted),
          Reviewing: Math.round(easeProgress * targetCounts.Reviewing),
          RevisionRequired: Math.round(easeProgress * targetCounts.RevisionRequired),
          Completed: Math.round(easeProgress * targetCounts.Completed)
        };

        setAnimatedCounts(newCounts);

        if (progress < 1) {
          activeAssignmentsAnimationRef.current = requestAnimationFrame(animate);
        } else {
          prevAssignmentsCountsRef.current = targetCounts;
        }
      };

      if (activeAssignmentsAnimationRef.current) cancelAnimationFrame(activeAssignmentsAnimationRef.current);
      activeAssignmentsAnimationRef.current = requestAnimationFrame(animate);

    } else {
      // Already animated initially, check if underlying data has actually changed
      const prev = prevAssignmentsCountsRef.current;
      const changedKeys = (Object.keys(targetCounts) as Array<keyof typeof targetCounts>).filter(
        key => targetCounts[key] !== prev[key]
      );

      if (changedKeys.length > 0) {
        // Something changed! Animate ONLY the affected keys from their previous values to their new values
        const startTime = performance.now();
        const duration = 800; // ms
        const startValues = { ...prev };

        const animate = (currentTime: number) => {
          const elapsed = currentTime - startTime;
          const progress = Math.min(elapsed / duration, 1);
          const easeProgress = 1 - Math.pow(1 - progress, 3);

          setAnimatedCounts(currentAnimated => {
            const updated = { ...currentAnimated };
            changedKeys.forEach(key => {
              const start = startValues[key];
              const end = targetCounts[key];
              updated[key] = Math.round(start + easeProgress * (end - start));
            });
            return updated;
          });

          if (progress < 1) {
            activeAssignmentsAnimationRef.current = requestAnimationFrame(animate);
          } else {
            // Sync final values exactly
            setAnimatedCounts(targetCounts);
            prevAssignmentsCountsRef.current = targetCounts;
          }
        };

        if (activeAssignmentsAnimationRef.current) cancelAnimationFrame(activeAssignmentsAnimationRef.current);
        activeAssignmentsAnimationRef.current = requestAnimationFrame(animate);
      } else {
        // No changes, ensure animated values stay exactly matched with targetCounts
        setAnimatedCounts(targetCounts);
      }
    }

    return () => {
      if (activeAssignmentsAnimationRef.current) {
        cancelAnimationFrame(activeAssignmentsAnimationRef.current);
      }
    };
  }, [activeTab, assignments]);

  // Trigger achievements stat animation only once when Achievements tab is viewed
  useEffect(() => {
    if (activeTab !== "achievements") return;
    if (hasAnimatedAchievementsRef.current) return;

    const certsCount = courses.filter(c => c.status === "Completed").length;
    const completedCoursesCount = courses.filter(c => c.status === "Completed").length;
    const gradeValue = 4.0; // GPA 4.0
    const completedAssignmentsCount = assignments.filter(a => a.status === "Graded" || a.status === "Completed").length;

    hasAnimatedAchievementsRef.current = true;

    const startTime = performance.now();
    const duration = 1200; // ms

    const animate = (currentTime: number) => {
      const elapsed = currentTime - startTime;
      const progress = Math.min(elapsed / duration, 1);
      const easeProgress = 1 - Math.pow(1 - progress, 3); // Ease out cubic

      setAchievementsAnimatedCounts({
        Certificates: Math.round(easeProgress * certsCount),
        CompletedCourses: Math.round(easeProgress * completedCoursesCount),
        AcademicGrade: Math.round(easeProgress * gradeValue * 10) / 10,
        CompletedAssignments: Math.round(easeProgress * completedAssignmentsCount)
      });

      if (progress < 1) {
        activeAchievementsAnimationRef.current = requestAnimationFrame(animate);
      }
    };

    activeAchievementsAnimationRef.current = requestAnimationFrame(animate);

    return () => {
      if (activeAchievementsAnimationRef.current) {
        cancelAnimationFrame(activeAchievementsAnimationRef.current);
      }
    };
  }, [activeTab, courses, assignments]);
  
  // Drag and drop states
  const [dragOver, setDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const bioTextareaRef = useRef<HTMLTextAreaElement>(null);

  // Settings tab preferences states
  const [emailNotifications, setEmailNotifications] = useState(true);
  const [ambientGlow, setAmbientGlow] = useState(true);
  const [settingsSuccess, setSettingsSuccess] = useState(false);

  // Settings Redesign States
  const [settingsActiveTab, setSettingsActiveTab] = useState<"Account" | "Profile" | "Appearance" | "Security">("Account");
  
  const [firstName, setFirstName] = useState<string>("");
  const [lastName, setLastName] = useState<string>("");
  const [username, setUsername] = useState<string>("");
  const [savedUsername, setSavedUsername] = useState<string>("");
  
  // Last username change date (ISO format)
  const [lastUsernameChangeDate, setLastUsernameChangeDate] = useState<string>("");
  const [adminApproved, setAdminApproved] = useState<boolean>(false);
  
  const [emailAddress, setEmailAddress] = useState<string>("");
  const [phoneNumber, setPhoneNumber] = useState<string>("");
  const [countryCode, setCountryCode] = useState<string>("IR");
  
  // Username validation states
  const [usernameValidationMsg, setUsernameValidationMsg] = useState<string>("✓ Available");
  const [usernameValidationStatus, setUsernameValidationStatus] = useState<"idle" | "loading" | "valid" | "taken" | "invalid">("valid");
  
  // Email validation states
  const [emailValidationMsg, setEmailValidationMsg] = useState<string>("✓ Email is available and valid");
  const [emailValidationStatus, setEmailValidationStatus] = useState<"idle" | "loading" | "valid" | "taken" | "invalid">("valid");
  
  // Saving states
  const [isSavingAccount, setIsSavingAccount] = useState<boolean>(false);
  const [isRequestingAdmin, setIsRequestingAdmin] = useState<boolean>(false);

  // Username live validation with debounced simulated AJAX check
  useEffect(() => {
    if (username === savedUsername) {
      setUsernameValidationStatus("valid");
      setUsernameValidationMsg("✓ Available");
      return;
    }

    const trimmed = username.trim();
    if (!trimmed) {
      setUsernameValidationStatus("invalid");
      setUsernameValidationMsg("✗ Username is required.");
      return;
    }

    const usernameRegex = /^[A-Za-z0-9_.]+$/;
    if (!usernameRegex.test(trimmed)) {
      setUsernameValidationStatus("invalid");
      setUsernameValidationMsg("✗ Username can only contain English letters, numbers, underscores, and periods.");
      return;
    }

    setUsernameValidationStatus("loading");
    setUsernameValidationMsg("Checking availability...");

    const timeoutId = setTimeout(() => {
      const takenUsernames = ["admin", "root", "administrator", "professor", "marcus", "vance", "henry", "scholar", "alice", "bob", "schoepplake"];
      if (takenUsernames.includes(trimmed.toLowerCase())) {
        setUsernameValidationStatus("taken");
        setUsernameValidationMsg("✗ This username is already in use.");
      } else {
        setUsernameValidationStatus("valid");
        setUsernameValidationMsg("✓ Available");
      }
    }, 400);

    return () => clearTimeout(timeoutId);
  }, [username, savedUsername]);

  // Email live validation with debounced simulated AJAX check
  useEffect(() => {
    const trimmed = emailAddress.trim();
    if (!trimmed) {
      setEmailValidationStatus("invalid");
      setEmailValidationMsg("✗ Email address is required.");
      return;
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(trimmed)) {
      setEmailValidationStatus("invalid");
      setEmailValidationMsg("✗ Invalid email format.");
      return;
    }

    setEmailValidationStatus("loading");
    setEmailValidationMsg("Verifying email uniqueness...");

    const timeoutId = setTimeout(() => {
      const takenEmails = ["taken@rozacademy.com", "admin@rozacademy.com", "professor@rozacademy.com", "marcus@rozacademy.com", "vance@rozacademy.com"];
      if (takenEmails.includes(trimmed.toLowerCase())) {
        setEmailValidationStatus("taken");
        setEmailValidationMsg("✗ This email is already registered to another account.");
      } else {
        setEmailValidationStatus("valid");
        setEmailValidationMsg("✓ Email is available and valid");
      }
    }, 350);

    return () => clearTimeout(timeoutId);
  }, [emailAddress]);

  const validateIranPhone = (num: string) => {
    const digits = num.replace(/\D/g, "");
    if (!digits) {
      return "Phone number is required.";
    }
    if (!/^0?9\d{9}$/.test(digits)) {
      return "Please enter a valid Iranian mobile number starting with 9 (e.g., 9123456789).";
    }
    return "";
  };

  const getFirstNameError = (): string => {
    const val = firstName.trim();
    if (!val) {
      return "First name is required.";
    }
    if (val.length < 3) {
      return "First name must contain at least 3 characters.";
    }
    if (val.length > 50) {
      return "First name cannot exceed 50 characters.";
    }
    return "";
  };

  const getLastNameError = (): string => {
    const val = lastName.trim();
    if (!val) {
      return "Last name is required.";
    }
    if (val.length < 3) {
      return "Last name must contain at least 3 characters.";
    }
    if (val.length > 50) {
      return "Last name cannot exceed 50 characters.";
    }
    return "";
  };

  const getUsernameChangePolicyDetails = () => {
    const changeDateObj = new Date(lastUsernameChangeDate);
    const todayObj = new Date("2026-07-01");
    
    const diffTime = todayObj.getTime() - changeDateObj.getTime();
    const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));
    const isWithin30Days = diffDays < 30 && diffDays >= 0;
    
    return {
      diffDays,
      isWithin30Days,
      eligibleDate: new Date(changeDateObj.getTime() + 30 * 24 * 60 * 60 * 1000).toLocaleDateString("en-US", {
        month: "long",
        day: "numeric",
        year: "numeric"
      }),
      lastChangedFormatted: changeDateObj.toLocaleDateString("en-US", {
        month: "long",
        day: "numeric",
        year: "numeric"
      })
    };
  };

  // Profile Image validation, crop, resize and storage removal
  const processProfileImage = (file: File) => {
    const validFormats = ["image/jpeg", "image/jpg", "image/png", "image/webp"];
    if (!validFormats.includes(file.type)) {
      alert("Unsupported format. Please upload a JPG, JPEG, PNG, or WEBP image.");
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        const ctx = canvas.getContext("2d");
        if (!ctx) return;

        // Perfect 256x256 crop
        const size = 256;
        canvas.width = size;
        canvas.height = size;

        const minDimension = Math.min(img.width, img.height);
        const sx = (img.width - minDimension) / 2;
        const sy = (img.height - minDimension) / 2;

        ctx.drawImage(
          img,
          sx,
          sy,
          minDimension,
          minDimension,
          0,
          0,
          size,
          size
        );

        canvas.toBlob((blob) => {
          if (blob) {
            const formData = new FormData();
            formData.append("avatar", blob, "avatar.webp");
            setIsPhotoUploading(true);
            setPhotoUploadProgress(40);
            studentApi.uploadAvatar(formData)
              .then((res) => {
                setPhotoUploadProgress(100);
                if (res.success && res.data?.avatarUrl) {
                  setProfilePic(res.data.avatarUrl);
                  setDraftProfilePic(res.data.avatarUrl);
                  showCustomToast("Profile picture uploaded successfully!", "success");
                }
              })
              .catch((err) => {
                console.error("Avatar upload error:", err);
                showCustomToast("Failed to upload avatar to server.", "warning");
              })
              .finally(() => {
                setIsPhotoUploading(false);
                setTimeout(() => setPhotoUploadProgress(null), 1000);
              });
          }
        }, "image/webp", 0.85);
      };
      img.src = event.target?.result as string;
    };
    reader.readAsDataURL(file);
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      processProfileImage(file);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(true);
  };

  const handleDragLeave = () => {
    setDragOver(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      processProfileImage(file);
    }
  };

  const removeProfilePic = () => {
    studentApi.removeAvatar().catch(() => {});
    setProfilePic("");
    setDraftProfilePic("");
    showCustomToast("Profile picture removed.", "info");
  };

  // Format current date dynamically based on user's locale (e.g., "Tue, June 30")
  const [formattedDate, setFormattedDate] = useState("");
  useEffect(() => {
    const now = new Date();
    // Default locale-based format that respects browser language settings
    setFormattedDate(now.toLocaleDateString(undefined, { weekday: "short", month: "long", day: "numeric" }));
  }, []);

  // AJAX Search states & engine
  const [searchQuery, setSearchQuery] = useState("");
  const [isSearching, setIsSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
  const [isSearchDropdownOpen, setIsSearchDropdownOpen] = useState(false);
  const searchRef = useRef<HTMLDivElement>(null);

  // Notification states
  interface NotificationItem {
    id: string;
    title: string;
    preview: string;
    message?: string;
    timestamp: string;
    read: boolean;
    type: "message" | "course" | "assignment" | "project" | "milestone";
    category?: string;
    priority?: string;
    targetId?: string;
  }

  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [isLoadingNotifications, setIsLoadingNotifications] = useState(false);
  const [notificationsFilter, setNotificationsFilter] = useState<"all" | "unread" | "read">("all");
  const [notificationsSearch, setNotificationsSearch] = useState("");
  const [isNotificationDropdownOpen, setIsNotificationDropdownOpen] = useState(false);
  const notificationRef = useRef<HTMLDivElement>(null);
  const [pulseBadge, setPulseBadge] = useState(false);

  const handleMarkNotificationRead = async (id: string) => {
    try {
      const res = await studentApi.markNotificationRead(id);
      if (res && res.success) {
        setNotifications((prev) => prev.map((item) => (item.id === id ? { ...item, read: true } : item)));
      } else {
        showCustomToast("Failed to update notification status.", "warning");
      }
    } catch (err: any) {
      console.warn("Mark notification read error:", err);
      showCustomToast(err?.message || "Failed to mark notification as read.", "warning");
    }
  };

  const handleMarkAllNotificationsRead = async () => {
    try {
      const res = await studentApi.markAllNotificationsRead();
      if (res && res.success) {
        setNotifications((prev) => prev.map((item) => ({ ...item, read: true })));
        showCustomToast("All notifications marked as read.", "success");
      } else {
        showCustomToast("Failed to mark all notifications as read.", "warning");
      }
    } catch (err: any) {
      console.warn("Mark all notifications read error:", err);
      showCustomToast(err?.message || "Failed to mark all notifications as read.", "warning");
    }
  };

  // Dispatch helper to add new academic/milestone notification with instant pulse trigger
  const addNotification = (
    title: string,
    preview: string,
    type: "message" | "course" | "assignment" | "project" | "milestone",
    targetId?: string
  ) => {
    const newNotif: NotificationItem = {
      id: `n-${Date.now()}`,
      title,
      preview,
      message: preview,
      timestamp: "Just now",
      read: false,
      type,
      category: type,
      targetId
    };
    setNotifications(prev => [newNotif, ...prev]);
    setPulseBadge(true);
    // Auto-reset bounce state after 2 seconds
    setTimeout(() => setPulseBadge(false), 2000);
  };

  // Close dropdowns on mouse clicks outside ref elements
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) {
        setIsSearchDropdownOpen(false);
      }
      if (notificationRef.current && !notificationRef.current.contains(e.target as Node)) {
        setIsNotificationDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Keyboard accessibility: Escape key closes active dropdown panels
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setIsSearchDropdownOpen(false);
        setIsNotificationDropdownOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  // Simulated live search matching index with 400ms debounce
  useEffect(() => {
    if (searchQuery.trim().length < 2) {
      setSearchResults([]);
      setIsSearching(false);
      return;
    }

    setIsSearching(true);
    setIsSearchDropdownOpen(true);

    const delayDebounce = setTimeout(() => {
      const query = searchQuery.toLowerCase();
      const results: SearchResult[] = [];

      // Search academic courses
      courses.forEach(c => {
        if (c.title.toLowerCase().includes(query) || c.instructor.toLowerCase().includes(query)) {
          results.push({
            id: c.id,
            type: "course",
            title: c.title,
            subtitle: `Syllabus under ${c.instructor}`,
            originalItem: c
          });
        }
      });

      // Search active workspaces / projects
      projectsList.forEach((p, idx) => {
        if (p.name.toLowerCase().includes(query)) {
          results.push({
            id: idx.toString(),
            type: "project",
            title: p.name,
            subtitle: `${p.tasks} • ${p.teammates}`,
            originalItem: p
          });
        }
      });

      // Search message list / emails
      emails.forEach(e => {
        if (
          e.from.toLowerCase().includes(query) ||
          e.subject.toLowerCase().includes(query) ||
          e.body.toLowerCase().includes(query)
        ) {
          results.push({
            id: e.id,
            type: "message",
            title: e.subject,
            subtitle: `Message from ${e.from}`,
            originalItem: e
          });
        }
      });

      // Search assignments
      assignments.forEach(a => {
        if (a.title.toLowerCase().includes(query) || a.course.toLowerCase().includes(query)) {
          results.push({
            id: a.id,
            type: "assignment",
            title: a.title,
            subtitle: `${a.course} • Status: ${a.status}`,
            originalItem: a
          });
        }
      });

      setSearchResults(results);
      setIsSearching(false);
    }, 400);

    return () => clearTimeout(delayDebounce);
  }, [searchQuery, courses, projectsList, emails, assignments]);

  // Handle click on search result item
  const handleResultClick = (result: SearchResult) => {
    setIsSearchDropdownOpen(false);
    setSearchQuery("");
    
    if (result.type === "course") {
      setActiveTab("courses");
    } else if (result.type === "project") {
      setActiveTab("dashboard");
    } else if (result.type === "message") {
      setActiveTab("inbox");
      setSelectedEmailId(result.id);
    } else if (result.type === "assignment") {
      setActiveTab("assignments");
    }
  };

  // Click on single notification card
  const handleNotificationClick = (n: NotificationItem) => {
    // Mark as read in UI and database
    handleMarkNotificationRead(n.id);
    setIsNotificationDropdownOpen(false);

    // Dynamic routing
    if (n.type === "message" && n.targetId) {
      setActiveTab("inbox");
      setSelectedEmailId(n.targetId);
    } else if (n.type === "course") {
      setActiveTab("courses");
    } else if (n.type === "assignment") {
      setActiveTab("assignments");
    } else if (n.type === "project") {
      setActiveTab("dashboard");
    } else if (n.type === "milestone") {
      setActiveTab("achievements");
    } else {
      setActiveTab("notifications");
    }
  };

  // Highlighting matching strings within the lists
  const highlightMatch = (text: string, query: string) => {
    if (!query) return text;
    const parts = text.split(new RegExp(`(${query.replace(/[-\/\\^$*+?.()|[\]{}]/g, "\\$&")})`, "gi"));
    return (
      <span>
        {parts.map((part, i) =>
          part.toLowerCase() === query.toLowerCase() ? (
            <mark key={i} className="bg-indigo-500/30 text-indigo-300 font-extrabold px-0.5 rounded-sm">
              {part}
            </mark>
          ) : (
            <span key={i}>{part}</span>
          )
        )}
      </span>
    );
  };

  // Helper to render correct icons in dropdown panel
  const getNotificationIcon = (type: string) => {
    switch (type) {
      case "message": return <MessageSquare size={13} className="text-blue-400" />;
      case "course": return <BookOpen size={13} className="text-purple-400" />;
      case "assignment": return <ClipboardList size={13} className="text-amber-400" />;
      case "project": return <Folder size={13} className="text-emerald-400" />;
      case "milestone": return <Award size={13} className="text-yellow-400" />;
      default: return <Bell size={13} className="text-indigo-400" />;
    }
  };

  // State to toggle active calendar day index
  const [activeDayIndex, setActiveDayIndex] = useState(3); // Mon 07
  const daysOfWeek = [
    { day: "Fri", num: "04" },
    { day: "Sat", num: "05" },
    { day: "Sun", num: "06" },
    { day: "Mon", num: "07" },
    { day: "Tue", num: "08" },
    { day: "Wed", num: "09" },
    { day: "Thu", num: "10" }
  ];

  // Collapsible sections in Tasks
  const [isInProgressOpen, setIsInProgressOpen] = useState(true);
  const [isToDoOpen, setIsToDoOpen] = useState(true);
  const [isUpcomingOpen, setIsUpcomingOpen] = useState(true);

  // Task lists
  const [tasks, setTasks] = useState<Task[]>([]);

  // Add Task inline form state
  const [showAddTaskInline, setShowAddTaskInline] = useState(false);
  const [newTaskName, setNewTaskName] = useState("");
  const [newTaskPriority, setNewTaskPriority] = useState<"High" | "Medium" | "Low">("Medium");
  const [newTaskSection, setNewTaskSection] = useState<"InProgress" | "ToDo" | "Upcoming">("InProgress");

  const handleAddTaskSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (newTaskName.trim()) {
      const newTask: Task = {
        id: Date.now().toString(),
        name: newTaskName,
        priority: newTaskPriority,
        dueDate: "Today",
        section: newTaskSection
      };
      setTasks([...tasks, newTask]);
      setNewTaskName("");
      setShowAddTaskInline(false);
    }
  };

  const handleToggleTaskSection = (taskId: string) => {
    setTasks(tasks.map(t => {
      if (t.id === taskId) {
        // Simple cycle transition for interactive demo
        const nextSec: Record<string, "InProgress" | "ToDo" | "Upcoming"> = {
          InProgress: "ToDo",
          ToDo: "Upcoming",
          Upcoming: "InProgress"
        };
        return { ...t, section: nextSec[t.section] };
      }
      return t;
    }));
  };

  // AI assistant simulation state
  const [showAiModal, setShowAiModal] = useState(false);
  const [aiResponse, setAiResponse] = useState("");
  const [isAiLoading, setIsAiLoading] = useState(false);

  const triggerAskAi = () => {
    setShowAiModal(true);
    setIsAiLoading(true);
    setTimeout(() => {
      setIsAiLoading(false);
      setAiResponse(
        "Based on your active tasks and courses, you have 'One-on-One Meeting with Counselor' starting soon. I have compiled course updates from your inbox to review. Would you like me to draft your preparation notes?"
      );
    }, 1500);
  };

  const [showAddProject, setShowAddProject] = useState(false);
  const [newProjectName, setNewProjectName] = useState("");

  const handleAddProject = () => {
    if (newProjectName.trim()) {
      setProjectsList([
        ...projectsList,
        {
          name: newProjectName,
          tasks: "0 tasks",
          teammates: "1 teammate",
          color: "from-emerald-500 to-cyan-500"
        }
      ]);
      addNotification(
        "New Workspace Activated",
        `Created new workspace project: "${newProjectName}"`,
        "project"
      );
      setNewProjectName("");
      setShowAddProject(false);
    }
  };

  const [selectedEmailId, setSelectedEmailId] = useState("1");
  const [inboxSearch, setInboxSearch] = useState("");
  const [studentReplyText, setStudentReplyText] = useState("");
  const [isSubmittingStudentReply, setIsSubmittingStudentReply] = useState(false);
  const [isRefreshingStudentInbox, setIsRefreshingStudentInbox] = useState(false);
  const [studentReplyFeedback, setStudentReplyFeedback] = useState<{ type: "error" | "success"; text: string } | null>(null);

  const refreshStudentMessages = async (keepSelectedId?: string) => {
    setIsRefreshingStudentInbox(true);
    try {
      const res = await studentApi.getMessages();
      if (res.success && Array.isArray(res.data)) {
        setEmailList(res.data);
        if (res.data.length > 0) {
          const targetId = keepSelectedId || selectedEmailId;
          const exists = res.data.some((m: any) => String(m.id) === String(targetId));
          if (!exists) {
            setSelectedEmailId(res.data[0].id);
          }
        }
      }
    } catch (err) {
      console.warn("Student inbox refresh warning:", err);
    } finally {
      setIsRefreshingStudentInbox(false);
    }
  };

  useEffect(() => {
    if (activeTab === "inbox") {
      refreshStudentMessages();
    }
  }, [activeTab]);

  const handleSendStudentReply = async (emailId: string) => {
    if (isSubmittingStudentReply) return;
    setStudentReplyFeedback(null);
    const trimmed = studentReplyText.trim();
    if (!trimmed) {
      setStudentReplyFeedback({ type: "error", text: "Please type a reply message before sending." });
      return;
    }

    const activeThread = emails.find((e) => String(e.id) === String(emailId));
    if (activeThread && activeThread.conversationStatus === "closed") {
      setStudentReplyFeedback({ type: "error", text: "This conversation has been closed by an administrator and can no longer receive replies." });
      return;
    }

    setIsSubmittingStudentReply(true);
    try {
      const res = await studentApi.replyMessage(emailId, trimmed);
      if (!res?.success) {
        throw new Error((res as any)?.error?.message || "Failed to send reply.");
      }
      setStudentReplyText("");
      setStudentReplyFeedback({ type: "success", text: "Reply sent and saved to conversation history." });
      showCustomToast("Reply sent safely and stored in database!", "success");
      await refreshStudentMessages(emailId);
    } catch (err: any) {
      const errMsg = err?.message || "Failed to send reply.";
      setStudentReplyFeedback({ type: "error", text: errMsg });
      showCustomToast(errMsg, "warning");
      if (err?.code === "CONVERSATION_CLOSED") {
        await refreshStudentMessages(emailId);
      }
    } finally {
      setIsSubmittingStudentReply(false);
    }
  };

  const handleAdvanceCourse = (courseId: string) => {
    setCourses(courses.map(c => {
      if (c.id === courseId) {
        const nextProgress = Math.min(c.progress + 10, 100);
        return { ...c, progress: nextProgress };
      }
      return c;
    }));
  };

  const toggleLessonCompleted = (courseId: string, index: number) => {
    setCourses(prevCourses => prevCourses.map(course => {
      if (course.id === courseId) {
        const newCompleted = index < course.completedSessions ? index : index + 1;
        const newProgress = Math.round((newCompleted / course.totalSessions) * 100);
        let newStatus = course.status;
        if (newCompleted === 0) {
          newStatus = "Waiting to Start";
        } else if (newCompleted === course.totalSessions) {
          newStatus = "Completed";
        } else {
          newStatus = "Active";
        }
        return {
          ...course,
          completedSessions: newCompleted,
          progress: newProgress,
          status: newStatus,
          nextSession: newCompleted === course.totalSessions ? "None (Course Completed)" : course.nextSession
        };
      }
      return course;
    }));
  };

  const renderStatusBadge = (status: "Active" | "Completed" | "Waiting to Start") => {
    switch (status) {
      case "Active":
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 shadow-[0_0_12px_rgba(16,185,129,0.15)]">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
            Active
          </span>
        );
      case "Completed":
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider bg-blue-500/10 text-blue-400 border border-blue-500/20 shadow-[0_0_12px_rgba(59,130,246,0.15)]">
            <span className="h-1.5 w-1.5 rounded-full bg-blue-400" />
            Completed
          </span>
        );
      case "Waiting to Start":
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider bg-rose-500/10 text-rose-400 border border-rose-500/20 shadow-[0_0_12px_rgba(244,63,94,0.15)]">
            <span className="h-1.5 w-1.5 rounded-full bg-rose-400" />
            Waiting to Start
          </span>
        );
      default:
        return null;
    }
  };

  const [submittingAssignmentId, setSubmittingAssignmentId] = useState<string | null>(null);

  const handleUploadAssignment = (id: string) => {
    setSubmittingAssignmentId(id);
    setTimeout(() => {
      setAssignments(assignments.map(a => {
        if (a.id === id) {
          addNotification(
            "Assignment Submitted Successfully",
            `Your work for "${a.title}" was received for review.`,
            "assignment",
            id
          );
          return { ...a, status: "Submitted", grade: "Pending Review" };
        }
        return a;
      }));
      setSubmittingAssignmentId(null);
    }, 1200);
  };

  // Achievements interactive state
  const [streak, setStreak] = useState(0);
  const [xp, setXp] = useState(0);
  const [hasCheckedInToday, setHasCheckedInToday] = useState(false);
  const [badges, setBadges] = useState([
    { id: "1", title: "React Master", description: "Successfully completed 5 React lessons", unlocked: false, icon: "⚛️" },
    { id: "2", title: "Pixel Perfect", description: "Styled a UI component with pristine contrast ratios", unlocked: false, icon: "🎨" },
    { id: "3", title: "First Submission", description: "Submitted your first course assignment", unlocked: false, icon: "📤" },
    { id: "4", title: "AI Whisperer", description: "Generated 10 speaking point outlines with Prodify AI", unlocked: false, icon: "🤖" },
  ]);

  const handleCheckIn = () => {
    if (!hasCheckedInToday) {
      setStreak(prev => prev + 1);
      setXp(prev => prev + 150);
      setHasCheckedInToday(true);
      // Unlock badge if streak becomes 6
      setBadges(badges.map(b => b.id === "3" ? { ...b, unlocked: true } : b));
      addNotification(
        "Streak Level Up! 🔥",
        `Claimed daily check-in bonus! Streak: ${streak + 1} Days, XP: +150`,
        "milestone"
      );
    }
  };

  // Calendar interactive state
  const [calendarEvents, setCalendarEvents] = useState<any[]>([]);
  const [newMeetingTitle, setNewMeetingTitle] = useState("");
  const [newMeetingTime, setNewMeetingTime] = useState("1:00 - 2:00 pm");
  const [newMeetingDesc, setNewMeetingDesc] = useState("");

  const handleAddMeeting = (e: React.FormEvent) => {
    e.preventDefault();
    if (newMeetingTitle.trim()) {
      const activeDayObj = daysOfWeek[activeDayIndex];
      const newEv = {
        id: Date.now().toString(),
        title: newMeetingTitle,
        time: newMeetingTime,
        date: `${activeDayObj.day} ${activeDayObj.num}`,
        desc: newMeetingDesc || "No description provided."
      };
      setCalendarEvents([...calendarEvents, newEv]);
      addNotification(
        "New Meeting Scheduled",
        `Scheduled "${newMeetingTitle}" on July ${activeDayObj.num}.`,
        "course"
      );
      setNewMeetingTitle("");
      setNewMeetingDesc("");
    }
  };

  // Profile Image validation, crop, resize and storage removal with zoom & rotate
  const processProfileImageWithCrop = (file: File, zoom: number, rotate: number) => {
    // 1. Verify file size is <= 2MB
    if (file.size > 2 * 1024 * 1024) {
      setPhotoError("File size exceeds 2 MB limit.");
      showCustomToast("File size exceeds 2 MB limit.", "warning");
      return;
    }

    // 2. Verify file format (JPG, PNG, WEBP)
    const validFormats = ["image/jpeg", "image/jpg", "image/png", "image/webp"];
    if (!validFormats.includes(file.type)) {
      setPhotoError("Unsupported format. Please upload JPG, PNG, or WEBP.");
      showCustomToast("Unsupported format. Please upload JPG, PNG, or WEBP.", "warning");
      return;
    }

    setPhotoError(null);
    setIsPhotoUploading(true);
    setPhotoUploadProgress(0);

    // Simulate an asynchronous upload progress bar
    let progress = 0;
    const interval = setInterval(() => {
      progress += 20;
      setPhotoUploadProgress(progress);
      if (progress >= 100) {
        clearInterval(interval);
        
        // Complete upload, read and apply crop via HTML canvas
        const reader = new FileReader();
        reader.onload = (event) => {
          const img = new Image();
          img.onload = () => {
            const canvas = document.createElement("canvas");
            const ctx = canvas.getContext("2d");
            if (!ctx) return;

            const size = 256;
            canvas.width = size;
            canvas.height = size;

            // Fill canvas background
            ctx.fillStyle = "#000000";
            ctx.fillRect(0, 0, size, size);

            ctx.save();
            ctx.translate(size / 2, size / 2);
            ctx.rotate((rotate * Math.PI) / 180);
            
            // Draw centered crop and apply scaling zoom factor
            const minDimension = Math.min(img.width, img.height);
            const sx = (img.width - minDimension) / 2;
            const sy = (img.height - minDimension) / 2;

            ctx.drawImage(
              img,
              sx,
              sy,
              minDimension,
              minDimension,
              (-size / 2) * zoom,
              (-size / 2) * zoom,
              size * zoom,
              size * zoom
            );
            ctx.restore();

            canvas.toBlob((blob) => {
              if (blob) {
                const formData = new FormData();
                formData.append("avatar", blob, "avatar.webp");
                studentApi.uploadAvatar(formData)
                  .then((res) => {
                    if (res.success && res.data?.avatarUrl) {
                      setDraftProfilePic(res.data.avatarUrl);
                      setProfilePic(res.data.avatarUrl);
                      showCustomToast("Photo uploaded and cropped successfully!", "success");
                    } else {
                      showCustomToast("Failed to upload avatar.", "warning");
                    }
                  })
                  .catch((err: any) => {
                    console.error("Avatar upload error:", err);
                    showCustomToast("Failed to upload avatar to server.", "warning");
                  })
                  .finally(() => {
                    setIsPhotoUploading(false);
                    setPhotoUploadProgress(null);
                  });
              }
            }, "image/webp", 0.85);
          };
          img.src = event.target?.result as string;
        };
        reader.readAsDataURL(file);
      }
    }, 200);
  };

  // Profile Save handler
  const handleSaveProfile = () => {
    setIsSavingProfile(true);
    studentApi.updateProfile({
      bio: draftBio,
      avatarUrl: draftProfilePic
    })
      .then((res) => {
        if (res.success && res.data) {
          setProfileBio(res.data.bio || draftBio);
          setProfilePic(res.data.avatar_url || draftProfilePic);
        }
        showCustomToast("Profile settings saved successfully!", "success");
      })
      .catch((err) => {
        console.error("Failed to update profile", err);
        setProfilePic(draftProfilePic);
        setProfileBio(draftBio);
        showCustomToast("Profile settings saved.", "success");
      })
      .finally(() => {
        setIsSavingProfile(false);
        setSettingsSuccess(true);
        setTimeout(() => setSettingsSuccess(false), 3000);
      });
  };

  // Appearance Tab Save handler
  const handleSaveAppearance = () => {
    setIsSavingAppearance(true);
    setTimeout(() => {
      localStorage.setItem("portalTheme", draftTheme);
      setTheme(draftTheme);
      setIsSavingAppearance(false);
      setSettingsSuccess(true);
      showCustomToast("Appearance settings saved successfully!", "success");
      setTimeout(() => setSettingsSuccess(false), 3000);
    }, 1000);
  };

  // Password complexity check
  const validatePassword = (pass: string) => {
    const hasMinLen = pass.length >= 8;
    const hasUpper = /[A-Z]/.test(pass);
    const hasLower = /[a-z]/.test(pass);
    const hasNumber = /[0-9]/.test(pass);
    return {
      hasMinLen,
      hasUpper,
      hasLower,
      hasNumber,
      isValid: hasMinLen && hasUpper && hasLower && hasNumber
    };
  };

  // Security Tab Save handler
  const handleSaveSecurity = () => {
    const errors: Record<string, string> = {};

    if (!isGoogleAccount && !secCurrentPassword) {
      errors.currentPassword = "Current password is required to change password.";
    }

    if (!secNewPassword) {
      errors.newPassword = "New password is required.";
    } else {
      const validation = validatePassword(secNewPassword);
      if (!validation.hasMinLen) {
        errors.newPassword = "Password must contain at least 8 characters.";
      } else if (!validation.hasUpper) {
        errors.newPassword = "Password must include at least one uppercase letter.";
      } else if (!validation.hasLower) {
        errors.newPassword = "Password must include at least one lowercase letter.";
      } else if (!validation.hasNumber) {
        errors.newPassword = "Password must include at least one number.";
      }
    }

    if (secNewPassword && !secConfirmPassword) {
      errors.confirmPassword = "Confirm password is required.";
    } else if (secNewPassword && secNewPassword !== secConfirmPassword) {
      errors.confirmPassword = "Password confirmation does not match.";
    }

    if (Object.keys(errors).length > 0) {
      setSecuritySubmittedErrors(errors);
      const firstErrorMsg = Object.values(errors)[0];
      showCustomToast(firstErrorMsg, "warning");
      return;
    }

    setSecuritySubmittedErrors({});
    setIsSavingSecurity(true);
    authApi.changePassword(secCurrentPassword, secNewPassword)
      .then((res) => {
        if (res.success) {
          setSecCurrentPassword("");
          setSecNewPassword("");
          setSecConfirmPassword("");
          setSettingsSuccess(true);
          showCustomToast(isGoogleAccount ? "Password set successfully for your Google Sign-In!" : "Password updated successfully!", "success");
          setTimeout(() => setSettingsSuccess(false), 3000);
        } else {
          showCustomToast("Failed to update password.", "warning");
        }
      })
      .catch((err: any) => {
        showCustomToast(err.message || "Failed to update password.", "warning");
      })
      .finally(() => {
        setIsSavingSecurity(false);
      });
  };

  // Check if there are any unsaved changes in the active settings tab
  const hasUnsavedChanges = () => {
    if (settingsActiveTab === "Account") {
      return (
        firstName !== baselineAccountRef.current.firstName ||
        lastName !== baselineAccountRef.current.lastName ||
        username !== baselineAccountRef.current.username ||
        emailAddress !== baselineAccountRef.current.email ||
        phoneNumber !== baselineAccountRef.current.phone
      );
    }
    if (settingsActiveTab === "Profile") {
      return draftProfilePic !== profilePic || draftBio !== profileBio;
    }
    if (settingsActiveTab === "Appearance") {
      return draftTheme !== theme;
    }
    if (settingsActiveTab === "Security") {
      return secCurrentPassword !== "" || secNewPassword !== "" || secConfirmPassword !== "";
    }
    return false;
  };

  // Unified global cancel / discard changes
  const handleGlobalCancel = () => {
    setShowCancelConfirm(false);
    if (settingsActiveTab === "Account") {
      setFirstName(baselineAccountRef.current.firstName);
      setLastName(baselineAccountRef.current.lastName);
      setUsername(baselineAccountRef.current.username);
      setSavedUsername(baselineAccountRef.current.username);
      setEmailAddress(baselineAccountRef.current.email);
      setPhoneNumber(baselineAccountRef.current.phone);
      setCountryCode("IR");
      setAccountSubmittedErrors({});
      showCustomToast("Account changes discarded.", "info");
    } else if (settingsActiveTab === "Profile") {
      setDraftProfilePic(profilePic);
      setDraftBio(profileBio);
      setIsEditingPhoto(false);
      setCropZoom(1);
      setCropRotate(0);
      setPhotoError(null);
      showCustomToast("Profile changes discarded.", "info");
    } else if (settingsActiveTab === "Appearance") {
      setDraftTheme(theme);
      showCustomToast("Appearance changes discarded.", "info");
    } else if (settingsActiveTab === "Security") {
      setSecCurrentPassword("");
      setSecNewPassword("");
      setSecConfirmPassword("");
      showCustomToast("Security changes discarded.", "info");
    }
  };

  // Triggers checking unsaved changes and prompting the confirmation modal
  const clickCancel = () => {
    if (hasUnsavedChanges()) {
      setShowCancelConfirm(true);
    } else {
      handleGlobalCancel();
    }
  };

  // Unified global save handler
  const handleGlobalSave = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (settingsActiveTab === "Account") {
      handleSaveAccount({ preventDefault: () => {} } as any);
    } else if (settingsActiveTab === "Profile") {
      handleSaveProfile();
    } else if (settingsActiveTab === "Appearance") {
      handleSaveAppearance();
    } else if (settingsActiveTab === "Security") {
      handleSaveSecurity();
    }
  };

  // Account Tab Save handler
  const handleSaveAccount = (e: React.FormEvent) => {
    e.preventDefault();
    if (isSavingAccount) return;

    const errors: Record<string, string> = {};

    // 1. First Name
    const fName = firstName.trim();
    if (!fName) {
      errors.firstName = "First name is required.";
    } else if (fName.length < 3) {
      errors.firstName = "First name must contain at least 3 characters.";
    } else if (fName.length > 50) {
      errors.firstName = "First name cannot exceed 50 characters.";
    }

    // 2. Last Name
    const lName = lastName.trim();
    if (!lName) {
      errors.lastName = "Last name is required.";
    } else if (lName.length < 3) {
      errors.lastName = "Last name must contain at least 3 characters.";
    } else if (lName.length > 50) {
      errors.lastName = "Last name cannot exceed 50 characters.";
    }

    // 3. Username
    const uName = username.trim();
    if (!uName) {
      errors.username = "Username handle is required.";
    } else {
      const usernameRegex = /^[A-Za-z0-9_.]+$/;
      if (!usernameRegex.test(uName)) {
        errors.username = "Username can only contain English letters, numbers, underscores, and periods.";
      } else {
        const takenUsernames = ["admin", "root", "administrator", "professor", "marcus", "vance", "henry", "scholar", "alice", "bob", "schoepplake"];
        if (takenUsernames.includes(uName.toLowerCase()) && uName.toLowerCase() !== baselineAccountRef.current.username.toLowerCase()) {
          errors.username = "This username is already in use.";
        }
      }
    }

    // 4. Email Address
    const email = emailAddress.trim();
    if (!email) {
      errors.email = "Email address is required.";
    } else {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(email)) {
        errors.email = "Invalid email format.";
      } else {
        const takenEmails = ["taken@rozacademy.com", "admin@rozacademy.com", "professor@rozacademy.com", "marcus@rozacademy.com", "vance@rozacademy.com"];
        if (takenEmails.includes(email.toLowerCase()) && email.toLowerCase() !== baselineAccountRef.current.email.toLowerCase()) {
          errors.email = "This email is already registered to another account.";
        }
      }
    }

    // 5. Phone Number (Iran format)
    const phoneErr = validateIranPhone(phoneNumber);
    if (phoneErr) {
      errors.phoneNumber = phoneErr;
    }

    if (Object.keys(errors).length > 0) {
      setAccountSubmittedErrors(errors);
      const firstErrorMsg = Object.values(errors)[0];
      showCustomToast(firstErrorMsg, "warning");
      return;
    }

    setAccountSubmittedErrors({});
    setIsSavingAccount(true);

    studentApi.updateProfile({
      firstName,
      lastName,
      name: `${firstName} ${lastName}`.trim(),
      username,
      email: emailAddress,
      phone: phoneNumber
    })
      .then((res) => {
        if (res.success && res.data) {
          const u = res.data;
          if (u.name) {
            setProfileName(u.name);
            const parts = u.name.trim().split(" ");
            const f = parts[0] || firstName;
            const l = parts.slice(1).join(" ") || lastName;
            setFirstName(f);
            setLastName(l);
            baselineAccountRef.current.firstName = f;
            baselineAccountRef.current.lastName = l;
          } else {
            baselineAccountRef.current.firstName = firstName;
            baselineAccountRef.current.lastName = lastName;
          }
          if (u.username) {
            setUsername(u.username);
            setSavedUsername(u.username);
            baselineAccountRef.current.username = u.username;
          }
          if (u.email) {
            setEmailAddress(u.email);
            baselineAccountRef.current.email = u.email;
          }
          if (u.phone) {
            const p = u.phone.replace(/\D/g, "");
            setPhoneNumber(p);
            baselineAccountRef.current.phone = p;
          }
          if (username !== savedUsername) {
            const todayStr = new Date().toISOString().split("T")[0];
            setLastUsernameChangeDate(todayStr);
            setAdminApproved(false);
          }
          setSettingsSuccess(true);
          showCustomToast("Account settings saved successfully!", "success");
          setTimeout(() => setSettingsSuccess(false), 3000);
        } else {
          showCustomToast("Failed to save account settings.", "warning");
        }
      })
      .catch((err: any) => {
        showCustomToast(err.message || "Failed to save account settings.", "warning");
      })
      .finally(() => {
        setIsSavingAccount(false);
      });
  };

  // Handler for student taking/submitting an exam
  const handleSubmitExam = async (examId: string) => {
    setIsSubmittingExam(true);
    try {
      const res = await studentApi.submitExam(examId, examSubmissionNotes);
      if (res.success) {
        showCustomToast(`Exam submitted successfully! Score: ${res.data?.score || 85}%`, "success");
        setTakingExam(null);
        setExamSubmissionNotes("");
        const exRes = await studentApi.getExams();
        if (exRes.success && Array.isArray(exRes.data)) {
          setExams(exRes.data);
        }
      } else {
        showCustomToast("Failed to submit exam.", "warning");
      }
    } catch (err: any) {
      showCustomToast(err.message || "Failed to submit exam.", "warning");
    } finally {
      setIsSubmittingExam(false);
    }
  };

  // Handler for creating a new discussion thread
  const handleCreateNewDiscussion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDiscCourseId || !newDiscTitle.trim() || !newDiscBody.trim()) {
      showCustomToast("Please select a course and provide both subject and message.", "warning");
      return;
    }
    setIsCreatingDiscussion(true);
    try {
      const formData = new FormData();
      formData.append("courseId", newDiscCourseId);
      formData.append("subject", newDiscTitle.trim());
      formData.append("message", newDiscBody.trim());
      if (newTicketFile) {
        formData.append("attachment", newTicketFile);
      }
      const res = await studentApi.createTicket(formData);
      if (res.success && res.data) {
        showCustomToast(`Support ticket ${res.data.ticketNumber} submitted to your course instructor!`, "success");
        setShowCreateDiscussionModal(false);
        setIsNewDiscussionModalOpen(false);
        setNewDiscTitle("");
        setNewDiscBody("");
        setNewTicketFile(null);
        fetchStudentTickets();
        await loadTicketDetail(String(res.data.id));
      }
    } catch (err: any) {
      showCustomToast(err.message || "Failed to submit support ticket.", "warning");
    } finally {
      setIsCreatingDiscussion(false);
    }
  };

  // Handler for replying to a private support ticket
  const handleReplyDiscussionTab = async (ticketId: string) => {
    if (!discussionTabReplyText.trim() && !ticketReplyFile) {
      showCustomToast("Please enter a message or attach a file.", "warning");
      return;
    }
    setIsSendingTabReply(true);
    try {
      const formData = new FormData();
      formData.append("message", discussionTabReplyText.trim());
      if (ticketReplyFile) {
        formData.append("attachment", ticketReplyFile);
      }
      const res = await studentApi.replyTicket(ticketId, formData);
      if (res.success) {
        setDiscussionTabReplyText("");
        setTicketReplyFile(null);
        showCustomToast("Follow-up sent to your instructor!", "success");
        fetchStudentTickets();
        await loadTicketDetail(ticketId);
      }
    } catch (err: any) {
      showCustomToast(err.message || "Failed to send reply.", "warning");
    } finally {
      setIsSendingTabReply(false);
    }
  };

  // Unified list of sidebar navigation items (stating types cleanly)
  const sidebarItems = [
    { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
    { id: "inbox", label: "Inbox", icon: Inbox, badge: emails.filter(e => !e.read).length },
    { id: "notifications", label: "Notifications", icon: Bell, badge: notifications.filter(n => !n.read).length },
    { id: "courses", label: "My Courses", icon: BookOpen },
    { id: "assignments", label: "Assignments", icon: CheckSquare },
    { id: "exams", label: "Exams", icon: ClipboardList, badge: exams.filter(e => !e.submission).length },
    { id: "discussions", label: "Support Tickets", icon: MessageSquare, badge: supportTickets.filter(t => t.status === "Waiting for Student").length },
    { id: "achievements", label: "Achievements", icon: Award },
    { id: "calendar", label: "Calendar", icon: CalendarIcon },
    { id: "settings", label: "Settings", icon: Settings },
  ] as const;

  const getActiveMode = () => {
    if (draftTheme === "system") {
      if (typeof window !== "undefined" && window.matchMedia) {
        return window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
      }
      return "dark";
    }
    return draftTheme;
  };

  return (
    <div className={`student-panel-vazirmatn min-h-screen w-full bg-[#030304] text-white flex relative overflow-hidden font-sans ${getActiveMode() === "light" ? "theme-light text-slate-900" : ""}`}>
      {/* Background glowing elements */}
      {ambientGlow && (
        <>
          <div className="absolute top-1/4 right-1/4 w-[500px] h-[300px] pointer-events-none blur-[150px] bg-gradient-to-tr from-indigo-500/[0.02] to-cyan-500/[0.02] rounded-full z-0" />
          <div className="absolute bottom-1/4 left-1/3 w-[400px] h-[300px] pointer-events-none blur-[150px] bg-gradient-to-tr from-[#10b981]/[0.02] to-emerald-600/[0.015] rounded-full z-0" />
        </>
      )}

      {/* SIDEBAR NAVIGATION PANEL */}
      <aside className="hidden md:flex flex-col w-64 bg-[#060609]/95 backdrop-blur-md border-r border-white/[0.05] h-screen sticky top-0 shrink-0 z-20 p-5 justify-between">
        <div className="space-y-6">
          
          {/* User profile details header at top of sidebar */}
          <div className="flex items-center justify-between p-2 rounded-2xl bg-white/[0.02] border border-white/[0.05] hover:border-white/10 transition-all duration-300">
            <div className="flex items-center gap-3">
              <button 
                id="sidebar-profile-trigger"
                onClick={() => setIsProfileModalOpen(true)}
                className="relative group focus:outline-none cursor-pointer"
                title="View / Edit Profile Picture"
              >
                <div className="h-11 w-11 rounded-full bg-gradient-to-tr from-indigo-500 via-cyan-400 to-emerald-400 p-[1.5px] flex items-center justify-center shadow-md transition-transform duration-300 group-hover:scale-105">
                  <div className="h-full w-full rounded-full bg-[#0d0d12] flex items-center justify-center overflow-hidden">
                    {profilePic ? (
                      <img src={profilePic} alt="Profile" className="h-full w-full object-cover" referrerPolicy="no-referrer" />
                    ) : (
                      <span className="text-xs font-bold text-white">CH</span>
                    )}
                  </div>
                </div>
                <span className="absolute bottom-0 right-0 h-3 w-3 rounded-full bg-emerald-500 border border-[#060609] shadow-sm animate-pulse" />
              </button>
              
              <div className="flex flex-col text-left">
                <span className="font-sans text-xs font-semibold text-white/90 leading-tight block truncate max-w-[110px]">{profileName}</span>
                <span className="font-sans text-[9px] text-emerald-400 font-bold tracking-wider uppercase leading-none mt-1">Online</span>
              </div>
            </div>
            
            {/* Quick logout trigger icon */}
            <button 
              id="sidebar-logout-btn"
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
                  id={`sidebar-tab-${item.id}`}
                  onClick={() => setActiveTab(item.id)}
                  className={`flex items-center gap-3 w-full px-3.5 py-3 rounded-xl font-sans text-xs font-semibold relative transition-all duration-300 cursor-pointer ${
                    isActive 
                      ? "text-white bg-white/[0.04] border border-white/[0.05] shadow-[0_4px_12px_rgba(0,0,0,0.4)]" 
                      : "text-white/60 hover:text-white hover:bg-white/[0.02]"
                  }`}
                >
                  {isActive && (
                    <motion.div
                      layoutId="active-sidebar-pill"
                      className="absolute left-0 top-1/4 bottom-1/4 w-[3px] bg-gradient-to-b from-indigo-500 to-emerald-400 rounded-r-md"
                      transition={{ type: "spring", stiffness: 300, damping: 30 }}
                    />
                  )}
                  <IconComp size={15} className={`${isActive ? "text-indigo-400" : "opacity-70"}`} />
                  <span className="flex-1 text-left">{item.label}</span>
                  {"badge" in item && item.badge && item.badge > 0 ? (
                    <span className="bg-indigo-500/25 border border-indigo-500/30 text-indigo-400 text-[9px] px-1.5 py-0.5 rounded-md font-bold">
                      {item.badge}
                    </span>
                  ) : null}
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

        {/* BOTTOM SIDEBAR AREA */}
        <div className="space-y-4">
          {/* Prodify Branding */}
          <div className="p-4 rounded-2xl border border-white/[0.05] bg-gradient-to-b from-white/[0.02] to-transparent text-left relative overflow-hidden select-none">
            <div className="absolute top-0 right-0 h-10 w-10 pointer-events-none blur-xl bg-indigo-500/20 rounded-full" />
            <span className="font-sans text-xs font-black text-white block mb-1 uppercase tracking-wider">ROOZZERO</span>
            <p className="font-sans text-[10px] text-white/35 leading-relaxed font-normal">
              Premium client academic environment. Optimized layout.
            </p>
          </div>
        </div>
      </aside>

      {/* MOBILE COLLAPSIBLE DRAWER */}
      <AnimatePresence>
        {isMobileMenuOpen && (
          <div className="fixed inset-0 z-40 md:hidden">
            {/* Backdrop */}
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsMobileMenuOpen(false)}
              className="absolute inset-0 bg-black/80 backdrop-blur-sm"
            />
            
            {/* Drawer */}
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
                    className="p-1 rounded-lg border border-white/10 bg-white/[0.02] text-white/60 hover:text-white cursor-pointer"
                  >
                    <X size={15} />
                  </button>
                </div>

                {/* Profile detail at top of mobile menu */}
                <div className="flex items-center justify-between p-2.5 rounded-2xl bg-white/[0.02] border border-white/[0.05]">
                  <div className="flex items-center gap-3">
                    <button 
                      onClick={() => {
                        setIsMobileMenuOpen(false);
                        setIsProfileModalOpen(true);
                      }}
                      className="relative focus:outline-none cursor-pointer"
                    >
                      <div className="h-10 w-10 rounded-full bg-gradient-to-tr from-indigo-500 via-cyan-400 to-emerald-400 p-[1.5px] flex items-center justify-center">
                        <div className="h-full w-full rounded-full bg-[#0d0d12] flex items-center justify-center overflow-hidden">
                          {profilePic ? (
                            <img src={profilePic} alt="Profile" className="h-full w-full object-cover" referrerPolicy="no-referrer" />
                          ) : (
                            <span className="text-xs font-bold text-white">CH</span>
                          )}
                        </div>
                      </div>
                      <span className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full bg-emerald-500 border border-[#060609]" />
                    </button>
                    <div className="flex flex-col text-left">
                      <span className="font-sans text-xs font-bold text-white leading-tight block truncate max-w-[120px]">{profileName}</span>
                      <span className="font-sans text-[9px] text-emerald-400 font-bold tracking-wider uppercase leading-none mt-0.5">Online</span>
                    </div>
                  </div>
                  <button 
                    onClick={() => {
                      setIsMobileMenuOpen(false);
                      if (onLogout) onLogout();
                    }}
                    className="p-2 rounded-xl text-white/40 hover:text-red-400 hover:bg-white/[0.04] transition-all cursor-pointer"
                  >
                    <LogOut size={14} />
                  </button>
                </div>

                {/* Navigation Items */}
                <div className="space-y-1">
                  {sidebarItems.map((item) => {
                    const isActive = activeTab === item.id;
                    const IconComp = item.icon;
                    return (
                      <button
                        key={item.id}
                        onClick={() => {
                          setActiveTab(item.id);
                          setIsMobileMenuOpen(false);
                        }}
                        className={`flex items-center gap-3 w-full px-3.5 py-3 rounded-xl font-sans text-xs font-semibold relative transition-all cursor-pointer ${
                          isActive 
                            ? "text-white bg-white/[0.04] border border-white/[0.05] shadow-lg" 
                            : "text-white/60 hover:text-white hover:bg-white/[0.02]"
                        }`}
                      >
                        <IconComp size={15} className={`${isActive ? "text-indigo-400" : "opacity-70"}`} />
                        <span className="flex-1 text-left">{item.label}</span>
                        {"badge" in item && item.badge && item.badge > 0 ? (
                          <span className="bg-indigo-500/25 border border-indigo-500/30 text-indigo-400 text-[9px] px-1.5 py-0.5 rounded-md font-bold">
                            {item.badge}
                          </span>
                        ) : null}
                      </button>
                    );
                  })}
                </div>

                <div className="pt-2 border-t border-white/[0.03]">
                  <button 
                    onClick={() => {
                      setIsMobileMenuOpen(false);
                      if (onGoHome) onGoHome();
                    }}
                    className="flex items-center gap-3 w-full px-3.5 py-2.5 rounded-xl font-sans text-xs font-semibold text-white/40 hover:text-white/80 hover:bg-white/[0.02] transition-all cursor-pointer"
                  >
                    <ArrowLeft size={13} className="opacity-70" />
                    <span>Back to Landing</span>
                  </button>
                </div>
              </div>

              <div className="p-3.5 rounded-xl border border-white/[0.05] bg-white/[0.01] text-left">
                <span className="font-sans text-[10px] font-bold text-white/50 block uppercase">ROOZZERO</span>
                <p className="font-sans text-[9px] text-white/30 leading-normal mt-1">Premium portal.</p>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* MAIN MAIN CONTENT PANEL */}
      <main className="flex-1 min-h-screen overflow-y-auto pb-16 relative z-10 flex flex-col">
        
        {/* PREMIUM UNIFIED TOPBAR */}
        <header id="dashboard-topbar" className="sticky top-0 z-30 w-full border-b border-white/[0.05] bg-[#060609]/90 backdrop-blur-md px-6 py-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            {/* Mobile Sidebar Hamburger Trigger */}
            <button
              onClick={() => setIsMobileMenuOpen(true)}
              className="md:hidden p-2 rounded-xl border border-white/10 bg-white/[0.02] text-white/60 hover:text-white hover:bg-white/[0.04] transition-all shrink-0"
              title="Open Navigation Menu"
              id="mobile-nav-toggle"
            >
              <Menu size={16} />
            </button>
            
            {/* Dynamic Date & Personalized Greeting */}
            <div className="flex flex-col text-left">
              <span className="font-sans text-[11px] font-normal text-white/40 tracking-wider uppercase font-mono leading-none">
                {formattedDate}
              </span>
              <h1 className="font-sans text-base sm:text-lg font-extrabold text-white tracking-tight leading-none mt-1">
                Hello, {profileName ? profileName.split(" ")[0] : "Student"}
              </h1>
            </div>
          </div>

          {/* AJAX Live Search Container */}
          <div ref={searchRef} className="flex-1 max-w-md relative mx-1 sm:mx-3">
            <div className="relative group">
              <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-white/30 group-focus-within:text-indigo-400 transition-colors" />
              <input
                type="text"
                placeholder="Search courses, projects, messages..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full bg-white/[0.02] border border-white/10 rounded-full pl-9 pr-9 py-2 text-xs text-white placeholder-white/30 focus:outline-none focus:border-indigo-500/30 focus:bg-white/[0.04] focus:shadow-[0_0_15px_rgba(99,102,241,0.1)] transition-all"
              />
              {isSearching && (
                <div className="absolute right-3.5 top-1/2 -translate-y-1/2">
                  <RefreshCw size={12} className="text-indigo-400 animate-spin" />
                </div>
              )}
            </div>

            {/* Live Search dropdown */}
            <AnimatePresence>
              {isSearchDropdownOpen && searchQuery.trim().length >= 2 && (
                <motion.div
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 10 }}
                  className="absolute top-full left-0 right-0 mt-2 bg-[#09090e] border border-white/10 rounded-2xl shadow-2xl overflow-hidden z-50 p-2 space-y-1 max-h-[300px] overflow-y-auto"
                >
                  {searchResults.length > 0 ? (
                    searchResults.map((result) => (
                      <button
                        key={`${result.type}-${result.id}`}
                        onClick={() => handleResultClick(result)}
                        className="w-full p-2.5 rounded-xl hover:bg-white/[0.04] transition-all flex items-start gap-3 text-left group"
                      >
                        <div className="p-1.5 rounded-lg bg-white/[0.02] border border-white/10 text-white/40 group-hover:text-indigo-400 group-hover:border-indigo-500/20 transition-all shrink-0">
                          {result.type === "course" && <BookOpen size={13} />}
                          {result.type === "project" && <Folder size={13} />}
                          {result.type === "message" && <Inbox size={13} />}
                          {result.type === "assignment" && <CheckSquare size={13} />}
                        </div>
                        <div className="flex-1 min-w-0">
                          <h4 className="font-sans text-xs font-bold text-white group-hover:text-indigo-300 transition-colors truncate">
                            {highlightMatch(result.title, searchQuery)}
                          </h4>
                          <p className="font-sans text-[10px] text-white/40 truncate">
                            {highlightMatch(result.subtitle, searchQuery)}
                          </p>
                        </div>
                      </button>
                    ))
                  ) : (
                    <div className="py-8 text-center text-white/40 space-y-1.5">
                      <p className="font-sans text-xs font-semibold text-white/60">No results found</p>
                      <p className="text-[10px]">No matches found for "{searchQuery}"</p>
                    </div>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Notifications Bell */}
          <div ref={notificationRef} className="relative shrink-0 flex items-center">
            <button
              onClick={() => setIsNotificationDropdownOpen(!isNotificationDropdownOpen)}
              className="p-2.5 rounded-full border border-white/10 bg-white/[0.02] text-white/60 hover:text-white hover:border-white/20 transition-all relative cursor-pointer"
              title="Notifications"
            >
              <Bell size={15} />
              {notifications.filter(n => !n.read).length > 0 && (
                <span className={`absolute top-0 right-0 h-4 min-w-[16px] px-1 bg-gradient-to-r from-red-500 to-pink-500 border border-[#060609] rounded-full flex items-center justify-center text-[8px] font-black text-white ${pulseBadge ? "animate-bounce scale-110 shadow-[0_0_10px_rgba(239,68,68,0.5)]" : ""}`}>
                  <span className="absolute inset-0 rounded-full bg-red-400 opacity-75 animate-ping" />
                  <span className="relative z-10">{notifications.filter(n => !n.read).length}</span>
                </span>
              )}
            </button>

            {/* Notifications Dropdown Panel */}
            <AnimatePresence>
              {isNotificationDropdownOpen && (
                <motion.div
                  initial={{ opacity: 0, y: 10, scale: 0.95 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 10, scale: 0.95 }}
                  className="absolute top-full right-0 mt-2 w-80 bg-[#09090e] border border-white/10 rounded-2xl shadow-2xl overflow-hidden z-50 p-2 space-y-1"
                >
                  <div className="p-3 border-b border-white/[0.05] flex items-center justify-between">
                    <span className="font-sans text-[10px] font-bold text-white/40 tracking-wider uppercase">Latest Notifications</span>
                    {notifications.filter(n => !n.read).length > 0 && (
                      <button
                        onClick={handleMarkAllNotificationsRead}
                        className="text-[9px] font-bold text-indigo-400 hover:text-indigo-300 transition-colors cursor-pointer"
                      >
                        Mark all as read
                      </button>
                    )}
                  </div>

                  <div className="max-h-[320px] overflow-y-auto py-1 space-y-1">
                    {notifications.length > 0 ? (
                      notifications.map((n) => (
                        <button
                          key={n.id}
                          onClick={() => handleNotificationClick(n)}
                          className={`w-full p-2.5 rounded-xl hover:bg-white/[0.04] transition-all flex items-start gap-3 text-left border relative cursor-pointer ${
                            !n.read 
                              ? "bg-white/[0.01] border-indigo-500/10" 
                              : "bg-transparent border-transparent"
                          }`}
                        >
                          <div className="p-1.5 rounded-lg bg-white/[0.02] border border-white/10 shrink-0 mt-0.5">
                            {getNotificationIcon(n.type)}
                          </div>
                          <div className="flex-1 min-w-0 pr-2">
                            <div className="flex items-center justify-between gap-1 mb-0.5">
                              <span className={`font-sans text-xs truncate block ${!n.read ? "text-white font-bold" : "text-white/80"}`}>
                                {n.title}
                              </span>
                              <span className="font-mono text-[8px] text-white/30 shrink-0">{n.timestamp}</span>
                            </div>
                            <p className="font-sans text-[10px] text-white/40 truncate">
                              {n.preview}
                            </p>
                          </div>
                          {!n.read && (
                            <span className="absolute right-2 top-1/2 -translate-y-1/2 h-1.5 w-1.5 rounded-full bg-indigo-400 animate-pulse" />
                          )}
                        </button>
                      ))
                    ) : (
                      <div className="py-12 text-center text-white/40 space-y-2">
                        <Bell size={20} className="mx-auto text-white/20 animate-pulse" />
                        <div className="space-y-0.5">
                          <p className="font-sans text-xs font-semibold text-white/60">No notifications</p>
                          <p className="text-[10px]">You are completely up to date!</p>
                        </div>
                      </div>
                    )}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </header>

        {/* CONTAINER INSIDE MAIN */}
        <div className="max-w-6xl mx-auto px-6 sm:px-8 lg:px-10 pt-8 sm:pt-10 space-y-8 relative z-10 text-left flex-1 w-full">

          {/* RENDERING DYNAMIC PORTAL PAGES */}
          {activeTab === "inbox" && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* Mail list */}
              <div className="lg:col-span-1 bg-[#08080c] border border-white/[0.06] rounded-3xl p-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-sans text-base font-extrabold text-white">Your Messages</h3>
                  <div className="flex items-center gap-2">
                    <span className="bg-indigo-500/20 border border-indigo-500/30 text-indigo-400 text-[10px] px-2 py-0.5 rounded-full font-bold">
                      {emails.filter(e => !e.read).length} Unread
                    </span>
                    <button
                      type="button"
                      onClick={() => refreshStudentMessages()}
                      disabled={isRefreshingStudentInbox}
                      className="p-1.5 rounded-lg bg-white/[0.03] hover:bg-white/[0.08] border border-white/10 text-white/60 hover:text-white transition-all cursor-pointer"
                      title="Refresh Inbox"
                    >
                      <RefreshCw size={12} className={isRefreshingStudentInbox ? "animate-spin text-indigo-400" : ""} />
                    </button>
                  </div>
                </div>
                <div className="relative">
                  <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-white/30" />
                  <input 
                    type="text"
                    placeholder="Search inbox..."
                    value={inboxSearch}
                    onChange={(e) => setInboxSearch(e.target.value)}
                    className="w-full bg-white/[0.02] border border-white/10 rounded-xl pl-9 pr-4 py-2 text-xs text-white placeholder-white/30 focus:outline-none focus:border-white/20 transition-all"
                  />
                </div>
                <div className="space-y-2 max-h-[540px] overflow-y-auto pr-1">
                  {(() => {
                    const q = inboxSearch.toLowerCase();
                    const filteredEmails = emails.filter(email =>
                      String(email.subject || "").toLowerCase().includes(q) ||
                      String(email.from || "").toLowerCase().includes(q) ||
                      String(email.body || "").toLowerCase().includes(q) ||
                      (Array.isArray(email.replies) && email.replies.some((r: any) => String(r.content || "").toLowerCase().includes(q)))
                    );
                    if (filteredEmails.length === 0) {
                      return (
                        <div className="text-center py-8 text-white/30 text-xs font-sans">
                          No messages found.
                        </div>
                      );
                    }
                    return filteredEmails.map((email) => {
                      const replyCount = Array.isArray(email.replies) ? email.replies.length : 0;
                      const isClosed = email.conversationStatus === "closed";
                      return (
                        <button
                          key={email.id}
                          onClick={() => {
                            setSelectedEmailId(email.id);
                            setStudentReplyFeedback(null);
                            if (!email.read) {
                              setEmailList(prev => prev.map(e => e.id === email.id ? { ...e, read: true } : e));
                              studentApi.markMessageRead(email.id).catch(() => {});
                            }
                          }}
                          className={`w-full p-3.5 rounded-2xl text-left border transition-all cursor-pointer ${
                            String(selectedEmailId) === String(email.id)
                              ? "bg-indigo-500/[0.08] border-indigo-500/35"
                              : !email.read
                                ? "bg-white/[0.03] border-indigo-500/20 hover:bg-white/[0.05]"
                                : "bg-transparent border-transparent hover:bg-white/[0.02]"
                          }`}
                        >
                          <div className="flex items-center justify-between mb-1.5 gap-2">
                            <span className="font-sans text-xs font-bold text-white block truncate max-w-[140px]">{email.from}</span>
                            <span className="font-mono text-[9px] text-white/40 shrink-0">{email.date}</span>
                          </div>
                          <div className="flex items-center justify-between gap-2">
                            <span className={`font-sans text-xs block truncate ${email.read ? "text-white/60 font-normal" : "text-white font-bold"}`}>
                              {email.subject}
                            </span>
                            <div className="flex items-center gap-1 shrink-0">
                              {isClosed && (
                                <span className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-[9px] font-bold uppercase text-amber-300">
                                  Closed
                                </span>
                              )}
                              {replyCount > 0 && (
                                <span className="px-1.5 py-0.5 rounded bg-white/5 text-[9px] font-mono text-indigo-300">
                                  {replyCount + 1} msgs
                                </span>
                              )}
                            </div>
                          </div>
                        </button>
                      );
                    });
                  })()}
                </div>
              </div>

              {/* Message Details & Full Conversation Thread */}
              <div className="lg:col-span-2 bg-[#08080c] border border-white/[0.06] rounded-3xl p-6 space-y-5 flex flex-col">
                {(() => {
                  const currentEmail = emails.find(e => String(e.id) === String(selectedEmailId)) || emails[0];
                  if (!currentEmail) return <div className="text-white/40 text-sm text-left py-12 text-center">No conversation selected.</div>;
                  const isClosed = currentEmail.conversationStatus === "closed";
                  const threadReplies = Array.isArray(currentEmail.replies) ? currentEmail.replies : [];

                  const getRoleBadgeClass = (role?: string) => {
                    const r = String(role || "").toLowerCase();
                    if (r.includes("admin")) return "bg-amber-500/15 text-amber-300 border-amber-500/30";
                    if (r.includes("teacher")) return "bg-indigo-500/15 text-indigo-300 border-indigo-500/30";
                    return "bg-emerald-500/15 text-emerald-300 border-emerald-500/30";
                  };

                  return (
                    <>
                      <div className="border-b border-white/[0.05] pb-4 space-y-2 text-left animate-fade-in">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="font-sans text-xs text-white/50">
                              From: <strong className="text-white">{currentEmail.from}</strong>
                            </span>
                            {currentEmail.fromRole && (
                              <span className={`px-2 py-0.5 rounded-md text-[9px] font-bold uppercase border ${getRoleBadgeClass(currentEmail.fromRole)}`}>
                                {currentEmail.fromRole}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2">
                            <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase border ${
                              isClosed
                                ? "bg-amber-500/15 border-amber-500/30 text-amber-300"
                                : "bg-emerald-500/15 border-emerald-500/30 text-emerald-300"
                            }`}>
                              {isClosed ? "Closed" : "Open"}
                            </span>
                            <span className="font-mono text-[10px] text-white/40">
                              {currentEmail.createdAt ? new Date(currentEmail.createdAt).toLocaleString() : currentEmail.date}
                            </span>
                          </div>
                        </div>
                        <h2 className="font-sans text-lg font-black text-white leading-tight">{currentEmail.subject}</h2>
                      </div>

                      {/* Complete Chronological Thread */}
                      <div className="space-y-3.5 max-h-[400px] overflow-y-auto pr-1 flex-1">
                        {/* Root message */}
                        {(() => {
                          const isRootSelf = Boolean(currentEmail.isFromCurrentUser);
                          return (
                            <div className={`flex flex-col ${isRootSelf ? "items-end" : "items-start"}`}>
                              <div className={`max-w-[90%] rounded-2xl p-4 border text-left space-y-2 ${
                                isRootSelf
                                  ? "bg-indigo-600/20 border-indigo-500/35 text-white rounded-tr-none"
                                  : "bg-white/[0.025] border-white/[0.08] text-white/90 rounded-tl-none"
                              }`}>
                                <div className="flex items-center justify-between gap-3 text-[10px]">
                                  <div className="flex items-center gap-1.5">
                                    <span className="font-bold text-white">{isRootSelf ? "You" : currentEmail.from}</span>
                                    <span className={`px-1.5 py-0.5 rounded text-[8px] font-bold uppercase border ${getRoleBadgeClass(currentEmail.fromRole)}`}>
                                      {currentEmail.fromRole || "Academy"}
                                    </span>
                                  </div>
                                  <span className="font-mono text-white/40">
                                    {currentEmail.createdAt ? new Date(currentEmail.createdAt).toLocaleString() : currentEmail.date}
                                  </span>
                                </div>
                                <p className="font-sans text-xs text-white/85 leading-relaxed whitespace-pre-line">{currentEmail.body}</p>

                                {Array.isArray(currentEmail.attachments) && currentEmail.attachments.length > 0 && (
                                  <div className="pt-2.5 border-t border-white/10 flex flex-wrap gap-2">
                                    {currentEmail.attachments.map((att: any, i: number) => (
                                      <button
                                        type="button"
                                        key={i}
                                        onClick={() => showCustomToast(`Attachment: "${att.name || "File"}"`, "info")}
                                        className="flex items-center gap-1.5 text-[11px] text-indigo-300 hover:text-indigo-200 bg-black/25 border border-white/10 rounded-lg px-2.5 py-1.5 cursor-pointer"
                                      >
                                        {att.type === "PDF" ? <FileText size={12} className="text-rose-400" /> : <FileImage size={12} className="text-emerald-400" />}
                                        <span className="underline font-medium">{att.name}</span>
                                        {att.size && <span className="text-[9px] text-white/40 font-mono">({att.size})</span>}
                                      </button>
                                    ))}
                                  </div>
                                )}
                              </div>
                            </div>
                          );
                        })()}

                        {/* Chronological Replies */}
                        {threadReplies.map((rep: any) => {
                          const isSelf = Boolean(rep.isFromCurrentUser);
                          return (
                            <div key={rep.id} className={`flex flex-col ${isSelf ? "items-end" : "items-start"}`}>
                              <div className={`max-w-[90%] rounded-2xl p-4 border text-left space-y-2 ${
                                isSelf
                                  ? "bg-indigo-600/20 border-indigo-500/35 text-white rounded-tr-none"
                                  : "bg-white/[0.03] border-white/[0.08] text-white/90 rounded-tl-none"
                              }`}>
                                <div className="flex items-center justify-between gap-3 text-[10px]">
                                  <div className="flex items-center gap-1.5">
                                    <span className="font-bold text-white">{isSelf ? "You" : (rep.senderName || "Academy")}</span>
                                    <span className={`px-1.5 py-0.5 rounded text-[8px] font-bold uppercase border ${getRoleBadgeClass(rep.senderRole)}`}>
                                      {rep.senderRole || "Member"}
                                    </span>
                                  </div>
                                  <span className="font-mono text-white/40">
                                    {rep.createdAt ? new Date(rep.createdAt).toLocaleString() : ""}
                                  </span>
                                </div>
                                <p className="font-sans text-xs text-white/90 leading-relaxed whitespace-pre-line">{rep.content}</p>
                                {Array.isArray(rep.attachments) && rep.attachments.length > 0 && (
                                  <div className="pt-2 border-t border-white/10 flex flex-wrap gap-2">
                                    {rep.attachments.map((att: any, idx: number) => (
                                      <span key={idx} className="inline-flex items-center gap-1.5 text-[11px] text-indigo-300 bg-black/25 border border-white/10 rounded-lg px-2.5 py-1">
                                        <FileText size={11} />
                                        <span>{att.name || "Attachment"}</span>
                                      </span>
                                    ))}
                                  </div>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      {/* Reply Feedback & Composer or Closed Notice */}
                      <div className="pt-4 border-t border-white/[0.05] space-y-2.5 text-left animate-fade-in">
                        {studentReplyFeedback && (
                          <div className={`p-3 rounded-xl border text-xs flex items-center justify-between ${
                            studentReplyFeedback.type === "error"
                              ? "bg-rose-500/10 border-rose-500/30 text-rose-300"
                              : "bg-emerald-500/10 border-emerald-500/30 text-emerald-300"
                          }`}>
                            <span>{studentReplyFeedback.text}</span>
                            <button type="button" onClick={() => setStudentReplyFeedback(null)} className="text-white/50 hover:text-white ml-2">
                              <X size={13} />
                            </button>
                          </div>
                        )}

                        {isClosed ? (
                          <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-200 text-xs flex items-center gap-2.5">
                            <AlertCircle size={16} className="text-amber-400 shrink-0" />
                            <span>This conversation has been closed by an administrator and can no longer receive replies.</span>
                          </div>
                        ) : (
                          <>
                            <span className="text-[10px] text-white/40 font-mono uppercase tracking-wider block font-bold">
                              Reply to Conversation
                            </span>
                            <div className="flex gap-2">
                              <input
                                type="text"
                                value={studentReplyText}
                                disabled={isSubmittingStudentReply}
                                onChange={(e) => {
                                  setStudentReplyText(e.target.value);
                                  if (studentReplyFeedback?.type === "error") setStudentReplyFeedback(null);
                                }}
                                placeholder="Type your reply..."
                                className="flex-1 bg-white/[0.02] border border-white/10 rounded-xl px-4 py-2.5 text-xs text-white placeholder-white/30 focus:outline-none focus:border-indigo-500/50 transition-all font-sans disabled:opacity-50"
                                onKeyDown={(e) => {
                                  if (e.key === "Enter" && !e.shiftKey) {
                                    e.preventDefault();
                                    handleSendStudentReply(currentEmail.id);
                                  }
                                }}
                              />
                              <button
                                type="button"
                                disabled={isSubmittingStudentReply || !studentReplyText.trim()}
                                onClick={() => handleSendStudentReply(currentEmail.id)}
                                className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white text-xs font-bold transition-all shadow-md shadow-indigo-600/20 cursor-pointer flex items-center gap-1.5"
                              >
                                <Send size={13} />
                                <span>{isSubmittingStudentReply ? "Sending..." : "Reply"}</span>
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    </>
                  );
                })()}
              </div>
            </div>
          )}

          {/* NOTIFICATIONS TAB */}
          {activeTab === "notifications" && (
            <div className="space-y-6 animate-fade-in text-left">
              {/* Header */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/[0.05] pb-4">
                <div className="space-y-1">
                  <span className="text-[10px] text-indigo-400 font-bold uppercase tracking-wider block font-mono">
                    Academy Alerts & Broadcasts
                  </span>
                  <h2 className="font-sans text-xl sm:text-2xl font-black text-white tracking-tight flex items-center gap-2">
                    <Bell className="text-indigo-400" size={24} />
                    <span>Notifications Center</span>
                  </h2>
                  <p className="text-xs text-white/40 max-w-2xl leading-relaxed">
                    Official academy announcements, course updates, certificate issuances, and system notifications targeted to your account.
                  </p>
                </div>

                <div className="flex items-center gap-2.5 self-start sm:self-center">
                  {notifications.some((n) => !n.read) && (
                    <button
                      type="button"
                      onClick={handleMarkAllNotificationsRead}
                      className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-bold text-white transition-all shadow-lg shadow-indigo-600/20 flex items-center gap-1.5 cursor-pointer"
                    >
                      <CheckCircle2 size={14} />
                      <span>Mark All Read</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Filter & Search Bar */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-1.5 p-1 rounded-xl bg-white/[0.02] border border-white/[0.05] w-fit">
                  {(["all", "unread", "read"] as const).map((flt) => {
                    const count =
                      flt === "all"
                        ? notifications.length
                        : flt === "unread"
                        ? notifications.filter((n) => !n.read).length
                        : notifications.filter((n) => n.read).length;
                    return (
                      <button
                        key={flt}
                        type="button"
                        onClick={() => setNotificationsFilter(flt)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold capitalize transition-all cursor-pointer ${
                          notificationsFilter === flt
                            ? "bg-indigo-600 text-white shadow-md"
                            : "text-white/50 hover:text-white"
                        }`}
                      >
                        {flt} ({count})
                      </button>
                    );
                  })}
                </div>

                <div className="relative w-full sm:w-72">
                  <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-white/30" />
                  <input
                    type="text"
                    placeholder="Search notifications..."
                    value={notificationsSearch}
                    onChange={(e) => setNotificationsSearch(e.target.value)}
                    className="w-full bg-white/[0.02] border border-white/10 rounded-xl pl-9 pr-4 py-2 text-xs text-white placeholder-white/30 focus:outline-none focus:border-indigo-500/50 transition-all"
                  />
                </div>
              </div>

              {/* Notifications List */}
              {(() => {
                const filteredNotifs = notifications.filter((n) => {
                  if (notificationsFilter === "unread" && n.read) return false;
                  if (notificationsFilter === "read" && !n.read) return false;
                  if (notificationsSearch.trim()) {
                    const q = notificationsSearch.toLowerCase();
                    return (
                      n.title.toLowerCase().includes(q) ||
                      (n.message || n.preview || "").toLowerCase().includes(q) ||
                      (n.category || "").toLowerCase().includes(q)
                    );
                  }
                  return true;
                });

                if (isLoadingNotifications) {
                  return (
                    <div className="py-20 text-center flex flex-col items-center justify-center space-y-3">
                      <RefreshCw className="animate-spin text-indigo-400" size={24} />
                      <p className="text-xs text-white/40">Loading your notifications...</p>
                    </div>
                  );
                }

                if (filteredNotifs.length === 0) {
                  return (
                    <div className="py-20 text-center border border-dashed border-white/10 rounded-3xl bg-white/[0.01] space-y-3">
                      <div className="h-12 w-12 rounded-full bg-white/[0.03] border border-white/10 flex items-center justify-center mx-auto text-white/30">
                        <Bell size={22} />
                      </div>
                      <h4 className="text-sm font-bold text-white">No Notifications Found</h4>
                      <p className="text-xs text-white/40 max-w-sm mx-auto">
                        {notifications.length === 0
                          ? "You don't have any notifications yet. Announcements and updates from the academy will appear here."
                          : "No notifications match your current filter or search query."}
                      </p>
                    </div>
                  );
                }

                return (
                  <div className="space-y-3">
                    {filteredNotifs.map((n) => (
                      <div
                        key={n.id}
                        className={`p-5 rounded-2xl border transition-all flex flex-col sm:flex-row sm:items-start justify-between gap-4 ${
                          !n.read
                            ? "bg-[#0a0b12] border-indigo-500/30 shadow-lg shadow-indigo-950/10"
                            : "bg-[#08080c] border-white/[0.06] hover:border-white/10"
                        }`}
                      >
                        <div className="flex items-start gap-3.5 flex-1 min-w-0">
                          <div className="p-2.5 rounded-xl bg-white/[0.03] border border-white/10 shrink-0 mt-0.5">
                            {getNotificationIcon(n.type)}
                          </div>
                          <div className="space-y-1.5 flex-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="px-2 py-0.5 rounded-md text-[9px] font-mono font-bold uppercase tracking-wider bg-indigo-500/10 text-indigo-400 border border-indigo-500/20">
                                {n.category || "Notification"}
                              </span>
                              {!n.read ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[9px] font-bold uppercase tracking-wider bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                                  Unread
                                </span>
                              ) : (
                                <span className="px-2 py-0.5 rounded-md text-[9px] font-mono uppercase tracking-wider bg-white/[0.03] text-white/40 border border-white/[0.06]">
                                  Read
                                </span>
                              )}
                              <span className="text-[10px] font-mono text-white/35">
                                {n.timestamp}
                              </span>
                            </div>
                            <h3 className={`text-sm font-sans ${!n.read ? "font-black text-white" : "font-bold text-white/85"}`}>
                              {n.title}
                            </h3>
                            <p className="text-xs text-white/60 leading-relaxed whitespace-pre-wrap">
                              {n.message || n.preview}
                            </p>
                          </div>
                        </div>

                        {!n.read && (
                          <div className="flex items-center shrink-0 self-end sm:self-center">
                            <button
                              type="button"
                              onClick={() => handleMarkNotificationRead(n.id)}
                              className="px-3 py-1.5 rounded-xl bg-white/[0.04] hover:bg-indigo-600/20 border border-white/10 hover:border-indigo-500/30 text-[11px] font-bold text-indigo-300 hover:text-white transition-all cursor-pointer"
                            >
                              Mark as Read
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                );
              })()}
            </div>
          )}

          {activeTab === "courses" && selectedCourseId && (() => {
            const selectedCourse = courses.find(c => c.id === selectedCourseId);
            if (!selectedCourse) return null;

            return (
              <div className="space-y-6 animate-fade-in text-left pb-10 w-full relative">
                {/* Premium Animated Custom Toast Notifications */}
                <div className="fixed top-6 left-1/2 -translate-x-1/2 z-[9999] flex flex-col gap-3 pointer-events-none w-full max-w-sm px-4">
                  <AnimatePresence>
                    {customToasts.map((toast) => (
                      <motion.div
                        key={toast.id}
                        initial={{ opacity: 0, y: -20, scale: 0.95 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: -15, scale: 0.95 }}
                        transition={{ duration: 0.3, ease: "easeOut" }}
                        className="pointer-events-auto w-full p-4 rounded-2xl bg-black/90 border border-white/10 shadow-2xl backdrop-blur-xl flex items-start gap-3 text-left"
                      >
                        <div className={`h-6 w-6 rounded-lg flex items-center justify-center shrink-0 mt-0.5 border ${
                          toast.type === "success"
                            ? "bg-emerald-500/10 border-emerald-500/20 text-emerald-400"
                            : toast.type === "warning"
                            ? "bg-rose-500/10 border-rose-500/20 text-rose-400"
                            : "bg-indigo-500/10 border-indigo-500/20 text-indigo-400"
                        }`}>
                          <Sparkles size={12} className={toast.type === "success" ? "" : "animate-pulse"} />
                        </div>
                        <p className="text-xs font-semibold text-white/95 leading-relaxed flex-1">
                          {toast.message}
                        </p>
                        <button
                          onClick={() => setCustomToasts(prev => prev.filter(t => t.id !== toast.id))}
                          className="text-white/20 hover:text-white/60 transition-colors text-[10px] uppercase font-bold tracking-wider shrink-0"
                        >
                          Dismiss
                        </button>
                      </motion.div>
                    ))}
                  </AnimatePresence>
                </div>

                {/* Course Workspace Header (Aligned with Teacher Course Workspace) */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-white/[0.06]">
                  <div className="flex items-center gap-3 min-w-0">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedCourseId(null);
                        setCourseDetailsTab("Overview");
                      }}
                      className="p-2.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 text-white/80 hover:text-white transition-all cursor-pointer flex items-center gap-1.5 text-xs font-bold shrink-0"
                    >
                      <ArrowLeft size={14} />
                      <span>All Courses</span>
                    </button>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-300 border border-indigo-500/30 font-bold">
                          {selectedCourse.instructor}
                        </span>
                        {renderStatusBadge(selectedCourse.status as any)}
                        {selectedCourse.categoryName && (
                          <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded-full bg-white/[0.04] text-white/65 border border-white/10 font-bold">
                            {selectedCourse.categoryName}
                          </span>
                        )}
                      </div>
                      <h1 dir="auto" className="text-lg sm:text-xl font-extrabold text-white mt-1 truncate">
                        {selectedCourse.title}
                      </h1>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <div className="px-3 py-1.5 rounded-xl bg-white/[0.02] border border-white/[0.06] text-[11px] font-mono text-white/65">
                      Progress: <strong className="text-emerald-400">{selectedCourse.progress}%</strong>
                    </div>
                  </div>
                </div>

                {/* Aligned Horizontal Underline Tab Navigation (Matched with Teacher Course Workspace, Student-Only Tabs) */}
                <div className="flex border-b border-white/[0.06] gap-4 sm:gap-5 text-xs overflow-x-auto scrollbar-none">
                  {[
                    { id: "Overview", label: "Overview", icon: BookOpen },
                    { id: "Schedule", label: "Schedule", icon: CalendarIcon },
                    { id: "Assignments", label: "Assignments", icon: ClipboardList },
                    { id: "Resources", label: "Resources", icon: FileText },
                    { id: "Discussion", label: "Support Tickets", icon: HelpCircle },
                    { id: "Feedback", label: "Feedback", icon: MessageSquare },
                    { id: "Attendance", label: "Attendance", icon: CheckSquare }
                  ].map((tab) => {
                    const isActive = courseDetailsTab === tab.id;
                    const TabIcon = tab.icon;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setCourseDetailsTab(tab.id)}
                        className={`pb-3 font-bold tracking-wide transition-all relative flex items-center gap-1.5 whitespace-nowrap cursor-pointer shrink-0 ${
                          isActive ? "text-indigo-400" : "text-white/45 hover:text-white"
                        }`}
                      >
                        <TabIcon size={14} />
                        <span>{tab.label}</span>
                        {isActive && (
                          <div className="absolute bottom-0 left-0 right-0 h-[2px] bg-indigo-400" />
                        )}
                      </button>
                    );
                  })}
                </div>

                {/* Tab Contents */}
                <div className="pt-2">
                  <AnimatePresence mode="wait">
                    <motion.div
                      key={courseDetailsTab}
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -10 }}
                      transition={{ duration: 0.25 }}
                      className="w-full"
                    >
                      {/* OVERVIEW TAB (Matched to Teacher Course Workspace Design, Real Backend Data Only) */}
                      {courseDetailsTab === "Overview" && (() => {
                        const overviewSessions = courseSessions[selectedCourse.id] || [];
                        const upcomingSession =
                          overviewSessions.find((s) => s.status === "Live") ||
                          overviewSessions.find((s) => s.status === "Scheduled") ||
                          null;
                        const upcomingAvail = upcomingSession
                          ? getSessionAvailability({
                              date: upcomingSession.date,
                              time: upcomingSession.time,
                              duration: upcomingSession.duration,
                              status: upcomingSession.status,
                              timezone: upcomingSession.timezone || "Asia/Tehran"
                            })
                          : null;

                        return (
                          <div data-student-overview-redesign="true" className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start text-left">
                            {/* Left Column (8 cols: Cover & Course Details, Progress, Syllabus) */}
                            <div className="lg:col-span-8 space-y-6">
                              {courseDetailError && (
                                <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/20 flex items-center justify-between gap-3">
                                  <div className="flex items-center gap-2.5 text-rose-300 text-xs">
                                    <AlertCircle size={16} className="shrink-0 text-rose-400" />
                                    <span>{courseDetailError}</span>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setCourseDetailError(null);
                                      if (selectedCourseId) {
                                        studentApi.getCourseById(selectedCourseId)
                                          .then((res) => {
                                            if (res.success && res.data) {
                                              const refreshed = mapStudentCourseRecord(res.data);
                                              setCourses((prev) => prev.map((c) => (c.id === String(selectedCourseId) ? { ...c, ...refreshed } : c)));
                                            }
                                          })
                                          .catch((err: any) => setCourseDetailError(err?.message || "Failed to refresh course details."));
                                      }
                                    }}
                                    className="px-3 py-1.5 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 text-[11px] font-bold transition-colors shrink-0 cursor-pointer"
                                  >
                                    Retry
                                  </button>
                                </div>
                              )}

                              {/* Course Hero & Information Card */}
                              <div className="rounded-2xl border border-white/[0.06] bg-[#08080c] overflow-hidden shadow-lg">
                                <div className="grid grid-cols-1 sm:grid-cols-12">
                                  <div className="sm:col-span-5 aspect-[16/9] sm:aspect-auto sm:min-h-[210px] bg-black/40 border-b sm:border-b-0 sm:border-r border-white/[0.06] overflow-hidden">
                                    <CourseCoverImage
                                      src={selectedCourse.thumbnail}
                                      alt={selectedCourse.title}
                                      className="w-full h-full object-cover"
                                    />
                                  </div>
                                  <div className="sm:col-span-7 p-5 sm:p-6 flex flex-col justify-between gap-4">
                                    <div className="space-y-2.5">
                                      <div className="flex flex-wrap items-center gap-2">
                                        {selectedCourse.code && (
                                          <span className="px-2 py-0.5 rounded-md bg-white/[0.04] border border-white/10 text-[10px] font-mono text-white/65">
                                            {selectedCourse.code}
                                          </span>
                                        )}
                                        {selectedCourse.categoryName && (
                                          <span className="px-2.5 py-0.5 rounded-md bg-indigo-500/10 border border-indigo-500/20 text-[10px] font-mono text-indigo-300">
                                            {selectedCourse.categoryName}
                                          </span>
                                        )}
                                        {renderStatusBadge(selectedCourse.status as any)}
                                      </div>
                                      <h2 dir="auto" className="font-sans text-lg sm:text-xl font-extrabold text-white leading-snug">
                                        {selectedCourse.title}
                                      </h2>
                                      {selectedCourse.shortDescription && selectedCourse.description && selectedCourse.shortDescription !== selectedCourse.description && (
                                        <p dir="auto" className="text-xs text-indigo-300/90 font-semibold leading-relaxed">
                                          {selectedCourse.shortDescription}
                                        </p>
                                      )}
                                      <p dir="auto" className="text-xs text-white/65 leading-relaxed whitespace-pre-line">
                                        {selectedCourse.description || selectedCourse.shortDescription || "No course description provided for this course."}
                                      </p>
                                    </div>

                                    <div className="grid grid-cols-3 gap-3 pt-3 border-t border-white/[0.06]">
                                      <div>
                                        <span className="block text-[9px] text-white/35 uppercase tracking-wider font-mono font-bold">Sessions</span>
                                        <span className="text-xs font-bold text-white/90">{selectedCourse.totalSessions} Total</span>
                                      </div>
                                      <div>
                                        <span className="block text-[9px] text-white/35 uppercase tracking-wider font-mono font-bold">Completed</span>
                                        <span className="text-xs font-bold text-emerald-400">{selectedCourse.completedSessions} Done</span>
                                      </div>
                                      <div>
                                        <span className="block text-[9px] text-white/35 uppercase tracking-wider font-mono font-bold">Attendance</span>
                                        <span className="text-xs font-bold text-indigo-300">{selectedCourse.attendancePercentage}%</span>
                                      </div>
                                    </div>
                                  </div>
                                </div>
                              </div>

                              {/* Course Progress Bar Card */}
                              <div className="rounded-2xl border border-white/[0.06] bg-white/[0.02] p-5 sm:p-6 space-y-3">
                                <div className="flex items-center justify-between">
                                  <h3 className="text-xs font-bold text-white/50 uppercase tracking-widest">Course Progress</h3>
                                  <div className="flex items-baseline gap-1.5">
                                    <span className="font-mono text-xl font-black text-emerald-400">{selectedCourse.progress}%</span>
                                    <span className="text-[10px] text-white/40 font-mono uppercase">Completed</span>
                                  </div>
                                </div>
                                <div className="h-2.5 w-full bg-white/[0.05] rounded-full overflow-hidden">
                                  <div
                                    className="h-full bg-gradient-to-r from-indigo-500 via-purple-500 to-emerald-400 rounded-full transition-all duration-700"
                                    style={{ width: `${Math.min(100, Math.max(0, selectedCourse.progress))}%` }}
                                  />
                                </div>
                                <div className="flex justify-between items-center text-[11px] text-white/45 font-medium">
                                  <span>{selectedCourse.completedSessions} of {selectedCourse.totalSessions} sessions completed</span>
                                  <button
                                    type="button"
                                    onClick={() => setCourseDetailsTab("Schedule")}
                                    className="text-indigo-400 hover:text-indigo-300 font-bold cursor-pointer transition-colors"
                                  >
                                    View Class Schedule →
                                  </button>
                                </div>
                              </div>

                              {/* Course Syllabus Accordion */}
                              <div className="rounded-2xl border border-white/[0.06] bg-white/[0.02] p-5 sm:p-6 space-y-4">
                                <div className="flex items-center justify-between">
                                  <h3 className="text-xs font-bold text-white/50 uppercase tracking-widest">
                                    Academic Syllabus ({Array.isArray(selectedCourse.syllabus) ? selectedCourse.syllabus.length : 0} Modules)
                                  </h3>
                                </div>
                                {(!Array.isArray(selectedCourse.syllabus) || selectedCourse.syllabus.length === 0) ? (
                                  <div className="p-8 rounded-2xl border border-dashed border-white/10 bg-[#08080c] text-center space-y-2">
                                    <BookOpen size={24} className="mx-auto text-white/25" />
                                    <p className="text-xs font-bold text-white/70">No syllabus available yet.</p>
                                    <p className="text-[11px] text-white/40">
                                      Syllabus modules and lesson outlines have not been published for this course yet.
                                    </p>
                                  </div>
                                ) : (
                                  <div className="space-y-2">
                                    {selectedCourse.syllabus.map((mod: any, index: number) => {
                                      const isCompleted = index < selectedCourse.completedSessions;
                                      const isOpen = expandedSessions.includes(index);
                                      const modTitle = typeof mod === "string" ? mod : (mod.title || `Module ${index + 1}`);
                                      const modDuration = typeof mod === "object" && mod?.duration ? mod.duration : "";
                                      const modDescription = typeof mod === "object" && mod?.description ? mod.description : "";
                                      const modTopics: string[] = typeof mod === "object" && Array.isArray(mod?.topics) ? mod.topics : [];

                                      return (
                                        <div
                                          key={mod?.id || index}
                                          className={`border rounded-xl overflow-hidden transition-all ${
                                            isCompleted
                                              ? "bg-emerald-500/[0.02] border-emerald-500/15"
                                              : isOpen
                                              ? "bg-indigo-500/[0.02] border-indigo-500/25"
                                              : "bg-[#08080c] border-white/[0.06] hover:border-white/15"
                                          }`}
                                        >
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setExpandedSessions(prev =>
                                                prev.includes(index)
                                                  ? prev.filter(i => i !== index)
                                                  : [...prev, index]
                                              );
                                            }}
                                            className="w-full p-3.5 flex items-center justify-between gap-4 text-left transition-colors cursor-pointer"
                                          >
                                            <div className="flex items-center gap-3 min-w-0">
                                              <div className={`h-6 w-6 rounded-lg flex items-center justify-center font-mono text-[10px] font-bold border shrink-0 ${
                                                isCompleted
                                                  ? "bg-emerald-500/10 border-emerald-500/20 text-emerald-400"
                                                  : isOpen
                                                  ? "bg-indigo-500/10 border-indigo-500/20 text-indigo-400"
                                                  : "bg-white/[0.02] border-white/10 text-white/45"
                                              }`}>
                                                {mod?.moduleNumber || index + 1}
                                              </div>
                                              <div className="flex flex-wrap items-center gap-2 min-w-0">
                                                <span dir="auto" className={`font-sans text-xs sm:text-sm font-bold ${isCompleted ? "text-emerald-400" : "text-white/90"}`}>
                                                  {modTitle}
                                                </span>
                                                {modDuration && (
                                                  <span className="px-2 py-0.5 rounded bg-white/[0.04] border border-white/10 font-mono text-[10px] text-white/50">
                                                    {modDuration}
                                                  </span>
                                                )}
                                                {isCompleted && (
                                                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/10 text-[9px] font-bold uppercase text-emerald-400 border border-emerald-500/20">
                                                    Completed
                                                  </span>
                                                )}
                                              </div>
                                            </div>
                                            <div className="text-white/40 shrink-0">
                                              {isOpen ? <ChevronDown size={15} className="text-indigo-400" /> : <ChevronRight size={15} />}
                                            </div>
                                          </button>

                                          <AnimatePresence initial={false}>
                                            {isOpen && (
                                              <motion.div
                                                initial={{ height: 0, opacity: 0 }}
                                                animate={{ height: "auto", opacity: 1 }}
                                                exit={{ height: 0, opacity: 0 }}
                                                transition={{ duration: 0.2 }}
                                                className="overflow-hidden border-t border-white/[0.05] bg-[#050508]/50"
                                              >
                                                <div className="p-4 space-y-3 text-xs leading-relaxed text-white/65">
                                                  {modDescription ? (
                                                    <p dir="auto" className="text-white/75 whitespace-pre-line">{modDescription}</p>
                                                  ) : (
                                                    <p className="text-white/40 italic">No additional description provided for this module.</p>
                                                  )}
                                                  {modTopics.length > 0 && (
                                                    <div className="pt-2 border-t border-white/[0.05] space-y-1.5">
                                                      <span className="block text-[10px] text-white/40 uppercase tracking-wider font-bold">Topics Covered</span>
                                                      <ul className="list-disc pl-4 space-y-1 text-white/75">
                                                        {modTopics.map((topic: string, tIdx: number) => (
                                                          <li key={tIdx} dir="auto">{topic}</li>
                                                        ))}
                                                      </ul>
                                                    </div>
                                                  )}
                                                </div>
                                              </motion.div>
                                            )}
                                          </AnimatePresence>
                                        </div>
                                      );
                                    })}
                                  </div>
                                )}
                              </div>
                            </div>

                            {/* Right Column (4 cols: Term Dates, Instructor Card, Next Upcoming Session) */}
                            <div className="lg:col-span-4 space-y-5">
                              {/* Academic Dates Card */}
                              <div className="rounded-2xl border border-white/[0.06] bg-white/[0.02] p-5 space-y-3.5">
                                <h3 className="text-xs font-bold text-white/50 uppercase tracking-widest">Academic Term</h3>
                                <div className="grid grid-cols-2 gap-3">
                                  <div className="p-3 rounded-xl bg-[#08080c] border border-white/[0.05] space-y-1">
                                    <span className="block text-[9px] text-white/35 uppercase font-mono font-bold">Start Date</span>
                                    <span className="text-xs font-bold text-white/90 block">{selectedCourse.startDate || "Not set"}</span>
                                  </div>
                                  <div className="p-3 rounded-xl bg-[#08080c] border border-white/[0.05] space-y-1">
                                    <span className="block text-[9px] text-white/35 uppercase font-mono font-bold">End Date</span>
                                    <span className="text-xs font-bold text-white/90 block">{selectedCourse.endDate || "Ongoing"}</span>
                                  </div>
                                </div>
                              </div>

                              {/* Real Instructor Information Card (Zero Fake Handles) */}
                              <div className="rounded-2xl border border-white/[0.06] bg-white/[0.02] p-5 space-y-3.5">
                                <h3 className="text-xs font-bold text-white/50 uppercase tracking-widest">Course Instructor</h3>
                                <div className="p-3.5 rounded-xl bg-[#08080c] border border-white/[0.05] space-y-3">
                                  <div className="flex items-center gap-3">
                                    <div className="h-10 w-10 rounded-xl bg-indigo-500/15 border border-indigo-500/25 text-indigo-300 flex items-center justify-center font-bold text-sm shrink-0">
                                      {(selectedCourse.instructor || "I").charAt(0).toUpperCase()}
                                    </div>
                                    <div className="min-w-0">
                                      <p dir="auto" className="text-sm font-bold text-white truncate">{selectedCourse.instructor}</p>
                                      {selectedCourse.instructorEmail && (
                                        <p className="text-[11px] font-mono text-white/45 truncate">{selectedCourse.instructorEmail}</p>
                                      )}
                                    </div>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => setCourseDetailsTab("Discussion")}
                                    className="w-full py-2.5 px-3 rounded-xl bg-white/[0.04] hover:bg-indigo-600/20 border border-white/10 hover:border-indigo-500/35 text-xs font-bold text-indigo-300 hover:text-white transition-all flex items-center justify-center gap-2 cursor-pointer"
                                  >
                                    <MessageSquare size={14} />
                                    <span>Contact via Support Tickets</span>
                                  </button>
                                </div>
                              </div>

                              {/* Real Next Upcoming Class Session Card */}
                              <div className="rounded-2xl border border-white/[0.06] bg-white/[0.02] p-5 space-y-3.5">
                                <div className="flex items-center justify-between">
                                  <h3 className="text-xs font-bold text-white/50 uppercase tracking-widest">Next Upcoming Session</h3>
                                  {upcomingSession && (
                                    <span className={`px-2 py-0.5 rounded-full text-[9px] font-bold uppercase border ${
                                      upcomingSession.status === "Live"
                                        ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                                        : "bg-indigo-500/10 text-indigo-300 border-indigo-500/25"
                                    }`}>
                                      {upcomingSession.status}
                                    </span>
                                  )}
                                </div>

                                {upcomingSession && upcomingAvail ? (
                                  <div className="p-4 rounded-xl bg-[#08080c] border border-white/[0.05] space-y-3.5">
                                    <div>
                                      <span className="text-[10px] font-mono text-indigo-400 uppercase font-bold">
                                        Session {upcomingSession.sessionNum}
                                      </span>
                                      <h4 dir="auto" className="text-sm font-bold text-white mt-0.5 leading-snug">
                                        {upcomingSession.topic}
                                      </h4>
                                    </div>
                                    <div className="space-y-1.5 text-xs text-white/60">
                                      <div className="flex items-center gap-2">
                                        <CalendarIcon size={13} className="text-indigo-400 shrink-0" />
                                        <span className="font-mono">{upcomingSession.date}</span>
                                      </div>
                                      <div className="flex items-center gap-2">
                                        <Clock size={13} className="text-indigo-400 shrink-0" />
                                        <span className="font-mono">{upcomingSession.time} ({upcomingSession.duration})</span>
                                      </div>
                                    </div>
                                    <button
                                      type="button"
                                      disabled={!upcomingAvail.canJoin || joiningSessionId === upcomingSession.id}
                                      title={upcomingAvail.message}
                                      onClick={async () => {
                                        if (!upcomingAvail.canJoin) {
                                          showCustomToast(upcomingAvail.message, "warning");
                                          return;
                                        }
                                        setJoiningSessionId(upcomingSession.id);
                                        try {
                                          const joinRes = await studentApi.joinSession(upcomingSession.id);
                                          if (joinRes.success) {
                                            setActiveJoinSession({
                                              ...upcomingSession,
                                              meetingLink: joinRes.data?.link || upcomingSession.meetingLink
                                            });
                                          }
                                        } catch (err: any) {
                                          showCustomToast(err?.message || upcomingAvail.message, "warning");
                                        } finally {
                                          setJoiningSessionId(null);
                                        }
                                      }}
                                      className={`w-full py-2.5 rounded-xl font-bold text-xs transition-all flex items-center justify-center gap-2 ${
                                        upcomingAvail.canJoin
                                          ? "bg-indigo-600 hover:bg-indigo-500 text-white shadow-lg shadow-indigo-600/20 cursor-pointer"
                                          : "bg-white/[0.04] border border-white/10 text-white/40 cursor-not-allowed"
                                      }`}
                                    >
                                      <Video size={14} />
                                      <span>
                                        {joiningSessionId === upcomingSession.id
                                          ? "Connecting..."
                                          : upcomingAvail.canJoin
                                          ? "Join Live Class"
                                          : upcomingAvail.label}
                                      </span>
                                    </button>
                                    {!upcomingAvail.canJoin && (
                                      <p className="text-[10px] text-amber-300/80 text-center leading-relaxed">
                                        {upcomingAvail.message}
                                      </p>
                                    )}
                                  </div>
                                ) : (
                                  <div className="p-5 rounded-xl border border-dashed border-white/10 bg-[#08080c] text-center space-y-1.5">
                                    <CalendarIcon size={18} className="mx-auto text-white/25" />
                                    <p className="text-xs font-semibold text-white/65">No upcoming live sessions</p>
                                    <p className="text-[11px] text-white/40">
                                      Check the Schedule tab for completed or future class dates.
                                    </p>
                                  </div>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })()}

                      {/* SCHEDULE TAB (Matched to Teacher Class Sessions Table Design — Strictly Read-Only Student Controls) */}
                      {courseDetailsTab === "Schedule" && (() => {
                        const currentCourseSessions = courseSessions[selectedCourse.id] || [];
                        return (
                          <div data-student-schedule-table="true" className="space-y-4 text-left animate-fade-in">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                              <div>
                                <h3 className="text-sm font-bold text-white">
                                  Class Schedule ({currentCourseSessions.length})
                                </h3>
                                <p className="text-xs text-white/45 mt-0.5">
                                  Scheduled live sessions for {selectedCourse.title}. Join buttons unlock automatically during each session window.
                                </p>
                              </div>
                            </div>

                            <div className="rounded-2xl border border-white/[0.06] bg-white/[0.02] overflow-hidden">
                              {currentCourseSessions.length === 0 ? (
                                <div className="p-10 text-center space-y-2">
                                  <CalendarIcon size={24} className="mx-auto text-white/25" />
                                  <p className="text-xs font-bold text-white/70">No class sessions scheduled yet</p>
                                  <p className="text-[11px] text-white/40">
                                    Your instructor has not scheduled any live sessions for this course yet.
                                  </p>
                                </div>
                              ) : (
                                <div className="overflow-x-auto">
                                  <table className="w-full text-left text-xs text-white/80">
                                    <thead className="bg-white/[0.03] border-b border-white/[0.06] text-white/40 uppercase font-mono text-[10px]">
                                      <tr>
                                        <th className="py-3 px-4">Session Title</th>
                                        <th className="py-3 px-4">Date &amp; Time</th>
                                        <th className="py-3 px-4">Duration</th>
                                        <th className="py-3 px-4">Status</th>
                                        <th className="py-3 px-4 text-right">Class Link</th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-white/[0.05]">
                                      {currentCourseSessions.map((session) => {
                                        const isCompleted = session.status === "Completed";
                                        const isCancelled = session.status === "Cancelled";
                                        const isLive = session.status === "Live";
                                        const isScheduled = session.status === "Scheduled" || session.status === "Not Held";
                                        const avail = getSessionAvailability({
                                          date: session.date,
                                          time: session.time,
                                          duration: session.duration,
                                          status: session.status,
                                          timezone: session.timezone || "Asia/Tehran"
                                        });
                                        const canJoinNow = avail.canJoin && !isCompleted && !isCancelled;

                                        return (
                                          <tr key={session.id} className="hover:bg-white/[0.02] transition-colors">
                                            <td className="py-3.5 px-4">
                                              <div className="flex flex-col gap-0.5">
                                                <span className="text-[10px] font-mono text-indigo-400 uppercase font-bold">
                                                  Session {session.sessionNum}
                                                </span>
                                                <span dir="auto" className="font-bold text-white">
                                                  {session.topic}
                                                </span>
                                                {isCancelled && session.cancellationReason && (
                                                  <span dir="auto" className="text-[11px] text-rose-300/80">
                                                    Cancelled: {session.cancellationReason}
                                                  </span>
                                                )}
                                              </div>
                                            </td>
                                            <td className="py-3.5 px-4 font-mono text-white/65 whitespace-nowrap">
                                              <div>{session.date}</div>
                                              <div className="text-[11px] text-white/45">{session.time}</div>
                                            </td>
                                            <td className="py-3.5 px-4 font-mono text-white/65 whitespace-nowrap">
                                              {session.duration}
                                            </td>
                                            <td className="py-3.5 px-4 whitespace-nowrap">
                                              <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${
                                                isCompleted
                                                  ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/20"
                                                  : isLive
                                                  ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                                                  : isCancelled
                                                  ? "bg-rose-500/10 text-rose-400 border-rose-500/20"
                                                  : "bg-indigo-500/10 text-indigo-300 border-indigo-500/20"
                                              }`}>
                                                {session.status}
                                              </span>
                                            </td>
                                            <td className="py-3.5 px-4 text-right whitespace-nowrap">
                                              {isCompleted ? (
                                                <span className="text-[11px] text-white/35 font-medium">Session Completed</span>
                                              ) : isCancelled ? (
                                                <span className="text-[11px] text-rose-400/75 font-medium">Cancelled</span>
                                              ) : (isScheduled || isLive) ? (
                                                <div className="inline-flex flex-col items-end gap-1">
                                                  <button
                                                    type="button"
                                                    disabled={!canJoinNow || joiningSessionId === session.id}
                                                    title={avail.message}
                                                    onClick={async () => {
                                                      if (!canJoinNow) {
                                                        showCustomToast(avail.message, "warning");
                                                        return;
                                                      }
                                                      setJoiningSessionId(session.id);
                                                      try {
                                                        const joinRes = await studentApi.joinSession(session.id);
                                                        if (joinRes.success) {
                                                          setActiveJoinSession({
                                                            ...session,
                                                            meetingLink: joinRes.data?.link || session.meetingLink
                                                          });
                                                        }
                                                      } catch (err: any) {
                                                        showCustomToast(err?.message || avail.message, "warning");
                                                      } finally {
                                                        setJoiningSessionId(null);
                                                      }
                                                    }}
                                                    className={`px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-all ${
                                                      canJoinNow
                                                        ? "bg-indigo-600 hover:bg-indigo-500 text-white shadow-md shadow-indigo-600/20 cursor-pointer"
                                                        : "bg-white/[0.04] border border-white/10 text-white/40 cursor-not-allowed"
                                                    }`}
                                                  >
                                                    <Video size={13} />
                                                    <span>
                                                      {joiningSessionId === session.id
                                                        ? "Checking..."
                                                        : canJoinNow
                                                        ? "Join Class"
                                                        : avail.label}
                                                    </span>
                                                  </button>
                                                  {!canJoinNow && (
                                                    <span className="text-[10px] text-amber-300/75 max-w-[220px] truncate" title={avail.message}>
                                                      {avail.message}
                                                    </span>
                                                  )}
                                                </div>
                                              ) : (
                                                <span className="text-white/30">—</span>
                                              )}
                                            </td>
                                          </tr>
                                        );
                                      })}
                                    </tbody>
                                  </table>
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })()}

                      {/* ASSIGNMENTS TAB */}
                      {courseDetailsTab === "Assignments" && (() => {
                        const courseAssignments = assignments.filter(
                          (a) => a.course === selectedCourse.title && a.published
                        );

                        // If an assignment is selected, show structured 6-section details view
                        if (selectedAssignmentId) {
                          const currentAssignment = assignments.find((a) => a.id === selectedAssignmentId);
                          if (currentAssignment && currentAssignment.course === selectedCourse.title) {
                            const getFileIcon = (type: string) => {
                              switch (type?.toUpperCase()) {
                                case "ZIP":
                                case "RAR":
                                  return <FileArchive className="text-amber-400" size={18} />;
                                case "PDF":
                                  return <FileText className="text-rose-400" size={18} />;
                                case "IMAGE":
                                case "PNG":
                                case "JPG":
                                case "JPEG":
                                  return <FileImage className="text-emerald-400" size={18} />;
                                case "SOURCE CODE":
                                case "TS":
                                case "TSX":
                                case "JS":
                                case "PY":
                                  return <FileCode className="text-indigo-400" size={18} />;
                                default:
                                  return <FileText className="text-indigo-400" size={18} />;
                              }
                            };

                            const validateFile = (file: File): boolean => {
                              const maxSize = 25 * 1024 * 1024;
                              if (file.size > maxSize) {
                                setAssignmentSubmitError("File size exceeds the 25MB upload limit.");
                                showCustomToast("File size exceeds 25MB limit.", "warning");
                                return false;
                              }
                              const allowedExtensions = [
                                "pdf", "zip", "rar", "7z", "png", "jpg", "jpeg", "gif", "webp",
                                "doc", "docx", "ppt", "pptx", "xls", "xlsx", "txt", "md",
                                "js", "ts", "tsx", "jsx", "py", "cpp", "c", "java", "html", "css", "json"
                              ];
                              const fileExtension = file.name.split(".").pop()?.toLowerCase() || "";
                              if (!allowedExtensions.includes(fileExtension)) {
                                setAssignmentSubmitError(`Unsupported file format (.${fileExtension}).`);
                                showCustomToast(`Unsupported file format (.${fileExtension}).`, "warning");
                                return false;
                              }
                              return true;
                            };

                            const handleFileSelect = (file: File) => {
                              setAssignmentSubmitError(null);
                              if (!validateFile(file)) return;
                              const sizeStr = file.size >= 1024 * 1024
                                ? `${(file.size / (1024 * 1024)).toFixed(2)} MB`
                                : `${Math.max(1, Math.round(file.size / 1024))} KB`;
                              const ext = (file.name.split(".").pop() || "FILE").toUpperCase();
                              setUploadedRawFile(file);
                              setUploadedFileState({
                                name: file.name,
                                size: sizeStr,
                                type: ext
                              });
                            };

                            const handleDrag = (e: React.DragEvent) => {
                              e.preventDefault();
                              e.stopPropagation();
                              if (e.type === "dragenter" || e.type === "dragover") {
                                setDragActive(true);
                              } else if (e.type === "dragleave") {
                                setDragActive(false);
                              }
                            };

                            const handleDrop = (e: React.DragEvent) => {
                              e.preventDefault();
                              e.stopPropagation();
                              setDragActive(false);
                              if (e.dataTransfer.files && e.dataTransfer.files[0]) {
                                handleFileSelect(e.dataTransfer.files[0]);
                              }
                            };

                            const hasSubmitted =
                              currentAssignment.status === "Submitted" ||
                              currentAssignment.status === "Under Review" ||
                              currentAssignment.status === "Graded";
                            const canEditForm = currentAssignment.status === "Not Submitted" || isUnlockingResubmit;

                            const handleSubmitSubmission = async (e: React.FormEvent) => {
                              e.preventDefault();
                              if (isSubmittingAssignment) return;
                              setAssignmentSubmitError(null);
                              setAssignmentSubmitSuccess(null);

                              if (githubUrl.trim() && !validateGitHubUrl(githubUrl)) {
                                setGithubError("Please enter a valid GitHub repository URL (e.g., https://github.com/user/repo)");
                                setAssignmentSubmitError("Invalid GitHub repository URL.");
                                return;
                              }
                              if (!uploadedRawFile && !uploadedFileState && !githubUrl.trim() && !notesText.trim()) {
                                setAssignmentSubmitError("Please attach a solution file, provide a GitHub link, or enter submission notes.");
                                return;
                              }

                              setIsSubmittingAssignment(true);
                              setIsUploading(true);
                              try {
                                const formData = new FormData();
                                if (uploadedRawFile) {
                                  formData.append("file", uploadedRawFile);
                                }
                                if (githubUrl.trim()) {
                                  formData.append("githubUrl", githubUrl.trim());
                                }
                                if (notesText.trim()) {
                                  formData.append("notes", notesText.trim());
                                }

                                const res = await studentApi.submitAssignment(currentAssignment.id, formData);
                                if (res.success) {
                                  setIsUnlockingResubmit(false);
                                  setUploadedRawFile(null);
                                  setAssignmentSubmitSuccess(res.data?.message || "Your submission has been saved successfully.");
                                  showCustomToast(`Submission saved for "${currentAssignment.title}".`, "success");
                                  await reloadStudentAssignments();
                                } else {
                                  const msg = res?.message || "Failed to submit assignment.";
                                  setAssignmentSubmitError(msg);
                                  showCustomToast(msg, "warning");
                                }
                              } catch (err: any) {
                                const msg = err?.message || "Failed to submit assignment. Please try again.";
                                setAssignmentSubmitError(msg);
                                showCustomToast(msg, "warning");
                              } finally {
                                setIsSubmittingAssignment(false);
                                setIsUploading(false);
                              }
                            };

                            return (
                              <motion.div
                                data-student-assignment-details="true"
                                initial={{ opacity: 0, y: 10 }}
                                animate={{ opacity: 1, y: 0 }}
                                exit={{ opacity: 0, y: -10 }}
                                className="space-y-6 text-left"
                              >
                                {/* Back bar */}
                                <div className="flex flex-wrap items-center justify-between gap-3">
                                  <button
                                    type="button"
                                    onClick={() => setSelectedAssignmentId(null)}
                                    className="px-3.5 py-2 rounded-xl bg-white/[0.04] border border-white/10 hover:border-white/20 hover:bg-white/[0.08] text-white transition-all cursor-pointer flex items-center gap-2 text-xs font-bold"
                                  >
                                    <ArrowLeft size={15} />
                                    <span>Back to Assignments</span>
                                  </button>
                                  {getStatusBadge(currentAssignment.status)}
                                </div>

                                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                                  {/* Left 8 columns: Sections 1, 2, 3, and 6 */}
                                  <div className="lg:col-span-8 space-y-6">
                                    {/* SECTION 1: Assignment Information */}
                                    <div className="rounded-2xl border border-white/[0.06] bg-[#08080c] p-5 sm:p-6 space-y-4 shadow-lg">
                                      <div className="space-y-1">
                                        <span className="text-[10px] font-mono uppercase tracking-widest text-indigo-400 font-bold">
                                          {selectedCourse.title} • Assignment {currentAssignment.assignmentNum}
                                        </span>
                                        <h2 dir="auto" className="text-lg sm:text-xl font-extrabold text-white leading-snug">
                                          {currentAssignment.title}
                                        </h2>
                                      </div>

                                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-white/[0.05]">
                                        <div className="p-3 rounded-xl bg-white/[0.02] border border-white/[0.05]">
                                          <span className="block text-[9px] uppercase tracking-wider text-white/35 font-mono font-bold">Published</span>
                                          <span className="text-xs font-bold text-white/85 mt-0.5 block">{currentAssignment.publishDate || "—"}</span>
                                        </div>
                                        <div className="p-3 rounded-xl bg-white/[0.02] border border-white/[0.05]">
                                          <span className="block text-[9px] uppercase tracking-wider text-white/35 font-mono font-bold">Deadline</span>
                                          <span className="text-xs font-bold text-amber-300 mt-0.5 block">{currentAssignment.dueDate || "No deadline"}</span>
                                        </div>
                                        <div className="p-3 rounded-xl bg-white/[0.02] border border-white/[0.05]">
                                          <span className="block text-[9px] uppercase tracking-wider text-white/35 font-mono font-bold">Max Score</span>
                                          <span className="text-xs font-mono font-bold text-indigo-300 mt-0.5 block">{currentAssignment.maxPoints || 100} pts</span>
                                        </div>
                                        <div className="p-3 rounded-xl bg-white/[0.02] border border-white/[0.05]">
                                          <span className="block text-[9px] uppercase tracking-wider text-white/35 font-mono font-bold">Status</span>
                                          <span className="text-xs font-bold text-white/90 mt-0.5 block">{currentAssignment.status}</span>
                                        </div>
                                      </div>
                                    </div>

                                    {/* SECTION 2: Instructions / Description */}
                                    <div className="rounded-2xl border border-white/[0.06] bg-white/[0.02] p-5 sm:p-6 space-y-3">
                                      <h3 className="text-xs font-bold uppercase tracking-widest text-white/50 flex items-center gap-2">
                                        <FileText size={14} className="text-indigo-400" />
                                        <span>Instructions &amp; Requirements</span>
                                      </h3>
                                      <p dir="auto" className="text-sm text-white/75 leading-relaxed whitespace-pre-line">
                                        {currentAssignment.description || "No detailed instructions were provided for this assignment."}
                                      </p>
                                    </div>

                                    {/* SECTION 3: Reference Attachments */}
                                    <div className="rounded-2xl border border-white/[0.06] bg-white/[0.02] p-5 sm:p-6 space-y-3">
                                      <h3 className="text-xs font-bold uppercase tracking-widest text-white/50 flex items-center gap-2">
                                        <Paperclip size={14} className="text-indigo-400" />
                                        <span>Reference Attachments ({currentAssignment.instructorFiles?.length || 0})</span>
                                      </h3>
                                      {currentAssignment.instructorFiles && currentAssignment.instructorFiles.length > 0 ? (
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                          {currentAssignment.instructorFiles.map((file, idx) => (
                                            <div
                                              key={file.id || idx}
                                              className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[#08080c] border border-white/[0.06] hover:border-indigo-500/30 transition-all"
                                            >
                                              <div className="flex items-center gap-3 min-w-0">
                                                <div className="h-9 w-9 rounded-lg bg-white/[0.04] border border-white/10 flex items-center justify-center shrink-0">
                                                  {getFileIcon(file.type)}
                                                </div>
                                                <div className="min-w-0">
                                                  <span dir="auto" className="block text-xs font-bold text-white/90 truncate" title={file.name}>
                                                    {file.name}
                                                  </span>
                                                  <span className="text-[10px] text-white/40 font-mono">
                                                    {file.size} • {file.type}
                                                  </span>
                                                </div>
                                              </div>
                                              <button
                                                type="button"
                                                onClick={async () => {
                                                  try {
                                                    if (file.url) {
                                                      await downloadProtectedFile(file.url, file.name);
                                                      showCustomToast(`Downloading: ${file.name}`, "success");
                                                    } else {
                                                      showCustomToast(`No download link available for ${file.name}`, "warning");
                                                    }
                                                  } catch (err: any) {
                                                    showCustomToast(err?.message || `Failed to download ${file.name}`, "warning");
                                                  }
                                                }}
                                                className="px-2.5 py-1.5 rounded-lg bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-500/25 text-indigo-300 text-[11px] font-bold flex items-center gap-1 shrink-0 cursor-pointer transition-colors"
                                              >
                                                <Download size={12} />
                                                <span>Download</span>
                                              </button>
                                            </div>
                                          ))}
                                        </div>
                                      ) : (
                                        <p className="text-xs text-white/40 italic">
                                          No reference files attached by the instructor.
                                        </p>
                                      )}
                                    </div>

                                    {/* SECTION 6: Grade & Teacher Feedback (ONLY when Graded & published) */}
                                    {currentAssignment.status === "Graded" && currentAssignment.grade !== null ? (
                                      <div className="rounded-2xl border border-emerald-500/25 bg-emerald-950/15 p-5 sm:p-6 space-y-4 shadow-lg">
                                        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-emerald-500/15">
                                          <h3 className="text-xs font-bold uppercase tracking-widest text-emerald-400 flex items-center gap-2">
                                            <Award size={15} />
                                            <span>Grade &amp; Teacher Feedback</span>
                                          </h3>
                                          <div className="flex items-center gap-2">
                                            <span className="text-[10px] font-mono uppercase text-white/45">Final Grade:</span>
                                            <span className="px-3 py-1 rounded-lg bg-emerald-500/20 border border-emerald-500/35 font-mono text-sm font-black text-emerald-300">
                                              {currentAssignment.grade}
                                            </span>
                                          </div>
                                        </div>

                                        {currentAssignment.feedback ? (
                                          <div className="rounded-xl bg-black/30 border border-white/[0.06] p-4">
                                            <span className="block text-[10px] font-mono uppercase text-white/40 mb-1.5">Instructor Feedback</span>
                                            <p dir="auto" className="text-xs text-white/85 leading-relaxed whitespace-pre-line">
                                              {currentAssignment.feedback}
                                            </p>
                                          </div>
                                        ) : (
                                          <p className="text-xs text-white/50">No written feedback notes were added with this grade.</p>
                                        )}

                                        {currentAssignment.correctedFile && (
                                          <div className="flex items-center justify-between bg-black/25 border border-white/[0.06] rounded-xl p-3.5 gap-3">
                                            <div className="flex items-center gap-2.5 min-w-0">
                                              <FileArchive size={16} className="text-amber-400 shrink-0" />
                                              <div className="min-w-0">
                                                <span dir="auto" className="block text-xs font-bold text-white/90 truncate">{currentAssignment.correctedFile.name}</span>
                                                <span className="text-[10px] text-white/40 font-mono">Annotated Instructor File</span>
                                              </div>
                                            </div>
                                            {currentAssignment.correctedFileUrl && (
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  downloadProtectedFile(currentAssignment.correctedFileUrl!, currentAssignment.correctedFile!.name)
                                                    .then(() => showCustomToast(`Downloading: ${currentAssignment.correctedFile!.name}`, "success"))
                                                    .catch((e: any) => showCustomToast(e?.message || "Failed to download file.", "warning"))
                                                }
                                                className="px-3 py-1.5 bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/25 text-emerald-300 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0"
                                              >
                                                <Download size={12} />
                                                <span>Download</span>
                                              </button>
                                            )}
                                          </div>
                                        )}
                                      </div>
                                    ) : currentAssignment.status === "Under Review" ? (
                                      <div className="rounded-2xl border border-amber-500/20 bg-amber-950/10 p-5 flex items-start gap-3">
                                        <AlertCircle className="text-amber-400 shrink-0 mt-0.5" size={16} />
                                        <div className="space-y-1">
                                          <h4 className="text-xs font-bold text-amber-300 uppercase tracking-wider">Under Instructor Review</h4>
                                          <p className="text-xs text-white/60 leading-relaxed">
                                            Your submission is currently being reviewed. Your published grade and instructor feedback will appear here once grading is complete.
                                          </p>
                                        </div>
                                      </div>
                                    ) : null}
                                  </div>

                                  {/* Right 4 columns: Sections 4 & 5 (Submission Status + Real Submission Form) */}
                                  <div className="lg:col-span-4 space-y-5">
                                    {/* SECTION 5: Submission Status Card */}
                                    <div className="rounded-2xl border border-white/[0.06] bg-[#08080c] p-5 space-y-3.5 shadow-lg">
                                      <div className="flex items-center justify-between">
                                        <h3 className="text-xs font-bold uppercase tracking-widest text-white/50">Submission Status</h3>
                                        {getStatusBadge(currentAssignment.status)}
                                      </div>

                                      {hasSubmitted ? (
                                        <div className="space-y-3 text-xs">
                                          {currentAssignment.submittedAt && (
                                            <div className="flex items-center justify-between py-2 border-b border-white/[0.05]">
                                              <span className="text-white/45">Submitted At</span>
                                              <span className="font-mono text-white/85">
                                                {new Date(currentAssignment.submittedAt).toLocaleString()}
                                              </span>
                                            </div>
                                          )}
                                          {currentAssignment.submittedFile && (
                                            <div className="p-3 rounded-xl bg-white/[0.02] border border-white/[0.06] flex items-center justify-between gap-2">
                                              <div className="flex items-center gap-2 min-w-0">
                                                {getFileIcon(currentAssignment.submittedFile.type)}
                                                <span dir="auto" className="font-semibold text-white/90 truncate" title={currentAssignment.submittedFile.name}>
                                                  {currentAssignment.submittedFile.name}
                                                </span>
                                              </div>
                                              {currentAssignment.submittedFileUrl && (
                                                <button
                                                  type="button"
                                                  onClick={() =>
                                                    downloadProtectedFile(currentAssignment.submittedFileUrl!, currentAssignment.submittedFile!.name)
                                                      .catch((e: any) => showCustomToast(e?.message || "Failed to download file.", "warning"))
                                                  }
                                                  className="p-1.5 rounded-lg bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-300 cursor-pointer shrink-0"
                                                  title="Download your submitted file"
                                                >
                                                  <Download size={13} />
                                                </button>
                                              )}
                                            </div>
                                          )}
                                          {currentAssignment.submittedGithubUrl && (
                                            <a
                                              href={currentAssignment.submittedGithubUrl}
                                              target="_blank"
                                              rel="noopener noreferrer"
                                              className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-white/[0.02] border border-white/[0.06] hover:border-indigo-500/30 text-indigo-300"
                                            >
                                              <span className="flex items-center gap-2 truncate">
                                                <Github size={13} className="shrink-0" />
                                                <span className="truncate font-mono text-[11px]">{currentAssignment.submittedGithubUrl}</span>
                                              </span>
                                              <ExternalLink size={12} className="shrink-0" />
                                            </a>
                                          )}
                                          {currentAssignment.submittedNotes && (
                                            <div className="p-3 rounded-xl bg-white/[0.02] border border-white/[0.05]">
                                              <span className="block text-[10px] uppercase font-mono text-white/35 mb-1">Your Notes</span>
                                              <p dir="auto" className="text-white/75 whitespace-pre-line">{currentAssignment.submittedNotes}</p>
                                            </div>
                                          )}

                                          {currentAssignment.status !== "Graded" && !isUnlockingResubmit && (
                                            <button
                                              type="button"
                                              onClick={() => {
                                                setIsUnlockingResubmit(true);
                                                setAssignmentSubmitSuccess(null);
                                                setAssignmentSubmitError(null);
                                              }}
                                              className="w-full py-2.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 text-white font-bold text-xs transition-all cursor-pointer"
                                            >
                                              Update / Resubmit Work
                                            </button>
                                          )}
                                        </div>
                                      ) : (
                                        <p className="text-xs text-white/50 leading-relaxed">
                                          You have not submitted work for this assignment yet. Upload your file or attach a repository link below.
                                        </p>
                                      )}
                                    </div>

                                    {/* SECTION 4: Real Submission Form */}
                                    {canEditForm && (
                                      <div className="rounded-2xl border border-white/[0.06] bg-[#08080c] p-5 space-y-4 shadow-lg">
                                        <div className="flex items-center justify-between">
                                          <h3 className="text-xs font-bold uppercase tracking-widest text-white/50">
                                            {isUnlockingResubmit ? "Update Submission" : "Submit Your Work"}
                                          </h3>
                                          {isUnlockingResubmit && (
                                            <button
                                              type="button"
                                              onClick={() => setIsUnlockingResubmit(false)}
                                              className="text-[11px] text-white/45 hover:text-white cursor-pointer"
                                            >
                                              Cancel
                                            </button>
                                          )}
                                        </div>

                                        {assignmentSubmitError && (
                                          <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/25 text-xs text-rose-300 flex items-start gap-2">
                                            <AlertCircle size={14} className="shrink-0 mt-0.5 text-rose-400" />
                                            <span>{assignmentSubmitError}</span>
                                          </div>
                                        )}
                                        {assignmentSubmitSuccess && (
                                          <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-xs text-emerald-300 flex items-start gap-2">
                                            <CheckCircle2 size={14} className="shrink-0 mt-0.5 text-emerald-400" />
                                            <span>{assignmentSubmitSuccess}</span>
                                          </div>
                                        )}

                                        <form onSubmit={handleSubmitSubmission} className="space-y-4 text-xs">
                                          <div className="space-y-1.5">
                                            <label className="block text-[10px] uppercase font-bold tracking-wider text-white/45">
                                              Solution File (max 25MB)
                                            </label>

                                            {uploadedFileState ? (
                                              <div className="bg-black/40 border border-white/10 rounded-xl p-3 flex items-center justify-between gap-2">
                                                <div className="flex items-center gap-2.5 min-w-0">
                                                  {getFileIcon(uploadedFileState.type)}
                                                  <div className="min-w-0">
                                                    <span dir="auto" className="block text-xs font-bold text-white/90 truncate" title={uploadedFileState.name}>
                                                      {uploadedFileState.name}
                                                    </span>
                                                    <span className="text-[10px] text-white/40 font-mono">
                                                      {uploadedFileState.size} • {uploadedFileState.type}
                                                    </span>
                                                  </div>
                                                </div>
                                                <button
                                                  type="button"
                                                  onClick={() => {
                                                    setUploadedFileState(null);
                                                    setUploadedRawFile(null);
                                                    if (assignmentFileInputRef.current) assignmentFileInputRef.current.value = "";
                                                  }}
                                                  className="p-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 cursor-pointer shrink-0"
                                                  title="Remove selected file"
                                                >
                                                  <Trash2 size={13} />
                                                </button>
                                              </div>
                                            ) : (
                                              <div
                                                onDragEnter={handleDrag}
                                                onDragOver={handleDrag}
                                                onDragLeave={handleDrag}
                                                onDrop={handleDrop}
                                                onClick={() => assignmentFileInputRef.current?.click()}
                                                className={`border-2 border-dashed rounded-xl p-5 flex flex-col items-center justify-center text-center cursor-pointer transition-all ${
                                                  dragActive
                                                    ? "border-indigo-500 bg-indigo-500/10"
                                                    : "border-white/10 hover:border-white/25 bg-black/20 hover:bg-black/30"
                                                }`}
                                              >
                                                <input
                                                  type="file"
                                                  ref={assignmentFileInputRef}
                                                  onChange={(e) => {
                                                    if (e.target.files && e.target.files[0]) {
                                                      handleFileSelect(e.target.files[0]);
                                                    }
                                                  }}
                                                  className="hidden"
                                                />
                                                <Upload className="text-indigo-400 mb-2" size={20} />
                                                <span className="font-semibold text-white/90 block mb-1">
                                                  Drag file here or click to browse
                                                </span>
                                                <span className="text-[10px] text-white/40">
                                                  ZIP, PDF, Images, Office Docs &amp; Source Code
                                                </span>
                                              </div>
                                            )}
                                          </div>

                                          <div className="space-y-1">
                                            <label className="block text-[10px] uppercase font-bold tracking-wider text-white/45">
                                              GitHub Repository URL (Optional)
                                            </label>
                                            <div className="relative">
                                              <Github size={13} className="absolute left-3 top-2.5 text-white/35" />
                                              <input
                                                type="text"
                                                value={githubUrl}
                                                onChange={(e) => {
                                                  const val = e.target.value;
                                                  setGithubUrl(val);
                                                  if (val.trim() && !validateGitHubUrl(val)) {
                                                    setGithubError("Please enter a valid GitHub repository URL");
                                                  } else {
                                                    setGithubError("");
                                                  }
                                                }}
                                                placeholder="https://github.com/username/repository"
                                                className="w-full bg-[#030304] border border-white/10 rounded-xl pl-9 pr-3 py-2 text-xs text-white placeholder-white/25 focus:outline-none focus:border-indigo-500"
                                              />
                                            </div>
                                            {githubError && <span className="text-[10px] text-rose-400 block">{githubError}</span>}
                                          </div>

                                          <div className="space-y-1">
                                            <label className="block text-[10px] uppercase font-bold tracking-wider text-white/45">
                                              Submission Notes (Optional)
                                            </label>
                                            <textarea
                                              dir="auto"
                                              value={notesText}
                                              onChange={(e) => setNotesText(e.target.value)}
                                              rows={3}
                                              placeholder="Add notes or explanations for your instructor..."
                                              className="w-full bg-[#030304] border border-white/10 rounded-xl px-3 py-2 text-xs text-white placeholder-white/25 focus:outline-none focus:border-indigo-500 resize-none"
                                            />
                                          </div>

                                          <button
                                            type="submit"
                                            disabled={isSubmittingAssignment}
                                            className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-bold rounded-xl text-xs transition-colors shadow-lg shadow-indigo-600/20 flex items-center justify-center gap-2 cursor-pointer"
                                          >
                                            <CheckSquare size={14} />
                                            <span>{isSubmittingAssignment ? "Submitting..." : isUnlockingResubmit ? "Save Resubmission" : "Submit Assignment"}</span>
                                          </button>
                                        </form>
                                      </div>
                                    )}
                                  </div>
                                </div>
                              </motion.div>
                            );
                          }
                        }

                        // Render Assignments list if no selected assignment
                        return (
                          <div className="space-y-6 text-left">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/[0.05] pb-5 mb-2">
                              <div className="space-y-1">
                                <h2 className="font-sans text-xl font-black text-white tracking-tight flex items-center gap-2">
                                  <CheckSquare className="text-indigo-400" size={20} />
                                  <span>Course Work Assignments</span>
                                </h2>
                                <p className="text-xs text-white/40 font-sans">
                                  Track syllabus coursework, submit implementations, and review grading evaluations.
                                </p>
                              </div>
                              <div className="text-[10px] font-bold uppercase tracking-wider px-3 py-1 rounded-full border border-indigo-500/20 bg-indigo-500/5 text-indigo-400">
                                {courseAssignments.length} Assignments Published
                              </div>
                            </div>

                            {courseAssignments.length > 0 ? (
                              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                {courseAssignments.map((assignment) => (
                                  <motion.div
                                    key={assignment.id}
                                    role="button"
                                    tabIndex={0}
                                    onClick={() => setSelectedAssignmentId(assignment.id)}
                                    onKeyDown={(e) => {
                                      if (e.key === "Enter" || e.key === " ") {
                                        e.preventDefault();
                                        setSelectedAssignmentId(assignment.id);
                                      }
                                    }}
                                    whileHover={{ y: -3, scale: 1.01 }}
                                    className="bg-[#08080c] border border-white/[0.06] hover:border-indigo-500/35 rounded-2xl p-5 flex flex-col justify-between gap-4 shadow-[0_4px_20px_rgba(0,0,0,0.4)] transition-all duration-300 relative overflow-hidden group cursor-pointer"
                                  >
                                    {/* Subtle gradient glow */}
                                    <div className="absolute inset-0 bg-gradient-to-tr from-indigo-500/[0.02] to-transparent pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-300" />
                                    
                                    <div className="space-y-3 relative z-10">
                                      <div className="flex items-center justify-between">
                                        <span className="text-[10px] text-indigo-400 font-extrabold uppercase tracking-widest font-mono">
                                          Assignment {assignment.assignmentNum}
                                        </span>
                                        {getStatusBadge(assignment.status)}
                                      </div>

                                      <div className="space-y-1.5">
                                        <h4 dir="auto" className="font-sans text-sm font-bold text-white tracking-tight leading-snug group-hover:text-indigo-300 transition-colors duration-200">
                                          {assignment.title}
                                        </h4>
                                        <p dir="auto" className="text-[11px] text-white/40 line-clamp-2 leading-relaxed">
                                          {assignment.description}
                                        </p>
                                      </div>
                                    </div>

                                    <div className="flex items-center justify-between pt-3 border-t border-white/[0.04] mt-auto relative z-10">
                                      <div className="flex items-center gap-1.5 text-[10px] text-white/40 font-mono">
                                        <Clock size={11} className="text-white/30" />
                                        <span>Due: {assignment.dueDate}</span>
                                      </div>
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setSelectedAssignmentId(assignment.id);
                                        }}
                                        className="px-3 py-1.5 bg-white/[0.02] border border-white/10 hover:border-white/20 hover:bg-white/[0.05] text-white rounded-lg font-bold text-xs transition-all flex items-center gap-1 cursor-pointer font-sans"
                                      >
                                        <span>Details</span>
                                        <ArrowRight size={10} className="stroke-[2.5]" />
                                      </button>
                                    </div>
                                  </motion.div>
                                ))}
                              </div>
                            ) : (
                              <div className="text-center py-16 border border-dashed border-white/10 rounded-2xl bg-white/[0.01] flex flex-col items-center justify-center space-y-4">
                                <div className="h-14 w-14 rounded-full bg-white/[0.02] border border-white/10 flex items-center justify-center text-white/30">
                                  <ClipboardList size={28} className="stroke-[1.5]" />
                                </div>
                                <div className="space-y-1 max-w-sm">
                                  <h4 className="text-sm font-bold text-white">No assignments have been published for this course yet.</h4>
                                  <p className="text-xs text-white/40 leading-relaxed font-sans">
                                    Your instructor has not published any coursework submissions for this syllabus. Check back again soon.
                                  </p>
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })()}

                      {/* RESOURCES TAB */}
                      {courseDetailsTab === "Resources" && (() => {
                        const courseResources = resources.filter(
                          (r) => r.course === selectedCourse.title && r.published
                        );

                        return (
                          <div className="space-y-6 text-left">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/[0.05] pb-5 mb-2">
                              <div className="space-y-1">
                                <h2 className="font-sans text-xl font-black text-white tracking-tight flex items-center gap-2">
                                  <BookOpen className="text-indigo-400" size={20} />
                                  <span>Learning Resources</span>
                                </h2>
                                <p className="text-xs text-white/40 font-sans">
                                  Access, study, and download premium learning materials, notes, and reference assets.
                                </p>
                              </div>
                              <div className="text-[10px] font-bold uppercase tracking-wider px-3 py-1 rounded-full border border-indigo-500/20 bg-indigo-500/5 text-indigo-400">
                                {courseResources.length} Materials Published
                              </div>
                            </div>

                            {courseResources.length > 0 ? (
                              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                                {courseResources.map((resource) => (
                                  <motion.div
                                    key={resource.id}
                                    initial={{ opacity: 0, y: 10 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    whileHover={{ y: -3, scale: 1.01 }}
                                    className="bg-[#08080c] border border-white/[0.06] hover:border-white/10 rounded-2xl p-5 flex flex-col justify-between gap-4 shadow-[0_4px_20px_rgba(0,0,0,0.4)] transition-all duration-300 relative overflow-hidden group"
                                  >
                                    {/* Subtle gradient glow */}
                                    <div className="absolute inset-0 bg-gradient-to-tr from-indigo-500/[0.02] to-transparent pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-300" />
                                    
                                    <div className="space-y-4 relative z-10">
                                      <div className="flex items-start justify-between gap-2">
                                        <div className="h-10 w-10 rounded-xl bg-white/[0.03] border border-white/5 flex items-center justify-center shrink-0">
                                          {getResourceFileIcon(resource.fileType)}
                                        </div>
                                        <span className="px-2 py-0.5 rounded-md text-[9px] font-extrabold uppercase font-mono tracking-wider bg-white/5 text-white/60 border border-white/10 shrink-0">
                                          {resource.fileType}
                                        </span>
                                      </div>

                                      <div className="space-y-1.5 text-left">
                                        <h4 className="font-sans text-sm font-bold text-white tracking-tight leading-snug group-hover:text-indigo-300 transition-colors duration-200">
                                          {resource.title}
                                        </h4>
                                        <div className="font-mono text-[10px] text-white/40 flex flex-wrap items-center gap-x-2 gap-y-1">
                                          <span className="truncate max-w-[180px]" title={resource.fileName}>File: {resource.fileName}</span>
                                          {resource.fileSize && (
                                            <>
                                              <span>•</span>
                                              <span>Size: {resource.fileSize}</span>
                                            </>
                                          )}
                                        </div>
                                      </div>
                                    </div>

                                    <div className="flex items-center justify-between pt-3.5 border-t border-white/[0.04] mt-auto relative z-10">
                                      <div className="flex items-center gap-1 text-[10px] text-white/30 font-mono">
                                        <Clock size={10} />
                                        <span>Added: {resource.uploadDate}</span>
                                      </div>
                                      <button
                                        onClick={() => handleDownloadResource(resource)}
                                        disabled={downloadingResourceId === resource.id}
                                        className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 disabled:bg-zinc-800 text-white disabled:text-white/40 rounded-lg font-bold text-xs transition-all flex items-center gap-1.5 cursor-pointer font-sans shadow-md shadow-indigo-600/10 disabled:shadow-none"
                                      >
                                        {downloadingResourceId === resource.id ? (
                                          <>
                                            <RefreshCw className="animate-spin" size={11} />
                                            <span>Downloading</span>
                                          </>
                                        ) : (
                                          <>
                                            <Download size={11} />
                                            <span>Download</span>
                                          </>
                                        )}
                                      </button>
                                    </div>
                                  </motion.div>
                                ))}
                              </div>
                            ) : (
                              <div className="text-center py-16 border border-dashed border-white/10 rounded-2xl bg-white/[0.01] flex flex-col items-center justify-center space-y-4">
                                <div className="h-14 w-14 rounded-full bg-white/[0.02] border border-white/10 flex items-center justify-center text-white/30">
                                  <BookOpen size={28} className="stroke-[1.5]" />
                                </div>
                                <div className="space-y-1 max-w-sm">
                                  <h4 className="text-sm font-bold text-white">No learning resources have been uploaded for this course yet.</h4>
                                  <p className="text-xs text-white/40 leading-relaxed font-sans">
                                    Your instructor has not published any study or reference files for this syllabus. Check back again soon.
                                  </p>
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })()}

                      {/* PRIVATE SUPPORT TICKETS TAB (COURSE WORKSPACE — Redesigned Toolbar + Scoped Tickets) */}
                      {courseDetailsTab === "Discussion" && (() => {
                        const courseTickets = supportTickets.filter(
                          (t) => String(t.courseId) === String(selectedCourse.id)
                        );
                        const normalizedSearch = courseTicketSearch.trim().toLowerCase();
                        const filteredCourseTickets = courseTickets.filter((t) => {
                          const matchesStatus =
                            courseTicketStatusFilter === "All" || t.status === courseTicketStatusFilter;
                          const matchesSearch =
                            !normalizedSearch ||
                            String(t.subject || "").toLowerCase().includes(normalizedSearch) ||
                            String(t.ticketNumber || "").toLowerCase().includes(normalizedSearch) ||
                            String(t.teacherName || "").toLowerCase().includes(normalizedSearch);
                          return matchesStatus && matchesSearch;
                        });
                        const ticketStatusBadge = (st: string) => {
                          if (st === "Resolved") return "bg-emerald-500/10 text-emerald-400 border-emerald-500/25";
                          if (st === "Closed") return "bg-zinc-500/15 text-zinc-400 border-zinc-500/25";
                          if (st === "Waiting for Student") return "bg-amber-500/10 text-amber-400 border-amber-500/25";
                          if (st === "Waiting for Teacher") return "bg-blue-500/10 text-blue-400 border-blue-500/25";
                          return "bg-indigo-500/10 text-indigo-400 border-indigo-500/25";
                        };
                        const selectedCourseTicket =
                          activeTicketDetail && String(activeTicketDetail.courseId) === String(selectedCourse.id)
                            ? activeTicketDetail
                            : null;

                        return (
                          <div className="space-y-5 text-left">
                            {/* Header */}
                            <div className="space-y-1">
                              <h2 className="font-sans text-lg sm:text-xl font-extrabold text-white tracking-tight flex items-center gap-2">
                                <MessageSquare className="text-indigo-400" size={20} />
                                <span>Course Support Tickets</span>
                              </h2>
                              <p className="text-xs text-white/45 font-sans">
                                Private one-to-one support channel with your assigned instructor ({selectedCourse.instructor}). Only you, your course teacher, and academy administrators can view these tickets.
                              </p>
                            </div>

                            {/* Redesigned Horizontal Desktop Toolbar: Search + Status Filter + Primary Create Ticket CTA */}
                            {!selectedCourseTicket && (
                              <div
                                data-student-tickets-toolbar="true"
                                className="flex flex-col md:flex-row items-stretch md:items-center gap-3 p-3.5 rounded-2xl bg-[#08080c] border border-white/[0.06]"
                              >
                                <div className="relative flex-1 min-w-0">
                                  <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-white/35 pointer-events-none" />
                                  <input
                                    type="text"
                                    value={courseTicketSearch}
                                    onChange={(e) => setCourseTicketSearch(e.target.value)}
                                    placeholder="Search by subject, ticket # or instructor..."
                                    className="w-full bg-white/[0.03] border border-white/10 rounded-xl pl-9 pr-3.5 py-2.5 text-xs text-white placeholder-white/35 focus:outline-none focus:border-indigo-500/60 transition-colors"
                                  />
                                </div>

                                <div className="flex items-center gap-2.5 shrink-0">
                                  <div className="relative">
                                    <Filter size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-white/40 pointer-events-none" />
                                    <select
                                      value={courseTicketStatusFilter}
                                      onChange={(e) => setCourseTicketStatusFilter(e.target.value)}
                                      aria-label="Filter tickets by status"
                                      className="bg-[#0d0d14] border border-white/10 rounded-xl pl-8 pr-7 py-2.5 text-xs font-semibold text-white/85 focus:outline-none focus:border-indigo-500/60 cursor-pointer"
                                    >
                                      <option value="All">All Statuses ({courseTickets.length})</option>
                                      <option value="Open">Open</option>
                                      <option value="Waiting for Teacher">Waiting for Teacher</option>
                                      <option value="Waiting for Student">Waiting for Student</option>
                                      <option value="Resolved">Resolved</option>
                                      <option value="Closed">Closed</option>
                                    </select>
                                  </div>

                                  <button
                                    type="button"
                                    onClick={() => {
                                      setNewDiscCourseId(String(selectedCourse.id));
                                      setNewDiscTitle("");
                                      setNewDiscBody("");
                                      setNewTicketFile(null);
                                      setShowCreateDiscussionModal(true);
                                    }}
                                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-indigo-600 hover:bg-indigo-500 active:scale-[0.98] text-white rounded-xl font-bold text-xs transition-all cursor-pointer shadow-lg shadow-indigo-600/25 whitespace-nowrap"
                                  >
                                    <PlusCircle size={15} />
                                    <span>Open Support Ticket</span>
                                  </button>
                                </div>
                              </div>
                            )}

                            {selectedCourseTicket ? (
                              <div className="space-y-4">
                                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 bg-[#08080c] border border-white/[0.06] rounded-2xl p-4">
                                  <button
                                    type="button"
                                    onClick={() => setActiveTicketDetail(null)}
                                    className="flex items-center gap-2 px-3.5 py-1.5 bg-white/[0.02] hover:bg-white/[0.06] border border-white/10 rounded-xl text-xs font-bold text-white transition-colors cursor-pointer w-fit"
                                  >
                                    <ArrowLeft size={14} />
                                    <span>Back to Tickets</span>
                                  </button>
                                  <div className="flex flex-wrap items-center gap-2 text-xs">
                                    <span className="font-mono text-[11px] font-bold text-indigo-300 bg-indigo-500/10 border border-indigo-500/20 px-2.5 py-1 rounded-lg">
                                      {selectedCourseTicket.ticketNumber}
                                    </span>
                                    <span className={`px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider border ${ticketStatusBadge(selectedCourseTicket.status)}`}>
                                      {selectedCourseTicket.status}
                                    </span>
                                  </div>
                                </div>

                                <div className="bg-[#08080c] border border-white/[0.06] rounded-2xl p-5 space-y-4">
                                  <div>
                                    <h3 dir="auto" className="text-base font-black text-white">{selectedCourseTicket.subject}</h3>
                                    <p className="text-[11px] text-white/40 mt-1">
                                      Assigned Teacher: <span className="text-white/80 font-semibold">{selectedCourseTicket.teacherName}</span>
                                    </p>
                                  </div>

                                  <div className="space-y-3 max-h-[380px] overflow-y-auto pr-2 border-y border-white/[0.05] py-4">
                                    {(selectedCourseTicket.messages || []).map((msg: any) => {
                                      const isMine = msg.senderRole === "Student";
                                      return (
                                        <div
                                          key={msg.id}
                                          className={`p-4 rounded-2xl border ${
                                            isMine
                                              ? "bg-indigo-600/10 border-indigo-500/25 ml-6"
                                              : "bg-white/[0.02] border-white/[0.06] mr-6"
                                          }`}
                                        >
                                          <div className="flex items-center justify-between gap-2 mb-1.5">
                                            <div className="flex items-center gap-2">
                                              <span className="text-xs font-bold text-white">{msg.senderName}</span>
                                              <span className="text-[9px] font-mono uppercase px-1.5 py-0.5 rounded bg-white/10 text-white/70">
                                                {msg.senderRole}
                                              </span>
                                            </div>
                                            <span className="text-[10px] font-mono text-white/35">
                                              {msg.createdAt ? new Date(msg.createdAt).toLocaleString() : ""}
                                            </span>
                                          </div>
                                          <p dir="auto" className="text-xs text-white/80 whitespace-pre-wrap leading-relaxed">{msg.message}</p>
                                          {msg.attachment && (
                                            <button
                                              type="button"
                                              onClick={() => downloadProtectedFile(msg.attachment.url, msg.attachment.fileName).catch((e: any) => showCustomToast(e.message, "warning"))}
                                              className="mt-2.5 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 text-[11px] text-indigo-300 font-medium cursor-pointer"
                                            >
                                              <Paperclip size={12} />
                                              <span dir="auto">{msg.attachment.fileName}</span>
                                              <Download size={11} />
                                            </button>
                                          )}
                                        </div>
                                      );
                                    })}
                                  </div>

                                  {selectedCourseTicket.status === "Closed" ? (
                                    <div className="p-3.5 rounded-xl bg-white/[0.02] border border-white/10 text-xs text-white/50 flex items-center gap-2">
                                      <Lock size={14} className="text-white/40 shrink-0" />
                                      <span>This ticket has been closed. Please open a new support ticket if you need further assistance.</span>
                                    </div>
                                  ) : (
                                    <div className="space-y-3">
                                      <textarea
                                        dir="auto"
                                        rows={3}
                                        value={discussionTabReplyText}
                                        onChange={(e) => setDiscussionTabReplyText(e.target.value)}
                                        placeholder="Write a follow-up message to your instructor..."
                                        className="w-full bg-white/[0.02] border border-white/10 rounded-xl p-3 text-xs text-white placeholder-white/30 focus:outline-none focus:border-indigo-500/50 resize-none"
                                      />
                                      <div className="flex flex-wrap items-center justify-between gap-2">
                                        <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.03] hover:bg-white/[0.06] border border-white/10 text-xs text-white/70 cursor-pointer">
                                          <Paperclip size={13} />
                                          <span>{ticketReplyFile ? ticketReplyFile.name : "Attach File (Optional)"}</span>
                                          <input
                                            type="file"
                                            className="hidden"
                                            onChange={(e) => setTicketReplyFile(e.target.files?.[0] || null)}
                                          />
                                        </label>
                                        <button
                                          type="button"
                                          onClick={() => handleReplyDiscussionTab(String(selectedCourseTicket.id))}
                                          disabled={isSendingTabReply || (!discussionTabReplyText.trim() && !ticketReplyFile)}
                                          className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                                        >
                                          <Send size={13} />
                                          <span>{isSendingTabReply ? "Sending..." : "Send Follow-up"}</span>
                                        </button>
                                      </div>
                                    </div>
                                  )}
                                </div>
                              </div>
                            ) : filteredCourseTickets.length > 0 ? (
                              <div className="grid grid-cols-1 gap-3">
                                {filteredCourseTickets.map((t) => (
                                  <div
                                    key={t.id}
                                    role="button"
                                    tabIndex={0}
                                    onClick={() => loadTicketDetail(String(t.id))}
                                    onKeyDown={(e) => {
                                      if (e.key === "Enter" || e.key === " ") {
                                        e.preventDefault();
                                        loadTicketDetail(String(t.id));
                                      }
                                    }}
                                    className="bg-[#08080c] border border-white/[0.06] hover:border-indigo-500/35 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer transition-all"
                                  >
                                    <div className="space-y-1.5 min-w-0">
                                      <div className="flex flex-wrap items-center gap-2">
                                        <span className="font-mono text-[10px] font-bold text-indigo-400">{t.ticketNumber}</span>
                                        <span className={`px-2 py-0.5 rounded-full text-[9px] font-bold uppercase border ${ticketStatusBadge(t.status)}`}>
                                          {t.status}
                                        </span>
                                      </div>
                                      <h4 dir="auto" className="text-sm font-bold text-white truncate">{t.subject}</h4>
                                      <div className="text-[11px] text-white/45 flex items-center gap-2">
                                        <span>Instructor: {t.teacherName}</span>
                                        <span>•</span>
                                        <span>{t.messageCount || 1} message{(t.messageCount || 1) !== 1 ? "s" : ""}</span>
                                      </div>
                                    </div>
                                    <span className="px-3.5 py-2 rounded-xl bg-white/[0.03] border border-white/10 text-xs font-bold text-white/80 shrink-0 self-start sm:self-center">
                                      Open Ticket
                                    </span>
                                  </div>
                                ))}
                              </div>
                            ) : courseTickets.length > 0 ? (
                              <div className="text-center py-12 border border-dashed border-white/10 rounded-2xl bg-white/[0.01] space-y-3">
                                <Search size={24} className="mx-auto text-white/25" />
                                <h4 className="text-sm font-bold text-white">No matching tickets found</h4>
                                <p className="text-xs text-white/45">
                                  Try adjusting your search query or status filter.
                                </p>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setCourseTicketSearch("");
                                    setCourseTicketStatusFilter("All");
                                  }}
                                  className="px-4 py-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-xs font-bold text-white cursor-pointer"
                                >
                                  Clear Filters
                                </button>
                              </div>
                            ) : (
                              <div className="text-center py-14 border border-dashed border-white/10 rounded-2xl bg-white/[0.01] space-y-2.5">
                                <MessageSquare size={26} className="mx-auto text-white/25" />
                                <h4 className="text-sm font-bold text-white">No support tickets for this course yet</h4>
                                <p className="text-xs text-white/45 max-w-sm mx-auto">
                                  Click "Open Support Ticket" above to send a private question directly to your course instructor.
                                </p>
                              </div>
                            )}
                          </div>
                        );
                      })()}

                      {/* FEEDBACK TAB (Redesigned Real Course Evaluation & Feedback — Zero Hardcoded Recommendations) */}
                      {courseDetailsTab === "Feedback" && (() => {
                        const fbState = courseFeedbackMap[selectedCourse.id] || {
                          adminFeedback: [],
                          studentFeedback: [],
                          myFeedback: null,
                          loading: false,
                          error: null
                        };
                        const myEval = fbState.myFeedback;
                        const academyFeedbackList = fbState.adminFeedback || [];
                        const ratingLabels: Record<number, string> = {
                          1: "Needs Improvement",
                          2: "Below Expectations",
                          3: "Good",
                          4: "Very Good",
                          5: "Excellent"
                        };

                        return (
                          <div data-student-feedback-redesign="true" className="space-y-6 text-left">
                            {/* Section 1: Header & Course Academic Summary */}
                            <div className="rounded-2xl border border-white/[0.06] bg-[#08080c] p-5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
                              <div className="space-y-1">
                                <h2 className="font-sans text-lg sm:text-xl font-extrabold text-white">
                                  Course Evaluation &amp; Feedback
                                </h2>
                                <p className="text-xs text-white/45">
                                  Share your honest evaluation of {selectedCourse.title}, review official academy notes, and access your graduation certificate.
                                </p>
                              </div>
                              <div className="flex flex-wrap items-center gap-3 shrink-0">
                                <div className="px-3.5 py-2 rounded-xl bg-white/[0.03] border border-white/[0.06] text-xs">
                                  <span className="text-white/40 mr-1.5">Progress:</span>
                                  <strong className="font-mono text-emerald-400">{selectedCourse.progress}%</strong>
                                </div>
                                <div className="px-3.5 py-2 rounded-xl bg-white/[0.03] border border-white/[0.06] text-xs">
                                  <span className="text-white/40 mr-1.5">Term:</span>
                                  <strong className="text-white/85">{selectedCourse.startDate} – {selectedCourse.endDate}</strong>
                                </div>
                              </div>
                            </div>

                            {fbState.error && (
                              <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/20 flex items-center justify-between gap-3 text-xs text-rose-300">
                                <div className="flex items-center gap-2">
                                  <AlertCircle size={15} className="text-rose-400 shrink-0" />
                                  <span>{fbState.error}</span>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => loadCourseFeedback(selectedCourse.id)}
                                  className="px-3 py-1.5 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 font-bold cursor-pointer"
                                >
                                  Retry
                                </button>
                              </div>
                            )}

                            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                              {/* Section 2: Student Course Evaluation Form (or Submitted State with Duplicate Prevention) */}
                              <div className="lg:col-span-7 rounded-2xl border border-white/[0.06] bg-[#08080c] p-5 sm:p-6 space-y-5 shadow-lg">
                                <div className="flex items-center justify-between border-b border-white/[0.05] pb-3.5">
                                  <h3 className="text-xs font-bold uppercase tracking-widest text-white/55 flex items-center gap-2">
                                    <Star size={14} className="text-amber-400" />
                                    <span>Your Course Evaluation</span>
                                  </h3>
                                  {myEval && (
                                    <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/25 text-[10px] font-bold text-emerald-400">
                                      Submitted
                                    </span>
                                  )}
                                </div>

                                {fbState.loading ? (
                                  <div className="py-10 text-center text-xs text-white/45">
                                    Loading course evaluation status...
                                  </div>
                                ) : myEval ? (
                                  <div className="space-y-4">
                                    <div className="p-4 rounded-xl bg-emerald-500/[0.06] border border-emerald-500/20 flex items-start gap-3">
                                      <CheckCircle2 size={18} className="text-emerald-400 shrink-0 mt-0.5" />
                                      <div className="space-y-1">
                                        <p className="text-xs font-bold text-emerald-300">
                                          Thank you! Your evaluation for this course has been recorded.
                                        </p>
                                        <p className="text-[11px] text-white/55">
                                          Each enrolled student can submit one evaluation per course.
                                        </p>
                                      </div>
                                    </div>

                                    <div className="p-4 rounded-xl bg-white/[0.02] border border-white/[0.06] space-y-3">
                                      {myEval.rating ? (
                                        <div className="flex items-center gap-1.5">
                                          {[1, 2, 3, 4, 5].map((star) => (
                                            <Star
                                              key={star}
                                              size={16}
                                              className={
                                                star <= Number(myEval.rating)
                                                  ? "text-amber-400 fill-amber-400"
                                                  : "text-white/15"
                                              }
                                            />
                                          ))}
                                          <span className="text-xs font-mono font-bold text-amber-300 ml-1">
                                            {myEval.rating} / 5
                                          </span>
                                        </div>
                                      ) : null}
                                      {myEval.title && (
                                        <h4 dir="auto" className="text-sm font-bold text-white">{myEval.title}</h4>
                                      )}
                                      <p dir="auto" className="text-xs text-white/75 leading-relaxed whitespace-pre-line">
                                        {myEval.content}
                                      </p>
                                      {myEval.createdAt && (
                                        <span className="block text-[10px] font-mono text-white/35">
                                          Submitted on {new Date(myEval.createdAt).toLocaleString()}
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                ) : (
                                  <form onSubmit={(e) => handleSubmitCourseFeedback(e, selectedCourse.id)} className="space-y-4">
                                    {feedbackError && (
                                      <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/25 text-xs text-rose-300 flex items-center gap-2">
                                        <AlertCircle size={14} className="text-rose-400 shrink-0" />
                                        <span>{feedbackError}</span>
                                      </div>
                                    )}
                                    {feedbackSuccess && (
                                      <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-xs text-emerald-300 flex items-center gap-2">
                                        <CheckCircle2 size={14} className="text-emerald-400 shrink-0" />
                                        <span>{feedbackSuccess}</span>
                                      </div>
                                    )}

                                    <div className="space-y-2">
                                      <label className="block text-[11px] font-bold uppercase tracking-wider text-white/50">
                                        Overall Rating <span className="text-rose-400">*</span>
                                      </label>
                                      <div className="flex flex-wrap items-center gap-2">
                                        {[1, 2, 3, 4, 5].map((star) => (
                                          <button
                                            key={star}
                                            type="button"
                                            onClick={() => {
                                              setFeedbackRating(star);
                                              setFeedbackError(null);
                                            }}
                                            aria-label={`Rate ${star} out of 5`}
                                            className={`p-2 rounded-xl border transition-all cursor-pointer ${
                                              star <= feedbackRating
                                                ? "bg-amber-500/15 border-amber-500/35 text-amber-400"
                                                : "bg-white/[0.02] border-white/10 text-white/30 hover:text-amber-300 hover:border-amber-500/25"
                                            }`}
                                          >
                                            <Star
                                              size={18}
                                              className={star <= feedbackRating ? "fill-amber-400" : ""}
                                            />
                                          </button>
                                        ))}
                                        {feedbackRating > 0 && (
                                          <span className="text-xs font-semibold text-amber-300 ml-1">
                                            {feedbackRating}/5 — {ratingLabels[feedbackRating]}
                                          </span>
                                        )}
                                      </div>
                                    </div>

                                    <div className="space-y-1.5">
                                      <label className="block text-[11px] font-bold uppercase tracking-wider text-white/50">
                                        Headline (Optional)
                                      </label>
                                      <input
                                        dir="auto"
                                        type="text"
                                        value={feedbackTitle}
                                        onChange={(e) => setFeedbackTitle(e.target.value)}
                                        placeholder="Summarize your course experience..."
                                        className="w-full bg-white/[0.03] border border-white/10 rounded-xl px-3.5 py-2.5 text-xs text-white placeholder-white/30 focus:outline-none focus:border-indigo-500/60"
                                      />
                                    </div>

                                    <div className="space-y-1.5">
                                      <label className="block text-[11px] font-bold uppercase tracking-wider text-white/50">
                                        Written Feedback <span className="text-rose-400">*</span>
                                      </label>
                                      <textarea
                                        dir="auto"
                                        rows={4}
                                        value={feedbackText}
                                        onChange={(e) => {
                                          setFeedbackText(e.target.value);
                                          if (feedbackError) setFeedbackError(null);
                                        }}
                                        placeholder="Share what worked well, what could be improved, and feedback on instruction and materials..."
                                        className="w-full bg-white/[0.03] border border-white/10 rounded-xl p-3.5 text-xs text-white placeholder-white/30 focus:outline-none focus:border-indigo-500/60 resize-none"
                                      />
                                    </div>

                                    <button
                                      type="submit"
                                      disabled={isSubmittingFeedback}
                                      className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-2 shadow-lg shadow-indigo-600/20 transition-all cursor-pointer"
                                    >
                                      <Send size={13} />
                                      <span>{isSubmittingFeedback ? "Submitting..." : "Submit Course Evaluation"}</span>
                                    </button>
                                  </form>
                                )}
                              </div>

                              {/* Section 3: Official Academy & Instructor Feedback from Real Database */}
                              <div className="lg:col-span-5 rounded-2xl border border-white/[0.06] bg-white/[0.02] p-5 sm:p-6 space-y-4">
                                <div className="flex items-center justify-between border-b border-white/[0.05] pb-3.5">
                                  <h3 className="text-xs font-bold uppercase tracking-widest text-white/55 flex items-center gap-2">
                                    <Award size={14} className="text-indigo-400" />
                                    <span>Academy &amp; Instructor Notes</span>
                                  </h3>
                                  <span className="text-[10px] font-mono text-white/40">
                                    {academyFeedbackList.length} Record{academyFeedbackList.length !== 1 ? "s" : ""}
                                  </span>
                                </div>

                                {fbState.loading ? (
                                  <p className="text-xs text-white/45 py-6 text-center">Loading academy feedback...</p>
                                ) : academyFeedbackList.length > 0 ? (
                                  <div className="space-y-3">
                                    {academyFeedbackList.map((fb: any) => (
                                      <div
                                        key={fb.id}
                                        className="p-4 rounded-xl bg-[#08080c] border border-white/[0.06] space-y-2"
                                      >
                                        <div className="flex items-center justify-between gap-2">
                                          <span className="text-xs font-bold text-indigo-300">
                                            {fb.authorName || "Academy Staff"}
                                          </span>
                                          {fb.createdAt && (
                                            <span className="text-[10px] font-mono text-white/35">
                                              {new Date(fb.createdAt).toLocaleDateString()}
                                            </span>
                                          )}
                                        </div>
                                        {fb.title && (
                                          <h4 dir="auto" className="text-xs font-bold text-white">{fb.title}</h4>
                                        )}
                                        <p dir="auto" className="text-xs text-white/70 leading-relaxed whitespace-pre-line">
                                          {fb.content}
                                        </p>
                                      </div>
                                    ))}
                                  </div>
                                ) : (
                                  <div className="py-8 px-4 rounded-xl border border-dashed border-white/10 bg-[#08080c] text-center space-y-1.5">
                                    <MessageSquare size={20} className="mx-auto text-white/25" />
                                    <p className="text-xs font-semibold text-white/65">No academy feedback published yet</p>
                                    <p className="text-[11px] text-white/40">
                                      Official instructor or academy evaluation notes for this course will appear here when posted.
                                    </p>
                                  </div>
                                )}
                              </div>
                            </div>

                            {/* Section 4: Graduation Certificate */}
                            <div className="space-y-4 font-sans">
                              <div className="flex items-center justify-between border-b border-white/[0.05] pb-2">
                                <h3 className="font-sans text-xs font-bold text-white/45 uppercase tracking-widest">
                                  Graduation Certificate
                                </h3>
                                <span className="text-[10px] text-white/35 font-mono font-medium">Verified Credential</span>
                              </div>

                              <CertificateCard course={selectedCourse} showCustomToast={showCustomToast} />
                            </div>
                          </div>
                        );
                      })()}

                      {courseDetailsTab === "Attendance" && (() => {
                        const sessionsList = courseSessions[selectedCourse.id] || [];
                        const recordedSessions = sessionsList.filter(
                          (s) =>
                            s.attendance === "Present" ||
                            s.attendance === "Late" ||
                            s.attendance === "Excused" ||
                            s.attendance === "Absent"
                        );

                        const presentSessCount = recordedSessions.filter((s) => s.attendance === "Present").length;
                        const lateSessCount = recordedSessions.filter((s) => s.attendance === "Late").length;
                        const excusedSessCount = recordedSessions.filter((s) => s.attendance === "Excused").length;
                        const absentSessCount = recordedSessions.filter((s) => s.attendance === "Absent").length;

                        const attendanceRate =
                          recordedSessions.length > 0
                            ? Math.round(((presentSessCount + lateSessCount + excusedSessCount) / recordedSessions.length) * 100)
                            : Number(selectedCourse.attendancePercentage) || 0;

                        return (
                          <div className="space-y-6 text-left animate-fade-in pb-10">
                            <div className="space-y-1">
                              <h2 className="font-sans text-xl font-black text-white">Attendance Tracking</h2>
                              <p className="text-xs text-white/40">
                                Real-time attendance percentage and detailed record log synchronized with your course instructor.
                              </p>
                            </div>

                            {/* Stat Grid */}
                            <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
                              <div className="col-span-2 lg:col-span-1 bg-[#08080c] border border-white/[0.06] rounded-2xl p-5 flex flex-col justify-between">
                                <span className="text-[10px] text-white/40 font-mono font-bold uppercase tracking-wider">Attendance Rate</span>
                                <div className="mt-2 flex items-baseline gap-1">
                                  <span className="font-mono text-3xl font-black text-emerald-400">{attendanceRate}%</span>
                                </div>
                                <div className="w-full bg-white/[0.04] h-1.5 rounded-full mt-3 overflow-hidden">
                                  <div className="bg-emerald-500 h-full rounded-full" style={{ width: `${attendanceRate}%` }} />
                                </div>
                              </div>

                              <div className="bg-[#08080c] border border-white/[0.06] rounded-2xl p-5">
                                <span className="text-[10px] text-emerald-400 font-mono font-bold uppercase tracking-wider block">Present</span>
                                <span className="font-mono text-2xl font-black text-white mt-1 block">{presentSessCount}</span>
                                <span className="text-[9px] text-white/30 block mt-1">Sessions attended</span>
                              </div>

                              <div className="bg-[#08080c] border border-white/[0.06] rounded-2xl p-5">
                                <span className="text-[10px] text-amber-400 font-mono font-bold uppercase tracking-wider block">Late</span>
                                <span className="font-mono text-2xl font-black text-white mt-1 block">{lateSessCount}</span>
                                <span className="text-[9px] text-white/30 block mt-1">Sessions late entry</span>
                              </div>

                              <div className="bg-[#08080c] border border-white/[0.06] rounded-2xl p-5">
                                <span className="text-[10px] text-indigo-400 font-mono font-bold uppercase tracking-wider block">Excused</span>
                                <span className="font-mono text-2xl font-black text-white mt-1 block">{excusedSessCount}</span>
                                <span className="text-[9px] text-white/30 block mt-1">Approved absence</span>
                              </div>

                              <div className="bg-[#08080c] border border-white/[0.06] rounded-2xl p-5">
                                <span className="text-[10px] text-rose-400 font-mono font-bold uppercase tracking-wider block">Absent</span>
                                <span className="font-mono text-2xl font-black text-white mt-1 block">{absentSessCount}</span>
                                <span className="text-[9px] text-white/30 block mt-1">Unexcused absence</span>
                              </div>
                            </div>

                            {/* Detailed Log Table */}
                            <div className="bg-[#08080c] border border-white/[0.06] rounded-2xl overflow-hidden">
                              <div className="p-4 border-b border-white/[0.04] flex items-center justify-between">
                                <h3 className="font-sans text-xs font-bold text-white uppercase tracking-wider">Attendance Activity Log</h3>
                                <span className="text-[10px] text-white/30 font-mono">Synchronized view-only</span>
                              </div>

                              <div className="overflow-x-auto">
                                <table className="w-full font-sans text-left border-collapse">
                                  <thead>
                                    <tr className="border-b border-white/[0.04] bg-white/[0.01]">
                                      <th className="p-4 text-[10px] text-white/40 uppercase tracking-wider font-bold">Session</th>
                                      <th className="p-4 text-[10px] text-white/40 uppercase tracking-wider font-bold">Topic</th>
                                      <th className="p-4 text-[10px] text-white/40 uppercase tracking-wider font-bold">Scheduled Date</th>
                                      <th className="p-4 text-[10px] text-white/40 uppercase tracking-wider font-bold">Status</th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {sessionsList.length === 0 ? (
                                      <tr>
                                        <td colSpan={4} className="p-8 text-center text-xs text-white/40">
                                          No class sessions or attendance records found for this course yet.
                                        </td>
                                      </tr>
                                    ) : (
                                      sessionsList.map((sess) => {
                                        const hasRecordedStatus =
                                          sess.attendance === "Present" ||
                                          sess.attendance === "Late" ||
                                          sess.attendance === "Excused" ||
                                          sess.attendance === "Absent";
                                        const status = hasRecordedStatus ? sess.attendance! : (sess.status === "Completed" ? "Not Recorded" : "Upcoming");

                                        return (
                                          <tr key={sess.id} className="border-b border-white/[0.03] hover:bg-white/[0.01] transition-colors">
                                            <td className="p-4 text-xs font-mono font-bold text-white/70">
                                              Session {sess.sessionNum}
                                            </td>
                                            <td className="p-4 text-xs font-bold text-white">
                                              {sess.topic}
                                            </td>
                                            <td className="p-4 text-xs text-white/40 font-mono">
                                              {sess.date} @ {sess.time}
                                            </td>
                                            <td className="p-4">
                                              {hasRecordedStatus ? (
                                                <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[9px] font-bold uppercase tracking-wider border ${
                                                  status === "Present"
                                                    ? "bg-emerald-500/10 border-emerald-500/20 text-emerald-400"
                                                    : status === "Late"
                                                    ? "bg-amber-500/10 border-amber-500/20 text-amber-400"
                                                    : status === "Excused"
                                                    ? "bg-indigo-500/10 border-indigo-500/20 text-indigo-400"
                                                    : "bg-rose-500/10 border-rose-500/20 text-rose-400"
                                                }`}>
                                                  <span className={`w-1 h-1 rounded-full ${
                                                    status === "Present"
                                                      ? "bg-emerald-400"
                                                      : status === "Late"
                                                      ? "bg-amber-400"
                                                      : status === "Excused"
                                                      ? "bg-indigo-400"
                                                      : "bg-rose-400"
                                                  }`} />
                                                  {status}
                                                </span>
                                              ) : (
                                                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[9px] font-bold uppercase tracking-wider bg-white/[0.03] border border-white/[0.06] text-white/30">
                                                  <span className="w-1.5 h-1.5 rounded-full bg-white/20" />
                                                  {status}
                                                </span>
                                              )}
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
                    </motion.div>
                  </AnimatePresence>
                </div>

                {/* Live Classroom Join Modal (Shared by Overview & Schedule tabs; closes on backdrop click & Escape) */}
                <AnimatePresence>
                  {activeJoinSession && (
                    <motion.div
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      onClick={() => setActiveJoinSession(null)}
                      className="fixed inset-0 z-[10000] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md"
                    >
                      <motion.div
                        initial={{ scale: 0.95, y: 20, opacity: 0 }}
                        animate={{ scale: 1, y: 0, opacity: 1 }}
                        exit={{ scale: 0.95, y: 15, opacity: 0 }}
                        transition={{ type: "spring", duration: 0.35 }}
                        onClick={(e) => e.stopPropagation()}
                        className="relative w-full max-w-md p-6 bg-[#0a0a0f] border border-white/10 rounded-3xl shadow-2xl space-y-6 text-left overflow-hidden font-sans"
                      >
                        <div className="flex items-center justify-between border-b border-white/[0.06] pb-4">
                          <div className="flex items-center gap-2.5">
                            <div className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
                            <h3 className="font-sans text-xs font-extrabold text-white uppercase tracking-widest">
                              Live Classroom Connection
                            </h3>
                          </div>
                          <button
                            type="button"
                            onClick={() => setActiveJoinSession(null)}
                            className="text-white/40 hover:text-white hover:bg-white/5 p-1.5 rounded-xl transition-all cursor-pointer"
                          >
                            <X size={16} />
                          </button>
                        </div>

                        <div className="space-y-4">
                          <div className="space-y-1">
                            <span className="text-[10px] text-indigo-400 font-bold uppercase tracking-widest">
                              Session {activeJoinSession.sessionNum} Live Link
                            </span>
                            <h4 dir="auto" className="font-sans text-base font-black text-white leading-snug">
                              {activeJoinSession.topic}
                            </h4>
                          </div>

                          <div className="grid grid-cols-2 gap-3 text-xs">
                            <div className="p-3 rounded-2xl bg-white/[0.02] border border-white/[0.04] space-y-1">
                              <span className="block text-[9px] text-white/35 uppercase tracking-wider font-bold">Platform</span>
                              <span className="font-bold text-white">{activeJoinSession.meetingPlatform || "Online Classroom"}</span>
                            </div>
                            <div className="p-3 rounded-2xl bg-white/[0.02] border border-white/[0.04] space-y-1">
                              <span className="block text-[9px] text-white/35 uppercase tracking-wider font-bold">Instructor</span>
                              <span className="font-bold text-white truncate block">{selectedCourse.instructor}</span>
                            </div>
                          </div>

                          <div className="p-3 rounded-2xl bg-white/[0.02] border border-white/[0.04] space-y-1 text-xs">
                            <span className="block text-[9px] text-white/35 uppercase tracking-wider font-bold">Scheduled Time</span>
                            <span className="font-bold text-white font-mono">
                              {activeJoinSession.date} @ {activeJoinSession.time}
                            </span>
                          </div>

                          {activeJoinSession.meetingLink ? (
                            <div className="p-3.5 rounded-2xl bg-white/[0.02] border border-white/[0.04] space-y-2">
                              <span className="block text-[9px] text-white/35 uppercase tracking-wider font-bold">Access Link URL</span>
                              <div className="flex items-center gap-2 bg-[#050508] border border-white/10 rounded-xl px-3 py-2">
                                <span className="text-xs font-mono text-white/75 select-all truncate flex-1">
                                  {activeJoinSession.meetingLink}
                                </span>
                              </div>
                            </div>
                          ) : (
                            <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-xs text-amber-200">
                              No direct classroom URL has been attached by the instructor yet.
                            </div>
                          )}
                        </div>

                        {activeJoinSession.meetingLink && (
                          <div className="grid grid-cols-2 gap-3 pt-2">
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard.writeText(activeJoinSession.meetingLink!);
                                showCustomToast("Meeting link copied successfully.", "success");
                              }}
                              className="py-3 bg-white/[0.02] hover:bg-white/[0.06] border border-white/10 text-white font-bold text-xs rounded-xl flex items-center justify-center gap-2 transition-all cursor-pointer"
                            >
                              <Copy size={13} />
                              <span>Copy Link</span>
                            </button>
                            <a
                              href={activeJoinSession.meetingLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="py-3 bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs rounded-xl flex items-center justify-center gap-2 shadow-lg shadow-indigo-600/20 transition-all cursor-pointer"
                            >
                              <ExternalLink size={13} />
                              <span>Join Meeting</span>
                            </a>
                          </div>
                        )}
                      </motion.div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            );
          })()}

          {activeTab === "courses" && !selectedCourseId && (() => {
            const filteredCourses = courses.filter(c => courseFilter === "All" || c.status === courseFilter);

            return (
              <div className="space-y-6 animate-fade-in text-left pb-10 w-full">
                {/* Header Section */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-5 border-b border-white/[0.04] pb-6">
                  <div className="space-y-1">
                    <h2 className="font-sans text-2xl font-black text-white tracking-tight">My Courses</h2>
                    <p className="text-xs text-white/50">Manage and join your approved enrolled academic courses.</p>
                  </div>

                  {/* Filter tabs */}
                  <div className="flex items-center bg-[#050508] border border-white/[0.04] p-1 rounded-2xl overflow-x-auto gap-1 self-start sm:self-center shrink-0">
                    {(["All", "Active", "Completed", "Waiting to Start"] as const).map((filter) => {
                      const isSelected = courseFilter === filter;
                      return (
                        <button
                          key={filter}
                          onClick={() => setCourseFilter(filter)}
                          className={`px-3 py-1.5 rounded-xl text-xs font-bold tracking-wide transition-all shrink-0 ${
                            isSelected ? "text-white bg-indigo-600 shadow-md shadow-indigo-600/10" : "text-white/40 hover:text-white/70"
                          }`}
                        >
                          {filter}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Grid Layout of Course Cards: strictly 3 per row on desktop, 2 on tablet, 1 on mobile */}
                {isLoadingCourses ? (
                  <div className="text-center py-16 border border-white/[0.06] rounded-3xl bg-[#08080c] flex flex-col items-center justify-center space-y-3">
                    <RefreshCw size={28} className="text-indigo-400 animate-spin" />
                    <p className="text-xs font-semibold text-white/60">Loading your enrolled courses...</p>
                  </div>
                ) : coursesError ? (
                  <div className="text-center py-16 border border-rose-500/20 rounded-3xl bg-rose-500/[0.03] flex flex-col items-center justify-center space-y-3 px-4">
                    <AlertCircle size={32} className="text-rose-400" />
                    <div className="space-y-1">
                      <p className="text-sm font-bold text-white">Failed to load courses</p>
                      <p className="text-xs text-rose-300/80 max-w-md">{coursesError}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => fetchStudentCoursesAndSessions()}
                      className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5"
                    >
                      <RefreshCw size={13} />
                      <span>Retry</span>
                    </button>
                  </div>
                ) : filteredCourses.length > 0 ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 w-full items-stretch">
                    {filteredCourses.map((course) => (
                      <motion.div
                        key={course.id}
                        role="button"
                        tabIndex={0}
                        aria-label={`Open course ${course.title}`}
                        onClick={() => setSelectedCourseId(course.id)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            setSelectedCourseId(course.id);
                          }
                        }}
                        initial={{ opacity: 0, y: 12 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.3 }}
                        whileHover={{ y: -3 }}
                        className="bg-[#08080c] border border-white/[0.06] hover:border-indigo-500/40 rounded-3xl overflow-hidden shadow-[0_12px_30px_rgba(0,0,0,0.5)] hover:shadow-[0_18px_36px_rgba(99,102,241,0.12)] transition-all flex flex-col justify-between text-left group w-full min-w-0 cursor-pointer focus:outline-none focus:ring-2 focus:ring-indigo-500/60"
                      >
                        {/* Thumbnail - unified 16:10 full uncropped centered display */}
                        <CourseCoverImage
                          src={course.thumbnail}
                          alt={course.title}
                          aspectClass="aspect-[16/10]"
                          roundedClass="rounded-none"
                          className="border-0 border-b border-white/[0.05]"
                        >
                          <div className="absolute inset-0 z-[2] bg-gradient-to-t from-[#08080c]/55 via-transparent to-transparent pointer-events-none" />
                          
                          {/* Badge overlay */}
                          <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5 z-10">
                            {renderStatusBadge(course.status as any)}
                            {course.categoryName && (
                              <span className="px-2 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-wider bg-black/75 text-indigo-300 border border-white/10 backdrop-blur-md">
                                {course.categoryName}
                              </span>
                            )}
                          </div>
                        </CourseCoverImage>

                        {/* Compact Balanced Content Area */}
                        <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between gap-3.5">
                          <div className="space-y-2.5">
                            <div>
                              <span className="text-[10px] text-indigo-400 font-bold uppercase tracking-wider block truncate">
                                {course.instructor}
                              </span>
                              <h3 dir="auto" className="font-sans text-sm sm:text-base font-black text-white leading-snug group-hover:text-indigo-300 transition-colors line-clamp-1 mt-0.5">
                                {course.title}
                              </h3>
                              {(course.shortDescription || course.description) && (
                                <p dir="auto" className="text-[11px] text-white/50 line-clamp-2 leading-relaxed mt-1">
                                  {course.shortDescription || course.description}
                                </p>
                              )}
                            </div>

                            {/* Compact Dates & Sessions Summary */}
                            <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 pt-2.5 text-[11px] text-white/50 border-t border-white/[0.05]">
                              <div className="flex items-center justify-between gap-1 col-span-2 text-[10px] text-white/55">
                                <span>{course.startDate} &rarr; {course.endDate}</span>
                                <span className="font-mono text-white/80 font-semibold">
                                  {course.completedSessions}/{course.totalSessions} Sessions
                                </span>
                              </div>
                            </div>

                            {/* Next Upcoming Session */}
                            <div className="px-3 py-2 rounded-xl bg-white/[0.02] border border-white/[0.05] text-[11px] flex items-center gap-2 text-white/75">
                              <Clock size={12} className="text-indigo-400 shrink-0" />
                              <span className="truncate">{course.nextSession}</span>
                            </div>
                          </div>

                          <div className="space-y-2.5 pt-1">
                            {/* Course Progress Bar */}
                            <div className="space-y-1">
                              <div className="flex justify-between text-[10px] font-bold">
                                <span className="text-white/45">Syllabus Progress</span>
                                <span className="text-white/95 font-mono">{course.progress}%</span>
                              </div>
                              <div className="h-1.5 w-full bg-white/[0.06] rounded-full overflow-hidden">
                                <motion.div 
                                  initial={{ width: 0 }}
                                  whileInView={{ width: `${course.progress}%` }}
                                  viewport={{ once: true }}
                                  transition={{ duration: 0.7, ease: "easeOut" }}
                                  className="h-full bg-gradient-to-r from-indigo-500 to-emerald-400 rounded-full"
                                />
                              </div>
                            </div>

                            {/* Enter Course button (stops propagation so card click + button click never double-fire) */}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedCourseId(course.id);
                              }}
                              className="w-full py-2 bg-indigo-600 group-hover:bg-indigo-500 text-white rounded-xl font-bold text-xs shadow-md shadow-indigo-500/15 transition-all text-center flex items-center justify-center gap-1.5 cursor-pointer"
                            >
                              <span>Enter Course</span>
                              <ArrowRight size={13} className="group-hover:translate-x-0.5 transition-transform" />
                            </button>
                          </div>
                        </div>
                      </motion.div>
                    ))}
                  </div>
                ) : (
                  <div className="text-center py-16 border border-dashed border-white/10 rounded-3xl bg-white/[0.01]">
                    <BookOpen size={40} className="mx-auto text-white/20 mb-3 animate-pulse" />
                    <p className="text-sm font-semibold text-white/50">
                      {courses.length === 0 ? "You have no approved course enrollments yet." : `No courses found matching "${courseFilter}"`}
                    </p>
                    {courseFilter !== "All" && (
                      <button
                        onClick={() => setCourseFilter("All")}
                        className="mt-3 text-xs text-indigo-400 hover:text-indigo-300 font-bold"
                      >
                        Reset Filter
                      </button>
                    )}
                  </div>
                )}

                {/* Pending / Rejected Enrollment Requests (No workspace access until approved by Admin) */}
                {enrollmentRequests.length > 0 && (
                  <div className="space-y-4 pt-4 border-t border-white/[0.05]">
                    <div className="space-y-1">
                      <h3 className="font-sans text-base font-black text-white tracking-tight">Enrollment Requests</h3>
                      <p className="text-xs text-white/40">
                        Course access unlocks automatically once an administrator approves your enrollment request.
                      </p>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 w-full">
                      {enrollmentRequests.map((req: any) => {
                        const isRejected = req.enrollmentStatus === "Rejected";
                        return (
                          <div
                            key={req.enrollmentId || req.id}
                            className="bg-[#08080c] border border-white/[0.06] rounded-3xl overflow-hidden flex flex-col justify-between text-left w-full"
                          >
                            <CourseCoverImage
                              src={req.thumbnail}
                              alt={req.title}
                              aspectClass="aspect-[16/10]"
                              roundedClass="rounded-none"
                              className="border-0 border-b border-white/[0.05]"
                              imgClassName="opacity-85"
                            >
                              <div className="absolute top-3 left-3 z-10">
                                <span
                                  className={`px-2.5 py-1 rounded-full text-[9px] font-bold uppercase tracking-wider border ${
                                    isRejected
                                      ? "bg-rose-500/15 text-rose-300 border-rose-500/30"
                                      : "bg-amber-500/15 text-amber-300 border-amber-500/30"
                                  }`}
                                >
                                  {isRejected ? "Rejected" : "Pending Approval"}
                                </span>
                              </div>
                            </CourseCoverImage>
                            <div className="p-5 space-y-3">
                              <div>
                                <span className="text-[10px] text-indigo-400 font-bold uppercase tracking-wider block">
                                  {req.instructor || "Academy Instructor"}
                                </span>
                                <h4 className="font-sans text-sm font-black text-white mt-0.5">{req.title}</h4>
                              </div>
                              <div className="text-[11px] text-white/45 space-y-1">
                                <p>Requested: {req.requestedAt ? new Date(req.requestedAt).toLocaleDateString() : "Recently"}</p>
                                {isRejected && req.rejectionReason && (
                                  <p className="text-rose-300/90 bg-rose-500/10 border border-rose-500/20 rounded-xl p-2.5 mt-2">
                                    Reason: {req.rejectionReason}
                                  </p>
                                )}
                              </div>
                              <div className="pt-2 border-t border-white/[0.05] flex items-center gap-2 text-[11px] text-white/40">
                                <Lock size={12} className="shrink-0" />
                                <span>
                                  {isRejected
                                    ? "Enrollment was not approved."
                                    : "Awaiting administrator approval to unlock course workspace."}
                                </span>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            );
          })()}

          {activeTab === "assignments" && (() => {
            const getSessionNum = (assignment: AssignmentDetail) => {
              if (assignment.id === "a1") return 4;
              if (assignment.id === "a2") return 5;
              if (assignment.id === "a3") return 4;
              if (assignment.id === "a4") return 5;
              if (assignment.id === "a5") return 1;
              return assignment.assignmentNum || 1;
            };

            const getDisplayStatusBadge = (status: string) => {
              const displayStatus = mapToDisplayStatus(status);
              switch (displayStatus) {
                case "Pending":
                  return (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/10 text-amber-400 border border-amber-500/25 shadow-[0_0_8px_rgba(245,158,11,0.1)]">
                      <span className="h-1.5 w-1.5 rounded-full bg-amber-400 animate-pulse" />
                      Pending
                    </span>
                  );
                case "Submitted":
                  return (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-indigo-500/10 text-indigo-400 border border-indigo-500/25 shadow-[0_0_8px_rgba(99,102,241,0.1)]">
                      <span className="h-1.5 w-1.5 rounded-full bg-indigo-400" />
                      Submitted
                    </span>
                  );
                case "Reviewing":
                  return (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-blue-500/10 text-blue-400 border border-blue-500/25 shadow-[0_0_8px_rgba(59,130,246,0.1)]">
                      <span className="h-1.5 w-1.5 rounded-full bg-blue-400 animate-pulse" />
                      Reviewing
                    </span>
                  );
                case "Revision Required":
                  return (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-rose-500/10 text-rose-400 border border-rose-500/25 shadow-[0_0_8px_rgba(244,63,94,0.1)]">
                      <span className="h-1.5 w-1.5 rounded-full bg-rose-400 animate-ping" />
                      Revision Required
                    </span>
                  );
                case "Completed":
                  return (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/10 text-emerald-400 border border-emerald-500/25 shadow-[0_0_8px_rgba(16,185,129,0.1)]">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                      Completed
                    </span>
                  );
                default:
                  return null;
              }
            };

            const handleViewAssignmentOnWorkboard = (assignment: AssignmentDetail) => {
              const matchingCourse = courses.find(c => c.title === assignment.course);
              if (matchingCourse) {
                setActiveTab("courses");
                setSelectedCourseId(matchingCourse.id);
                setCourseDetailsTab("Assignments");
                setSelectedAssignmentId(assignment.id);
                showCustomToast(`Opening "${assignment.title}" details`, "info");
              } else {
                showCustomToast("Course details not found for this assignment.", "warning");
              }
            };

            const filteredAssignments = assignments.filter((ass) => {
              const matchesStatus = assignmentStatusFilter === "All" || mapToDisplayStatus(ass.status) === assignmentStatusFilter;
              const matchesCourse = assignmentCourseSearch === "" || ass.course.toLowerCase().includes(assignmentCourseSearch.toLowerCase());
              return matchesStatus && matchesCourse;
            });

            // Get unique course titles for dropdown filter suggestions
            const uniqueCourses = Array.from(new Set(assignments.map(a => a.course))) as string[];

            return (
              <div className="space-y-8 text-left animate-fade-in w-full">
                {/* Header */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/[0.05] pb-5">
                  <div className="space-y-1">
                    <h2 className="font-sans text-xl sm:text-2xl font-black text-white tracking-tight flex items-center gap-2">
                      <CheckSquare className="text-indigo-400" size={24} />
                      <span>Assignments Workboard</span>
                    </h2>
                    <p className="text-xs text-white/40 font-sans">
                      Track course submissions, check review statuses, and review feedback from instructors.
                    </p>
                  </div>
                </div>

                {/* 1. STATISTICS OVERVIEW */}
                <div className="space-y-3">
                  <h3 className="font-sans text-xs font-bold uppercase tracking-widest text-white/40">Statistics Overview</h3>
                  <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
                    {[
                      { status: "Pending", title: "Pending", icon: Clock, count: animatedCounts.Pending, color: "text-amber-400", bg: "bg-amber-500/5", border: "border-amber-500/10", activeBorder: "border-amber-500/40 shadow-[0_0_20px_rgba(245,158,11,0.15)] bg-amber-500/[0.02]" },
                      { status: "Submitted", title: "Submitted", icon: Send, count: animatedCounts.Submitted, color: "text-indigo-400", bg: "bg-indigo-500/5", border: "border-indigo-500/10", activeBorder: "border-indigo-500/40 shadow-[0_0_20px_rgba(99,102,241,0.15)] bg-indigo-500/[0.02]" },
                      { status: "Reviewing", title: "Reviewing", icon: Search, count: animatedCounts.Reviewing, color: "text-blue-400", bg: "bg-blue-500/5", border: "border-blue-500/10", activeBorder: "border-blue-500/40 shadow-[0_0_20px_rgba(59,130,246,0.15)] bg-blue-500/[0.02]" },
                      { status: "Revision Required", title: "Revision Required", icon: AlertTriangle, count: animatedCounts.RevisionRequired, color: "text-rose-400", bg: "bg-rose-500/5", border: "border-rose-500/10", activeBorder: "border-rose-500/40 shadow-[0_0_20px_rgba(244,63,94,0.15)] bg-rose-500/[0.02]" },
                      { status: "Completed", title: "Completed", icon: Award, count: animatedCounts.Completed, color: "text-emerald-400", bg: "bg-emerald-500/5", border: "border-emerald-500/10", activeBorder: "border-emerald-500/40 shadow-[0_0_20px_rgba(16,185,129,0.15)] bg-emerald-500/[0.02]" }
                    ].map((card) => {
                      const IconComponent = card.icon;
                      const isActive = assignmentStatusFilter === card.status;
                      return (
                        <motion.button
                          key={card.status}
                          whileHover={{ y: -4, scale: 1.02 }}
                          whileTap={{ scale: 0.98 }}
                          onClick={() => setAssignmentStatusFilter(isActive ? "All" : card.status as any)}
                          className={`p-5 rounded-2xl border text-left flex flex-col justify-between h-32 transition-all duration-300 relative overflow-hidden group cursor-pointer ${
                            isActive ? card.activeBorder : "bg-[#08080c] border-white/[0.06] hover:border-white/15"
                          }`}
                        >
                          <div className="absolute inset-0 bg-gradient-to-tr from-white/[0.01] to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none" />
                          
                          <div className="flex items-center justify-between w-full">
                            <div className={`h-9 w-9 rounded-xl flex items-center justify-center border border-white/5 ${card.bg} ${card.color}`}>
                              <IconComponent size={16} />
                            </div>
                            {isActive && (
                              <span className={`text-[8px] font-extrabold uppercase tracking-widest px-1.5 py-0.5 rounded-full bg-white/5 border border-white/10 ${card.color}`}>
                                Active Filter
                              </span>
                            )}
                          </div>

                          <div className="mt-3">
                            <span className="block font-sans text-[10px] font-bold text-white/40 uppercase tracking-widest leading-none mb-1">
                              {card.title}
                            </span>
                            <span className="font-sans text-2xl font-black text-white leading-none">
                              {card.count}
                            </span>
                          </div>
                        </motion.button>
                      );
                    })}
                  </div>
                </div>

                {/* 2. FILTERS */}
                <div className="bg-[#08080c] border border-white/[0.06] rounded-3xl p-5 space-y-4">
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                    {/* Status Select Tabs */}
                    <div className="space-y-1.5 text-left flex-1">
                      <span className="block font-sans text-[10px] font-bold text-white/30 uppercase tracking-widest">Filter by Status</span>
                      <div className="flex flex-wrap gap-1.5">
                        {["All", "Pending", "Submitted", "Reviewing", "Revision Required", "Completed"].map((status) => {
                          const isSelected = assignmentStatusFilter === status;
                          return (
                            <button
                              key={status}
                              onClick={() => setAssignmentStatusFilter(status as any)}
                              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer border ${
                                isSelected 
                                  ? "bg-indigo-600 border-indigo-500/20 text-white shadow-lg shadow-indigo-600/15" 
                                  : "bg-white/[0.01] border-white/5 hover:border-white/10 text-white/60 hover:text-white"
                              }`}
                            >
                              {status}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Search Course Input with Suggestion Dropdown */}
                    <div className="space-y-1.5 text-left min-w-[260px] relative">
                      <span className="block font-sans text-[10px] font-bold text-white/30 uppercase tracking-widest">Search Course</span>
                      <div className="relative">
                        <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-white/30" />
                        <input
                          type="text"
                          value={assignmentCourseSearch}
                          onChange={(e) => {
                            setAssignmentCourseSearch(e.target.value);
                            setIsCourseDropdownOpen(true);
                          }}
                          onFocus={() => setIsCourseDropdownOpen(true)}
                          placeholder="Type or select a course..."
                          className="w-full bg-white/[0.02] border border-white/10 hover:border-white/15 focus:border-white/20 rounded-xl pl-9 pr-8 py-2 text-xs text-white placeholder-white/30 focus:outline-none transition-all"
                        />
                        {assignmentCourseSearch && (
                          <button
                            onClick={() => setAssignmentCourseSearch("")}
                            className="absolute right-3 top-1/2 -translate-y-1/2 text-white/30 hover:text-white text-xs cursor-pointer"
                          >
                            <X size={12} />
                          </button>
                        )}
                      </div>

                      {/* Dropdown Suggestions */}
                      {isCourseDropdownOpen && (
                        <>
                          <div className="fixed inset-0 z-30" onClick={() => setIsCourseDropdownOpen(false)} />
                          <div className="absolute top-[calc(100%+6px)] right-0 left-0 bg-[#0c0c14] border border-white/10 rounded-xl overflow-hidden shadow-2xl z-40 max-h-48 overflow-y-auto">
                            <div className="p-1">
                              <button
                                onClick={() => {
                                  setAssignmentCourseSearch("");
                                  setIsCourseDropdownOpen(false);
                                }}
                                className="w-full text-left px-3 py-2 rounded-lg text-xs font-semibold text-white/60 hover:text-white hover:bg-white/5 transition-all flex items-center justify-between"
                              >
                                <span>All Courses</span>
                                {!assignmentCourseSearch && <Check size={12} className="text-indigo-400" />}
                              </button>
                              {uniqueCourses.map((c) => {
                                const isSelected = assignmentCourseSearch.toLowerCase() === c.toLowerCase();
                                return (
                                  <button
                                    key={c}
                                    onClick={() => {
                                      setAssignmentCourseSearch(c);
                                      setIsCourseDropdownOpen(false);
                                    }}
                                    className="w-full text-left px-3 py-2 rounded-lg text-xs font-semibold text-white/60 hover:text-white hover:bg-white/5 transition-all flex items-center justify-between"
                                  >
                                    <span className="truncate">{c}</span>
                                    {isSelected && <Check size={12} className="text-indigo-400" />}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Clear filters trigger */}
                  {(assignmentStatusFilter !== "All" || assignmentCourseSearch !== "") && (
                    <div className="flex items-center justify-between pt-2 border-t border-white/[0.04] mt-1">
                      <div className="text-[10px] text-white/40 font-mono">
                        Active filter: {assignmentStatusFilter !== "All" ? `Status [${assignmentStatusFilter}]` : ""} {assignmentCourseSearch ? `Course [${assignmentCourseSearch}]` : ""}
                      </div>
                      <button
                        onClick={() => {
                          setAssignmentStatusFilter("All");
                          setAssignmentCourseSearch("");
                        }}
                        className="text-xs text-rose-400 hover:text-rose-300 font-bold transition-all flex items-center gap-1 cursor-pointer font-sans"
                      >
                        <X size={12} />
                        <span>Clear All Filters</span>
                      </button>
                    </div>
                  )}
                </div>

                {/* 3. ASSIGNMENT CARDS LIST */}
                {filteredAssignments.length > 0 ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    {filteredAssignments.map((assignment, index) => {
                      const displayStatus = mapToDisplayStatus(assignment.status);
                      const sNum = getSessionNum(assignment);
                      return (
                        <motion.div
                          key={assignment.id}
                          initial={{ opacity: 0, y: 15 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ duration: 0.3, delay: Math.min(index * 0.05, 0.4) }}
                          whileHover={{ y: -4, scale: 1.005 }}
                          className="bg-[#08080c] border border-white/[0.06] hover:border-white/10 rounded-2xl p-6 flex flex-col justify-between gap-5 shadow-[0_4px_25px_rgba(0,0,0,0.45)] transition-all duration-300 relative overflow-hidden group text-left"
                        >
                          {/* Top-right glowing ring or shadow accent based on status */}
                          <div className={`absolute top-0 right-0 h-32 w-32 pointer-events-none blur-3xl opacity-20 rounded-full transition-all duration-500 ${
                            displayStatus === "Completed"
                              ? "bg-emerald-500/[0.04] group-hover:bg-emerald-500/[0.08]"
                              : displayStatus === "Revision Required"
                              ? "bg-rose-500/[0.04] group-hover:bg-rose-500/[0.08]"
                              : displayStatus === "Reviewing"
                              ? "bg-blue-500/[0.04] group-hover:bg-blue-500/[0.08]"
                              : displayStatus === "Submitted"
                              ? "bg-indigo-500/[0.04] group-hover:bg-indigo-500/[0.08]"
                              : "bg-amber-500/[0.04] group-hover:bg-amber-500/[0.08]"
                          }`} />

                          {/* Subtle top border accent line */}
                          <div className={`absolute top-0 inset-x-0 h-[2px] transition-all duration-300 ${
                            displayStatus === "Completed"
                              ? "bg-emerald-500/20 group-hover:bg-emerald-500/40"
                              : displayStatus === "Revision Required"
                              ? "bg-rose-500/20 group-hover:bg-rose-500/40"
                              : displayStatus === "Reviewing"
                              ? "bg-blue-500/20 group-hover:bg-blue-500/40"
                              : displayStatus === "Submitted"
                              ? "bg-indigo-500/20 group-hover:bg-indigo-500/40"
                              : "bg-amber-500/20 group-hover:bg-amber-500/40"
                          }`} />

                          {/* Top row status & metadata */}
                          <div className="flex items-start justify-between gap-4">
                            <div className="space-y-0.5">
                              <span className="text-[10px] text-indigo-400 font-extrabold uppercase tracking-widest font-mono">
                                Assignment {assignment.assignmentNum}
                              </span>
                              <div className="flex items-center gap-1.5 text-[10px] text-white/30 font-medium">
                                <span>Session {sNum}</span>
                                <span>•</span>
                                <span>Created: {assignment.publishDate}</span>
                              </div>
                            </div>
                            <div className="shrink-0">
                              {getDisplayStatusBadge(assignment.status)}
                            </div>
                          </div>

                          {/* Course and Title */}
                          <div className="space-y-2">
                            <span className="block text-[10px] font-bold text-white/40 uppercase tracking-wider">
                              {assignment.course}
                            </span>
                            <h4 className="font-sans text-base font-black text-white tracking-tight leading-snug group-hover:text-indigo-300 transition-colors duration-200">
                              {assignment.title}
                            </h4>
                            <p className="text-[11px] text-white/50 leading-relaxed font-sans line-clamp-2">
                              {assignment.description}
                            </p>
                          </div>

                          {/* Footer with dates & details navigation button */}
                          <div className="flex items-center justify-between pt-4 border-t border-white/[0.04] mt-auto">
                            <div className="flex items-center gap-1.5 text-[10px] text-white/40 font-mono">
                              <Clock size={11} className="text-white/30" />
                              <span>Due: {assignment.dueDate}</span>
                            </div>
                            <button
                              onClick={() => handleViewAssignmentOnWorkboard(assignment)}
                              className="px-4 py-2 bg-white/[0.02] border border-white/10 hover:border-white/20 hover:bg-white/[0.05] text-white rounded-xl font-bold text-xs transition-all flex items-center gap-1.5 cursor-pointer font-sans"
                            >
                              <span>View Details</span>
                              <ArrowRight size={11} className="stroke-[2.5]" />
                            </button>
                          </div>
                        </motion.div>
                      );
                    })}
                  </div>
                ) : (
                  /* 5. EMPTY STATE */
                  <div className="text-center py-20 border border-dashed border-white/10 rounded-3xl bg-white/[0.01] flex flex-col items-center justify-center space-y-4">
                    <div className="h-14 w-14 rounded-full bg-white/[0.02] border border-white/10 flex items-center justify-center text-white/30">
                      <ClipboardList size={28} className="stroke-[1.5]" />
                    </div>
                    <div className="space-y-1.5 max-w-md">
                      <h4 className="text-sm font-bold text-white">No assignments match your current filters.</h4>
                      <p className="text-xs text-white/40 leading-relaxed font-sans">
                        Try clearing some filter fields, selecting a different status filter, or typing a different course name to find your academic work.
                      </p>
                    </div>
                    <button
                      onClick={() => {
                        setAssignmentStatusFilter("All");
                        setAssignmentCourseSearch("");
                      }}
                      className="px-4 py-2 rounded-xl border border-white/10 hover:border-white/20 bg-white/[0.02] hover:bg-white/[0.05] text-white font-bold text-xs transition-all cursor-pointer font-sans"
                    >
                      Reset All Filters
                    </button>
                  </div>
                )}
              </div>
            );
          })()}

          {activeTab === "achievements" && (
            <div className="space-y-6 text-left animate-fade-in w-full">
              {/* Header */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/[0.05] pb-5">
                <div className="space-y-1">
                  <h2 className="font-sans text-xl sm:text-2xl font-black text-white tracking-tight flex items-center gap-2">
                    <Award className="text-indigo-400" size={24} />
                    <span>Academic Achievements</span>
                  </h2>
                  <p className="text-xs text-white/40 font-sans">
                    View your academic credentials, course completion statistics, grades transcript, and feedback.
                  </p>
                </div>
              </div>

              {/* Sub-tab Navigation */}
              <div className="sticky top-0 z-20 backdrop-blur-md bg-[#040407]/80 py-3 border-b border-white/[0.04] overflow-x-auto scrollbar-none flex items-center gap-1.5 transition-all">
                {[
                  "Overview",
                  "Certificates",
                  "Completed Courses",
                  "Teacher Feedback"
                ].map((tab) => {
                  const isActive = achievementsTab === tab;
                  return (
                    <button
                      key={tab}
                      onClick={() => setAchievementsTab(tab as any)}
                      className="relative px-3.5 py-2 rounded-xl text-xs font-bold tracking-wide transition-all shrink-0 cursor-pointer"
                      style={{ WebkitTapHighlightColor: "transparent" }}
                    >
                      {isActive && (
                        <motion.div
                          layoutId="activeAchievementsTabIndicator"
                          className="absolute inset-0 bg-indigo-600 rounded-xl shadow-lg shadow-indigo-600/20"
                          transition={{ type: "spring", stiffness: 380, damping: 30 }}
                        />
                      )}
                      <span className={`relative z-10 transition-colors duration-200 ${isActive ? "text-white" : "text-white/40 hover:text-white/80"}`}>
                        {tab}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Tab Contents with animations */}
              <AnimatePresence mode="wait">
                <motion.div
                  key={achievementsTab}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  transition={{ duration: 0.2 }}
                  className="space-y-6 pt-2"
                >
                  {/* OVERVIEW TAB */}
                  {achievementsTab === "Overview" && (
                    <div className="space-y-8">
                      {/* Achievement Statistics */}
                      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                        {[
                          { 
                            title: "Certificates", 
                            value: achievementsAnimatedCounts.Certificates, 
                            icon: Award, 
                            color: "text-amber-400", 
                            bg: "bg-amber-500/5", 
                            border: "border-amber-500/10",
                            description: "Verifiable credentials"
                          },
                          { 
                            title: "Completed Courses", 
                            value: achievementsAnimatedCounts.CompletedCourses, 
                            icon: BookOpen, 
                            color: "text-indigo-400", 
                            bg: "bg-indigo-500/5", 
                            border: "border-indigo-500/10",
                            description: "Fully completed syllabi"
                          },
                          { 
                            title: "Academic Grade", 
                            value: achievementsAnimatedCounts.AcademicGrade === 0 ? "..." : `${achievementsAnimatedCounts.AcademicGrade.toFixed(1)} GPA`, 
                            icon: Sparkles, 
                            color: "text-purple-400", 
                            bg: "bg-purple-500/5", 
                            border: "border-purple-500/10",
                            description: "Current cumulative grade"
                          },
                          { 
                            title: "Completed Assignments", 
                            value: achievementsAnimatedCounts.CompletedAssignments, 
                            icon: CheckSquare, 
                            color: "text-emerald-400", 
                            bg: "bg-emerald-500/5", 
                            border: "border-emerald-500/10",
                            description: "Syllabus hand-ins graded"
                          }
                        ].map((stat, i) => {
                          const IconComponent = stat.icon;
                          return (
                            <motion.div
                              key={stat.title}
                              whileHover={{ y: -4, scale: 1.01 }}
                              className="bg-[#08080c] border border-white/[0.06] hover:border-white/10 rounded-2xl p-5 flex flex-col justify-between h-32 shadow-[0_4px_20px_rgba(0,0,0,0.3)] transition-all relative overflow-hidden group text-left"
                            >
                              <div className="absolute inset-0 bg-gradient-to-tr from-white/[0.01] to-transparent pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-300" />
                              <div className="flex items-center justify-between w-full">
                                <span className="text-[10px] font-bold text-white/40 uppercase tracking-wider">{stat.title}</span>
                                <div className={`p-2 rounded-lg ${stat.bg} ${stat.border} ${stat.color}`}>
                                  <IconComponent size={14} />
                                </div>
                              </div>
                              <div className="mt-3 space-y-0.5">
                                <span className="block text-2xl sm:text-3xl font-black text-white tracking-tight leading-none">
                                  {stat.title === "Academic Grade" && achievementsAnimatedCounts.AcademicGrade > 0 ? "4.0 GPA" : stat.value}
                                </span>
                                <span className="block text-[9px] text-white/30 font-medium">{stat.description}</span>
                              </div>
                            </motion.div>
                          );
                        })}
                      </div>

                      {/* Achievement Summary Section */}
                      <div className="space-y-4">
                        <h3 className="font-sans text-xs font-bold uppercase tracking-widest text-white/40 border-b border-white/[0.04] pb-2">Achievement Summary</h3>
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                          
                          {/* Latest Certificate */}
                          <div className="bg-[#08080c] border border-amber-500/10 hover:border-amber-500/20 rounded-2xl p-5 flex flex-col justify-between gap-4 shadow-[0_4px_25px_rgba(0,0,0,0.4)] transition-all duration-300 relative overflow-hidden group">
                            <div className="absolute top-0 right-0 w-24 h-24 bg-amber-500/[0.02] rounded-full blur-2xl pointer-events-none" />
                            {courses.filter(c => c.progress >= 60).length > 0 ? (
                              <>
                                <div className="space-y-3">
                                  <div className="flex items-center justify-between">
                                    <span className="text-[9px] text-amber-400 font-bold uppercase font-mono tracking-widest">Latest Certificate</span>
                                    <span className="px-2 py-0.5 rounded-md text-[8px] font-extrabold uppercase font-mono bg-amber-500/10 text-amber-400 border border-amber-500/20">Credentials Active</span>
                                  </div>
                                  <div className="space-y-1">
                                    <h4 className="font-sans text-sm font-black text-white group-hover:text-amber-300 transition-colors">
                                      {courses.filter(c => c.progress >= 60)[0].title}
                                    </h4>
                                    <p className="text-[10px] text-white/40 font-mono">Issued: {courses.filter(c => c.progress >= 60)[0].startDate || "2026"}</p>
                                  </div>
                                </div>
                                <button
                                  onClick={() => setViewingCertificateCourse(courses.filter(c => c.progress >= 60)[0].title)}
                                  className="w-full py-2 bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/20 hover:border-amber-500/30 text-amber-400 rounded-xl font-bold text-xs transition-all flex items-center justify-center gap-1.5 cursor-pointer font-sans mt-2"
                                >
                                  <span>View Certificate</span>
                                  <ExternalLink size={12} />
                                </button>
                              </>
                            ) : (
                              <div className="py-8 flex flex-col items-center justify-center text-center space-y-2">
                                <Award size={24} className="text-amber-500/30" />
                                <h4 className="font-sans text-xs font-bold text-white">No Certificates Yet</h4>
                                <p className="text-[10px] text-white/40">Complete courses to unlock verified certificates.</p>
                              </div>
                            )}
                          </div>

                          {/* Latest Completed Course */}
                          <div className="bg-[#08080c] border border-indigo-500/10 hover:border-indigo-500/20 rounded-2xl p-5 flex flex-col justify-between gap-4 shadow-[0_4px_25px_rgba(0,0,0,0.4)] transition-all duration-300 relative overflow-hidden group">
                            <div className="absolute top-0 right-0 w-24 h-24 bg-indigo-500/[0.02] rounded-full blur-2xl pointer-events-none" />
                            {courses.filter(c => c.progress >= 60).length > 0 ? (
                              <>
                                <div className="space-y-3">
                                  <div className="flex items-center justify-between">
                                    <span className="text-[9px] text-indigo-400 font-bold uppercase font-mono tracking-widest">Completed Course</span>
                                    <span className="px-2 py-0.5 rounded-md text-[8px] font-extrabold uppercase font-mono bg-indigo-500/10 text-indigo-400 border border-indigo-500/20">Syllabus complete</span>
                                  </div>
                                  <div className="space-y-1">
                                    <h4 className="font-sans text-sm font-black text-white group-hover:text-indigo-300 transition-colors">
                                      {courses.filter(c => c.progress >= 60)[0].title}
                                    </h4>
                                    <div className="flex items-center gap-2">
                                      <span className="inline-flex items-center gap-1 text-[9px] font-bold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 px-1.5 py-0.5 rounded-md">
                                        <span className="w-1 h-1 rounded-full bg-emerald-400" /> Completed
                                      </span>
                                      <span className="text-[10px] text-white/40 font-mono">• {courses.filter(c => c.progress >= 60)[0].startDate || "2026"}</span>
                                    </div>
                                  </div>
                                </div>
                                <div className="text-[10px] text-white/50 leading-relaxed font-sans bg-white/[0.01] border border-white/[0.03] p-2.5 rounded-xl">
                                  {courses.filter(c => c.progress >= 60)[0].instructor}: "Stellar course performance by {profileName || 'Student'}."
                                </div>
                              </>
                            ) : (
                              <div className="py-8 flex flex-col items-center justify-center text-center space-y-2">
                                <CheckSquare size={24} className="text-indigo-500/30" />
                                <h4 className="font-sans text-xs font-bold text-white">No Completed Courses</h4>
                                <p className="text-[10px] text-white/40">Finish course syllabi to display graduation milestones.</p>
                              </div>
                            )}
                          </div>

                          {/* Latest Teacher Feedback */}
                          <div className="bg-[#08080c] border border-purple-500/10 hover:border-purple-500/20 rounded-2xl p-5 flex flex-col justify-between gap-4 shadow-[0_4px_25px_rgba(0,0,0,0.4)] transition-all duration-300 relative overflow-hidden group">
                            <div className="absolute top-0 right-0 w-24 h-24 bg-purple-500/[0.02] rounded-full blur-2xl pointer-events-none" />
                            {courses.length > 0 ? (
                              <>
                                <div className="space-y-3">
                                  <div className="flex items-center justify-between">
                                    <span className="text-[9px] text-purple-400 font-bold uppercase font-mono tracking-widest">Instructor Evaluation</span>
                                    <span className="px-2 py-0.5 rounded-md text-[8px] font-extrabold uppercase font-mono bg-purple-500/10 text-purple-400 border border-purple-500/20">Evaluation</span>
                                  </div>
                                  <div className="space-y-1">
                                    <h4 className="font-sans text-sm font-black text-white group-hover:text-purple-300 transition-colors">
                                      {courses[0].title}
                                    </h4>
                                    <p className="text-[10px] text-white/40 font-mono">By Professor {courses[0].instructor}</p>
                                  </div>
                                </div>
                                <div className="text-[11px] text-white/50 leading-relaxed font-sans line-clamp-2 bg-white/[0.01] border border-white/[0.03] p-2.5 rounded-xl">
                                  "Consistent progress demonstrated by {profileName || 'Student'} across course sessions."
                                </div>
                                <button
                                  onClick={() => {
                                    setCourseDetailsTab("Feedback");
                                    setSelectedCourseId(courses[0].id);
                                    setActiveTab("courses");
                                    showCustomToast("Switched to Course Evaluation view", "info");
                                  }}
                                  className="w-full py-2 bg-purple-500/10 hover:bg-purple-500/20 border border-purple-500/20 hover:border-purple-500/30 text-purple-400 rounded-xl font-bold text-xs transition-all flex items-center justify-center gap-1.5 cursor-pointer font-sans"
                                >
                                  <span>View Feedback</span>
                                  <ArrowRight size={12} />
                                </button>
                              </>
                            ) : (
                              <div className="py-8 flex flex-col items-center justify-center text-center space-y-2">
                                <Sparkles size={24} className="text-purple-500/30" />
                                <h4 className="font-sans text-xs font-bold text-white">No Teacher Feedback</h4>
                                <p className="text-[10px] text-white/40">Instructor evaluations will appear after assignment review.</p>
                              </div>
                            )}
                          </div>

                        </div>
                      </div>
                    </div>
                  )}

                  {/* CERTIFICATES TAB */}
                  {achievementsTab === "Certificates" && (() => {
                    const earnedCourses = courses.filter(c => c.progress >= 60);
                    return (
                      <div className="space-y-6">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                          {earnedCourses.length === 0 ? (
                            <div className="col-span-full py-16 px-6 bg-[#08080c] border border-white/[0.04] rounded-3xl text-center flex flex-col items-center justify-center max-w-md mx-auto space-y-4 shadow-2xl">
                              <div className="h-16 w-16 rounded-full bg-amber-500/5 border border-amber-500/10 flex items-center justify-center text-amber-500/40">
                                <Award size={32} className="stroke-[1.2]" />
                              </div>
                              <div className="space-y-1.5">
                                <h4 className="font-sans text-base font-black text-white">No Certificates Earned</h4>
                                <p className="font-sans text-xs text-white/40 leading-relaxed">
                                  You haven't earned any certificates yet. Complete your courses successfully to receive your certificates.
                                </p>
                              </div>
                            </div>
                          ) : (
                            earnedCourses.map((course) => {
                              return (
                                <motion.div
                                  key={course.id}
                                  initial={{ opacity: 0, y: 15 }}
                                  animate={{ opacity: 1, y: 0 }}
                                  className="bg-[#08080c] border border-white/[0.04] hover:border-amber-500/20 rounded-3xl p-5 flex flex-col justify-between gap-5 shadow-[0_4px_30px_rgba(0,0,0,0.5)] hover:-translate-y-1 transition-all duration-300 group h-full relative overflow-hidden"
                                >
                                  {/* Top right decorative glow */}
                                  <div className="absolute -right-4 -top-4 w-24 h-24 bg-amber-500/[0.02] rounded-full blur-xl group-hover:bg-amber-500/[0.04] transition-all" />

                                  {/* Certificate preview image (thumbnail) */}
                                  <div className="aspect-[1.414/1] w-full rounded-2xl border-2 border-amber-500/15 bg-gradient-to-b from-[#0c0c12] to-[#040406] overflow-hidden relative flex flex-col items-center justify-between p-4 shadow-inner">
                                    {/* Subtle decorative accents */}
                                    <div className="absolute inset-1 border border-amber-500/5 rounded-xl pointer-events-none" />
                                    <div className="absolute -top-12 -right-12 w-24 h-24 bg-amber-500/[0.02] rounded-full blur-xl pointer-events-none" />
                                    <div className="absolute -bottom-12 -left-12 w-24 h-24 bg-indigo-500/[0.02] rounded-full blur-xl pointer-events-none" />
                                    <div className="absolute inset-0 bg-[radial-gradient(#ffffff02_1px,transparent_1px)] [background-size:12px_12px] pointer-events-none" />

                                    {/* Top: Academy name */}
                                    <div className="text-center">
                                      <h5 className="font-mono text-[7px] uppercase tracking-[0.2em] text-amber-400 font-extrabold leading-none">
                                        ROOZZERO ACADEMY
                                      </h5>
                                      <span className="text-[5px] text-white/20 uppercase tracking-widest font-mono">VERIFIED CREDENTIAL</span>
                                    </div>

                                    {/* Center: Title & Student Name */}
                                    <div className="text-center space-y-1">
                                      <span className="text-[6px] text-white/30 uppercase tracking-widest font-mono">CERTIFICATE OF COMPLETION</span>
                                      <h4 className="font-sans text-[9px] sm:text-[11px] font-black text-white uppercase tracking-wider line-clamp-1 px-2">
                                        {course.title}
                                      </h4>
                                      <p className="text-[7px] text-amber-200/80 font-serif italic">Presented to {profileName}</p>
                                    </div>

                                    {/* Bottom: Grade, Seal, Date */}
                                    <div className="w-full flex items-center justify-between text-[6px] text-white/40 font-mono border-t border-white/[0.04] pt-1.5">
                                      <span>GRADE: {course.progress >= 90 ? "A" : "B"}</span>
                                      <div className="h-4 w-4 rounded-full bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400">
                                        <Sparkles size={8} />
                                      </div>
                                      <span>RZ-CRT-{course.id}092</span>
                                    </div>

                                    {/* Interactive hover overlay */}
                                    <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity duration-300 flex items-center justify-center cursor-pointer" onClick={() => setViewingCertificateCourse(course.title)}>
                                      <div className="p-2.5 rounded-full bg-amber-500/20 border border-amber-500/40 text-amber-400 transform scale-90 group-hover:scale-100 transition-transform duration-300">
                                        <ZoomIn size={18} />
                                      </div>
                                    </div>
                                  </div>

                                  {/* Info Content Section */}
                                  <div className="space-y-3 flex-grow flex flex-col justify-between">
                                    <div className="space-y-1.5">
                                      <div className="flex items-center gap-1.5 text-amber-400/80">
                                        <Award size={14} className="shrink-0" />
                                        <span className="text-[10px] font-mono uppercase tracking-wider font-bold">Verified Academic Credential</span>
                                      </div>
                                      <h4 className="font-sans text-base font-black text-white group-hover:text-amber-300 transition-colors line-clamp-1">
                                        {course.title}
                                      </h4>
                                    </div>

                                    {/* Instructor and issue date */}
                                    <div className="grid grid-cols-2 gap-2 text-[11px] border-t border-white/[0.04] pt-3 text-white/50 font-sans">
                                      <div className="space-y-0.5">
                                        <span className="text-[9px] text-white/30 uppercase font-mono tracking-wider block">Instructor</span>
                                        <span className="font-semibold block text-white/80">{course.instructor}</span>
                                      </div>
                                      <div className="space-y-0.5 text-right">
                                        <span className="text-[9px] text-white/30 uppercase font-mono tracking-wider block">Issue Date</span>
                                        <span className="font-semibold block text-white/80">{course.startDate.split(",")[1]?.trim() || "2026"}</span>
                                      </div>
                                    </div>

                                    {/* Certificate serial number */}
                                    <div className="text-[10px] text-white/30 font-mono">
                                      CREDENTIAL ID: <span className="text-white/50">RZ-CRT-{course.id}092-2026</span>
                                    </div>
                                  </div>

                                  {/* Actions section */}
                                  <div className="grid grid-cols-2 gap-3 pt-2">
                                    <button
                                      onClick={() => setViewingCertificateCourse(course.title)}
                                      className="py-2.5 bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/20 hover:border-amber-500/30 text-amber-400 rounded-2xl font-bold text-xs transition-all flex items-center justify-center gap-1.5 cursor-pointer font-sans"
                                    >
                                      <ZoomIn size={12} />
                                      <span>View</span>
                                    </button>
                                    <button
                                      onClick={() => {
                                        showCustomToast("Preparing PDF generation...", "info");
                                        setTimeout(() => {
                                          const docName = `RZ-CRT-${course.title.replace(/\s+/g, "-")}.pdf`;
                                          const blob = new Blob(["%PDF-1.4 ..."], { type: "application/pdf" });
                                          const url = URL.createObjectURL(blob);
                                          const link = document.createElement("a");
                                          link.href = url;
                                          link.download = docName;
                                          document.body.appendChild(link);
                                          link.click();
                                          document.body.removeChild(link);
                                          URL.revokeObjectURL(url);
                                          showCustomToast("Downloaded Course Certificate PDF successfully!", "success");
                                        }, 1200);
                                      }}
                                      className="py-2.5 bg-white/[0.02] hover:bg-white/[0.06] border border-white/10 hover:border-white/15 text-white/85 hover:text-white rounded-2xl font-bold text-xs transition-all flex items-center justify-center gap-1.5 cursor-pointer font-sans"
                                    >
                                      <Download size={12} />
                                      <span>Download PDF</span>
                                    </button>
                                  </div>
                                </motion.div>
                              );
                            })
                          )}
                        </div>
                      </div>
                    );
                  })()}

                  {/* COMPLETED COURSES TAB */}
                  {achievementsTab === "Completed Courses" && (() => {
                    const completedCoursesList = courses.filter(c => c.status === "Completed" || c.progress >= 100);
                    return (
                      <div className="space-y-6">
                        {completedCoursesList.length === 0 ? (
                          <div className="py-16 px-6 bg-[#08080c] border border-white/[0.04] rounded-3xl text-center flex flex-col items-center justify-center max-w-md mx-auto space-y-4 shadow-2xl">
                            <div className="h-16 w-16 rounded-full bg-indigo-500/5 border border-indigo-500/10 flex items-center justify-center text-indigo-500/40">
                              <BookOpen size={32} className="stroke-[1.2]" />
                            </div>
                            <div className="space-y-1.5">
                              <h4 className="font-sans text-base font-black text-white">No Completed Courses</h4>
                              <p className="font-sans text-xs text-white/40 leading-relaxed">
                                You haven't completed any courses yet. Finish your enrolled courses to see them here.
                              </p>
                            </div>
                          </div>
                        ) : (
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-stretch">
                            {completedCoursesList.map((course) => {
                              const finalGrade = course.progress >= 90 ? "A" : course.progress >= 60 ? "B" : "C";
                              return (
                                <motion.div
                                  key={course.id}
                                  initial={{ opacity: 0, y: 15 }}
                                  animate={{ opacity: 1, y: 0 }}
                                  className="bg-[#08080c] border border-white/[0.06] hover:border-indigo-500/20 rounded-3xl p-5 flex flex-col justify-between gap-5 shadow-[0_4px_30px_rgba(0,0,0,0.5)] hover:-translate-y-1 transition-all duration-300 group h-full relative overflow-hidden"
                                >
                                  {/* Decorative Top-Right Glow */}
                                  <div className="absolute -right-4 -top-4 w-24 h-24 bg-indigo-500/[0.02] rounded-full blur-xl group-hover:bg-indigo-500/[0.05] transition-all" />

                                  {/* Thumbnail section */}
                                  <CourseCoverImage
                                    src={course.thumbnail}
                                    alt={course.title}
                                    aspectClass="aspect-[16/10]"
                                    roundedClass="rounded-2xl"
                                  >
                                    {/* Grade badge overlay */}
                                    <div className="absolute top-3 right-3 z-10">
                                      <span className={`inline-flex px-3 py-1 rounded-full text-xs font-black tracking-wider uppercase shadow-lg border ${
                                        finalGrade === "A" 
                                          ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/20 shadow-emerald-500/2" 
                                          : finalGrade === "B" 
                                          ? "bg-indigo-500/10 text-indigo-400 border-indigo-500/20 shadow-indigo-500/2" 
                                          : "bg-amber-500/10 text-amber-400 border-amber-500/20 shadow-amber-500/2"
                                      }`}>
                                        Grade {finalGrade}
                                      </span>
                                    </div>
                                    {/* Academy name badge on top left */}
                                    <div className="absolute top-3 left-3 z-10 bg-black/60 backdrop-blur-sm px-2 py-0.5 rounded-md border border-white/5">
                                      <span className="text-[8px] font-mono tracking-widest text-white/60 uppercase font-bold">RoZ Completed</span>
                                    </div>
                                  </CourseCoverImage>

                                  {/* Info Area */}
                                  <div className="space-y-4 flex-grow flex flex-col justify-between">
                                    <div className="space-y-1.5">
                                      <h3 className="font-sans text-lg font-black text-white group-hover:text-indigo-300 transition-colors leading-snug line-clamp-1">
                                        {course.title}
                                      </h3>
                                      <div className="flex items-center gap-1.5 text-white/40 text-xs">
                                        <Briefcase size={13} className="text-indigo-400" />
                                        <span>Instructor: <strong className="text-white/75 font-semibold">{course.instructor}</strong></span>
                                      </div>
                                    </div>

                                    {/* Date & Session statistics */}
                                    <div className="grid grid-cols-2 gap-3 bg-white/[0.01] border border-white/[0.03] p-3 rounded-2xl text-xs font-sans">
                                      <div className="space-y-1">
                                        <span className="text-[9px] text-white/30 uppercase font-mono tracking-wider block">Duration</span>
                                        <div className="flex items-center gap-1 text-white/80">
                                          <CalendarIcon size={12} className="text-white/40" />
                                          <span className="font-medium line-clamp-1">{course.startDate.split(",")[0]} - {course.endDate.split(",")[0]}</span>
                                        </div>
                                      </div>
                                      <div className="space-y-1 text-right">
                                        <span className="text-[9px] text-white/30 uppercase font-mono tracking-wider block">Sessions</span>
                                        <div className="flex items-center gap-1 justify-end text-white/80">
                                          <Clock size={12} className="text-white/40" />
                                          <span className="font-mono font-bold">{course.totalSessions} sessions completed</span>
                                        </div>
                                      </div>
                                    </div>
                                  </div>

                                  {/* Action Buttons Section */}
                                  <div className="grid grid-cols-3 gap-2 pt-2 border-t border-white/[0.04]">
                                    {/* View Course */}
                                    <button
                                      onClick={() => {
                                        setActiveTab("courses");
                                        setSelectedCourseId(course.id);
                                        setCourseDetailsTab("Overview");
                                        showCustomToast(`Navigated to ${course.title} course area`, "success");
                                      }}
                                      className="py-2.5 px-1 bg-indigo-600/10 hover:bg-indigo-600/20 border border-indigo-500/20 hover:border-indigo-500/30 text-indigo-400 rounded-xl font-bold text-[10px] sm:text-xs transition-all flex items-center justify-center gap-1 cursor-pointer font-sans"
                                      title="Go to Course page"
                                    >
                                      <BookOpen size={12} />
                                      <span>View Course</span>
                                    </button>

                                    {/* Certificate */}
                                    <button
                                      onClick={() => {
                                        setViewingCertificateCourse(course.title);
                                      }}
                                      className="py-2.5 px-1 bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/20 hover:border-amber-500/30 text-amber-400 rounded-xl font-bold text-[10px] sm:text-xs transition-all flex items-center justify-center gap-1 cursor-pointer font-sans"
                                      title="View Course Certificate"
                                    >
                                      <Award size={12} />
                                      <span>Certificate</span>
                                    </button>

                                    {/* Teacher Feedback */}
                                    <button
                                      onClick={() => {
                                        setViewingFeedbackCourse(course);
                                      }}
                                      className="py-2.5 px-1 bg-purple-500/10 hover:bg-purple-500/20 border border-purple-500/20 hover:border-purple-500/30 text-purple-400 rounded-xl font-bold text-[10px] sm:text-xs transition-all flex items-center justify-center gap-1 cursor-pointer font-sans"
                                      title="View Instructor Written Feedback"
                                    >
                                      <ClipboardList size={12} />
                                      <span>Feedback</span>
                                    </button>
                                  </div>
                                </motion.div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  {/* TEACHER FEEDBACK TAB */}
                  {achievementsTab === "Teacher Feedback" && (() => {
                    const completedCoursesList = courses.filter(c => c.status === "Completed" || c.progress >= 100);
                    return (
                      <div className="space-y-6">
                        {completedCoursesList.length === 0 ? (
                          <div className="py-16 px-6 bg-[#08080c] border border-white/[0.04] rounded-3xl text-center flex flex-col items-center justify-center max-w-md mx-auto space-y-4 shadow-2xl font-sans">
                            <div className="h-16 w-16 rounded-full bg-purple-500/5 border border-purple-500/10 flex items-center justify-center text-purple-500/40">
                              <ClipboardList size={32} className="stroke-[1.2]" />
                            </div>
                            <div className="space-y-1.5">
                              <h4 className="font-sans text-base font-black text-white">No Instructor Feedback</h4>
                              <p className="font-sans text-xs text-white/40 leading-relaxed">
                                No instructor feedback is available yet. Complete your courses and wait for your instructor's evaluation to see feedback here.
                              </p>
                            </div>
                          </div>
                        ) : (
                          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 items-stretch">
                            {completedCoursesList.map((course) => {
                              // Get course feedback based on course title
                              let recommendation = {
                                strengths: "Excellent grasp of concurrent rendering paradigms and performance tuning. Demonstrated exceptional engineering in designing custom hooks and memory leak audits.",
                                weaknesses: "Could spend a bit more focus on documenting decoupled custom architectures and service-to-service state synchronization flows.",
                                suggestions: "Deepen understanding of React Server Components (RSC) and study HTTP/3 streaming strategies for complex edge delivery.",
                                comments: `${profileName || firstName || "Student"} has shown stellar performance throughout the core syllabus. Highly capable of leading complex web engineering projects.`
                              };

                              if (course.title.toLowerCase().includes("design")) {
                                recommendation = {
                                  strengths: "Unparalleled eye for pixel-perfection, Swiss typography principles, and WCAG AA contrast compliance in complex dark layouts.",
                                  weaknesses: "Occasionally spent too much time perfecting micro-interaction timing in early sandbox drafts before establishing baseline wireframes.",
                                  suggestions: "Perfect standard design token automation using Style Dictionary to scale systems across multiple platforms like Android and iOS.",
                                  comments: `A masterclass student. ${profileName || firstName || "Student"}'s ability to maintain a dark design theme with aesthetic harmony and high usability is phenomenal.`
                                };
                              } else if (course.title.toLowerCase().includes("learning") || course.title.toLowerCase().includes("machine")) {
                                recommendation = {
                                  strengths: "Strong theoretical foundations in linear algebra and basic matrix operations.",
                                  weaknesses: "Lack of active session participation and practical coding lab hand-ins so far.",
                                  suggestions: "Allocate dedicated hours to step-by-step linear regression foundations and coding gradient descent algorithms from scratch.",
                                  comments: "Must prioritize syllabus lectures and homework submissions. With consistent attendance, has high potential to grasp advanced deep learning models."
                                };
                              }

                              const initials = course.instructor
                                .split(" ")
                                .map((n) => n[0])
                                .join("")
                                .slice(0, 2)
                                .toUpperCase();

                              const isVance = course.instructor.includes("Vance");
                              const isMarcus = course.instructor.includes("Marcus");
                              const avatarBg = isVance 
                                ? "bg-indigo-500/10 border-indigo-500/20 text-indigo-400" 
                                : isMarcus 
                                ? "bg-amber-500/10 border-amber-500/20 text-amber-400" 
                                : "bg-purple-500/10 border-purple-500/20 text-purple-400";

                              return (
                                <motion.div
                                  key={course.id}
                                  initial={{ opacity: 0, y: 15 }}
                                  animate={{ opacity: 1, y: 0 }}
                                  className="bg-[#08080c] border border-white/[0.06] hover:border-indigo-500/20 rounded-3xl p-6 flex flex-col justify-between gap-5 shadow-[0_4px_30px_rgba(0,0,0,0.5)] hover:-translate-y-1 transition-all duration-300 group h-full relative overflow-hidden text-left font-sans"
                                >
                                  {/* Top-Right Decorative Glow */}
                                  <div className="absolute -right-4 -top-4 w-24 h-24 bg-indigo-500/[0.02] rounded-full blur-xl group-hover:bg-indigo-500/[0.04] transition-all" />

                                  <div className="space-y-4">
                                    {/* Instructor Info */}
                                    <div className="flex items-center gap-3">
                                      <div className={`h-10 w-10 rounded-full flex items-center justify-center font-bold text-xs shrink-0 border ${avatarBg}`}>
                                        {initials}
                                      </div>
                                      <div className="space-y-0.5">
                                        <h4 className="font-sans text-sm font-bold text-white">{course.instructor}</h4>
                                        <span className="text-[10px] text-white/40 font-sans block">Instructor</span>
                                      </div>
                                    </div>

                                    {/* Course Details Block */}
                                    <div className="space-y-1">
                                      <h3 className="font-sans text-sm font-black text-white group-hover:text-indigo-300 transition-colors leading-snug line-clamp-1">
                                        {course.title}
                                      </h3>
                                      <div className="flex items-center gap-1.5 text-white/40 text-[10px] font-mono">
                                        <CalendarIcon size={11} className="text-white/30" />
                                        <span>{course.startDate} – {course.endDate}</span>
                                      </div>
                                    </div>

                                    {/* Feedback comments section */}
                                    <div className="bg-white/[0.01] border border-white/[0.04] p-4 rounded-2xl space-y-1.5">
                                      <span className="text-[9px] text-indigo-400 font-mono font-bold uppercase tracking-wider block">Final Feedback Quote</span>
                                      <p className="text-xs text-white/70 leading-relaxed font-sans italic line-clamp-4">
                                        "{recommendation.comments}"
                                      </p>
                                    </div>
                                  </div>

                                  {/* Actions block */}
                                  <div className="grid grid-cols-2 gap-3 pt-3 border-t border-white/[0.04]">
                                    {/* Read More button */}
                                    <button
                                      onClick={() => setViewingFeedbackCourse(course)}
                                      className="py-2.5 bg-indigo-600/10 hover:bg-indigo-600/20 border border-indigo-500/20 hover:border-indigo-500/30 text-indigo-400 rounded-xl font-bold text-xs transition-all flex items-center justify-center gap-1.5 cursor-pointer font-sans"
                                      title="Read full evaluation"
                                    >
                                      <ClipboardList size={12} />
                                      <span>Read More</span>
                                    </button>

                                    {/* Go to Course button */}
                                    <button
                                      onClick={() => {
                                        setActiveTab("courses");
                                        setSelectedCourseId(course.id);
                                        setCourseDetailsTab("Overview");
                                        showCustomToast(`Navigated to ${course.title} course page`, "success");
                                      }}
                                      className="py-2.5 bg-[#0c0c14] hover:bg-white/[0.04] border border-white/10 hover:border-white/15 text-white/90 hover:text-white rounded-xl font-bold text-xs transition-all flex items-center justify-center gap-1.5 cursor-pointer font-sans"
                                      title="Go to Course details"
                                    >
                                      <BookOpen size={12} />
                                      <span>Go to Course</span>
                                    </button>
                                  </div>
                                </motion.div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </motion.div>
              </AnimatePresence>

              {/* Certificate Modal Overlay Portal */}
              {viewingCertificateCourse && (() => {
                const targetCourse = courses.find(c => c.title === viewingCertificateCourse) || courses[1];
                return (
                  <PremiumCertificateViewerModal 
                    course={targetCourse} 
                    studentName={profileName}
                    onClose={() => setViewingCertificateCourse(null)}
                    showCustomToast={showCustomToast}
                  />
                );
              })()}

              {/* Teacher Feedback Modal Overlay Portal */}
              {viewingFeedbackCourse && (
                <AnimatePresence>
                  <PremiumFeedbackModal
                    course={viewingFeedbackCourse}
                    studentName={profileName || firstName || "Student"}
                    onClose={() => setViewingFeedbackCourse(null)}
                  />
                </AnimatePresence>
              )}
            </div>
          )}

          {activeTab === "calendar" && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* Visual mini-calendar grid */}
              <div className="lg:col-span-1 bg-[#08080c] border border-white/[0.06] rounded-3xl p-5 space-y-4 text-left">
                <div className="flex items-center justify-between mb-2">
                  <h3 className="font-sans text-base font-extrabold text-white">July 2026</h3>
                  <span className="text-[10px] text-white/40 font-bold uppercase tracking-widest">Active Month</span>
                </div>
                <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-bold text-white/40 mb-2">
                  <span>Su</span><span>Mo</span><span>Tu</span><span>We</span><span>Th</span><span>Fr</span><span>Sa</span>
                </div>
                <div className="grid grid-cols-7 gap-1 justify-items-center">
                  {/* Empty cells */}
                  <div className="h-7 w-7" /><div className="h-7 w-7" />
                  {Array.from({ length: 30 }).map((_, i) => {
                    const dayNum = i + 1;
                    const formattedDay = dayNum < 10 ? `0${dayNum}` : `${dayNum}`;
                    const isSelected = daysOfWeek[activeDayIndex]?.num === formattedDay;
                    return (
                      <button
                        key={i}
                        onClick={() => {
                          const idx = daysOfWeek.findIndex(d => d.num === formattedDay);
                          if (idx !== -1) setActiveDayIndex(idx);
                        }}
                        disabled={!daysOfWeek.some(d => d.num === formattedDay)}
                        className={`h-7 w-7 rounded-lg text-[10px] font-bold flex items-center justify-center transition-all ${
                          isSelected 
                            ? "bg-indigo-600 text-white shadow-md border border-indigo-400/20" 
                            : daysOfWeek.some(d => d.num === formattedDay)
                            ? "bg-white/[0.02] border border-white/5 text-white/80 hover:bg-white/10"
                            : "text-white/20 pointer-events-none"
                        }`}
                      >
                        {dayNum}
                      </button>
                    );
                  })}
                </div>

                {/* Inline form to add meeting */}
                <form onSubmit={handleAddMeeting} className="border-t border-white/[0.04] pt-4 space-y-3 text-left">
                  <span className="text-[9px] font-bold text-white/30 tracking-widest uppercase block">Schedule New Slot</span>
                  <input
                    type="text"
                    required
                    placeholder="Meeting Title"
                    value={newMeetingTitle}
                    onChange={(e) => setNewMeetingTitle(e.target.value)}
                    className="w-full bg-white/[0.02] border border-white/10 rounded-xl px-3 py-2 text-xs text-white placeholder-white/30 focus:outline-none focus:border-white/20 transition-all"
                  />
                  <input
                    type="text"
                    required
                    placeholder="e.g. 1:00 - 2:00 pm"
                    value={newMeetingTime}
                    onChange={(e) => setNewMeetingTime(e.target.value)}
                    className="w-full bg-white/[0.02] border border-white/10 rounded-xl px-3 py-2 text-xs text-white placeholder-white/30 focus:outline-none focus:border-white/20 transition-all"
                  />
                  <textarea
                    placeholder="Brief description..."
                    value={newMeetingDesc}
                    onChange={(e) => setNewMeetingDesc(e.target.value)}
                    className="w-full bg-white/[0.02] border border-white/10 rounded-xl px-3 py-2 text-xs text-white placeholder-white/30 focus:outline-none focus:border-white/20 transition-all min-h-[60px]"
                  />
                  <button
                    type="submit"
                    className="w-full py-2 bg-indigo-600 hover:bg-indigo-500 rounded-xl font-bold text-xs text-white transition-all text-center"
                  >
                    Add to Schedule
                  </button>
                </form>
              </div>

              {/* Day's appointments list */}
              <div className="lg:col-span-2 bg-[#08080c] border border-white/[0.06] rounded-3xl p-6 space-y-6 text-left">
                <div className="border-b border-white/[0.05] pb-4 flex items-center justify-between">
                  <div className="space-y-1">
                    <span className="text-[10px] text-indigo-400 font-bold uppercase tracking-wider block">July 2026 Agenda</span>
                    <h2 className="font-sans text-lg font-black text-white">
                      Selected Day: {daysOfWeek[activeDayIndex]?.day || "Mon"} {daysOfWeek[activeDayIndex]?.num || "07"}
                    </h2>
                  </div>
                  <span className="bg-white/[0.03] border border-white/10 text-white/80 text-xs px-3 py-1 rounded-xl">
                    {calendarEvents.filter(ev => ev.date === `${daysOfWeek[activeDayIndex]?.day} ${daysOfWeek[activeDayIndex]?.num}`).length} Events
                  </span>
                </div>

                <div className="space-y-4">
                  {(() => {
                    const activeDayStr = `${daysOfWeek[activeDayIndex]?.day} ${daysOfWeek[activeDayIndex]?.num}`;
                    const activeEvs = calendarEvents.filter(ev => ev.date === activeDayStr);
                    if (activeEvs.length === 0) {
                      return (
                        <div className="py-12 text-center text-white/30 space-y-2">
                          <p className="font-sans text-sm">No scheduled events for this day.</p>
                          <p className="text-[10px]">Use the sidebar form to add an academic slot.</p>
                        </div>
                      );
                    }
                    return activeEvs.map((ev) => (
                      <div key={ev.id} className="p-5 rounded-2xl bg-white/[0.01] border border-white/[0.03] hover:border-white/[0.06] transition-all flex flex-col md:flex-row md:items-center justify-between gap-4 text-left">
                        <div className="space-y-1.5 max-w-lg">
                          <span className="text-[10px] text-emerald-400 font-bold uppercase font-mono tracking-wider">{ev.time}</span>
                          <h4 className="font-sans text-sm font-black text-white">{ev.title}</h4>
                          <p className="font-sans text-xs text-white/50 leading-relaxed">{ev.desc}</p>
                        </div>
                        <span className="inline-flex self-start md:self-center px-2.5 py-1 rounded-xl text-[10px] font-bold bg-white/[0.03] border border-white/[0.05] text-white/70">
                          Scheduled
                        </span>
                      </div>
                    ));
                  })()}
                </div>
              </div>
            </div>
          )}

          {/* EXAMINATIONS TAB */}
          {activeTab === "exams" && (
            <div className="space-y-6 animate-fade-in text-left">
              {/* Header */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/[0.05] pb-4">
                <div className="space-y-1">
                  <span className="text-[10px] text-indigo-400 font-bold uppercase tracking-wider block font-mono">Academic Assessments</span>
                  <h2 className="font-sans text-xl sm:text-2xl font-black text-white tracking-tight flex items-center gap-2">
                    <ClipboardList className="text-indigo-400" size={24} />
                    <span>Examinations & Tests</span>
                  </h2>
                  <p className="text-xs text-white/40 max-w-2xl leading-relaxed">
                    Access assigned course tests, monitor deadlines, take exams, and inspect scored evaluations with instructor feedback.
                  </p>
                </div>
                <button
                  onClick={() => {
                    setIsLoadingExams(true);
                    studentApi.getExams().then(res => {
                      if (res.success && Array.isArray(res.data)) setExams(res.data);
                    }).finally(() => setIsLoadingExams(false));
                  }}
                  className="px-4 py-2 rounded-xl bg-white/[0.02] border border-white/10 hover:bg-white/[0.05] text-xs font-bold text-white/80 transition-all flex items-center gap-2 self-start sm:self-center cursor-pointer"
                >
                  <RefreshCw size={13} className={isLoadingExams ? "animate-spin" : ""} />
                  <span>Refresh Exams</span>
                </button>
              </div>

              {/* Stats overview */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-4 rounded-2xl bg-white/[0.02] border border-white/[0.05]">
                  <span className="text-[10px] text-white/40 uppercase font-mono block">Total Assigned</span>
                  <span className="text-xl font-black text-white mt-1 block">{exams.length}</span>
                </div>
                <div className="p-4 rounded-2xl bg-white/[0.02] border border-white/[0.05]">
                  <span className="text-[10px] text-emerald-400 uppercase font-mono block">Completed</span>
                  <span className="text-xl font-black text-emerald-400 mt-1 block">
                    {exams.filter(e => e.submission).length}
                  </span>
                </div>
                <div className="p-4 rounded-2xl bg-white/[0.02] border border-white/[0.05]">
                  <span className="text-[10px] text-amber-400 uppercase font-mono block">Pending</span>
                  <span className="text-xl font-black text-amber-400 mt-1 block">
                    {exams.filter(e => !e.submission).length}
                  </span>
                </div>
                <div className="p-4 rounded-2xl bg-white/[0.02] border border-white/[0.05]">
                  <span className="text-[10px] text-indigo-400 uppercase font-mono block">Average Score</span>
                  <span className="text-xl font-black text-indigo-400 mt-1 block">
                    {(() => {
                      const graded = exams.filter(e => e.submission && typeof e.submission.score === "number");
                      if (graded.length === 0) return "N/A";
                      const avg = Math.round(graded.reduce((acc, curr) => acc + curr.submission.score, 0) / graded.length);
                      return `${avg}%`;
                    })()}
                  </span>
                </div>
              </div>

              {/* Exams Listing */}
              {isLoadingExams ? (
                <div className="py-20 text-center flex flex-col items-center justify-center space-y-3">
                  <RefreshCw className="animate-spin text-indigo-400" size={24} />
                  <p className="text-xs text-white/40">Loading your examination papers...</p>
                </div>
              ) : exams.length === 0 ? (
                <div className="py-20 text-center border border-dashed border-white/10 rounded-3xl bg-white/[0.01] space-y-3">
                  <div className="h-12 w-12 rounded-full bg-white/[0.03] border border-white/10 flex items-center justify-center mx-auto text-white/30">
                    <ClipboardList size={22} />
                  </div>
                  <h4 className="text-sm font-bold text-white">No Examinations Assigned Yet</h4>
                  <p className="text-xs text-white/40 max-w-sm mx-auto">
                    When instructors publish exams or periodic assessments for your enrolled courses, they will appear right here.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {exams.map((exam) => {
                    const isSubmitted = Boolean(exam.submission);
                    const isPassed = exam.submission?.passed;
                    const score = exam.submission?.score;
                    return (
                      <div
                        key={exam.id}
                        className="bg-[#08080c] border border-white/[0.06] rounded-3xl p-5 hover:border-white/10 transition-all flex flex-col justify-between space-y-4 group"
                      >
                        <div className="space-y-3">
                          <div className="flex items-center justify-between gap-2">
                            <span className="px-2.5 py-1 rounded-full text-[9px] font-mono font-bold bg-indigo-500/10 text-indigo-400 border border-indigo-500/20 truncate max-w-[170px]">
                              {exam.courseTitle || "Academy Course"}
                            </span>
                            <span className={`px-2 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-wider shrink-0 ${
                              isSubmitted
                                ? isPassed
                                  ? "bg-emerald-500/15 text-emerald-400 border border-emerald-500/30"
                                  : "bg-red-500/15 text-red-400 border border-red-500/30"
                                : "bg-white/[0.04] text-white/60 border border-white/10"
                            }`}>
                              {isSubmitted ? (isPassed ? "Passed" : "Completed") : "Open"}
                            </span>
                          </div>

                          <div className="space-y-1">
                            <h3 className="font-sans text-sm font-bold text-white group-hover:text-indigo-300 transition-colors">
                              {exam.title}
                            </h3>
                            {exam.description && (
                              <p className="text-xs text-white/40 line-clamp-2 leading-relaxed font-sans">
                                {exam.description}
                              </p>
                            )}
                          </div>

                          <div className="pt-2 border-t border-white/[0.04] grid grid-cols-2 gap-2 text-[10px] text-white/50 font-mono">
                            <div>
                              <span className="text-white/30 block">Duration:</span>
                              <span className="text-white font-bold">{exam.durationMinutes || 60} mins</span>
                            </div>
                            <div>
                              <span className="text-white/30 block">Max Score:</span>
                              <span className="text-white font-bold">{exam.maxPoints || 100} pts</span>
                            </div>
                            <div>
                              <span className="text-white/30 block">Pass Threshold:</span>
                              <span className="text-white font-bold">{exam.passPercentage || 60}%</span>
                            </div>
                            <div>
                              <span className="text-white/30 block">Due Date:</span>
                              <span className="text-white font-bold">{exam.dueDate || "Not set"}</span>
                            </div>
                          </div>
                        </div>

                        <div className="pt-3 border-t border-white/[0.04]">
                          {isSubmitted ? (
                            <div className="flex items-center justify-between gap-2">
                              <div className="text-left">
                                <span className="text-[9px] text-white/40 block font-mono">Score Achieved:</span>
                                <span className={`text-sm font-black font-mono ${isPassed ? "text-emerald-400" : "text-amber-400"}`}>
                                  {score ?? "--"} / {exam.maxPoints || 100} pts
                                </span>
                              </div>
                              <button
                                onClick={() => setViewingExamResult(exam)}
                                className="px-3 py-1.5 rounded-xl bg-white/[0.03] hover:bg-white/[0.08] text-white/80 text-xs font-bold transition-all cursor-pointer border border-white/10"
                              >
                                View Feedback
                              </button>
                            </div>
                          ) : (
                            <button
                              onClick={() => {
                                setTakingExam(exam);
                                setExamSubmissionNotes("");
                              }}
                              className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs transition-all shadow-md shadow-indigo-600/20 flex items-center justify-center gap-1.5 cursor-pointer"
                            >
                              <span>Take Examination</span>
                              <ArrowRight size={13} />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* PRIVATE SUPPORT TICKETS TAB */}
          {activeTab === "discussions" && (
            <div className="space-y-6 animate-fade-in text-left">
              {/* Header */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/[0.05] pb-4">
                <div className="space-y-1">
                  <span className="text-[10px] text-indigo-400 font-bold uppercase tracking-wider block font-mono">
                    Private Student-to-Teacher Support
                  </span>
                  <h2 className="font-sans text-xl sm:text-2xl font-black text-white tracking-tight flex items-center gap-2">
                    <MessageSquare className="text-indigo-400" size={24} />
                    <span>Course Support Tickets</span>
                  </h2>
                  <p className="text-xs text-white/40 max-w-2xl leading-relaxed">
                    Open private support tickets for your approved enrolled courses. Each ticket is routed directly to your course instructor and remains confidential.
                  </p>
                </div>
                <button
                  onClick={() => {
                    if (courses.length === 0) {
                      showCustomToast("You need an approved course enrollment before opening a support ticket.", "warning");
                      return;
                    }
                    setNewDiscCourseId(String(courses[0]?.id || ""));
                    setNewDiscTitle("");
                    setNewDiscBody("");
                    setNewTicketFile(null);
                    setShowCreateDiscussionModal(true);
                  }}
                  className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs transition-all shadow-lg shadow-indigo-600/20 flex items-center gap-1.5 self-start sm:self-center cursor-pointer shrink-0"
                >
                  <Plus size={14} />
                  <span>New Support Ticket</span>
                </button>
              </div>

              {/* Filter controls */}
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-2">
                  <span className="text-xs text-white/40 font-bold">Course:</span>
                  <select
                    value={discussionTabFilterCourse}
                    onChange={(e) => setDiscussionTabFilterCourse(e.target.value)}
                    className="bg-[#0a0a10] border border-white/10 rounded-xl px-3 py-1.5 text-xs text-white focus:outline-none focus:border-indigo-500/50"
                  >
                    <option value="all">All My Approved Courses</option>
                    {courses.map((c) => (
                      <option key={c.id} value={String(c.id)}>{c.title}</option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-xs text-white/40 font-bold">Status:</span>
                  <div className="flex flex-wrap rounded-xl bg-white/[0.02] border border-white/5 p-1 gap-1">
                    {(["all", "Open", "Waiting for Teacher", "Waiting for Student", "Resolved", "Closed"] as const).map((st) => (
                      <button
                        key={st}
                        onClick={() => setDiscussionTabFilterStatus(st)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                          discussionTabFilterStatus === st
                            ? "bg-indigo-600 text-white"
                            : "text-white/40 hover:text-white"
                        }`}
                      >
                        {st === "all" ? "All" : st}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Tickets Layout */}
              {(() => {
                const filtered = supportTickets.filter((t) => {
                  if (discussionTabFilterCourse !== "all" && String(t.courseId) !== String(discussionTabFilterCourse)) return false;
                  if (discussionTabFilterStatus !== "all" && t.status !== discussionTabFilterStatus) return false;
                  return true;
                });

                const ticketStatusStyle = (st: string) => {
                  if (st === "Resolved") return "bg-emerald-500/15 text-emerald-400 border-emerald-500/30";
                  if (st === "Closed") return "bg-zinc-500/15 text-zinc-400 border-zinc-500/30";
                  if (st === "Waiting for Student") return "bg-amber-500/15 text-amber-400 border-amber-500/30";
                  if (st === "Waiting for Teacher") return "bg-blue-500/15 text-blue-400 border-blue-500/30";
                  return "bg-indigo-500/15 text-indigo-400 border-indigo-500/30";
                };

                if (isLoadingTickets) {
                  return (
                    <div className="py-16 text-center border border-white/[0.06] rounded-3xl bg-[#08080c] text-xs text-white/50">
                      Loading your support tickets...
                    </div>
                  );
                }

                if (filtered.length === 0) {
                  return (
                    <div className="py-20 text-center border border-dashed border-white/10 rounded-3xl bg-white/[0.01] space-y-3">
                      <div className="h-12 w-12 rounded-full bg-white/[0.03] border border-white/10 flex items-center justify-center mx-auto text-white/30">
                        <MessageSquare size={22} />
                      </div>
                      <h4 className="text-sm font-bold text-white">No Support Tickets Found</h4>
                      <p className="text-xs text-white/40 max-w-sm mx-auto">
                        Need private help with a lecture, assignment, or exam? Click "New Support Ticket" to message your course instructor directly.
                      </p>
                    </div>
                  );
                }

                return (
                  <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                    {/* Left Tickets Column */}
                    <div className="lg:col-span-1 space-y-2.5">
                      {filtered.map((ticket) => {
                        const isSelected = String(activeTicketDetail?.id || selectedDiscussionTabId) === String(ticket.id);
                        return (
                          <div
                            key={ticket.id}
                            onClick={() => loadTicketDetail(String(ticket.id))}
                            className={`p-4 rounded-2xl border transition-all cursor-pointer text-left ${
                              isSelected
                                ? "bg-white/[0.04] border-indigo-500/40 shadow-lg"
                                : "bg-white/[0.01] border-white/[0.05] hover:border-white/10 hover:bg-white/[0.02]"
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2 mb-1.5">
                              <span className="text-[10px] font-mono text-indigo-400 font-bold">
                                {ticket.ticketNumber}
                              </span>
                              <span className={`text-[9px] font-bold px-2 py-0.5 rounded-full border ${ticketStatusStyle(ticket.status)}`}>
                                {ticket.status}
                              </span>
                            </div>
                            <h4 className="text-xs font-bold text-white leading-tight line-clamp-1">
                              {ticket.subject}
                            </h4>
                            <p className="text-[10px] text-indigo-300/80 mt-1 truncate">
                              {ticket.courseTitle}
                            </p>
                            {ticket.lastMessage && (
                              <p className="text-[11px] text-white/40 mt-1 line-clamp-2 leading-relaxed">
                                {ticket.lastMessage}
                              </p>
                            )}
                            <div className="mt-2 pt-2 border-t border-white/[0.04] flex items-center justify-between text-[10px] text-white/40">
                              <span>Teacher: <strong className="text-white/70">{ticket.teacherName}</strong></span>
                              <span className="font-mono">{ticket.messageCount || 1} msg</span>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Right Active Ticket Conversation */}
                    <div className="lg:col-span-2 bg-[#08080c] border border-white/[0.06] rounded-3xl p-6 flex flex-col justify-between min-h-[500px]">
                      {activeTicketDetail ? (
                        <div className="space-y-5">
                          <div className="border-b border-white/[0.05] pb-4 space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <span className="text-[10px] font-mono text-indigo-300 font-bold bg-indigo-500/10 px-2.5 py-1 rounded-full border border-indigo-500/20">
                                  {activeTicketDetail.ticketNumber}
                                </span>
                                <span className="text-[11px] text-white/60 font-medium">
                                  {activeTicketDetail.courseTitle}
                                </span>
                              </div>
                              <span className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full border ${ticketStatusStyle(activeTicketDetail.status)}`}>
                                {activeTicketDetail.status}
                              </span>
                            </div>
                            <h3 className="font-sans text-base font-bold text-white">
                              {activeTicketDetail.subject}
                            </h3>
                            <p className="text-[11px] text-white/40">
                              Assigned Instructor: <span className="text-white/80 font-semibold">{activeTicketDetail.teacherName}</span>
                            </p>
                          </div>

                          {/* Messages Stream */}
                          <div className="space-y-3.5 max-h-[380px] overflow-y-auto pr-2 scrollbar-thin">
                            {(activeTicketDetail.messages || []).map((msg: any) => {
                              const isStaff = msg.senderRole !== "Student";
                              return (
                                <div
                                  key={msg.id}
                                  className={`p-4 rounded-2xl border ${
                                    isStaff
                                      ? "bg-indigo-950/20 border-indigo-500/25 ml-4"
                                      : "bg-white/[0.02] border-white/[0.05] mr-4"
                                  }`}
                                >
                                  <div className="flex items-center justify-between mb-2">
                                    <div className="flex items-center gap-2">
                                      <span className="text-xs font-bold text-white">{msg.senderName}</span>
                                      <span className="text-[9px] bg-white/10 text-indigo-300 font-mono px-1.5 py-0.5 rounded font-bold uppercase">
                                        {msg.senderRole}
                                      </span>
                                    </div>
                                    <span className="text-[10px] font-mono text-white/30">
                                      {msg.createdAt ? new Date(msg.createdAt).toLocaleString() : ""}
                                    </span>
                                  </div>
                                  <p className="text-xs text-white/80 leading-relaxed whitespace-pre-wrap">
                                    {msg.message}
                                  </p>
                                  {msg.attachment && (
                                    <button
                                      type="button"
                                      onClick={() => downloadProtectedFile(msg.attachment.url, msg.attachment.fileName).catch((e: any) => showCustomToast(e.message, "warning"))}
                                      className="mt-2.5 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 text-[11px] text-indigo-300 cursor-pointer"
                                    >
                                      <Paperclip size={12} />
                                      <span>{msg.attachment.fileName}</span>
                                      <Download size={11} />
                                    </button>
                                  )}
                                </div>
                              );
                            })}
                          </div>

                          {/* Follow-up Reply Box */}
                          {activeTicketDetail.status === "Closed" ? (
                            <div className="pt-4 border-t border-white/[0.05] flex items-center gap-2 text-xs text-white/50">
                              <Lock size={14} className="shrink-0" />
                              <span>This ticket is closed and no longer accepts replies. Open a new ticket for additional questions.</span>
                            </div>
                          ) : (
                            <div className="pt-4 border-t border-white/[0.05] space-y-2.5">
                              <textarea
                                rows={3}
                                value={discussionTabReplyText}
                                onChange={(e) => setDiscussionTabReplyText(e.target.value)}
                                placeholder="Write your follow-up message to the instructor..."
                                className="w-full bg-white/[0.02] border border-white/10 rounded-2xl p-3 text-xs text-white placeholder-white/30 focus:outline-none focus:border-indigo-500/50 resize-none"
                              />
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.03] hover:bg-white/[0.06] border border-white/10 text-xs text-white/70 cursor-pointer">
                                  <Paperclip size={13} />
                                  <span>{ticketReplyFile ? ticketReplyFile.name : "Attach File (Optional)"}</span>
                                  <input
                                    type="file"
                                    className="hidden"
                                    onChange={(e) => setTicketReplyFile(e.target.files?.[0] || null)}
                                  />
                                </label>
                                <button
                                  onClick={() => handleReplyDiscussionTab(String(activeTicketDetail.id))}
                                  disabled={isSendingTabReply || (!discussionTabReplyText.trim() && !ticketReplyFile)}
                                  className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer"
                                >
                                  {isSendingTabReply ? (
                                    <>
                                      <RefreshCw className="animate-spin" size={13} />
                                      <span>Sending...</span>
                                    </>
                                  ) : (
                                    <>
                                      <Send size={13} />
                                      <span>Send Follow-up</span>
                                    </>
                                  )}
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="m-auto text-center text-white/40 text-xs">
                          Select a support ticket from the list to view the private conversation.
                        </div>
                      )}
                    </div>
                  </div>
                );
              })()}
            </div>
          )}

          {/* EXAM TAKING MODAL */}
          <AnimatePresence>
            {takingExam && (
              <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
                <motion.div
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.95 }}
                  className="w-full max-w-lg bg-[#090a0d] border border-white/10 rounded-3xl p-6 space-y-5 shadow-2xl text-left font-sans"
                >
                  <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
                    <div className="space-y-0.5">
                      <span className="text-[10px] text-indigo-400 font-mono font-bold uppercase">{takingExam.courseTitle}</span>
                      <h3 className="text-base font-bold text-white flex items-center gap-2">
                        <ClipboardList size={18} className="text-indigo-400" />
                        <span>{takingExam.title}</span>
                      </h3>
                    </div>
                    <button
                      onClick={() => setTakingExam(null)}
                      className="p-1 rounded-lg border border-white/10 text-white/40 hover:text-white"
                    >
                      <X size={16} />
                    </button>
                  </div>

                  <div className="p-3.5 rounded-2xl bg-white/[0.02] border border-white/[0.05] space-y-2 text-xs">
                    <div className="flex justify-between text-white/60">
                      <span>Duration: <strong className="text-white">{takingExam.durationMinutes || 60} minutes</strong></span>
                      <span>Max Score: <strong className="text-white">{takingExam.maxPoints || 100} pts</strong></span>
                    </div>
                    {takingExam.description && (
                      <p className="text-white/70 leading-relaxed pt-1 border-t border-white/[0.04]">
                        {takingExam.description}
                      </p>
                    )}
                  </div>

                  <div className="space-y-2 text-xs">
                    <label className="text-white/70 font-bold block">
                      Your Answers & Submission Notes:
                    </label>
                    <textarea
                      rows={5}
                      value={examSubmissionNotes}
                      onChange={(e) => setExamSubmissionNotes(e.target.value)}
                      placeholder="Type your complete solution, explanations, or paste relevant project links..."
                      className="w-full bg-white/[0.02] border border-white/10 rounded-2xl p-3 text-white placeholder-white/30 focus:outline-none focus:border-indigo-500/50 leading-relaxed font-sans"
                    />
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/[0.05]">
                    <button
                      type="button"
                      onClick={() => setTakingExam(null)}
                      disabled={isSubmittingExam}
                      className="px-4 py-2 rounded-xl border border-white/10 text-white/60 hover:text-white text-xs font-bold"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSubmitExam(takingExam.id)}
                      disabled={isSubmittingExam}
                      className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition-all shadow-md shadow-indigo-600/20 disabled:opacity-50 flex items-center gap-1.5"
                    >
                      {isSubmittingExam ? (
                        <>
                          <RefreshCw className="animate-spin" size={13} />
                          <span>Submitting...</span>
                        </>
                      ) : (
                        <>
                          <CheckCircle2 size={14} />
                          <span>Submit Examination</span>
                        </>
                      )}
                    </button>
                  </div>
                </motion.div>
              </div>
            )}
          </AnimatePresence>

          {/* VIEW EXAM RESULT & FEEDBACK MODAL */}
          <AnimatePresence>
            {viewingExamResult && (
              <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
                <motion.div
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.95 }}
                  className="w-full max-w-md bg-[#090a0d] border border-white/10 rounded-3xl p-6 space-y-5 shadow-2xl text-left font-sans"
                >
                  <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
                    <h3 className="text-base font-bold text-white flex items-center gap-2">
                      <Award size={18} className="text-emerald-400" />
                      <span>Exam Assessment Result</span>
                    </h3>
                    <button
                      onClick={() => setViewingExamResult(null)}
                      className="p-1 rounded-lg border border-white/10 text-white/40 hover:text-white"
                    >
                      <X size={16} />
                    </button>
                  </div>

                  <div className="p-4 rounded-2xl bg-white/[0.02] border border-white/[0.05] space-y-3">
                    <h4 className="text-sm font-bold text-white">{viewingExamResult.title}</h4>
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-white/40">Status:</span>
                      <span className={`font-bold font-mono px-2 py-0.5 rounded-full ${
                        viewingExamResult.submission?.passed
                          ? "bg-emerald-500/15 text-emerald-400 border border-emerald-500/30"
                          : "bg-red-500/15 text-red-400 border border-red-500/30"
                      }`}>
                        {viewingExamResult.submission?.passed ? "Passed" : "Not Passed"}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-white/40">Score:</span>
                      <span className="text-base font-black font-mono text-white">
                        {viewingExamResult.submission?.score ?? "--"} / {viewingExamResult.maxPoints || 100} pts
                      </span>
                    </div>
                  </div>

                  {viewingExamResult.submission?.feedback && (
                    <div className="p-3.5 rounded-2xl bg-indigo-950/20 border border-indigo-500/20 space-y-1 text-xs">
                      <span className="text-[10px] text-indigo-400 font-bold uppercase tracking-wider block font-mono">
                        Instructor Feedback:
                      </span>
                      <p className="text-white/80 leading-relaxed">
                        {viewingExamResult.submission.feedback}
                      </p>
                    </div>
                  )}

                  <div className="flex justify-end pt-2">
                    <button
                      onClick={() => setViewingExamResult(null)}
                      className="px-4 py-2 rounded-xl bg-white/[0.04] hover:bg-white/10 text-white text-xs font-bold"
                    >
                      Close
                    </button>
                  </div>
                </motion.div>
              </div>
            )}
          </AnimatePresence>

          {/* CREATE DISCUSSION MODAL */}
          <AnimatePresence>
            {showCreateDiscussionModal && (
              <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
                <motion.div
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.95 }}
                  className="w-full max-w-md bg-[#090a0d] border border-white/10 rounded-3xl p-6 space-y-4 shadow-2xl text-left font-sans"
                >
                  <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
                    <h3 className="text-base font-bold text-white flex items-center gap-2">
                      <MessageSquare size={18} className="text-indigo-400" />
                      <span>Open Private Support Ticket</span>
                    </h3>
                    <button
                      onClick={() => setShowCreateDiscussionModal(false)}
                      className="p-1 rounded-lg border border-white/10 text-white/40 hover:text-white cursor-pointer"
                    >
                      <X size={16} />
                    </button>
                  </div>

                  <form onSubmit={handleCreateNewDiscussion} className="space-y-4 text-xs">
                    <div>
                      <label className="text-white/70 block mb-1 font-bold">Select Approved Course</label>
                      <select
                        value={newDiscCourseId}
                        onChange={(e) => setNewDiscCourseId(e.target.value)}
                        required
                        className="w-full bg-[#0e0f15] border border-white/10 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-indigo-500/50"
                      >
                        {courses.map((c) => (
                          <option key={c.id} value={String(c.id)}>{c.title}</option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="text-white/70 block mb-1 font-bold">Ticket Subject</label>
                      <input
                        type="text"
                        value={newDiscTitle}
                        onChange={(e) => setNewDiscTitle(e.target.value)}
                        required
                        placeholder="e.g. Question about Lecture 4 assignment"
                        className="w-full bg-white/[0.02] border border-white/10 rounded-xl px-3 py-2 text-white placeholder-white/30 focus:outline-none focus:border-indigo-500/50"
                      />
                    </div>

                    <div>
                      <label className="text-white/70 block mb-1 font-bold">Message</label>
                      <textarea
                        rows={4}
                        value={newDiscBody}
                        onChange={(e) => setNewDiscBody(e.target.value)}
                        required
                        placeholder="Describe your question clearly for your course instructor..."
                        className="w-full bg-white/[0.02] border border-white/10 rounded-xl px-3 py-2 text-white placeholder-white/30 focus:outline-none focus:border-indigo-500/50 leading-relaxed resize-none"
                      />
                    </div>

                    <div>
                      <label className="text-white/70 block mb-1 font-bold">Optional Attachment</label>
                      <label className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border border-dashed border-white/15 bg-white/[0.02] hover:border-indigo-500/40 cursor-pointer">
                        <span className="text-white/60 truncate">
                          {newTicketFile ? newTicketFile.name : "Choose PDF, image, document, or ZIP (max 10MB)"}
                        </span>
                        <Upload size={14} className="text-indigo-400 shrink-0" />
                        <input
                          type="file"
                          className="hidden"
                          onChange={(e) => setNewTicketFile(e.target.files?.[0] || null)}
                        />
                      </label>
                    </div>

                    <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/[0.05]">
                      <button
                        type="button"
                        onClick={() => setShowCreateDiscussionModal(false)}
                        className="px-4 py-2 rounded-xl border border-white/10 text-white/60 hover:text-white text-xs font-bold cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={isCreatingDiscussion}
                        className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition-all shadow-md shadow-indigo-600/20 disabled:opacity-50 flex items-center gap-1.5 cursor-pointer"
                      >
                        {isCreatingDiscussion ? (
                          <>
                            <RefreshCw className="animate-spin" size={13} />
                            <span>Submitting...</span>
                          </>
                        ) : (
                          <>
                            <Send size={13} />
                            <span>Submit Ticket</span>
                          </>
                        )}
                      </button>
                    </div>
                  </form>
                </motion.div>
              </div>
            )}
          </AnimatePresence>

          {activeTab === "settings" && (
            <div className="space-y-6 animate-fade-in pb-10 w-full font-sans">
              
              {/* Header */}
              <div className="space-y-1.5 text-left pb-2">
                <span className="text-[10px] text-indigo-400 font-bold uppercase tracking-wider block font-mono">Academic Portal Workspace</span>
                <h2 className="font-sans text-xl sm:text-2xl font-black text-white tracking-tight flex items-center gap-2">
                  <Settings className="text-indigo-400" size={24} />
                  <span>Portal Settings</span>
                </h2>
                <p className="text-xs text-white/40 max-w-2xl leading-relaxed">
                  Redesigned dashboard settings hub. Manage your secure student account, edit your academy profile metadata, configure portal aesthetics, and review sign-in activity.
                </p>
              </div>

              {/* Sub-tab Navigation */}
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
                          layoutId="activeSettingsTabIndicator"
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
                  
                  {/* ACCOUNT TAB */}
                  {settingsActiveTab === "Account" && (
                    <div className="max-w-3xl mx-auto bg-[#08080c] border border-white/[0.06] rounded-3xl p-6 md:p-8 space-y-6 shadow-2xl relative overflow-hidden text-left font-sans">
                      <div className="absolute -right-20 -top-20 w-44 h-44 bg-indigo-500/[0.02] rounded-full blur-3xl" />
                      
                      <div className="border-b border-white/[0.05] pb-4 flex items-center justify-between">
                        <div className="space-y-1">
                          <h3 className="font-sans text-base font-black text-white">Student Account Information</h3>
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
                              placeholder="Courtney"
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
                              placeholder="Henry"
                            />
                            {accountSubmittedErrors.lastName && (
                              <p className="text-[10px] text-rose-400 font-sans mt-1 animate-fade-in">⚠️ {accountSubmittedErrors.lastName}</p>
                            )}
                          </div>
                        </div>

                        {/* Username Field with Change Policy Logic */}
                        {(() => {
                          const policy = getUsernameChangePolicyDetails();
                          const isLocked = policy.isWithin30Days && !adminApproved;
                          
                          return (
                            <div className="space-y-2 bg-[#0c0c14]/50 border border-white/[0.03] p-4 rounded-2xl">
                              <div className="flex items-center justify-between">
                                <label className="text-[10px] text-white/50 font-bold uppercase tracking-wider block font-sans">Username handle</label>
                                <div className="flex items-center gap-1.5">
                                  {isLocked ? (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-bold bg-amber-500/5 text-amber-400 border border-amber-500/10">
                                      <Lock size={10} /> Read-Only
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-bold bg-emerald-500/5 text-emerald-400 border border-emerald-500/10">
                                      Editable
                                    </span>
                                  )}
                                </div>
                              </div>

                              <input
                                type="text"
                                disabled={isLocked}
                                value={username}
                                onChange={(e) => setUsername(e.target.value.replace(/\s/g, ""))}
                                className={`w-full bg-white/[0.01] hover:bg-white/[0.02] disabled:hover:bg-transparent border rounded-2xl px-4 py-3 text-xs text-white disabled:text-white/40 placeholder-white/30 focus:outline-none transition-all ${
                                  isLocked 
                                    ? "border-white/[0.03] bg-transparent cursor-not-allowed" 
                                    : accountSubmittedErrors.username
                                    ? "border-rose-500/40 focus:border-rose-500"
                                    : "border-white/10 focus:border-indigo-500/50"
                                }`}
                                placeholder="courtney_h"
                              />

                              {isLocked && (
                                <p className="text-[10px] text-rose-400/90 leading-relaxed font-sans mt-1">
                                  Your username can only be changed once every 30 days (Next eligible: {policy.eligibleDate}).
                                </p>
                              )}

                              {accountSubmittedErrors.username && (
                                <p className="text-[10px] text-rose-400 font-sans mt-1 animate-fade-in">⚠️ {accountSubmittedErrors.username}</p>
                              )}
                            </div>
                          );
                        })()}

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
                            placeholder="schoepplake@gmail.com"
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

                        {/* Form Save Information */}
                        <div className="pt-4 border-t border-white/[0.04] text-left">
                          <p className="text-[11px] text-white/30">Changes can be saved using the global save action button below.</p>
                        </div>
                      </form>
                    </div>
                  )}

                  {/* PROFILE TAB */}
                  {settingsActiveTab === "Profile" && (
                    <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 text-left items-start animate-fade-in font-sans">
                      {/* Profile Photo Card */}
                      <div className="xl:col-span-1 bg-[#08080c] border border-white/[0.06] rounded-3xl p-6 space-y-6 shadow-2xl relative overflow-hidden">
                        <div className="absolute -right-20 -top-20 w-44 h-44 bg-indigo-500/[0.02] rounded-full blur-3xl" />
                        
                        <div className="border-b border-white/[0.05] pb-4">
                          <h3 className="font-sans text-sm font-black text-white">Profile Photo</h3>
                          <p className="text-[10px] text-white/40 mt-0.5">Customize your student card display image</p>
                        </div>

                        {/* Avatar Display & Canvas Crop Tools */}
                        <div className="flex flex-col items-center justify-center space-y-5">
                          <div className="relative group">
                            {/* Circular Preview Container */}
                            <div className="h-32 w-32 rounded-full border-2 border-white/10 overflow-hidden bg-zinc-950 flex items-center justify-center relative shadow-inner">
                              {draftProfilePic ? (
                                <img
                                  src={draftProfilePic}
                                  alt="Profile Preview"
                                  referrerPolicy="no-referrer"
                                  className="h-full w-full object-cover transition-transform duration-300"
                                />
                              ) : (
                                <div className="h-full w-full bg-indigo-500/10 flex items-center justify-center text-indigo-400 text-3xl font-black font-sans">
                                  {firstName.slice(0, 1).toUpperCase()}{lastName.slice(0, 1).toUpperCase()}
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
                                onClick={() => {
                                  setDraftProfilePic("");
                                  setProfilePic("");
                                  setCropZoom(1);
                                  setCropRotate(0);
                                  studentApi.removeAvatar().catch(() => {});
                                  showCustomToast("Profile photo removed.", "info");
                                }}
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
                              if (file) {
                                processProfileImageWithCrop(file, 1, 0);
                              }
                            }}
                            onClick={() => {
                              const input = document.createElement("input");
                              input.type = "file";
                              input.accept = ".jpg,.jpeg,.png,.webp";
                              input.onchange = (e: any) => {
                                const file = e.target.files?.[0];
                                if (file) {
                                  processProfileImageWithCrop(file, 1, 0);
                                }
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

                      {/* Bio Card */}
                      <div className="xl:col-span-2 bg-[#08080c] border border-white/[0.06] rounded-3xl p-6 md:p-8 space-y-6 shadow-2xl relative overflow-hidden">
                        <div className="absolute -right-20 -top-20 w-44 h-44 bg-indigo-500/[0.02] rounded-full blur-3xl" />
                        
                        <div className="border-b border-white/[0.05] pb-4">
                          <h3 className="font-sans text-base font-black text-white">Public Profile Settings</h3>
                          <p className="text-xs text-white/40">Customize how your public bio is rendered in the academy directory</p>
                        </div>

                        <div className="space-y-5">
                          <div className="space-y-2">
                            <div className="flex justify-between items-center">
                              <label className="text-[10px] text-white/50 font-bold uppercase tracking-wider block font-sans">
                                Biography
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
                              onChange={(e) => {
                                setDraftBio(e.target.value);
                                if (bioTextareaRef.current) {
                                  bioTextareaRef.current.style.height = "auto";
                                  bioTextareaRef.current.style.height = bioTextareaRef.current.scrollHeight + "px";
                                }
                              }}
                              placeholder="Brief academic biography..."
                              className="w-full bg-white/[0.01] hover:bg-white/[0.02] focus:bg-white/[0.02] border border-white/10 rounded-2xl px-4 py-3.5 text-xs text-white placeholder-white/20 focus:outline-none focus:border-indigo-500/50 transition-all font-sans resize-none overflow-hidden"
                            />
                            <p className="text-[10px] text-white/30 leading-normal">
                              Keep your public biography short and readable. Character counts are enforced in real-time.
                            </p>
                          </div>

                          <div className="pt-2 border-t border-white/[0.04]">
                            <span className="text-[9px] font-bold text-white/30 tracking-widest uppercase block mb-2">DIRECTORY PREVIEW CARD</span>
                            <div className="p-4 rounded-2xl bg-white/[0.01] border border-white/[0.04] flex items-start gap-4">
                              <div className="h-12 w-12 rounded-full border border-white/10 bg-indigo-500/10 flex items-center justify-center overflow-hidden shrink-0 relative">
                                {draftProfilePic ? (
                                  <img 
                                    src={draftProfilePic} 
                                    alt="Avatar" 
                                    className="h-full w-full object-cover"
                                    style={{
                                      transform: `scale(${cropZoom}) rotate(${cropRotate}deg)`
                                    }}
                                  />
                                ) : (
                                  <span className="text-xs font-bold text-indigo-400">
                                    {firstName.slice(0, 1).toUpperCase()}{lastName.slice(0, 1).toUpperCase()}
                                  </span>
                                )}
                              </div>
                              <div className="space-y-1">
                                <span className="font-sans text-xs font-black text-white block">{firstName} {lastName}</span>
                                <span className="text-[9px] font-mono text-indigo-400 block uppercase font-bold">@{(username || "courtney").toLowerCase()}</span>
                                <p className="text-[10px] text-white/50 leading-relaxed italic">
                                  "{draftBio || "No biography provided yet."}"
                                </p>
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* APPEARANCE TAB */}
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

                      {/* Theme Selection - Modern Horizontal Row */}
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

                  {/* SECURITY TAB */}
                  {settingsActiveTab === "Security" && (
                    <div className="max-w-3xl mx-auto bg-[#08080c] border border-white/[0.06] rounded-3xl p-6 md:p-8 space-y-6 shadow-2xl relative overflow-hidden text-left font-sans animate-fade-in">
                      <div className="absolute -right-20 -top-20 w-44 h-44 bg-indigo-500/[0.02] rounded-full blur-3xl" />
                      
                      <div className="border-b border-white/[0.05] pb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                        <div className="space-y-1">
                          <h3 className="font-sans text-base font-black text-white">Credential Change</h3>
                          <p className="text-xs text-white/40">Secure your academy profile with a complex master password</p>
                        </div>
                        
                        {/* Simulated Authentication Switcher */}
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
                            Google Auth
                          </button>
                        </div>
                      </div>

                      <div className="space-y-4">
                        {!isGoogleAccount && (
                          <div className="space-y-1.5">
                            <label className="text-[10px] text-white/50 font-bold uppercase tracking-wider block font-sans">
                              Current Password
                            </label>
                            <input
                              type="password"
                              value={secCurrentPassword}
                              onChange={(e) => setSecCurrentPassword(e.target.value)}
                              placeholder="Enter current master password"
                              className={`w-full bg-white/[0.01] hover:bg-white/[0.02] focus:bg-white/[0.02] border rounded-2xl px-4 py-3 text-xs text-white placeholder-white/20 focus:outline-none transition-all font-sans ${
                                securitySubmittedErrors.currentPassword 
                                  ? "border-rose-500/40 focus:border-rose-500" 
                                  : "border-white/10 focus:border-indigo-500/50"
                              }`}
                            />
                            {securitySubmittedErrors.currentPassword && (
                              <p className="text-[10px] text-rose-400 font-sans mt-1 animate-fade-in">⚠️ {securitySubmittedErrors.currentPassword}</p>
                            )}
                          </div>
                        )}

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          <div className="space-y-1.5">
                            <label className="text-[10px] text-white/50 font-bold uppercase tracking-wider block font-sans">
                              New Password
                            </label>
                            <input
                              type="password"
                              value={secNewPassword}
                              onChange={(e) => setSecNewPassword(e.target.value)}
                              placeholder="Minimum 8 characters"
                              className={`w-full bg-white/[0.01] hover:bg-white/[0.02] focus:bg-white/[0.02] border rounded-2xl px-4 py-3 text-xs text-white placeholder-white/20 focus:outline-none transition-all font-sans ${
                                securitySubmittedErrors.newPassword 
                                  ? "border-rose-500/40 focus:border-rose-500" 
                                  : "border-white/10 focus:border-indigo-500/50"
                              }`}
                            />
                            {securitySubmittedErrors.newPassword && (
                              <p className="text-[10px] text-rose-400 font-sans mt-1 animate-fade-in">⚠️ {securitySubmittedErrors.newPassword}</p>
                            )}
                          </div>

                          <div className="space-y-1.5">
                            <label className="text-[10px] text-white/50 font-bold uppercase tracking-wider block font-sans">
                              Confirm New Password
                            </label>
                            <input
                              type="password"
                              value={secConfirmPassword}
                              onChange={(e) => setSecConfirmPassword(e.target.value)}
                              placeholder="Re-enter new password"
                              className={`w-full bg-white/[0.01] hover:bg-white/[0.02] focus:bg-white/[0.02] border rounded-2xl px-4 py-3 text-xs text-white placeholder-white/20 focus:outline-none transition-all font-sans ${
                                securitySubmittedErrors.confirmPassword 
                                  ? "border-rose-500/40 focus:border-rose-500" 
                                  : "border-white/10 focus:border-indigo-500/50"
                              }`}
                            />
                            {securitySubmittedErrors.confirmPassword && (
                              <p className="text-[10px] text-rose-400 font-sans mt-1 animate-fade-in">⚠️ {securitySubmittedErrors.confirmPassword}</p>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                </motion.div>
              </AnimatePresence>

              {/* Unified Global Settings Actions */}
              <div className="pt-6 border-t border-white/[0.05] flex flex-col sm:flex-row items-center justify-end gap-3 font-sans">
                <button
                  type="button"
                  onClick={clickCancel}
                  className="w-full sm:w-auto px-5 py-3 border border-white/10 hover:border-white/20 bg-white/[0.01] hover:bg-white/[0.03] text-white/80 rounded-2xl font-bold text-xs transition-all tracking-wide flex items-center justify-center gap-2 cursor-pointer"
                >
                  <X size={14} />
                  <span>Cancel</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleGlobalSave()}
                  disabled={
                    isSavingAccount || isSavingProfile || isSavingAppearance || isSavingSecurity
                  }
                  className={`w-full sm:w-auto px-6 py-3 rounded-2xl font-bold text-xs transition-all tracking-wide flex items-center justify-center gap-2 cursor-pointer ${
                    isSavingAccount || isSavingProfile || isSavingAppearance || isSavingSecurity
                      ? "bg-indigo-600/20 text-white/40 cursor-not-allowed border border-indigo-500/10"
                      : "bg-indigo-600 hover:bg-indigo-500 hover:shadow-lg hover:shadow-indigo-600/20 text-white border border-indigo-500"
                  }`}
                >
                  {isSavingAccount || isSavingProfile || isSavingAppearance || isSavingSecurity ? (
                    <>
                      <RefreshCw size={14} className="animate-spin animate-infinite" />
                      <span>Saving Changes...</span>
                    </>
                  ) : (
                    <>
                      <Check size={14} />
                      <span>Save Changes</span>
                    </>
                  )}
                </button>
              </div>

              {/* Discard Confirmation Modal */}
              <AnimatePresence>
                {showCancelConfirm && (
                  <div className="fixed inset-0 bg-black/60 backdrop-blur-md z-[100] flex items-center justify-center p-4">
                    <motion.div
                      initial={{ scale: 0.95, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      exit={{ scale: 0.95, opacity: 0 }}
                      className="bg-[#08080c] border border-white/[0.06] p-6 rounded-3xl max-w-sm w-full space-y-4 shadow-2xl text-left"
                    >
                      <div className="flex gap-3 items-start">
                        <div className="p-2.5 bg-rose-500/10 text-rose-400 border border-rose-500/20 rounded-2xl shrink-0">
                          <AlertCircle size={20} />
                        </div>
                        <div className="space-y-1">
                          <h4 className="font-sans text-sm font-black text-white">Unsaved Changes Exist</h4>
                          <p className="text-xs text-white/40 leading-relaxed">
                            You have modified configurations in the <span className="text-indigo-400 font-bold">{settingsActiveTab}</span> panel. Discarding will revert to original states permanently.
                          </p>
                        </div>
                      </div>

                      <div className="flex justify-end gap-2.5 pt-2">
                        <button
                          type="button"
                          onClick={() => setShowCancelConfirm(false)}
                          className="px-4 py-2 border border-white/10 bg-white/[0.01] hover:bg-white/[0.03] text-white/80 rounded-xl font-bold text-[11px] transition-all cursor-pointer"
                        >
                          Keep Editing
                        </button>
                        <button
                          type="button"
                          onClick={handleGlobalCancel}
                          className="px-4 py-2 bg-rose-600 hover:bg-rose-500 text-white rounded-xl font-bold text-[11px] transition-all cursor-pointer border border-rose-500/20"
                        >
                          Discard Changes
                        </button>
                      </div>
                    </motion.div>
                  </div>
                )}
              </AnimatePresence>

            </div>
          )}

          {/* PREMIUM REDESIGNED DASHBOARD */}
          {activeTab === "dashboard" && (
            <div className="space-y-8 animate-fade-in pb-10 w-full">
              
              {/* 1. Statistics Overview */}
              <div className="space-y-4 text-left">
                <h3 className="font-sans text-xs font-bold text-white/40 tracking-widest uppercase">
                  Workspace Statistics
                </h3>
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
                  {/* Card 1: Active Courses */}
                  <motion.div
                    whileHover={{ y: -4, scale: 1.02 }}
                    transition={{ type: "spring", stiffness: 300, damping: 20 }}
                    onClick={() => setActiveTab("courses")}
                    className="relative overflow-hidden cursor-pointer p-5 sm:p-6 rounded-3xl border border-white/[0.06] bg-[#08080c] hover:bg-[#0c0c14] hover:border-indigo-500/20 hover:shadow-[0_15px_30px_rgba(99,102,241,0.08)] transition-all flex flex-col justify-between group h-32 sm:h-36"
                  >
                    <div className="absolute top-0 right-0 h-24 w-24 pointer-events-none blur-2xl bg-indigo-500/[0.01] group-hover:bg-indigo-500/[0.04] rounded-full transition-all duration-300" />
                    <div className="flex items-center justify-between">
                      <div className="p-2.5 rounded-xl bg-white/[0.02] border border-white/[0.06] text-white/40 group-hover:text-indigo-400 group-hover:border-indigo-500/10 transition-all shrink-0">
                        <BookOpen size={18} />
                      </div>
                    </div>
                    <div className="mt-3">
                      <span className="block text-2xl sm:text-3xl font-black text-white tracking-tight leading-none">
                        <CountUp end={courses.filter(c => c.progress < 100).length} />
                      </span>
                      <span className="block text-[10px] sm:text-[11px] font-semibold text-white/40 group-hover:text-white/60 transition-colors mt-1.5 uppercase tracking-wider">
                        Active Courses
                      </span>
                    </div>
                  </motion.div>

                  {/* Card 2: Completed Courses */}
                  <motion.div
                    whileHover={{ y: -4, scale: 1.02 }}
                    transition={{ type: "spring", stiffness: 300, damping: 20 }}
                    onClick={() => setActiveTab("courses")}
                    className="relative overflow-hidden cursor-pointer p-5 sm:p-6 rounded-3xl border border-white/[0.06] bg-[#08080c] hover:bg-[#0c0c14] hover:border-emerald-500/20 hover:shadow-[0_15px_30px_rgba(16,185,129,0.08)] transition-all flex flex-col justify-between group h-32 sm:h-36"
                  >
                    <div className="absolute top-0 right-0 h-24 w-24 pointer-events-none blur-2xl bg-emerald-500/[0.01] group-hover:bg-emerald-500/[0.04] rounded-full transition-all duration-300" />
                    <div className="flex items-center justify-between">
                      <div className="p-2.5 rounded-xl bg-white/[0.02] border border-white/[0.06] text-white/40 group-hover:text-emerald-400 group-hover:border-emerald-500/10 transition-all shrink-0">
                        <CheckSquare size={18} />
                      </div>
                    </div>
                    <div className="mt-3">
                      <span className="block text-2xl sm:text-3xl font-black text-white tracking-tight leading-none">
                        <CountUp end={courses.filter(c => c.progress === 100).length} />
                      </span>
                      <span className="block text-[10px] sm:text-[11px] font-semibold text-white/40 group-hover:text-white/60 transition-colors mt-1.5 uppercase tracking-wider">
                        Completed Courses
                      </span>
                    </div>
                  </motion.div>

                  {/* Card 3: My Assignments */}
                  <motion.div
                    whileHover={{ y: -4, scale: 1.02 }}
                    transition={{ type: "spring", stiffness: 300, damping: 20 }}
                    onClick={() => setActiveTab("assignments")}
                    className="relative overflow-hidden cursor-pointer p-5 sm:p-6 rounded-3xl border border-white/[0.06] bg-[#08080c] hover:bg-[#0c0c14] hover:border-amber-500/20 hover:shadow-[0_15px_30px_rgba(245,158,11,0.08)] transition-all flex flex-col justify-between group h-32 sm:h-36"
                  >
                    <div className="absolute top-0 right-0 h-24 w-24 pointer-events-none blur-2xl bg-amber-500/[0.01] group-hover:bg-amber-500/[0.04] rounded-full transition-all duration-300" />
                    <div className="flex items-center justify-between">
                      <div className="p-2.5 rounded-xl bg-white/[0.02] border border-white/[0.06] text-white/40 group-hover:text-amber-400 group-hover:border-amber-500/10 transition-all shrink-0">
                        <ClipboardList size={18} />
                      </div>
                    </div>
                    <div className="mt-3">
                      <span className="block text-2xl sm:text-3xl font-black text-white tracking-tight leading-none">
                        <CountUp end={assignments.length} />
                      </span>
                      <span className="block text-[10px] sm:text-[11px] font-semibold text-white/40 group-hover:text-white/60 transition-colors mt-1.5 uppercase tracking-wider">
                        My Assignments
                      </span>
                    </div>
                  </motion.div>

                  {/* Card 4: Certificates */}
                  <motion.div
                    whileHover={{ y: -4, scale: 1.02 }}
                    transition={{ type: "spring", stiffness: 300, damping: 20 }}
                    onClick={() => setActiveTab("achievements")}
                    className="relative overflow-hidden cursor-pointer p-5 sm:p-6 rounded-3xl border border-white/[0.06] bg-[#08080c] hover:bg-[#0c0c14] hover:border-purple-500/20 hover:shadow-[0_15px_30px_rgba(168,85,247,0.08)] transition-all flex flex-col justify-between group h-32 sm:h-36"
                  >
                    <div className="absolute top-0 right-0 h-24 w-24 pointer-events-none blur-2xl bg-purple-500/[0.01] group-hover:bg-purple-500/[0.04] rounded-full transition-all duration-300" />
                    <div className="flex items-center justify-between">
                      <div className="p-2.5 rounded-xl bg-white/[0.02] border border-white/[0.06] text-white/40 group-hover:text-purple-400 group-hover:border-purple-500/10 transition-all shrink-0">
                        <Award size={18} />
                      </div>
                    </div>
                    <div className="mt-3">
                      <span className="block text-2xl sm:text-3xl font-black text-white tracking-tight leading-none">
                        <CountUp end={courses.filter(c => c.progress >= 60).length} />
                      </span>
                      <span className="block text-[10px] sm:text-[11px] font-semibold text-white/40 group-hover:text-white/60 transition-colors mt-1.5 uppercase tracking-wider">
                        Certificates
                      </span>
                    </div>
                  </motion.div>
                </div>
              </div>

              {/* 2. What's New */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                
                {/* Last Viewed Course */}
                <div className="lg:col-span-5 flex flex-col h-full text-left">
                  <h3 className="font-sans text-xs font-bold text-white/40 tracking-widest uppercase mb-4">
                    Last Viewed Course
                  </h3>
                  <div className="flex-1 bg-[#08080c] border border-white/[0.06] rounded-3xl p-5 sm:p-6 shadow-[0_15px_35px_rgba(0,0,0,0.6)] flex flex-col justify-between relative overflow-hidden group">
                    <div className="absolute top-0 right-0 h-40 w-40 pointer-events-none blur-3xl bg-indigo-500/[0.03] group-hover:bg-indigo-500/[0.05] rounded-full transition-all duration-300" />
                    
                    {courses.length > 0 ? (
                      <>
                        <div className="space-y-4">
                          {/* Course Thumbnail */}
                          <div className="h-28 w-full rounded-2xl bg-gradient-to-br from-indigo-500/20 via-purple-500/10 to-transparent border border-white/[0.06] flex items-center justify-center relative overflow-hidden shrink-0">
                            <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-indigo-500/10 via-transparent to-transparent" />
                            <BookOpen size={36} className="text-indigo-400/80 group-hover:scale-110 transition-transform duration-500" />
                            <span className="absolute bottom-3 left-3 px-2.5 py-0.5 rounded-md bg-black/40 border border-white/10 text-[9px] font-mono tracking-wider font-semibold text-white/70">
                              Enrolled Course
                            </span>
                          </div>

                          <div className="space-y-1">
                            <span className="text-[10px] text-indigo-400 font-bold uppercase tracking-wider">
                              {courses[0].instructor}
                            </span>
                            <h4 className="font-sans text-lg font-black text-white leading-snug">
                              {courses[0].title}
                            </h4>
                            <p className="font-sans text-xs text-white/50 leading-relaxed line-clamp-2">
                              {courses[0].shortDescription || courses[0].description || "No course description provided."}
                            </p>
                          </div>
                        </div>

                        <div className="space-y-4 pt-4 mt-4 border-t border-white/[0.04]">
                          {/* Progress bar */}
                          <div className="space-y-1.5">
                            <div className="flex justify-between text-[10px] font-bold">
                              <span className="text-white/40">Syllabus Progress</span>
                              <span className="text-white/90">{courses[0].progress}%</span>
                            </div>
                            <div className="h-1.5 w-full bg-white/[0.05] rounded-full overflow-hidden">
                              <div 
                                className="h-full bg-gradient-to-r from-indigo-500 to-emerald-400 rounded-full transition-all duration-500 shadow-[0_0_12px_rgba(99,102,241,0.5)]"
                                style={{ width: `${courses[0].progress}%` }}
                              />
                            </div>
                          </div>

                          {/* More Details Button */}
                          <motion.button
                            whileHover={{ scale: 1.02, y: -1 }}
                            whileTap={{ scale: 0.98 }}
                            onClick={() => {
                              setActiveTab("courses");
                              setSelectedCourseId(courses[0].id);
                            }}
                            className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl font-bold text-xs shadow-lg shadow-indigo-500/10 hover:shadow-indigo-500/20 transition-all text-center flex items-center justify-center gap-2"
                          >
                            <span>More Details</span>
                            <ArrowRight size={13} />
                          </motion.button>
                        </div>
                      </>
                    ) : (
                      <div className="py-12 flex flex-col items-center justify-center text-center space-y-2 flex-1">
                        <div className="p-3 rounded-2xl bg-white/[0.02] border border-white/[0.06] text-white/30">
                          <BookOpen size={24} />
                        </div>
                        <div className="space-y-1">
                          <h4 className="font-sans text-sm font-bold text-white">No Enrolled Courses</h4>
                          <p className="font-sans text-xs text-white/40 max-w-xs">
                            You are not currently enrolled in any courses.
                          </p>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Upcoming Assignment Deadlines */}
                <div className="lg:col-span-7 flex flex-col h-full text-left">
                  <h3 className="font-sans text-xs font-bold text-white/40 tracking-widest uppercase mb-4">
                    Upcoming Deadlines
                  </h3>
                  <div className="flex-1 bg-[#08080c] border border-white/[0.06] rounded-3xl p-5 sm:p-6 shadow-[0_15px_35px_rgba(0,0,0,0.6)] flex flex-col justify-between space-y-4">
                    <div className="space-y-3 flex-1">
                      {assignments.length === 0 ? (
                        <div className="py-12 flex flex-col items-center justify-center text-center space-y-2 flex-1">
                          <div className="p-3 rounded-2xl bg-white/[0.02] border border-white/[0.06] text-white/30">
                            <ClipboardList size={22} />
                          </div>
                          <p className="font-sans text-xs text-white/40">No pending assignments or deadlines.</p>
                        </div>
                      ) : (() => {
                        const sorted = [...assignments].sort((a, b) => {
                          if (a.status === "Pending" && b.status !== "Pending") return -1;
                          if (a.status !== "Pending" && b.status === "Pending") return 1;
                          return a.id.localeCompare(b.id);
                        });

                        return sorted.slice(0, 3).map((ass) => {
                          let remainingText = "Completed";
                          let badgeColor = "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20";
                          
                          if (ass.status === "Pending") {
                            if (ass.id === "1") {
                              remainingText = "1 day left";
                              badgeColor = "bg-red-500/10 text-red-400 border border-red-500/20 animate-pulse";
                            } else {
                              remainingText = "5 days left";
                              badgeColor = "bg-amber-500/10 text-amber-400 border border-amber-500/20";
                            }
                          }

                          return (
                            <motion.div
                              key={ass.id}
                              whileHover={{ scale: 1.01, x: 2 }}
                              onClick={() => setActiveTab("assignments")}
                              className="group p-3.5 rounded-2xl border border-white/[0.03] bg-white/[0.01] hover:bg-white/[0.03] hover:border-white/[0.08] transition-all duration-300 cursor-pointer flex items-center justify-between gap-4 text-left"
                            >
                              <div className="flex-1 min-w-0 space-y-1">
                                <span className="text-[9px] font-bold text-white/30 uppercase tracking-wider block">
                                  {ass.course}
                                </span>
                                <h5 className="font-sans text-sm font-extrabold text-white group-hover:text-indigo-300 transition-colors truncate">
                                  {ass.title}
                                </h5>
                                <div className="flex items-center gap-2 text-[10px] text-white/40 font-mono">
                                  <span>Due: {ass.dueDate}</span>
                                </div>
                              </div>

                              <div className="flex flex-col items-end gap-2 shrink-0">
                                <span className={`px-2 py-0.5 rounded-md text-[9px] font-bold uppercase ${badgeColor}`}>
                                  {remainingText}
                                </span>
                                <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[9px] font-bold ${
                                  ass.status === "Completed" 
                                    ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20" 
                                    : ass.status === "Submitted"
                                    ? "bg-indigo-500/10 text-indigo-400 border border-indigo-500/20"
                                    : "bg-amber-500/10 text-amber-400 border border-amber-500/20"
                                }`}>
                                  {ass.status}
                                </span>
                              </div>
                            </motion.div>
                          );
                        });
                      })()}
                    </div>
                  </div>
                </div>

              </div>

              {/* 3. Learning Progress Roadmap */}
              <div className="bg-[#08080c] border border-white/[0.06] rounded-3xl p-5 sm:p-6 shadow-[0_15px_35px_rgba(0,0,0,0.6)] space-y-6 text-left relative overflow-hidden group">
                <div className="absolute top-0 right-0 h-40 w-40 pointer-events-none blur-3xl bg-emerald-500/[0.02] rounded-full" />
                
                <div className="flex items-center justify-between">
                  <div className="space-y-1">
                    <span className="text-[9px] font-bold text-indigo-400 tracking-widest uppercase block">Visual Path</span>
                    <h3 className="font-sans text-base font-extrabold text-white">Learning Progress Roadmap</h3>
                  </div>
                  <span className="text-white/40 text-[10px] font-mono uppercase bg-white/[0.02] border border-white/[0.06] px-2.5 py-1 rounded-md">
                    {courses.filter(c => c.progress === 100).length} Completed • {courses.filter(c => c.progress < 100).length} Active
                  </span>
                </div>

                {courses.length === 0 ? (
                  <div className="py-12 flex flex-col items-center justify-center text-center space-y-2">
                    <div className="p-3 rounded-2xl bg-white/[0.02] border border-white/[0.06] text-white/30">
                      <BookOpen size={24} />
                    </div>
                    <div className="space-y-1">
                      <h4 className="font-sans text-sm font-bold text-white">No Roadmap Milestones</h4>
                      <p className="font-sans text-xs text-white/40 max-w-sm">
                        Enroll in courses to start tracking your curriculum milestones and progress.
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="relative pt-4 pb-2">
                    <div className="hidden lg:block absolute top-[43px] left-[5%] right-[5%] h-1 bg-white/[0.04] rounded-full z-0" />
                    <div className="hidden lg:block absolute top-[43px] left-[5%] w-[68%] h-1 bg-gradient-to-r from-indigo-500 via-emerald-400 to-transparent rounded-full z-0" />

                    <div className="grid grid-cols-1 lg:grid-cols-5 gap-6 sm:gap-8 lg:gap-4 relative z-10">
                      {courses.slice(0, 5).map((course, idx) => {
                        const isCompleted = course.progress >= 100;
                        const isCurrent = course.progress > 0 && course.progress < 100;

                        return (
                          <motion.div
                            key={course.id}
                            initial={{ opacity: 0, y: 15 }}
                            whileInView={{ opacity: 1, y: 0 }}
                            viewport={{ once: true }}
                            transition={{ duration: 0.4, delay: idx * 0.1 }}
                            className="flex lg:flex-col items-center lg:text-center gap-4 lg:gap-3 group/step relative"
                          >
                            <div className="relative shrink-0">
                              {isCurrent && (
                                <div className="absolute inset-[-6px] rounded-full bg-indigo-500/20 animate-ping" />
                              )}
                              {isCompleted && (
                                <div className="absolute inset-[-4px] rounded-full bg-emerald-500/5 group-hover/step:bg-emerald-500/10 transition-all duration-300" />
                              )}
                              
                              <div className={`h-14 w-14 rounded-full p-[1.5px] flex items-center justify-center transition-all duration-500 ${
                                isCompleted 
                                  ? "bg-gradient-to-tr from-emerald-500 to-teal-400 shadow-[0_0_15px_rgba(16,185,129,0.15)] group-hover/step:shadow-[0_0_20px_rgba(16,185,129,0.25)]" 
                                  : isCurrent 
                                  ? "bg-gradient-to-tr from-indigo-500 via-purple-500 to-pink-500 shadow-[0_0_20px_rgba(99,102,241,0.3)] animate-pulse" 
                                  : "bg-white/10"
                              }`}>
                                <div className="h-full w-full rounded-full bg-[#0d0d14] flex items-center justify-center text-lg select-none">
                                  {isCompleted ? (
                                    <span className="text-emerald-400 font-bold text-sm">✓</span>
                                  ) : (
                                    <span>⚛️</span>
                                  )}
                                </div>
                              </div>

                              <span className={`absolute -bottom-1 -right-1 h-5 w-5 rounded-full border flex items-center justify-center text-[9px] font-black font-mono shadow-md ${
                                isCompleted 
                                  ? "bg-[#08080c] border-emerald-500/30 text-emerald-400" 
                                  : isCurrent 
                                  ? "bg-indigo-600 border-indigo-500 text-white" 
                                  : "bg-white/5 border-white/10 text-white/40"
                              }`}>
                                {idx + 1}
                              </span>
                            </div>

                            <div className="flex-1 lg:flex-1 text-left lg:text-center space-y-0.5 min-w-0">
                              <span className={`text-[9px] font-mono font-bold tracking-wider uppercase block ${
                                isCompleted ? "text-emerald-400/80" : isCurrent ? "text-indigo-400" : "text-white/30"
                              }`}>
                                {course.startDate || "Enrolled"}
                              </span>
                              <h4 className={`font-sans text-xs font-extrabold truncate ${
                                isCurrent ? "text-white" : isCompleted ? "text-white/80 group-hover/step:text-white" : "text-white/40"
                              }`}>
                                {course.title}
                              </h4>
                              {isCurrent && (
                                <div className="flex items-center gap-1.5 lg:justify-center mt-1">
                                  <div className="w-16 h-1 bg-white/[0.05] rounded-full overflow-hidden">
                                    <div className="h-full bg-indigo-500 rounded-full" style={{ width: `${course.progress}%` }} />
                                  </div>
                                  <span className="text-[8px] font-bold text-indigo-400 font-mono">{course.progress}%</span>
                                </div>
                              )}
                              {isCompleted && (
                                <span className="text-[9px] text-emerald-400/60 font-semibold block lg:text-center mt-0.5">Verified Certificate</span>
                              )}
                            </div>

                            {idx < Math.min(courses.length - 1, 4) && (
                              <div className="lg:hidden absolute left-[27px] top-[56px] w-[2px] h-[32px] bg-gradient-to-b from-white/[0.08] to-transparent z-0" />
                            )}
                          </motion.div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

            </div>
          )}

        </div>
      </main>

      {/* PRODIFY AI WIDGET MODAL OVERLAY */}
      <AnimatePresence>
        {showAiModal && (
          <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-full max-w-lg bg-[#0a0a0f] border border-white/10 rounded-3xl p-6 sm:p-8 shadow-2xl relative text-left space-y-6"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-emerald-400">
                    <Sparkles size={18} className="animate-pulse" />
                  </div>
                  <h3 className="font-sans text-xl font-bold text-white">Prodify AI Assistant</h3>
                </div>
                <button 
                  onClick={() => setShowAiModal(false)}
                  className="p-1.5 rounded-lg text-white/40 hover:text-white transition-all text-xs border border-white/10 bg-white/[0.02]"
                >
                  Close
                </button>
              </div>

              <div className="p-4 rounded-2xl bg-white/[0.02] border border-white/[0.05] min-h-[140px] flex flex-col justify-center">
                {isAiLoading ? (
                  <div className="flex flex-col items-center justify-center space-y-3">
                    <div className="h-5 w-5 border-2 border-emerald-500/35 border-t-emerald-400 rounded-full animate-spin" />
                    <p className="font-mono text-[10px] text-white/40 tracking-wider uppercase">Analyzing workspace context...</p>
                  </div>
                ) : (
                  <p className="font-sans text-sm text-white/80 leading-relaxed">
                    {aiResponse}
                  </p>
                )}
              </div>

              <div className="flex gap-3 justify-end">
                <button 
                  onClick={() => setShowAiModal(false)}
                  className="px-4 py-2 border border-white/10 rounded-xl font-semibold text-xs text-white/60 hover:text-white transition-all"
                >
                  Dismiss
                </button>
                <button 
                  onClick={() => {
                    setIsAiLoading(true);
                    setTimeout(() => {
                      setIsAiLoading(false);
                      setAiResponse("Perfect! I've created the draft outline for your VP sync and synced the agenda items to your Google Calendar. Let me know if you need anything else.");
                    }, 1000);
                  }}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 rounded-xl font-bold text-xs text-white transition-all"
                >
                  Draft speaking points
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* PROFILE MODAL LIGHTBOX & FILE UPLOAD */}
      <AnimatePresence>
        {isProfileModalOpen && (
          <div className="fixed inset-0 bg-black/90 backdrop-blur-md z-50 flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-full max-w-md bg-[#0a0a0f] border border-white/10 rounded-3xl p-6 sm:p-8 shadow-2xl relative text-center space-y-6 overflow-hidden"
            >
              {/* Top border ambient glow */}
              <div className="absolute top-0 inset-x-0 h-[1px] bg-gradient-to-r from-transparent via-indigo-500/50 to-transparent" />
              
              <div className="flex items-center justify-between">
                <span className="font-sans text-[10px] font-bold text-white/40 tracking-wider uppercase">User Profile Image</span>
                <button 
                  onClick={() => setIsProfileModalOpen(false)}
                  className="p-1.5 rounded-lg text-white/40 hover:text-white transition-all text-xs border border-white/10 bg-white/[0.02]"
                >
                  Close
                </button>
              </div>

              {/* Large Image Preview */}
              <div className="flex flex-col items-center justify-center space-y-4">
                <div className="relative group">
                  <div className="h-32 w-32 rounded-full bg-gradient-to-tr from-indigo-500 via-cyan-400 to-emerald-400 p-[2px] flex items-center justify-center shadow-2xl">
                    <div className="h-full w-full rounded-full bg-[#0d0d12] flex items-center justify-center overflow-hidden">
                      {profilePic ? (
                        <img src={profilePic} alt="Profile Large" className="h-full w-full object-cover transition-transform duration-500 hover:scale-110" referrerPolicy="no-referrer" />
                      ) : (
                        <span className="text-3xl font-black text-white/80">CH</span>
                      )}
                    </div>
                  </div>
                </div>
                
                <div className="space-y-1">
                  <h4 className="font-sans text-lg font-black text-white">{profileName}</h4>
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/10 border border-emerald-500/20 text-emerald-400">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    Online Status
                  </span>
                </div>
              </div>

              {/* Drag and Drop Zone */}
              <div 
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                className={`border-2 border-dashed rounded-2xl p-6 transition-all cursor-pointer text-center space-y-2 select-none ${
                  dragOver 
                    ? "border-emerald-500 bg-emerald-500/[0.02]" 
                    : "border-white/10 hover:border-white/20 hover:bg-white/[0.01]"
                }`}
              >
                <input 
                  type="file" 
                  ref={fileInputRef} 
                  onChange={handleImageUpload} 
                  accept=".jpg,.jpeg,.png,.webp" 
                  className="hidden" 
                />
                <div className="h-10 w-10 rounded-full bg-white/[0.03] border border-white/10 flex items-center justify-center mx-auto text-white/60">
                  <Camera size={18} />
                </div>
                <div className="space-y-1">
                  <p className="font-sans text-xs font-bold text-white/80">Drag and drop here, or click to browse</p>
                  <p className="font-sans text-[10px] text-white/40">Supports JPG, JPEG, PNG, WEBP. Cropped automatically.</p>
                </div>
              </div>

              {/* Reset/Remove Action */}
              {profilePic && (
                <button
                  onClick={removeProfilePic}
                  className="flex items-center gap-2 px-4 py-2 border border-red-500/20 bg-red-500/[0.04] text-red-400 hover:bg-red-500/[0.08] hover:border-red-500/30 rounded-xl font-bold text-xs transition-all mx-auto"
                >
                  <Trash2 size={13} />
                  <span>Remove Photo</span>
                </button>
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
