import React from "react";
import {
  Search,
  X,
  FileText,
  FileSpreadsheet,
  Presentation,
  FileImage,
  FileVideo,
  FileAudio,
  FileArchive,
  File,
  Link2,
  Filter
} from "lucide-react";

export type ResourceFileCategory =
  | "all"
  | "pdf"
  | "word"
  | "powerpoint"
  | "excel"
  | "image"
  | "video"
  | "audio"
  | "archive"
  | "other";

export interface ResourceFilterOption {
  id: ResourceFileCategory;
  label: string;
}

export const RESOURCE_FILE_TYPE_OPTIONS: ResourceFilterOption[] = [
  { id: "all", label: "All" },
  { id: "pdf", label: "PDF" },
  { id: "word", label: "Word" },
  { id: "powerpoint", label: "PowerPoint" },
  { id: "excel", label: "Excel" },
  { id: "image", label: "Image" },
  { id: "video", label: "Video" },
  { id: "audio", label: "Audio" },
  { id: "archive", label: "ZIP / Archive" },
  { id: "other", label: "Other" }
];

export function resolveResourceCategory(resource: {
  fileCategory?: string | null;
  mimeType?: string | null;
  fileName?: string | null;
  fileType?: string | null;
  externalUrl?: string | null;
}): Exclude<ResourceFileCategory, "all"> {
  const existing = (resource.fileCategory || "").toLowerCase();
  if (
    existing === "pdf" ||
    existing === "word" ||
    existing === "powerpoint" ||
    existing === "excel" ||
    existing === "image" ||
    existing === "video" ||
    existing === "audio" ||
    existing === "archive" ||
    existing === "other"
  ) {
    return existing;
  }

  const mime = (resource.mimeType || "").toLowerCase().trim();
  if (mime) {
    if (mime === "application/pdf") return "pdf";
    if (mime === "application/msword" || mime === "application/vnd.openxmlformats-officedocument.wordprocessingml.document") return "word";
    if (mime === "application/vnd.ms-powerpoint" || mime === "application/vnd.openxmlformats-officedocument.presentationml.presentation") return "powerpoint";
    if (mime === "application/vnd.ms-excel" || mime === "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" || mime === "text/csv") return "excel";
    if (mime.startsWith("image/")) return "image";
    if (mime.startsWith("video/")) return "video";
    if (mime.startsWith("audio/")) return "audio";
    if (mime.includes("zip") || mime.includes("rar") || mime.includes("7z") || mime.includes("tar") || mime.includes("gzip")) return "archive";
  }

  const name = (resource.fileName || "").toLowerCase();
  const extFromName = name.includes(".") ? name.split(".").pop() || "" : "";
  const rawType = (resource.fileType || "").toLowerCase().replace(/^\./, "");
  const ext = extFromName || rawType;

  if (ext === "pdf") return "pdf";
  if (ext === "doc" || ext === "docx" || ext === "rtf" || ext === "odt") return "word";
  if (ext === "ppt" || ext === "pptx" || ext === "odp" || ext === "key") return "powerpoint";
  if (ext === "xls" || ext === "xlsx" || ext === "csv" || ext === "ods") return "excel";
  if (["png", "jpg", "jpeg", "webp", "gif", "svg", "bmp", "avif"].includes(ext)) return "image";
  if (["mp4", "webm", "mov", "avi", "mkv", "m4v"].includes(ext)) return "video";
  if (["mp3", "wav", "ogg", "m4a", "flac", "aac"].includes(ext)) return "audio";
  if (["zip", "rar", "7z", "tar", "gz", "tgz"].includes(ext)) return "archive";

  return "other";
}

export function filterResourcesList<
  T extends {
    title?: string;
    fileName?: string;
    description?: string;
    courseTitle?: string;
    fileCategory?: string | null;
    mimeType?: string | null;
    fileType?: string | null;
    externalUrl?: string | null;
  }
>(resources: T[], searchQuery: string = "", fileType: ResourceFileCategory = "all"): T[] {
  const q = String(searchQuery || "").trim().toLowerCase();
  return (Array.isArray(resources) ? resources : []).filter((r) => {
    if (fileType !== "all") {
      const cat = resolveResourceCategory(r);
      if (cat !== fileType) return false;
    }
    if (q) {
      const haystacks = [r.title || "", r.fileName || "", r.description || "", r.courseTitle || ""];
      return haystacks.some((h) => h.toLowerCase().includes(q));
    }
    return true;
  });
}

export function getResourceIconBadge(resource: {
  fileCategory?: string | null;
  mimeType?: string | null;
  fileName?: string | null;
  fileType?: string | null;
  externalUrl?: string | null;
  hasUploadedFile?: boolean;
}) {
  const isExternalOnly = Boolean(resource.externalUrl && !resource.hasUploadedFile && (resource.fileType === "link" || !resource.fileName || resource.fileName === "External Resource"));
  if (isExternalOnly) {
    return {
      Icon: Link2,
      colorClass: "bg-sky-500/10 border-sky-500/25 text-sky-400",
      label: "Link"
    };
  }
  const cat = resolveResourceCategory(resource);
  switch (cat) {
    case "pdf":
      return { Icon: FileText, colorClass: "bg-rose-500/10 border-rose-500/25 text-rose-400", label: "PDF" };
    case "word":
      return { Icon: FileText, colorClass: "bg-blue-500/10 border-blue-500/25 text-blue-400", label: "Word" };
    case "powerpoint":
      return { Icon: Presentation, colorClass: "bg-orange-500/10 border-orange-500/25 text-orange-400", label: "PowerPoint" };
    case "excel":
      return { Icon: FileSpreadsheet, colorClass: "bg-emerald-500/10 border-emerald-500/25 text-emerald-400", label: "Excel" };
    case "image":
      return { Icon: FileImage, colorClass: "bg-fuchsia-500/10 border-fuchsia-500/25 text-fuchsia-400", label: "Image" };
    case "video":
      return { Icon: FileVideo, colorClass: "bg-purple-500/10 border-purple-500/25 text-purple-400", label: "Video" };
    case "audio":
      return { Icon: FileAudio, colorClass: "bg-cyan-500/10 border-cyan-500/25 text-cyan-400", label: "Audio" };
    case "archive":
      return { Icon: FileArchive, colorClass: "bg-amber-500/10 border-amber-500/25 text-amber-400", label: "ZIP / Archive" };
    default:
      return { Icon: File, colorClass: "bg-indigo-500/10 border-indigo-500/25 text-indigo-400", label: "Other" };
  }
}

interface ResourceFilterBarProps {
  searchQuery?: string;
  onSearchChange: (value: string) => void;
  selectedType: ResourceFileCategory;
  onTypeChange: (type: ResourceFileCategory) => void;
  totalCount: number;
  filteredCount: number;
  courseFilter?: string;
  onCourseFilterChange?: (courseId: string) => void;
  courses?: { id: string; title: string }[];
  placeholder?: string;
}

export const ResourceFilterBar: React.FC<ResourceFilterBarProps> = ({
  searchQuery = "",
  onSearchChange,
  selectedType = "all",
  onTypeChange,
  totalCount,
  filteredCount,
  courseFilter,
  onCourseFilterChange,
  courses,
  placeholder = "Search by title, filename (Persian/English), or description..."
}) => {
  const safeSearchQuery = typeof searchQuery === "string" ? searchQuery : "";
  const hasActiveFilters = Boolean(safeSearchQuery.trim() || selectedType !== "all" || (courseFilter && courseFilter !== "all"));

  return (
    <div className="bg-[#08080c] border border-white/[0.06] rounded-2xl p-4 space-y-3">
      <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center">
        <div className="relative flex-1">
          <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-white/35 pointer-events-none" />
          <input
            type="text"
            dir="auto"
            value={safeSearchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={placeholder}
            className="w-full bg-white/[0.03] border border-white/10 rounded-xl pl-10 pr-9 py-2.5 text-xs text-white placeholder-white/30 focus:outline-none focus:border-emerald-500/50 transition-colors"
          />
          {safeSearchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange("")}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-lg text-white/40 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              title="Clear search"
            >
              <X size={13} />
            </button>
          )}
        </div>

        {courses && courses.length > 0 && onCourseFilterChange && (
          <select
            value={courseFilter || "all"}
            onChange={(e) => onCourseFilterChange(e.target.value)}
            className="bg-[#0c0c14] border border-white/10 rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-emerald-500/50 sm:w-56"
          >
            <option value="all" className="bg-[#0c0c14]">All Courses</option>
            {courses.map((c) => (
              <option key={c.id} value={c.id} className="bg-[#0c0c14]">
                {c.title}
              </option>
            ))}
          </select>
        )}

        <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
          <span className="text-[11px] font-mono text-white/40">
            Showing <span className="text-white font-bold">{filteredCount}</span> of {totalCount}
          </span>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => {
                onSearchChange("");
                onTypeChange("all");
                if (onCourseFilterChange) onCourseFilterChange("all");
              }}
              className="px-2.5 py-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 text-[11px] text-white/70 hover:text-white transition-colors cursor-pointer"
            >
              Reset
            </button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-white/[0.04]">
        <span className="inline-flex items-center gap-1 text-[10px] font-mono uppercase tracking-wider text-white/35 mr-1">
          <Filter size={11} />
          <span>File Type:</span>
        </span>
        {RESOURCE_FILE_TYPE_OPTIONS.map((opt) => {
          const active = selectedType === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => onTypeChange(opt.id)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-all cursor-pointer ${
                active
                  ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/35"
                  : "bg-white/[0.02] text-white/55 border-white/[0.06] hover:text-white hover:bg-white/[0.06]"
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
    </div>
  );
};
