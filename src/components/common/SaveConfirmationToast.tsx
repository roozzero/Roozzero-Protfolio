import React, { useEffect } from "react";
import { createPortal } from "react-dom";
import { motion, AnimatePresence } from "motion/react";
import { CheckCircle2, AlertCircle, X } from "lucide-react";

export interface SaveToastPayload {
  id: number;
  type: "success" | "error";
  message: string;
}

interface SaveConfirmationToastProps {
  toast: SaveToastPayload | null;
  onDismiss: () => void;
  durationMs?: number;
}

export default function SaveConfirmationToast({
  toast,
  onDismiss,
  durationMs = 4000
}: SaveConfirmationToastProps) {
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => {
      onDismiss();
    }, durationMs);
    return () => window.clearTimeout(timer);
  }, [toast, durationMs, onDismiss]);

  if (typeof document === "undefined") return null;

  return createPortal(
    <div
      className="fixed top-6 left-1/2 -translate-x-1/2 z-[10000] pointer-events-none px-4 w-full max-w-md flex justify-center"
      role="status"
      aria-live="polite"
    >
      <AnimatePresence>
        {toast && (
          <motion.div
            key={toast.id}
            initial={{ opacity: 0, y: -16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -12, scale: 0.96 }}
            transition={{ duration: 0.22 }}
            data-settings-toast={toast.type}
            className={`pointer-events-auto w-full px-4 py-3.5 rounded-2xl border backdrop-blur-xl shadow-2xl flex items-center justify-between gap-3 ${
              toast.type === "success"
                ? "bg-[#08120e]/95 border-emerald-500/40 text-emerald-200"
                : "bg-[#15090c]/95 border-rose-500/40 text-rose-200"
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              {toast.type === "success" ? (
                <CheckCircle2 size={18} className="text-emerald-400 shrink-0" />
              ) : (
                <AlertCircle size={18} className="text-rose-400 shrink-0" />
              )}
              <span dir="auto" className="text-xs sm:text-sm font-bold leading-snug">
                {toast.message}
              </span>
            </div>
            <button
              type="button"
              aria-label="Dismiss notification"
              onClick={onDismiss}
              className="p-1 rounded-lg opacity-65 hover:opacity-100 hover:bg-white/10 transition-all cursor-pointer shrink-0"
            >
              <X size={14} />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>,
    document.body
  );
}
