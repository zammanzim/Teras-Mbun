import { useEffect, useRef, useState } from "react";
import { Flame, Plus } from "lucide-react";
import { formatRupiah, mediaUrl, type MenuItem } from "../../../shared/types";

interface PopularCarouselProps {
  items: MenuItem[];
  qtyByMenuId: Map<number, number>;
  onSelect: (menu: MenuItem) => void;
}

/**
 * Ultra-ringan Infinite Slow Carousel (0 JS per frame, 0 backdrop-blur, 0 mask-image):
 * - Berjalan murni di CSS compositor thread (@keyframes tmMarquee: translate3d 0 -> -50%)
 * - Otomatis pause lewat IntersectionObserver saat sudah ter-scroll lewat layar atau tab tidak aktif
 * - Hover mouse / sentuhan jari otomatis pause sementara supaya gampang diklik
 */
export function PopularCarousel({ items, qtyByMenuId, onSelect }: PopularCarouselProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [paused, setPaused] = useState(false);
  const [inView, setInView] = useState(true);
  const [docHidden, setDocHidden] = useState(false);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) setInView(entry.isIntersecting);
      },
      { rootMargin: "80px 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    const onVis = () => setDocHidden(document.hidden);
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  const isPaused = paused || !inView || docHidden;

  const renderCard = (menu: MenuItem, dupPrefix: string) => {
    const src = mediaUrl(menu.media_id);
    const inCartQty = qtyByMenuId.get(menu.id) || 0;
    return (
      <button
        key={`${dupPrefix}-${menu.id}`}
        type="button"
        onClick={() => onSelect(menu)}
        className="tm-card-lift group relative h-44 w-48 shrink-0 overflow-hidden rounded-2xl border border-white/16 bg-[#1B0F09] text-left shadow-[0_10px_22px_rgba(8,3,1,0.44)] hover:border-[#F59E0B]/70 sm:h-48 sm:w-52"
      >
        {src && (
          <img
            src={src}
            alt={menu.nama}
            loading="lazy"
            decoding="async"
            draggable={false}
            className="absolute inset-0 h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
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
      onTouchStart={() => setPaused(true)}
      onTouchEnd={() => setPaused(false)}
      onTouchCancel={() => setPaused(false)}
      className={`tm-marquee-wrap -mx-4 overflow-hidden py-1.5 select-none sm:mx-0 sm:rounded-2xl ${
        isPaused ? "is-paused" : ""
      }`}
    >
      <div className="tm-marquee-track">
        <div className="flex shrink-0 items-stretch gap-3 pr-3">
          {items.map((menu) => renderCard(menu, "a"))}
        </div>
        <div aria-hidden="true" className="flex shrink-0 items-stretch gap-3 pr-3">
          {items.map((menu) => renderCard(menu, "b"))}
        </div>
      </div>
    </div>
  );
}
