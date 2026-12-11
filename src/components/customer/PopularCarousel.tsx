import { useEffect, useRef } from "react";
import { Flame, Plus } from "lucide-react";
import { formatRupiah, mediaUrl, type MenuItem } from "../../../shared/types";

interface PopularCarouselProps {
  items: MenuItem[];
  qtyByMenuId: Map<number, number>;
  onSelect: (menu: MenuItem) => void;
}

/**
 * Infinite slow auto-scroll carousel (100% GPU translate3d, 0 DOM reads per frame):
 * - Bergerak pelan kontinu tanpa putus (seamless 2x track wrap)
 * - Hover mouse melambat mulus sampai berhenti (smooth deceleration), lepas lanjut lagi
 * - Bisa juga digeser manual (touch swipe / drag) tanpa bentrok dengan klik kartu
 */
export function PopularCarousel({ items, qtyByMenuId, onSelect }: PopularCarouselProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const firstGroupRef = useRef<HTMLDivElement>(null);
  const suppressClickUntilRef = useRef(0);

  useEffect(() => {
    const wrap = wrapRef.current;
    const track = trackRef.current;
    const firstGroup = firstGroupRef.current;
    if (!wrap || !track || !firstGroup || items.length === 0) return;

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    const BASE_SPEED = 24; // px/detik — pelan, santai, mudah dibaca
    const GAP_PX = 12; // harus sama dengan gap-3 (12px)

    let loopWidth = 0;
    let offset = 0;
    let vel = prefersReduced ? 0 : BASE_SPEED;
    let hovering = false;
    let dragging = false;
    let dragVelocity = 0;
    let lastTs = 0;
    let rafId = 0;

    const wrapOffset = (val: number, span: number) => {
      if (span <= 0) return 0;
      return ((val % span) + span) % span;
    };

    const measure = () => {
      loopWidth = firstGroup.offsetWidth + GAP_PX;
      if (loopWidth > 0) {
        offset = wrapOffset(offset, loopWidth);
      }
    };

    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(firstGroup);

    const tick = (ts: number) => {
      rafId = requestAnimationFrame(tick);
      if (loopWidth <= 0) return;

      const dt = lastTs ? Math.min(0.05, Math.max(0.004, (ts - lastTs) / 1000)) : 0.0167;
      lastTs = ts;

      if (!dragging) {
        const targetVel = prefersReduced || hovering ? 0 : BASE_SPEED;
        if (Math.abs(dragVelocity) > 4) {
          offset = wrapOffset(offset + dragVelocity * dt, loopWidth);
          dragVelocity *= Math.pow(0.06, dt);
        } else {
          dragVelocity = 0;
          vel += (targetVel - vel) * Math.min(1, dt * 6.5);
          if (Math.abs(vel) > 0.05) {
            offset = wrapOffset(offset + vel * dt, loopWidth);
          }
        }
      }

      track.style.transform = `translate3d(${(-offset).toFixed(2)}px, 0, 0)`;
    };

    rafId = requestAnimationFrame(tick);

    // Pause halus saat cursor hover
    const onMouseEnter = () => {
      hovering = true;
    };
    const onMouseLeave = () => {
      hovering = false;
    };

    // Support swipe touch / drag manual tanpa ganggu scroll vertikal halaman
    let activeTouch = false;
    let swipeLocked: "x" | "y" | null = null;
    let startX = 0;
    let startY = 0;
    let lastX = 0;
    let lastMoveTs = 0;
    let startOffset = 0;

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      const t = e.touches[0];
      activeTouch = true;
      swipeLocked = null;
      startX = t.clientX;
      startY = t.clientY;
      lastX = t.clientX;
      lastMoveTs = performance.now();
      startOffset = offset;
      dragVelocity = 0;
    };

    const onTouchMove = (e: TouchEvent) => {
      if (!activeTouch || e.touches.length !== 1) return;
      const t = e.touches[0];
      const dx = t.clientX - startX;
      const dy = t.clientY - startY;

      if (!swipeLocked) {
        if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
        swipeLocked = Math.abs(dx) >= Math.abs(dy) ? "x" : "y";
        if (swipeLocked === "x") {
          dragging = true;
          vel = 0;
        }
      }

      if (swipeLocked !== "x") return;
      e.preventDefault();

      const now = performance.now();
      const dtSec = Math.max(0.008, (now - lastMoveTs) / 1000);
      const stepDx = t.clientX - lastX;
      dragVelocity = (-stepDx / dtSec) * 0.55;
      lastX = t.clientX;
      lastMoveTs = now;

      offset = wrapOffset(startOffset - dx, loopWidth);
      track.style.transform = `translate3d(${(-offset).toFixed(2)}px, 0, 0)`;
    };

    const onTouchEnd = () => {
      if (!activeTouch) return;
      activeTouch = false;
      if (dragging) {
        dragging = false;
        suppressClickUntilRef.current = performance.now() + 260;
      }
      swipeLocked = null;
    };

    wrap.addEventListener("mouseenter", onMouseEnter);
    wrap.addEventListener("mouseleave", onMouseLeave);
    wrap.addEventListener("touchstart", onTouchStart, { passive: true });
    wrap.addEventListener("touchmove", onTouchMove, { passive: false });
    wrap.addEventListener("touchend", onTouchEnd, { passive: true });
    wrap.addEventListener("touchcancel", onTouchEnd, { passive: true });

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      wrap.removeEventListener("mouseenter", onMouseEnter);
      wrap.removeEventListener("mouseleave", onMouseLeave);
      wrap.removeEventListener("touchstart", onTouchStart);
      wrap.removeEventListener("touchmove", onTouchMove);
      wrap.removeEventListener("touchend", onTouchEnd);
      wrap.removeEventListener("touchcancel", onTouchEnd);
    };
  }, [items.length]);

  const renderCard = (menu: MenuItem, dupPrefix: string) => {
    const src = mediaUrl(menu.media_id);
    const inCartQty = qtyByMenuId.get(menu.id) || 0;
    return (
      <button
        key={`${dupPrefix}-${menu.id}`}
        type="button"
        onClick={() => {
          if (performance.now() < suppressClickUntilRef.current) return;
          onSelect(menu);
        }}
        className="tm-card-lift group relative h-44 w-48 shrink-0 overflow-hidden rounded-2xl border border-white/18 bg-[#1E110A] text-left shadow-[0_14px_30px_rgba(10,4,1,0.46)] hover:border-[#F59E0B]/70 sm:h-48 sm:w-52"
      >
        {src && (
          <img
            src={src}
            alt={menu.nama}
            loading="lazy"
            draggable={false}
            className="absolute inset-0 h-full w-full object-cover transition duration-500 group-hover:scale-110"
          />
        )}
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#160B06] via-[#160B06]/35 to-black/10" />

        <div className="absolute left-2.5 top-2.5 flex items-center gap-1">
          {menu.bisa_pedas && (
            <span className="inline-flex items-center gap-0.5 rounded-lg border border-orange-300/25 bg-[#C2410C]/88 px-2 py-0.5 text-[10px] font-extrabold text-white shadow-xs backdrop-blur-xs">
              <Flame className="h-2.5 w-2.5" /> Pedas
            </span>
          )}
        </div>

        {inCartQty > 0 && (
          <span
            key={`feat-${dupPrefix}-${menu.id}-${inCartQty}`}
            className="tm-pop-bump tabular absolute right-2.5 top-2.5 flex h-6 min-w-6 items-center justify-center rounded-full bg-[#15803D] px-1.5 text-[11px] font-black text-white shadow-md ring-2 ring-[#160B06]"
          >
            {inCartQty}
          </span>
        )}

        <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 p-3">
          <div className="min-w-0 flex-1">
            <p className="font-display truncate text-sm font-bold leading-snug text-[#FFF8EE] drop-shadow-xs sm:text-[15px]">
              {menu.nama}
            </p>
            <span className="tabular mt-0.5 block text-xs font-extrabold text-[#FBBF24]">
              {formatRupiah(menu.harga)}
            </span>
          </div>
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#FBBF24] to-[#D97706] text-[#2A1810] shadow-md transition duration-200 group-hover:scale-110">
            <Plus className="h-4 w-4" strokeWidth={2.7} />
          </span>
        </div>
      </button>
    );
  };

  return (
    <div
      ref={wrapRef}
      className="tm-marquee-mask -mx-4 overflow-hidden py-1.5 select-none sm:mx-0"
    >
      <div
        ref={trackRef}
        className="flex w-max items-stretch gap-3 will-change-transform"
      >
        <div ref={firstGroupRef} className="flex shrink-0 items-stretch gap-3">
          {items.map((menu) => renderCard(menu, "a"))}
        </div>
        <div aria-hidden="true" className="flex shrink-0 items-stretch gap-3">
          {items.map((menu) => renderCard(menu, "b"))}
        </div>
      </div>
    </div>
  );
}
