import React, { createContext, useCallback, useContext, useState } from "react";
import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";

type ToastKind = "success" | "error" | "info";

interface ToastItem {
  id: number;
  message: string;
  kind: ToastKind;
}

interface ToastContextValue {
  toast: (message: string, kind?: ToastKind) => void;
}

const ToastContext = createContext<ToastContextValue>({ toast: () => {} });

export function useToast() {
  return useContext(ToastContext);
}

let seq = 1;

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);

  const dismiss = useCallback((id: number) => {
    setItems((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const toast = useCallback(
    (message: string, kind: ToastKind = "success") => {
      const id = seq++;
      setItems((prev) => [...prev.slice(-2), { id, message, kind }]);
      window.setTimeout(() => dismiss(id), 3400);
    },
    [dismiss],
  );

  return (
    <ToastContext.Provider value={{ toast }}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 bottom-24 z-[125] flex flex-col items-center gap-2 px-4 sm:bottom-6"
      >
        {items.map((item) => {
          const styles =
            item.kind === "error"
              ? "bg-[#991B1B]/95 text-white border-red-400/40"
              : item.kind === "info"
                ? "bg-[#24140C]/95 text-[#FFF8EE] border-[#F59E0B]/35"
                : "bg-[#14532D]/95 text-white border-emerald-400/40";
          const Icon =
            item.kind === "error"
              ? AlertCircle
              : item.kind === "info"
                ? Info
                : CheckCircle2;

          return (
            <div
              key={item.id}
              className={`tm-toast-item pointer-events-auto flex max-w-md items-center gap-2.5 rounded-2xl border px-4 py-2.5 text-sm font-bold shadow-[0_14px_34px_rgba(10,5,2,0.42)] backdrop-blur-md ${styles}`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span className="leading-snug">{item.message}</span>
              <button
                type="button"
                onClick={() => dismiss(item.id)}
                className="ml-1 rounded-full p-0.5 opacity-80 transition hover:bg-white/15 hover:opacity-100"
                aria-label="Tutup notifikasi"
              >
                <X className="h-3.5 w-3.5" />
              </button>
              <span className="tm-toast-bar" aria-hidden="true" />
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}
