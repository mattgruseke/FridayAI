"use client";

import { useState, useRef } from 'react';

type ToastType = 'success' | 'error' | 'info';

// An optional button in the toast, such as Undo.
export type ToastAction = { label: string; onClick: () => void };

type ToastState = {
  show: boolean;
  message: string;
  type: ToastType;
  action?: ToastAction;
};

export const useToast = () => {
  const [toast, setToast] = useState<ToastState>({
    show: false,
    message: '',
    type: 'success',
  });
  const lastToastRef = useRef({ message: '', at: 0 });
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const hide = () => {
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    setToast({ show: false, message: '', type: 'success' });
  };

  const showToast = (message: string, type: ToastType = 'success', action?: ToastAction) => {
    const now = Date.now();
    // Only an identical message is a duplicate; a different one still needs seeing.
    if (message === lastToastRef.current.message && now - lastToastRef.current.at < 500) return;
    lastToastRef.current = { message, at: now };
    setToast({ show: true, message, type, action });
    // Restart the timer so an earlier toast's timer can't hide this one early.
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    hideTimerRef.current = setTimeout(() => {
      setToast({ show: false, message: '', type: 'success' });
    }, action ? 5000 : 3000); // longer when there's a button to reach
  };

  const toastElement = toast.show ? (
    <div className={`toast toast-${toast.type}`} role="status">
      {toast.message}
      {toast.action && (
        <button
          type="button"
          className="toast-action"
          onClick={() => {
            toast.action?.onClick();
            hide();
          }}
        >
          {toast.action.label}
        </button>
      )}
    </div>
  ) : null;

  return { showToast, toastElement };
};
