import React from "react";
import { motion } from "motion/react";
import {
  Users, BookOpen, Calendar, Award, CheckCircle2, XCircle, ArrowRight,
  Clock, ShieldAlert, Sparkles, TrendingUp, AlertCircle, FileText, UserCheck, Shield, GraduationCap
} from "lucide-react";
import { Course, Student, Session, Certificate, Assignment, CourseSeason } from "../../types/teacher";
import { CourseRequest, AdminUser, DashboardStats } from "./types";
import { useModalDismiss, UnsavedChangesDialog } from "../common/modalDismiss";

interface OverviewTabProps {
  courses: Course[];
  students: Student[];
  sessions: Session[];
  requests: CourseRequest[];
  enrollments?: any[];
  certificates: Certificate[];
  assignments?: Assignment[];
  seasons?: CourseSeason[];
  users?: AdminUser[];
  stats?: DashboardStats;
  onQuickAction?: (tabId: string, subTab?: string) => void;
  onNavigateTab?: (tabId: string, subTab?: string) => void;
  onApproveRequest: (id: string) => void;
  onRejectRequest: (id: string, notes?: string) => void;
  onApproveEnrollment?: (id: string) => void;
  onRejectEnrollment?: (id: string, reason?: string) => void;
  onApproveCertificate: (id: string) => void;
  onRejectCertificate: (id: string) => void;
  onUpdateSessionStatus: (id: string, status: string) => void;
}

export default function OverviewTab({
  courses,
  students,
  sessions,
  requests,
  enrollments = [],
  certificates,
  assignments = [],
  seasons = [],
  users = [],
  stats,
  onQuickAction,
  onNavigateTab,
  onApproveRequest,
  onRejectRequest,
  onApproveEnrollment,
  onRejectEnrollment,
  onApproveCertificate,
  onRejectCertificate,
  onUpdateSessionStatus,
}: OverviewTabProps) {
  const [rejectModalTarget, setRejectModalTarget] = React.useState<{
    kind: "course_proposal" | "student_enrollment";
    id: string;
    title: string;
    personName: string;
  } | null>(null);
  const [rejectReason, setRejectReason] = React.useState("");
  const [rejectError, setRejectError] = React.useState<string | null>(null);
  const rejectDismiss = useModalDismiss({
    isOpen: Boolean(rejectModalTarget),
    onClose: () => {
      setRejectModalTarget(null);
      setRejectReason("");
      setRejectError(null);
    },
    isDirty: Boolean(rejectReason.trim()),
  });

  const handleConfirmReject = () => {
    if (!rejectModalTarget) return;
    if (rejectModalTarget.kind === "course_proposal" && !rejectReason.trim()) {
      setRejectError("Please provide a clear rejection reason for the instructor.");
      return;
    }
    if (rejectModalTarget.kind === "student_enrollment") {
      onRejectEnrollment?.(rejectModalTarget.id, rejectReason.trim() || "Rejected by administrator");
    } else {
      onRejectRequest(rejectModalTarget.id, rejectReason.trim());
    }
    setRejectModalTarget(null);
    setRejectReason("");
    setRejectError(null);
  };

  const handleNav = (target: string, subTab?: string) => {
    if (onQuickAction) {
      onQuickAction(target, subTab);
    } else if (onNavigateTab) {
      onNavigateTab(target, subTab);
    }
  };

  const pendingCourseProposals = requests.filter((r) => r.status === "Pending");
  const pendingEnrollments = enrollments.filter(
    (e) => String(e.status || e.courseStatus || "").toLowerCase() === "pending"
  );
  const totalPendingRequests = pendingEnrollments.length + pendingCourseProposals.length;
  const pendingCertificates = certificates.filter(
    (c) => c.status === "Waiting for Admin Approval" || c.status === "Pending"
  );
  const scheduledSessions = sessions.filter((s) => s.status === "Scheduled");

  const statCards = [
    { label: "Total Users", value: stats?.totalUsers ?? users.length, icon: Users, actionId: "users", subTab: "all", color: "text-indigo-400" },
    { label: "Normal Users", value: stats?.normalUsers ?? users.filter(u => u.role === "user").length, icon: UserCheck, actionId: "users", subTab: "normal", color: "text-blue-400" },
    { label: "Students", value: stats?.students ?? users.filter(u => u.role === "student").length, icon: GraduationCap, actionId: "users", subTab: "students", color: "text-emerald-400" },
    { label: "Teachers", value: stats?.teachers ?? users.filter(u => u.role === "teacher").length, icon: Award, actionId: "users", subTab: "teachers", color: "text-amber-400" },
    { label: "Administrators", value: stats?.administrators ?? users.filter(u => u.role === "admin" || u.role === "super-admin").length, icon: Shield, actionId: "users", subTab: "admins", color: "text-purple-400" },
    { label: "Active Courses", value: stats?.totalCourses ?? courses.length, icon: BookOpen, actionId: "academic", subTab: "catalog", color: "text-teal-400" },
    { label: "Live Sessions", value: scheduledSessions.length, icon: Calendar, actionId: "academic", subTab: "sessions", color: "text-cyan-400" },
    { label: "Pending Approvals", value: totalPendingRequests + pendingCertificates.length, icon: AlertCircle, actionId: "academic", subTab: pendingEnrollments.length > 0 ? "enrollments" : "requests", color: "text-rose-400" },
  ];

  return (
    <div className="space-y-6">
      {/* Metric Cards - Real Data from Database */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {statCards.map((stat, idx) => {
          const Icon = stat.icon;
          return (
            <motion.div
              key={idx}
              initial={{ opacity: 0, y: 15 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: idx * 0.05 }}
              onClick={() => handleNav(stat.actionId, stat.subTab)}
              className="p-5 rounded-2xl bg-white/[0.02] border border-white/[0.06] hover:border-emerald-500/30 transition-all cursor-pointer group backdrop-blur-md"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-mono uppercase text-white/40 tracking-wider">
                  {stat.label}
                </span>
                <div className="p-2 rounded-xl bg-white/[0.03] group-hover:bg-emerald-500/10 transition-colors">
                  <Icon size={16} className={stat.color} />
                </div>
              </div>
              <div className="mt-3 flex items-baseline justify-between">
                <span className="text-3xl font-black text-white font-sans">
                  {stat.value}
                </span>
                <span className="text-[10px] text-emerald-400 font-mono flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                  View <ArrowRight size={10} />
                </span>
              </div>
            </motion.div>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Pending Student Enrollment Requests & Teacher Course Proposals */}
        <div className="p-6 rounded-2xl bg-white/[0.02] border border-white/[0.06] backdrop-blur-md space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-white/[0.04]">
            <div className="flex items-center gap-2">
              <ShieldAlert size={16} className="text-amber-400" />
              <h3 className="text-sm font-bold text-white uppercase tracking-wider">
                Pending Requests ({totalPendingRequests})
              </h3>
            </div>
            <div className="flex items-center gap-3">
              <button
                onClick={() => handleNav("academic", "enrollments")}
                className="text-[10px] text-white/50 hover:text-emerald-400 font-mono transition-colors cursor-pointer"
              >
                Enrollments
              </button>
              <button
                onClick={() => handleNav("academic", "requests")}
                className="text-[10px] text-white/50 hover:text-emerald-400 font-mono transition-colors cursor-pointer"
              >
                Proposals
              </button>
            </div>
          </div>

          {totalPendingRequests === 0 ? (
            <div className="py-8 text-center text-white/30 text-xs font-mono">
              No pending enrollment requests or course proposals. All clear!
            </div>
          ) : (
            <div className="space-y-3 max-h-[340px] overflow-y-auto pr-1">
              {pendingEnrollments.slice(0, 6).map((enr) => {
                const studentName = enr.studentName || enr.student_name || "Student";
                const studentEmail = enr.studentEmail || enr.student_email || "";
                const courseTitle = enr.courseTitle || enr.course_title || "Course";
                const reqDate = enr.joinedDate || enr.enrollmentDate;
                return (
                  <div
                    key={`enr-${enr.id}`}
                    className="p-3.5 rounded-xl bg-black/40 border border-indigo-500/20 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="px-2 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-wider bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">
                          Student Enrollment
                        </span>
                        <span className="px-2 py-0.5 rounded-full text-[9px] font-bold uppercase bg-amber-500/10 text-amber-300 border border-amber-500/25">
                          Pending
                        </span>
                      </div>
                      <p className="text-xs font-bold text-white truncate">
                        {studentName} &rarr; {courseTitle}
                      </p>
                      <p className="text-[10px] text-white/45 font-mono truncate">
                        {studentEmail ? `${studentEmail} · ` : ""}
                        {reqDate ? new Date(reqDate).toLocaleDateString() : "Requested"}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        onClick={() => onApproveEnrollment?.(String(enr.id))}
                        className="p-1.5 rounded-lg bg-emerald-500/10 hover:bg-emerald-500 text-emerald-400 hover:text-black border border-emerald-500/20 transition-all cursor-pointer"
                        title="Approve Enrollment"
                      >
                        <CheckCircle2 size={14} />
                      </button>
                      <button
                        onClick={() => {
                          setRejectModalTarget({
                            kind: "student_enrollment",
                            id: String(enr.id),
                            title: courseTitle,
                            personName: studentName
                          });
                          setRejectReason("");
                          setRejectError(null);
                        }}
                        className="p-1.5 rounded-lg bg-red-500/10 hover:bg-red-500 text-red-400 hover:text-white border border-red-500/20 transition-all cursor-pointer"
                        title="Reject Enrollment"
                      >
                        <XCircle size={14} />
                      </button>
                    </div>
                  </div>
                );
              })}

              {pendingCourseProposals.slice(0, 4).map((req) => (
                <div
                  key={`prop-${req.id}`}
                  className="p-3.5 rounded-xl bg-black/40 border border-white/[0.06] flex items-center justify-between gap-3"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="px-2 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-wider bg-amber-500/15 text-amber-300 border border-amber-500/30">
                        Course Proposal
                      </span>
                      <span className="px-2 py-0.5 rounded-full text-[9px] font-bold uppercase bg-white/5 text-white/60 border border-white/10">
                        {req.status}
                      </span>
                    </div>
                    <p className="text-xs font-bold text-white truncate">{req.title}</p>
                    <p className="text-[10px] text-white/40 font-mono truncate">
                      {req.teacherName} · {req.type} · {req.date}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      onClick={() => onApproveRequest(req.id)}
                      className="p-1.5 rounded-lg bg-emerald-500/10 hover:bg-emerald-500 text-emerald-400 hover:text-black border border-emerald-500/20 transition-all cursor-pointer"
                      title="Approve Course Proposal"
                    >
                      <CheckCircle2 size={14} />
                    </button>
                    <button
                      onClick={() => {
                        setRejectModalTarget({
                          kind: "course_proposal",
                          id: req.id,
                          title: req.title,
                          personName: req.teacherName
                        });
                        setRejectReason("");
                        setRejectError(null);
                      }}
                      className="p-1.5 rounded-lg bg-red-500/10 hover:bg-red-500 text-red-400 hover:text-white border border-red-500/20 transition-all cursor-pointer"
                      title="Reject with reason"
                    >
                      <XCircle size={14} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Pending Certificate Signatures */}
        <div className="p-6 rounded-2xl bg-white/[0.02] border border-white/[0.06] backdrop-blur-md space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-white/[0.04]">
            <div className="flex items-center gap-2">
              <Award size={16} className="text-emerald-400" />
              <h3 className="text-sm font-bold text-white uppercase tracking-wider">
                Certificate Approvals ({pendingCertificates.length})
              </h3>
            </div>
            <button
              onClick={() => handleNav("certificates")}
              className="text-[10px] text-white/50 hover:text-emerald-400 font-mono transition-colors"
            >
              View All
            </button>
          </div>

          {pendingCertificates.length === 0 ? (
            <div className="py-8 text-center text-white/30 text-xs font-mono">
              No pending certificates for approval.
            </div>
          ) : (
            <div className="space-y-3">
              {pendingCertificates.slice(0, 4).map((cert) => (
                <div
                  key={cert.id}
                  className="p-3.5 rounded-xl bg-black/40 border border-white/[0.04] flex items-center justify-between gap-3"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-white truncate">{cert.studentName}</p>
                    <p className="text-[10px] text-white/40 font-mono mt-0.5 truncate">
                      {cert.courseTitle} · GPA: {cert.gpa}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      onClick={() => onApproveCertificate(cert.id)}
                      className="p-1.5 rounded-lg bg-emerald-500/10 hover:bg-emerald-500 text-emerald-400 hover:text-black border border-emerald-500/20 transition-all cursor-pointer"
                      title="Sign & Approve"
                    >
                      <CheckCircle2 size={14} />
                    </button>
                    <button
                      onClick={() => onRejectCertificate(cert.id)}
                      className="p-1.5 rounded-lg bg-red-500/10 hover:bg-red-500 text-red-400 hover:text-white border border-red-500/20 transition-all cursor-pointer"
                      title="Reject"
                    >
                      <XCircle size={14} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Upcoming Live Sessions */}
      <div className="p-6 rounded-2xl bg-white/[0.02] border border-white/[0.06] backdrop-blur-md space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-white/[0.04]">
          <div className="flex items-center gap-2">
            <Clock size={16} className="text-teal-400" />
            <h3 className="text-sm font-bold text-white uppercase tracking-wider">
              Upcoming Live Classes &amp; Broadcasts
            </h3>
          </div>
          <span className="text-[10px] font-mono text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 rounded-full">
            Realtime Sync
          </span>
        </div>

        {sessions.length === 0 ? (
          <div className="py-8 text-center text-white/30 text-xs font-mono">
            No live sessions or classes scheduled.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {sessions.slice(0, 3).map((sess) => (
              <div
                key={sess.id}
                className="p-4 rounded-xl bg-black/40 border border-white/[0.04] space-y-2 hover:border-white/10 transition-colors"
              >
                <div className="flex items-center justify-between">
                  <span className="text-[9px] font-mono text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full">
                    {sess.status}
                  </span>
                  <span className="text-[10px] text-white/40 font-mono">{sess.date}</span>
                </div>
                <h4 className="text-xs font-bold text-white truncate">{sess.title}</h4>
                <p className="text-[10px] text-white/50 font-mono truncate">{sess.courseTitle}</p>
                <div className="pt-2 flex items-center justify-between text-[10px] text-white/40 font-mono border-t border-white/[0.04]">
                  <span>{sess.time} ({sess.duration})</span>
                  <span>{sess.studentCount} Students</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Reject Request / Enrollment Modal */}
      {rejectModalTarget && (
        <div
          {...rejectDismiss.backdropProps}
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            className="w-full max-w-md rounded-2xl bg-[#0d1015] border border-red-500/30 p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2 text-red-400">
              <XCircle size={18} />
              <h4 className="text-sm font-bold text-white">
                {rejectModalTarget.kind === "student_enrollment"
                  ? "Reject Student Enrollment Request"
                  : "Reject Course Proposal"}
              </h4>
            </div>
            <p className="text-xs text-white/60">
              {rejectModalTarget.kind === "student_enrollment" ? (
                <>
                  Optionally provide a reason for rejecting <strong className="text-white">{rejectModalTarget.personName}</strong>&apos;s enrollment request for <strong className="text-white">{rejectModalTarget.title}</strong>.
                </>
              ) : (
                <>
                  Provide a clear rejection reason for <strong className="text-white">{rejectModalTarget.title}</strong>. This message will be sent to {rejectModalTarget.personName}.
                </>
              )}
            </p>
            <textarea
              rows={3}
              value={rejectReason}
              onChange={(e) => {
                setRejectReason(e.target.value);
                if (rejectError) setRejectError(null);
              }}
              placeholder={
                rejectModalTarget.kind === "student_enrollment"
                  ? "Optional reason shown to the student..."
                  : "Explain what needs to be updated before resubmission..."
              }
              className="w-full rounded-xl bg-black/50 border border-white/10 focus:border-red-500/40 px-3.5 py-2.5 text-xs text-white placeholder-white/30 outline-none resize-none"
            />
            {rejectError && (
              <p className="text-[11px] text-red-400">{rejectError}</p>
            )}
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setRejectModalTarget(null)}
                className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-xs text-white/70 transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmReject}
                className="px-4 py-2 rounded-xl bg-red-500 hover:bg-red-600 text-xs font-bold text-white transition-colors cursor-pointer"
              >
                Confirm Rejection
              </button>
            </div>
          </div>
        </div>
      )}
      <UnsavedChangesDialog
        isOpen={rejectDismiss.showDiscardConfirm}
        onKeepEditing={rejectDismiss.cancelDiscard}
        onDiscard={rejectDismiss.confirmDiscard}
      />
    </div>
  );
}
