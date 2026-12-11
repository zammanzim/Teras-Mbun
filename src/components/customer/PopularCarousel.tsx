import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Flame, Plus } from "lucide-react";
import { formatRupiah, mediaUrl, type MenuItem } from "../../../shared/types";

interface PopularCarouselProps {
  items: MenuItem[];
  qtyByMenuId: Map<number, number>;
  onSelect: (menu: MenuItem) => void;
}

const AUTO_SCROLL_SPEED_PX_PER_SEC = 30;
const DRAG_THRESHOLD_PX = 6;
const MIN_BASE_ITEMS = 6;

function wrapX(val: number, setW: number): number {
  if (setW <= 0) return 0;
  const mod = ((val % setW) + setW) % setW;
  return mod === 0 ? 0 : mod - setW;
}

/**
 * Interactive Infinite Slow Carousel (GPU compositor-only saat idle, 0 backdrop-blur):
 * - Saat idle berjalan murni di compositor via Web Animations API (0 JS per frame)
 * - Bisa digeser bebas ke kanan & kiri oleh user:
 *   1. Swipe jari di HP (tetap mulus scroll vertikal halaman via touch-action: pan-y + momentum glide)
 *   2. Drag klik-geser pakai mouse di desktop
 *   3. Horizontal 2-finger trackpad / wheel
 *   4. Tombol panah kiri/kanan halus di desktop
 * - Otomatis pause saat di luar layar (IntersectionObserver), tab hidden, atau hover mouse
 */
export function PopularCarousel({ items, qtyByMenuId, onSelect }: PopularCarouselProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const firstSetRef = useRef<HTMLDivElement>(null);

  const [isDragging, setIsDragging] = useState(false);

  // Refs untuk state animasi tanpa memicu re-render React
  const setWRef = useRef(0);
  const xRef = useRef(0);
  const animRef = useRef<Animation | null>(null);
  const animStartXRef = useRef(0);
  const animDurRef = useRef(36000);
  const momentumRafRef = useRef<number | null>(null);
  const nudgeRafRef = useRef<number | null>(null);
  const resumeTimerRef = useRef<number | null>(null);

  const inViewRef = useRef(true);
  const docHiddenRef = useRef(false);
  const isHoveringRef = useRef(false);
  const isInteractingRef = useRef(false);
  const didDragRef = useRef(false);
  const reducedMotionRef = useRef(false);

  // Pastikan 1 set selalu cukup lebar (>= 6 kartu) sehingga 3 salinan tak pernah kosong di layar lebar
  const baseItems = useMemo(() => {
    if (items.length === 0) return [];
    const out: MenuItem[] = [];
    while (out.length < Math.max(items.length, MIN_BASE_ITEMS)) {
      out.push(...items);
    }
    return out;
  }, [items]);

  const applyTransform = (nextX: number) => {
    const track = trackRef.current;
    const setW = setWRef.current;
    const wrapped = wrapX(nextX, setW);
    xRef.current = wrapped;
    if (track) {
      track.style.transform = `translate3d(${wrapped}px, 0, 0)`;
    }
  };

  const clearTimersAndRafs = () => {
    if (resumeTimerRef.current !== null) {
      window.clearTimeout(resumeTimerRef.current);
      resumeTimerRef.current = null;
    }
    if (momentumRafRef.current !== null) {
      window.cancelAnimationFrame(momentumRafRef.current);
      momentumRafRef.current = null;
    }
    if (nudgeRafRef.current !== null) {
      window.cancelAnimationFrame(nudgeRafRef.current);
      nudgeRafRef.current = null;
    }
  };

  const freezeAutoScroll = () => {
    const anim = animRef.current;
    const setW = setWRef.current;
    if (anim && setW > 0) {
      const ct = typeof anim.currentTime === "number" ? anim.currentTime : 0;
      const dur = animDurRef.current || 1;
      const moved = ((ct % dur) / dur) * setW;
      xRef.current = wrapX(animStartXRef.current - moved, setW);
      anim.cancel();
      animRef.current = null;
    }
    const track = trackRef.current;
    if (track) {
      track.style.transform = `translate3d(${xRef.current}px, 0, 0)`;
    }
  };

  const startAutoScroll = () => {
    const track = trackRef.current;
    const setW = setWRef.current;
    if (!track || setW <= 0 || typeof track.animate !== "function") return;
    if (
      reducedMotionRef.current ||
      !inViewRef.current ||
      docHiddenRef.current ||
      isHoveringRef.current ||
      isInteractingRef.current ||
      momentumRafRef.current !== null ||
      nudgeRafRef.current !== null
    ) {
      return;
    }

    if (animRef.current) {
      if (animRef.current.playState === "paused") {
        animRef.current.play();
        return;
      }
      if (animRef.current.playState === "running") {
        return;
      }
      animRef.current.cancel();
      animRef.current = null;
    }

    const startX = wrapX(xRef.current, setW);
    xRef.current = startX;
    const durationMs = Math.max(8000, Math.round((setW / AUTO_SCROLL_SPEED_PX_PER_SEC) * 1000));
    animStartXRef.current = startX;
    animDurRef.current = durationMs;

    animRef.current = track.animate(
      [
        { transform: `translate3d(${startX}px, 0, 0)` },
        { transform: `translate3d(${startX - setW}px, 0, 0)` },
      ],
      {
        duration: durationMs,
        iterations: Infinity,
        easing: "linear",
      },
    );
  };

  const pauseAutoScroll = () => {
    if (animRef.current && animRef.current.playState === "running") {
      animRef.current.pause();
    }
  };

  const scheduleResume = (delayMs = 1100) => {
    if (resumeTimerRef.current !== null) {
      window.clearTimeout(resumeTimerRef.current);
    }
    resumeTimerRef.current = window.setTimeout(() => {
      resumeTimerRef.current = null;
      startAutoScroll();
    }, delayMs);
  };

  const startMomentum = (initialVxPxPerMs: number) => {
    if (momentumRafRef.current !== null) {
      window.cancelAnimationFrame(momentumRafRef.current);
    }
    // Clamp kecepatan maksimum agar tetap terasa natural
    let vx = Math.max(-2.4, Math.min(2.4, initialVxPxPerMs));
    let lastTs = performance.now();

    const step = (now: number) => {
      const dt = Math.min(34, Math.max(1, now - lastTs));
      lastTs = now;

      applyTransform(xRef.current + vx * dt);
      vx *= Math.pow(0.92, dt / 16);

      if (Math.abs(vx) > 0.03) {
        momentumRafRef.current = window.requestAnimationFrame(step);
      } else {
        momentumRafRef.current = null;
        scheduleResume(1000);
      }
    };

    momentumRafRef.current = window.requestAnimationFrame(step);
  };

  // Nudge halus ±1 kartu untuk tombol panah kiri/kanan di desktop
  const nudgeBy = (deltaPx: number) => {
    clearTimersAndRafs();
    freezeAutoScroll();
    const startX = xRef.current;
    const duration = 300;
    const startTs = performance.now();

    const step = (now: number) => {
      const t = Math.min(1, (now - startTs) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      applyTransform(startX + deltaPx * eased);
      if (t < 1) {
        nudgeRafRef.current = window.requestAnimationFrame(step);
      } else {
        nudgeRafRef.current = null;
        scheduleResume(1400);
      }
    };

    nudgeRafRef.current = window.requestAnimationFrame(step);
  };

  // Lifecycle: prefers-reduced-motion, ResizeObserver, IntersectionObserver, visibilitychange
  useEffect(() => {
    reducedMotionRef.current =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const firstSet = firstSetRef.current;
    const wrap = wrapRef.current;
    if (!firstSet || !wrap) return;

    const measureAndSync = () => {
      const w = firstSet.getBoundingClientRect().width;
      if (w <= 0) return;
      const wasRunning = animRef.current?.playState === "running";
      if (animRef.current) {
        freezeAutoScroll();
      }
      setWRef.current = w;
      applyTransform(xRef.current);
      if (wasRunning || (!isInteractingRef.current && !isHoveringRef.current)) {
        startAutoScroll();
      }
    };

    measureAndSync();

    const ro =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(() => measureAndSync())
        : null;
    ro?.observe(firstSet);

    const io =
      typeof IntersectionObserver !== "undefined"
        ? new IntersectionObserver(
            (entries) => {
              const visible = Boolean(entries[0]?.isIntersecting);
              inViewRef.current = visible;
              if (visible) {
                startAutoScroll();
              } else {
                pauseAutoScroll();
              }
            },
            { rootMargin: "80px 0px" },
          )
        : null;
    io?.observe(wrap);

    const onVis = () => {
      docHiddenRef.current = document.hidden;
      if (document.hidden) {
        pauseAutoScroll();
      } else {
        startAutoScroll();
      }
    };
    document.addEventListener("visibilitychange", onVis);

    return () => {
      ro?.disconnect();
      io?.disconnect();
      document.removeEventListener("visibilitychange", onVis);
      clearTimersAndRafs();
      if (animRef.current) {
        animRef.current.cancel();
        animRef.current = null;
      }
    };
  }, [baseItems]);

  // Native touch swipe (mobile) + trackpad/horizontal wheel (laptop)
  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;

    let touchActive = false;
    let gesture: "undecided" | "horizontal" | "vertical" = "undecided";
    let startX = 0;
    let startY = 0;
    let lastX = 0;
    let lastTs = 0;
    let vx = 0;

    const onTouchStart = (e: TouchEvent) => {
      const t = e.touches[0];
      if (!t) return;
      touchActive = true;
      gesture = "undecided";
      startX = t.clientX;
      startY = t.clientY;
      lastX = t.clientX;
      lastTs = performance.now();
      vx = 0;
      didDragRef.current = false;
      isInteractingRef.current = true;
      clearTimersAndRafs();
      freezeAutoScroll();
    };

    const onTouchMove = (e: TouchEvent) => {
      if (!touchActive) return;
      const t = e.touches[0];
      if (!t) return;

      if (gesture === "undecided") {
        const dx = t.clientX - startX;
        const dy = t.clientY - startY;
        if (Math.abs(dx) < DRAG_THRESHOLD_PX && Math.abs(dy) < DRAG_THRESHOLD_PX) return;
        if (Math.abs(dy) > Math.abs(dx)) {
          // Biarkan browser scroll halaman secara vertikal dengan mulus
          gesture = "vertical";
          isInteractingRef.current = false;
          return;
        }
        gesture = "horizontal";
        didDragRef.current = true;
      }

      if (gesture === "horizontal") {
        e.preventDefault();
        const now = performance.now();
        const dt = Math.max(1, now - lastTs);
        const stepX = t.clientX - lastX;
        const instantVx = stepX / dt;
        vx = vx * 0.4 + instantVx * 0.6;
        lastX = t.clientX;
        lastTs = now;
        applyTransform(xRef.current + stepX);
      }
    };

    const onTouchEnd = () => {
      if (!touchActive) return;
      touchActive = false;
      isInteractingRef.current = false;

      if (gesture === "horizontal" && Math.abs(vx) > 0.08) {
        startMomentum(vx);
      } else {
        scheduleResume(gesture === "vertical" ? 350 : 950);
      }

      if (didDragRef.current) {
        window.setTimeout(() => {
          didDragRef.current = false;
        }, 80);
      }
    };

    const onWheel = (e: WheelEvent) => {
      // Hanya tangkap scroll horizontal (trackpad 2 jari kiri/kanan atau Shift+scroll)
      const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.shiftKey ? e.deltaY : 0;
      if (delta === 0) return;

      e.preventDefault();
      clearTimersAndRafs();
      freezeAutoScroll();
      applyTransform(xRef.current - delta);
      scheduleResume(1100);
    };

    wrap.addEventListener("touchstart", onTouchStart, { passive: true });
    wrap.addEventListener("touchmove", onTouchMove, { passive: false });
    wrap.addEventListener("touchend", onTouchEnd, { passive: true });
    wrap.addEventListener("touchcancel", onTouchEnd, { passive: true });
    wrap.addEventListener("wheel", onWheel, { passive: false });

    return () => {
      wrap.removeEventListener("touchstart", onTouchStart);
      wrap.removeEventListener("touchmove", onTouchMove);
      wrap.removeEventListener("touchend", onTouchEnd);
      wrap.removeEventListener("touchcancel", onTouchEnd);
      wrap.removeEventListener("wheel", onWheel);
    };
  }, []);

  // Mouse click-and-drag untuk desktop
  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest("[data-carousel-nav]")) return;

    const startX = e.clientX;
    let lastX = e.clientX;
    let lastTs = performance.now();
    let vx = 0;

    didDragRef.current = false;
    isInteractingRef.current = true;
    clearTimersAndRafs();
    freezeAutoScroll();

    const onMouseMove = (ev: MouseEvent) => {
      if (!didDragRef.current && Math.abs(ev.clientX - startX) >= DRAG_THRESHOLD_PX) {
        didDragRef.current = true;
        setIsDragging(true);
      }
      if (!didDragRef.current) return;

      const now = performance.now();
      const dt = Math.max(1, now - lastTs);
      const stepX = ev.clientX - lastX;
      const instantVx = stepX / dt;
      vx = vx * 0.4 + instantVx * 0.6;
      lastX = ev.clientX;
      lastTs = now;
      applyTransform(xRef.current + stepX);
    };

    const onMouseUp = () => {
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
      window.removeEventListener("blur", onMouseUp);
      isInteractingRef.current = false;
      setIsDragging(false);

      if (didDragRef.current && Math.abs(vx) > 0.08) {
        startMomentum(vx);
      } else {
        scheduleResume(950);
      }

      if (didDragRef.current) {
        window.setTimeout(() => {
          didDragRef.current = false;
        }, 80);
      }
    };

    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
    window.addEventListener("blur", onMouseUp);
  };

  const renderCard = (menu: MenuItem, dupPrefix: string) => {
    const src = mediaUrl(menu.media_id);
    const inCartQty = qtyByMenuId.get(menu.id) || 0;
    return (
      <button
        key={`${dupPrefix}-${menu.id}`}
        type="button"
        onClick={() => {
          if (didDragRef.current) return;
          onSelect(menu);
        }}
        className="tm-card-lift group relative h-44 w-48 shrink-0 overflow-hidden rounded-2xl border border-white/16 bg-[#1B0F09] text-left shadow-[0_10px_22px_rgba(8,3,1,0.44)] hover:border-[#F59E0B]/70 sm:h-48 sm:w-52"
      >
        {src && (
          <img
            src={src}
            alt={menu.nama}
            loading="lazy"
            decoding="async"
            draggable={false}
            className="pointer-events-none absolute inset-0 h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
          />
        )}
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#140A05] via-[#140A05]/35 to-black/10" />

        <div className="absolute left-2.5 top-2.5 flex items-center gap-1">
          {menu.bisa_pedas && (
            <span className="inline-flex items-center gap-0.5 rounded-lg border border-orange-300/25 bg-[#C2410C]/95 px-2 py-0.5 text-[10px] font-extrabold text-white">
              <Flame className="h-2.5 w-2.5" /> Pedas
            </span>
          )}
        </div>

        {inCartQty > 0 && (
          <span
            key={`feat-${dupPrefix}-${menu.id}-${inCartQty}`}
            className="tm-pop-bump tabular absolute right-2.5 top-2.5 flex h-6 min-w-6 items-center justify-center rounded-full bg-[#15803D] px-1.5 text-[11px] font-black text-white ring-2 ring-[#140A05]"
          >
            {inCartQty}
          </span>
        )}

        <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 p-3">
          <div className="min-w-0 flex-1">
            <p className="font-display truncate text-sm font-bold leading-snug text-[#FFF8EE] sm:text-[15px]">
              {menu.nama}
            </p>
            <span className="tabular mt-0.5 block text-xs font-extrabold text-[#FBBF24]">
              {formatRupiah(menu.harga)}
            </span>
          </div>
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#FBBF24] to-[#D97706] text-[#2A1810] transition-transform duration-200 group-hover:scale-108">
            <Plus className="h-4 w-4" strokeWidth={2.7} />
          </span>
        </div>
      </button>
    );
  };

  return (
    <div
      ref={wrapRef}
      onMouseDown={handleMouseDown}
      onClickCapture={(e) => {
        if (didDragRef.current) {
          e.preventDefault();
          e.stopPropagation();
        }
      }}
      onPointerEnter={(e) => {
        if (e.pointerType !== "mouse") return;
        isHoveringRef.current = true;
        pauseAutoScroll();
      }}
      onPointerLeave={(e) => {
        if (e.pointerType !== "mouse") return;
        isHoveringRef.current = false;
        if (!isInteractingRef.current && momentumRafRef.current === null && nudgeRafRef.current === null) {
          startAutoScroll();
        }
      }}
      style={{ touchAction: "pan-y" }}
      className="group/carousel relative -mx-4 overflow-hidden py-1.5 select-none sm:mx-0 sm:rounded-2xl"
    >
      <div
        ref={trackRef}
        className={`tm-carousel-track flex w-max ${isDragging ? "cursor-grabbing" : "cursor-grab"}`}
      >
        <div ref={firstSetRef} className="flex shrink-0 items-stretch gap-3 pr-3">
          {baseItems.map((menu, i) => renderCard(menu, `a-${i}`))}
        </div>
        <div aria-hidden="true" className="flex shrink-0 items-stretch gap-3 pr-3">
          {baseItems.map((menu, i) => renderCard(menu, `b-${i}`))}
        </div>
        <div aria-hidden="true" className="flex shrink-0 items-stretch gap-3 pr-3">
          {baseItems.map((menu, i) => renderCard(menu, `c-${i}`))}
        </div>
      </div>

      {/* Tombol geser kiri/kanan halus (desktop) */}
      <button
        type="button"
        data-carousel-nav="prev"
        aria-label="Geser menu populer ke kiri"
        onClick={() => nudgeBy(220)}
        className="hidden sm:flex absolute left-2 top-1/2 z-10 h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-white/20 bg-[#1B0F09]/92 text-[#FFF8EE] shadow-[0_6px_16px_rgba(8,3,1,0.55)] opacity-85 transition-[opacity,border-color,color,transform] duration-150 hover:border-[#F59E0B]/70 hover:text-[#FBBF24] hover:opacity-100 active:scale-95"
      >
        <ChevronLeft className="h-5 w-5" />
      </button>
      <button
        type="button"
        data-carousel-nav="next"
        aria-label="Geser menu populer ke kanan"
        onClick={() => nudgeBy(-220)}
        className="hidden sm:flex absolute right-2 top-1/2 z-10 h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-white/20 bg-[#1B0F09]/92 text-[#FFF8EE] shadow-[0_6px_16px_rgba(8,3,1,0.55)] opacity-85 transition-[opacity,border-color,color,transform] duration-150 hover:border-[#F59E0B]/70 hover:text-[#FBBF24] hover:opacity-100 active:scale-95"
      >
        <ChevronRight className="h-5 w-5" />
      </button>
    </div>
  );
}
