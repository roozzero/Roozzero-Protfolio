import React, { useCallback, useEffect, useState } from "react";
import { Award, CheckCircle2, Clock, RefreshCw, AlertCircle, XCircle } from "lucide-react";
import { evaluationApi } from "../../lib/api";

interface StudentEvaluationSummaryProps {
  onOpenCertificate?: (cert: { courseId: string; courseTitle: string }) => void;
}

const DISPLAY_STATUS_STYLE: Record<string, string> = {
  Completed: "bg-emerald-500/15 border-emerald-500/30 text-emerald-300",
  Failed: "bg-rose-500/20 border-rose-500/40 text-rose-200",
  "Awaiting Admin Approval": "bg-amber-500/15 border-amber-500/30 text-amber-300",
  "Awaiting Instructor Evaluation": "bg-indigo-500/15 border-indigo-500/30 text-indigo-300",
  "In Progress": "bg-sky-500/15 border-sky-500/30 text-sky-300",
};

function fmtPct(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(Number(v))) return "—";
  return `${Math.round((Number(v) + Number.EPSILON) * 100) / 100}%`;
}

export const StudentEvaluationSummary: React.FC<StudentEvaluationSummaryProps> = ({
  onOpenCertificate,
}) => {
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await evaluationApi.getMyEvaluations();
      if (res.success && Array.isArray(res.data)) {
        setRows(res.data);
      }
    } catch (err: any) {
      setError(err?.message || "Failed to load course evaluation records.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (loading && rows.length === 0) {
    return (
      <div className="p-6 rounded-2xl border border-white/[0.06] bg-[#08080c] flex items-center gap-2.5 text-xs text-white/45">
        <RefreshCw size={14} className="animate-spin text-indigo-400" />
        <span>Loading official course evaluations...</span>
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-4 rounded-2xl border border-rose-500/25 bg-rose-500/10 flex items-center justify-between gap-3 text-xs text-rose-200">
        <span className="flex items-center gap-2">
          <AlertCircle size={14} /> {error}
        </span>
        <button
          type="button"
          onClick={load}
          className="px-3 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 font-bold text-white cursor-pointer"
        >
          Retry
        </button>
      </div>
    );
  }

  if (rows.length === 0) return null;

  return (
    <div className="rounded-2xl border border-white/[0.06] bg-[#08080c] overflow-hidden">
      <div className="px-5 py-4 border-b border-white/[0.06] flex items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-black text-white flex items-center gap-2">
            <Award size={16} className="text-emerald-400" />
            <span>Course Completion &amp; Final Results</span>
          </h3>
          <p className="text-[11px] text-white/40 mt-0.5">
            Final scores and certificates appear only after official administrator approval.
          </p>
        </div>
        <button
          type="button"
          onClick={load}
          className="p-2 rounded-xl border border-white/10 bg-white/[0.03] hover:bg-white/[0.07] text-white/60 hover:text-white cursor-pointer"
          title="Refresh evaluations"
        >
          <RefreshCw size={13} className={loading ? "animate-spin" : ""} />
        </button>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-xs text-left">
          <thead className="bg-white/[0.02] border-b border-white/[0.06] text-[10px] uppercase tracking-wider text-white/40">
            <tr>
              <th className="px-4 py-3 font-bold">Course</th>
              <th className="px-3 py-3 font-bold">Status</th>
              <th className="px-3 py-3 font-bold">Attendance</th>
              <th className="px-3 py-3 font-bold">Published Exams</th>
              <th className="px-3 py-3 font-bold">Graded Assignments</th>
              <th className="px-3 py-3 font-bold">Final Score</th>
              <th className="px-4 py-3 font-bold text-right">Certificate</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/[0.05]">
            {rows.map((r) => {
              const isFailed =
                String(r.displayStatus || "").toLowerCase() === "failed" ||
                String(r.enrollmentStatus || "").toLowerCase() === "failed" ||
                String(r.evaluationStatus || "").toLowerCase() === "failed";
              const badgeStyle = isFailed
                ? DISPLAY_STATUS_STYLE.Failed
                : DISPLAY_STATUS_STYLE[r.displayStatus] || DISPLAY_STATUS_STYLE["In Progress"];
              const isApproved = !isFailed && r.displayStatus === "Completed" && r.approvedScore !== null;
              const certIssued =
                !isFailed && r.certificate && r.certificate.status === "Approved" && !r.certificate.revoked;
              const decisionDate = r.decisionDate || (r.failedAt ? String(r.failedAt).slice(0, 10) : r.completedAt);
              return (
                <tr key={r.course.id} className="hover:bg-white/[0.02]">
                  <td className="px-4 py-3">
                    <div className="font-bold text-white">{r.course.title}</div>
                    {r.course.code && (
                      <div className="text-[10px] font-mono text-white/35">{r.course.code}</div>
                    )}
                    {isFailed && r.failureReasonVisible && r.failureReason && (
                      <div
                        dir="auto"
                        className="mt-1.5 px-2.5 py-1.5 rounded-lg bg-rose-500/10 border border-rose-500/25 text-[11px] text-rose-200 max-w-xs leading-relaxed"
                      >
                        <strong className="text-rose-300">دلیل مردودی:</strong> {r.failureReason}
                      </div>
                    )}
                  </td>
                  <td className="px-3 py-3">
                    <div className="flex flex-col items-start gap-1">
                      <span className={`px-2 py-0.5 rounded-md border text-[10px] font-bold inline-flex items-center gap-1 whitespace-nowrap ${badgeStyle}`}>
                        {isFailed ? (
                          <XCircle size={11} />
                        ) : isApproved ? (
                          <CheckCircle2 size={11} />
                        ) : (
                          <Clock size={11} />
                        )}
                        <span>{isFailed ? "Failed / مردود" : r.displayStatus}</span>
                      </span>
                      {decisionDate && (isFailed || isApproved) && (
                        <span className="text-[10px] text-white/40 font-mono">
                          {decisionDate}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-3 py-3">
                    {r.attendance?.hasData ? (
                      <span className="font-bold text-white">{fmtPct(r.attendance.percentage)}</span>
                    ) : (
                      <span className="text-white/40 text-[11px]">No records</span>
                    )}
                  </td>
                  <td className="px-3 py-3">
                    {r.exams?.average !== null ? (
                      <div>
                        <span className="font-bold text-white">{fmtPct(r.exams.average)}</span>
                        <span className="text-[10px] text-white/40 ml-1">({r.exams.validIncluded})</span>
                      </div>
                    ) : (
                      <span className="text-white/40">—</span>
                    )}
                  </td>
                  <td className="px-3 py-3">
                    {r.assignments?.average !== null ? (
                      <div>
                        <span className="font-bold text-white">{fmtPct(r.assignments.average)}</span>
                        <span className="text-[10px] text-white/40 ml-1">
                          ({r.assignments.graded}/{r.assignments.total})
                        </span>
                      </div>
                    ) : (
                      <span className="text-white/40">—</span>
                    )}
                  </td>
                  <td className="px-3 py-3">
                    {isApproved ? (
                      <span className="font-black text-emerald-300">
                        {fmtPct(r.approvedScore)}{" "}
                        {r.approvedGrade && (
                          <span className="text-[10px] text-white/70">({r.approvedGrade})</span>
                        )}
                      </span>
                    ) : isFailed ? (
                      r.approvedScore !== null && r.approvedScore !== undefined ? (
                        <span className="font-black text-rose-300">
                          {fmtPct(r.approvedScore)}{" "}
                          {r.approvedGrade && (
                            <span className="text-[10px] text-rose-200/80">({r.approvedGrade})</span>
                          )}
                        </span>
                      ) : (
                        <span className="text-rose-300/75 text-[11px]">Failed</span>
                      )
                    ) : (
                      <span className="text-white/40 text-[11px]">Pending approval</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {certIssued ? (
                      <button
                        type="button"
                        onClick={() =>
                          onOpenCertificate?.({
                            courseId: r.course.id,
                            courseTitle: r.course.title,
                          })
                        }
                        className="px-3 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-300 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Award size={12} /> View Certificate
                      </button>
                    ) : isFailed ? (
                      <span className="text-[10px] text-rose-300/70">Not eligible</span>
                    ) : (
                      <span className="text-[10px] text-white/35">Not issued</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default StudentEvaluationSummary;
