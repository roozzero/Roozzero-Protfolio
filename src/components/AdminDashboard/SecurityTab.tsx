import React, { useState, useEffect, useCallback, useMemo } from "react";
import {
  Shield,
  Lock,
  Clock,
  KeyRound,
  Users,
  AlertCircle,
  CheckCircle2,
  RefreshCw,
  ShieldCheck,
  Activity,
  Save
} from "lucide-react";
import { AdminUser } from "./types";
import { Student } from "../../types/teacher";
import { adminApi } from "../../lib/api";
import SaveConfirmationToast, { SaveToastPayload } from "../common/SaveConfirmationToast";

interface SecurityTabProps {
  users: AdminUser[];
  students: Student[];
  showCustomToast: (msg: string) => void;
}

interface SecurityPoliciesState {
  twoFactorEnabled: boolean;
  sessionTimeout: string;
  enforcePasswordPolicy: boolean;
  updatedAt: string | null;
}

export default function SecurityTab({
  users,
  showCustomToast
}: SecurityTabProps) {
  const [savedPolicies, setSavedPolicies] = useState<SecurityPoliciesState>({
    twoFactorEnabled: false,
    sessionTimeout: "30",
    enforcePasswordPolicy: false,
    updatedAt: null
  });
  const [draftPolicies, setDraftPolicies] = useState<SecurityPoliciesState>({
    twoFactorEnabled: false,
    sessionTimeout: "30",
    enforcePasswordPolicy: false,
    updatedAt: null
  });

  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveToast, setSaveToast] = useState<SaveToastPayload | null>(null);

  const [activeSessionsCount, setActiveSessionsCount] = useState<number>(0);
  const [failedAttemptsCount, setFailedAttemptsCount] = useState<number>(0);
  const [recentEvents, setRecentEvents] = useState<any[]>([]);

  const loadSecurityState = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const res = await adminApi.getSecurityPolicies();
      if (res.success && res.data) {
        const p = res.data.policies;
        const normalized: SecurityPoliciesState = {
          twoFactorEnabled: Boolean(p.twoFactorEnabled),
          sessionTimeout: String(p.sessionTimeout || "30"),
          enforcePasswordPolicy: Boolean(p.enforcePasswordPolicy),
          updatedAt: p.updatedAt || null
        };
        setSavedPolicies(normalized);
        setDraftPolicies(normalized);
        setActiveSessionsCount(Number(res.data.metrics?.activeSessions || 0));
        setFailedAttemptsCount(Number(res.data.metrics?.failedLoginAttempts || 0));
        setRecentEvents(Array.isArray(res.data.metrics?.recentEvents) ? res.data.metrics.recentEvents : []);
      } else {
        setLoadError("Unable to load saved security policies from the server.");
      }
    } catch (err: any) {
      setLoadError(err?.message || "Failed to load security policies.");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSecurityState();
  }, [loadSecurityState]);

  const hasUnsavedChanges =
    draftPolicies.twoFactorEnabled !== savedPolicies.twoFactorEnabled ||
    draftPolicies.sessionTimeout !== savedPolicies.sessionTimeout ||
    draftPolicies.enforcePasswordPolicy !== savedPolicies.enforcePasswordPolicy;

  const roleBreakdown = useMemo(() => {
    const counts = { admins: 0, teachers: 0, students: 0, users: 0 };
    (users || []).forEach((u) => {
      const role = String(u.roleName || (u as any).role_name || u.role || "").toLowerCase();
      if (role.includes("admin")) counts.admins += 1;
      else if (role === "teacher") counts.teachers += 1;
      else if (role === "student") counts.students += 1;
      else counts.users += 1;
    });
    return counts;
  }, [users]);

  const handleSaveSecurity = async () => {
    if (isSaving) return;
    setSaveError(null);
    setIsSaving(true);
    try {
      const res = await adminApi.updateSecurityPolicies({
        twoFactorEnabled: draftPolicies.twoFactorEnabled,
        sessionTimeout: draftPolicies.sessionTimeout,
        enforcePasswordPolicy: draftPolicies.enforcePasswordPolicy
      });
      if (res.success && res.data) {
        const persisted: SecurityPoliciesState = {
          twoFactorEnabled: Boolean(res.data.twoFactorEnabled),
          sessionTimeout: String(res.data.sessionTimeout || draftPolicies.sessionTimeout),
          enforcePasswordPolicy: Boolean(res.data.enforcePasswordPolicy),
          updatedAt: res.data.updatedAt || new Date().toISOString()
        };
        setSavedPolicies(persisted);
        setDraftPolicies(persisted);
        setSaveToast({
          id: Date.now(),
          type: "success",
          message: "Security policies updated successfully."
        });
        showCustomToast("Security policies updated successfully.");
      } else {
        const msg = (res as any)?.error?.message || "Failed to save security policies.";
        setSaveError(msg);
        setSaveToast({ id: Date.now(), type: "error", message: msg });
      }
    } catch (err: any) {
      const msg = err?.message || "Failed to save security policies.";
      setSaveError(msg);
      setSaveToast({ id: Date.now(), type: "error", message: msg });
    } finally {
      setIsSaving(false);
    }
  };

  const handleResetDraft = () => {
    setDraftPolicies(savedPolicies);
    setSaveError(null);
  };

  return (
    <div
      data-admin-security-redesign="true"
      className="w-full space-y-6 pb-10 animate-fade-in text-left font-sans"
      dir="ltr"
    >
      <SaveConfirmationToast toast={saveToast} onDismiss={() => setSaveToast(null)} />

      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-4 border-b border-white/[0.06]">
        <div className="space-y-1">
          <span className="text-[10px] text-indigo-400 font-bold uppercase tracking-wider block font-mono">
            Administrator Governance
          </span>
          <h2 className="text-xl sm:text-2xl font-black text-white tracking-tight flex items-center gap-2.5">
            <Shield className="text-indigo-400 shrink-0" size={22} />
            <span>System Security &amp; Access Controls</span>
          </h2>
          <p className="text-xs text-white/50 max-w-2xl leading-relaxed">
            Manage authentication requirements, session timeouts, password rules, and review real access metrics from the academy database.
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          {hasUnsavedChanges ? (
            <span className="px-3 py-1.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-300 text-[11px] font-bold">
              Unsaved Changes
            </span>
          ) : (
            <span className="px-3 py-1.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-emerald-400 text-[11px] font-bold flex items-center gap-1.5">
              <CheckCircle2 size={13} />
              <span>Synced with Database</span>
            </span>
          )}
          <button
            type="button"
            onClick={loadSecurityState}
            disabled={isLoading}
            className="p-2.5 rounded-xl bg-white/[0.03] hover:bg-white/[0.07] border border-white/10 text-white/70 hover:text-white transition-all cursor-pointer disabled:opacity-50"
            title="Refresh Security Status"
          >
            <RefreshCw size={14} className={isLoading ? "animate-spin" : ""} />
          </button>
        </div>
      </div>

      {/* Error Alerts */}
      {loadError && (
        <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertCircle size={15} className="shrink-0" />
            <span>{loadError}</span>
          </div>
          <button
            type="button"
            onClick={loadSecurityState}
            className="px-3 py-1.5 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 font-bold cursor-pointer shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {saveError && (
        <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
          <AlertCircle size={15} className="shrink-0" />
          <span>{saveError}</span>
        </div>
      )}

      {/* Real Security Status Overview Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="p-5 rounded-2xl bg-[#08080c] border border-white/[0.06] space-y-1.5">
          <div className="flex items-center justify-between text-white/45">
            <span className="text-[10px] font-mono uppercase tracking-wider font-bold">Total Accounts</span>
            <Users size={15} className="text-indigo-400" />
          </div>
          <p className="text-2xl font-black text-white tabular-nums">{users.length}</p>
          <p className="text-[11px] text-white/45">
            {roleBreakdown.admins} Admin · {roleBreakdown.teachers} Teacher · {roleBreakdown.students} Student
          </p>
        </div>

        <div className="p-5 rounded-2xl bg-[#08080c] border border-white/[0.06] space-y-1.5">
          <div className="flex items-center justify-between text-white/45">
            <span className="text-[10px] font-mono uppercase tracking-wider font-bold">Failed Logins</span>
            <AlertCircle size={15} className={failedAttemptsCount > 0 ? "text-amber-400" : "text-emerald-400"} />
          </div>
          <p className={`text-2xl font-black tabular-nums ${failedAttemptsCount > 0 ? "text-amber-400" : "text-emerald-400"}`}>
            {failedAttemptsCount}
          </p>
          <p className="text-[11px] text-white/45">Recorded in login audit history</p>
        </div>

        <div className="p-5 rounded-2xl bg-[#08080c] border border-white/[0.06] space-y-1.5">
          <div className="flex items-center justify-between text-white/45">
            <span className="text-[10px] font-mono uppercase tracking-wider font-bold">Active Sessions</span>
            <Activity size={15} className="text-indigo-400" />
          </div>
          <p className="text-2xl font-black text-white tabular-nums">{activeSessionsCount}</p>
          <p className="text-[11px] text-white/45">Non-revoked authentication tokens</p>
        </div>

        <div className="p-5 rounded-2xl bg-[#08080c] border border-white/[0.06] space-y-1.5">
          <div className="flex items-center justify-between text-white/45">
            <span className="text-[10px] font-mono uppercase tracking-wider font-bold">Saved Policy State</span>
            <ShieldCheck size={15} className="text-emerald-400" />
          </div>
          <p className="text-base font-black text-white pt-1">
            {savedPolicies.updatedAt ? "Configured" : "Default Baseline"}
          </p>
          <p className="text-[11px] text-white/45 font-mono truncate">
            {savedPolicies.updatedAt
              ? `Updated ${new Date(savedPolicies.updatedAt).toLocaleDateString()}`
              : "No custom rules saved yet"}
          </p>
        </div>
      </div>

      {/* Main 12-Column Organized Policy Layout */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left 8 Cols: Actionable Policy Sections */}
        <div className="xl:col-span-8 space-y-6">
          {/* Section 1: Authentication & Login Security */}
          <section className="rounded-3xl bg-[#08080c] border border-white/[0.06] p-6 space-y-5">
            <div className="flex items-start justify-between gap-4 border-b border-white/[0.06] pb-4">
              <div className="space-y-1">
                <h3 className="text-sm sm:text-base font-black text-white flex items-center gap-2">
                  <Lock size={16} className="text-indigo-400" />
                  <span>Authentication &amp; Login Security</span>
                </h3>
                <p className="text-xs text-white/45">
                  Control additional verification requirements for administrative sign-ins.
                </p>
              </div>
              <span
                className={`px-2.5 py-1 rounded-full text-[10px] font-mono font-bold border shrink-0 ${
                  savedPolicies.twoFactorEnabled
                    ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/25"
                    : "bg-white/[0.04] text-white/55 border-white/10"
                }`}
              >
                Saved: {savedPolicies.twoFactorEnabled ? "Enabled" : "Disabled"}
              </span>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-2xl bg-white/[0.02] border border-white/[0.05]">
              <div className="space-y-1">
                <label htmlFor="security-2fa-toggle" className="text-xs sm:text-sm font-bold text-white cursor-pointer block">
                  Two-Factor Authentication (2FA) Requirement
                </label>
                <p className="text-xs text-white/50 leading-relaxed">
                  Require secondary authenticator verification for administrator account access.
                </p>
              </div>
              <label className="inline-flex items-center gap-2.5 cursor-pointer shrink-0 select-none">
                <span className="text-xs font-mono font-bold text-white/60">
                  {draftPolicies.twoFactorEnabled ? "On" : "Off"}
                </span>
                <input
                  id="security-2fa-toggle"
                  type="checkbox"
                  disabled={isLoading || isSaving}
                  checked={draftPolicies.twoFactorEnabled}
                  onChange={(e) =>
                    setDraftPolicies((prev) => ({ ...prev, twoFactorEnabled: e.target.checked }))
                  }
                  className="accent-indigo-600 rounded w-4 h-4 cursor-pointer"
                />
              </label>
            </div>
          </section>

          {/* Section 2: Session Management */}
          <section className="rounded-3xl bg-[#08080c] border border-white/[0.06] p-6 space-y-5">
            <div className="flex items-start justify-between gap-4 border-b border-white/[0.06] pb-4">
              <div className="space-y-1">
                <h3 className="text-sm sm:text-base font-black text-white flex items-center gap-2">
                  <Clock size={16} className="text-indigo-400" />
                  <span>Session Management</span>
                </h3>
                <p className="text-xs text-white/45">
                  Configure inactivity expiration windows for authenticated administrator sessions.
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-full text-[10px] font-mono font-bold bg-indigo-500/10 text-indigo-300 border border-indigo-500/25 shrink-0">
                Saved: {savedPolicies.sessionTimeout} min
              </span>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-2xl bg-white/[0.02] border border-white/[0.05]">
              <div className="space-y-1">
                <label htmlFor="security-session-timeout" className="text-xs sm:text-sm font-bold text-white block">
                  Idle Session Timeout
                </label>
                <p className="text-xs text-white/50 leading-relaxed">
                  Automatically expire inactive administrator sessions after the selected interval.
                </p>
              </div>
              <select
                id="security-session-timeout"
                disabled={isLoading || isSaving}
                value={draftPolicies.sessionTimeout}
                onChange={(e) =>
                  setDraftPolicies((prev) => ({ ...prev, sessionTimeout: e.target.value }))
                }
                className="bg-[#0d0e14] border border-white/10 rounded-xl px-3.5 py-2 text-xs font-semibold text-white focus:outline-none focus:border-indigo-500 cursor-pointer shrink-0 min-w-[150px]"
              >
                <option value="15">15 Minutes</option>
                <option value="30">30 Minutes</option>
                <option value="60">1 Hour (60 min)</option>
                <option value="120">2 Hours (120 min)</option>
              </select>
            </div>
          </section>

          {/* Section 3: Password Policies */}
          <section className="rounded-3xl bg-[#08080c] border border-white/[0.06] p-6 space-y-5">
            <div className="flex items-start justify-between gap-4 border-b border-white/[0.06] pb-4">
              <div className="space-y-1">
                <h3 className="text-sm sm:text-base font-black text-white flex items-center gap-2">
                  <KeyRound size={16} className="text-indigo-400" />
                  <span>Password Policies</span>
                </h3>
                <p className="text-xs text-white/45">
                  Enforce minimum credential strength across user registration and password updates.
                </p>
              </div>
              <span
                className={`px-2.5 py-1 rounded-full text-[10px] font-mono font-bold border shrink-0 ${
                  savedPolicies.enforcePasswordPolicy
                    ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/25"
                    : "bg-white/[0.04] text-white/55 border-white/10"
                }`}
              >
                Saved: {savedPolicies.enforcePasswordPolicy ? "Enforced" : "Standard"}
              </span>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-2xl bg-white/[0.02] border border-white/[0.05]">
              <div className="space-y-1">
                <label htmlFor="security-password-policy" className="text-xs sm:text-sm font-bold text-white cursor-pointer block">
                  Strict Password Complexity
                </label>
                <p className="text-xs text-white/50 leading-relaxed">
                  Require a minimum of 10 characters combining letters, numbers, and special symbols.
                </p>
              </div>
              <label className="inline-flex items-center gap-2.5 cursor-pointer shrink-0 select-none">
                <span className="text-xs font-mono font-bold text-white/60">
                  {draftPolicies.enforcePasswordPolicy ? "On" : "Off"}
                </span>
                <input
                  id="security-password-policy"
                  type="checkbox"
                  disabled={isLoading || isSaving}
                  checked={draftPolicies.enforcePasswordPolicy}
                  onChange={(e) =>
                    setDraftPolicies((prev) => ({ ...prev, enforcePasswordPolicy: e.target.checked }))
                  }
                  className="accent-indigo-600 rounded w-4 h-4 cursor-pointer"
                />
              </label>
            </div>
          </section>

          {/* Action Footer */}
          <div className="rounded-2xl bg-[#08080c] border border-white/[0.06] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-xs text-white/50">
              {hasUnsavedChanges
                ? "You have unsaved security policy changes. Click Apply Security Rules to persist them to the database."
                : "All displayed controls match the current saved database configuration."}
            </p>
            <div className="flex items-center gap-2.5 shrink-0">
              {hasUnsavedChanges && (
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={handleResetDraft}
                  className="px-4 py-2.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 text-xs font-bold text-white/75 hover:text-white transition-all cursor-pointer"
                >
                  Reset
                </button>
              )}
              <button
                type="button"
                disabled={isLoading || isSaving}
                onClick={handleSaveSecurity}
                className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition-all shadow-lg shadow-indigo-600/20 disabled:opacity-50 cursor-pointer"
              >
                {isSaving ? <RefreshCw size={14} className="animate-spin" /> : <Save size={14} />}
                <span>{isSaving ? "Saving..." : "Apply Security Rules"}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Right 4 Cols: Access Control Summary & Recent Login Audit */}
        <div className="xl:col-span-4 space-y-6">
          <section className="rounded-3xl bg-[#08080c] border border-white/[0.06] p-6 space-y-4">
            <div className="border-b border-white/[0.06] pb-3.5">
              <h3 className="text-sm font-black text-white flex items-center gap-2">
                <Users size={15} className="text-indigo-400" />
                <span>Access Control Breakdown</span>
              </h3>
              <p className="text-[11px] text-white/45 mt-0.5">
                Current role distribution enforced by server-side RBAC middleware.
              </p>
            </div>

            <div className="space-y-2.5 text-xs">
              {[
                { label: "Administrators", count: roleBreakdown.admins, note: "Full system & policy control" },
                { label: "Teachers", count: roleBreakdown.teachers, note: "Assigned course workspaces only" },
                { label: "Students", count: roleBreakdown.students, note: "Enrolled courses & private tickets" },
                { label: "General Users", count: roleBreakdown.users, note: "Standard portal access" }
              ].map((row) => (
                <div
                  key={row.label}
                  className="p-3 rounded-xl bg-white/[0.02] border border-white/[0.05] flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="font-bold text-white">{row.label}</p>
                    <p className="text-[10px] text-white/45 truncate">{row.note}</p>
                  </div>
                  <span className="px-2.5 py-1 rounded-lg bg-indigo-500/10 border border-indigo-500/20 text-indigo-300 font-mono font-bold tabular-nums shrink-0">
                    {row.count}
                  </span>
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-3xl bg-[#08080c] border border-white/[0.06] p-6 space-y-4">
            <div className="border-b border-white/[0.06] pb-3.5">
              <h3 className="text-sm font-black text-white flex items-center gap-2">
                <Activity size={15} className="text-indigo-400" />
                <span>Recent Sign-In Audit</span>
              </h3>
              <p className="text-[11px] text-white/45 mt-0.5">
                Latest recorded authentication events from the database.
              </p>
            </div>

            {isLoading ? (
              <div className="py-6 text-center text-xs text-white/45 font-mono">
                Loading audit records...
              </div>
            ) : recentEvents.length === 0 ? (
              <div className="p-5 rounded-2xl border border-dashed border-white/10 bg-white/[0.01] text-center text-xs text-white/45">
                No login audit records available yet.
              </div>
            ) : (
              <div className="space-y-2 max-h-64 overflow-y-auto scrollbar-thin pr-1">
                {recentEvents.map((ev: any, idx: number) => {
                  const isFailed = String(ev.status || "").toLowerCase() === "failed";
                  return (
                    <div
                      key={ev.id || idx}
                      className="p-3 rounded-xl bg-white/[0.02] border border-white/[0.05] space-y-1 text-[11px]"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`px-2 py-0.5 rounded-md font-mono text-[9px] font-bold uppercase ${
                            isFailed
                              ? "bg-rose-500/15 text-rose-400 border border-rose-500/25"
                              : "bg-emerald-500/15 text-emerald-400 border border-emerald-500/25"
                          }`}
                        >
                          {ev.status || "Success"}
                        </span>
                        <span className="text-[10px] font-mono text-white/40">
                          {ev.created_at ? new Date(ev.created_at).toLocaleString() : ""}
                        </span>
                      </div>
                      <p className="text-white/75 truncate">{ev.user_agent || "Web Session"}</p>
                      {ev.ip_address && (
                        <p className="text-[10px] font-mono text-white/40">{ev.ip_address}</p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
