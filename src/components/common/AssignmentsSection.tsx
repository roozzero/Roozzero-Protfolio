import React, { useMemo, useState } from "react";
import {
  ClipboardList,
  Search,
  Plus,
  Paperclip,
  Award,
  Edit3,
  Trash2,
  RefreshCw,
  AlertCircle,
  BookOpen
} from "lucide-react";

export interface SharedAssignmentAttachment {
  id: string | number;
  fileName: string;
  fileUrl?: string;
  downloadUrl?: string;
  fileSize?: string;
  fileType?: string;
}

export interface SharedAssignmentItem {
  id: string;
  courseId?: string;
  course_id?: string;
  courseTitle?: string;
  courseName?: string;
  title: string;
  description?: string;
  instructions?: string;
  startDate?: string;
  publishDate?: string;
  dueDate?: string;
  maxPoints?: number;
  status?: string;
  submissionType?: string;
  attachments?: SharedAssignmentAttachment[];
  attachmentUrl?: string;
  attachmentName?: string;
  submissionsCount?: number;
  gradedCount?: number;
  enrolledCount?: number;
  submissions?: any[];
  [key: string]: any;
}

export interface SharedAssignmentCourseOption {
  id: string;
  title: string;
}

interface AssignmentsSectionProps {
  role: "admin" | "teacher";
  scope: "global" | "course";
  assignments: SharedAssignmentItem[];
  courses?: SharedAssignmentCourseOption[];
  title?: string;
  subtitle?: string;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  onCreateClick?: () => void;
  createLabel?: string;
  onSelectAssignment: (assignment: SharedAssignmentItem) => void;
  onEditAssignment?: (assignment: SharedAssignmentItem) => void;
  onDeleteAssignment?: (assignment: SharedAssignmentItem) => void;
  onDownloadAttachment?: (url: string, fileName: string) => void;
  emptyMessage?: string;
}

export default function AssignmentsSection({
  role,
  scope,
  assignments,
  courses = [],
  title,
  subtitle,
  loading = false,
  error = null,
  onRetry,
  onCreateClick,
  createLabel = "Create Assignment",
  onSelectAssignment,
  onEditAssignment,
  onDeleteAssignment,
  onDownloadAttachment,
  emptyMessage
}: AssignmentsSectionProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [courseFilter, setCourseFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");

  const safeAssignments = Array.isArray(assignments) ? assignments : [];

  const filteredAssignments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return safeAssignments.filter((ass) => {
      if (scope === "global" && courseFilter !== "all") {
        if (String(ass.courseId || ass.course_id || "") !== String(courseFilter)) {
          return false;
        }
      }
      if (statusFilter !== "all") {
        const st = String(ass.status || "Published").toLowerCase();
        if (st !== statusFilter.toLowerCase()) return false;
      }
      if (q) {
        const titleMatch = String(ass.title || "").toLowerCase().includes(q);
        const courseMatch = String(ass.courseTitle || ass.courseName || "").toLowerCase().includes(q);
        const descMatch = String(ass.description || ass.instructions || "").toLowerCase().includes(q);
        if (!titleMatch && !courseMatch && !descMatch) return false;
      }
      return true;
    });
  }, [safeAssignments, scope, courseFilter, statusFilter, searchQuery]);

  const heading =
    title ||
    (scope === "course"
      ? `Course Assignments (${safeAssignments.length})`
      : "Assignments & Submissions");

  const descriptionText =
    subtitle ||
    (scope === "course"
      ? "Click any assignment card to inspect student submissions, download reference files, and manage grades."
      : "Manage course assignments, inspect student submissions, download attachments, and review grades.");

  return (
    <div
      className="space-y-5 text-left"
      data-shared-assignments="true"
      data-assignments-role={role}
      data-assignments-scope={scope}
    >
      {/* Header matching Teacher Assignment Reference Design */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/[0.06] pb-4">
        <div>
          <h3 className="text-base sm:text-lg font-extrabold text-white flex items-center gap-2">
            <ClipboardList size={18} className="text-indigo-400 shrink-0" />
            <span>{heading}</span>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-indigo-500/15 text-indigo-300 border border-indigo-500/25">
              {safeAssignments.length}
            </span>
          </h3>
          <p className="text-xs text-white/45 mt-1">{descriptionText}</p>
        </div>

        {onCreateClick && (
          <button
            type="button"
            onClick={onCreateClick}
            className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold flex items-center gap-1.5 shadow-lg shadow-indigo-600/20 transition-all cursor-pointer self-start sm:self-auto shrink-0"
          >
            <Plus size={14} />
            <span>{createLabel}</span>
          </button>
        )}
      </div>

      {/* Unified Search + Filter Toolbar (Teacher Design) */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 p-3 rounded-2xl bg-[#08080c] border border-white/[0.06]">
        <div className="relative flex-1">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-white/35" />
          <input
            type="text"
            dir="auto"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search assignments by title, course, or description..."
            className="w-full bg-black/40 border border-white/10 rounded-xl pl-9 pr-3 py-2 text-xs text-white placeholder-white/35 focus:outline-none focus:border-indigo-500/50"
          />
        </div>

        {scope === "global" && courses.length > 0 && (
          <select
            aria-label="Filter assignments by course"
            value={courseFilter}
            onChange={(e) => setCourseFilter(e.target.value)}
            className="bg-black/40 border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500/50 cursor-pointer"
          >
            <option value="all">All Courses ({safeAssignments.length})</option>
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
          </select>
        )}

        <select
          aria-label="Filter assignments by status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="bg-black/40 border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500/50 cursor-pointer"
        >
          <option value="all">All Statuses</option>
          <option value="Published">Published</option>
          <option value="Draft">Draft</option>
          <option value="Closed">Closed</option>
          <option value="Archived">Archived</option>
        </select>
      </div>

      {/* Error State with Retry */}
      {error && (
        <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/25 text-xs text-rose-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <AlertCircle size={16} className="text-rose-400 shrink-0" />
            <span>{error}</span>
          </div>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="px-3.5 py-1.5 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/35 text-rose-100 font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw size={12} />
              <span>Retry</span>
            </button>
          )}
        </div>
      )}

      {/* Loading / Empty / Filtered Empty / 3-Column Card Grid */}
      {loading && safeAssignments.length === 0 ? (
        <div className="p-12 text-center rounded-2xl border border-white/[0.06] bg-[#08080c] text-white/50 text-xs space-y-2.5">
          <RefreshCw size={22} className="mx-auto animate-spin text-indigo-400" />
          <p className="font-mono">Loading assignments...</p>
        </div>
      ) : safeAssignments.length === 0 ? (
        <div className="p-12 text-center rounded-2xl border border-dashed border-white/10 bg-white/[0.01] text-white/45 text-xs space-y-3">
          <ClipboardList size={28} className="mx-auto text-white/25" />
          <p className="font-bold text-white/75">
            {emptyMessage ||
              (scope === "course"
                ? "No assignments created for this course yet."
                : "No assignments have been created yet.")}
          </p>
          {onCreateClick && (
            <button
              type="button"
              onClick={onCreateClick}
              className="px-4 py-2 rounded-xl bg-indigo-600/20 hover:bg-indigo-600/30 border border-indigo-500/30 text-indigo-300 font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus size={13} />
              <span>{createLabel}</span>
            </button>
          )}
        </div>
      ) : filteredAssignments.length === 0 ? (
        <div className="p-10 text-center rounded-2xl border border-dashed border-white/10 bg-white/[0.01] text-white/45 text-xs space-y-3">
          <Search size={22} className="mx-auto text-white/25" />
          <p>No assignments match your search or filter criteria.</p>
          <button
            type="button"
            onClick={() => {
              setSearchQuery("");
              setCourseFilter("all");
              setStatusFilter("all");
            }}
            className="px-3.5 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-xs text-white font-semibold cursor-pointer"
          >
            Clear Filters
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 items-stretch">
          {filteredAssignments.map((ass) => {
            const attachmentsList: SharedAssignmentAttachment[] =
              Array.isArray(ass.attachments) && ass.attachments.length > 0
                ? ass.attachments
                : ass.attachmentUrl
                  ? [
                      {
                        id: `${ass.id}-att`,
                        fileName: ass.attachmentName || "Reference Attachment",
                        fileUrl: ass.attachmentUrl,
                        downloadUrl: ass.attachmentUrl
                      }
                    ]
                  : [];

            const submissionsCount = Number(
              ass.submissionsCount ??
                (Array.isArray(ass.submissions) ? ass.submissions.length : 0)
            );
            const gradedCount = Number(
              ass.gradedCount ??
                (Array.isArray(ass.submissions)
                  ? ass.submissions.filter((s: any) => s.status === "Graded").length
                  : 0)
            );
            const courseLabel = ass.courseTitle || ass.courseName || "";
            const statusText = ass.status || "Published";

            return (
              <div
                key={ass.id}
                role="button"
                tabIndex={0}
                onClick={() => onSelectAssignment(ass)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onSelectAssignment(ass);
                  }
                }}
                className="p-5 rounded-2xl bg-[#08080c] border border-white/[0.06] hover:border-indigo-500/40 transition-all flex flex-col justify-between gap-4 text-left cursor-pointer group focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="h-9 w-9 rounded-xl border bg-indigo-500/15 text-indigo-300 border-indigo-500/30 flex items-center justify-center shrink-0">
                        <ClipboardList size={16} />
                      </div>
                      <div className="min-w-0">
                        <h4
                          dir="auto"
                          className="text-xs font-bold text-white group-hover:text-indigo-300 transition-colors truncate"
                        >
                          {ass.title}
                        </h4>
                        <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono text-white/45 mt-0.5">
                          <span className="text-indigo-300 font-bold">
                            Max {ass.maxPoints || 100} pts
                          </span>
                          <span>&bull; Due {ass.dueDate || "TBD"}</span>
                        </div>
                      </div>
                    </div>

                    <span
                      className={`px-2 py-0.5 rounded-full text-[9px] font-mono font-bold shrink-0 ${
                        statusText === "Draft"
                          ? "bg-amber-500/15 text-amber-300 border border-amber-500/30"
                          : statusText === "Closed" || statusText === "Archived"
                            ? "bg-white/10 text-white/55 border border-white/15"
                            : "bg-emerald-500/15 text-emerald-400 border border-emerald-500/30"
                      }`}
                    >
                      {statusText}
                    </span>
                  </div>

                  {scope === "global" && courseLabel && (
                    <div className="flex items-center gap-1.5 text-[11px] font-medium text-indigo-300/90 truncate">
                      <BookOpen size={11} className="shrink-0 text-indigo-400" />
                      <span dir="auto" className="truncate">
                        {courseLabel}
                      </span>
                    </div>
                  )}

                  {(ass.description || ass.instructions) && (
                    <p dir="auto" className="text-[11px] text-white/60 leading-relaxed line-clamp-3">
                      {ass.description || ass.instructions}
                    </p>
                  )}

                  {attachmentsList.length > 0 && (
                    <div
                      className="flex flex-wrap gap-1.5 pt-0.5"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {attachmentsList.map((att) => (
                        <button
                          key={att.id}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            const targetUrl = att.downloadUrl || att.fileUrl || "";
                            if (targetUrl && onDownloadAttachment) {
                              onDownloadAttachment(targetUrl, att.fileName);
                            }
                          }}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/[0.03] hover:bg-indigo-500/15 border border-white/10 text-[10px] font-sans text-cyan-300 cursor-pointer max-w-full"
                        >
                          <Paperclip size={10} className="shrink-0" />
                          <span dir="auto" className="max-w-[150px] truncate">
                            {att.fileName}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <div className="px-2.5 py-1.5 rounded-lg bg-white/[0.02] border border-white/[0.05] text-[10px] font-mono text-white/60">
                      Submissions: <strong className="text-white">{submissionsCount}</strong>
                    </div>
                    <div className="px-2.5 py-1.5 rounded-lg bg-white/[0.02] border border-white/[0.05] text-[10px] font-mono text-white/60">
                      Graded: <strong className="text-emerald-400">{gradedCount}</strong>
                    </div>
                  </div>
                </div>

                <div className="pt-3 border-t border-white/[0.04] flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectAssignment(ass);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-500/30 text-indigo-300 text-[11px] font-bold transition-all cursor-pointer"
                  >
                    <Award size={12} />
                    <span>Submissions &amp; Grading</span>
                  </button>

                  {(onEditAssignment || onDeleteAssignment) && (
                    <div
                      className="flex items-center gap-1"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {onEditAssignment && (
                        <button
                          type="button"
                          onClick={() => onEditAssignment(ass)}
                          className="p-1.5 rounded-lg bg-white/[0.04] hover:bg-indigo-500/20 text-white/60 hover:text-indigo-300 transition-colors cursor-pointer"
                          title="Edit Assignment"
                        >
                          <Edit3 size={12} />
                        </button>
                      )}
                      {onDeleteAssignment && (
                        <button
                          type="button"
                          onClick={() => onDeleteAssignment(ass)}
                          className="p-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 transition-colors cursor-pointer"
                          title="Delete Assignment"
                        >
                          <Trash2 size={12} />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
