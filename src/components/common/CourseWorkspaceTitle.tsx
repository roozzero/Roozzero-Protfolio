import React from "react";

interface CourseWorkspaceTitleProps {
  title: string;
  badges?: React.ReactNode;
  as?: "h1" | "h2" | "h3";
  className?: string;
}

/**
 * Shared Course Workspace Title + Status Badges row.
 * Renders the course title and status/metadata badges alongside each other
 * on the same horizontal line across Admin, Teacher, and Student panels,
 * preserving RTL alignment, long-title wrapping, and responsive badge flow.
 */
export default function CourseWorkspaceTitle({
  title,
  badges,
  as = "h2",
  className = ""
}: CourseWorkspaceTitleProps) {
  const HeadingTag = as;

  return (
    <div
      data-course-title-row="true"
      className={`flex flex-wrap items-center gap-x-3 gap-y-2 min-w-0 ${className}`}
    >
      <HeadingTag
        dir="auto"
        className="text-lg sm:text-xl font-extrabold text-white leading-snug tracking-tight break-words min-w-0"
      >
        {title}
      </HeadingTag>
      {badges && (
        <div
          data-course-status-badges="true"
          className="flex flex-wrap items-center gap-2 shrink-0"
        >
          {badges}
        </div>
      )}
    </div>
  );
}
