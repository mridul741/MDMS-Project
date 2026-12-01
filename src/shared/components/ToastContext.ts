import { createContext } from "react";

export type ToastType = "success" | "error" | "info";

export interface ToastInput {
  type: ToastType;
  title?: string;
  message: string;
  durationMs?: number;
}

export interface ToastContextValue {
  showToast: (toast: ToastInput) => void;
  success: (message: string, title?: string) => void;
  error: (message: string, title?: string) => void;
  info: (message: string, title?: string) => void;
}

export const ToastContext = createContext<ToastContextValue | undefined>(
  undefined,
);
