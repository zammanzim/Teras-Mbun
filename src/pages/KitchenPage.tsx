import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Bell,
  BellOff,
  Calendar,
  ChefHat,
  Loader2,
  LogOut,
  PackageCheck,
  RefreshCw,
  Search,
  Settings,
  Store,
  Volume2,
} from "lucide-react";
import type {
  MenuItem,
  OrderRecord,
  OrderStatus,
  PaymentStatus,
  StaffUser,
  StoreSettings,
} from "../../shared/types";
import { api } from "../lib/api";
import { playOrderChime } from "../lib/sound";
import { KitchenOrderCard } from "../components/kitchen/KitchenOrderCard";
import { Receipt58mmModal } from "../components/kitchen/Receipt58mmModal";
import { GlidingTabs, type GlidingTabItem } from "../components/ui/GlidingTabs";
import { setGlobalBgMediaId } from "../components/ui/GlobalBackground";
import { Modal } from "../components/ui/Modal";
import { TmSheet } from "../components/ui/TmSheet";
import { useToast } from "../components/ui/ToastProvider";

type TabFilter = "menunggu" | "dibuat" | "siap_diantar" | "selesai" | "batal";

export function KitchenPage() {
  const { toast } = useToast();
  const navigate = useNavigate();

  const [staff, setStaff] = useState<StaffUser | null>(null);
  const [authLoading, setAuthLoading] = useState(true);

  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [settings, setSettings] = useState<StoreSettings | null>(null);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [dateFilter, setDateFilter] = useState<"today" | "all">("today");
  const [search, setSearch] = useState("");
  const [tab, setTab] = useState<TabFilter>("menunggu");
  const [soundOn, setSoundOn] = useState(true);
  const [wsLive, setWsLive] = useState(false);

  const [proofOrder, setProofOrder] = useState<OrderRecord | null>(null);
  const [receiptOrder, setReceiptOrder] = useState<OrderRecord | null>(null);

  const [stockDrawerOpen, setStockDrawerOpen] = useState(false);
  const [menus, setMenus] = useState<MenuItem[]>([]);

  const soundOnRef = useRef(soundOn);
  soundOnRef.current = soundOn;

  useEffect(() => {
    api
      .getMe()
      .then((res) => {
        if (!res.staff) {
          navigate("/login?next=/dapur", { replace: true });
        } else {
          setStaff(res.staff);
        }
      })
      .catch(() => navigate("/login?next=/dapur", { replace: true }))
      .finally(() => setAuthLoading(false));
  }, [navigate]);

  const fetchOrders = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const res = await api.getKitchenOrders(dateFilter, search);
        setOrders(res.orders);
        setSettings(res.settings);
        setGlobalBgMediaId(res.settings.cover_media_id);
      } catch (err) {
        if (!silent) {
          toast(err instanceof Error ? err.message : "Gagal memuat pesanan.", "error");
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [dateFilter, search, toast],
  );

  useEffect(() => {
    if (!staff) return;
    const t = window.setTimeout(() => fetchOrders(false), search ? 250 : 0);
    return () => window.clearTimeout(t);
  }, [staff, fetchOrders, search]);

  useEffect(() => {
    if (!staff) return;
    let closed = false;
    let ws: WebSocket | null = null;
    let reconnectTimer: number | undefined;
    let pingTimer: number | undefined;

    function connect() {
      if (closed) return;
      const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
      ws = new WebSocket(`${proto}//${window.location.host}/api/ws/kitchen`);

      ws.onopen = () => {
        setWsLive(true);
        pingTimer = window.setInterval(() => {
          if (ws?.readyState === WebSocket.OPEN) ws.send("ping");
        }, 25_000);
      };

      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data));
          if (msg.type === "order_created") {
            if (soundOnRef.current) playOrderChime();
            toast(`Pesanan baru masuk #${msg.kode || ""}!`, "info");
            fetchOrders(true);
          } else if (msg.type === "order_updated" || msg.type === "payment_updated") {
            if (msg.type === "payment_updated" && soundOnRef.current) {
              playOrderChime();
              toast(`Bukti bayar masuk untuk #${msg.kode || ""}`, "info");
            }
            fetchOrders(true);
          }
        } catch {
          // ignore
        }
      };

      ws.onclose = () => {
        setWsLive(false);
        if (pingTimer) window.clearInterval(pingTimer);
        if (!closed) {
          reconnectTimer = window.setTimeout(connect, 3500);
        }
      };

      ws.onerror = () => {
        ws?.close();
      };
    }

    connect();

    return () => {
      closed = true;
      if (pingTimer) window.clearInterval(pingTimer);
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      ws?.close();
    };
  }, [staff, fetchOrders, toast]);

  async function handleStatusChange(id: string, status: OrderStatus, reason?: string) {
    setBusyId(id);
    try {
      await api.updateOrderStatus(id, status, reason);
      toast("Status pesanan diperbarui.");
      await fetchOrders(true);
    } catch (err) {
      toast(err instanceof Error ? err.message : "Gagal update status.", "error");
    } finally {
      setBusyId(null);
    }
  }

  async function handlePaymentChange(id: string, statusBayar: PaymentStatus) {
    setBusyId(id);
    try {
      await api.updateOrderPayment(id, statusBayar);
      toast(statusBayar === "lunas" ? "Pembayaran ditandai Lunas!" : "Status bayar diubah.");
      await fetchOrders(true);
    } catch (err) {
      toast(err instanceof Error ? err.message : "Gagal update pembayaran.", "error");
    } finally {
      setBusyId(null);
    }
  }

  async function handleOngkirSave(id: string, ongkir: number) {
    setBusyId(id);
    try {
      await api.updateOrderOngkir(id, ongkir);
      toast("Ongkir final tersimpan & total diperbarui.");
      await fetchOrders(true);
    } catch (err) {
      toast(err instanceof Error ? err.message : "Gagal simpan ongkir.", "error");
    } finally {
      setBusyId(null);
    }
  }

  async function openQuickStock() {
    setStockDrawerOpen(true);
    try {
      const res = await api.getKitchenMenus();
      setMenus(res.menus);
    } catch {
      toast("Gagal memuat daftar menu.", "error");
    }
  }

  async function toggleQuickMenu(menu: MenuItem) {
    try {
      const nextTersedia = !menu.tersedia;
      await api.quickUpdateStock(menu.id, { tersedia: nextTersedia });
      setMenus((prev) =>
        prev.map((m) => (m.id === menu.id ? { ...m, tersedia: nextTersedia } : m)),
      );
      toast(
        nextTersedia ? `"${menu.nama}" tersedia lagi.` : `"${menu.nama}" ditandai habis.`,
        "info",
      );
    } catch (err) {
      toast(err instanceof Error ? err.message : "Gagal mengubah stok.", "error");
    }
  }

  async function handleLogout() {
    await api.logout();
    navigate("/login", { replace: true });
  }

  const counts = useMemo(
    () => ({
      menunggu: orders.filter((o) => o.status === "menunggu").length,
      dibuat: orders.filter((o) => o.status === "dibuat").length,
      siap_diantar: orders.filter((o) => o.status === "siap" || o.status === "diantar").length,
      selesai: orders.filter((o) => o.status === "selesai").length,
      batal: orders.filter((o) => o.status === "batal").length,
    }),
    [orders],
  );

  const kitchenTabs = useMemo<Array<GlidingTabItem<TabFilter>>>(
    () => [
      { key: "menunggu", label: "Baru Masuk", badge: counts.menunggu },
      { key: "dibuat", label: "Dimasak", badge: counts.dibuat },
      { key: "siap_diantar", label: "Siap / Diantar", badge: counts.siap_diantar },
      { key: "selesai", label: "Selesai", badge: counts.selesai },
      { key: "batal", label: "Batal", badge: counts.batal },
    ],
    [counts],
  );

  const visibleOrders = useMemo(() => {
    return orders.filter((o) => {
      if (tab === "siap_diantar") return o.status === "siap" || o.status === "diantar";
      return o.status === tab;
    });
  }, [orders, tab]);

  if (authLoading) {
    return (
      <div className="flex min-h-dvh items-center justify-center">
        <Loader2 className="h-7 w-7 animate-spin text-[#FBBF24]" />
      </div>
    );
  }

  if (!staff) return null;

  return (
    <div className="tm-view-enter min-h-dvh pb-16">
      {/* Topbar Dapur */}
      <header className="sticky top-0 z-30 border-b border-white/12 bg-[#22120B]/86 text-[#FAF7F2] shadow-sm backdrop-blur-lg">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-2 px-4 py-3">
          <div className="group flex items-center gap-2.5">
            <span className="tm-logo-tilt flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#FBBF24] to-[#D97706] text-[#2A1810] shadow-xs">
              <ChefHat className="h-5 w-5" />
            </span>
            <div className="leading-tight">
              <span className="font-display block text-base font-bold">Dapur Mbun</span>
              <span className="flex items-center gap-1.5 text-[11px] text-[#E7D8C9]/85">
                {staff.nama}
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-extrabold ${
                    wsLive
                      ? "border-emerald-400/30 bg-emerald-500/20 text-emerald-200"
                      : "border-red-400/30 bg-red-500/20 text-red-200"
                  }`}
                >
                  <span className={`tm-live-dot ${wsLive ? "is-green" : "is-red"}`} />
                  {wsLive ? "Live" : "Offline"}
                </span>
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                const next = !soundOn;
                setSoundOn(next);
                if (next) playOrderChime();
                toast(next ? "Alarm suara aktif!" : "Alarm suara dimatikan.", "info");
              }}
              className={`tm-press rounded-xl p-2 text-xs font-bold ${
                soundOn ? "bg-white/15 text-[#FBBF24]" : "bg-white/8 text-white/50"
              }`}
              title={soundOn ? "Alarm aktif (klik untuk mute)" : "Alarm mute (klik untuk aktifkan)"}
            >
              {soundOn ? <Bell className="h-4 w-4" /> : <BellOff className="h-4 w-4" />}
            </button>

            <button
              type="button"
              onClick={openQuickStock}
              className="tm-press inline-flex items-center gap-1 rounded-xl bg-white/12 px-2.5 py-2 text-xs font-bold hover:bg-white/20"
              title="Tandai menu habis / tersedia"
            >
              <PackageCheck className="h-4 w-4 text-[#FBBF24]" />
              <span className="hidden sm:inline">Stok Cepat</span>
            </button>

            {staff.role === "owner" && (
              <Link
                to="/admin"
                className="tm-press inline-flex items-center gap-1 rounded-xl bg-gradient-to-r from-[#F59E0B] to-[#D97706] px-2.5 py-2 text-xs font-extrabold text-[#2A1810] shadow-xs"
              >
                <Settings className="h-4 w-4" />
                <span className="hidden sm:inline">Admin</span>
              </Link>
            )}

            <Link
              to="/"
              className="tm-press rounded-xl bg-white/10 p-2 text-[#E7D8C9] hover:bg-white/20"
              title="Lihat Storefront"
            >
              <Store className="h-4 w-4" />
            </Link>

            <button
              type="button"
              onClick={handleLogout}
              className="tm-press rounded-xl bg-white/10 p-2 text-[#E7D8C9] hover:bg-red-600/80 hover:text-white"
              title="Keluar"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-4 px-4 pt-4">
        {/* Bar Kontrol Filter Tanggal WIB + Cari + Tes Bunyi */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[200px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8A7460]" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari kode #TM-, nama, atau nomor WA…"
              className="w-full rounded-xl border border-white/25 bg-[#FFFBF4]/96 py-2.5 pl-9 pr-3 text-xs font-medium outline-none focus:border-[#F59E0B] focus:bg-white"
            />
          </div>

          <button
            type="button"
            onClick={() => setDateFilter((d) => (d === "today" ? "all" : "today"))}
            className={`tm-press inline-flex items-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-bold ${
              dateFilter === "today"
                ? "border-[#F59E0B]/60 bg-[#22120B]/88 text-[#FBBF24]"
                : "border-white/25 bg-[#FFFBF4]/95 text-[#2A1810]"
            }`}
          >
            <Calendar className="h-3.5 w-3.5" />
            {dateFilter === "today" ? "Hari Ini (WIB)" : "Semua Tanggal"}
          </button>

          <button
            type="button"
            onClick={() => {
              playOrderChime();
              toast("Tes bunyi alarm dapur!");
            }}
            className="tm-press inline-flex items-center gap-1 rounded-xl border border-white/25 bg-[#FFFBF4]/95 px-3 py-2.5 text-xs font-bold text-[#6E5A4B] hover:text-[#2A1810]"
          >
            <Volume2 className="h-3.5 w-3.5 text-[#D97706]" /> Tes Alarm
          </button>

          <button
            type="button"
            onClick={() => fetchOrders(false)}
            className="tm-press rounded-xl border border-white/25 bg-[#FFFBF4]/95 p-2.5 text-[#6E5A4B] hover:text-[#2A1810]"
            aria-label="Segarkan"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>

        {/* Gliding Pill Status Tabs */}
        <GlidingTabs items={kitchenTabs} value={tab} onChange={setTab} variant="glass" />

        {/* Daftar Pesanan */}
        {loading && orders.length === 0 ? (
          <div className="space-y-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <div
                key={i}
                className="space-y-3 rounded-3xl border border-white/35 bg-[#FFFBF4]/95 p-5 shadow-md"
              >
                <div className="flex justify-between">
                  <div className="tm-skel h-6 w-28 rounded-lg" />
                  <div className="tm-skel h-6 w-20 rounded-full" />
                </div>
                <div className="tm-skel h-16 w-full rounded-xl" />
              </div>
            ))}
          </div>
        ) : visibleOrders.length === 0 ? (
          <div className="tm-view-enter rounded-3xl border border-white/35 bg-[#FFFBF4]/95 py-14 text-center text-sm font-semibold text-[#8A7460] shadow-md">
            Tidak ada pesanan di tab ini.
          </div>
        ) : (
          <div key={tab} className="space-y-3.5">
            {visibleOrders.map((order, idx) => (
              <div
                key={order.id}
                style={{ "--tm-i": idx } as CSSProperties}
                className="tm-card-enter"
              >
                <KitchenOrderCard
                  order={order}
                  busy={busyId === order.id}
                  onStatusChange={handleStatusChange}
                  onPaymentChange={handlePaymentChange}
                  onOngkirSave={handleOngkirSave}
                  onViewProof={(o) => setProofOrder(o)}
                  onPrintReceipt={(o) => setReceiptOrder(o)}
                />
              </div>
            ))}
          </div>
        )}
      </main>

      {/* Modal Preview Bukti Bayar Privat */}
      <Modal
        open={!!proofOrder}
        onClose={() => setProofOrder(null)}
        title={proofOrder ? `Bukti Bayar #${proofOrder.kode}` : ""}
        subtitle={
          proofOrder ? `${proofOrder.nama} · Total ${proofOrder.total.toLocaleString("id-ID")}` : ""
        }
        maxWidthClass="max-w-md"
      >
        {proofOrder?.bukti_bayar_media_id && (
          <div className="space-y-4 p-5">
            <img
              src={`/api/kitchen/proof/${proofOrder.bukti_bayar_media_id}`}
              alt={`Bukti bayar ${proofOrder.kode}`}
              className="max-h-[60dvh] w-full rounded-2xl border border-[#EAE2D6] bg-white object-contain"
            />
            {proofOrder.status_bayar !== "lunas" && (
              <button
                type="button"
                onClick={() => {
                  handlePaymentChange(proofOrder.id, "lunas");
                  setProofOrder(null);
                }}
                className="tm-press w-full rounded-2xl bg-[#15803D] py-3 text-sm font-extrabold text-white hover:bg-[#166534]"
              >
                Verifikasi &amp; Tandai Lunas
              </button>
            )}
          </div>
        )}
      </Modal>

      {/* Modal Cetak Struk Thermal 58mm */}
      <Receipt58mmModal
        order={receiptOrder}
        settings={settings}
        onClose={() => setReceiptOrder(null)}
      />

      {/* Sheet Stok Cepat Dapur (60fps drag-to-dismiss) */}
      <TmSheet
        open={stockDrawerOpen}
        onClose={() => setStockDrawerOpen(false)}
        title="Stok Cepat Menu"
        subtitle="Ketuk tombol untuk menandai menu Habis / Tersedia secara instan"
        icon={PackageCheck}
        size="compact"
      >
        <div className="divide-y divide-[#F0E8DC] p-4">
          {menus.map((m) => (
            <div key={m.id} className="flex items-center justify-between gap-3 py-2.5">
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-[#2A1810]">{m.nama}</p>
                <p className="text-xs text-[#8A7460]">
                  {m.stok != null ? `Stok angka: ${m.stok}` : "Stok bebas (toggle)"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => toggleQuickMenu(m)}
                className={`tm-press rounded-xl px-3.5 py-1.5 text-xs font-extrabold ${
                  m.tersedia
                    ? "bg-[#DCFCE7] text-[#166534] hover:bg-[#BBF7D0]"
                    : "bg-[#FEE2E2] text-[#991B1B] hover:bg-[#FECACA]"
                }`}
              >
                {m.tersedia ? "Tersedia" : "Habis"}
              </button>
            </div>
          ))}
        </div>
      </TmSheet>
    </div>
  );
}
