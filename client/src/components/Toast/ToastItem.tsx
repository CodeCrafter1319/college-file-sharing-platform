import React from "react";
import { AlertTriangle, Info, Loader2, X } from "lucide-react";
import { ToastRecord } from "./ToastContext";

interface ToastItemProps {
  toast: ToastRecord;
  onDismiss: (id: string) => void;
}

function AnimatedSuccessCheckmark() {
  return (
    <svg
      className="fs-toast-check-svg"
      width="17"
      height="17"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <path
        className="fs-toast-check-path"
        d="M5 12.5L9.8 17.2L19 7.5"
        stroke="#000000"
        strokeWidth="2.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function ToastCircleIcon({ type }: { type: ToastRecord["type"] }) {
  if (type === "success") {
    return <AnimatedSuccessCheckmark />;
  }
  if (type === "error") {
    return <X size={17} strokeWidth={2.7} color="#000000" />;
  }
  if (type === "warning") {
    return <AlertTriangle size={16} strokeWidth={2.4} color="#000000" />;
  }
  if (type === "info") {
    return <Info size={16} strokeWidth={2.4} color="#000000" />;
  }
  return <Loader2 size={16} strokeWidth={2.5} color="#000000" className="fs-toast-spin" />;
}

export function ToastItem({ toast, onDismiss }: ToastItemProps) {
  const isUrgent = toast.type === "error" || toast.type === "warning";

  return (
    <div
      className={`fs-toast-item fs-toast-${toast.type} ${toast.isExiting ? "is-exiting" : ""}`}
      role={isUrgent ? "alert" : "status"}
      aria-live={toast.type === "error" ? "assertive" : "polite"}
      aria-atomic="true"
    >
      <div className="fs-toast-icon-circle" aria-hidden="true">
        <ToastCircleIcon type={toast.type} />
      </div>

      <div className="fs-toast-body">
        <div className="fs-toast-title">{toast.title}</div>
        {toast.message && <div className="fs-toast-message">{toast.message}</div>}
        {toast.action && (
          <button
            type="button"
            className="fs-toast-action-btn"
            onClick={() => {
              toast.action?.onClick();
              onDismiss(toast.id);
            }}
          >
            {toast.action.label}
          </button>
        )}
      </div>

      <button
        type="button"
        className="fs-toast-close-btn"
        onClick={() => onDismiss(toast.id)}
        aria-label="Dismiss notification"
        title="Dismiss"
      >
        <X size={16} />
      </button>
    </div>
  );
}
