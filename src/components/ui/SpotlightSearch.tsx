import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Check,
  CupSoda,
  Flame,
  RotateCcw,
  Search,
  Sparkles,
  UtensilsCrossed,
  X,
} from "lucide-react";
import {
  formatCategoryLabel,
  formatRupiah,
  mediaUrl,
  type MenuItem,
} from "../../../shared/types";
import { useOverlayBackClose } from "../../hooks/useOverlayBackClose";

export interface StorefrontFilters {
  onlyPromo: boolean;
  onlySpicy: boolean;
  onlyAvailable: boolean;
}

interface SpotlightSearchProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  query: string;
  onQueryChange: (q: string) => void;
  activeCat: string;
  onCatChange: (cat: string) => void;
  categories: string[];
  filters: StorefrontFilters;
  onFiltersChange: (next: StorefrontFilters) => void;
  menus: MenuItem[];
  onPickMenu: (menu: MenuItem) => void;
}

/**
 * Spotlight Command Search & Filter (Smoked Espresso Glass — adaptasi OsisSearchBar):
 * - Terbuka dengan klik pill Cari / tombol dock / Ctrl+K (⌘K)
 * - Animasi 2-fase smooth + pencarian real-time + chip filter cepat + hasil klik langsung
 */
export function SpotlightSearch({
  open,
  onOpenChange,
  query,
  onQueryChange,
  activeCat,
  onCatChange,
  categories,
  filters,
  onFiltersChange,
  menus,
  onPickMenu,
}: SpotlightSearchProps) {
  const [rendered, setRendered] = useState(open);
  const [shown, setShown] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);

  useOverlayBackClose(open, () => onOpenChange(false));

  useEffect(() => {
    if (open) {
      setRendered(true);
      return;
    }
    setShown(false);
    const t = window.setTimeout(() => setRendered(false), 190);
    return () => window.clearTimeout(t);
  }, [open]);

  useEffect(() => {
    if (!rendered || !open) return;
    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        setShown(true);
        inputRef.current?.focus();
      });
    });
    return () => {
      cancelAnimationFrame(raf1);
      if (raf2) cancelAnimationFrame(raf2);
    };
  }, [rendered, open]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        onOpenChange(!open);
        return;
      }
      if (e.key === "Escape" && open) {
        e.preventDefault();
        onOpenChange(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onOpenChange]);

  useEffect(() => {
    if (!open) return;
    document.body.style.overflow = "hidden";
    return () => {
      if (!document.querySelector(".tm-sheet.open") && !document.querySelector(".tm-modal.open")) {
        document.body.style.overflow = "";
      }
    };
  }, [open]);

  const activeFilterCount =
    (activeCat !== "semua" ? 1 : 0) +
    (filters.onlyPromo ? 1 : 0) +
    (filters.onlySpicy ? 1 : 0) +
    (filters.onlyAvailable ? 1 : 0);

  const quickMatches = useMemo(() => {
    const q = query.trim().toLowerCase();
    return menus
      .filter((m) => {
        if (activeCat !== "semua" && m.kategori !== activeCat) return false;
        if (filters.onlyPromo && !(m.harga_coret && m.harga_coret > m.harga)) return false;
        if (filters.onlySpicy && !m.bisa_pedas) return false;
        if (filters.onlyAvailable && (!m.tersedia || (m.stok != null && m.stok <= 0))) return false;
        if (q) {
          const hay = `${m.nama} ${m.deskripsi || ""} ${m.kategori}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .slice(0, 6);
  }, [menus, query, activeCat, filters]);

  function handleReset() {
    onQueryChange("");
    onCatChange("semua");
    onFiltersChange({ onlyPromo: false, onlySpicy: false, onlyAvailable: false });
  }

  if (!rendered) return null;

  return createPortal(
    <div
      className={`tm-spot-overlay no-print ${shown ? "open" : ""}`}
      role="dialog"
      aria-modal="true"
      aria-label="Cari dan Filter Menu"
      onMouseDown={(e) => {
        if (dialogRef.current && !dialogRef.current.contains(e.target as Node)) {
          onOpenChange(false);
        }
      }}
    >
      <div ref={dialogRef} className="tm-spot-dialog">
        {/* Bar Input Spotlight */}
        <div className="flex items-center gap-3 bg-[#22130B] px-4 py-3.5">
          <Search className="h-5 w-5 shrink-0 text-[#FBBF24]" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                onOpenChange(false);
              }
            }}
            placeholder="Cari Mie Jebew, Seblak, Es Teh, cireng…"
            autoComplete="off"
            className="min-w-0 flex-1 bg-transparent text-base font-bold text-[#FFF8EE] outline-none placeholder:font-medium placeholder:text-[#E7D8C9]/45"
          />
          {query && (
            <button
              type="button"
              onClick={() => {
                onQueryChange("");
                inputRef.current?.focus();
              }}
              className="tm-press flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white/12 text-[#FFF8EE] hover:bg-[#F59E0B] hover:text-[#2A1810]"
              aria-label="Hapus kata kunci"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            className="tm-press flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-white/14 bg-white/8 text-[#FFF8EE] hover:bg-[#C2410C]"
            aria-label="Tutup"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Filter Chips */}
        <div className="space-y-3 border-t border-dashed border-white/12 bg-[#160C07] px-4 py-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#FDE68A]/70">
              Filter Cepat
            </span>
            {(activeFilterCount > 0 || query.trim()) && (
              <button
                type="button"
                onClick={handleReset}
                className="tm-press inline-flex items-center gap-1 rounded-lg border border-red-400/30 bg-red-500/18 px-2.5 py-1 text-[11px] font-bold text-red-200 hover:bg-red-500/30"
              >
                <RotateCcw className="h-3 w-3" /> Reset
              </button>
            )}
          </div>

          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => onCatChange("semua")}
              className={`tm-press rounded-xl px-3 py-1.5 text-xs font-extrabold ${
                activeCat === "semua"
                  ? "bg-gradient-to-r from-[#F59E0B] to-[#FBBF24] text-[#2A1810] shadow-xs"
                  : "border border-white/12 bg-white/[0.06] text-[#E7D8C9] hover:border-[#F59E0B]/50"
              }`}
            >
              Semua Kategori
            </button>
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => onCatChange(cat)}
                className={`tm-press rounded-xl px-3 py-1.5 text-xs font-extrabold ${
                  activeCat === cat
                    ? "bg-gradient-to-r from-[#F59E0B] to-[#FBBF24] text-[#2A1810] shadow-xs"
                    : "border border-white/12 bg-white/[0.06] text-[#E7D8C9] hover:border-[#F59E0B]/50"
                }`}
              >
                {formatCategoryLabel(cat)}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => onFiltersChange({ ...filters, onlySpicy: !filters.onlySpicy })}
              className={`tm-press inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-extrabold ${
                filters.onlySpicy
                  ? "bg-[#EA580C] text-white shadow-xs"
                  : "border border-white/12 bg-white/[0.06] text-[#E7D8C9] hover:border-[#EA580C]"
              }`}
            >
              <Flame className="h-3.5 w-3.5" /> Bisa Pedas
            </button>
            <button
              type="button"
              onClick={() => onFiltersChange({ ...filters, onlyPromo: !filters.onlyPromo })}
              className={`tm-press inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-extrabold ${
                filters.onlyPromo
                  ? "bg-[#D97706] text-white shadow-xs"
                  : "border border-white/12 bg-white/[0.06] text-[#E7D8C9] hover:border-[#D97706]"
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" /> Promo
            </button>
            <button
              type="button"
              onClick={() => onFiltersChange({ ...filters, onlyAvailable: !filters.onlyAvailable })}
              className={`tm-press inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-extrabold ${
                filters.onlyAvailable
                  ? "bg-[#15803D] text-white shadow-xs"
                  : "border border-white/12 bg-white/[0.06] text-[#E7D8C9] hover:border-[#15803D]"
              }`}
            >
              <Check className="h-3.5 w-3.5" /> Hanya Tersedia
            </button>
          </div>
        </div>

        {/* Preview Hasil Langsung */}
        <div className="max-h-[38vh] overflow-y-auto border-t border-white/10 bg-[#1A0F09] p-3">
          {quickMatches.length === 0 ? (
            <div className="py-6 text-center text-xs font-semibold text-[#E7D8C9]/60">
              Tidak ada menu yang cocok dengan filter ini.
            </div>
          ) : (
            <div className="space-y-1.5">
              {quickMatches.map((m) => {
                const src = mediaUrl(m.media_id);
                const soldOut = !m.tersedia || (m.stok != null && m.stok <= 0);
                const isDrink = (m.kategori || "").toLowerCase().includes("minum");
                return (
                  <button
                    key={m.id}
                    type="button"
                    disabled={soldOut}
                    onClick={() => {
                      onOpenChange(false);
                      onPickMenu(m);
                    }}
                    className="tm-press flex w-full items-center gap-3 rounded-2xl border border-transparent p-2 text-left transition hover:border-[#F59E0B]/40 hover:bg-white/[0.06] disabled:opacity-45"
                  >
                    <div className="h-11 w-14 shrink-0 overflow-hidden rounded-xl border border-white/10 bg-[#2B180E]">
                      {src ? (
                        <img src={src} alt={m.nama} className="h-full w-full object-cover" />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-[#FBBF24]/75">
                          {isDrink ? (
                            <CupSoda className="h-4 w-4" />
                          ) : (
                            <UtensilsCrossed className="h-4 w-4" />
                          )}
                        </div>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-[#FFF8EE]">{m.nama}</p>
                      <p className="truncate text-[11px] text-[#E7D8C9]/65">
                        {formatCategoryLabel(m.kategori)}
                        {m.bisa_pedas ? " · Level Pedas" : ""}
                        {soldOut ? " · Habis" : ""}
                      </p>
                    </div>
                    <span className="tabular shrink-0 text-xs font-extrabold text-[#FBBF24]">
                      {formatRupiah(m.harga)}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-2 border-t border-white/10 bg-[#140B06] px-4 py-2.5">
          <span className="text-[11px] font-semibold text-[#E7D8C9]/60">
            Ketik untuk saring katalog · Esc untuk tutup
          </span>
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            className="tm-press inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#F59E0B] to-[#FBBF24] px-3.5 py-1.5 text-xs font-black text-[#2A1810] shadow-xs"
          >
            <Check className="h-3.5 w-3.5" /> Lihat Hasil
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
