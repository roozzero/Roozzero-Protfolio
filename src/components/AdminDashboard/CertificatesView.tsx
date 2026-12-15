import React, { useState, useEffect, useMemo } from "react";
import {
  Award,
  CheckCircle2,
  XCircle,
  Search,
  Filter,
  ShieldCheck,
  Check,
  RefreshCw,
  Mail,
  BookOpen,
  GraduationCap,
  Clock,
  Sparkles
} from "lucide-react";
import { Certificate } from "../../types/teacher";
import { adminApi } from "../../lib/api";

export interface EligibleCertificateCandidate {
  enrollmentId: number;
  studentId: string;
  studentName: string;
  studentEmail: string;
  courseId: string;
  courseTitle: string;
  courseCode?: string;
  finalGrade: number;
  completionStatus: string;
  progress: number;
  certificateId: string | null;
  certificateStatus: string;
  certificateNumber: string | null;
  verificationCode: string | null;
  issueDate: string | null;
}

interface CertificatesViewProps {
  certificates: Certificate[];
  eligibleCandidates?: EligibleCertificateCandidate[];
  onApproveCertificate: (id: string) => Promise<void> | void;
  onRejectCertificate: (id: string) => Promise<void> | void;
  onIssueCertificate?: (studentId: string, courseId: string) => Promise<void> | void;
  onReloadCertificates?: () => Promise<void> | void;
}

export default function CertificatesView({
  certificates,
  eligibleCandidates: propEligibleCandidates,
  onApproveCertificate,
  onRejectCertificate,
  onIssueCertificate,
  onReloadCertificates
}: CertificatesViewProps) {
  const [searchTerm, setSearchTerm] = useState("");
  const [sectionFilter, setSectionFilter] = useState<"all" | "eligible" | "pending" | "issued">("all");
  const [eligibleStudents, setEligibleStudents] = useState<EligibleCertificateCandidate[]>(
    propEligibleCandidates || []
  );
  const [isLoadingEligible, setIsLoadingEligible] = useState(false);
  const [issuingKey, setIssuingKey] = useState<string | null>(null);
  const [feedbackBanner, setFeedbackBanner] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const loadEligibleCandidates = async () => {
    setIsLoadingEligible(true);
    try {
      const res = await adminApi.getEligibleCertificates();
      if (res.success && Array.isArray(res.data)) {
        // Strict eligibility rule matching backend: Completed AND finalGrade > 75
        const valid = res.data.filter(
          (item: any) =>
            String(item.completionStatus) === "Completed" && Number(item.finalGrade) > 75
        );
        setEligibleStudents(valid);
      }
    } catch {
      // Preserve existing list on transient error
    } finally {
      setIsLoadingEligible(false);
    }
  };

  useEffect(() => {
    if (propEligibleCandidates && propEligibleCandidates.length > 0) {
      setEligibleStudents(
        propEligibleCandidates.filter(
          (item) => String(item.completionStatus) === "Completed" && Number(item.finalGrade) > 75
        )
      );
    }
    loadEligibleCandidates();
  }, [propEligibleCandidates, certificates.length]);

  const handleIssue = async (candidate: EligibleCertificateCandidate) => {
    const key = `${candidate.studentId}-${candidate.courseId}`;
    if (issuingKey) return;
    setIssuingKey(key);
    setFeedbackBanner(null);
    try {
      if (onIssueCertificate) {
        await onIssueCertificate(candidate.studentId, candidate.courseId);
      } else {
        const res = await adminApi.issueCertificate(candidate.studentId, candidate.courseId);
        if (!res.success) {
          throw new Error((res as any)?.error?.message || "Failed to issue certificate.");
        }
      }
      setFeedbackBanner({
        type: "success",
        text: `Certificate issued for ${candidate.studentName} (${candidate.courseTitle}).`
      });
      await loadEligibleCandidates();
      if (onReloadCertificates) {
        await onReloadCertificates();
      }
    } catch (err: any) {
      setFeedbackBanner({
        type: "error",
        text: err?.message || "Failed to issue certificate."
      });
    } finally {
      setIssuingKey(null);
    }
  };

  const handleApproveExisting = async (certId: string, studentName?: string) => {
    if (issuingKey) return;
    setIssuingKey(certId);
    setFeedbackBanner(null);
    try {
      await onApproveCertificate(certId);
      setFeedbackBanner({
        type: "success",
        text: `Certificate ${studentName ? `for ${studentName} ` : ""}approved and verified.`
      });
      await loadEligibleCandidates();
      if (onReloadCertificates) {
        await onReloadCertificates();
      }
    } catch (err: any) {
      setFeedbackBanner({
        type: "error",
        text: err?.message || "Failed to approve certificate."
      });
    } finally {
      setIssuingKey(null);
    }
  };

  const handleRejectExisting = async (certId: string, studentName?: string, isRevoke = false) => {
    if (issuingKey) return;
    setIssuingKey(certId);
    setFeedbackBanner(null);
    try {
      await onRejectCertificate(certId);
      setFeedbackBanner({
        type: "success",
        text: isRevoke
          ? `Certificate ${studentName ? `for ${studentName} ` : ""}revoked.`
          : `Certificate request ${studentName ? `for ${studentName} ` : ""}rejected.`
      });
      await loadEligibleCandidates();
      if (onReloadCertificates) {
        await onReloadCertificates();
      }
    } catch (err: any) {
      setFeedbackBanner({
        type: "error",
        text: err?.message || "Failed to update certificate status."
      });
    } finally {
      setIssuingKey(null);
    }
  };

  const normalizedTerm = searchTerm.toLowerCase().trim();

  const readyToIssueCount = useMemo(
    () => eligibleStudents.filter((s) => s.certificateStatus !== "Approved").length,
    [eligibleStudents]
  );

  const pendingCerts = useMemo(
    () => certificates.filter((c) => c.status !== "Approved"),
    [certificates]
  );

  const issuedCerts = useMemo(
    () => certificates.filter((c) => c.status === "Approved"),
    [certificates]
  );

  const filteredEligible = useMemo(
    () =>
      eligibleStudents.filter((item) => {
        if (!normalizedTerm) return true;
        return Boolean(
          item.studentName?.toLowerCase().includes(normalizedTerm) ||
            item.studentEmail?.toLowerCase().includes(normalizedTerm) ||
            item.courseTitle?.toLowerCase().includes(normalizedTerm) ||
            item.certificateNumber?.toLowerCase().includes(normalizedTerm)
        );
      }),
    [eligibleStudents, normalizedTerm]
  );

  const filteredPending = useMemo(
    () =>
      pendingCerts.filter((cert: any) => {
        if (!normalizedTerm) return true;
        return Boolean(
          cert.studentName?.toLowerCase().includes(normalizedTerm) ||
            cert.studentEmail?.toLowerCase().includes(normalizedTerm) ||
            cert.courseTitle?.toLowerCase().includes(normalizedTerm)
        );
      }),
    [pendingCerts, normalizedTerm]
  );

  const filteredIssued = useMemo(
    () =>
      issuedCerts.filter((cert: any) => {
        if (!normalizedTerm) return true;
        return Boolean(
          cert.studentName?.toLowerCase().includes(normalizedTerm) ||
            cert.studentEmail?.toLowerCase().includes(normalizedTerm) ||
            cert.courseTitle?.toLowerCase().includes(normalizedTerm) ||
            cert.certificateNumber?.toLowerCase().includes(normalizedTerm) ||
            cert.verificationCode?.toLowerCase().includes(normalizedTerm)
        );
      }),
    [issuedCerts, normalizedTerm]
  );

  const showEligibleSection = sectionFilter === "all" || sectionFilter === "eligible";
  const showPendingSection = sectionFilter === "all" || sectionFilter === "pending";
  const showIssuedSection = sectionFilter === "all" || sectionFilter === "issued";

  return (
    <div className="space-y-6 text-left" data-certificates-redesign="true">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 border-b border-white/[0.06] pb-4">
        <div>
          <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-amber-400 block">
            Academic Credentials
          </span>
          <h2 className="text-xl font-black text-white tracking-tight flex items-center gap-2 mt-0.5">
            <Award className="text-amber-400" size={22} />
            <span>Certificates Management &amp; Eligibility</span>
          </h2>
          <p className="text-xs text-white/50 mt-1">
            Review eligible graduates (completed course with final grade &gt; 75), process pending requests, and manage verified academy credentials.
          </p>
        </div>

        <button
          type="button"
          onClick={loadEligibleCandidates}
          disabled={isLoadingEligible}
          className="px-3.5 py-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 text-xs font-bold text-white/80 hover:text-white flex items-center gap-2 cursor-pointer transition-all disabled:opacity-50 shrink-0"
        >
          <RefreshCw size={13} className={isLoadingEligible ? "animate-spin text-amber-400" : "text-amber-400"} />
          <span>Refresh Eligibility</span>
        </button>
      </div>

      {/* SECTION 0: Certificate Overview KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-2xl bg-[#08080c] border border-white/[0.06] space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-mono uppercase tracking-wider text-white/45">
              Eligible Graduates
            </span>
            <GraduationCap size={15} className="text-indigo-400" />
          </div>
          <p className="text-2xl font-black text-white">{eligibleStudents.length}</p>
          <p className="text-[10px] text-white/40">Completed &amp; grade &gt; 75</p>
        </div>

        <div className="p-4 rounded-2xl bg-[#08080c] border border-amber-500/20 space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-mono uppercase tracking-wider text-amber-300/80">
              Ready to Issue
            </span>
            <Sparkles size={15} className="text-amber-400" />
          </div>
          <p className="text-2xl font-black text-amber-300">{readyToIssueCount}</p>
          <p className="text-[10px] text-white/40">Awaiting certificate issuance</p>
        </div>

        <div className="p-4 rounded-2xl bg-[#08080c] border border-white/[0.06] space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-mono uppercase tracking-wider text-white/45">
              Pending Approval
            </span>
            <Clock size={15} className="text-cyan-400" />
          </div>
          <p className="text-2xl font-black text-cyan-300">{pendingCerts.length}</p>
          <p className="text-[10px] text-white/40">Requests under review</p>
        </div>

        <div className="p-4 rounded-2xl bg-[#08080c] border border-emerald-500/20 space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-mono uppercase tracking-wider text-emerald-300/80">
              Issued &amp; Verified
            </span>
            <ShieldCheck size={15} className="text-emerald-400" />
          </div>
          <p className="text-2xl font-black text-emerald-400">{issuedCerts.length}</p>
          <p className="text-[10px] text-white/40">Signed credentials on record</p>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedbackBanner && (
        <div
          className={`p-3.5 rounded-2xl border text-xs flex items-center justify-between gap-3 ${
            feedbackBanner.type === "error"
              ? "bg-rose-500/10 border-rose-500/30 text-rose-300"
              : "bg-emerald-500/10 border-emerald-500/30 text-emerald-300"
          }`}
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 size={15} className="shrink-0" />
            <span>{feedbackBanner.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedbackBanner(null)}
            className="text-white/45 hover:text-white cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {/* Search & Section Filter Bar */}
      <div className="p-3 rounded-2xl bg-[#08080c] border border-white/[0.06] flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
        <div className="relative flex-1">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-white/40" />
          <input
            type="text"
            dir="auto"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search by student name, email, course title, or certificate ID..."
            className="w-full bg-black/40 border border-white/10 rounded-xl pl-9 pr-3 py-2 text-xs text-white placeholder-white/40 focus:outline-none focus:border-amber-500/50"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[10px] font-mono uppercase text-white/40 mr-1 hidden sm:inline-flex items-center gap-1">
            <Filter size={11} /> View:
          </span>
          {[
            { id: "all" as const, label: "All Sections" },
            { id: "eligible" as const, label: `Eligible (${eligibleStudents.length})` },
            { id: "pending" as const, label: `Pending (${pendingCerts.length})` },
            { id: "issued" as const, label: `Issued (${issuedCerts.length})` }
          ].map((btn) => (
            <button
              key={btn.id}
              type="button"
              onClick={() => setSectionFilter(btn.id)}
              className={`px-3 py-1.5 rounded-xl text-[11px] font-bold transition-all cursor-pointer border ${
                sectionFilter === btn.id
                  ? "bg-indigo-600/20 text-indigo-300 border-indigo-500/40"
                  : "bg-white/[0.02] text-white/55 hover:text-white border-white/[0.06]"
              }`}
            >
              {btn.label}
            </button>
          ))}
        </div>
      </div>

      {/* SECTION 1: Eligible Students for Certificate Issuance */}
      {showEligibleSection && (
        <section className="rounded-3xl border border-white/[0.06] bg-[#08080c] p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-white/[0.05] pb-3">
            <div>
              <h3 className="text-sm font-black text-white flex items-center gap-2">
                <GraduationCap size={16} className="text-emerald-400" />
                <span>Eligible Students</span>
              </h3>
              <p className="text-[11px] text-white/45 mt-0.5">
                Enrolled students who completed their course with a final grade strictly greater than{" "}
                <strong className="text-amber-300">75</strong>.
              </p>
            </div>
            <span className="text-[10px] font-mono font-bold text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-2.5 py-1 rounded-full self-start sm:self-center">
              {filteredEligible.length} Eligible
            </span>
          </div>

          {isLoadingEligible && filteredEligible.length === 0 ? (
            <div className="py-10 text-center text-white/45 text-xs font-mono flex items-center justify-center gap-2">
              <RefreshCw size={14} className="animate-spin text-amber-400" />
              <span>Evaluating course completions and final grades...</span>
            </div>
          ) : filteredEligible.length === 0 ? (
            <div className="py-10 text-center bg-white/[0.01] border border-dashed border-white/10 rounded-2xl space-y-2">
              <GraduationCap className="mx-auto text-white/20" size={26} />
              <p className="text-xs font-bold text-white/70">No Eligible Students Match</p>
              <p className="text-[11px] text-white/40 max-w-md mx-auto">
                Students appear here automatically once their enrollment status is Completed and their final grade exceeds 75.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-white/[0.02] border-b border-white/[0.06] text-white/40 uppercase font-mono text-[10px]">
                  <tr>
                    <th className="py-3 px-4">Student</th>
                    <th className="py-3 px-4">Course</th>
                    <th className="py-3 px-4 text-center">Final Grade</th>
                    <th className="py-3 px-4 text-center">Completion</th>
                    <th className="py-3 px-4 text-center">Credential Status</th>
                    <th className="py-3 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.04]">
                  {filteredEligible.map((item) => {
                    const rowKey = `${item.studentId}-${item.courseId}`;
                    const isIssued = item.certificateStatus === "Approved";
                    const isPendingCert =
                      Boolean(item.certificateId) && item.certificateStatus !== "Approved";
                    const isBusy =
                      issuingKey === rowKey ||
                      (Boolean(item.certificateId) && issuingKey === item.certificateId);

                    return (
                      <tr key={rowKey} className="hover:bg-white/[0.015] transition-colors">
                        <td className="py-3.5 px-4">
                          <div dir="auto" className="font-bold text-white">
                            {item.studentName}
                          </div>
                          <div className="text-[10px] font-mono text-white/50 flex items-center gap-1 mt-0.5">
                            <Mail size={10} className="text-white/30" />
                            <span>{item.studentEmail || "No email"}</span>
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <div dir="auto" className="flex items-center gap-1.5 font-bold text-indigo-300">
                            <BookOpen size={12} className="text-indigo-400 shrink-0" />
                            <span>{item.courseTitle}</span>
                          </div>
                          {item.courseCode && (
                            <span className="text-[10px] font-mono text-white/35">{item.courseCode}</span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-center">
                          <span className="px-2.5 py-0.5 rounded-lg bg-emerald-500/15 border border-emerald-500/30 font-mono font-extrabold text-emerald-300 text-xs">
                            {item.finalGrade} / 100
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-center">
                          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold uppercase bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                            {item.completionStatus}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-center">
                          {isIssued ? (
                            <div className="space-y-0.5">
                              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold uppercase bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 inline-flex items-center gap-1">
                                <Check size={10} /> Issued
                              </span>
                              {item.certificateNumber && (
                                <div className="text-[9px] font-mono text-amber-400/80">
                                  {item.certificateNumber}
                                </div>
                              )}
                            </div>
                          ) : isPendingCert ? (
                            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold uppercase bg-amber-500/15 text-amber-400 border border-amber-500/30">
                              {item.certificateStatus}
                            </span>
                          ) : (
                            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold uppercase bg-white/[0.04] text-white/65 border border-white/10">
                              Ready to Issue
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          {isIssued ? (
                            <span className="text-[11px] font-mono text-emerald-400 inline-flex items-center gap-1 justify-end">
                              <ShieldCheck size={13} />
                              <span>Issued {item.issueDate ? `(${item.issueDate})` : ""}</span>
                            </span>
                          ) : isPendingCert && item.certificateId ? (
                            <button
                              type="button"
                              disabled={Boolean(isBusy)}
                              onClick={() => handleApproveExisting(item.certificateId!, item.studentName)}
                              className="px-3.5 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black font-bold text-xs inline-flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-50"
                            >
                              <ShieldCheck size={13} />
                              <span>{isBusy ? "Approving..." : "Approve & Issue"}</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={Boolean(isBusy)}
                              onClick={() => handleIssue(item)}
                              className="px-3.5 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-black font-bold text-xs inline-flex items-center gap-1.5 transition-all shadow-md shadow-amber-500/15 cursor-pointer disabled:opacity-50"
                            >
                              <Award size={13} />
                              <span>{isBusy ? "Issuing..." : "Issue Certificate"}</span>
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* SECTION 2: Pending Certificates */}
      {showPendingSection && (
        <section className="rounded-3xl border border-amber-500/15 bg-[#08080c] p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-white/[0.05] pb-3">
            <div>
              <h3 className="text-sm font-black text-white flex items-center gap-2">
                <Clock size={16} className="text-amber-400" />
                <span>Pending Certificates</span>
              </h3>
              <p className="text-[11px] text-white/45 mt-0.5">
                Certificate requests awaiting administrator verification and digital signature.
              </p>
            </div>
            <span className="text-[10px] font-mono font-bold text-amber-300 bg-amber-500/10 border border-amber-500/20 px-2.5 py-1 rounded-full self-start sm:self-center">
              {filteredPending.length} Pending
            </span>
          </div>

          {filteredPending.length === 0 ? (
            <div className="py-8 text-center bg-white/[0.01] border border-dashed border-white/10 rounded-2xl text-xs text-white/45">
              No pending certificate requests at this time.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredPending.map((cert: any) => {
                const isBusy = issuingKey === cert.id;
                return (
                  <div
                    key={cert.id}
                    className="p-5 rounded-2xl bg-[#0a0a0f] border border-amber-500/20 hover:border-amber-500/40 transition-all flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-9 h-9 rounded-xl bg-amber-500/10 text-amber-400 border border-amber-500/20 flex items-center justify-center shrink-0">
                            <Award size={17} />
                          </div>
                          <div className="min-w-0">
                            <h4 dir="auto" className="text-sm font-bold text-white truncate">
                              {cert.studentName}
                            </h4>
                            <p dir="auto" className="text-xs text-indigo-300 truncate">
                              {cert.courseTitle}
                            </p>
                          </div>
                        </div>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold uppercase bg-amber-500/15 text-amber-300 border border-amber-500/30 shrink-0">
                          {cert.status || "Pending"}
                        </span>
                      </div>

                      <div className="p-3 rounded-xl bg-white/[0.02] border border-white/[0.05] space-y-1.5 text-xs font-mono">
                        {cert.finalGrade !== null && cert.finalGrade !== undefined && (
                          <div className="flex justify-between text-white/55">
                            <span>Final Grade:</span>
                            <span className="text-emerald-400 font-bold">{cert.finalGrade} / 100</span>
                          </div>
                        )}
                        <div className="flex justify-between text-white/55">
                          <span>GPA:</span>
                          <span className="text-white font-bold">{cert.gpa || "—"}</span>
                        </div>
                      </div>
                    </div>

                    <div className="pt-3 border-t border-white/[0.05] flex items-center gap-2">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleApproveExisting(cert.id, cert.studentName)}
                        className="flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-bold transition-all cursor-pointer disabled:opacity-50"
                      >
                        <ShieldCheck size={14} />
                        <span>{isBusy ? "Approving..." : "Approve & Sign"}</span>
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleRejectExisting(cert.id, cert.studentName, false)}
                        className="py-2 px-3 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 border border-rose-500/25 text-xs font-bold transition-all cursor-pointer disabled:opacity-50"
                        title="Reject Request"
                      >
                        <XCircle size={14} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* SECTION 3: Issued & Verified Certificates */}
      {showIssuedSection && (
        <section className="rounded-3xl border border-white/[0.06] bg-[#08080c] p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-white/[0.05] pb-3">
            <div>
              <h3 className="text-sm font-black text-white flex items-center gap-2">
                <ShieldCheck size={16} className="text-emerald-400" />
                <span>Issued Certificates</span>
              </h3>
              <p className="text-[11px] text-white/45 mt-0.5">
                Official verified certificates issued to academy graduates.
              </p>
            </div>
            <span className="text-[10px] font-mono font-bold text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-2.5 py-1 rounded-full self-start sm:self-center">
              {filteredIssued.length} Issued
            </span>
          </div>

          {filteredIssued.length === 0 ? (
            <div className="py-10 text-center bg-white/[0.01] border border-dashed border-white/10 rounded-2xl space-y-2">
              <Award className="mx-auto text-white/20" size={28} />
              <p className="text-xs text-white/45">
                {issuedCerts.length === 0
                  ? "No certificates have been issued yet."
                  : "No issued certificates match your search criteria."}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredIssued.map((cert: any) => {
                const isBusy = issuingKey === cert.id;
                return (
                  <div
                    key={cert.id}
                    className="p-5 rounded-2xl bg-[#090b10] border border-emerald-500/20 hover:border-emerald-500/40 transition-all flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-9 h-9 rounded-xl bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 flex items-center justify-center shrink-0">
                            <Award size={17} />
                          </div>
                          <div className="min-w-0">
                            <h4 dir="auto" className="text-sm font-bold text-white truncate">
                              {cert.studentName}
                            </h4>
                            {cert.studentEmail && (
                              <p className="text-[10px] text-white/40 font-mono truncate">
                                {cert.studentEmail}
                              </p>
                            )}
                            <p dir="auto" className="text-xs text-indigo-300 mt-0.5 truncate">
                              {cert.courseTitle}
                            </p>
                          </div>
                        </div>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold uppercase bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 shrink-0">
                          Approved
                        </span>
                      </div>

                      <div className="p-3 rounded-xl bg-white/[0.02] border border-white/[0.04] space-y-1.5 text-xs font-mono">
                        {cert.finalGrade !== null && cert.finalGrade !== undefined && (
                          <div className="flex justify-between text-white/55">
                            <span>Final Grade:</span>
                            <span className="text-emerald-400 font-bold">{cert.finalGrade} / 100</span>
                          </div>
                        )}
                        {cert.issueDate && (
                          <div className="flex justify-between text-white/55">
                            <span>Issued On:</span>
                            <span className="text-white/80">{cert.issueDate}</span>
                          </div>
                        )}
                        {(cert.certificateNumber || cert.verificationCode) && (
                          <div className="flex justify-between text-white/55 gap-2">
                            <span>Certificate ID:</span>
                            <span className="text-amber-400/90 text-[10px] truncate">
                              {cert.certificateNumber || cert.verificationCode}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="pt-3 border-t border-white/[0.04] flex items-center justify-between text-xs font-mono text-emerald-400">
                      <span className="flex items-center gap-1">
                        <Check size={14} />
                        Verified &amp; Signed
                      </span>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleRejectExisting(cert.id, cert.studentName, true)}
                        className="text-[10px] text-white/35 hover:text-rose-400 transition-colors cursor-pointer disabled:opacity-50"
                      >
                        Revoke
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
