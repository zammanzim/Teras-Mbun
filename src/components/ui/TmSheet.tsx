import React, { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X, type LucideIcon } from "lucide-react";
import { useOverlayBackClose } from "../../hooks/useOverlayBackClose";

export interface TmSheetProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  icon?: LucideIcon;
  badge?: string | null;
  size?: "compact" | "default" | "wide";
  theme?: "light" | "dark";
  /** Mode full-bleed hero: handle drag & tombol tutup melayang di atas foto full-width */
  heroMode?: boolean;
  footer?: React.ReactNode;
  children: React.ReactNode;
}

/**
 * Bottom Sheet 60fps (adaptasi fisika OsisSheet):
 * - Slide-up GPU-composited 0.34s masuk / 0.25s keluar + snapshot konten agar tidak kosong saat menutup
 * - Handle pil atas bisa ditahan & ditarik (rubber-band ke atas, 1:1 + velocity dismiss ke bawah)
 * - Mendukung theme="dark" (smoked espresso) dan heroMode (foto full-width mentok ke sudut atas)
 */
export function TmSheet({
  open,
  onClose,
  title,
  subtitle,
  icon: Icon,
  badge,
  size = "default",
  theme = "light",
  heroMode = false,
  footer,
  children,
}: TmSheetProps) {
  const [rendered, setRendered] = useState(open);
  const [shown, setShown] = useState(false);

  const sheetRef = useRef<HTMLDivElement>(null);
  const bgRef = useRef<HTMLDivElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const downBackdropRef = useRef(false);

  const snapRef = useRef({ title, subtitle, icon: Icon, badge, footer, children, theme, heroMode });
  if (open) {
    snapRef.current = { title, subtitle, icon: Icon, badge, footer, children, theme, heroMode };
  }
  const view = open
    ? { title, subtitle, icon: Icon, badge, footer, children, theme, heroMode }
    : snapRef.current;

  useEffect(() => {
    if (open) {
      setRendered(true);
      return;
    }
    setShown(false);
    const t = window.setTimeout(() => {
      if (bodyRef.current) bodyRef.current.scrollTop = 0;
      setRendered(false);
    }, 270);
    return () => window.clearTimeout(t);
  }, [open]);

  useEffect(() => {
    if (!rendered || !open) return;
    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      if (boxRef.current) void boxRef.current.getBoundingClientRect();
      raf2 = requestAnimationFrame(() => setShown(true));
    });
    return () => {
      cancelAnimationFrame(raf1);
      if (raf2) cancelAnimationFrame(raf2);
    };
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

  const handleDragPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button > 0) return;
      const sheet = sheetRef.current;
      const box = boxRef.current;
      const bg = bgRef.current;
      const dragEl = e.currentTarget;
      if (!sheet || !box) return;

      e.preventDefault();
      try {
        dragEl.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }

      const pid = e.pointerId;
      const startY = e.clientY;
      let lastY = e.clientY;
      let lastT = performance.now();
      let vy = 0;
      let offset = 0;
      const boxH = box.offsetHeight || 480;
      let raf = 0;

      sheet.classList.add("is-dragging");

      const paint = () => {
        raf = 0;
        box.style.transform = `translate3d(0,${offset.toFixed(1)}px,0)`;
        if (bg) {
          const val = offset > 0 ? Math.max(0.08, 1 - offset / (boxH * 1.12)) : 1;
          bg.style.opacity = val.toFixed(3);
        }
      };

      const onMove = (ev: PointerEvent) => {
        if (ev.pointerId !== pid) return;
        const now = performance.now();
        const dt = Math.max(4, now - lastT);
        const dy = ev.clientY - startY;
        const instV = (ev.clientY - lastY) / dt;
        vy = vy * 0.6 + instV * 0.4;
        lastY = ev.clientY;
        lastT = now;

        offset = dy < 0 ? -Math.min(34, Math.pow(-dy, 0.74)) : dy;
        if (!raf) raf = requestAnimationFrame(paint);
      };

      const finish = (ev: PointerEvent) => {
        if (ev.pointerId !== pid) return;
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", finish);
        window.removeEventListener("pointercancel", finish);
        if (raf) cancelAnimationFrame(raf);
        try {
          dragEl.releasePointerCapture(pid);
        } catch {
          // ignore
        }

        const shouldClose =
          ev.type !== "pointercancel" &&
          (offset > Math.min(130, boxH * 0.24) || (vy > 0.5 && offset > 28));

        box.style.transform = `translate3d(0,${offset.toFixed(1)}px,0)`;
        if (bg) {
          const val = offset > 0 ? Math.max(0.08, 1 - offset / (boxH * 1.12)) : 1;
          bg.style.opacity = val.toFixed(3);
        }
        sheet.classList.remove("is-dragging");
        void box.offsetWidth;

        box.style.transform = "";
        if (bg) bg.style.opacity = "";

        if (shouldClose) onClose();
      };

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", finish);
      window.addEventListener("pointercancel", finish);
    },
    [onClose],
  );

  // Touch swipe-down di puncak body untuk menutup sheet
  useEffect(() => {
    if (!rendered || !open) return;
    const body = bodyRef.current;
    const sheet = sheetRef.current;
    const box = boxRef.current;
    const bg = bgRef.current;
    if (!body || !sheet || !box) return;

    const applyVisualPull = (px: number) => {
      const boxH = box.offsetHeight || 480;
      box.style.transform = `translate3d(0,${px.toFixed(1)}px,0)`;
      if (bg) {
        const val = px > 0 ? Math.max(0.08, 1 - px / (boxH * 1.12)) : 1;
        bg.style.opacity = val.toFixed(3);
      }
    };

    const resetVisualPull = (closeAfter: boolean) => {
      sheet.classList.remove("is-dragging");
      void box.offsetWidth;
      box.style.transform = "";
      if (bg) bg.style.opacity = "";
      if (closeAfter) onClose();
    };

    let touchActive = false;
    let touchPulling = false;
    let tStartX = 0;
    let tStartY = 0;
    let tLastY = 0;
    let tLastT = 0;
    let tVy = 0;
    let tOffset = 0;
    let tRaf = 0;

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1 || body.scrollTop > 0.5) {
        touchActive = false;
        return;
      }
      const t = e.touches[0];
      touchActive = true;
      touchPulling = false;
      tStartX = t.clientX;
      tStartY = t.clientY;
      tLastY = t.clientY;
      tLastT = performance.now();
      tVy = 0;
      tOffset = 0;
    };

    const onTouchMove = (e: TouchEvent) => {
      if (!touchActive || e.touches.length !== 1) return;
      const t = e.touches[0];
      const dx = t.clientX - tStartX;
      const dy = t.clientY - tStartY;

      if (!touchPulling) {
        if (dy < 0 || body.scrollTop > 0.5) {
          touchActive = false;
          return;
        }
        if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 10) {
          touchActive = false;
          return;
        }
        if (dy < 12) return;
        touchPulling = true;
        tStartY = t.clientY;
        tLastY = t.clientY;
        tLastT = performance.now();
        sheet.classList.add("is-dragging");
      }

      e.preventDefault();
      const now = performance.now();
      const dt = Math.max(4, now - tLastT);
      const instV = (t.clientY - tLastY) / dt;
      tVy = tVy * 0.6 + instV * 0.4;
      tLastY = t.clientY;
      tLastT = now;

      tOffset = Math.max(0, t.clientY - tStartY);
      if (!tRaf) {
        tRaf = requestAnimationFrame(() => {
          tRaf = 0;
          applyVisualPull(tOffset);
        });
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (!touchActive) return;
      touchActive = false;
      if (!touchPulling) return;
      touchPulling = false;
      if (tRaf) {
        cancelAnimationFrame(tRaf);
        tRaf = 0;
      }
      const boxH = box.offsetHeight || 480;
      const shouldClose =
        e.type !== "touchcancel" &&
        (tOffset > Math.min(130, boxH * 0.24) || (tVy > 0.55 && tOffset > 32));
      applyVisualPull(tOffset);
      resetVisualPull(shouldClose);
    };

    body.addEventListener("touchstart", onTouchStart, { passive: true });
    body.addEventListener("touchmove", onTouchMove, { passive: false });
    body.addEventListener("touchend", onTouchEnd, { passive: true });
    body.addEventListener("touchcancel", onTouchEnd, { passive: true });

    return () => {
      if (tRaf) cancelAnimationFrame(tRaf);
      body.removeEventListener("touchstart", onTouchStart);
      body.removeEventListener("touchmove", onTouchMove);
      body.removeEventListener("touchend", onTouchEnd);
      body.removeEventListener("touchcancel", onTouchEnd);
      sheet.classList.remove("is-dragging");
      box.style.transform = "";
      if (bg) bg.style.opacity = "";
    };
  }, [rendered, open, onClose]);

  if (!rendered) return null;

  const ViewIcon = view.icon;
  const isDark = view.theme === "dark";
  const sizeClass = size === "wide" ? "is-wide" : size === "compact" ? "is-compact" : "";

  return createPortal(
    <div
      ref={sheetRef}
      role="dialog"
      aria-modal="true"
      aria-label={view.title || "Panel"}
      className={`tm-sheet ${shown ? "open" : ""}`}
      onPointerDown={(e) => {
        downBackdropRef.current = e.target === sheetRef.current || e.target === bgRef.current;
      }}
      onClick={(e) => {
        if (
          downBackdropRef.current &&
          (e.target === sheetRef.current || e.target === bgRef.current)
        ) {
          onClose();
        }
        downBackdropRef.current = false;
      }}
    >
      <div ref={bgRef} className="tm-sheet-bg" aria-hidden="true" />

      <div
        ref={boxRef}
        className={`tm-sheet-box ${sizeClass} ${isDark ? "is-dark" : ""} ${view.heroMode ? "has-hero overflow-hidden" : ""}`}
      >
        {view.heroMode ? (
          <>
            {/* Handle drag & tombol close melayang di atas foto full-width */}
            <div
              className="tm-sheet-drag is-floating"
              title="Tahan & geser ke bawah untuk menutup"
              onPointerDown={handleDragPointerDown}
            >
              <span className="tm-sheet-pill" aria-hidden="true" />
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup"
              className="tm-press absolute right-3.5 top-3.5 z-30 flex h-9 w-9 items-center justify-center rounded-full border border-white/22 bg-black/55 text-[#FFF8EE] shadow-lg backdrop-blur-md hover:bg-[#C2410C]"
            >
              <X className="h-4 w-4" strokeWidth={2.5} />
            </button>
          </>
        ) : (
          <div className="tm-sheet-top">
            <div
              className="tm-sheet-drag"
              title="Tahan & geser ke bawah untuk menutup"
              onPointerDown={handleDragPointerDown}
            >
              <div className="tm-sheet-stripe" aria-hidden="true" />
              <span className="tm-sheet-pill" aria-hidden="true" />
            </div>

            {view.title && (
              <div className="tm-sheet-head">
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  {ViewIcon && (
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#FBBF24] to-[#D97706] text-[#2A1810] shadow-xs">
                      <ViewIcon className="h-5 w-5" />
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2
                        className={`font-display text-lg font-bold leading-snug ${
                          isDark ? "text-[#FFF8EE]" : "text-[#2A1810]"
                        }`}
                      >
                        {view.title}
                      </h2>
                      {view.badge && (
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider ${
                            isDark
                              ? "bg-[#F59E0B]/20 text-[#FBBF24]"
                              : "bg-[#FEF3C7] text-[#92400E]"
                          }`}
                        >
                          {view.badge}
                        </span>
                      )}
                    </div>
                    {view.subtitle && (
                      <p
                        className={`mt-0.5 line-clamp-2 text-xs ${
                          isDark ? "text-[#E7D8C9]/75" : "text-[#6E5A4B]"
                        }`}
                      >
                        {view.subtitle}
                      </p>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={onClose}
                  className={`tm-press flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                    isDark
                      ? "border border-white/15 bg-white/10 text-[#FFF8EE] hover:bg-[#C2410C]"
                      : "bg-[#F3ECE0] text-[#6E5A4B] hover:bg-[#C2410C] hover:text-white"
                  }`}
                  aria-label="Tutup"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}
          </div>
        )}

        <div ref={bodyRef} className="tm-sheet-body">
          {view.children}
        </div>

        {view.footer && <div className="tm-sheet-foot">{view.footer}</div>}
      </div>
    </div>,
    document.body,
  );
}
