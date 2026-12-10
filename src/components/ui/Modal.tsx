import React, { useEffect } from "react";
import { X } from "lucide-react";

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  children: React.ReactNode;
  maxWidthClass?: string;
  sheetOnMobile?: boolean;
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  maxWidthClass = "max-w-lg",
  sheetOnMobile = true,
}: ModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className={`fixed inset-0 z-50 flex justify-center bg-[#2A1810]/55 backdrop-blur-[2px] ${
        sheetOnMobile ? "items-end sm:items-center sm:p-4" : "items-center p-4"
      }`}
      role="dialog"
      aria-modal="true"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`animate-rise flex max-h-[90dvh] w-full flex-col overflow-hidden bg-[#FAF7F2] text-[#2A1810] shadow-2xl ${maxWidthClass} ${
          sheetOnMobile ? "rounded-t-3xl sm:rounded-3xl" : "rounded-3xl"
        }`}
      >
        {title && (
          <div className="flex items-start justify-between gap-3 border-b border-[#EAE2D6] bg-white px-5 py-4">
            <div className="min-w-0">
              <h2 className="font-display text-lg font-bold leading-snug text-[#2A1810]">
                {title}
              </h2>
              {subtitle && <p className="mt-0.5 text-xs text-[#6E5A4B]">{subtitle}</p>}
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl bg-[#F3ECE0] p-2 text-[#6E5A4B] transition hover:bg-[#E7DCCB] hover:text-[#2A1810]"
              aria-label="Tutup"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}
        <div className="overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}
