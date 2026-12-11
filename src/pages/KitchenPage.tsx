import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
  Wifi,
  WifiOff,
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
import { Modal } from "../components/ui/Modal";
import { setGlobalBgMediaId } from "../components/ui/GlobalBackground";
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

  // Drawer stok cepat buat staf Dapur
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

  // WebSocket Real-Time via Cloudflare Durable Object (OrderHub room "kitchen")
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
      toast(`Status pesanan diperbarui.`);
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
      toast(nextTersedia ? `"${menu.nama}" tersedia lagi.` : `"${menu.nama}" ditandai habis.`, "info");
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
    <div className="min-h-dvh pb-16">
      {/* Topbar Dapur */}
      <header className="sticky top-0 z-30 border-b border-white/12 bg-[#2A1810]/86 text-[#FAF7F2] shadow-sm backdrop-blur-md">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-2 px-4 py-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#D97706] text-[#2A1810]">
              <ChefHat className="h-5 w-5" />
            </span>
            <div className="leading-tight">
              <span className="font-display block text-base font-bold">Dapur Mbun</span>
              <span className="flex items-center gap-1.5 text-[11px] text-[#E7D8C9]/80">
                {staff.nama}
                <span
                  className={`inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                    wsLive ? "bg-emerald-500/20 text-emerald-300" : "bg-red-500/20 text-red-300"
                  }`}
                >
                  {wsLive ? <Wifi className="h-2.5 w-2.5" /> : <WifiOff className="h-2.5 w-2.5" />}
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
              className={`rounded-xl p-2 text-xs font-bold transition ${
                soundOn ? "bg-white/15 text-[#FBBF24]" : "bg-white/8 text-white/50"
              }`}
              title={soundOn ? "Alarm aktif (klik untuk mute)" : "Alarm mute (klik untuk aktifkan)"}
            >
              {soundOn ? <Bell className="h-4 w-4" /> : <BellOff className="h-4 w-4" />}
            </button>

            <button
              type="button"
              onClick={openQuickStock}
              className="inline-flex items-center gap-1 rounded-xl bg-white/12 px-2.5 py-2 text-xs font-bold hover:bg-white/20"
              title="Tandai menu habis / tersedia"
            >
              <PackageCheck className="h-4 w-4 text-[#FBBF24]" />
              <span className="hidden sm:inline">Stok Cepat</span>
            </button>

            {staff.role === "owner" && (
              <Link
                to="/admin"
                className="inline-flex items-center gap-1 rounded-xl bg-[#D97706] px-2.5 py-2 text-xs font-bold text-white hover:bg-[#B45309]"
              >
                <Settings className="h-4 w-4" />
                <span className="hidden sm:inline">Admin</span>
              </Link>
            )}

            <Link
              to="/"
              className="rounded-xl bg-white/10 p-2 text-[#E7D8C9] hover:bg-white/20"
              title="Lihat Storefront"
            >
              <Store className="h-4 w-4" />
            </Link>

            <button
              type="button"
              onClick={handleLogout}
              className="rounded-xl bg-white/10 p-2 text-[#E7D8C9] hover:bg-red-600/80 hover:text-white"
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
          <div className="relative flex-1 min-w-[200px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8A7460]" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari kode #TM-, nama, atau nomor WA…"
              className="w-full rounded-xl border border-[#DFD3C3] bg-white py-2.5 pl-9 pr-3 text-xs font-medium outline-none focus:border-[#D97706]"
            />
          </div>

          <button
            type="button"
            onClick={() => setDateFilter((d) => (d === "today" ? "all" : "today"))}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-bold ${
              dateFilter === "today"
                ? "border-[#2A1810] bg-[#2A1810] text-white"
                : "border-[#DFD3C3] bg-white text-[#2A1810]"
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
            className="inline-flex items-center gap-1 rounded-xl border border-[#DFD3C3] bg-white px-3 py-2.5 text-xs font-bold text-[#6E5A4B] hover:text-[#2A1810]"
          >
            <Volume2 className="h-3.5 w-3.5 text-[#D97706]" /> Tes Alarm
          </button>

          <button
            type="button"
            onClick={() => fetchOrders(false)}
            className="rounded-xl border border-[#DFD3C3] bg-white p-2.5 text-[#6E5A4B] hover:text-[#2A1810]"
            aria-label="Segarkan"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>

        {/* Tab Status */}
        <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
          {(
            [
              ["menunggu", "Baru Masuk", counts.menunggu],
              ["dibuat", "Dimasak", counts.dibuat],
              ["siap_diantar", "Siap / Diantar", counts.siap_diantar],
              ["selesai", "Selesai", counts.selesai],
              ["batal", "Batal", counts.batal],
            ] as Array<[TabFilter, string, number]>
          ).map(([key, label, count]) => {
            const active = tab === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={`flex shrink-0 items-center gap-2 rounded-2xl border px-4 py-2.5 text-xs font-bold transition ${
                  active
                    ? "border-[#C2410C] bg-[#C2410C] text-white shadow-xs"
                    : "border-[#E5D9C5] bg-white text-[#6E5A4B] hover:border-[#D97706]"
                }`}
              >
                <span>{label}</span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-extrabold ${
                    active ? "bg-white/25 text-white" : "bg-[#F3ECE0] text-[#2A1810]"
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Daftar Pesanan */}
        {loading && orders.length === 0 ? (
          <div className="flex justify-center py-16">
            <Loader2 className="h-7 w-7 animate-spin text-[#C2410C]" />
          </div>
        ) : visibleOrders.length === 0 ? (
          <div className="rounded-3xl border border-[#EAE2D6] bg-white py-14 text-center text-sm text-[#8A7460]">
            Tidak ada pesanan di tab ini.
          </div>
        ) : (
          <div className="space-y-3.5">
            {visibleOrders.map((order) => (
              <KitchenOrderCard
                key={order.id}
                order={order}
                busy={busyId === order.id}
                onStatusChange={handleStatusChange}
                onPaymentChange={handlePaymentChange}
                onOngkirSave={handleOngkirSave}
                onViewProof={(o) => setProofOrder(o)}
                onPrintReceipt={(o) => setReceiptOrder(o)}
              />
            ))}
          </div>
        )}
      </main>

      {/* Modal Preview Bukti Bayar Privat */}
      <Modal
        open={!!proofOrder}
        onClose={() => setProofOrder(null)}
        title={proofOrder ? `Bukti Bayar #${proofOrder.kode}` : ""}
        subtitle={proofOrder ? `${proofOrder.nama} · Total ${proofOrder.total.toLocaleString("id-ID")}` : ""}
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
                className="w-full rounded-2xl bg-[#15803D] py-3 text-sm font-extrabold text-white hover:bg-[#166534]"
              >
                Verifikasi & Tandai Lunas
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

      {/* Modal Stok Cepat Dapur */}
      <Modal
        open={stockDrawerOpen}
        onClose={() => setStockDrawerOpen(false)}
        title="Stok Cepat Menu"
        subtitle="Ketuk tombol untuk menandai menu Habis / Tersedia secara instan"
        maxWidthClass="max-w-md"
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
                className={`rounded-xl px-3.5 py-1.5 text-xs font-extrabold ${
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
      </Modal>
    </div>
  );
}
