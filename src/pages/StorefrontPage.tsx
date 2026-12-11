import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  BellRing,
  ChefHat,
  Clock,
  ExternalLink,
  Flame,
  ListChecks,
  MapPin,
  Megaphone,
  Minus,
  MoreVertical,
  Plus,
  QrCode,
  ReceiptText,
  Search,
  Send,
  ShoppingBag,
  SlidersHorizontal,
  Sparkles,
  Store,
  UtensilsCrossed,
  X,
} from "lucide-react";
import {
  formatCategoryLabel,
  formatRupiah,
  mediaUrl,
  type MenuItem,
  type OrderRecord,
  type StorefrontResponse,
} from "../../shared/types";
import { api } from "../lib/api";
import {
  buildCartLineKey,
  getDeviceSummary,
  getOrCreateDeviceId,
  loadCart,
  loadOrderTokens,
  saveCart,
  saveOrderToken,
  shouldRecordVisitThisSession,
  type CartLine,
} from "../lib/storage";
import { useOverlayBackClose } from "../hooks/useOverlayBackClose";
import { CheckoutDrawer } from "../components/customer/CheckoutDrawer";
import { MenuCustomizeSheet } from "../components/customer/MenuCustomizeSheet";
import { CommandDock } from "../components/ui/CommandDock";
import { GlidingTabs, type GlidingTabItem } from "../components/ui/GlidingTabs";
import { setGlobalBgMediaId } from "../components/ui/GlobalBackground";
import { SpotlightSearch, type StorefrontFilters } from "../components/ui/SpotlightSearch";
import { useToast } from "../components/ui/ToastProvider";

export function StorefrontPage() {
  const { toast } = useToast();
  const navigate = useNavigate();

  const [data, setData] = useState<StorefrontResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [activeCat, setActiveCat] = useState<string>("semua");
  const [filters, setFilters] = useState<StorefrontFilters>({
    onlyPromo: false,
    onlySpicy: false,
    onlyAvailable: false,
  });

  const [cart, setCart] = useState<CartLine[]>(() => loadCart());
  const [customizingMenu, setCustomizingMenu] = useState<MenuItem | null>(null);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [spotlightOpen, setSpotlightOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);

  const moreWrapRef = useRef<HTMLDivElement>(null);

  const savedOrderCount = useMemo(() => loadOrderTokens().length, []);
  const isMac = useMemo(
    () =>
      typeof navigator !== "undefined" &&
      /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent),
    [],
  );

  useOverlayBackClose(moreOpen, () => setMoreOpen(false));

  // Tutup cascade dropdown saat klik luar / Escape
  useEffect(() => {
    if (!moreOpen) return;
    const onDocDown = (e: MouseEvent) => {
      if (moreWrapRef.current && !moreWrapRef.current.contains(e.target as Node)) {
        setMoreOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMoreOpen(false);
    };
    document.addEventListener("mousedown", onDocDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [moreOpen]);

  useEffect(() => {
    let active = true;
    api
      .getStorefront()
      .then((res) => {
        if (!active) return;
        setData(res);
        setGlobalBgMediaId(res.settings.cover_media_id);
        const menuMap = new Map(res.menus.map((m) => [m.id, m]));
        setCart((prev) => {
          const synced = prev.filter((line) => {
            const m = menuMap.get(line.menu_id);
            return m && m.tersedia && (m.stok == null || m.stok > 0);
          });
          if (synced.length !== prev.length) saveCart(synced);
          return synced;
        });
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Gagal memuat menu warung.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    if (shouldRecordVisitThisSession()) {
      api.recordVisit(getOrCreateDeviceId(), "/", getDeviceSummary()).catch(() => {});
    }

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    saveCart(cart);
  }, [cart]);

  const categories = useMemo(() => {
    if (!data) return [];
    const seen = new Set<string>();
    const list: string[] = [];
    for (const m of data.menus) {
      const k = m.kategori || "lain";
      if (!seen.has(k)) {
        seen.add(k);
        list.push(k);
      }
    }
    return list;
  }, [data]);

  const categoryTabs = useMemo<Array<GlidingTabItem<string>>>(() => {
    if (!data) return [{ key: "semua", label: "Semua" }];
    return [
      { key: "semua", label: "Semua", badge: data.menus.length },
      ...categories.map((cat) => ({
        key: cat,
        label: formatCategoryLabel(cat),
        badge: data.menus.filter((m) => (m.kategori || "lain") === cat).length,
      })),
    ];
  }, [data, categories]);

  // Menu highlight pilihan (foto tersedia, promo / bisa pedas diprioritaskan)
  const featuredMenus = useMemo(() => {
    if (!data) return [];
    return [...data.menus]
      .filter((m) => m.tersedia && (m.stok == null || m.stok > 0) && m.media_id)
      .sort((a, b) => {
        const aScore = (a.harga_coret && a.harga_coret > a.harga ? 2 : 0) + (a.bisa_pedas ? 1 : 0);
        const bScore = (b.harga_coret && b.harga_coret > b.harga ? 2 : 0) + (b.bisa_pedas ? 1 : 0);
        return bScore - aScore;
      })
      .slice(0, 6);
  }, [data]);

  const filteredGroups = useMemo(() => {
    if (!data) return [];
    const q = search.trim().toLowerCase();
    const list = data.menus.filter((m) => {
      if (activeCat !== "semua" && m.kategori !== activeCat) return false;
      if (filters.onlyPromo && !(m.harga_coret && m.harga_coret > m.harga)) return false;
      if (filters.onlySpicy && !m.bisa_pedas) return false;
      if (filters.onlyAvailable && (!m.tersedia || (m.stok != null && m.stok <= 0))) return false;
      if (q) {
        const hay = `${m.nama} ${m.deskripsi || ""} ${m.kategori}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const map = new Map<string, MenuItem[]>();
    for (const m of list) {
      const k = m.kategori || "lain";
      const arr = map.get(k) || [];
      arr.push(m);
      map.set(k, arr);
    }
    return [...map.entries()];
  }, [data, search, activeCat, filters]);

  const totalItems = useMemo(() => cart.reduce((s, c) => s + c.qty, 0), [cart]);
  const totalCartPrice = useMemo(
    () => cart.reduce((s, c) => s + c.harga_satuan * c.qty, 0),
    [cart],
  );

  const qtyByMenuId = useMemo(() => {
    const map = new Map<number, number>();
    for (const line of cart) {
      map.set(line.menu_id, (map.get(line.menu_id) || 0) + line.qty);
    }
    return map;
  }, [cart]);

  const simpleLineKeyByMenuId = useMemo(() => {
    const map = new Map<number, string>();
    for (const line of cart) {
      if (line.level_pedas === 0 && line.selected_options.length === 0 && !line.catatan_item) {
        map.set(line.menu_id, line.key);
      }
    }
    return map;
  }, [cart]);

  const activeFilterCount =
    (activeCat !== "semua" ? 1 : 0) +
    (filters.onlyPromo ? 1 : 0) +
    (filters.onlySpicy ? 1 : 0) +
    (filters.onlyAvailable ? 1 : 0);

  const hasActiveSearchOrFilter = search.trim().length > 0 || activeFilterCount > 0;

  function addCartLine(line: CartLine) {
    setCart((prev) => {
      const idx = prev.findIndex((p) => p.key === line.key);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], qty: Math.min(50, next[idx].qty + line.qty) };
        return next;
      }
      return [...prev, line];
    });
    toast(`${line.nama} masuk keranjang.`);
  }

  function handleQuickAdd(menu: MenuItem) {
    const canOrderNow = data ? data.store_status.effective_mode !== "closed" : false;
    if (!canOrderNow) {
      toast("Maaf, warung sedang tutup sementara.", "info");
      return;
    }
    if (!menu.tersedia || (menu.stok != null && menu.stok <= 0)) {
      toast("Menu ini sedang habis.", "info");
      return;
    }
    if (menu.bisa_pedas || menu.opsi.length > 0) {
      setCustomizingMenu(menu);
      return;
    }
    const key = buildCartLineKey(menu.id, 0, [], "");
    addCartLine({
      key,
      menu_id: menu.id,
      nama: menu.nama,
      media_id: menu.media_id,
      harga_dasar: menu.harga,
      harga_satuan: menu.harga,
      qty: 1,
      level_pedas: 0,
      selected_options: [],
      opsi_labels: [],
      catatan_item: "",
    });
  }

  function changeLineQty(key: string, delta: number) {
    setCart((prev) =>
      prev
        .map((line) =>
          line.key === key ? { ...line, qty: Math.min(50, line.qty + delta) } : line,
        )
        .filter((line) => line.qty > 0),
    );
  }

  function removeLine(key: string) {
    setCart((prev) => prev.filter((line) => line.key !== key));
  }

  function handleOrderCreated(order: OrderRecord) {
    if (order.tracking_token) {
      saveOrderToken(order.tracking_token);
    }
    setCart([]);
    saveCart([]);
    setCheckoutOpen(false);
    toast(`Pesanan #${order.kode} berhasil dikirim!`);
    navigate(order.tracking_token ? `/pesanan/${order.tracking_token}` : "/pesanan");
  }

  function scrollToCatalog() {
    document.getElementById("katalog-menu")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function resetAllFilters() {
    setSearch("");
    setActiveCat("semua");
    setFilters({ onlyPromo: false, onlySpicy: false, onlyAvailable: false });
  }

  const staggerStyle = (idx: number): CSSProperties => ({
    transitionDelay: moreOpen ? `${(0.03 + idx * 0.04).toFixed(2)}s` : "0s",
  });

  const settings = data?.settings;
  const storeStatus = data?.store_status;
  const canOrder = storeStatus ? storeStatus.effective_mode !== "closed" : false;
  const availableCount = data
    ? data.menus.filter((m) => m.tersedia && (m.stok == null || m.stok > 0)).length
    : 0;

  const statusBadgeClass =
    storeStatus?.effective_mode === "open"
      ? "bg-emerald-500/18 text-emerald-200 border-emerald-400/35"
      : storeStatus?.effective_mode === "preorder_only"
        ? "bg-amber-500/20 text-amber-200 border-amber-400/35"
        : "bg-red-500/20 text-red-200 border-red-400/35";

  const liveDotClass =
    storeStatus?.effective_mode === "open"
      ? "is-green"
      : storeStatus?.effective_mode === "preorder_only"
        ? "is-amber"
        : "is-red";

  return (
    <div className="tm-view-enter min-h-dvh pb-36 sm:pb-28">
      {/* ===== HEADER GLASS + SPOTLIGHT PILL + CASCADE MENU ===== */}
      <header className="sticky top-0 z-30 border-b border-white/12 bg-[#22120B]/82 text-[#FAF7F2] shadow-[0_6px_24px_rgba(12,6,3,0.3)] backdrop-blur-lg">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-2.5 px-4 py-2.5">
          <Link to="/" className="group flex min-w-0 items-center gap-2.5">
            <span className="tm-logo-tilt flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#FBBF24] via-[#F59E0B] to-[#D97706] text-[#2A1810] shadow-[0_4px_14px_rgba(245,158,11,0.42)]">
              <Store className="h-5 w-5" strokeWidth={2.4} />
            </span>
            <div className="min-w-0 leading-tight">
              <span className="font-display block truncate text-lg font-bold tracking-tight text-[#FFF8EE]">
                {settings?.store_name || "Teras Mbun"}
              </span>
              <span className="flex items-center gap-1.5 text-[10.5px] font-bold text-[#FDE68A]/85">
                {storeStatus && <span className={`tm-live-dot ${liveDotClass}`} />}
                <span className="truncate">{storeStatus?.label || "Pesan Online"}</span>
              </span>
            </div>
          </Link>

          <div className="flex items-center gap-2">
            {/* Compact Spotlight Trigger Pill */}
            <button
              type="button"
              onClick={() => setSpotlightOpen(true)}
              className={`tm-press inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-bold shadow-xs ${
                hasActiveSearchOrFilter
                  ? "border-[#FBBF24] bg-gradient-to-r from-[#F59E0B] to-[#FBBF24] text-[#2A1810]"
                  : "border-white/16 bg-white/10 text-[#FFF8EE] hover:bg-white/18"
              }`}
              title={`Cari & Filter (${isMac ? "⌘K" : "Ctrl+K"})`}
            >
              <Search className="h-3.5 w-3.5 shrink-0" />
              <span className="max-w-[96px] truncate sm:max-w-[140px]">
                {search.trim() ? search.trim() : "Cari menu…"}
              </span>
              {activeFilterCount > 0 && (
                <span className="tabular flex h-4 min-w-4 items-center justify-center rounded-full bg-[#2A1810] px-1 text-[10px] font-black text-[#FBBF24]">
                  {activeFilterCount}
                </span>
              )}
              {!hasActiveSearchOrFilter && (
                <kbd className="hidden rounded-md border border-white/15 bg-black/25 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#FDE68A]/80 sm:inline-block">
                  {isMac ? "⌘K" : "Ctrl K"}
                </kbd>
              )}
            </button>

            {/* Tombol Pesanan Saya (Desktop) */}
            <Link
              to="/pesanan"
              className="tm-press hidden items-center gap-1.5 rounded-xl border border-white/15 bg-white/10 px-3 py-2 text-xs font-bold text-[#FFF8EE] hover:bg-white/18 sm:inline-flex"
            >
              <ReceiptText className="h-4 w-4 text-[#FBBF24]" />
              <span>Pesanan</span>
              {savedOrderCount > 0 && (
                <span className="tabular flex h-4 min-w-4 items-center justify-center rounded-full bg-[#F59E0B] px-1 text-[10px] font-black text-[#2A1810]">
                  {savedOrderCount}
                </span>
              )}
            </Link>

            {/* Tombol Titik-Tiga Cascade Menu (rotate 90deg + stagger items) */}
            <div ref={moreWrapRef} className="relative">
              <button
                type="button"
                onClick={() => setMoreOpen((v) => !v)}
                aria-label="Menu lainnya"
                aria-expanded={moreOpen}
                className={`tm-more-btn flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-white/16 bg-white/10 text-[#FFF8EE] hover:bg-white/20 ${
                  moreOpen ? "active border-[#F59E0B]/60 bg-[#F59E0B]/20 text-[#FBBF24]" : ""
                }`}
              >
                <MoreVertical className="h-4 w-4" />
              </button>

              <div className={`tm-more-menu ${moreOpen ? "open" : ""}`} role="menu">
                <div className="border-b border-dashed border-white/12 bg-white/[0.04] px-3.5 py-3">
                  <p className="text-[10px] font-extrabold uppercase tracking-widest text-[#FDE68A]/70">
                    Info Warung
                  </p>
                  <div className="mt-1.5 flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-2 text-xs font-bold text-[#FFF8EE]">
                      <span className={`tm-live-dot ${liveDotClass}`} />
                      {storeStatus?.label || "Teras Mbun"}
                    </span>
                    {storeStatus?.today_hours && (
                      <span className="text-[11px] font-semibold text-[#FDE68A]">
                        {storeStatus.today_hours}
                      </span>
                    )}
                  </div>
                </div>

                {/* Quick 2 Tiles */}
                <div className="grid grid-cols-2 gap-2 p-2.5 pb-1">
                  <button
                    type="button"
                    style={staggerStyle(0)}
                    onClick={() => {
                      setMoreOpen(false);
                      scrollToCatalog();
                    }}
                    className="tm-more-item flex flex-col items-start rounded-xl border border-white/12 bg-white/[0.06] p-2.5 text-left hover:bg-white/[0.13]"
                  >
                    <span className="mb-1.5 flex h-7 w-7 items-center justify-center rounded-lg bg-[#F59E0B]/20 text-[#FBBF24]">
                      <UtensilsCrossed className="h-3.5 w-3.5" />
                    </span>
                    <span className="text-xs font-extrabold text-[#FFF8EE]">Lihat Menu</span>
                    <span className="text-[10px] text-[#E7D8C9]/70">{availableCount} tersedia</span>
                  </button>

                  <Link
                    to="/pesanan"
                    style={staggerStyle(1)}
                    onClick={() => setMoreOpen(false)}
                    className="tm-more-item flex flex-col items-start rounded-xl border border-white/12 bg-white/[0.06] p-2.5 text-left hover:bg-white/[0.13]"
                  >
                    <span className="mb-1.5 flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-500/20 text-emerald-300">
                      <ReceiptText className="h-3.5 w-3.5" />
                    </span>
                    <span className="text-xs font-extrabold text-[#FFF8EE]">Pesanan Saya</span>
                    <span className="text-[10px] text-[#E7D8C9]/70">
                      {savedOrderCount > 0 ? `${savedOrderCount} tersimpan` : "Pantau live"}
                    </span>
                  </Link>
                </div>

                <div className="space-y-1 p-2">
                  <button
                    type="button"
                    style={staggerStyle(2)}
                    onClick={() => {
                      setMoreOpen(false);
                      setSpotlightOpen(true);
                    }}
                    className="tm-more-item flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs font-bold text-[#FFF8EE] hover:bg-white/10"
                  >
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white/10 text-[#FBBF24]">
                      <Search className="h-3.5 w-3.5" />
                    </span>
                    <span className="flex-1">Cari &amp; Filter Cepat</span>
                    <kbd className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-[#FDE68A]">
                      {isMac ? "⌘K" : "Ctrl K"}
                    </kbd>
                  </button>

                  {settings?.gmaps_url && (
                    <a
                      href={settings.gmaps_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={staggerStyle(3)}
                      onClick={() => setMoreOpen(false)}
                      className="tm-more-item flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs font-bold text-[#FFF8EE] hover:bg-white/10"
                    >
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white/10 text-amber-300">
                        <MapPin className="h-3.5 w-3.5" />
                      </span>
                      <span className="flex-1">Lokasi di Google Maps</span>
                      <ExternalLink className="h-3.5 w-3.5 text-white/50" />
                    </a>
                  )}

                  <div className="my-1 border-t border-dashed border-white/12" />

                  <Link
                    to="/dapur"
                    style={staggerStyle(4)}
                    onClick={() => setMoreOpen(false)}
                    className="tm-more-item flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs font-bold text-[#FDE68A] hover:bg-[#F59E0B]/18"
                  >
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#F59E0B]/20 text-[#FBBF24]">
                      <ChefHat className="h-3.5 w-3.5" />
                    </span>
                    <span className="flex-1">
                      <span className="block">Portal Dapur &amp; Admin</span>
                      <span className="block text-[10px] font-medium text-[#E7D8C9]/65">
                        Khusus staf warung
                      </span>
                    </span>
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 pt-4">
        {/* ===== HERO WELCOME GLASS CARD ===== */}
        <section className="relative overflow-hidden rounded-3xl border border-white/16 bg-[#22120B]/74 text-[#FAF7F2] shadow-[0_18px_46px_rgba(12,6,3,0.45)] backdrop-blur-md">
          {/* Ambient corner warm glow */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-14 -top-14 h-52 w-52 rounded-full bg-[#F59E0B]/22 blur-3xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-16 -left-12 h-48 w-48 rounded-full bg-[#C2410C]/20 blur-3xl"
          />

          <div className="relative z-10 p-5 sm:p-8">
            <div className="flex flex-wrap items-center gap-2">
              {storeStatus && (
                <span
                  className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-extrabold ${statusBadgeClass}`}
                >
                  <span className={`tm-live-dot ${liveDotClass}`} />
                  {storeStatus.label}
                </span>
              )}
              {storeStatus?.today_hours && (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-white/12 bg-white/10 px-3 py-1 text-xs font-semibold text-[#FDE68A]">
                  <Clock className="h-3.5 w-3.5" /> {storeStatus.today_hours}
                </span>
              )}
              {!loading && data && (
                <span className="hidden items-center gap-1.5 rounded-full border border-white/12 bg-white/8 px-3 py-1 text-xs font-semibold text-[#FFF8EE]/85 sm:inline-flex">
                  <Sparkles className="h-3.5 w-3.5 text-[#FBBF24]" /> {availableCount} menu siap
                  dipesan
                </span>
              )}
            </div>

            <div className="mt-4 grid gap-6 md:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)] md:items-end">
              <div>
                <p className="text-xs font-extrabold uppercase tracking-[0.18em] text-[#FBBF24]">
                  Warung Hangat · Pesan Tanpa Antre
                </p>
                <h1 className="font-display mt-1.5 text-3xl font-bold leading-[1.1] tracking-tight text-[#FFF8EE] sm:text-4xl">
                  {settings?.store_name || "Teras Mbun"}
                </h1>
                <p className="mt-2.5 max-w-xl text-sm leading-relaxed text-[#E7D8C9]">
                  {settings?.tagline ||
                    "Jajanan hangat, pedas nampol & minuman segar — dimasak dadakan pas kamu pesan."}
                </p>

                {/* CTA Row */}
                <div className="mt-5 flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={scrollToCatalog}
                    className="tm-press inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-[#F59E0B] to-[#FBBF24] px-5 py-3 text-xs font-black text-[#2A1810] shadow-[0_8px_22px_rgba(245,158,11,0.38)] sm:text-sm"
                  >
                    <span>Lihat Menu</span>
                    <ArrowDown className="h-4 w-4" />
                  </button>

                  {totalItems > 0 ? (
                    <button
                      type="button"
                      onClick={() => setCheckoutOpen(true)}
                      className="tm-press inline-flex items-center gap-2 rounded-2xl bg-[#C2410C] px-4 py-3 text-xs font-extrabold text-white shadow-[0_8px_22px_rgba(194,65,12,0.4)] hover:bg-[#EA580C] sm:text-sm"
                    >
                      <ShoppingBag className="h-4 w-4" />
                      <span>
                        Keranjang ({totalItems}) · {formatRupiah(totalCartPrice)}
                      </span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setSpotlightOpen(true)}
                      className="tm-press inline-flex items-center gap-2 rounded-2xl border border-white/18 bg-white/12 px-4 py-3 text-xs font-bold text-[#FFF8EE] hover:bg-white/20 sm:text-sm"
                    >
                      <Search className="h-4 w-4 text-[#FBBF24]" />
                      <span>Cari Favoritmu</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Quick Feature Mini-Cards */}
              <div className="grid grid-cols-3 gap-2 sm:gap-2.5">
                <div className="rounded-2xl border border-white/12 bg-white/[0.07] p-3 backdrop-blur-xs">
                  <Flame className="h-4 w-4 text-[#F97316]" />
                  <p className="mt-1.5 text-xs font-extrabold text-[#FFF8EE]">Atur Pedas</p>
                  <p className="mt-0.5 text-[10.5px] leading-snug text-[#E7D8C9]/75">
                    Pilih level 0–5 sesukamu
                  </p>
                </div>
                <div className="rounded-2xl border border-white/12 bg-white/[0.07] p-3 backdrop-blur-xs">
                  <QrCode className="h-4 w-4 text-[#FBBF24]" />
                  <p className="mt-1.5 text-xs font-extrabold text-[#FFF8EE]">QRIS / Tunai</p>
                  <p className="mt-0.5 text-[10.5px] leading-snug text-[#E7D8C9]/75">
                    Ambil toko atau diantar
                  </p>
                </div>
                <div className="rounded-2xl border border-white/12 bg-white/[0.07] p-3 backdrop-blur-xs">
                  <BellRing className="h-4 w-4 text-emerald-400" />
                  <p className="mt-1.5 text-xs font-extrabold text-[#FFF8EE]">Pantau Live</p>
                  <p className="mt-0.5 text-[10.5px] leading-snug text-[#E7D8C9]/75">
                    Update dapur otomatis
                  </p>
                </div>
              </div>
            </div>

            {/* Alamat & Notice */}
            {(settings?.alamat_toko || settings?.gmaps_url || settings?.banner_notice) && (
              <div className="mt-5 space-y-3 border-t border-dashed border-white/15 pt-4">
                {(settings?.alamat_toko || settings?.gmaps_url) && (
                  <div className="flex flex-wrap items-center gap-3 text-xs text-[#E7D8C9]/90">
                    {settings?.alamat_toko && (
                      <span className="inline-flex items-center gap-1.5">
                        <MapPin className="h-3.5 w-3.5 text-[#F59E0B]" />
                        {settings.alamat_toko}
                      </span>
                    )}
                    {settings?.gmaps_url && (
                      <a
                        href={settings.gmaps_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-bold text-[#FBBF24] underline decoration-[#FBBF24]/50 underline-offset-4 hover:text-[#FDE68A]"
                      >
                        Buka Google Maps <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                )}

                {settings?.banner_notice && (
                  <div className="flex items-start gap-2.5 rounded-2xl border border-[#F59E0B]/40 bg-[#F59E0B]/16 px-3.5 py-2.5 text-xs text-[#FEF3C7]">
                    <Megaphone className="mt-0.5 h-4 w-4 shrink-0 text-[#FBBF24]" />
                    <span className="leading-relaxed">{settings.banner_notice}</span>
                  </div>
                )}
              </div>
            )}
          </div>
        </section>

        {/* ===== RAIL PILIHAN FAVORIT (Quick Horizontal Cards) ===== */}
        {!loading && featuredMenus.length > 0 && !hasActiveSearchOrFilter && (
          <section className="mt-5">
            <div className="mb-2.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-[#F59E0B] text-[#2A1810] shadow-xs">
                  <Sparkles className="h-3.5 w-3.5" />
                </span>
                <h2 className="font-display text-base font-bold text-[#FFF8EE] drop-shadow-[0_2px_6px_rgba(0,0,0,0.6)] sm:text-lg">
                  Paling Dicari
                </h2>
              </div>
              <span className="text-[11px] font-bold text-[#FDE68A]/80 drop-shadow-xs">
                Geser buat lihat →
              </span>
            </div>

            <div className="no-scrollbar -mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-2">
              {featuredMenus.map((menu, idx) => {
                const src = mediaUrl(menu.media_id);
                const inCartQty = qtyByMenuId.get(menu.id) || 0;
                return (
                  <button
                    key={menu.id}
                    type="button"
                    onClick={() => setCustomizingMenu(menu)}
                    style={{ "--tm-i": idx } as CSSProperties}
                    className="tm-card-enter tm-card-lift group flex w-44 shrink-0 snap-start flex-col overflow-hidden rounded-2xl border border-white/40 bg-[#FFFBF4]/96 text-left shadow-md sm:w-48"
                  >
                    <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#F3ECE0]">
                      {src && (
                        <img
                          src={src}
                          alt={menu.nama}
                          loading="lazy"
                          className="h-full w-full object-cover transition duration-500 group-hover:scale-110"
                        />
                      )}
                      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-black/55 to-transparent" />
                      {menu.bisa_pedas && (
                        <span className="absolute bottom-1.5 left-2 inline-flex items-center gap-0.5 rounded-md bg-[#C2410C]/92 px-1.5 py-0.5 text-[9.5px] font-extrabold text-white backdrop-blur-xs">
                          <Flame className="h-2.5 w-2.5" /> Pedas
                        </span>
                      )}
                      {inCartQty > 0 && (
                        <span
                          key={`feat-${menu.id}-${inCartQty}`}
                          className="tm-pop-bump absolute right-1.5 top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-[#15803D] px-1 text-[10px] font-black text-white shadow-sm"
                        >
                          {inCartQty}
                        </span>
                      )}
                    </div>
                    <div className="p-2.5">
                      <p className="font-display truncate text-xs font-bold text-[#2A1810] sm:text-sm">
                        {menu.nama}
                      </p>
                      <div className="mt-1 flex items-center justify-between gap-1">
                        <span className="text-xs font-extrabold text-[#15803D]">
                          {formatRupiah(menu.harga)}
                        </span>
                        <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-[#2A1810] text-[#FBBF24] transition group-hover:bg-[#C2410C] group-hover:text-white">
                          <Plus className="h-3.5 w-3.5" />
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* ===== STICKY GLIDING CATEGORY BAR + QUICK FILTERS ===== */}
        <div
          id="katalog-menu"
          className="sticky top-[57px] z-20 -mx-4 mt-4 scroll-mt-16 border-y border-white/12 bg-[#22120B]/80 px-4 py-3 backdrop-blur-lg sm:mx-0 sm:rounded-2xl sm:border"
        >
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <GlidingTabs
              items={categoryTabs}
              value={activeCat}
              onChange={(next) => setActiveCat(next)}
              variant="glass"
            />

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setFilters((f) => ({ ...f, onlySpicy: !f.onlySpicy }))}
                className={`tm-press inline-flex items-center gap-1 rounded-xl border px-2.5 py-2 text-[11px] font-extrabold ${
                  filters.onlySpicy
                    ? "border-[#EA580C] bg-[#C2410C] text-white shadow-xs"
                    : "border-white/15 bg-white/10 text-[#FFF8EE]/85 hover:bg-white/18"
                }`}
              >
                <Flame className="h-3.5 w-3.5" /> Pedas
              </button>

              <button
                type="button"
                onClick={() => setFilters((f) => ({ ...f, onlyPromo: !f.onlyPromo }))}
                className={`tm-press inline-flex items-center gap-1 rounded-xl border px-2.5 py-2 text-[11px] font-extrabold ${
                  filters.onlyPromo
                    ? "border-[#FBBF24] bg-[#D97706] text-white shadow-xs"
                    : "border-white/15 bg-white/10 text-[#FFF8EE]/85 hover:bg-white/18"
                }`}
              >
                <Sparkles className="h-3.5 w-3.5" /> Promo
              </button>

              {hasActiveSearchOrFilter && (
                <button
                  type="button"
                  onClick={resetAllFilters}
                  className="tm-press inline-flex items-center gap-1 rounded-xl border border-red-400/35 bg-red-500/20 px-2.5 py-2 text-[11px] font-extrabold text-red-100 hover:bg-red-500/35"
                >
                  <X className="h-3.5 w-3.5" /> Reset
                </button>
              )}
            </div>
          </div>
        </div>

        {/* ===== KATALOG MENU ===== */}
        <div className="mt-5 space-y-8">
          {loading ? (
            <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3">
              {Array.from({ length: 6 }).map((_, i) => (
                <div
                  key={i}
                  className="overflow-hidden rounded-2xl border border-white/30 bg-[#FFFBF4]/95 p-3 shadow-md"
                >
                  <div className="tm-skel aspect-[16/11] rounded-xl" />
                  <div className="tm-skel mt-3 h-4 w-3/4 rounded-md" />
                  <div className="tm-skel mt-2 h-3 w-1/2 rounded-md" />
                  <div className="mt-4 flex items-center justify-between">
                    <div className="tm-skel h-4 w-16 rounded-md" />
                    <div className="tm-skel h-8 w-16 rounded-xl" />
                  </div>
                </div>
              ))}
            </div>
          ) : error ? (
            <div className="tm-view-enter rounded-3xl border border-red-200 bg-[#FFFBF4]/96 p-8 text-center shadow-lg">
              <p className="font-display text-lg font-bold text-[#2A1810]">Menu gagal dimuat</p>
              <p className="mt-1 text-sm text-[#6E5A4B]">{error}</p>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="tm-press mt-4 rounded-xl bg-[#2A1810] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#C2410C]"
              >
                Coba Lagi
              </button>
            </div>
          ) : filteredGroups.length === 0 ? (
            <div className="tm-view-enter rounded-3xl border border-white/35 bg-[#FFFBF4]/95 p-10 text-center shadow-lg">
              <UtensilsCrossed className="mx-auto h-10 w-10 text-[#C4B4A2]" />
              <p className="font-display mt-3 text-lg font-bold text-[#2A1810]">
                Menu tidak ditemukan
              </p>
              <p className="mt-1 text-sm text-[#6E5A4B]">
                Coba kata kunci lain atau reset filter untuk melihat semua menu.
              </p>
              <button
                type="button"
                onClick={resetAllFilters}
                className="tm-press mt-4 rounded-xl bg-[#2A1810] px-4 py-2 text-xs font-extrabold text-[#FBBF24]"
              >
                Tampilkan Semua Menu
              </button>
            </div>
          ) : (
            filteredGroups.map(([cat, items]) => (
              <section key={`${cat}-${activeCat}-${filters.onlySpicy}-${filters.onlyPromo}`}>
                <div className="mb-3.5 flex items-center gap-3">
                  <h2 className="font-display text-xl font-bold text-[#FBBF24] drop-shadow-[0_2px_8px_rgba(0,0,0,0.65)]">
                    {formatCategoryLabel(cat)}
                  </h2>
                  <div className="h-0.5 flex-1 rounded-full bg-gradient-to-r from-[#F59E0B]/80 to-transparent" />
                  <span className="rounded-full border border-white/15 bg-[#22120B]/70 px-2.5 py-0.5 text-[11px] font-bold text-[#FAF7F2] backdrop-blur-xs">
                    {items.length} menu
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4">
                  {items.map((menu, idx) => {
                    const soldOut = !menu.tersedia || (menu.stok != null && menu.stok <= 0);
                    const inCartQty = qtyByMenuId.get(menu.id) || 0;
                    const simpleLineKey = simpleLineKeyByMenuId.get(menu.id);
                    const imgSrc = mediaUrl(menu.media_id);
                    const hasPromo = menu.harga_coret != null && menu.harga_coret > menu.harga;
                    const hasCustomize = menu.bisa_pedas || menu.opsi.length > 0;

                    return (
                      <article
                        key={menu.id}
                        style={{ "--tm-i": idx } as CSSProperties}
                        onClick={() => !soldOut && setCustomizingMenu(menu)}
                        className={`tm-card-enter tm-card-lift group flex flex-col overflow-hidden rounded-2xl border bg-[#FFFBF4]/96 shadow-md ${
                          soldOut
                            ? "border-[#EAE2D6] opacity-65"
                            : inCartQty > 0
                              ? "cursor-pointer border-[#15803D] ring-2 ring-[#15803D]/25"
                              : "cursor-pointer border-white/55 hover:border-[#F59E0B]"
                        }`}
                      >
                        <div className="relative aspect-[16/11] w-full overflow-hidden bg-[#F3ECE0]">
                          {imgSrc ? (
                            <img
                              src={imgSrc}
                              alt={menu.nama}
                              loading="lazy"
                              className="h-full w-full object-cover transition duration-500 group-hover:scale-108"
                            />
                          ) : (
                            <div className="flex h-full w-full flex-col items-center justify-center gap-1 bg-gradient-to-br from-[#F6EFE3] via-[#EFE5D5] to-[#E5D5BE] text-[#A48B73]">
                              <UtensilsCrossed className="h-8 w-8 opacity-80 transition duration-300 group-hover:scale-110" />
                              <span className="text-[10px] font-bold tracking-wide opacity-70">
                                {formatCategoryLabel(menu.kategori)}
                              </span>
                            </div>
                          )}

                          {/* Badge Promo / Habis */}
                          <div className="absolute left-2 top-2 flex flex-wrap gap-1">
                            {soldOut && (
                              <span className="rounded-lg bg-[#2A1810]/90 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-white backdrop-blur-xs">
                                Habis
                              </span>
                            )}
                            {!soldOut && hasPromo && (
                              <span className="inline-flex items-center gap-0.5 rounded-lg bg-[#C2410C] px-2 py-0.5 text-[10px] font-extrabold text-white shadow-xs">
                                <Sparkles className="h-2.5 w-2.5" /> Promo
                              </span>
                            )}
                          </div>

                          {inCartQty > 0 && (
                            <span
                              key={`badge-${menu.id}-${inCartQty}`}
                              className="tm-pop-bump tabular absolute right-2 top-2 flex h-6 min-w-6 items-center justify-center rounded-full bg-[#15803D] px-1.5 text-xs font-black text-white shadow-md ring-2 ring-white"
                            >
                              {inCartQty}
                            </span>
                          )}
                        </div>

                        <div className="flex flex-1 flex-col p-3 sm:p-3.5">
                          <h3 className="font-display line-clamp-2 text-sm font-bold leading-snug text-[#2A1810] sm:text-base">
                            {menu.nama}
                          </h3>
                          {menu.deskripsi && (
                            <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-[#6E5A4B]">
                              {menu.deskripsi}
                            </p>
                          )}

                          <div className="mt-2 flex flex-wrap gap-1">
                            {menu.bisa_pedas && (
                              <span className="inline-flex items-center gap-0.5 rounded-md bg-orange-50 px-1.5 py-0.5 text-[10px] font-bold text-[#C2410C]">
                                <Flame className="h-2.5 w-2.5" /> Level Pedas
                              </span>
                            )}
                            {menu.opsi.length > 0 && (
                              <span className="inline-flex items-center gap-0.5 rounded-md bg-[#F3ECE0] px-1.5 py-0.5 text-[10px] font-bold text-[#6E5A4B]">
                                <SlidersHorizontal className="h-2.5 w-2.5" /> Opsi
                              </span>
                            )}
                            {menu.stok != null && menu.stok > 0 && menu.stok <= 10 && (
                              <span className="rounded-md bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                                Sisa {menu.stok}
                              </span>
                            )}
                          </div>

                          <div className="mt-auto flex items-end justify-between gap-2 pt-3">
                            <div>
                              <span className="tabular block text-sm font-extrabold text-[#15803D] sm:text-base">
                                {formatRupiah(menu.harga)}
                              </span>
                              {hasPromo && (
                                <span className="tabular block text-[11px] text-[#8A7460] line-through">
                                  {formatRupiah(menu.harga_coret!)}
                                </span>
                              )}
                            </div>

                            {!hasCustomize && simpleLineKey && inCartQty > 0 && !soldOut && canOrder ? (
                              <div
                                onClick={(e) => e.stopPropagation()}
                                className="flex items-center gap-1 rounded-xl border border-[#15803D]/35 bg-[#F0FDF4] p-0.5"
                              >
                                <button
                                  type="button"
                                  onClick={() => changeLineQty(simpleLineKey, -1)}
                                  className="tm-press flex h-7 w-7 items-center justify-center rounded-lg bg-white text-[#166534] shadow-xs"
                                  aria-label={`Kurangi ${menu.nama}`}
                                >
                                  <Minus className="h-3.5 w-3.5" />
                                </button>
                                <span className="tabular min-w-[18px] text-center text-xs font-black text-[#166534]">
                                  {inCartQty}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => changeLineQty(simpleLineKey, 1)}
                                  className="tm-press flex h-7 w-7 items-center justify-center rounded-lg bg-[#15803D] text-white shadow-xs"
                                  aria-label={`Tambah ${menu.nama}`}
                                >
                                  <Plus className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                disabled={soldOut || !canOrder}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleQuickAdd(menu);
                                }}
                                className="tm-press flex h-9 items-center justify-center gap-1 rounded-xl bg-[#2A1810] px-3 text-xs font-extrabold text-white shadow-xs hover:bg-[#C2410C] disabled:cursor-not-allowed disabled:bg-stone-200 disabled:text-stone-500"
                                aria-label={`Tambah ${menu.nama}`}
                              >
                                <Plus className="h-3.5 w-3.5" />
                                <span className="hidden sm:inline">
                                  {hasCustomize ? "Pilih" : "Tambah"}
                                </span>
                              </button>
                            )}
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </section>
            ))
          )}
        </div>

        {/* ===== SECTION CARA PESAN 3 LANGKAH + CTA BAWAH ===== */}
        <section className="relative mt-12 overflow-hidden rounded-3xl border border-white/16 bg-[#22120B]/78 p-6 text-center text-[#FAF7F2] shadow-[0_18px_46px_rgba(12,6,3,0.45)] backdrop-blur-md sm:p-8">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-16 left-1/2 h-40 w-72 -translate-x-1/2 rounded-full bg-[#F59E0B]/18 blur-3xl"
          />
          <p className="relative z-10 text-[11px] font-extrabold uppercase tracking-[0.18em] text-[#FBBF24]">
            Udah Liat Menunya?
          </p>
          <h2 className="font-display relative z-10 mt-1.5 text-2xl font-bold text-[#FFF8EE] sm:text-3xl">
            Jangan cuma ngiler — pesan sekarang!
          </h2>
          <p className="relative z-10 mx-auto mt-2 max-w-md text-xs leading-relaxed text-[#E7D8C9] sm:text-sm">
            Prosesnya sat-set dalam 1 layar. Pilih menu, atur pedas, kirim pesanan, lalu pantau
            progres dapur langsung dari HP kamu.
          </p>

          <ol className="relative z-10 mt-6 grid gap-3 text-left sm:grid-cols-3">
            {[
              {
                icon: ListChecks,
                title: "1. Pilih Menu & Level",
                desc: "Tap menu favoritmu, atur level pedas & catatan khusus tiap item.",
              },
              {
                icon: Send,
                title: "2. Checkout 1 Layar",
                desc: "Pilih diantar atau ambil di toko, bayar pakai QRIS atau Tunai.",
              },
              {
                icon: BellRing,
                title: "3. Pantau Real-Time",
                desc: "Status dimasak sampai siap otomatis muncul di halaman Pesanan Saya.",
              },
            ].map((step) => {
              const Icon = step.icon;
              return (
                <li
                  key={step.title}
                  className="rounded-2xl border border-white/12 bg-white/[0.07] p-4 backdrop-blur-xs"
                >
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#FBBF24] to-[#D97706] text-[#2A1810] shadow-xs">
                    <Icon className="h-4 w-4" strokeWidth={2.4} />
                  </span>
                  <h3 className="mt-3 text-sm font-extrabold text-[#FFF8EE]">{step.title}</h3>
                  <p className="mt-1 text-xs leading-relaxed text-[#E7D8C9]/80">{step.desc}</p>
                </li>
              );
            })}
          </ol>

          <div className="relative z-10 mt-6 flex flex-wrap items-center justify-center gap-2.5">
            {totalItems > 0 ? (
              <button
                type="button"
                onClick={() => setCheckoutOpen(true)}
                className="tm-press inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-[#F59E0B] to-[#FBBF24] px-6 py-3 text-xs font-black text-[#2A1810] shadow-[0_8px_22px_rgba(245,158,11,0.38)] sm:text-sm"
              >
                <ShoppingBag className="h-4 w-4" />
                <span>Checkout Sekarang ({totalItems})</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={scrollToCatalog}
                className="tm-press inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-[#F59E0B] to-[#FBBF24] px-6 py-3 text-xs font-black text-[#2A1810] shadow-[0_8px_22px_rgba(245,158,11,0.38)] sm:text-sm"
              >
                <span>Pilih Menu di Atas</span>
                <ArrowUp className="h-4 w-4" />
              </button>
            )}

            <Link
              to="/pesanan"
              className="tm-press inline-flex items-center gap-2 rounded-2xl border border-white/18 bg-white/12 px-5 py-3 text-xs font-bold text-[#FFF8EE] hover:bg-white/20 sm:text-sm"
            >
              <ReceiptText className="h-4 w-4 text-[#FBBF24]" />
              <span>Cek Pesanan Saya</span>
            </Link>
          </div>
        </section>

        {/* Footer ringkas */}
        <footer className="mt-10 border-t border-white/15 pt-6 text-center text-xs text-[#FAF7F2]/80">
          <p className="font-display text-sm font-bold text-[#FFF8EE] drop-shadow-xs">
            {settings?.store_name || "Teras Mbun"}
          </p>
          <p className="mt-1">
            Staf warung?{" "}
            <Link
              to="/dapur"
              className="font-bold text-[#FBBF24] underline decoration-[#FBBF24]/60 underline-offset-4 hover:text-[#FDE68A]"
            >
              Masuk Dapur / Admin
            </Link>
          </p>
        </footer>
      </main>

      {/* ===== FLOATING CHECKOUT STRIP MOBILE (di atas CommandDock saat keranjang terisi) ===== */}
      {totalItems > 0 && (
        <div className="animate-rise fixed inset-x-3 bottom-[82px] z-35 sm:hidden">
          <button
            type="button"
            disabled={!canOrder}
            onClick={() => setCheckoutOpen(true)}
            className="tm-press flex w-full items-center justify-between gap-3 rounded-2xl border border-[#FBBF24]/45 bg-gradient-to-r from-[#C2410C] to-[#EA580C] px-4 py-3 text-white shadow-[0_14px_32px_rgba(15,6,2,0.5)] disabled:opacity-50"
          >
            <span className="flex items-center gap-2.5">
              <span
                key={`mob-cnt-${totalItems}`}
                className="tm-pop-bump tabular flex h-7 min-w-7 items-center justify-center rounded-xl bg-white/20 px-1.5 text-xs font-black"
              >
                {totalItems}
              </span>
              <span className="text-left leading-tight">
                <span className="block text-[10px] font-bold text-orange-100">Total Keranjang</span>
                <span className="tabular font-display block text-base font-bold">
                  {formatRupiah(totalCartPrice)}
                </span>
              </span>
            </span>
            <span className="inline-flex items-center gap-1 rounded-xl bg-white px-3 py-1.5 text-xs font-black text-[#C2410C]">
              Checkout <ArrowRight className="h-3.5 w-3.5" />
            </span>
          </button>
        </div>
      )}

      {/* ===== FLOATING DESKTOP CART PILL ===== */}
      {totalItems > 0 && (
        <div className="animate-rise pointer-events-none fixed inset-x-0 bottom-5 z-30 hidden justify-center px-4 sm:flex">
          <div className="pointer-events-auto flex w-full max-w-xl items-center justify-between gap-4 rounded-2xl border border-white/20 bg-[#22120B]/92 p-2.5 pl-4 text-[#FFF8EE] shadow-[0_18px_44px_rgba(10,5,2,0.52)] backdrop-blur-lg">
            <button
              type="button"
              onClick={() => setCheckoutOpen(true)}
              className="flex min-w-0 items-center gap-3 text-left"
            >
              <span className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#F59E0B]/20 text-[#FBBF24]">
                <ShoppingBag className="h-5 w-5" />
                <span
                  key={`desk-cnt-${totalItems}`}
                  className="tm-pop-bump tabular absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-[#C2410C] px-1 text-[10px] font-black text-white ring-2 ring-[#22120B]"
                >
                  {totalItems}
                </span>
              </span>
              <div className="min-w-0">
                <span className="block text-[11px] font-semibold text-[#FDE68A]/80">
                  {totalItems} item di keranjang
                </span>
                <span className="tabular font-display block text-lg font-bold text-[#FFF8EE]">
                  {formatRupiah(totalCartPrice)}
                </span>
              </div>
            </button>

            <button
              type="button"
              disabled={!canOrder}
              onClick={() => setCheckoutOpen(true)}
              className="tm-press inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#F59E0B] to-[#FBBF24] px-6 py-3 text-sm font-black text-[#2A1810] shadow-md disabled:opacity-45"
            >
              <span>Checkout</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* ===== MOBILE FLOATING COMMAND DOCK (60fps scroll-morph + hold-scrub) ===== */}
      <CommandDock
        cartCount={totalItems}
        savedOrderCount={savedOrderCount}
        searchOpen={spotlightOpen}
        cartOpen={checkoutOpen}
        onOpenSearch={() => setSpotlightOpen(true)}
        onOpenCart={() => {
          if (totalItems === 0) {
            toast("Pilih menu dulu biar masuk keranjang ya!", "info");
            scrollToCatalog();
          } else {
            setCheckoutOpen(true);
          }
        }}
      />

      {/* ===== SPOTLIGHT SEARCH & FILTER (Ctrl+K) ===== */}
      <SpotlightSearch
        open={spotlightOpen}
        onOpenChange={setSpotlightOpen}
        query={search}
        onQueryChange={setSearch}
        activeCat={activeCat}
        onCatChange={setActiveCat}
        categories={categories}
        filters={filters}
        onFiltersChange={setFilters}
        menus={data?.menus || []}
        onPickMenu={(m) => setCustomizingMenu(m)}
      />

      {/* ===== SHEET KUSTOMISASI MENU (60fps drag-to-dismiss) ===== */}
      <MenuCustomizeSheet
        menu={customizingMenu}
        onClose={() => setCustomizingMenu(null)}
        onAdd={addCartLine}
        canOrder={canOrder}
      />

      {/* ===== CHECKOUT 1 LAYAR (60fps drag-to-dismiss) ===== */}
      {data && (
        <CheckoutDrawer
          open={checkoutOpen}
          onClose={() => setCheckoutOpen(false)}
          cart={cart}
          onChangeQty={changeLineQty}
          onRemoveLine={removeLine}
          settings={data.settings}
          storeStatus={data.store_status}
          zones={data.zones}
          onOrderCreated={handleOrderCreated}
        />
      )}
    </div>
  );
}
