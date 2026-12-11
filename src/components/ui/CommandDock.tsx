import { useCallback, useEffect, useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { useLocation, useNavigate } from "react-router-dom";
import { ReceiptText, Search, ShoppingBag, UtensilsCrossed } from "lucide-react";

type DockSlotKey = "menu" | "search" | "cart" | "orders";

interface CommandDockProps {
  cartCount?: number;
  savedOrderCount?: number;
  searchOpen?: boolean;
  cartOpen?: boolean;
  onOpenSearch?: () => void;
  onOpenCart?: () => void;
}

const COMPACT_SX = 0.8;
const COMPACT_SY = 0.82;
const COMPACT_TY = 5;

/**
 * Floating Mobile Command Dock — 100% GPU-composited (adaptasi MobileBottomNav osistarpanone):
 * - Expanded (atas / scroll naik): ikon + label
 * - Compact (scroll turun): menyusut mulus pakai scale3d tanpa layout reflow
 * - Gliding Pill elastis + 60fps Hold-Scrub antar tombol + 2D Edge Rubber-Band!
 */
export function CommandDock({
  cartCount = 0,
  savedOrderCount = 0,
  searchOpen = false,
  cartOpen = false,
  onOpenSearch,
  onOpenCart,
}: CommandDockProps) {
  const location = useLocation();
  const navigate = useNavigate();

  const dockRef = useRef<HTMLDivElement>(null);
  const gliderRef = useRef<HTMLDivElement>(null);
  const gliderBodyRef = useRef<HTMLSpanElement>(null);
  const compactRef = useRef(false);
  const badgePopKeyRef = useRef(cartCount);

  const glideRef = useRef({
    ready: false,
    scrubbing: false,
    left: 0,
    width: 0,
    key: "" as string,
    timer: 0,
  });

  const isOrdersPage = location.pathname.startsWith("/pesanan");
  const activeKey: DockSlotKey = cartOpen
    ? "cart"
    : searchOpen
      ? "search"
      : isOrdersPage
        ? "orders"
        : "menu";

  const setCompactDom = useCallback((next: boolean) => {
    if (compactRef.current === next) return;
    compactRef.current = next;
    const dock = dockRef.current;
    if (!dock) return;
    if (!dock.classList.contains("is-edge-tug")) {
      dock.style.transformOrigin = "";
    }
    dock.classList.toggle("is-compact", next);
  }, []);

  const syncGlider = useCallback(
    (animate: boolean) => {
      const dock = dockRef.current;
      const glider = gliderRef.current;
      const st = glideRef.current;
      if (!dock || !glider || st.scrubbing) return;

      const targetEl = dock.querySelector<HTMLElement>(`[data-dock-key="${activeKey}"]`);
      if (!targetEl || targetEl.offsetWidth <= 0) return;

      const destLeft = targetEl.offsetLeft;
      const destWidth = targetEl.offsetWidth;
      const moved = st.ready && Math.abs(destLeft - st.left) > 2;
      const isAccent = activeKey === "cart";

      glider.classList.toggle("is-accent", isAccent);
      if (!animate) glider.classList.add("is-scrubbing");

      if (Math.abs(destWidth - st.width) > 0.5) {
        glider.style.width = `${destWidth}px`;
      }
      glider.style.transform = `translate3d(${destLeft}px, 0, 0)`;
      glider.style.opacity = "1";

      if (!animate) {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            if (!glideRef.current.scrubbing) glider.classList.remove("is-scrubbing");
          });
        });
      } else if (moved) {
        glider.classList.remove("is-gliding");
        requestAnimationFrame(() => {
          if (!glideRef.current.scrubbing) glider.classList.add("is-gliding");
        });
        window.clearTimeout(st.timer);
        st.timer = window.setTimeout(() => glider.classList.remove("is-gliding"), 380);
      }

      st.ready = true;
      st.left = destLeft;
      st.width = destWidth;
      st.key = activeKey;
    },
    [activeKey],
  );

  useLayoutEffect(() => {
    syncGlider(glideRef.current.ready);
  }, [syncGlider]);

  useEffect(() => {
    let timer = 0;
    const onResize = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => syncGlider(false), 80);
    };
    window.addEventListener("resize", onResize, { passive: true });
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("resize", onResize);
    };
  }, [syncGlider]);

  useEffect(() => {
    setCompactDom(false);
  }, [location.pathname, searchOpen, cartOpen, setCompactDom]);

  // Saat item baru ditambahkan ke keranjang -> expand dock sebentar biar badge terlihat
  useEffect(() => {
    if (cartCount > badgePopKeyRef.current) {
      setCompactDom(false);
    }
    badgePopKeyRef.current = cartCount;
  }, [cartCount, setCompactDom]);

  // Scroll morph GPU-only (0 layout reads, 0 React re-render)
  useEffect(() => {
    let lastY = Math.max(0, window.scrollY || 0);
    let accum = 0;
    let dir = 0;
    let rafId = 0;

    const onScroll = () => {
      if (rafId) return;
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        const y = Math.max(0, window.scrollY || 0);
        if (y <= 28) {
          setCompactDom(false);
          lastY = y;
          accum = 0;
          dir = 0;
          return;
        }
        const dy = y - lastY;
        if (Math.abs(dy) < 0.5) return;
        const nextDir = dy > 0 ? 1 : -1;
        accum = nextDir === dir ? accum + Math.abs(dy) : Math.abs(dy);
        dir = nextDir;
        lastY = y;

        if (!glideRef.current.scrubbing && !searchOpen && !cartOpen) {
          if (dir === 1 && y > 64 && accum >= 22) setCompactDom(true);
          else if (dir === -1 && accum >= 24) setCompactDom(false);
        }
      });
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", onScroll);
    };
  }, [searchOpen, cartOpen, setCompactDom]);

  const activateSlot = useCallback(
    (key: DockSlotKey) => {
      if (key === "menu") {
        if (location.pathname !== "/") navigate("/");
        else window.scrollTo({ top: 0, behavior: "smooth" });
      } else if (key === "search") {
        if (onOpenSearch) onOpenSearch();
        else navigate("/");
      } else if (key === "cart") {
        if (onOpenCart) onOpenCart();
        else navigate("/");
      } else if (key === "orders") {
        if (!location.pathname.startsWith("/pesanan")) navigate("/pesanan");
        else window.scrollTo({ top: 0, behavior: "smooth" });
      }
    },
    [location.pathname, navigate, onOpenSearch, onOpenCart],
  );

  // Hold-Scrub 60fps + 2D Edge Rubber-Band (1:1 konsep MobileBottomNav)
  useEffect(() => {
    const dockEl = dockRef.current;
    if (!dockEl) return;

    const st = glideRef.current;
    let activePointerId: number | null = null;
    let holdTimer = 0;
    let rafId = 0;

    let startX = 0;
    let startY = 0;
    let lastX = 0;
    let latestX = 0;
    let latestY = 0;
    let latestVx = 0;
    let lastTime = 0;
    let lastFrameTs = 0;
    let smoothRelX = 0;
    let smoothRelY = 0;
    let smoothVx = 0;
    let currentCenter = 0;
    let currentY = 0;

    let cachedRectLeft = 0;
    let cachedRectTop = 0;
    let cachedScaleX = 1;
    let cachedScaleY = 1;
    let cachedDockWidth = 0;
    let cachedDockHeight = 60;
    let baseGliderWidth = 64;
    let gliderHeight = 46;
    let baseDockSx = 1;
    let baseDockSy = 1;
    let baseDockTy = 0;

    interface SlotGeo {
      el: HTMLElement;
      key: DockSlotKey;
      left: number;
      width: number;
      center: number;
      isAccent: boolean;
    }

    let cachedSlots: SlotGeo[] = [];
    let focusedSlot: SlotGeo | null = null;
    let suppressClickUntil = 0;

    const rubber = (dist: number, max: number) =>
      max * Math.tanh(dist / Math.max(1, max * 2.35));

    const resetEdgeTug = () => {
      dockEl.classList.remove("is-edge-tug");
      dockEl.style.transform = "";
    };

    const snapshotGeometry = () => {
      const gliderEl = gliderRef.current;
      const isCmp = compactRef.current;
      baseDockSx = isCmp ? COMPACT_SX : 1;
      baseDockSy = isCmp ? COMPACT_SY : 1;
      baseDockTy = isCmp ? COMPACT_TY : 0;

      const rect = dockEl.getBoundingClientRect();
      const layoutW = dockEl.offsetWidth || rect.width || 1;
      const layoutH = dockEl.offsetHeight || rect.height || 1;

      cachedScaleX = rect.width > 0 ? layoutW / rect.width : 1;
      cachedScaleY = rect.height > 0 ? layoutH / rect.height : 1;
      cachedRectLeft = rect.left + (dockEl.clientLeft || 0) / cachedScaleX;
      cachedRectTop = rect.top + (dockEl.clientTop || 0) / cachedScaleY;
      cachedDockWidth = dockEl.clientWidth || layoutW;
      cachedDockHeight = dockEl.clientHeight || layoutH;

      cachedSlots = Array.from(dockEl.querySelectorAll<HTMLElement>("[data-dock-key]")).map(
        (el) => {
          const key = (el.dataset.dockKey || "menu") as DockSlotKey;
          const left = el.offsetLeft;
          const width = el.offsetWidth;
          return {
            el,
            key,
            left,
            width,
            center: left + width * 0.5,
            isAccent: key === "cart",
          };
        },
      );

      const gTop = gliderEl?.offsetTop || 5;
      gliderHeight = gliderEl?.offsetHeight || Math.max(34, cachedDockHeight - gTop * 2);
      baseGliderWidth = st.width || cachedSlots[0]?.width || 64;
      if (gliderEl && baseGliderWidth > 0) gliderEl.style.width = `${baseGliderWidth}px`;
    };

    const flushFrame = (ts: number) => {
      rafId = 0;
      const gliderEl = gliderRef.current;
      const gliderBodyEl = gliderBodyRef.current;
      if (!st.scrubbing || !gliderEl || !gliderBodyEl || !cachedSlots.length) return;

      const now = ts || performance.now();
      const dt = lastFrameTs ? Math.min(42, Math.max(5, now - lastFrameTs)) : 16.67;
      lastFrameTs = now;

      const targetRelX = (latestX - cachedRectLeft) * cachedScaleX;
      const targetRelY = (latestY - cachedRectTop) * cachedScaleY;
      const alpha = 1 - Math.pow(1 - 0.42, dt / 16.67);
      const prevSmoothX = smoothRelX;
      smoothRelX += (targetRelX - smoothRelX) * alpha;
      smoothRelY += (targetRelY - smoothRelY) * alpha;
      smoothVx = (smoothRelX - prevSmoothX) / dt;
      latestVx *= 0.84;

      let nearest = cachedSlots[0];
      let bestDist = Math.abs(smoothRelX - nearest.center);
      for (let i = 1; i < cachedSlots.length; i++) {
        const d = Math.abs(smoothRelX - cachedSlots[i].center);
        if (d < bestDist) {
          bestDist = d;
          nearest = cachedSlots[i];
        }
      }

      if (!focusedSlot) {
        nearest.el.classList.add("scrub-focus");
        focusedSlot = nearest;
      } else if (nearest !== focusedSlot) {
        const curDist = Math.abs(smoothRelX - focusedSlot.center);
        if (curDist - bestDist > 4) {
          focusedSlot.el.classList.remove("scrub-focus");
          nearest.el.classList.add("scrub-focus");
          focusedSlot = nearest;
        }
      }

      gliderEl.classList.toggle("is-accent", Boolean(focusedSlot?.isAccent));

      const firstSlot = cachedSlots[0];
      const lastSlot = cachedSlots[cachedSlots.length - 1];
      const refW = nearest.width || baseGliderWidth;

      let baseCenterX = smoothRelX;
      let edgeSquishX = 0;
      let edgeSquishY = 0;
      let tugX = 0;
      let tugY = 0;
      let tugStretchX = 0;
      let tugStretchY = 0;
      let gliderY = 0;
      let originX = "center";
      let originY = "bottom";

      if (firstSlot && lastSlot) {
        const overLeft = firstSlot.center - smoothRelX;
        const overRight = smoothRelX - lastSlot.center;
        if (overLeft > 0) {
          edgeSquishX = Math.min(0.2, Math.tanh(overLeft / 60) * 0.2);
          const effW = refW * (1 - edgeSquishX);
          const maxShift = Math.max(2, firstSlot.left - 1) + (refW - effW) * 0.5;
          baseCenterX = firstSlot.center - rubber(overLeft, maxShift);
          tugX = -rubber(overLeft, 9);
          tugStretchX = Math.min(0.03, Math.tanh(overLeft / 90) * 0.03);
          originX = "right";
        } else if (overRight > 0) {
          edgeSquishX = Math.min(0.2, Math.tanh(overRight / 60) * 0.2);
          const effW = refW * (1 - edgeSquishX);
          const maxShift =
            Math.max(2, cachedDockWidth - (lastSlot.left + lastSlot.width) - 1) +
            (refW - effW) * 0.5;
          baseCenterX = lastSlot.center + rubber(overRight, maxShift);
          tugX = rubber(overRight, 9);
          tugStretchX = Math.min(0.03, Math.tanh(overRight / 90) * 0.03);
          originX = "left";
        }
      }

      const overUp = cachedDockHeight * 0.25 - smoothRelY;
      const overDown = smoothRelY - cachedDockHeight * 0.85;
      if (overUp > 0) {
        edgeSquishY = Math.min(0.14, Math.tanh(overUp / 65) * 0.14);
        gliderY = -rubber(overUp, 4.5);
        tugY = -rubber(overUp, 11);
        tugStretchY = Math.min(0.065, Math.tanh(overUp / 85) * 0.065);
        originY = "bottom";
      } else if (overDown > 0) {
        edgeSquishY = Math.min(0.08, Math.tanh(overDown / 65) * 0.08);
        gliderY = rubber(overDown, 2.5);
        tugY = rubber(overDown, 3.5);
        tugStretchY = Math.min(0.025, Math.tanh(overDown / 85) * 0.025);
        originY = "top";
      }

      if (Math.abs(tugX) > 0.05 || Math.abs(tugY) > 0.05) {
        const dockSx = baseDockSx * (1 + tugStretchX - tugStretchY * 0.38);
        const dockSy = baseDockSy * (1 - tugStretchX * 0.48 + tugStretchY);
        const finalTy = baseDockTy + tugY;
        dockEl.classList.add("is-edge-tug");
        dockEl.style.transformOrigin = `${originX} ${originY}`;
        dockEl.style.transform = `translate3d(${tugX.toFixed(2)}px, ${finalTy.toFixed(2)}px, 0) scale3d(${dockSx.toFixed(4)}, ${dockSy.toFixed(4)}, 1)`;
      } else if (dockEl.classList.contains("is-edge-tug")) {
        resetEdgeTug();
      }

      const velStretch =
        Math.min(0.12, Math.abs(smoothVx + latestVx * 0.35) * 0.068) * (1 - edgeSquishX * 3);
      const targetW = refW * (1 - edgeSquishX) * (1 + edgeSquishY * 0.42) * (1 + velStretch);
      const targetH =
        gliderHeight * (1 + edgeSquishX * 0.5) * (1 - edgeSquishY * 0.72) * (1 - velStretch * 0.34);

      const sx = baseGliderWidth > 0 ? targetW / baseGliderWidth : 1;
      const sy = gliderHeight > 0 ? targetH / gliderHeight : 1;
      const tx = baseCenterX - baseGliderWidth * 0.5;

      currentCenter = baseCenterX;
      currentY = gliderY;

      gliderEl.style.opacity = "1";
      gliderEl.style.transform = `translate3d(${tx.toFixed(2)}px, ${gliderY.toFixed(2)}px, 0)`;
      gliderBodyEl.style.transform = `scale3d(${(sx * 1.03).toFixed(3)}, ${(sy * 1.03).toFixed(3)}, 1)`;

      if (
        Math.abs(targetRelX - smoothRelX) > 0.3 ||
        Math.abs(targetRelY - smoothRelY) > 0.3 ||
        Math.abs(smoothVx) > 0.015
      ) {
        rafId = requestAnimationFrame(flushFrame);
      }
    };

    const scheduleFrame = () => {
      if (!rafId) rafId = requestAnimationFrame(flushFrame);
    };

    const enterScrub = (clientX: number, clientY: number) => {
      if (st.scrubbing) return;
      if (!cachedSlots.length) snapshotGeometry();
      const gliderEl = gliderRef.current;
      if (!gliderEl || !cachedSlots.length) return;

      st.scrubbing = true;
      latestX = clientX;
      latestY = clientY;
      latestVx = 0;
      smoothVx = 0;
      currentY = 0;
      lastFrameTs = 0;
      window.clearTimeout(st.timer);

      const fingerRelX = (clientX - cachedRectLeft) * cachedScaleX;
      smoothRelX = st.ready && st.width > 0 ? (st.left + st.width * 0.5) * 0.52 + fingerRelX * 0.48 : fingerRelX;
      smoothRelY = cachedDockHeight * 0.5;

      dockEl.classList.add("is-scrub-mode");
      gliderEl.classList.remove("is-gliding");
      gliderEl.classList.add("is-scrubbing");

      if (activePointerId !== null) {
        try {
          dockEl.setPointerCapture(activePointerId);
        } catch {
          // ignore
        }
      }
      scheduleFrame();
    };

    const finishInteraction = (e: PointerEvent, cancelled: boolean) => {
      if (activePointerId === null || e.pointerId !== activePointerId) return;
      window.clearTimeout(holdTimer);
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      const pid = activePointerId;
      activePointerId = null;
      if (!st.scrubbing) return;

      st.scrubbing = false;
      suppressClickUntil = performance.now() + 340;
      try {
        if (dockEl.hasPointerCapture(pid)) dockEl.releasePointerCapture(pid);
      } catch {
        // ignore
      }

      focusedSlot?.el.classList.remove("scrub-focus");
      dockEl.classList.remove("is-scrub-mode");
      resetEdgeTug();

      const chosen = !cancelled ? focusedSlot : null;
      focusedSlot = null;

      const gliderEl = gliderRef.current;
      const gliderBodyEl = gliderBodyRef.current;
      if (!gliderEl || !gliderBodyEl) return;

      if (!chosen) {
        gliderEl.classList.remove("is-scrubbing");
        gliderBodyEl.style.transform = "";
        syncGlider(true);
        return;
      }

      const startSettleLeft = currentCenter - chosen.width * 0.5;
      gliderEl.style.width = `${chosen.width}px`;
      gliderEl.style.transform = `translate3d(${startSettleLeft.toFixed(1)}px, ${currentY.toFixed(1)}px, 0)`;
      gliderEl.classList.toggle("is-accent", chosen.isAccent);

      requestAnimationFrame(() => {
        gliderEl.classList.remove("is-scrubbing");
        gliderBodyEl.style.transform = "";
        gliderEl.style.transform = `translate3d(${chosen.left}px, 0, 0)`;
      });

      st.left = chosen.left;
      st.width = chosen.width;
      st.key = chosen.key;
      st.ready = true;
      activateSlot(chosen.key);
    };

    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      activePointerId = e.pointerId;
      startX = e.clientX;
      startY = e.clientY;
      lastX = e.clientX;
      latestX = e.clientX;
      latestY = e.clientY;
      latestVx = 0;
      lastTime = performance.now();
      focusedSlot = null;
      dockEl.style.transformOrigin = "";
      snapshotGeometry();

      window.clearTimeout(holdTimer);
      holdTimer = window.setTimeout(() => {
        if (activePointerId !== null) enterScrub(latestX, latestY);
      }, 115);
    };

    const onPointerMove = (e: PointerEvent) => {
      if (activePointerId === null || e.pointerId !== activePointerId) return;
      const now = performance.now();
      const dt = Math.max(8, now - lastTime);
      latestVx = ((e.clientX - lastX) * cachedScaleX) / dt;
      lastX = e.clientX;
      latestX = e.clientX;
      latestY = e.clientY;
      lastTime = now;

      if (!st.scrubbing && (Math.abs(e.clientX - startX) > 6 || Math.abs(e.clientY - startY) > 7)) {
        window.clearTimeout(holdTimer);
        enterScrub(e.clientX, e.clientY);
        return;
      }
      if (st.scrubbing) scheduleFrame();
    };

    const onClickCapture = (e: MouseEvent) => {
      if (performance.now() < suppressClickUntil) {
        e.preventDefault();
        e.stopPropagation();
      }
    };

    const onPointerUp = (e: PointerEvent) => finishInteraction(e, false);
    const onPointerCancel = (e: PointerEvent) => finishInteraction(e, true);

    dockEl.addEventListener("pointerdown", onPointerDown);
    dockEl.addEventListener("pointermove", onPointerMove, { passive: true });
    dockEl.addEventListener("pointerup", onPointerUp, { passive: true });
    dockEl.addEventListener("pointercancel", onPointerCancel, { passive: true });
    dockEl.addEventListener("click", onClickCapture, true);

    return () => {
      window.clearTimeout(holdTimer);
      if (rafId) cancelAnimationFrame(rafId);
      dockEl.removeEventListener("pointerdown", onPointerDown);
      dockEl.removeEventListener("pointermove", onPointerMove);
      dockEl.removeEventListener("pointerup", onPointerUp);
      dockEl.removeEventListener("pointercancel", onPointerCancel);
      dockEl.removeEventListener("click", onClickCapture, true);
    };
  }, [activateSlot, syncGlider]);

  const slots: Array<{
    key: DockSlotKey;
    label: string;
    icon: typeof UtensilsCrossed;
    badge?: number;
    accent?: boolean;
  }> = [
    { key: "menu", label: "Menu", icon: UtensilsCrossed },
    { key: "search", label: "Cari", icon: Search },
    { key: "cart", label: "Keranjang", icon: ShoppingBag, badge: cartCount, accent: true },
    { key: "orders", label: "Pesanan", icon: ReceiptText, badge: savedOrderCount },
  ];

  if (typeof document === "undefined") return null;

  return createPortal(
    <nav aria-label="Navigasi cepat" className="tm-dock-wrap no-print sm:hidden">
      <div ref={dockRef} className="tm-dock">
        <div ref={gliderRef} className="tm-dock-glider" aria-hidden="true">
          <span ref={gliderBodyRef} className="tm-dock-glider-body" />
        </div>

        {slots.map((s) => {
          const Icon = s.icon;
          const isActive = activeKey === s.key;
          return (
            <button
              key={s.key}
              type="button"
              data-dock-key={s.key}
              onClick={() => activateSlot(s.key)}
              className={`tm-dock-slot ${isActive ? "is-active" : ""} ${s.accent ? "is-accent-slot" : ""}`}
            >
              <span className="relative flex items-center justify-center">
                <Icon className="tm-dock-ico" strokeWidth={2.3} />
                {typeof s.badge === "number" && s.badge > 0 && (
                  <span
                    key={`${s.key}-${s.badge}`}
                    className={`tm-pop-bump tabular absolute -right-2.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[9.5px] font-black shadow-xs ${
                      s.accent
                        ? "bg-[#C2410C] text-white ring-2 ring-[#22140C]"
                        : "bg-[#F59E0B] text-[#2A1810] ring-2 ring-[#22140C]"
                    }`}
                  >
                    {s.badge}
                  </span>
                )}
              </span>
              <span className="tm-dock-lbl">{s.label}</span>
            </button>
          );
        })}
      </div>
    </nav>,
    document.body,
  );
}
