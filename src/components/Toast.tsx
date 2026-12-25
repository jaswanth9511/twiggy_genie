import { AlertTriangle, CheckCircle2, ShieldAlert, X } from 'lucide-react';
import type { ToastItem } from '../types';

interface Props {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}

export function ToastContainer({ toasts, onDismiss }: Props) {
  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="fixed bottom-20 left-1/2 z-[70] flex w-[calc(100%-2rem)] max-w-md -translate-x-1/2 flex-col gap-2 sm:bottom-6 pointer-events-none"
    >
      {toasts.map((toast) => {
        const isError = toast.kind === 'error';
        const isWarning = toast.kind === 'warning';
        return (
          <div
            key={toast.id}
            role="status"
            className={`pointer-events-auto animate-toast-in flex items-start gap-2.5 rounded-2xl px-4 py-3 text-xs sm:text-[13px] font-semibold shadow-lg ${
              isError
                ? 'bg-[#DC2626] text-white'
                : isWarning
                  ? 'bg-amber-500 text-white'
                  : 'bg-slate-900 text-white'
            }`}
          >
            {isError ? (
              <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" />
            ) : isWarning ? (
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            ) : (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400 mt-0.5" />
            )}
            <span className="flex-1 leading-snug">{toast.message}</span>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              aria-label="Dismiss notification"
              className="rounded-lg p-0.5 text-white/80 hover:text-white cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
