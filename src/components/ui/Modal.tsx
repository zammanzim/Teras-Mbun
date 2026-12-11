import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { useOverlayBackClose } from "../../hooks/useOverlayBackClose";

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  children: React.ReactNode;
  maxWidthClass?: string;
  sheetOnMobile?: boolean;
}

/**
 * Modal 2-fase (adaptasi OsisDetailDialog):
 * - Smooth fade-in + pop-in (0.18s) & fade-out (0.13s)
 * - Menahan snapshot konten saat menutup agar dialog tidak kosong sebelum animasi selesai
 * - Terikat tombol Back HP & Escape
 */
export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  maxWidthClass = "max-w-lg",
  sheetOnMobile = false,
}: ModalProps) {
  const [rendered, setRendered] = useState(open);
  const [shown, setShown] = useState(false);

  const boxRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const downBackdropRef = useRef(false);

  const snapRef = useRef({ title, subtitle, children });
  if (open) {
    snapRef.current = { title, subtitle, children };
  }
  const view = open ? { title, subtitle, children } : snapRef.current;

  if (open && !rendered) {
    setRendered(true);
  }

  useEffect(() => {
    if (open) return;
    setShown(false);
    const t = window.setTimeout(() => {
      if (bodyRef.current) bodyRef.current.scrollTop = 0;
      setRendered(false);
    }, 165);
    return () => window.clearTimeout(t);
  }, [open]);

  useLayoutEffect(() => {
    if (!rendered || !open) return;
    if (boxRef.current) void boxRef.current.getBoundingClientRect();
    const raf = requestAnimationFrame(() => setShown(true));
    return () => cancelAnimationFrame(raf);
  }, [rendered, open]);

  useEffect(() => {
    if (!rendered) return;
    document.body.style.overflow = "hidden";
    return () => {
      if (!document.querySelector(".tm-sheet.open") && !document.querySelector(".tm-modal.open")) {
        document.body.style.overflow = "";
      }
    };
  }, [rendered]);

  useOverlayBackClose(open, onClose);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!rendered) return null;

  return createPortal(
    <div
      className={`tm-modal ${shown ? "open" : ""} ${sheetOnMobile ? "items-end sm:items-center" : ""}`}
      role="dialog"
      aria-modal="true"
      aria-label={view.title || "Dialog"}
      onMouseDown={(e) => {
        downBackdropRef.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        if (downBackdropRef.current && e.target === e.currentTarget) {
          onClose();
        }
        downBackdropRef.current = false;
      }}
    >
      <div className="tm-modal-bg" aria-hidden="true" />

      <div
        ref={boxRef}
        className={`tm-modal-box ${maxWidthClass}`}
        onMouseDown={(e) => e.stopPropagation()}
      >
        {view.title && (
          <div className="flex shrink-0 items-start justify-between gap-3 border-b border-[#EAE2D6] bg-white px-5 py-4">
            <div className="min-w-0">
              <h2 className="font-display text-lg font-bold leading-snug text-[#2A1810]">
                {view.title}
              </h2>
              {view.subtitle && <p className="mt-0.5 text-xs text-[#6E5A4B]">{view.subtitle}</p>}
            </div>
            <button
              type="button"
              onClick={onClose}
              className="tm-press flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#F3ECE0] text-[#6E5A4B] hover:bg-[#C2410C] hover:text-white"
              aria-label="Tutup"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}
        <div ref={bodyRef} className="overflow-y-auto">
          {view.children}
        </div>
      </div>
    </div>,
    document.body,
  );
}
