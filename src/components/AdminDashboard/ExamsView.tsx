import React from "react";
import { Exam } from "./types";
import { Course } from "../../types/teacher";
import ExamsManagementSection from "../common/ExamsManagementSection";

interface ExamsViewProps {
  exams: Exam[];
  courses: Course[];
  onReload?: () => Promise<void> | void;
  onNotify?: (msg: string, type?: "success" | "error" | "info") => void;
  onAddExam?: (exam: Exam) => void;
  onPublishExamResults?: (id: string) => void;
}

export default function ExamsView({
  exams,
  courses,
  onReload,
  onNotify,
}: ExamsViewProps) {
  return (
    <ExamsManagementSection
      role="admin"
      exams={exams}
      courses={courses.map((c: any) => ({
        id: String(c.id),
        title: c.title || c.courseName || "Course",
        code: c.code,
      }))}
      onReload={onReload || (() => {})}
      onNotify={onNotify}
    />
  );
}
