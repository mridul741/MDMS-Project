import { useCallback, useRef, useState, type ReactNode } from "react";
import { CheckCircle2, Info, X, XCircle } from "lucide-react";
import {
  ToastContext,
  type ToastContextValue,
  type ToastInput,
  type ToastType,
} from "./ToastContext";
import "./shared-components.css";

interface ToastItem extends ToastInput {
  id: number;
}

const DEFAULT_DURATION_MS = 4000;

function ToastIcon({ type }: { type: ToastType }) {
  if (type === "success") return <CheckCircle2 size={18} aria-hidden="true" />;
  if (type === "error") return <XCircle size={18} aria-hidden="true" />;
  return <Info size={18} aria-hidden="true" />;
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const nextId = useRef(1);

  const dismiss = useCallback((id: number) => {
    setToasts((current) => current.filter((item) => item.id !== id));
  }, []);

  const showToast = useCallback(
    ({ durationMs = DEFAULT_DURATION_MS, ...input }: ToastInput) => {
      const id = nextId.current;
      nextId.current += 1;
      setToasts((current) => [...current, { ...input, id, durationMs }]);

      if (durationMs > 0) {
        window.setTimeout(() => {
          dismiss(id);
        }, durationMs);
      }
    },
    [dismiss],
  );

  const value: ToastContextValue = {
    showToast,
    success: (message, title) => showToast({ type: "success", message, title }),
    error: (message, title) => showToast({ type: "error", message, title }),
    info: (message, title) => showToast({ type: "info", message, title }),
  };

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        className="mdms-toast-viewport"
        role="region"
        aria-label="Notifications"
        aria-live="polite"
      >
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`mdms-toast mdms-toast-${toast.type}`}
            role={toast.type === "error" ? "alert" : "status"}
          >
            <span className="mdms-toast-icon">
              <ToastIcon type={toast.type} />
            </span>
            <div className="mdms-toast-body">
              {toast.title && <strong>{toast.title}</strong>}
              <p>{toast.message}</p>
            </div>
            <button
              type="button"
              className="mdms-toast-close"
              aria-label="Dismiss notification"
              onClick={() => dismiss(toast.id)}
            >
              <X size={15} />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
