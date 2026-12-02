import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { ToastContainer } from "./ToastContainer";

export type ToastType = "success" | "error" | "warning" | "info" | "loading";

export interface ToastAction {
  label: string;
  onClick: () => void;
}

export interface ToastOptions {
  id?: string;
  type: ToastType;
  title: string;
  message?: string;
  duration?: number;
  action?: ToastAction;
  allowDuplicate?: boolean;
}

export interface ToastRecord extends ToastOptions {
  id: string;
  duration: number;
  createdAt: number;
  isExiting?: boolean;
}

export const DEFAULT_TOAST_DURATIONS: Record<ToastType, number> = {
  success: 3500,
  error: 5500,
  warning: 4500,
  info: 4000,
  loading: 0,
};

interface ToastContextValue {
  toasts: ToastRecord[];
  showToast: (options: ToastOptions) => string;
  updateToast: (id: string, options: Partial<ToastOptions>) => void;
  dismissToast: (id: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

let idCounter = 0;
function nextToastId(): string {
  idCounter += 1;
  return `fs-toast-${Date.now()}-${idCounter}`;
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastRecord[]>([]);
  const toastsRef = useRef<ToastRecord[]>([]);
  toastsRef.current = toasts;
  const timersRef = useRef<Map<string, number>>(new Map());
  const exitTimersRef = useRef<Map<string, number>>(new Map());

  const clearTimers = useCallback((id: string) => {
    const t = timersRef.current.get(id);
    if (t) {
      window.clearTimeout(t);
      timersRef.current.delete(id);
    }
    const et = exitTimersRef.current.get(id);
    if (et) {
      window.clearTimeout(et);
      exitTimersRef.current.delete(id);
    }
  }, []);

  const dismissToast = useCallback(
    (id: string) => {
      clearTimers(id);
      setToasts((prev) => prev.map((t) => (t.id === id ? { ...t, isExiting: true } : t)));
      const exitTimer = window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
        exitTimersRef.current.delete(id);
      }, 240);
      exitTimersRef.current.set(id, exitTimer);
    },
    [clearTimers]
  );

  const scheduleAutoDismiss = useCallback(
    (id: string, duration: number) => {
      clearTimers(id);
      if (duration > 0) {
        const timer = window.setTimeout(() => {
          dismissToast(id);
        }, duration);
        timersRef.current.set(id, timer);
      }
    },
    [clearTimers, dismissToast]
  );

  const showToast = useCallback(
    (options: ToastOptions): string => {
      const duration =
        typeof options.duration === "number"
          ? options.duration
          : DEFAULT_TOAST_DURATIONS[options.type];

      const current = toastsRef.current;

      if (!options.allowDuplicate) {
        const existing = current.find(
          (t) =>
            !t.isExiting &&
            ((options.id && t.id === options.id) ||
              (t.type === options.type &&
                t.title === options.title &&
                (t.message || "") === (options.message || "")))
        );
        if (existing) {
          scheduleAutoDismiss(existing.id, duration);
          return existing.id;
        }
      }

      const resolvedId = options.id || nextToastId();
      const nextRecord: ToastRecord = {
        ...options,
        id: resolvedId,
        duration,
        createdAt: Date.now(),
        isExiting: false,
      };

      setToasts((prev) => {
        const withoutSameId = prev.filter((t) => t.id !== resolvedId);
        // Keep stack compact (max 5 visible toasts)
        const trimmed =
          withoutSameId.length >= 5
            ? withoutSameId.slice(withoutSameId.length - 4)
            : withoutSameId;
        return [...trimmed, nextRecord];
      });

      scheduleAutoDismiss(resolvedId, duration);
      return resolvedId;
    },
    [scheduleAutoDismiss]
  );

  const updateToast = useCallback(
    (id: string, options: Partial<ToastOptions>) => {
      const nextDuration =
        typeof options.duration === "number"
          ? options.duration
          : options.type
          ? DEFAULT_TOAST_DURATIONS[options.type]
          : DEFAULT_TOAST_DURATIONS.success;

      setToasts((prev) =>
        prev.map((t) => {
          if (t.id !== id) return t;
          const nextType = options.type || t.type;
          return {
            ...t,
            ...options,
            type: nextType,
            duration: nextDuration,
            createdAt: Date.now(),
            isExiting: false,
          };
        })
      );
      scheduleAutoDismiss(id, nextDuration);
    },
    [scheduleAutoDismiss]
  );

  useEffect(() => {
    return () => {
      timersRef.current.forEach((t) => window.clearTimeout(t));
      exitTimersRef.current.forEach((t) => window.clearTimeout(t));
    };
  }, []);

  return (
    <ToastContext.Provider value={{ toasts, showToast, updateToast, dismissToast }}>
      {children}
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </ToastContext.Provider>
  );
}

export function useToast(): Omit<ToastContextValue, "toasts"> {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error("useToast must be used within a ToastProvider");
  }
  return {
    showToast: ctx.showToast,
    updateToast: ctx.updateToast,
    dismissToast: ctx.dismissToast,
  };
}
