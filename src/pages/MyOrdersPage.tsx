import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Link, useParams } from "react-router-dom";
import {
  ArrowLeft,
  Banknote,
  Bike,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Flame,
  MapPin,
  MessageCircle,
  Plus,
  QrCode,
  ReceiptText,
  RefreshCw,
  Sparkles,
  StickyNote,
  Store,
  User,
  XCircle,
} from "lucide-react";
import {
  FULFILLMENT_LABEL,
  ORDER_STATUS_META,
  PAYMENT_STATUS_META,
  formatRupiah,
  type OrderRecord,
  type OrderStatus,
  type StoreSettings,
} from "../../shared/types";
import { api } from "../lib/api";
import { loadOrderTokens, saveOrderToken } from "../lib/storage";
import { buildBuyerToSellerMessage, buildWhatsAppUrl } from "../lib/whatsapp";
import { QrisPaymentBox } from "../components/customer/QrisPaymentBox";
import { CommandDock } from "../components/ui/CommandDock";
import { setGlobalBgMediaId } from "../components/ui/GlobalBackground";
import { useToast } from "../components/ui/ToastProvider";

const PROGRESS_STEPS: Array<{ status: OrderStatus; label: string }> = [
  { status: "menunggu", label: "Menunggu" },
  { status: "dibuat", label: "Dimasak" },
  { status: "siap", label: "Siap" },
  { status: "selesai", label: "Selesai" },
];

const DELIVERY_STEPS: Array<{ status: OrderStatus; label: string }> = [
  { status: "menunggu", label: "Menunggu" },
  { status: "dibuat", label: "Dimasak" },
  { status: "diantar", label: "Diantar" },
  { status: "selesai", label: "Selesai" },
];

const wibDateKeyFmt = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Jakarta",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

function wibDayKey(dateLike: string | Date): string {
  const d = typeof dateLike === "string" ? new Date(dateLike) : dateLike;
  return wibDateKeyFmt.format(d);
}

function stepIndex(order: OrderRecord): number {
  const steps = order.metode_ambil === "delivery" ? DELIVERY_STEPS : PROGRESS_STEPS;
  if (order.metode_ambil === "delivery" && order.status === "siap") return 1;
  return steps.findIndex((s) => s.status === order.status);
}

function formatWibDateTime(iso: string): string {
  return new Date(iso).toLocaleString("id-ID", {
    timeZone: "Asia/Jakarta",
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function MyOrdersPage() {
  const { token: urlToken } = useParams<{ token?: string }>();
  const { toast } = useToast();

  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [settings, setSettings] = useState<StoreSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [showOlder, setShowOlder] = useState(false);
  const [liveConnected, setLiveConnected] = useState(false);

  const socketsRef = useRef<WebSocket[]>([]);

  const loadOrders = useCallback(
    async (silent = false) => {
      if (urlToken) saveOrderToken(urlToken);
      const tokens = loadOrderTokens();

      if (!silent) setLoading(true);
      try {
        const [sf, ordRes] = await Promise.all([
          api.getStorefront().catch(() => null),
          tokens.length > 0 ? api.trackByTokens(tokens) : Promise.resolve({ orders: [] }),
        ]);
        if (sf) {
          setSettings(sf.settings);
          setGlobalBgMediaId(sf.settings.cover_media_id);
        }
        setOrders(ordRes.orders);
      } catch (err) {
        if (!silent) {
          toast(err instanceof Error ? err.message : "Gagal memuat riwayat pesanan.", "error");
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [urlToken, toast],
  );

  useEffect(() => {
    loadOrders(false);
  }, [loadOrders]);

  useEffect(() => {
    socketsRef.current.forEach((ws) => {
      try {
        ws.close();
      } catch {
        // ignore
      }
    });
    socketsRef.current = [];
    setLiveConnected(false);

    const activeTokens = orders
      .filter((o) => o.tracking_token && o.status !== "selesai" && o.status !== "batal")
      .map((o) => o.tracking_token!)
      .slice(0, 5);

    if (activeTokens.length === 0) return;

    const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
    const created: WebSocket[] = [];
    let pingTimer: number | undefined;

    for (const tok of activeTokens) {
      const ws = new WebSocket(`${proto}//${window.location.host}/api/ws/order/${tok}`);
      ws.onopen = () => setLiveConnected(true);
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data));
          if (msg.type === "order_updated" || msg.type === "payment_updated") {
            loadOrders(true);
          }
        } catch {
          // ignore
        }
      };
      created.push(ws);
    }
    socketsRef.current = created;

    pingTimer = window.setInterval(() => {
      created.forEach((ws) => {
        if (ws.readyState === WebSocket.OPEN) ws.send("ping");
      });
    }, 25_000);

    return () => {
      if (pingTimer) window.clearInterval(pingTimer);
      created.forEach((ws) => {
        try {
          ws.close();
        } catch {
          // ignore
        }
      });
    };
  }, [orders.map((o) => `${o.id}:${o.status}`).join(","), loadOrders]);

  // Pisahkan semua pesanan hari ini (WIB) vs pesanan lewat sehari (kemarin & sebelumnya)
  const { todayOrders, olderOrders } = useMemo(() => {
    const todayKey = wibDayKey(new Date());
    const today: OrderRecord[] = [];
    const older: OrderRecord[] = [];
    for (const o of orders) {
      if (wibDayKey(o.created_at) === todayKey) today.push(o);
      else older.push(o);
    }
    return { todayOrders: today, olderOrders: older };
  }, [orders]);

  const renderOrderCard = (order: OrderRecord, orderIdx: number) => {
    const statusMeta = ORDER_STATUS_META[order.status];
    const payMeta = PAYMENT_STATUS_META[order.status_bayar];
    const steps = order.metode_ambil === "delivery" ? DELIVERY_STEPS : PROGRESS_STEPS;
    const curStep = stepIndex(order);
    const progressPct =
      curStep <= 0 ? 14 : Math.min(100, Math.round(((curStep + 0.5) / steps.length) * 100));
    const sellerWaUrl = settings?.wa_penjual
      ? buildWhatsAppUrl(settings.wa_penjual, buildBuyerToSellerMessage(order))
      : null;
    const isUnpaidQris =
      order.metode_bayar === "qris" && order.status_bayar !== "lunas" && order.status !== "batal";
    const totalQty = order.items.reduce((s, it) => s + it.qty, 0);

    return (
      <section
        key={order.id}
        style={{ "--tm-i": orderIdx } as CSSProperties}
        className="tm-card-enter overflow-hidden rounded-3xl border border-white/14 bg-[#1B0F09]/94 text-[#FFF8EE] shadow-[0_14px_34px_rgba(8,3,1,0.48)]"
      >
        {/* Strip aksen hangat di atas kartu */}
        <div className="h-1 w-full bg-gradient-to-r from-[#F59E0B] via-[#EA580C] to-[#FBBF24]" />

        <div className="space-y-4 p-5">
          {/* Header Kode & Status */}
          <div className="flex flex-wrap items-start justify-between gap-2.5">
            <div>
              <div className="flex items-center gap-2">
                <span className="font-display text-2xl font-bold tracking-tight text-[#FFF8EE]">
                  #{order.kode}
                </span>
                <span className="rounded-lg border border-white/12 bg-white/[0.06] px-2 py-0.5 text-[10.5px] font-bold text-[#FDE68A]">
                  {totalQty} item
                </span>
              </div>
              <p className="mt-1 flex items-center gap-1.5 text-xs text-[#E7D8C9]/70">
                <Clock className="h-3.5 w-3.5 text-[#FBBF24]" />
                {formatWibDateTime(order.created_at)} WIB
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <span
                className="rounded-full px-3 py-1 text-xs font-extrabold"
                style={{ backgroundColor: statusMeta.bg, color: statusMeta.color }}
              >
                {statusMeta.label}
              </span>
              <span
                className="rounded-full px-2.5 py-1 text-[11px] font-bold"
                style={{ backgroundColor: payMeta.bg, color: payMeta.color }}
              >
                {payMeta.label}
              </span>
            </div>
          </div>

          {/* Timeline Progres atau Alasan Batal */}
          {order.status === "batal" ? (
            <div className="flex items-start gap-2.5 rounded-2xl border border-red-400/35 bg-red-500/16 p-3.5 text-sm text-red-100">
              <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-400" />
              <div>
                <p className="font-bold">Pesanan Dibatalkan</p>
                {order.alasan_batal && (
                  <p className="mt-0.5 text-xs text-red-200/85">Alasan: {order.alasan_batal}</p>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-2.5 rounded-2xl border border-white/10 bg-black/24 p-3.5">
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#22C55E] via-[#F59E0B] to-[#EA580C] transition-all duration-500 ease-out"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              <ol className="grid grid-cols-4 gap-1.5">
                {steps.map((st, idx) => {
                  const done = curStep > idx;
                  const active = curStep === idx;
                  return (
                    <li
                      key={st.status}
                      className={`flex flex-col items-center gap-1 rounded-xl border px-1 py-2 text-center text-[11px] font-extrabold transition-colors duration-200 ${
                        active
                          ? "border-[#FBBF24] bg-gradient-to-b from-[#F59E0B] to-[#D97706] text-[#2A1810]"
                          : done
                            ? "border-emerald-400/35 bg-emerald-500/18 text-emerald-200"
                            : "border-white/10 bg-white/[0.04] text-[#E7D8C9]/55"
                      }`}
                    >
                      {done ? (
                        <Check className="h-3.5 w-3.5" strokeWidth={2.8} />
                      ) : active ? (
                        <Sparkles className="h-3.5 w-3.5" />
                      ) : (
                        <span className="h-3.5 w-3.5 leading-none">{idx + 1}</span>
                      )}
                      <span>{st.label}</span>
                    </li>
                  );
                })}
              </ol>
            </div>
          )}

          {/* Pembayaran QRIS (langsung terintegrasi dengan tombol "Sudah bayar? Hubungi Penjual via WhatsApp") */}
          <QrisPaymentBox
            order={order}
            qrisMediaId={settings?.qris_media_id || null}
            sellerWaUrl={sellerWaUrl}
          />

          {/* ===== RINCIAN PESANAN (Receipt Style Smoked Espresso) ===== */}
          <div className="overflow-hidden rounded-2xl border border-white/12 bg-black/28">
            <div className="flex items-center justify-between border-b border-dashed border-white/12 bg-white/[0.04] px-4 py-2.5">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#FDE68A]">
                <ReceiptText className="h-3.5 w-3.5 text-[#FBBF24]" /> Rincian Pesanan
              </span>
              <span className="inline-flex items-center gap-1 rounded-md bg-white/10 px-2 py-0.5 text-[10.5px] font-bold text-[#FFF8EE]">
                {order.metode_bayar === "qris" ? (
                  <QrCode className="h-3 w-3 text-[#FBBF24]" />
                ) : (
                  <Banknote className="h-3 w-3 text-emerald-300" />
                )}
                {order.metode_bayar.toUpperCase()}
              </span>
            </div>

            <ul className="divide-y divide-white/8 px-4 py-1">
              {order.items.map((it, idx) => (
                <li key={idx} className="flex items-start justify-between gap-3 py-3">
                  <div className="flex min-w-0 items-start gap-2.5">
                    <span className="tabular mt-0.5 flex h-6 min-w-6 shrink-0 items-center justify-center rounded-lg bg-[#F59E0B]/20 px-1.5 text-xs font-black text-[#FBBF24]">
                      {it.qty}×
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-bold leading-snug text-[#FFF8EE]">
                        {it.nama_snapshot}
                      </p>
                      {(it.level_pedas > 0 || it.opsi_terpilih.length > 0) && (
                        <div className="mt-1 flex flex-wrap gap-1 text-[11px]">
                          {it.level_pedas > 0 && (
                            <span className="inline-flex items-center gap-0.5 rounded-md bg-[#EA580C]/25 px-1.5 py-0.5 font-bold text-orange-200">
                              <Flame className="h-2.5 w-2.5" /> Pedas Lv.{it.level_pedas}
                            </span>
                          )}
                          {it.opsi_terpilih.map((o, i2) => (
                            <span
                              key={i2}
                              className="rounded-md bg-white/10 px-1.5 py-0.5 text-[#E7D8C9]"
                            >
                              {o.pilihan}
                            </span>
                          ))}
                        </div>
                      )}
                      {it.catatan_item && (
                        <p className="mt-1 text-xs italic text-[#E7D8C9]/65">
                          "{it.catatan_item}"
                        </p>
                      )}
                    </div>
                  </div>
                  <span className="tabular shrink-0 text-sm font-extrabold text-[#FBBF24]">
                    {formatRupiah(it.subtotal)}
                  </span>
                </li>
              ))}
            </ul>

            {/* Ringkasan Harga */}
            <div className="space-y-1.5 border-t border-dashed border-white/14 bg-white/[0.03] px-4 py-3 text-xs">
              <div className="flex justify-between text-[#E7D8C9]/80">
                <span>Subtotal</span>
                <span className="tabular font-semibold text-[#FFF8EE]">
                  {formatRupiah(order.subtotal)}
                </span>
              </div>
              {order.diskon > 0 && (
                <div className="flex justify-between text-emerald-300">
                  <span>Diskon ({order.voucher_kode || "Promo"})</span>
                  <span className="tabular font-bold">-{formatRupiah(order.diskon)}</span>
                </div>
              )}
              {order.metode_ambil === "delivery" && (
                <div className="flex justify-between text-[#E7D8C9]/80">
                  <span>Ongkir ({order.zona_ongkir_nama || "Antar"})</span>
                  <span className="tabular font-semibold text-[#FFF8EE]">
                    {order.ongkir_perlu_konfirmasi
                      ? "Menunggu Konfirmasi"
                      : `+${formatRupiah(order.ongkir)}`}
                  </span>
                </div>
              )}
              <div className="mt-2 flex items-baseline justify-between border-t border-white/12 pt-2.5">
                <span className="text-sm font-extrabold text-[#FFF8EE]">Total Bayar</span>
                <span className="tabular font-display text-xl font-bold text-[#FBBF24]">
                  {formatRupiah(order.total)}
                </span>
              </div>
            </div>
          </div>

          {/* Info Penerimaan 2-Kolom Rapi */}
          <div className="grid gap-2.5 rounded-2xl border border-white/10 bg-white/[0.04] p-3.5 text-xs sm:grid-cols-2">
            <div className="flex items-start gap-2.5">
              <User className="mt-0.5 h-4 w-4 shrink-0 text-[#FBBF24]" />
              <div className="min-w-0">
                <span className="block text-[10.5px] font-semibold uppercase tracking-wider text-[#E7D8C9]/60">
                  Pemesan
                </span>
                <span className="block truncate font-bold text-[#FFF8EE]">{order.nama}</span>
                <span className="block text-[11px] text-[#E7D8C9]/75">{order.wa}</span>
              </div>
            </div>

            <div className="flex items-start gap-2.5">
              {order.metode_ambil === "delivery" ? (
                <Bike className="mt-0.5 h-4 w-4 shrink-0 text-[#FBBF24]" />
              ) : (
                <Store className="mt-0.5 h-4 w-4 shrink-0 text-[#FBBF24]" />
              )}
              <div className="min-w-0">
                <span className="block text-[10.5px] font-semibold uppercase tracking-wider text-[#E7D8C9]/60">
                  Penerimaan &amp; Jadwal
                </span>
                <span className="block font-bold text-[#FFF8EE]">
                  {FULFILLMENT_LABEL[order.metode_ambil]}
                </span>
                <span className="block text-[11px] text-[#FDE68A]">
                  {order.kapan === "terjadwal" && order.waktu_teks
                    ? order.waktu_teks
                    : "Sekarang"}
                </span>
              </div>
            </div>

            {order.alamat && (
              <div className="flex items-start gap-2.5 sm:col-span-2">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#FBBF24]" />
                <div className="min-w-0">
                  <span className="block text-[10.5px] font-semibold uppercase tracking-wider text-[#E7D8C9]/60">
                    Alamat Pengantaran
                  </span>
                  <span className="block leading-relaxed font-semibold text-[#FFF8EE]">
                    {order.alamat}
                  </span>
                </div>
              </div>
            )}

            {order.catatan && (
              <div className="flex items-start gap-2.5 sm:col-span-2">
                <StickyNote className="mt-0.5 h-4 w-4 shrink-0 text-[#FBBF24]" />
                <div className="min-w-0">
                  <span className="block text-[10.5px] font-semibold uppercase tracking-wider text-[#E7D8C9]/60">
                    Catatan Pesanan
                  </span>
                  <span className="block leading-relaxed font-semibold text-[#FFF8EE]">
                    {order.catatan}
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Tombol WA di bawah hanya muncul bila bukan QRIS belum bayar (karena sudah ada di dalam box QRIS) */}
          {sellerWaUrl && !isUnpaidQris && (
            <a
              href={sellerWaUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="tm-press flex w-full items-center justify-center gap-2 rounded-2xl bg-[#15803D] px-4 py-3 text-xs font-extrabold text-white hover:bg-[#166534]"
            >
              <MessageCircle className="h-4 w-4" /> Hubungi Penjual via WhatsApp
            </a>
          )}
        </div>
      </section>
    );
  };

  return (
    <div className="tm-view-enter min-h-dvh pb-28 sm:pb-16">
      <header className="sticky top-0 z-30 border-b border-white/12 bg-[#1D1009]/96 text-[#FAF7F2] shadow-[0_4px_16px_rgba(8,3,1,0.36)]">
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-3 px-4 py-3">
          <Link
            to="/"
            className="tm-press inline-flex items-center gap-2 rounded-xl px-2.5 py-1.5 text-sm font-bold text-[#FFF8EE] hover:bg-white/12"
          >
            <ArrowLeft className="h-4 w-4 text-[#FBBF24]" /> Kembali ke Menu
          </Link>

          <div className="flex items-center gap-2">
            {liveConnected && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/18 px-2.5 py-1 text-[11px] font-extrabold text-emerald-200">
                <span className="tm-live-dot is-green" /> Live
              </span>
            )}
            <button
              type="button"
              onClick={() => loadOrders(false)}
              className="tm-press rounded-xl border border-white/15 bg-white/10 p-2 text-[#FFF8EE] hover:bg-white/20"
              aria-label="Segarkan status"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-2xl space-y-5 px-4 pt-5">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#FFF8EE] drop-shadow-[0_2px_8px_rgba(0,0,0,0.55)]">
            Pesanan Saya
          </h1>
          <p className="text-xs text-[#F3E6D3]/90">
            Status pesananmu terupdate otomatis tanpa perlu refresh.
          </p>
        </div>

        {loading ? (
          <div className="space-y-4 rounded-3xl border border-white/14 bg-[#1B0F09]/92 p-5 shadow-lg">
            <div className="flex items-center justify-between">
              <div className="tm-skel-dark h-7 w-32 rounded-lg" />
              <div className="tm-skel-dark h-6 w-24 rounded-full" />
            </div>
            <div className="grid grid-cols-4 gap-2">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="tm-skel-dark h-14 rounded-xl" />
              ))}
            </div>
            <div className="tm-skel-dark h-28 w-full rounded-2xl" />
          </div>
        ) : orders.length === 0 ? (
          <div className="tm-card-enter rounded-3xl border border-white/14 bg-[#1B0F09]/94 p-10 text-center text-[#FFF8EE] shadow-lg">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#F59E0B]/20 text-[#FBBF24]">
              <ReceiptText className="h-7 w-7" />
            </div>
            <h2 className="font-display mt-4 text-xl font-bold">Belum ada pesanan di HP ini</h2>
            <p className="mt-1.5 text-sm text-[#E7D8C9]/75">
              Semua pesanan yang kamu buat bakal otomatis tersimpan dan terpantau live di sini.
            </p>
            <Link
              to="/"
              className="tm-press mt-5 inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-[#F59E0B] to-[#FBBF24] px-6 py-3 text-sm font-black text-[#2A1810]"
            >
              <Plus className="h-4 w-4" /> Lihat Menu &amp; Pesan
            </Link>
          </div>
        ) : (
          <>
            {/* Semua Pesanan Hari Ini (WIB) langsung tampil penuh */}
            {todayOrders.length > 0 ? (
              <div className="space-y-4">
                {todayOrders.map((order, idx) => renderOrderCard(order, idx))}
              </div>
            ) : (
              <div className="rounded-2xl border border-white/14 bg-[#1B0F09]/90 p-5 text-center text-[#FFF8EE]">
                <p className="font-display text-base font-bold">Belum ada pesanan hari ini</p>
                <p className="mt-1 text-xs text-[#E7D8C9]/70">
                  Kamu punya {olderOrders.length} riwayat pesanan dari hari sebelumnya di bawah.
                </p>
              </div>
            )}

            {/* Pesanan lewat sehari baru muncul tombol "Lihat semua riwayat pesanan" */}
            {olderOrders.length > 0 && (
              <div className="space-y-4">
                <button
                  type="button"
                  onClick={() => setShowOlder((v) => !v)}
                  className="tm-press flex w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-white/30 bg-[#1B0F09]/88 py-3 text-xs font-bold text-[#FFF8EE] hover:border-[#F59E0B]/60 hover:text-[#FBBF24]"
                >
                  {showOlder ? (
                    <>
                      <ChevronUp className="h-4 w-4" /> Sembunyikan riwayat lama
                    </>
                  ) : (
                    <>
                      <ChevronDown className="h-4 w-4" /> Lihat semua riwayat pesanan (
                      {olderOrders.length} sebelumnya)
                    </>
                  )}
                </button>

                {showOlder && (
                  <div className="tm-view-enter space-y-4">
                    <div className="flex items-center gap-3">
                      <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#FDE68A]/85">
                        Riwayat Hari Sebelumnya
                      </span>
                      <div className="h-px flex-1 bg-white/15" />
                    </div>
                    {olderOrders.map((order, idx) => renderOrderCard(order, idx))}
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </main>

      <CommandDock savedOrderCount={todayOrders.length} />
    </div>
  );
}
