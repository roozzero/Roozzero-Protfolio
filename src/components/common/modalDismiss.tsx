import React, { useCallback, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle } from "lucide-react";

/**
 * Shared nested modal stack so pressing Escape closes ONLY the topmost open modal.
 */
const modalStack: string[] = [];

function registerModal(id: string) {
  const idx = modalStack.indexOf(id);
  if (idx !== -1) modalStack.splice(idx, 1);
  modalStack.push(id);
}

function unregisterModal(id: string) {
  const idx = modalStack.indexOf(id);
  if (idx !== -1) modalStack.splice(idx, 1);
}

function isTopModal(id: string): boolean {
  return modalStack.length > 0 && modalStack[modalStack.length - 1] === id;
}

export interface UseModalDismissOptions {
  isOpen: boolean;
  onClose: () => void;
  /** When true, outside click / Escape / close button opens a discard confirmation dialog first. */
  isDirty?: boolean;
  /** Disable dismissal (e.g. while an active critical save or submission is running). */
  disabled?: boolean;
  /** Optional custom check evaluated right at dismissal time. */
  shouldConfirmClose?: () => boolean;
}

export interface UseModalDismissResult {
  requestClose: () => void;
  backdropProps: {
    onMouseDown: (e: React.MouseEvent<HTMLElement>) => void;
    onClick: (e: React.MouseEvent<HTMLElement>) => void;
  };
  dialogProps: {
    onClick: (e: React.MouseEvent<HTMLElement>) => void;
  };
  showDiscardConfirm: boolean;
  confirmDiscard: () => void;
  cancelDiscard: () => void;
}

/**
 * Provides safe backdrop-click dismissal (mousedown + click target match),
 * nested-stack-aware Escape handling, and optional unsaved-changes protection.
 */
export function useModalDismiss({
  isOpen,
  onClose,
  isDirty = false,
  disabled = false,
  shouldConfirmClose,
}: UseModalDismissOptions): UseModalDismissResult {
  const modalId = useId();
  const mouseDownOnBackdropRef = useRef(false);
  const [showDiscardConfirm, setShowDiscardConfirm] = useState(false);

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const isDirtyRef = useRef(isDirty);
  isDirtyRef.current = isDirty;
  const disabledRef = useRef(disabled);
  disabledRef.current = disabled;
  const shouldConfirmRef = useRef(shouldConfirmClose);
  shouldConfirmRef.current = shouldConfirmClose;

  useEffect(() => {
    if (!isOpen) {
      setShowDiscardConfirm(false);
      mouseDownOnBackdropRef.current = false;
      return;
    }
    registerModal(modalId);
    return () => {
      unregisterModal(modalId);
    };
  }, [isOpen, modalId]);

  const requestClose = useCallback(() => {
    if (disabledRef.current) return;
    const needsConfirm = shouldConfirmRef.current
      ? shouldConfirmRef.current()
      : isDirtyRef.current;
    if (needsConfirm) {
      setShowDiscardConfirm(true);
      return;
    }
    onCloseRef.current();
  }, []);

  const confirmDiscard = useCallback(() => {
    setShowDiscardConfirm(false);
    onCloseRef.current();
  }, []);

  const cancelDiscard = useCallback(() => {
    setShowDiscardConfirm(false);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (!isTopModal(modalId)) return;
      if (showDiscardConfirm) {
        e.preventDefault();
        e.stopPropagation();
        setShowDiscardConfirm(false);
        return;
      }
      if (disabledRef.current) return;
      e.preventDefault();
      e.stopPropagation();
      requestClose();
    };
    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [isOpen, modalId, requestClose, showDiscardConfirm]);

  const onMouseDown = useCallback((e: React.MouseEvent<HTMLElement>) => {
    mouseDownOnBackdropRef.current = e.target === e.currentTarget;
  }, []);

  const onClick = useCallback(
    (e: React.MouseEvent<HTMLElement>) => {
      if (e.target === e.currentTarget && mouseDownOnBackdropRef.current) {
        e.stopPropagation();
        requestClose();
      }
      mouseDownOnBackdropRef.current = false;
    },
    [requestClose]
  );

  const onDialogClick = useCallback((e: React.MouseEvent<HTMLElement>) => {
    e.stopPropagation();
  }, []);

  return {
    requestClose,
    backdropProps: { onMouseDown, onClick },
    dialogProps: { onClick: onDialogClick },
    showDiscardConfirm,
    confirmDiscard,
    cancelDiscard,
  };
}

/**
 * Registers a modal without changing its backdrop markup (useful for existing
 * animated backdrop elements or nested overlays) while giving it stack-aware Escape
 * and safe mousedown+click backdrop handlers.
 */
export function useGlobalModalEscape(isOpen: boolean, onClose: () => void, disabled = false) {
  const modalId = useId();
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const disabledRef = useRef(disabled);
  disabledRef.current = disabled;

  useEffect(() => {
    if (!isOpen) return;
    registerModal(modalId);
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (!isTopModal(modalId) || disabledRef.current) return;
      e.preventDefault();
      e.stopPropagation();
      onCloseRef.current();
    };
    window.addEventListener("keydown", handleKeyDown, true);
    return () => {
      unregisterModal(modalId);
      window.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [isOpen, modalId]);
}

interface BackdropHandlers {
  onMouseDown: (e: React.MouseEvent<HTMLElement>) => void;
  onClick: (e: React.MouseEvent<HTMLElement>) => void;
}

/**
 * Lightweight helper to generate safe mousedown+click backdrop props inline
 * (ensures text-selection drags out of an input never accidentally close a modal).
 */
export function createSafeBackdropProps(
  onClose: () => void,
  ref: React.MutableRefObject<boolean>,
  disabled = false
): BackdropHandlers {
  return {
    onMouseDown: (e: React.MouseEvent<HTMLElement>) => {
      ref.current = e.target === e.currentTarget;
    },
    onClick: (e: React.MouseEvent<HTMLElement>) => {
      if (!disabled && e.target === e.currentTarget && ref.current) {
        e.stopPropagation();
        onClose();
      }
      ref.current = false;
    },
  };
}

interface UnsavedChangesDialogProps {
  isOpen: boolean;
  onKeepEditing: () => void;
  onDiscard: () => void;
  title?: string;
  message?: string;
  keepLabel?: string;
  discardLabel?: string;
}

export const UnsavedChangesDialog: React.FC<UnsavedChangesDialogProps> = ({
  isOpen,
  onKeepEditing,
  onDiscard,
  title = "Discard Unsaved Changes?",
  message = "You have unsaved changes in this dialog. If you close now, your edits will be lost.",
  keepLabel = "Keep Editing",
  discardLabel = "Discard Changes",
}) => {
  const backdropRef = useRef(false);
  useGlobalModalEscape(isOpen, onKeepEditing);

  if (!isOpen || typeof document === "undefined") return null;

  return createPortal(
    <div
      data-unsaved-changes-dialog="true"
      className="fixed inset-0 z-[220] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
      {...createSafeBackdropProps(onKeepEditing, backdropRef)}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-2xl bg-[#0e1018] border border-white/10 shadow-2xl p-6 space-y-5"
      >
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-300 flex items-center justify-center shrink-0">
            <AlertTriangle size={20} />
          </div>
          <div className="space-y-1">
            <h4 className="text-base font-bold text-white">{title}</h4>
            <p className="text-xs text-white/60 leading-relaxed">{message}</p>
          </div>
        </div>
        <div className="flex items-center justify-end gap-2.5 pt-2">
          <button
            type="button"
            onClick={onKeepEditing}
            className="px-4 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-xs font-semibold text-white transition-colors cursor-pointer"
          >
            {keepLabel}
          </button>
          <button
            type="button"
            onClick={onDiscard}
            className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-semibold text-white transition-colors cursor-pointer"
          >
            {discardLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
