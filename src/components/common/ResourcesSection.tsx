import React, { useMemo, useState } from "react";
import {
  FolderOpen,
  Download,
  ExternalLink,
  Edit3,
  Trash2,
  Plus,
  RefreshCw,
  AlertCircle,
  Search
} from "lucide-react";
import {
  ResourceFilterBar,
  filterResourcesList,
  getResourceIconBadge
} from "./ResourceFilterBar";

export interface SharedResourceItem {
  id: string;
  courseId?: string;
  course_id?: string;
  courseTitle?: string;
  courseName?: string;
  title: string;
  description?: string;
  fileName?: string;
  fileType?: string;
  mimeType?: string;
  fileSize?: string;
  fileUrl?: string;
  downloadUrl?: string;
  externalUrl?: string;
  hasUploadedFile?: boolean;
  visibility?: string;
  category?: string;
  uploadDate?: string;
  uploadedAt?: string;
  [key: string]: any;
}

export interface SharedCourseOption {
  id: string;
  title: string;
}

interface ResourcesSectionProps {
  /** Role context (controls data attribute & copy without duplicating UI) */
  role: "admin" | "teacher";
  /** Display context: standalone sidebar page vs inside a single course workspace */
  scope: "global" | "course";
  resources: SharedResourceItem[];
  courses?: SharedCourseOption[];
  title?: string;
  subtitle?: string;
  courseName?: string;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  /** Optional top form or custom header right action (e.g. Upload Resource button or inline upload drawer) */
  headerAction?: React.ReactNode;
  topSlot?: React.ReactNode;
  onCreateClick?: () => void;
  createLabel?: string;
  onDownload: (resource: SharedResourceItem) => void;
  onEdit?: (resource: SharedResourceItem) => void;
  onDelete?: (resource: SharedResourceItem) => void;
  emptyMessage?: string;
}

export default function ResourcesSection({
  role,
  scope,
  resources,
  courses = [],
  title,
  subtitle,
  courseName,
  loading = false,
  error = null,
  onRetry,
  headerAction,
  topSlot,
  onCreateClick,
  createLabel = "Add Resource",
  onDownload,
  onEdit,
  onDelete,
  emptyMessage
}: ResourcesSectionProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [courseFilter, setCourseFilter] = useState("all");

  const safeResources = Array.isArray(resources) ? resources : [];

  const courseScoped = useMemo(() => {
    if (scope !== "global" || courseFilter === "all") return safeResources;
    return safeResources.filter(
      (r) => String(r.courseId || r.course_id || "") === String(courseFilter)
    );
  }, [safeResources, scope, courseFilter]);

  const filteredResources = useMemo(
    () => filterResourcesList(courseScoped, searchQuery, typeFilter),
    [courseScoped, searchQuery, typeFilter]
  );

  const heading =
    title ||
    (scope === "course"
      ? `Course Resources (${safeResources.length})`
      : role === "admin"
        ? "Course Resources Library"
        : "Learning Materials & Resources");

  const descriptionText =
    subtitle ||
    (scope === "course"
      ? `Upload, search, filter, and manage downloadable materials for ${courseName || "this course"}.`
      : role === "admin"
        ? "Central repository of course materials across the academy. Filter by course, file type, or filename."
        : "Manage downloadable course materials for your assigned courses. Filter by course, file type, or filename.");

  return (
    <div
      className="space-y-5 text-left"
      data-shared-resources="true"
      data-resources-role={role}
      data-resources-scope={scope}
    >
      {/* Unified Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/[0.06] pb-4">
        <div>
          <h3 className="text-base sm:text-lg font-extrabold text-white flex items-center gap-2">
            <FolderOpen size={18} className="text-indigo-400 shrink-0" />
            <span>{heading}</span>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-indigo-500/15 text-indigo-300 border border-indigo-500/25">
              {safeResources.length}
            </span>
          </h3>
          <p className="text-xs text-white/45 mt-1">{descriptionText}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {scope === "global" && courses.length > 0 && (
            <select
              aria-label="Filter resources by course"
              value={courseFilter}
              onChange={(e) => setCourseFilter(e.target.value)}
              className="bg-[#08080c] border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500/50 cursor-pointer"
            >
              <option value="all">All Courses ({safeResources.length})</option>
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </select>
          )}
          {onCreateClick && (
            <button
              type="button"
              data-add-resource-button="true"
              onClick={onCreateClick}
              className="h-9 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-lg shadow-indigo-600/20 transition-all cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus size={14} className="shrink-0" />
              <span>{createLabel}</span>
            </button>
          )}
          {headerAction}
        </div>
      </div>

      {/* Optional Upload / Create Form Slot */}
      {topSlot}

      {/* Unified Search + File-Type Filter Bar */}
      <ResourceFilterBar
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        selectedType={typeFilter}
        onTypeChange={setTypeFilter}
        totalCount={courseScoped.length}
        filteredCount={filteredResources.length}
      />

      {/* Explicit Error + Retry State (never silent or blank) */}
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
              className="px-3.5 py-1.5 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/35 text-rose-100 font-bold flex items-center gap-1.5 cursor-pointer self-start sm:self-auto"
            >
              <RefreshCw size={12} />
              <span>Retry</span>
            </button>
          )}
        </div>
      )}

      {/* Loading / Empty / Filtered Empty / 3-Column Card Grid */}
      {loading && safeResources.length === 0 ? (
        <div className="p-12 text-center rounded-2xl border border-white/[0.06] bg-[#08080c] text-white/50 text-xs space-y-2.5">
          <RefreshCw size={22} className="mx-auto animate-spin text-indigo-400" />
          <p className="font-mono">Loading learning resources...</p>
        </div>
      ) : safeResources.length === 0 ? (
        <div className="p-12 text-center rounded-2xl border border-dashed border-white/10 bg-white/[0.01] text-white/45 text-xs space-y-3">
          <FolderOpen size={28} className="mx-auto text-white/25" />
          <p className="font-bold text-white/75">
            {emptyMessage ||
              (scope === "course"
                ? "No learning resources uploaded for this course yet."
                : "No learning resources uploaded yet.")}
          </p>
          {onCreateClick && (
            <button
              type="button"
              onClick={onCreateClick}
              className="px-4 py-2 rounded-xl bg-indigo-600/20 hover:bg-indigo-600/30 border border-indigo-500/30 text-indigo-300 font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <Plus size={13} />
              <span>{createLabel}</span>
            </button>
          )}
        </div>
      ) : filteredResources.length === 0 ? (
        <div className="p-10 text-center rounded-2xl border border-dashed border-white/10 bg-white/[0.01] text-white/45 text-xs space-y-3">
          <Search size={22} className="mx-auto text-white/25" />
          <p>No resources match your current search or filter criteria.</p>
          <button
            type="button"
            onClick={() => {
              setSearchQuery("");
              setTypeFilter("all");
              setCourseFilter("all");
            }}
            className="px-3.5 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-xs text-white font-semibold cursor-pointer transition-colors"
          >
            Clear Filters
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 items-stretch">
          {filteredResources.map((res) => {
            const badge = getResourceIconBadge(res);
            const BadgeIcon = badge.Icon;
            const resolvedCourseTitle = res.courseTitle || res.courseName || "";
            const hasDownloadableFile = Boolean(
              res.hasUploadedFile ||
                (res.downloadUrl && !/^https?:\/\//i.test(res.downloadUrl)) ||
                (res.fileUrl && !/^https?:\/\//i.test(res.fileUrl)) ||
                res.downloadUrl ||
                res.fileUrl
            );
            const dateLabel = res.uploadDate || (res.uploadedAt ? String(res.uploadedAt).slice(0, 10) : "");

            return (
              <div
                key={res.id}
                className="p-5 rounded-2xl bg-[#08080c] border border-white/[0.06] hover:border-indigo-500/35 transition-all flex flex-col justify-between gap-4 text-left"
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className={`h-9 w-9 rounded-xl border flex items-center justify-center shrink-0 ${badge.colorClass}`}
                      >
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

                  {scope === "global" && resolvedCourseTitle && (
                    <div className="text-[11px] font-medium text-indigo-300/90 truncate" dir="auto">
                      {resolvedCourseTitle}
                    </div>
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
                  <div className="flex items-center gap-2 min-w-0">
                    {hasDownloadableFile && (
                      <button
                        type="button"
                        onClick={() => onDownload(res)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.04] hover:bg-indigo-500/15 border border-white/10 hover:border-indigo-500/35 text-indigo-300 text-[11px] font-bold transition-all cursor-pointer"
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
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 text-cyan-300 text-[11px] font-bold transition-colors"
                      >
                        <ExternalLink size={11} />
                        <span>Link</span>
                      </a>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {dateLabel && (
                      <span className="text-[9px] font-mono text-white/35">{dateLabel}</span>
                    )}
                    {onEdit && (
                      <button
                        type="button"
                        onClick={() => onEdit(res)}
                        className="p-1.5 rounded-lg bg-white/[0.04] hover:bg-indigo-500/20 text-white/60 hover:text-indigo-300 transition-colors cursor-pointer"
                        title="Edit Resource"
                      >
                        <Edit3 size={12} />
                      </button>
                    )}
                    {onDelete && (
                      <button
                        type="button"
                        onClick={() => onDelete(res)}
                        className="p-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 transition-colors cursor-pointer"
                        title="Delete Resource"
                      >
                        <Trash2 size={12} />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
