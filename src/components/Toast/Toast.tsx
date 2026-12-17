import { useEffect, useEffectEvent, useRef, useState } from 'react';
import './Toast.css';

export type ToastType = 'success' | 'error' | 'warning' | 'info';

export interface ToastProps {
  message: string;
  type?: ToastType;
  duration?: number;
  onClose: () => void;
}

const symbols = {
  success: <path d="m11 18 5 5 9-10" />,
  error: <path d="m13 13 10 10m0-10L13 23" />,
  warning: <path d="M18 10.5V19m0 5v.5" />,
  info: <path d="M18 11v.5M16 16h2v8m-2 0h4" />,
};

export function Toast({ message, type = 'info', duration = 3000, onClose }: ToastProps) {
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const paused = hovered || focused;
  const remaining = useRef(duration);
  // A sibling arriving or leaving must not restart this toast's lifetime.
  const expire = useEffectEvent(onClose);
  useEffect(() => {
    if (paused) return;
    const started = performance.now();
    const timer = window.setTimeout(() => expire(), remaining.current);
    return () => {
      clearTimeout(timer);
      remaining.current -= performance.now() - started;
    };
  }, [paused]);

  // Legacy editor and account messages include their own status emoji.
  const label = message.replace(/^\s*(?:✅|❌|⚠️?|ℹ️?)\s*/u, '').replace(/\s*(?:✅|🎉|👋)\s*$/u, '') || message;
  return (
    <div className={`toast toast-${type}`} data-paused={paused} style={{ animationDuration: duration + 'ms' }}
      onPointerEnter={e => setHovered(e.pointerType === 'mouse')} onPointerLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} onClick={onClose}>
      <svg className="toast-orbit" aria-hidden="true" viewBox="0 0 36 36" fill="none"
        stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.3">
        <circle cx="18" cy="18" r="15" strokeWidth="1.5" opacity=".23" />
        <circle className="toast-countdown" cx="18" cy="18" r="15" strokeWidth="1.7"
          style={{ animationDuration: duration + 'ms' }} pathLength="100" strokeDasharray="100 100"
          transform="rotate(-90 18 18)" />
        {symbols[type]}
      </svg>
      <span className="toast-message" role={type === 'error' ? 'alert' : 'status'}>{label}</span>
      <button type="button" className="toast-close" aria-label="Meldung schließen">
        <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
          <path d="m4 4 10 10m0-10L4 14" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
        </svg>
      </button>
    </div>
  );
}

export interface ConfirmDialogProps {
  message: string;
  onConfirm: () => void;
  onCancel: () => void;
  confirmText?: string;
  cancelText?: string;
}

export function ConfirmDialog({ 
  message, 
  onConfirm, 
  onCancel, 
  confirmText = 'Confirm',
  cancelText = 'Cancel'
}: ConfirmDialogProps) {
  return (
    <div className="confirm-overlay" onClick={onCancel}>
      <div className="confirm-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="confirm-message">{message}</div>
        <div className="confirm-actions">
          <button className="confirm-button confirm-cancel" onClick={onCancel}>
            {cancelText}
          </button>
          <button className="confirm-button confirm-confirm" onClick={onConfirm}>
            {confirmText}
          </button>
        </div>
      </div>
    </div>
  );
}

