import React, { useState } from "react";
import { createPortal } from "react-dom";
import { motion, AnimatePresence } from "motion/react";
import {
  FileText, Award, MessageSquare, FolderOpen, Sliders, CheckCircle2,
  XCircle, Plus, Send, Upload, X, AlertCircle
} from "lucide-react";
import { Assignment, Certificate, DiscussionThread, Resource } from "../types/teacher";
import { Exam } from "./AdminDashboard/types";
import { adminApi, downloadProtectedFile } from "../lib/api";
import AssignmentsSection from "./common/AssignmentsSection";
import ResourcesSection from "./common/ResourcesSection";
import AssignmentSubmissionsModal from "./common/AssignmentSubmissionsModal";

interface LmsTabProps {
  assignments: Assignment[];
  exams: Exam[];
  certificates: Certificate[];
  discussions: DiscussionThread[];
  resources: Resource[];
  courses?: { id: string; title: string }[];
  activeSubTab?: string;
  defaultSection?: "certificates" | "exams" | "assignments" | "discussions" | "resources";
  hideSubNavigation?: boolean;
  onAddExam: (exam: Exam) => void;
  onPublishExamResults: (id: string) => void;
  onApproveCertificate: (id: string) => void;
  onRejectCertificate: (id: string) => void;
  onAddDiscussionReply: (threadId: string, content: string) => void;
  onCloseDiscussionThread: (threadId: string) => void;
  onAddResource: (resource: Resource) => void;
  onDeleteResource: (id: string, courseId?: string) => void;
  onReloadResources?: () => Promise<void> | void;
  onReloadAssignments?: () => Promise<void> | void;
  onNotify?: (msg: string) => void;
}

export default function LmsTab({
  assignments,
  exams,
  certificates,
  discussions,
  resources,
  courses = [],
  activeSubTab = "all",
  defaultSection,
  hideSubNavigation = false,
  onAddExam,
  onPublishExamResults,
  onApproveCertificate,
  onRejectCertificate,
  onAddDiscussionReply,
  onCloseDiscussionThread,
  onAddResource,
  onDeleteResource,
  onReloadResources,
  onReloadAssignments,
  onNotify,
}: LmsTabProps) {
  const [currentSection, setCurrentSection] = useState<"certificates" | "exams" | "assignments" | "discussions" | "resources">(
    defaultSection || (["certificates", "exams", "assignments", "discussions", "resources"].includes(activeSubTab) ? (activeSubTab as any) : "certificates")
  );

  React.useEffect(() => {
    if (defaultSection) {
      setCurrentSection(defaultSection);
    } else if (["certificates", "exams", "assignments", "discussions", "resources"].includes(activeSubTab)) {
      setCurrentSection(activeSubTab as any);
    }
  }, [defaultSection, activeSubTab]);

  // New Exam state
  const [showAddExamModal, setShowAddExamModal] = useState(false);
  const [examTitle, setExamTitle] = useState("");
  const [examCourse, setExamCourse] = useState("react-adv");
  const [examDueDate, setExamDueDate] = useState("2026-07-20");
  const [examMaxPoints, setExamMaxPoints] = useState(100);

  // Resource Upload state
  const [showAddResourceModal, setShowAddResourceModal] = useState(false);
  const [showDiscardResourceConfirm, setShowDiscardResourceConfirm] = useState(false);
  const [resourceTitle, setResourceTitle] = useState("");
  const [resourceCourseId, setResourceCourseId] = useState("");
  const [resourceDescription, setResourceDescription] = useState("");
  const [resourceExternalUrl, setResourceExternalUrl] = useState("");
  const [resourceUploadFile, setResourceUploadFile] = useState<File | null>(null);
  const [resourceVisibility, setResourceVisibility] = useState<"Visible" | "Hidden">("Visible");
  const [isUploadingResource, setIsUploadingResource] = useState(false);
  const [resourceUploadError, setResourceUploadError] = useState<string | null>(null);

  const hasUnsavedResourceChanges =
    resourceTitle.trim() !== "" ||
    resourceDescription.trim() !== "" ||
    resourceExternalUrl.trim() !== "" ||
    Boolean(resourceUploadFile) ||
    resourceVisibility !== "Visible";

  const resetAndCloseResourceModal = () => {
    setShowDiscardResourceConfirm(false);
    setShowAddResourceModal(false);
    setResourceTitle("");
    setResourceDescription("");
    setResourceExternalUrl("");
    setResourceUploadFile(null);
    setResourceVisibility("Visible");
    setResourceUploadError(null);
  };

  const handleAttemptCloseResourceModal = () => {
    if (isUploadingResource) return;
    if (hasUnsavedResourceChanges) {
      setShowDiscardResourceConfirm(true);
      return;
    }
    resetAndCloseResourceModal();
  };

  React.useEffect(() => {
    if (!showAddResourceModal) return;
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
  }, [showAddResourceModal, showDiscardResourceConfirm, hasUnsavedResourceChanges, isUploadingResource]);

  // Admin Assignments Modal & Submissions state
  const [selectedAssignmentModal, setSelectedAssignmentModal] = useState<any | null>(null);
  const [showAssignmentFormModal, setShowAssignmentFormModal] = useState(false);
  const [editingAssignment, setEditingAssignment] = useState<any | null>(null);
  const [assignmentCourseId, setAssignmentCourseId] = useState("");
  const [assignmentTitle, setAssignmentTitle] = useState("");
  const [assignmentDescription, setAssignmentDescription] = useState("");
  const [assignmentDueDate, setAssignmentDueDate] = useState(() => new Date(Date.now() + 7 * 86400000).toISOString().split("T")[0]);
  const [assignmentMaxPoints, setAssignmentMaxPoints] = useState(100);
  const [assignmentStatus, setAssignmentStatus] = useState<"Published" | "Draft" | "Archived">("Published");
  const [assignmentUploadFile, setAssignmentUploadFile] = useState<File | null>(null);
  const [isSavingAssignment, setIsSavingAssignment] = useState(false);
  const [assignmentFormError, setAssignmentFormError] = useState<string | null>(null);
  const [deletingAssignmentTarget, setDeletingAssignmentTarget] = useState<any | null>(null);
  const [isDeletingAssignment, setIsDeletingAssignment] = useState(false);

  React.useEffect(() => {
    if (!resourceCourseId && courses.length > 0) {
      setResourceCourseId(courses[0].id);
    }
    if (!assignmentCourseId && courses.length > 0) {
      setAssignmentCourseId(courses[0].id);
    }
  }, [courses, resourceCourseId, assignmentCourseId]);

  // Reply content state
  const [replyContent, setReplyContent] = useState<Record<string, string>>({});

  const openCreateAssignmentModal = () => {
    setEditingAssignment(null);
    setAssignmentFormError(null);
    setAssignmentCourseId(courses[0]?.id || "");
    setAssignmentTitle("");
    setAssignmentDescription("");
    setAssignmentDueDate(new Date(Date.now() + 7 * 86400000).toISOString().split("T")[0]);
    setAssignmentMaxPoints(100);
    setAssignmentStatus("Published");
    setAssignmentUploadFile(null);
    setShowAssignmentFormModal(true);
  };

  const openEditAssignmentModal = (ass: any) => {
    setEditingAssignment(ass);
    setAssignmentFormError(null);
    setAssignmentCourseId(String(ass.courseId || courses[0]?.id || ""));
    setAssignmentTitle(ass.title || "");
    setAssignmentDescription(ass.description || ass.instructions || "");
    setAssignmentDueDate(ass.dueDate || new Date(Date.now() + 7 * 86400000).toISOString().split("T")[0]);
    setAssignmentMaxPoints(Number(ass.maxPoints || 100));
    setAssignmentStatus((ass.status === "Draft" || ass.status === "Archived" ? ass.status : "Published"));
    setAssignmentUploadFile(null);
    setShowAssignmentFormModal(true);
  };

  const handleSaveAdminAssignment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSavingAssignment) return;
    setAssignmentFormError(null);

    const targetCourseId = assignmentCourseId || editingAssignment?.courseId || courses[0]?.id;
    if (!targetCourseId) {
      setAssignmentFormError("Please select a course for this assignment.");
      return;
    }
    if (!assignmentTitle.trim()) {
      setAssignmentFormError("Assignment title is required.");
      return;
    }
    if (!assignmentDueDate) {
      setAssignmentFormError("Due date is required.");
      return;
    }

    setIsSavingAssignment(true);
    try {
      let payload: FormData | any;
      if (assignmentUploadFile) {
        const fd = new FormData();
        fd.append("title", assignmentTitle.trim());
        fd.append("description", assignmentDescription.trim());
        fd.append("dueDate", assignmentDueDate);
        fd.append("maxPoints", String(assignmentMaxPoints || 100));
        fd.append("status", assignmentStatus);
        fd.append("file", assignmentUploadFile, assignmentUploadFile.name);
        payload = fd;
      } else {
        payload = {
          title: assignmentTitle.trim(),
          description: assignmentDescription.trim(),
          dueDate: assignmentDueDate,
          maxPoints: Number(assignmentMaxPoints || 100),
          status: assignmentStatus
        };
      }

      if (editingAssignment) {
        await adminApi.updateCourseAssignment(targetCourseId, editingAssignment.id, payload);
        onNotify?.("Assignment updated successfully.");
      } else {
        await adminApi.createCourseAssignment(targetCourseId, payload);
        onNotify?.("Assignment created successfully.");
      }
      setShowAssignmentFormModal(false);
      await onReloadAssignments?.();
    } catch (err: any) {
      setAssignmentFormError(err?.message || "Failed to save assignment.");
    } finally {
      setIsSavingAssignment(false);
    }
  };

  const handleConfirmDeleteAssignment = async () => {
    if (!deletingAssignmentTarget || isDeletingAssignment) return;
    const courseId = deletingAssignmentTarget.courseId || deletingAssignmentTarget.course_id;
    if (!courseId) {
      setDeletingAssignmentTarget(null);
      return;
    }
    setIsDeletingAssignment(true);
    try {
      await adminApi.deleteCourseAssignment(String(courseId), String(deletingAssignmentTarget.id));
      onNotify?.(`Assignment "${deletingAssignmentTarget.title}" deleted.`);
      setDeletingAssignmentTarget(null);
      await onReloadAssignments?.();
    } catch (err: any) {
      onNotify?.(err?.message || "Failed to delete assignment.");
    } finally {
      setIsDeletingAssignment(false);
    }
  };

  const handleCreateExam = (e: React.FormEvent) => {
    e.preventDefault();
    if (!examTitle.trim()) return;
    onAddExam({
      id: `ex-${Date.now()}`,
      title: examTitle,
      courseId: examCourse,
      courseTitle: examCourse === "react-adv" ? "Advanced React & Architecture" : "Swiss Typography & Editorial Layout",
      dueDate: examDueDate,
      maxPoints: examMaxPoints,
      status: "Published",
      passRate: 0,
      avgScore: 0,
    });
    setExamTitle("");
    setShowAddExamModal(false);
  };

  const handleCreateResource = async (e: React.FormEvent) => {
    e.preventDefault();
    setResourceUploadError(null);
    const targetCourseId = resourceCourseId || courses[0]?.id;
    if (!targetCourseId) {
      setResourceUploadError("Please select a course first.");
      return;
    }
    if (!resourceTitle.trim()) {
      setResourceUploadError("Resource title is required.");
      return;
    }
    if (!resourceUploadFile && !resourceExternalUrl.trim()) {
      setResourceUploadError("Please upload a file from your computer or provide an external URL.");
      return;
    }

    setIsUploadingResource(true);
    try {
      const fd = new FormData();
      fd.append("title", resourceTitle.trim());
      if (resourceDescription.trim()) fd.append("description", resourceDescription.trim());
      if (resourceExternalUrl.trim()) fd.append("externalUrl", resourceExternalUrl.trim());
      fd.append("visibility", resourceVisibility);
      if (resourceUploadFile) {
        fd.append("file", resourceUploadFile, resourceUploadFile.name);
      }

      const res = await adminApi.createCourseResource(targetCourseId, fd);
      if (res.success) {
        if (onReloadResources) {
          await onReloadResources();
        } else if (res.data?.resource) {
          onAddResource(res.data.resource);
        }
        setResourceTitle("");
        setResourceDescription("");
        setResourceExternalUrl("");
        setResourceUploadFile(null);
        setResourceVisibility("Visible");
        setShowAddResourceModal(false);
      } else {
        setResourceUploadError(res.message || "Failed to upload resource.");
      }
    } catch (err: any) {
      setResourceUploadError(err?.message || "Failed to upload resource.");
    } finally {
      setIsUploadingResource(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Sub Navigation */}
      {!hideSubNavigation && (
        <div className="flex flex-wrap items-center gap-2 p-1.5 rounded-2xl bg-white/[0.02] border border-white/[0.06] backdrop-blur-md">
          {[
            { id: "certificates", label: "Certificates", count: certificates.length, icon: Award },
            { id: "exams", label: "Examinations", count: exams.length, icon: Sliders },
            { id: "assignments", label: "Assignments", count: assignments.length, icon: FileText },
            { id: "discussions", label: "Discussions", count: discussions.length, icon: MessageSquare },
            { id: "resources", label: "Library Resources", count: resources.length, icon: FolderOpen },
          ].map((tab) => {
            const Icon = tab.icon;
            const isActive = currentSection === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setCurrentSection(tab.id as any)}
                className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-mono font-medium transition-all cursor-pointer ${
                  isActive
                    ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 shadow-sm"
                    : "text-white/50 hover:text-white hover:bg-white/[0.02]"
                }`}
              >
                <Icon size={14} />
                <span>{tab.label}</span>
                <span
                  className={`px-1.5 py-0.2 rounded-full text-[10px] ${
                    isActive ? "bg-emerald-500/20 text-emerald-300" : "bg-white/10 text-white/40"
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Certificates Section */}
      {currentSection === "certificates" && (
        <div className="rounded-2xl border border-white/[0.06] bg-white/[0.02] p-5 backdrop-blur-md space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-white/[0.04]">
            <h3 className="text-sm font-bold text-white uppercase tracking-wider">
              Graduation &amp; Accredited Certificates
            </h3>
            <span className="text-xs font-mono text-white/40">Total: {certificates.length}</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {certificates.map((cert) => (
              <div
                key={cert.id}
                className="p-4 rounded-xl bg-black/40 border border-white/[0.04] space-y-3 hover:border-emerald-500/20 transition-all"
              >
                <div className="flex items-start justify-between">
                  <div>
                    <h4 className="text-sm font-bold text-white">{cert.studentName}</h4>
                    <p className="text-xs text-emerald-400 font-mono mt-0.5">{cert.courseTitle}</p>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[9px] font-mono font-bold uppercase ${
                      cert.status === "Approved"
                        ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20"
                        : "bg-amber-500/10 text-amber-400 border border-amber-500/20"
                    }`}
                  >
                    {cert.status}
                  </span>
                </div>

                <div className="flex items-center justify-between text-xs font-mono text-white/50 pt-2 border-t border-white/[0.04]">
                  <span>GPA: <strong className="text-white">{cert.gpa}</strong></span>
                  <div className="flex items-center gap-1.5">
                    {cert.status !== "Approved" && (
                      <button
                        onClick={() => onApproveCertificate(cert.id)}
                        className="px-2.5 py-1 rounded-lg bg-emerald-500/10 hover:bg-emerald-500 text-emerald-400 hover:text-black font-sans text-xs font-bold transition-all cursor-pointer"
                      >
                        Approve &amp; Sign
                      </button>
                    )}
                    <button
                      onClick={() => onRejectCertificate(cert.id)}
                      className="p-1.5 rounded-lg bg-red-500/10 hover:bg-red-500 text-red-400 hover:text-white transition-all cursor-pointer"
                      title="Reject Certificate"
                    >
                      <XCircle size={14} />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Exams Section */}
      {currentSection === "exams" && (
        <div className="space-y-4">
          <div className="flex justify-between items-center">
            <h3 className="text-sm font-bold text-white uppercase tracking-wider">
              Examination Schedules &amp; Scores
            </h3>
            <button
              onClick={() => setShowAddExamModal(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black font-sans text-xs font-bold transition-all shadow-md shadow-emerald-500/20 cursor-pointer"
            >
              <Plus size={14} />
              <span>Create Exam</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {exams.map((exam) => (
              <div
                key={exam.id}
                className="p-5 rounded-2xl bg-white/[0.02] border border-white/[0.06] backdrop-blur-md space-y-3"
              >
                <div className="flex items-start justify-between">
                  <span className="px-2 py-0.5 rounded-full text-[9px] font-mono font-bold bg-white/5 text-white/60">
                    Due: {exam.dueDate}
                  </span>
                  <span className="text-[10px] font-mono text-emerald-400">{exam.status}</span>
                </div>
                <h4 className="text-sm font-bold text-white">{exam.title}</h4>
                <p className="text-xs text-white/50 font-mono">{exam.courseTitle}</p>

                <div className="pt-3 border-t border-white/[0.04] flex items-center justify-between text-xs font-mono text-white/60">
                  <span>Pass Rate: {exam.passRate || 0}%</span>
                  <span>Avg: {exam.avgScore || 0} pts</span>
                </div>

                {exam.status !== "Published" && (
                  <button
                    onClick={() => onPublishExamResults(exam.id)}
                    className="w-full py-1.5 rounded-xl bg-emerald-500/10 hover:bg-emerald-500 text-emerald-400 hover:text-black text-xs font-bold font-sans transition-all cursor-pointer"
                  >
                    Publish Results
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Assignments Section (Unified Shared Component Matching Teacher Design) */}
      {currentSection === "assignments" && (
        <AssignmentsSection
          role="admin"
          scope="global"
          assignments={assignments as any[]}
          courses={courses}
          title="Assignments & Submissions"
          subtitle="Create, filter, edit, delete, and inspect student submissions and grades across all academy courses."
          onCreateClick={courses.length > 0 ? openCreateAssignmentModal : undefined}
          createLabel="Create Assignment"
          onSelectAssignment={(ass) => setSelectedAssignmentModal(ass)}
          onEditAssignment={(ass) => openEditAssignmentModal(ass)}
          onDeleteAssignment={(ass) => setDeletingAssignmentTarget(ass)}
          onDownloadAttachment={(url, name) => {
            downloadProtectedFile(url, name).catch((err: any) =>
              onNotify?.(err?.message || "Failed to download attachment.")
            );
          }}
        />
      )}

      {/* Discussions Section */}
      {currentSection === "discussions" && (
        <div className="rounded-2xl border border-white/[0.06] bg-white/[0.02] p-5 backdrop-blur-md space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-white/[0.04]">
            <h3 className="text-sm font-bold text-white uppercase tracking-wider">
              Student QA &amp; Interactive Forum
            </h3>
            <span className="text-xs font-mono text-white/40">{discussions.length} Threads</span>
          </div>

          <div className="space-y-4">
            {discussions.map((disc) => (
              <div
                key={disc.id}
                className="p-4 rounded-xl bg-black/40 border border-white/[0.04] space-y-3"
              >
                <div className="flex items-start justify-between">
                  <div>
                    <h4 className="text-xs font-bold text-white">{disc.title}</h4>
                    <p className="text-[10px] text-white/40 font-mono mt-0.5">
                      By {disc.studentName} · {disc.courseTitle} · {disc.time}
                    </p>
                  </div>
                  <button
                    onClick={() => onCloseDiscussionThread(disc.id)}
                    className="text-[10px] font-mono text-white/40 hover:text-emerald-400 transition-colors"
                  >
                    Archive Thread
                  </button>
                </div>

                <p className="text-xs text-white/80 bg-white/[0.02] p-3 rounded-xl border border-white/[0.04]">
                  {disc.text}
                </p>

                {/* Existing Replies */}
                {disc.replies && disc.replies.length > 0 && (
                  <div className="space-y-2 pl-4 border-l-2 border-emerald-500/20">
                    {disc.replies.map((rep) => (
                      <div key={rep.id} className="text-xs space-y-1">
                        <div className="flex items-center gap-2 font-mono text-[10px] text-emerald-400">
                          <span>{rep.sender || rep.authorName}</span>
                          <span className="text-white/30">({rep.role || rep.authorRole})</span>
                        </div>
                        <p className="text-white/70">{rep.text || rep.content}</p>
                      </div>
                    ))}
                  </div>
                )}

                {/* Reply Form */}
                <div className="flex items-center gap-2 pt-2">
                  <input
                    type="text"
                    value={replyContent[disc.id] || ""}
                    onChange={(e) =>
                      setReplyContent((prev) => ({ ...prev, [disc.id]: e.target.value }))
                    }
                    placeholder="Write an administrative reply..."
                    className="flex-1 bg-white/[0.03] border border-white/10 rounded-xl px-3 py-1.5 text-xs text-white placeholder-white/30 focus:outline-none focus:border-emerald-500/50"
                  />
                  <button
                    onClick={() => {
                      const text = replyContent[disc.id];
                      if (!text?.trim()) return;
                      onAddDiscussionReply(disc.id, text);
                      setReplyContent((prev) => ({ ...prev, [disc.id]: "" }));
                    }}
                    className="px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-bold flex items-center gap-1 transition-all cursor-pointer"
                  >
                    <Send size={12} />
                    <span>Reply</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Resources Section (Unified Shared Component) */}
      {currentSection === "resources" && (
        <ResourcesSection
          role="admin"
          scope="global"
          resources={resources as any[]}
          courses={courses}
          title="Curriculum Documents & Assets"
          subtitle="Search, filter by course or file type, download, and manage uploaded resources across all academy courses."
          onCreateClick={() => {
            setResourceUploadError(null);
            if (!resourceCourseId && courses.length > 0) setResourceCourseId(courses[0].id);
            setShowAddResourceModal(true);
          }}
          createLabel="Add Resource"
          onDownload={(resItem) => {
            downloadProtectedFile(
              resItem.downloadUrl || resItem.fileUrl || resItem.externalUrl || "",
              resItem.fileName || resItem.title
            ).catch((err: any) => onNotify?.(err?.message || "Failed to download resource."));
          }}
          onDelete={(resItem) => onDeleteResource(resItem.id, resItem.courseId)}
        />
      )}

      {/* Add Exam Modal */}
      <AnimatePresence>
        {showAddExamModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-full max-w-md bg-[#090a0d] border border-white/10 rounded-2xl p-6 space-y-4"
            >
              <h3 className="text-sm font-bold text-white">Create Examination Assessment</h3>
              <form onSubmit={handleCreateExam} className="space-y-3">
                <div>
                  <label className="text-[10px] font-mono text-white/50 block mb-1">Title</label>
                  <input
                    type="text"
                    required
                    value={examTitle}
                    onChange={(e) => setExamTitle(e.target.value)}
                    placeholder="e.g. Modern Architecture Comprehensive Final"
                    className="w-full bg-white/[0.03] border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500/50"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-mono text-white/50 block mb-1">Due Date</label>
                  <input
                    type="date"
                    required
                    value={examDueDate}
                    onChange={(e) => setExamDueDate(e.target.value)}
                    className="w-full bg-white/[0.03] border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500/50"
                  />
                </div>
                <div className="flex justify-end gap-2 pt-3">
                  <button
                    type="button"
                    onClick={() => setShowAddExamModal(false)}
                    className="px-4 py-2 text-xs text-white/60 hover:text-white"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-bold rounded-xl"
                  >
                    Publish
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Add Resource Modal */}
      {typeof document !== "undefined" &&
        createPortal(
          <AnimatePresence>
            {showAddResourceModal && (
              <motion.div
                key="admin-lms-add-resource-backdrop"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.14 }}
                data-add-resource-modal="true"
                onClick={(e) => {
                  if (e.target === e.currentTarget) {
                    handleAttemptCloseResourceModal();
                  }
                }}
                className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
              >
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              transition={{ duration: 0.16 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg bg-[#090a0d] border border-white/10 rounded-2xl p-6 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto"
            >
              <div className="flex items-center justify-between border-b border-white/[0.06] pb-3">
                <h3 className="text-sm font-bold text-white">Upload Curriculum Resource</h3>
                <button
                  type="button"
                  aria-label="Close Add Resource modal"
                  onClick={handleAttemptCloseResourceModal}
                  className="p-1 rounded-lg text-white/45 hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>

              {showDiscardResourceConfirm && (
                <div
                  data-unsaved-confirm="true"
                  className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 space-y-2.5 text-xs"
                >
                  <p className="text-amber-200 font-semibold">
                    You have unsaved resource details. Discard changes and close?
                  </p>
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowDiscardResourceConfirm(false)}
                      className="px-3 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-white text-xs font-bold cursor-pointer"
                    >
                      Keep Editing
                    </button>
                    <button
                      type="button"
                      onClick={resetAndCloseResourceModal}
                      className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold cursor-pointer"
                    >
                      Discard &amp; Close
                    </button>
                  </div>
                </div>
              )}

              <form onSubmit={handleCreateResource} className="space-y-3">
                {resourceUploadError && (
                  <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/25 text-rose-300 text-xs">
                    {resourceUploadError}
                  </div>
                )}
                <div>
                  <label className="text-[10px] font-mono text-white/50 block mb-1">Course</label>
                  <select
                    value={resourceCourseId}
                    onChange={(e) => setResourceCourseId(e.target.value)}
                    required
                    className="w-full bg-[#0d0e14] border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500/50"
                  >
                    {courses.map((c) => (
                      <option key={c.id} value={c.id} className="bg-[#0d0e14]">
                        {c.title}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-[10px] font-mono text-white/50 block mb-1">Resource Title</label>
                  <input
                    type="text"
                    dir="auto"
                    required
                    value={resourceTitle}
                    onChange={(e) => setResourceTitle(e.target.value)}
                    placeholder="e.g. Lecture Slides or برنامه امتحانات"
                    className="w-full bg-white/[0.03] border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500/50"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-mono text-white/50 block mb-1">Description (Optional)</label>
                  <textarea
                    rows={2}
                    dir="auto"
                    value={resourceDescription}
                    onChange={(e) => setResourceDescription(e.target.value)}
                    placeholder="Short description of this file..."
                    className="w-full bg-white/[0.03] border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500/50 resize-none"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-mono text-white/50 block mb-1">Upload File from Computer</label>
                  <label className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-white/[0.03] hover:bg-white/[0.06] border border-dashed border-white/15 text-xs text-white/75 cursor-pointer">
                    <span dir="auto" className="truncate">
                      {resourceUploadFile ? resourceUploadFile.name : "Choose file (PDF, Word, PPT, Excel, Image, Video, Audio, ZIP...)"}
                    </span>
                    <Upload size={14} className="text-indigo-400 shrink-0" />
                    <input
                      type="file"
                      className="hidden"
                      onChange={(e) => setResourceUploadFile(e.target.files?.[0] || null)}
                    />
                  </label>
                </div>
                <div>
                  <label className="text-[10px] font-mono text-white/50 block mb-1">Or External URL (Optional if file selected)</label>
                  <input
                    type="url"
                    value={resourceExternalUrl}
                    onChange={(e) => setResourceExternalUrl(e.target.value)}
                    placeholder="https://..."
                    className="w-full bg-white/[0.03] border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500/50"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-mono text-white/50 block mb-1">Visibility</label>
                  <select
                    value={resourceVisibility}
                    onChange={(e) => setResourceVisibility(e.target.value as "Visible" | "Hidden")}
                    className="w-full bg-[#0d0e14] border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500/50"
                  >
                    <option value="Visible" className="bg-[#0d0e14]">Visible to Students</option>
                    <option value="Hidden" className="bg-[#0d0e14]">Hidden (Admin/Teacher Only)</option>
                  </select>
                </div>
                <div className="flex justify-end gap-2 pt-3">
                  <button
                    type="button"
                    onClick={handleAttemptCloseResourceModal}
                    className="px-4 py-2 text-xs text-white/60 hover:text-white cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isUploadingResource}
                    className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-bold rounded-xl cursor-pointer"
                  >
                    {isUploadingResource ? "Uploading..." : "Add Resource"}
                  </button>
                </div>
              </form>
            </motion.div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}

      {/* Admin Create / Edit Assignment Modal */}
      <AnimatePresence>
        {showAssignmentFormModal && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
            onClick={(e) => {
              if (e.target === e.currentTarget && !isSavingAssignment) {
                setShowAssignmentFormModal(false);
              }
            }}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg bg-[#090a0f] border border-white/10 rounded-2xl p-6 space-y-4 text-left"
            >
              <div className="flex items-center justify-between border-b border-white/[0.06] pb-3">
                <h3 className="text-sm font-bold text-white">
                  {editingAssignment ? "Edit Assignment" : "Create New Assignment"}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowAssignmentFormModal(false)}
                  className="text-white/45 hover:text-white cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>

              <form onSubmit={handleSaveAdminAssignment} className="space-y-3 text-xs">
                {assignmentFormError && (
                  <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/25 text-rose-300 flex items-center gap-2">
                    <AlertCircle size={14} className="shrink-0" />
                    <span>{assignmentFormError}</span>
                  </div>
                )}

                <div>
                  <label className="text-[10px] font-mono text-white/50 block mb-1">Course</label>
                  <select
                    value={assignmentCourseId}
                    disabled={Boolean(editingAssignment)}
                    onChange={(e) => setAssignmentCourseId(e.target.value)}
                    required
                    className="w-full bg-[#0d0e14] border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500 disabled:opacity-60"
                  >
                    {courses.map((c) => (
                      <option key={c.id} value={c.id} className="bg-[#0d0e14]">
                        {c.title}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-[10px] font-mono text-white/50 block mb-1">Assignment Title</label>
                  <input
                    type="text"
                    dir="auto"
                    required
                    value={assignmentTitle}
                    onChange={(e) => setAssignmentTitle(e.target.value)}
                    placeholder="e.g. Week 4 Project Architecture"
                    className="w-full bg-white/[0.03] border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="text-[10px] font-mono text-white/50 block mb-1">Instructions &amp; Description</label>
                  <textarea
                    rows={3}
                    dir="auto"
                    value={assignmentDescription}
                    onChange={(e) => setAssignmentDescription(e.target.value)}
                    placeholder="Describe objectives, grading criteria, and deliverables..."
                    className="w-full bg-white/[0.03] border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500 resize-none"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="text-[10px] font-mono text-white/50 block mb-1">Due Date</label>
                    <input
                      type="date"
                      required
                      value={assignmentDueDate}
                      onChange={(e) => setAssignmentDueDate(e.target.value)}
                      className="w-full bg-white/[0.03] border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-mono text-white/50 block mb-1">Max Points</label>
                    <input
                      type="number"
                      min={1}
                      max={1000}
                      value={assignmentMaxPoints}
                      onChange={(e) => setAssignmentMaxPoints(Number(e.target.value))}
                      className="w-full bg-white/[0.03] border border-white/10 rounded-xl px-3 py-2 text-xs text-white font-mono focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-mono text-white/50 block mb-1">Status</label>
                    <select
                      value={assignmentStatus}
                      onChange={(e) => setAssignmentStatus(e.target.value as any)}
                      className="w-full bg-[#0d0e14] border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
                    >
                      <option value="Published">Published</option>
                      <option value="Draft">Draft</option>
                      <option value="Archived">Archived</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="text-[10px] font-mono text-white/50 block mb-1">Attachment File (Optional)</label>
                  <label className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-white/[0.03] hover:bg-white/[0.06] border border-dashed border-white/15 text-xs text-white/75 cursor-pointer">
                    <span dir="auto" className="truncate">
                      {assignmentUploadFile ? assignmentUploadFile.name : "Choose reference file (PDF, DOCX, ZIP, Images...)"}
                    </span>
                    <Upload size={14} className="text-indigo-400 shrink-0" />
                    <input
                      type="file"
                      className="hidden"
                      onChange={(e) => setAssignmentUploadFile(e.target.files?.[0] || null)}
                    />
                  </label>
                </div>

                <div className="flex justify-end gap-2 pt-3 border-t border-white/[0.06]">
                  <button
                    type="button"
                    onClick={() => setShowAssignmentFormModal(false)}
                    className="px-4 py-2 text-xs text-white/60 hover:text-white cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSavingAssignment}
                    className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-bold rounded-xl cursor-pointer"
                  >
                    {isSavingAssignment ? "Saving..." : editingAssignment ? "Save Changes" : "Create Assignment"}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Delete Assignment Confirmation Modal */}
      <AnimatePresence>
        {deletingAssignmentTarget && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
            onClick={(e) => {
              if (e.target === e.currentTarget && !isDeletingAssignment) {
                setDeletingAssignmentTarget(null);
              }
            }}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm bg-[#090a0f] border border-rose-500/30 rounded-2xl p-5 space-y-4 text-left"
            >
              <h4 className="text-sm font-bold text-white">Delete Assignment?</h4>
              <p className="text-xs text-white/65 leading-relaxed">
                Are you sure you want to remove <strong className="text-white">{deletingAssignmentTarget.title}</strong>? Student submission records remain archived safely.
              </p>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setDeletingAssignmentTarget(null)}
                  className="px-3.5 py-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] text-xs font-bold text-white cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isDeletingAssignment}
                  onClick={handleConfirmDeleteAssignment}
                  className="px-3.5 py-2 rounded-xl bg-rose-500 hover:bg-rose-400 text-black text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  {isDeletingAssignment ? "Deleting..." : "Delete"}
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
          onReloadAssignments?.();
        }}
        onNotify={(msg) => onNotify?.(msg)}
      />
    </div>
  );
}
