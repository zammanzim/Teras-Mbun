import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Clock,
  Flame,
  MapPin,
  Megaphone,
  Plus,
  ReceiptText,
  Search,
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
import { CheckoutDrawer } from "../components/customer/CheckoutDrawer";
import { MenuCustomizeSheet } from "../components/customer/MenuCustomizeSheet";
import { setGlobalBgMediaId } from "../components/ui/GlobalBackground";
import { useToast } from "../components/ui/ToastProvider";

export function StorefrontPage() {
  const { toast } = useToast();
  const navigate = useNavigate();

  const [data, setData] = useState<StorefrontResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [activeCat, setActiveCat] = useState<string>("semua");

  const [cart, setCart] = useState<CartLine[]>(() => loadCart());
  const [customizingMenu, setCustomizingMenu] = useState<MenuItem | null>(null);
  const [checkoutOpen, setCheckoutOpen] = useState(false);

  const savedOrderCount = useMemo(() => loadOrderTokens().length, []);

  useEffect(() => {
    let active = true;
    api
      .getStorefront()
      .then((res) => {
        if (!active) return;
        setData(res);
        setGlobalBgMediaId(res.settings.cover_media_id);
        // Sinkronisasi keranjang terhadap menu yang masih ada/tersedia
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

    // Catat kunjungan maksimal 1x per sesi browser agar irit Neon compute
    if (shouldRecordVisitThisSession()) {
      api
        .recordVisit(getOrCreateDeviceId(), "/", getDeviceSummary())
        .catch(() => {});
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

  const filteredGroups = useMemo(() => {
    if (!data) return [];
    const q = search.trim().toLowerCase();
    const list = data.menus.filter((m) => {
      if (activeCat !== "semua" && m.kategori !== activeCat) return false;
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
  }, [data, search, activeCat]);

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
    const canOrder = data ? data.store_status.effective_mode !== "closed" : false;
    if (!canOrder) {
      toast("Maaf, warung sedang tutup sementara.", "info");
      return;
    }
    if (!menu.tersedia || (menu.stok != null && menu.stok <= 0)) {
      toast("Menu ini sedang habis.", "info");
      return;
    }
    // Jika menu punya opsi wajib / bisa pedas / varian -> buka sheet kustomisasi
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

  const settings = data?.settings;
  const storeStatus = data?.store_status;
  const canOrder = storeStatus ? storeStatus.effective_mode !== "closed" : false;

  const statusBadgeClass =
    storeStatus?.effective_mode === "open"
      ? "bg-[#DCFCE7] text-[#166534] border-[#86EFAC]"
      : storeStatus?.effective_mode === "preorder_only"
        ? "bg-[#FEF3C7] text-[#92400E] border-[#FCD34D]"
        : "bg-[#FEE2E2] text-[#991B1B] border-[#FCA5A5]";

  return (
    <div className="min-h-dvh pb-28">
      {/* Topbar ramping & dark glass agar serasi dengan background foto */}
      <header className="sticky top-0 z-30 border-b border-white/12 bg-[#2A1810]/80 text-[#FAF7F2] backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3">
          <Link to="/" className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#F59E0B] to-[#D97706] text-[#2A1810] shadow-xs">
              <Store className="h-5 w-5" />
            </span>
            <div className="leading-tight">
              <span className="font-display block text-lg font-bold tracking-tight text-[#FFF8EE]">
                {settings?.store_name || "Teras Mbun"}
              </span>
              <span className="block text-[11px] font-semibold text-[#FDE68A]/80">
                Pesan Online
              </span>
            </div>
          </Link>

          <div className="flex items-center gap-2">
            <Link
              to="/pesanan"
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/12 px-3 py-2 text-xs font-bold text-[#FFF8EE] shadow-xs transition hover:bg-white/20"
            >
              <ReceiptText className="h-4 w-4 text-[#FBBF24]" />
              <span>Pesanan Saya</span>
              {savedOrderCount > 0 && (
                <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-[#F59E0B] px-1 text-[10px] font-extrabold text-[#2A1810]">
                  {savedOrderCount}
                </span>
              )}
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 pt-4">
        {/* Banner Info Warung (dark frosted glass di atas background foto) */}
        <section className="relative overflow-hidden rounded-3xl border border-white/15 bg-[#24140C]/78 text-[#FAF7F2] shadow-lg backdrop-blur-md">
          <div className="relative z-10 p-5 sm:p-7">
            <div className="flex flex-wrap items-center gap-2">
              {storeStatus && (
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-extrabold ${statusBadgeClass}`}
                >
                  <span
                    className={`h-2 w-2 rounded-full ${
                      storeStatus.effective_mode === "open"
                        ? "bg-[#15803D]"
                        : storeStatus.effective_mode === "preorder_only"
                          ? "bg-[#D97706]"
                          : "bg-[#DC2626]"
                    }`}
                  />
                  {storeStatus.label}
                </span>
              )}
              {storeStatus?.today_hours && (
                <span className="inline-flex items-center gap-1 rounded-full bg-white/12 px-3 py-1 text-xs font-semibold text-[#FDE68A]">
                  <Clock className="h-3.5 w-3.5" /> {storeStatus.today_hours}
                </span>
              )}
            </div>

            <h1 className="font-display mt-3 text-2xl font-bold leading-tight sm:text-3xl">
              {settings?.store_name || "Teras Mbun"}
            </h1>
            <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-[#E7D8C9]">
              {settings?.tagline ||
                "Jajanan hangat & minuman segar, dibuat langsung pas kamu pesan."}
            </p>

            <div className="mt-4 flex flex-wrap items-center gap-3 text-xs text-[#E7D8C9]/90">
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
                  className="font-bold text-[#FBBF24] underline decoration-[#FBBF24]/50 underline-offset-4 hover:text-[#FDE68A]"
                >
                  Buka Google Maps
                </a>
              )}
            </div>

            {settings?.banner_notice && (
              <div className="mt-4 flex items-start gap-2 rounded-2xl border border-[#F59E0B]/35 bg-[#F59E0B]/15 px-3.5 py-2.5 text-xs text-[#FEF3C7]">
                <Megaphone className="mt-0.5 h-4 w-4 shrink-0 text-[#FBBF24]" />
                <span>{settings.banner_notice}</span>
              </div>
            )}
          </div>
        </section>

        {/* Pencarian & Filter Kategori Sticky */}
        <div className="sticky top-[61px] z-20 -mx-4 mt-4 border-b border-white/12 bg-[#2A1810]/76 px-4 py-3 backdrop-blur-md">
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8A7460]" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari menu favoritmu…"
                className="w-full rounded-xl border border-white/25 bg-[#FFFBF4]/95 py-2.5 pl-10 pr-9 text-sm text-[#2A1810] outline-none transition focus:border-[#F59E0B] focus:bg-white focus:ring-2 focus:ring-[#F59E0B]/30"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1 text-[#8A7460] hover:bg-[#F3ECE0]"
                  aria-label="Hapus pencarian"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5">
              <button
                type="button"
                onClick={() => setActiveCat("semua")}
                className={`shrink-0 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                  activeCat === "semua"
                    ? "bg-gradient-to-r from-[#F59E0B] to-[#FBBF24] text-[#2A1810] shadow-xs"
                    : "border border-white/18 bg-white/12 text-[#FFF8EE] hover:bg-white/20"
                }`}
              >
                Semua
              </button>
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setActiveCat(cat)}
                  className={`shrink-0 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                    activeCat === cat
                      ? "bg-gradient-to-r from-[#F59E0B] to-[#FBBF24] text-[#2A1810] shadow-xs"
                      : "border border-white/18 bg-white/12 text-[#FFF8EE] hover:bg-white/20"
                  }`}
                >
                  {formatCategoryLabel(cat)}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Katalog Menu */}
        <div className="mt-5 space-y-8">
          {loading ? (
            <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3">
              {Array.from({ length: 6 }).map((_, i) => (
                <div
                  key={i}
                  className="h-64 animate-pulse rounded-2xl border border-[#EAE2D6] bg-white p-3"
                >
                  <div className="aspect-[16/11] rounded-xl bg-[#EFE6D8]" />
                  <div className="mt-3 h-4 w-3/4 rounded bg-[#EFE6D8]" />
                  <div className="mt-2 h-3 w-1/2 rounded bg-[#F5EFE6]" />
                </div>
              ))}
            </div>
          ) : error ? (
            <div className="rounded-3xl border border-red-200 bg-white p-8 text-center">
              <p className="font-display text-lg font-bold text-[#2A1810]">Menu gagal dimuat</p>
              <p className="mt-1 text-sm text-[#6E5A4B]">{error}</p>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="mt-4 rounded-xl bg-[#2A1810] px-5 py-2.5 text-xs font-bold text-white"
              >
                Coba Lagi
              </button>
            </div>
          ) : filteredGroups.length === 0 ? (
            <div className="rounded-3xl border border-[#EAE2D6] bg-white p-10 text-center">
              <UtensilsCrossed className="mx-auto h-10 w-10 text-[#C4B4A2]" />
              <p className="font-display mt-3 text-lg font-bold text-[#2A1810]">
                Menu tidak ditemukan
              </p>
              <p className="mt-1 text-sm text-[#6E5A4B]">
                Coba kata kunci lain atau pilih kategori Semua.
              </p>
            </div>
          ) : (
            filteredGroups.map(([cat, items]) => (
              <section key={cat}>
                <div className="mb-3.5 flex items-center gap-3">
                  <h2 className="font-display text-xl font-bold text-[#FBBF24] drop-shadow-[0_2px_8px_rgba(0,0,0,0.55)]">
                    {formatCategoryLabel(cat)}
                  </h2>
                  <div className="h-0.5 flex-1 rounded-full bg-gradient-to-r from-[#F59E0B]/75 to-transparent" />
                  <span className="rounded-full bg-[#2A1810]/60 px-2.5 py-0.5 text-[11px] font-bold text-[#FAF7F2]">
                    {items.length} menu
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4">
                  {items.map((menu) => {
                    const soldOut = !menu.tersedia || (menu.stok != null && menu.stok <= 0);
                    const inCartQty = qtyByMenuId.get(menu.id) || 0;
                    const imgSrc = mediaUrl(menu.media_id);
                    const hasPromo = menu.harga_coret != null && menu.harga_coret > menu.harga;
                    const hasCustomize = menu.bisa_pedas || menu.opsi.length > 0;

                    return (
                      <article
                        key={menu.id}
                        onClick={() => !soldOut && setCustomizingMenu(menu)}
                        className={`group flex flex-col overflow-hidden rounded-2xl border bg-[#FFFBF4]/96 shadow-md transition ${
                          soldOut
                            ? "border-[#EAE2D6] opacity-65"
                            : inCartQty > 0
                              ? "cursor-pointer border-[#15803D] ring-1 ring-[#15803D]/25"
                              : "cursor-pointer border-[#EAE2D6] hover:-translate-y-0.5 hover:border-[#D97706]/60 hover:shadow-md"
                        }`}
                      >
                        <div className="relative aspect-[16/11] w-full overflow-hidden bg-[#F3ECE0]">
                          {imgSrc ? (
                            <img
                              src={imgSrc}
                              alt={menu.nama}
                              loading="lazy"
                              className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                            />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#F3ECE0] to-[#E9DFCE] text-[#B09B86]">
                              <UtensilsCrossed className="h-9 w-9" />
                            </div>
                          )}

                          {/* Badge Promo / Habis / Qty di keranjang */}
                          <div className="absolute left-2 top-2 flex flex-wrap gap-1">
                            {soldOut && (
                              <span className="rounded-lg bg-[#2A1810]/90 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-white">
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
                            <span className="absolute right-2 top-2 flex h-6 min-w-6 items-center justify-center rounded-full bg-[#15803D] px-1.5 text-xs font-extrabold text-white shadow-sm">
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
                              <span className="block text-sm font-extrabold text-[#15803D] sm:text-base">
                                {formatRupiah(menu.harga)}
                              </span>
                              {hasPromo && (
                                <span className="block text-[11px] text-[#8A7460] line-through">
                                  {formatRupiah(menu.harga_coret!)}
                                </span>
                              )}
                            </div>

                            <button
                              type="button"
                              disabled={soldOut || !canOrder}
                              onClick={(e) => {
                                e.stopPropagation();
                                handleQuickAdd(menu);
                              }}
                              className="flex h-9 items-center justify-center gap-1 rounded-xl bg-[#2A1810] px-3 text-xs font-bold text-white shadow-xs transition hover:bg-[#C2410C] disabled:cursor-not-allowed disabled:bg-stone-200 disabled:text-stone-500"
                              aria-label={`Tambah ${menu.nama}`}
                            >
                              <Plus className="h-3.5 w-3.5" />
                              <span className="hidden sm:inline">
                                {hasCustomize ? "Pilih" : "Tambah"}
                              </span>
                            </button>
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

        {/* Footer ringkas & link login staf yang sopan */}
        <footer className="mt-14 border-t border-white/15 pt-6 text-center text-xs text-[#FAF7F2]/80">
          <p className="font-semibold text-[#FFF8EE] drop-shadow-xs">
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

      {/* Bar Keranjang Sticky Bawah */}
      {totalItems > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-[#EAE2D6] bg-white/95 px-4 py-3 shadow-[0_-8px_30px_rgba(42,24,16,0.1)] backdrop-blur-md">
          <div className="mx-auto flex max-w-5xl items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setCheckoutOpen(true)}
              className="flex min-w-0 items-center gap-3 text-left"
            >
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#FEF3C7] text-[#C2410C]">
                <ShoppingBag className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <span className="block text-xs font-semibold text-[#6E5A4B]">
                  {totalItems} item di keranjang
                </span>
                <span className="font-display block text-lg font-bold text-[#2A1810]">
                  {formatRupiah(totalCartPrice)}
                </span>
              </div>
            </button>

            <button
              type="button"
              disabled={!canOrder}
              onClick={() => setCheckoutOpen(true)}
              className="rounded-2xl bg-[#C2410C] px-6 py-3 text-sm font-extrabold text-white shadow-sm transition hover:bg-[#9A3412] disabled:bg-stone-300"
            >
              Checkout →
            </button>
          </div>
        </div>
      )}

      {/* Sheet Kustomisasi Menu */}
      <MenuCustomizeSheet
        menu={customizingMenu}
        onClose={() => setCustomizingMenu(null)}
        onAdd={addCartLine}
        canOrder={canOrder}
      />

      {/* Checkout 1 Layar */}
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
