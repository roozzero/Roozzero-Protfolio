import React, { useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import {
  BookOpen, Plus, Trash2, Edit3, Check, X, Clock, Layers,
  ListOrdered, ChevronDown, ChevronRight, Save, AlertCircle, CheckCircle2
} from "lucide-react";
import { adminApi, teacherApi } from "../../lib/api";
import { useModalDismiss, UnsavedChangesDialog } from "./modalDismiss";

export interface SyllabusItem {
  id: string;
  moduleNumber?: number;
  title: string;
  duration?: string;
  description?: string;
  lessonsCount?: number;
  topics?: string[];
}

export interface SyllabusSaveMeta {
  pendingApproval?: boolean;
  pendingRevision?: any;
  message?: string;
}

interface CourseSyllabusModalProps {
  isOpen: boolean;
  courseId: string;
  courseTitle: string;
  initialSyllabus?: SyllabusItem[];
  onSaveSyllabus: (updatedSyllabus: SyllabusItem[], meta?: SyllabusSaveMeta) => void;
  onClose: () => void;
  showCustomToast?: (msg: string, type?: "success" | "info" | "warning") => void;
  isTeacherMode?: boolean;
  requiresApprovalNotice?: boolean;
}

export default function CourseSyllabusModal({
  isOpen,
  courseId,
  courseTitle,
  initialSyllabus = [],
  onSaveSyllabus,
  onClose,
  showCustomToast,
  isTeacherMode = false,
  requiresApprovalNotice = false
}: CourseSyllabusModalProps) {
  const [syllabus, setSyllabus] = useState<SyllabusItem[]>(initialSyllabus || []);
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [expandedIndex, setExpandedIndex] = useState<number | null>(0);
  const [modalAlert, setModalAlert] = useState<{ type: "error" | "success" | "warning"; text: string } | null>(null);

  // Form state for adding/editing a module
  const [formState, setFormState] = useState<SyllabusItem>({
    id: "",
    title: "",
    duration: "4 hours",
    description: "",
    lessonsCount: 4,
    topics: []
  });
  const [newTopicText, setNewTopicText] = useState("");

  React.useEffect(() => {
    if (isOpen) {
      setSyllabus(initialSyllabus || []);
      setEditingIndex(null);
      setModalAlert(null);
      setFormState({
        id: "",
        title: "",
        duration: "4 hours",
        description: "",
        lessonsCount: 4,
        topics: []
      });
      setNewTopicText("");
    }
  }, [isOpen, initialSyllabus]);

  const handleStartAdd = () => {
    setModalAlert(null);
    setEditingIndex(-1); // -1 signifies new module
    setFormState({
      id: `mod-${Date.now()}`,
      title: "",
      duration: "4 hours",
      description: "",
      lessonsCount: 3,
      topics: []
    });
    setNewTopicText("");
  };

  const handleStartEdit = (index: number) => {
    setModalAlert(null);
    setEditingIndex(index);
    setFormState({ ...syllabus[index] });
    setNewTopicText("");
  };

  const handleAddTopic = () => {
    if (!newTopicText.trim()) return;
    setFormState((prev) => ({
      ...prev,
      topics: [...(prev.topics || []), newTopicText.trim()]
    }));
    setNewTopicText("");
  };

  const handleRemoveTopic = (tIdx: number) => {
    setFormState((prev) => ({
      ...prev,
      topics: (prev.topics || []).filter((_, idx) => idx !== tIdx)
    }));
  };

  const handleSaveModule = () => {
    if (!formState.title.trim()) {
      setModalAlert({ type: "error", text: "Module title is required before saving the module." });
      showCustomToast?.("Module title is required", "warning");
      return;
    }

    const mergedTopics = newTopicText.trim()
      ? [...(formState.topics || []), newTopicText.trim()]
      : (formState.topics || []);

    const moduleToSave: SyllabusItem = {
      ...formState,
      id: formState.id || `mod-${Date.now()}`,
      title: formState.title.trim(),
      topics: mergedTopics
    };

    if (editingIndex === -1) {
      setSyllabus((prev) => [...prev, moduleToSave]);
    } else if (editingIndex !== null && editingIndex >= 0) {
      setSyllabus((prev) => prev.map((item, idx) => (idx === editingIndex ? moduleToSave : item)));
    }

    setNewTopicText("");
    setEditingIndex(null);
    setModalAlert({ type: "success", text: `Module "${moduleToSave.title}" added to syllabus list. Click "Save Syllabus" below to commit changes.` });
  };

  const handleDeleteModule = (index: number) => {
    setSyllabus((prev) => prev.filter((_, idx) => idx !== index));
    if (editingIndex === index) {
      setEditingIndex(null);
    }
  };

  const handleSaveAllToDatabase = async () => {
    setModalAlert(null);

    // Auto-commit any in-progress module form if the user typed a title and clicked Save Syllabus directly
    let finalSyllabus = [...syllabus];
    if (editingIndex !== null) {
      if (formState.title.trim()) {
        const mergedTopics = newTopicText.trim()
          ? [...(formState.topics || []), newTopicText.trim()]
          : (formState.topics || []);
        const pendingMod: SyllabusItem = {
          ...formState,
          id: formState.id || `mod-${Date.now()}`,
          title: formState.title.trim(),
          topics: mergedTopics
        };
        if (editingIndex === -1) {
          finalSyllabus.push(pendingMod);
        } else if (editingIndex >= 0) {
          finalSyllabus = finalSyllabus.map((item, idx) => (idx === editingIndex ? pendingMod : item));
        }
        setSyllabus(finalSyllabus);
        setEditingIndex(null);
        setNewTopicText("");
      } else if (finalSyllabus.length === 0) {
        setModalAlert({ type: "error", text: "Please enter a Module Title and add at least one module before saving." });
        return;
      }
    }

    if (finalSyllabus.length === 0) {
      setModalAlert({ type: "error", text: "Please add at least one syllabus module before saving." });
      showCustomToast?.("Please add at least one syllabus module", "warning");
      return;
    }

    // If this is an unsaved draft/proposal course, save locally to parent form state
    if (!courseId || courseId === "proposal" || courseId === "draft" || courseId === "new") {
      onSaveSyllabus(finalSyllabus);
      showCustomToast?.(`Syllabus (${finalSyllabus.length} modules) attached to course form`, "success");
      onClose();
      return;
    }

    setIsSaving(true);
    try {
      let res: any;
      if (isTeacherMode) {
        res = await teacherApi.updateCourseSyllabus(courseId, finalSyllabus);
      } else {
        try {
          res = await adminApi.updateCourseSyllabus(courseId, finalSyllabus);
        } catch (adminErr: any) {
          if (adminErr?.status === 403) {
            res = await teacherApi.updateCourseSyllabus(courseId, finalSyllabus);
          } else {
            throw adminErr;
          }
        }
      }

      if (res && res.success) {
        if (res.pendingApproval) {
          onSaveSyllabus(Array.isArray(res.data) ? res.data : initialSyllabus, {
            pendingApproval: true,
            pendingRevision: res.pendingRevision,
            message: res.message
          });
          showCustomToast?.(
            res.message || "Syllabus changes submitted for administrator approval. The live syllabus remains unchanged until approved.",
            "info"
          );
        } else {
          onSaveSyllabus(Array.isArray(res.data) ? res.data : finalSyllabus, {
            pendingApproval: false,
            message: res.message
          });
          window.dispatchEvent(new CustomEvent("courses_updated"));
          showCustomToast?.(res.message || "Syllabus synchronized to database successfully", "success");
        }
        onClose();
      } else {
        setModalAlert({ type: "error", text: res?.error?.message || "Failed to synchronize syllabus with database." });
        showCustomToast?.("Failed to synchronize syllabus", "warning");
      }
    } catch (err: any) {
      console.error("Failed to save syllabus to database:", err);
      setModalAlert({ type: "error", text: err?.message || "Database error while saving syllabus." });
      showCustomToast?.(err?.message || "Failed to save syllabus to database", "warning");
    } finally {
      setIsSaving(false);
    }
  };

  const isSyllabusDirty =
    JSON.stringify(syllabus) !== JSON.stringify(initialSyllabus || []);
  const {
    backdropProps,
    dialogProps,
    requestClose,
    showDiscardConfirm,
    confirmDiscard,
    cancelDiscard,
  } = useModalDismiss({
    isOpen,
    onClose,
    isDirty: isSyllabusDirty && !isSaving,
    disabled: isSaving,
  });

  if (!isOpen) return null;

  return (
    <>
    <AnimatePresence>
      <div
        {...backdropProps}
        className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md"
      >
        <motion.div
          {...dialogProps}
          initial={{ opacity: 0, scale: 0.95, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 10 }}
          className="w-full max-w-3xl max-h-[90vh] bg-[#0c0c11] border border-white/10 rounded-2xl shadow-2xl flex flex-col text-white text-left overflow-hidden"
        >
          {/* Header */}
          <div className="p-5 border-b border-white/10 flex items-center justify-between bg-white/[0.02]">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-indigo-500/10 border border-indigo-500/20 text-indigo-400">
                <Layers size={18} />
              </div>
              <div>
                <h3 className="text-base font-bold text-white tracking-tight">Course Syllabus & Modules</h3>
                <p className="text-xs text-zinc-400 font-mono">
                  {courseTitle} &bull; {syllabus.length} Modules Defined
                </p>
              </div>
            </div>
            <button
              onClick={requestClose}
              className="p-1.5 rounded-lg text-white/40 hover:text-white hover:bg-white/5 transition-colors cursor-pointer"
            >
              <X size={18} />
            </button>
          </div>

          {/* Body */}
          <div className="p-5 overflow-y-auto space-y-4 flex-1">
            {modalAlert && (
              <div
                className={`p-3.5 rounded-xl border text-xs flex items-center justify-between gap-3 ${
                  modalAlert.type === "error"
                    ? "bg-red-500/10 border-red-500/30 text-red-300"
                    : modalAlert.type === "warning"
                    ? "bg-amber-500/10 border-amber-500/30 text-amber-300"
                    : "bg-emerald-500/10 border-emerald-500/30 text-emerald-300"
                }`}
              >
                <div className="flex items-center gap-2">
                  {modalAlert.type === "success" ? <CheckCircle2 size={15} className="shrink-0" /> : <AlertCircle size={15} className="shrink-0" />}
                  <span>{modalAlert.text}</span>
                </div>
                <button type="button" onClick={() => setModalAlert(null)} className="text-white/50 hover:text-white">
                  <X size={14} />
                </button>
              </div>
            )}

            {requiresApprovalNotice && (
              <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/25 text-amber-200 text-xs flex items-start gap-2.5">
                <AlertCircle size={15} className="shrink-0 mt-0.5 text-amber-400" />
                <span>
                  This course is already approved. Any syllabus changes you submit will be saved as a <strong>Pending Revision</strong> for administrator review — the currently approved syllabus will stay live until approved.
                </span>
              </div>
            )}

            {/* Top Bar: Add Module button */}
            {editingIndex === null && (
              <div className="flex justify-between items-center">
                <span className="text-xs text-zinc-400">
                  Manage chapters, lecture topics, and durations for this course curriculum.
                </span>
                <button
                  type="button"
                  onClick={handleStartAdd}
                  className="px-3 py-1.5 rounded-xl text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-500 transition-all flex items-center gap-1.5 cursor-pointer shadow-lg shadow-indigo-600/20"
                >
                  <Plus size={14} />
                  <span>Add Module</span>
                </button>
              </div>
            )}

            {/* Inline Module Form (when adding or editing) */}
            {editingIndex !== null && (
              <div className="p-4 rounded-2xl bg-white/[0.03] border border-indigo-500/30 space-y-3">
                <div className="flex items-center justify-between border-b border-white/10 pb-2">
                  <h4 className="text-xs font-bold text-indigo-400">
                    {editingIndex === -1 ? "Add New Curriculum Module" : `Edit Module: ${formState.title || "Untitled"}`}
                  </h4>
                  <button
                    type="button"
                    onClick={() => setEditingIndex(null)}
                    className="text-xs text-zinc-400 hover:text-white"
                  >
                    Cancel
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-[11px] font-mono text-zinc-400 uppercase block mb-1">Module Title *</label>
                    <input
                      type="text"
                      placeholder="e.g. Chapter 1: Reactive State Systems"
                      value={formState.title}
                      onChange={(e) => setFormState({ ...formState, title: e.target.value })}
                      className="w-full bg-zinc-900 border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-[11px] font-mono text-zinc-400 uppercase block mb-1">Est. Duration</label>
                      <input
                        type="text"
                        placeholder="e.g. 3.5 hrs"
                        value={formState.duration || ""}
                        onChange={(e) => setFormState({ ...formState, duration: e.target.value })}
                        className="w-full bg-zinc-900 border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-mono text-zinc-400 uppercase block mb-1">Total Lessons</label>
                      <input
                        type="number"
                        min="1"
                        value={formState.lessonsCount || 1}
                        onChange={(e) => setFormState({ ...formState, lessonsCount: parseInt(e.target.value, 10) || 1 })}
                        className="w-full bg-zinc-900 border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
                      />
                    </div>
                  </div>
                </div>

                <div>
                  <label className="text-[11px] font-mono text-zinc-400 uppercase block mb-1">Overview & Objectives</label>
                  <textarea
                    rows={2}
                    placeholder="Short description of concepts mastered in this module..."
                    value={formState.description || ""}
                    onChange={(e) => setFormState({ ...formState, description: e.target.value })}
                    className="w-full bg-zinc-900 border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500 resize-none"
                  />
                </div>

                {/* Sub-Topics / Lessons breakdown */}
                <div>
                  <label className="text-[11px] font-mono text-zinc-400 uppercase block mb-1">Sub-topics / Lesson Points</label>
                  <div className="flex gap-2 mb-2">
                    <input
                      type="text"
                      placeholder="e.g. Setting up custom hook pipelines..."
                      value={newTopicText}
                      onChange={(e) => setNewTopicText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          handleAddTopic();
                        }
                      }}
                      className="flex-1 bg-zinc-900 border border-white/10 rounded-xl px-3 py-1.5 text-xs text-white focus:outline-none focus:border-indigo-500"
                    />
                    <button
                      type="button"
                      onClick={handleAddTopic}
                      className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold text-white transition-all cursor-pointer"
                    >
                      Add Point
                    </button>
                  </div>

                  {/* List of points */}
                  <div className="flex flex-wrap gap-1.5">
                    {(formState.topics || []).map((topic, tIdx) => (
                      <span
                        key={tIdx}
                        className="px-2.5 py-1 rounded-lg bg-white/[0.05] border border-white/10 text-xs text-zinc-300 flex items-center gap-1.5"
                      >
                        <span>{topic}</span>
                        <button
                          type="button"
                          onClick={() => handleRemoveTopic(tIdx)}
                          className="text-zinc-500 hover:text-red-400"
                        >
                          <X size={12} />
                        </button>
                      </span>
                    ))}
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-2 border-t border-white/10">
                  <button
                    type="button"
                    onClick={() => setEditingIndex(null)}
                    className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-xs font-bold text-zinc-400 hover:text-white"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveModule}
                    className="px-4 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-bold text-white flex items-center gap-1.5 shadow-lg shadow-indigo-600/20"
                  >
                    <Check size={14} />
                    <span>Save Module</span>
                  </button>
                </div>
              </div>
            )}

            {/* List of existing syllabus modules */}
            {syllabus.length === 0 && editingIndex === null ? (
              <div className="p-8 text-center rounded-2xl bg-white/[0.01] border border-dashed border-white/10 text-zinc-400 space-y-2">
                <BookOpen size={28} className="mx-auto text-zinc-600" />
                <h4 className="text-xs font-bold text-white">No Syllabus Modules Defined Yet</h4>
                <p className="text-[11px] text-zinc-500 max-w-sm mx-auto">
                  Click &ldquo;Add Module&rdquo; above to outline this course&apos;s curriculum, lectures, and topics.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {syllabus.map((item, index) => {
                  const isExpanded = expandedIndex === index;
                  return (
                    <div
                      key={item.id || index}
                      className="rounded-xl border border-white/[0.07] bg-white/[0.02] hover:border-white/15 transition-all overflow-hidden"
                    >
                      <div className="p-3.5 flex items-center justify-between cursor-pointer" onClick={() => setExpandedIndex(isExpanded ? null : index)}>
                        <div className="flex items-center gap-3">
                          <span className="h-6 w-6 rounded-lg bg-indigo-500/10 border border-indigo-500/20 text-indigo-400 font-mono text-xs font-bold flex items-center justify-center">
                            {index + 1}
                          </span>
                          <div>
                            <h4 className="text-xs font-bold text-white">{item.title}</h4>
                            <div className="flex items-center gap-3 text-[10px] text-zinc-400 font-mono mt-0.5">
                              {item.duration && (
                                <span className="flex items-center gap-1">
                                  <Clock size={10} /> {item.duration}
                                </span>
                              )}
                              {item.lessonsCount && (
                                <span>{item.lessonsCount} lessons</span>
                              )}
                              {item.topics && item.topics.length > 0 && (
                                <span>{item.topics.length} topics</span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            onClick={() => handleStartEdit(index)}
                            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/5 transition-colors"
                            title="Edit Module"
                          >
                            <Edit3 size={13} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteModule(index)}
                            className="p-1.5 rounded-lg text-zinc-400 hover:text-red-400 hover:bg-red-500/10 transition-colors"
                            title="Delete Module"
                          >
                            <Trash2 size={13} />
                          </button>
                          <button
                            type="button"
                            onClick={() => setExpandedIndex(isExpanded ? null : index)}
                            className="p-1 rounded-lg text-zinc-500 hover:text-white"
                          >
                            {isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                          </button>
                        </div>
                      </div>

                      {/* Expanded View */}
                      {isExpanded && (
                        <div className="px-4 pb-3.5 pt-1 border-t border-white/[0.04] bg-black/20 text-xs text-zinc-300 space-y-2">
                          {item.description && (
                            <p className="text-[11px] text-zinc-400 leading-relaxed">{item.description}</p>
                          )}
                          {item.topics && item.topics.length > 0 && (
                            <ul className="space-y-1 pl-4 list-disc text-[11px] text-zinc-300">
                              {item.topics.map((t, tIdx) => (
                                <li key={tIdx}>{t}</li>
                              ))}
                            </ul>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Footer Actions */}
          <div className="p-4 border-t border-white/10 flex items-center justify-between bg-white/[0.02]">
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              className="px-4 py-2 rounded-xl text-xs font-bold text-white/70 hover:text-white bg-white/5 hover:bg-white/10 border border-white/10 transition-all cursor-pointer"
            >
              Close
            </button>
            <button
              type="button"
              onClick={handleSaveAllToDatabase}
              disabled={isSaving}
              className="px-5 py-2 rounded-xl text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-500 border border-emerald-500/30 transition-all flex items-center gap-2 cursor-pointer shadow-lg shadow-emerald-600/20 disabled:opacity-50"
            >
              <Save size={14} />
              <span>
                {isSaving
                  ? (requiresApprovalNotice ? "Submitting for Review..." : "Saving to Database...")
                  : (requiresApprovalNotice ? "Submit Syllabus Revision for Approval" : "Save Syllabus to Database")}
              </span>
            </button>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
    <UnsavedChangesDialog
      isOpen={showDiscardConfirm}
      onKeepEditing={cancelDiscard}
      onDiscard={confirmDiscard}
    />
    </>
  );
}
