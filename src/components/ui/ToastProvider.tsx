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
      window.setTimeout(() => dismiss(id), 3200);
    },
    [dismiss],
  );

  return (
    <ToastContext.Provider value={{ toast }}>
      {children}
      {/* Dipasang di atas (di bawah header) supaya tidak pernah menimpa keranjang & dock bawah */}
      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 top-[68px] z-[125] flex flex-col items-center gap-2 px-4"
      >
        {items.map((item) => {
          const styles =
            item.kind === "error"
              ? "bg-[#7F1D1D] text-white border-red-400/40"
              : item.kind === "info"
                ? "bg-[#22120B] text-[#FFF8EE] border-[#F59E0B]/40"
                : "bg-[#14532D] text-white border-emerald-400/40";
          const Icon =
            item.kind === "error"
              ? AlertCircle
              : item.kind === "info"
                ? Info
                : CheckCircle2;

          return (
            <div
              key={item.id}
              className={`tm-toast-item pointer-events-auto flex max-w-md items-center gap-2.5 rounded-2xl border px-4 py-2.5 text-sm font-bold shadow-[0_12px_28px_rgba(8,3,1,0.5)] ${styles}`}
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
