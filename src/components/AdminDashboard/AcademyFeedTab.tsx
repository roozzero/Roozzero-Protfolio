import React, { useState, useEffect, useCallback, useRef } from "react";
import { motion, AnimatePresence } from "motion/react";
import {
  Bell,
  Megaphone,
  Activity,
  Plus,
  Trash2,
  RotateCcw,
  Send,
  X,
  Clock,
  Check,
  CheckCheck,
  Search,
  AlertCircle,
  BookOpen,
  Users,
  Ticket,
  Shield,
  Inbox
} from "lucide-react";
import { adminApi } from "../../lib/api";
import DeleteConfirmModal from "../common/DeleteConfirmModal";
import { createSafeBackdropProps, useGlobalModalEscape } from "../common/modalDismiss";

interface AcademyFeedTabProps {
  courses: any[];
  initialSubTab?: string;
  onUnreadCountChange?: (count: number) => void;
  showCustomToast: (msg: string, type?: "success" | "info" | "warning") => void;
}

type FeedSubTab = "active" | "unread" | "deleted" | "announcements" | "events";

export default function AcademyFeedTab({
  courses,
  initialSubTab,
  onUnreadCountChange,
  showCustomToast
}: AcademyFeedTabProps) {
  const resolveInitialTab = (sub?: string): FeedSubTab => {
    if (sub === "announcements") return "announcements";
    if (sub === "events" || sub === "logs") return "events";
    if (sub === "unread") return "unread";
    if (sub === "deleted") return "deleted";
    return "active";
  };

  const [activeSubTab, setActiveSubTab] = useState<FeedSubTab>(resolveInitialTab(initialSubTab));

  // Admin Notifications State (Active / Unread / Deleted)
  const [notifications, setNotifications] = useState<any[]>([]);
  const [notifCounts, setNotifCounts] = useState({ active: 0, unread: 0, deleted: 0 });
  const [isLoadingNotifications, setIsLoadingNotifications] = useState(true);
  const [notifError, setNotifError] = useState<string | null>(null);
  const [notifSearch, setNotifSearch] = useState("");
  const [busyNotifId, setBusyNotifId] = useState<string | null>(null);
  const [isMarkingAllRead, setIsMarkingAllRead] = useState(false);

  // Announcements & Live Events State
  const [announcements, setAnnouncements] = useState<any[]>([]);
  const [activityLogs, setActivityLogs] = useState<any[]>([]);
  const [isLoadingExtras, setIsLoadingExtras] = useState(false);

  // Announcement creation modal
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [newCourseId, setNewCourseId] = useState("all");
  const [newAudience, setNewAudience] = useState<"Everyone" | "Students" | "Teachers">("Everyone");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const createFeedBackdropRef = useRef(false);
  useGlobalModalEscape(isCreateModalOpen, () => setIsCreateModalOpen(false), isSubmitting);

  // Activity Log Category Filter
  const [logCategory, setLogCategory] = useState("all");

  // Delete confirmation modal (supports both notification soft-delete and announcement delete)
  const [deleteTarget, setDeleteTarget] = useState<{
    kind: "notification" | "announcement";
    id: string;
    title: string;
  } | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  useEffect(() => {
    if (initialSubTab) {
      setActiveSubTab(resolveInitialTab(initialSubTab));
    }
  }, [initialSubTab]);

  const onUnreadCountChangeRef = useRef(onUnreadCountChange);
  useEffect(() => {
    onUnreadCountChangeRef.current = onUnreadCountChange;
  }, [onUnreadCountChange]);

  const loadNotifications = useCallback(
    async (filter: "all" | "unread" | "deleted") => {
      setIsLoadingNotifications(true);
      setNotifError(null);
      try {
        const res = await adminApi.getNotifications(filter);
        if (res.success && Array.isArray(res.data)) {
          setNotifications(res.data);
          if (res.counts) {
            setNotifCounts(res.counts);
            onUnreadCountChangeRef.current?.(res.counts.unread);
          } else if (typeof res.unreadCount === "number") {
            onUnreadCountChangeRef.current?.(res.unreadCount);
          }
        } else {
          setNotifError("Failed to load notifications from server.");
        }
      } catch (err: any) {
        setNotifError(err?.message || "Failed to load notifications.");
      } finally {
        setIsLoadingNotifications(false);
      }
    },
    []
  );

  const loadAnnouncementsAndLogs = useCallback(async () => {
    setIsLoadingExtras(true);
    try {
      const [annsRes, logsRes] = await Promise.all([
        adminApi.getAnnouncements().catch(() => ({ success: false, data: [] })),
        adminApi.getActivityLogs().catch(() => ({ success: false, data: [] }))
      ]);
      if (annsRes.success && Array.isArray(annsRes.data)) {
        setAnnouncements(annsRes.data);
      }
      if (logsRes.success && Array.isArray(logsRes.data)) {
        setActivityLogs(logsRes.data);
      }
    } catch {
      // keep existing state
    } finally {
      setIsLoadingExtras(false);
    }
  }, []);

  useEffect(() => {
    loadAnnouncementsAndLogs();
  }, [loadAnnouncementsAndLogs]);

  useEffect(() => {
    if (activeSubTab === "active") {
      loadNotifications("all");
    } else if (activeSubTab === "unread") {
      loadNotifications("unread");
    } else if (activeSubTab === "deleted") {
      loadNotifications("deleted");
    }
  }, [activeSubTab, loadNotifications]);

  const handleMarkNotificationRead = async (notifId: string) => {
    setBusyNotifId(notifId);
    try {
      const res = await adminApi.markNotificationRead(notifId);
      if (res.success) {
        if (activeSubTab === "unread") {
          setNotifications((prev) => prev.filter((n) => String(n.id) !== String(notifId)));
        } else {
          setNotifications((prev) =>
            prev.map((n) => (String(n.id) === String(notifId) ? { ...n, isRead: true } : n))
          );
        }
        if (res.counts) {
          setNotifCounts(res.counts);
          onUnreadCountChange?.(res.counts.unread);
        }
        showCustomToast("Notification marked as read.", "success");
      }
    } catch (err: any) {
      showCustomToast(err?.message || "Failed to mark notification as read.", "warning");
    } finally {
      setBusyNotifId(null);
    }
  };

  const handleMarkAllRead = async () => {
    setIsMarkingAllRead(true);
    try {
      const res = await adminApi.markAllNotificationsRead();
      if (res.success) {
        if (activeSubTab === "unread") {
          setNotifications([]);
        } else {
          setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
        }
        if (res.counts) {
          setNotifCounts(res.counts);
          onUnreadCountChange?.(res.counts.unread);
        }
        showCustomToast("All active notifications marked as read.", "success");
      }
    } catch (err: any) {
      showCustomToast(err?.message || "Failed to mark notifications as read.", "warning");
    } finally {
      setIsMarkingAllRead(false);
    }
  };

  const handleRestoreNotification = async (notifId: string) => {
    setBusyNotifId(notifId);
    try {
      const res = await adminApi.restoreNotification(notifId);
      if (res.success) {
        setNotifications((prev) => prev.filter((n) => String(n.id) !== String(notifId)));
        if (res.counts) {
          setNotifCounts(res.counts);
          onUnreadCountChange?.(res.counts.unread);
        }
        showCustomToast("Notification restored to Active Notifications.", "success");
      }
    } catch (err: any) {
      showCustomToast(err?.message || "Failed to restore notification.", "warning");
    } finally {
      setBusyNotifId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    try {
      if (deleteTarget.kind === "notification") {
        const res = await adminApi.deleteNotification(deleteTarget.id);
        if (res.success) {
          setNotifications((prev) => prev.filter((n) => String(n.id) !== String(deleteTarget.id)));
          if (res.counts) {
            setNotifCounts(res.counts);
            onUnreadCountChange?.(res.counts.unread);
          }
          showCustomToast("Notification moved to Deleted Notifications.", "info");
          setDeleteTarget(null);
        }
      } else {
        const res = await adminApi.deleteAnnouncement(deleteTarget.id);
        if (res.success) {
          setAnnouncements((prev) => prev.filter((a) => String(a.id) !== String(deleteTarget.id)));
          showCustomToast("Announcement deleted successfully.", "info");
          setDeleteTarget(null);
        }
      }
    } catch (err: any) {
      showCustomToast(err?.message || "Delete failed. Please try again.", "warning");
    } finally {
      setIsDeleting(false);
    }
  };

  const handleCreateAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || !newDesc.trim()) {
      showCustomToast("Please enter both a title and announcement message.", "warning");
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await adminApi.createAnnouncement({
        title: newTitle.trim(),
        description: newDesc.trim(),
        courseId: newCourseId === "all" ? "all" : newCourseId,
        audience: newAudience,
        status: "Published"
      });

      if (res.success) {
        showCustomToast("Announcement published and dispatched successfully.", "success");
        setNewTitle("");
        setNewDesc("");
        setNewCourseId("all");
        setIsCreateModalOpen(false);
        loadAnnouncementsAndLogs();
      } else {
        showCustomToast("Failed to publish announcement.", "warning");
      }
    } catch (err: any) {
      showCustomToast(err?.message || "Error creating announcement.", "warning");
    } finally {
      setIsSubmitting(false);
    }
  };

  const getNotificationIcon = (type: string) => {
    const t = String(type || "").toLowerCase();
    if (t.includes("ticket") || t.includes("support")) return Ticket;
    if (t.includes("announcement")) return Megaphone;
    if (t.includes("course") || t.includes("syllabus")) return BookOpen;
    if (t.includes("enroll") || t.includes("user")) return Users;
    if (t.includes("security") || t.includes("auth")) return Shield;
    return Bell;
  };

  const getLogIconStyle = (action: string) => {
    const act = (action || "").toLowerCase();
    if (act.includes("register") || act.includes("create")) return { color: "text-emerald-400", bg: "bg-emerald-500/10", border: "border-emerald-500/20" };
    if (act.includes("delete") || act.includes("reject") || act.includes("suspend")) return { color: "text-rose-400", bg: "bg-rose-500/10", border: "border-rose-500/20" };
    if (act.includes("approve") || act.includes("verify")) return { color: "text-indigo-400", bg: "bg-indigo-500/10", border: "border-indigo-500/20" };
    if (act.includes("login") || act.includes("password")) return { color: "text-amber-400", bg: "bg-amber-500/10", border: "border-amber-500/20" };
    return { color: "text-sky-400", bg: "bg-sky-500/10", border: "border-sky-500/20" };
  };

  const filteredNotifications = notifications.filter((n) => {
    const q = notifSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      String(n.title || "").toLowerCase().includes(q) ||
      String(n.message || "").toLowerCase().includes(q) ||
      String(n.type || "").toLowerCase().includes(q)
    );
  });

  const filteredLogs = activityLogs.filter((log) => {
    if (logCategory === "all") return true;
    const act = (log.action || "").toLowerCase();
    if (logCategory === "auth") return act.includes("login") || act.includes("register") || act.includes("password");
    if (logCategory === "course") return act.includes("course") || act.includes("enroll") || act.includes("exam");
    if (logCategory === "admin") return act.includes("approve") || act.includes("delete") || act.includes("update");
    return true;
  });

  const isNotificationView = activeSubTab === "active" || activeSubTab === "unread" || activeSubTab === "deleted";

  return (
    <div className="space-y-6 animate-fade-in pb-10 w-full font-sans text-left" dir="ltr">
      {/* Header Row (No Refresh Button) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-white/[0.06]">
        <div className="space-y-1">
          <span className="text-[10px] text-indigo-400 font-bold uppercase tracking-wider block font-mono">
            Academy Communications &amp; Alerts
          </span>
          <h2 className="font-sans text-xl sm:text-2xl font-black text-white tracking-tight flex items-center gap-2.5">
            <Bell className="text-indigo-400" size={22} />
            <span>Notifications Center</span>
          </h2>
          <p className="text-xs text-white/45 leading-relaxed">
            Review system notifications, manage deleted items with restore support, publish announcements, and inspect activity logs.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {isNotificationView && activeSubTab !== "deleted" && notifCounts.unread > 0 && (
            <button
              type="button"
              disabled={isMarkingAllRead}
              onClick={handleMarkAllRead}
              className="px-3.5 py-2.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 text-white/85 hover:text-white text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <CheckCheck size={14} className="text-emerald-400" />
              <span>{isMarkingAllRead ? "Updating..." : "Mark All as Read"}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setIsCreateModalOpen(true)}
            className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition-all shadow-lg shadow-indigo-600/20 flex items-center gap-1.5 cursor-pointer"
          >
            <Plus size={14} />
            <span>New Announcement</span>
          </button>
        </div>
      </div>

      {/* Horizontal Underline Filter & Section Tabs */}
      <div className="flex border-b border-white/[0.06] gap-5 text-xs overflow-x-auto scrollbar-none">
        {[
          { id: "active" as const, label: "All Notifications", count: notifCounts.active, icon: Bell },
          { id: "unread" as const, label: "Unread", count: notifCounts.unread, icon: Inbox },
          { id: "deleted" as const, label: "Deleted Notifications", count: notifCounts.deleted, icon: Trash2 },
          { id: "announcements" as const, label: "Announcements", count: announcements.length, icon: Megaphone },
          { id: "events" as const, label: "Live Events & Logs", count: activityLogs.length, icon: Activity }
        ].map((tab) => {
          const isActive = activeSubTab === tab.id;
          const IconComp = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveSubTab(tab.id)}
              className={`pb-3 font-bold tracking-wide transition-all relative flex items-center gap-2 whitespace-nowrap cursor-pointer shrink-0 ${
                isActive ? "text-indigo-400" : "text-white/45 hover:text-white"
              }`}
            >
              <IconComp size={14} />
              <span>{tab.label}</span>
              <span
                className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono font-bold ${
                  isActive
                    ? "bg-indigo-500/20 text-indigo-300"
                    : tab.id === "unread" && tab.count > 0
                      ? "bg-emerald-500/15 text-emerald-300"
                      : "bg-white/[0.05] text-white/45"
                }`}
              >
                {tab.count}
              </span>
              {isActive && <div className="absolute bottom-0 left-0 right-0 h-[2px] bg-indigo-400" />}
            </button>
          );
        })}
      </div>

      {/* NOTIFICATION VIEWS: ALL ACTIVE / UNREAD / DELETED */}
      {isNotificationView && (
        <div className="space-y-4">
          {/* Search Bar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#08080c] border border-white/[0.06] rounded-2xl p-3.5">
            <div className="relative flex-1">
              <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-white/35 pointer-events-none" />
              <input
                type="text"
                dir="auto"
                value={notifSearch}
                onChange={(e) => setNotifSearch(e.target.value)}
                placeholder={
                  activeSubTab === "deleted"
                    ? "Search deleted notifications by title, message, or category..."
                    : "Search notifications by title, message, or category..."
                }
                className="w-full bg-white/[0.03] border border-white/10 rounded-xl pl-10 pr-9 py-2 text-xs text-white placeholder-white/30 focus:outline-none focus:border-indigo-500/50 transition-colors"
              />
              {notifSearch && (
                <button
                  type="button"
                  onClick={() => setNotifSearch("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-lg text-white/40 hover:text-white cursor-pointer"
                >
                  <X size={13} />
                </button>
              )}
            </div>

            <div className="flex items-center gap-3 text-[11px] font-mono text-white/45 shrink-0 px-1">
              <span>
                Active: <strong className="text-white">{notifCounts.active}</strong>
              </span>
              <span>&bull;</span>
              <span>
                Unread: <strong className="text-emerald-400">{notifCounts.unread}</strong>
              </span>
              <span>&bull;</span>
              <span>
                Deleted: <strong className="text-rose-300">{notifCounts.deleted}</strong>
              </span>
            </div>
          </div>

          {notifError && (
            <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/25 text-rose-300 text-xs flex items-center gap-2.5">
              <AlertCircle size={15} className="shrink-0" />
              <span>{notifError}</span>
            </div>
          )}

          {isLoadingNotifications ? (
            <div className="p-12 text-center rounded-3xl bg-[#08080c] border border-white/[0.06] text-xs font-mono text-white/45">
              Loading notifications...
            </div>
          ) : filteredNotifications.length === 0 ? (
            <div className="p-14 text-center rounded-3xl bg-[#08080c] border border-dashed border-white/10 space-y-2.5">
              <div className="h-11 w-11 rounded-2xl bg-white/[0.03] border border-white/[0.06] flex items-center justify-center mx-auto text-white/25">
                {activeSubTab === "deleted" ? <Trash2 size={20} /> : <Bell size={20} />}
              </div>
              <p className="text-sm font-bold text-white/75">
                {activeSubTab === "deleted"
                  ? "No Deleted Notifications"
                  : activeSubTab === "unread"
                    ? "All Caught Up"
                    : "No Active Notifications"}
              </p>
              <p className="text-xs text-white/40 max-w-md mx-auto">
                {notifSearch.trim()
                  ? "No notifications match your current search query."
                  : activeSubTab === "deleted"
                    ? "Deleted notifications appear here so you can inspect or restore them anytime."
                    : activeSubTab === "unread"
                      ? "You have no unread administrative notifications."
                      : "New support tickets, course proposals, and system alerts will appear here automatically."}
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredNotifications.map((notif) => {
                const NotifIcon = getNotificationIcon(notif.type);
                const isBusy = busyNotifId === String(notif.id);
                const isDeletedView = activeSubTab === "deleted";

                return (
                  <div
                    key={notif.id}
                    className={`p-5 rounded-2xl border transition-all flex flex-col sm:flex-row sm:items-start justify-between gap-4 ${
                      isDeletedView
                        ? "bg-[#08080c] border-rose-500/15 hover:border-rose-500/30"
                        : !notif.isRead
                          ? "bg-indigo-500/[0.05] border-indigo-500/25 hover:border-indigo-500/40"
                          : "bg-[#08080c] border-white/[0.06] hover:border-white/15"
                    }`}
                  >
                    <div className="flex items-start gap-3.5 min-w-0 flex-1">
                      <div
                        className={`h-10 w-10 rounded-xl border flex items-center justify-center shrink-0 mt-0.5 ${
                          isDeletedView
                            ? "bg-rose-500/10 border-rose-500/25 text-rose-300"
                            : !notif.isRead
                              ? "bg-indigo-500/15 border-indigo-500/30 text-indigo-300"
                              : "bg-white/[0.03] border-white/10 text-white/50"
                        }`}
                      >
                        <NotifIcon size={16} />
                      </div>

                      <div className="space-y-1.5 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold uppercase bg-white/[0.05] text-white/65 border border-white/[0.08]">
                            {notif.type || "System"}
                          </span>
                          {!isDeletedView && !notif.isRead && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                              Unread
                            </span>
                          )}
                          {isDeletedView && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-white/[0.04] text-white/55 border border-white/10">
                              Originally {notif.isRead ? "Read" : "Unread"}
                            </span>
                          )}
                          <span className="text-[10px] font-mono text-white/35 flex items-center gap-1">
                            <Clock size={10} />
                            {notif.createdAt ? new Date(notif.createdAt).toLocaleString() : "Recent"}
                          </span>
                        </div>

                        <h4 dir="auto" className="text-sm font-bold text-white leading-snug">
                          {notif.title}
                        </h4>
                        <p dir="auto" className="text-xs text-white/65 leading-relaxed whitespace-pre-wrap">
                          {notif.message}
                        </p>

                        {isDeletedView && notif.deletedAt && (
                          <p className="text-[11px] font-mono text-rose-300/80 pt-1">
                            Deleted on {new Date(notif.deletedAt).toLocaleString()}
                            {notif.deletedByName ? ` by ${notif.deletedByName}` : ""}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Action Controls */}
                    <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                      {isDeletedView ? (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleRestoreNotification(String(notif.id))}
                          className="px-3.5 py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-300 text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-50"
                        >
                          <RotateCcw size={13} />
                          <span>{isBusy ? "Restoring..." : "Restore"}</span>
                        </button>
                      ) : (
                        <>
                          {!notif.isRead && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleMarkNotificationRead(String(notif.id))}
                              className="px-3 py-2 rounded-xl bg-white/[0.04] hover:bg-indigo-500/20 border border-white/10 hover:border-indigo-500/35 text-white/80 hover:text-indigo-200 text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-50"
                              title="Mark as Read"
                            >
                              <Check size={13} />
                              <span>Mark Read</span>
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              setDeleteTarget({
                                kind: "notification",
                                id: String(notif.id),
                                title: notif.title || "Notification"
                              })
                            }
                            className="px-3 py-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/25 text-rose-300 text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-50"
                            title="Move to Deleted Notifications"
                          >
                            <Trash2 size={13} />
                            <span>Delete</span>
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ANNOUNCEMENTS TAB */}
      {activeSubTab === "announcements" && (
        <div className="space-y-4">
          {isLoadingExtras && announcements.length === 0 ? (
            <div className="p-12 text-center rounded-3xl bg-[#08080c] border border-white/[0.06] text-xs font-mono text-white/45">
              Loading announcements...
            </div>
          ) : announcements.length === 0 ? (
            <div className="p-14 text-center rounded-3xl bg-[#08080c] border border-dashed border-white/10 space-y-3">
              <Megaphone size={24} className="mx-auto text-white/25" />
              <p className="text-sm font-bold text-white/75">No Broadcast Announcements Yet</p>
              <p className="text-xs text-white/40 max-w-sm mx-auto">
                Broadcast notices directly to students, instructors, or specific courses.
              </p>
              <button
                type="button"
                onClick={() => setIsCreateModalOpen(true)}
                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus size={13} />
                <span>Create Announcement</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {announcements.map((ann) => (
                <div
                  key={ann.id}
                  className="bg-[#08080c] border border-white/[0.06] hover:border-indigo-500/25 rounded-2xl p-5 space-y-3 transition-all flex flex-col justify-between"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-indigo-500/15 text-indigo-300 border border-indigo-500/25">
                            {ann.audience || "Everyone"}
                          </span>
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-mono bg-white/[0.04] text-white/60 border border-white/[0.08] truncate max-w-[180px]">
                            {ann.courseTitle || "All Courses"}
                          </span>
                        </div>
                        <h4 dir="auto" className="text-sm font-bold text-white leading-snug">
                          {ann.title}
                        </h4>
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          setDeleteTarget({
                            kind: "announcement",
                            id: String(ann.id),
                            title: ann.title || "Announcement"
                          })
                        }
                        className="p-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 transition-colors cursor-pointer shrink-0"
                        title="Delete Announcement"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                    <p dir="auto" className="text-xs text-white/65 leading-relaxed whitespace-pre-wrap">
                      {ann.description}
                    </p>
                  </div>

                  <div className="pt-3 border-t border-white/[0.05] flex items-center justify-between text-[10px] font-mono text-white/40">
                    <span className="flex items-center gap-1">
                      <Clock size={10} />
                      {ann.publishedAt ? new Date(ann.publishedAt).toLocaleString() : "Published"}
                    </span>
                    <span className="text-emerald-400 font-bold uppercase">{ann.status || "Published"}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* LIVE EVENTS & ACTIVITY LOGS TAB */}
      {activeSubTab === "events" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            {[
              { id: "all", label: "All Events" },
              { id: "auth", label: "Authentication" },
              { id: "course", label: "Courses & Enrollments" },
              { id: "admin", label: "Administrative Actions" }
            ].map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setLogCategory(cat.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                  logCategory === cat.id
                    ? "bg-indigo-600/20 text-indigo-300 border-indigo-500/40"
                    : "bg-white/[0.02] text-white/55 border-white/[0.06] hover:text-white"
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>

          {filteredLogs.length === 0 ? (
            <div className="p-12 text-center rounded-3xl bg-[#08080c] border border-dashed border-white/10 text-xs text-white/45">
              No activity log entries match the selected filter.
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredLogs.slice(0, 60).map((log, idx) => {
                const st = getLogIconStyle(log.action || "");
                return (
                  <div
                    key={log.id || idx}
                    className="p-4 rounded-2xl bg-[#08080c] border border-white/[0.06] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className={`h-9 w-9 rounded-xl border flex items-center justify-center shrink-0 ${st.bg} ${st.border} ${st.color}`}>
                        <Activity size={14} />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-white truncate">{log.action || "System Event"}</p>
                        <p className="text-[11px] font-mono text-white/45 truncate">
                          {log.user_name || "Administrator"}
                          {log.details ? ` • ${typeof log.details === "string" ? log.details : ""}` : ""}
                        </p>
                      </div>
                    </div>
                    <span className="text-[10px] font-mono text-white/40 shrink-0">
                      {log.created_at ? new Date(log.created_at).toLocaleString() : ""}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* CREATE ANNOUNCEMENT MODAL */}
      <AnimatePresence>
        {isCreateModalOpen && (
          <div
            className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4"
            {...createSafeBackdropProps(() => setIsCreateModalOpen(false), createFeedBackdropRef, isSubmitting)}
          >
            <motion.div
              onClick={(e) => e.stopPropagation()}
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              className="bg-[#0c0d14] border border-white/10 rounded-3xl w-full max-w-lg p-6 space-y-5 shadow-2xl"
            >
              <div className="flex items-center justify-between border-b border-white/[0.06] pb-4">
                <div className="flex items-center gap-2.5">
                  <div className="h-9 w-9 rounded-xl bg-indigo-500/15 border border-indigo-500/30 text-indigo-300 flex items-center justify-center">
                    <Megaphone size={16} />
                  </div>
                  <div>
                    <h3 className="text-sm font-black text-white">Broadcast Announcement</h3>
                    <p className="text-[11px] text-white/45">Deliver official notices to learners and instructors</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsCreateModalOpen(false)}
                  className="p-2 rounded-xl text-white/40 hover:text-white hover:bg-white/[0.06] cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>

              <form onSubmit={handleCreateAnnouncement} className="space-y-4 text-xs">
                <div className="space-y-1.5">
                  <label className="text-[10px] font-mono font-bold uppercase text-white/50 block">Announcement Title *</label>
                  <input
                    type="text"
                    dir="auto"
                    required
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    placeholder="e.g. Updated Schedule for Spring Cohort"
                    className="w-full bg-white/[0.03] border border-white/10 rounded-xl px-3.5 py-2.5 text-white placeholder-white/30 focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-mono font-bold uppercase text-white/50 block">Target Audience</label>
                    <select
                      value={newAudience}
                      onChange={(e) => setNewAudience(e.target.value as any)}
                      className="w-full bg-[#11121b] border border-white/10 rounded-xl px-3 py-2.5 text-white focus:outline-none focus:border-indigo-500"
                    >
                      <option value="Everyone">Everyone</option>
                      <option value="Students">Students Only</option>
                      <option value="Teachers">Instructors Only</option>
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-[10px] font-mono font-bold uppercase text-white/50 block">Course Scope</label>
                    <select
                      value={newCourseId}
                      onChange={(e) => setNewCourseId(e.target.value)}
                      className="w-full bg-[#11121b] border border-white/10 rounded-xl px-3 py-2.5 text-white focus:outline-none focus:border-indigo-500"
                    >
                      <option value="all">All Courses (Academy-Wide)</option>
                      {courses.map((c: any) => (
                        <option key={c.id} value={c.id}>
                          {c.title || c.courseName}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-[10px] font-mono font-bold uppercase text-white/50 block">Message Body *</label>
                  <textarea
                    rows={4}
                    dir="auto"
                    required
                    value={newDesc}
                    onChange={(e) => setNewDesc(e.target.value)}
                    placeholder="Write the full announcement details..."
                    className="w-full bg-white/[0.03] border border-white/10 rounded-xl px-3.5 py-2.5 text-white placeholder-white/30 focus:outline-none focus:border-indigo-500 resize-none"
                  />
                </div>

                <div className="flex justify-end gap-2.5 pt-2 border-t border-white/[0.06]">
                  <button
                    type="button"
                    onClick={() => setIsCreateModalOpen(false)}
                    className="px-4 py-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] text-white/75 text-xs font-bold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Send size={13} />
                    <span>{isSubmitting ? "Publishing..." : "Publish Announcement"}</span>
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* SOFT-DELETE / ANNOUNCEMENT DELETE CONFIRMATION MODAL */}
      <DeleteConfirmModal
        isOpen={Boolean(deleteTarget)}
        title={deleteTarget?.kind === "notification" ? "Delete Notification" : "Delete Announcement"}
        itemName={deleteTarget?.title || ""}
        message={
          deleteTarget?.kind === "notification"
            ? "This notification will be removed from Active Notifications and moved to Deleted Notifications. You can restore it anytime."
            : "This announcement will be permanently deleted from the academy database."
        }
        confirmLabel={deleteTarget?.kind === "notification" ? "Move to Deleted" : "Delete Announcement"}
        isDeleting={isDeleting}
        onClose={() => {
          if (!isDeleting) setDeleteTarget(null);
        }}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
