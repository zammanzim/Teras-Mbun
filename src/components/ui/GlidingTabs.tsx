import { useCallback, useEffect, useLayoutEffect, useRef } from "react";
import type { LucideIcon } from "lucide-react";

export interface GlidingTabItem<T extends string = string> {
  key: T;
  label: string;
  icon?: LucideIcon;
  badge?: number;
}

interface GlidingTabsProps<T extends string> {
  items: Array<GlidingTabItem<T>>;
  value: T;
  onChange: (next: T) => void;
  variant?: "glass" | "light" | "bare";
  className?: string;
}

/**
 * Tab bar dengan Gliding Pill GPU-composited (adaptasi osis-cmd-glider):
 * Pil indikator meluncur halus + efek stretch elastis setiap kali tab berpindah.
 */
export function GlidingTabs<T extends string>({
  items,
  value,
  onChange,
  variant = "glass",
  className = "",
}: GlidingTabsProps<T>) {
  const trackRef = useRef<HTMLDivElement>(null);
  const pillRef = useRef<HTMLDivElement>(null);
  const stateRef = useRef({ ready: false, left: 0, width: 0, timer: 0 });

  const syncPill = useCallback(
    (animate: boolean) => {
      const track = trackRef.current;
      const pill = pillRef.current;
      if (!track || !pill) return;

      const btn = track.querySelector<HTMLButtonElement>(`[data-glide-key="${CSS.escape(value)}"]`);
      if (!btn || btn.offsetWidth <= 0) return;

      const destLeft = btn.offsetLeft;
      const destWidth = btn.offsetWidth;
      const st = stateRef.current;
      const moved = st.ready && Math.abs(destLeft - st.left) > 2;

      if (!animate) pill.classList.add("is-instant");
      pill.style.width = `${destWidth}px`;
      pill.style.transform = `translate3d(${destLeft}px, 0, 0)`;
      pill.style.opacity = "1";

      if (!animate) {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => pill.classList.remove("is-instant"));
        });
      } else if (moved) {
        pill.classList.remove("is-gliding");
        requestAnimationFrame(() => pill.classList.add("is-gliding"));
        window.clearTimeout(st.timer);
        st.timer = window.setTimeout(() => pill.classList.remove("is-gliding"), 380);
      }

      st.ready = true;
      st.left = destLeft;
      st.width = destWidth;

      // Pastikan tab aktif terlihat nyaman di layar mobile yang bisa di-swipe
      if (animate) {
        btn.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "center" });
      }
    },
    [value],
  );

  useLayoutEffect(() => {
    syncPill(stateRef.current.ready);
  }, [syncPill, items]);

  useEffect(() => {
    let timer = 0;
    const onResize = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => syncPill(false), 70);
    };
    window.addEventListener("resize", onResize, { passive: true });
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("resize", onResize);
    };
  }, [syncPill]);

  const isGlass = variant === "glass" || variant === "bare";
  const isBare = variant === "bare";

  return (
    <div className={`no-scrollbar overflow-x-auto ${className}`}>
      <div
        ref={trackRef}
        role="tablist"
        className={`tm-glide-track ${
          isBare
            ? "is-bare"
            : isGlass
              ? "border border-white/15 bg-[#1D1009]/65 backdrop-blur-md"
              : "border border-[#E5D9C5] bg-[#F3ECE0]/90 shadow-xs"
        }`}
      >
        <div ref={pillRef} className="tm-glide-pill" aria-hidden="true">
          <span
            className={`tm-glide-pill-body ${
              isGlass
                ? "bg-gradient-to-r from-[#F59E0B] to-[#FBBF24] shadow-[0_4px_14px_rgba(245,158,11,0.38)]"
                : "bg-gradient-to-r from-[#C2410C] to-[#EA580C] shadow-[0_4px_12px_rgba(194,65,12,0.3)]"
            }`}
          />
        </div>

        {items.map((item) => {
          const active = item.key === value;
          const Icon = item.icon;
          return (
            <button
              key={item.key}
              type="button"
              role="tab"
              aria-selected={active}
              data-glide-key={item.key}
              onClick={() => onChange(item.key)}
              className={`relative z-10 inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-extrabold transition-colors duration-150 ${
                active
                  ? isGlass
                    ? "text-[#2A1810]"
                    : "text-white"
                  : isGlass
                    ? "text-[#FFF8EE]/80 hover:text-white"
                    : "text-[#6E5A4B] hover:text-[#2A1810]"
              }`}
            >
              {Icon && <Icon className="h-3.5 w-3.5 shrink-0" />}
              <span>{item.label}</span>
              {typeof item.badge === "number" && (
                <span
                  className={`tabular rounded-full px-1.5 py-0.5 text-[10px] font-black leading-none ${
                    active
                      ? isGlass
                        ? "bg-[#2A1810]/18 text-[#2A1810]"
                        : "bg-white/25 text-white"
                      : isGlass
                        ? "bg-white/14 text-[#FDE68A]"
                        : "bg-white text-[#2A1810]"
                  }`}
                >
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
