import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { Link, useParams } from "react-router-dom";
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Flame,
  Loader2,
  MapPin,
  MessageCircle,
  Plus,
  ReceiptText,
  RefreshCw,
  Search,
  Sparkles,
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
import { loadCart, loadOrderTokens, saveOrderToken } from "../lib/storage";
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

  const [lookupOpen, setLookupOpen] = useState(false);
  const [lookupKode, setLookupKode] = useState("");
  const [lookupWa4, setLookupWa4] = useState("");
  const [lookupLoading, setLookupLoading] = useState(false);

  const socketsRef = useRef<WebSocket[]>([]);
  const cartCount = loadCart().reduce((s, c) => s + c.qty, 0);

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

  async function handleLookup(e: React.FormEvent) {
    e.preventDefault();
    setLookupLoading(true);
    try {
      const res = await api.trackByCodeAndWa(lookupKode, lookupWa4);
      const found = res.orders[0];
      if (found?.tracking_token) {
        saveOrderToken(found.tracking_token);
        toast(`Pesanan #${found.kode} ditemukan!`);
        setLookupKode("");
        setLookupWa4("");
        setLookupOpen(false);
        await loadOrders(false);
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : "Pesanan tidak ditemukan.", "error");
    } finally {
      setLookupLoading(false);
    }
  }

  const visibleOrders = showOlder ? orders : orders.slice(0, 1);

  return (
    <div className="tm-view-enter min-h-dvh pb-28 sm:pb-16">
      <header className="sticky top-0 z-30 border-b border-white/12 bg-[#22120B]/84 text-[#FAF7F2] shadow-sm backdrop-blur-lg">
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
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="font-display text-2xl font-bold text-[#FFF8EE] drop-shadow-[0_2px_8px_rgba(0,0,0,0.55)]">
              Pesanan Saya
            </h1>
            <p className="text-xs text-[#F3E6D3]/90">
              Status pesananmu terupdate otomatis tanpa perlu refresh.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setLookupOpen((v) => !v)}
            className="tm-press inline-flex items-center gap-1.5 rounded-xl border border-white/20 bg-[#22120B]/75 px-3.5 py-2 text-xs font-bold text-[#FFF8EE] shadow-xs backdrop-blur-md hover:bg-[#22120B]/92"
          >
            <Search className="h-3.5 w-3.5 text-[#FBBF24]" />
            <span>{lookupOpen ? "Tutup Pencarian" : "Lacak dari HP Lain"}</span>
          </button>
        </div>

        {/* Smooth Accordion Lacak Lintas Perangkat */}
        <div className={`tm-accordion ${lookupOpen ? "open" : ""}`}>
          <div>
            <form
              onSubmit={handleLookup}
              className="space-y-3 rounded-2xl border border-[#DFD3C3] bg-[#FFFBF4]/98 p-4 shadow-md"
            >
              <p className="text-xs font-semibold text-[#6E5A4B]">
                Masukkan kode pesanan (contoh: <b>TM-7K4P</b>) dan{" "}
                <b>4 digit terakhir nomor WA</b> untuk menjaga privasi alamatmu.
              </p>
              <div className="grid gap-2.5 sm:grid-cols-2">
                <input
                  type="text"
                  required
                  value={lookupKode}
                  onChange={(e) => setLookupKode(e.target.value.toUpperCase())}
                  placeholder="Kode (mis. TM-7K4P)"
                  className="rounded-xl border border-[#DFD3C3] bg-white px-3.5 py-2.5 text-sm uppercase outline-none focus:border-[#D97706] focus:ring-2 focus:ring-[#D97706]/20"
                />
                <input
                  type="text"
                  required
                  inputMode="numeric"
                  maxLength={4}
                  value={lookupWa4}
                  onChange={(e) => setLookupWa4(e.target.value.replace(/\D/g, "").slice(0, 4))}
                  placeholder="4 digit akhir No. WA"
                  className="rounded-xl border border-[#DFD3C3] bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#D97706] focus:ring-2 focus:ring-[#D97706]/20"
                />
              </div>
              <button
                type="submit"
                disabled={lookupLoading}
                className="tm-press flex w-full items-center justify-center gap-2 rounded-xl bg-[#2A1810] py-2.5 text-xs font-bold text-white hover:bg-[#C2410C] disabled:opacity-50"
              >
                {lookupLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Search className="h-4 w-4" />
                )}
                Cari Pesanan
              </button>
            </form>
          </div>
        </div>

        {loading ? (
          <div className="space-y-4 rounded-3xl border border-white/40 bg-[#FFFBF4]/95 p-5 shadow-lg">
            <div className="flex items-center justify-between">
              <div className="tm-skel h-7 w-32 rounded-lg" />
              <div className="tm-skel h-6 w-24 rounded-full" />
            </div>
            <div className="grid grid-cols-4 gap-2">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="tm-skel h-14 rounded-xl" />
              ))}
            </div>
            <div className="tm-skel h-24 w-full rounded-2xl" />
          </div>
        ) : orders.length === 0 ? (
          <div className="tm-card-enter rounded-3xl border border-white/45 bg-[#FFFBF4]/96 p-10 text-center shadow-lg">
            <div className="tm-float-gentle mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#FEF3C7] text-[#C2410C] shadow-xs">
              <ReceiptText className="h-7 w-7" />
            </div>
            <h2 className="font-display mt-4 text-xl font-bold text-[#2A1810]">
              Belum ada pesanan di HP ini
            </h2>
            <p className="mt-1.5 text-sm text-[#6E5A4B]">
              Semua pesanan yang kamu buat bakal otomatis tersimpan dan terpantau live di sini.
            </p>
            <Link
              to="/"
              className="tm-press mt-5 inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-[#C2410C] to-[#EA580C] px-6 py-3 text-sm font-extrabold text-white shadow-md"
            >
              <Plus className="h-4 w-4" /> Lihat Menu &amp; Pesan
            </Link>
          </div>
        ) : (
          <>
            <div className="space-y-4">
              {visibleOrders.map((order, orderIdx) => {
                const statusMeta = ORDER_STATUS_META[order.status];
                const payMeta = PAYMENT_STATUS_META[order.status_bayar];
                const steps = order.metode_ambil === "delivery" ? DELIVERY_STEPS : PROGRESS_STEPS;
                const curStep = stepIndex(order);
                const progressPct =
                  curStep <= 0 ? 12 : Math.min(100, Math.round(((curStep + 0.5) / steps.length) * 100));
                const sellerWaUrl = settings?.wa_penjual
                  ? buildWhatsAppUrl(settings.wa_penjual, buildBuyerToSellerMessage(order))
                  : null;

                return (
                  <section
                    key={order.id}
                    style={{ "--tm-i": orderIdx } as CSSProperties}
                    className="tm-card-enter space-y-4 rounded-3xl border border-white/45 bg-[#FFFBF4]/97 p-5 shadow-lg"
                  >
                    {/* Header Kode & Status */}
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <span className="font-display text-2xl font-bold text-[#2A1810]">
                          #{order.kode}
                        </span>
                        <p className="mt-0.5 flex items-center gap-1 text-xs text-[#8A7460]">
                          <Clock className="h-3.5 w-3.5" /> {formatWibDateTime(order.created_at)}{" "}
                          WIB
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className="rounded-full px-3 py-1 text-xs font-extrabold shadow-xs"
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
                      <div className="flex items-start gap-2.5 rounded-2xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-800">
                        <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
                        <div>
                          <p className="font-bold">Pesanan Dibatalkan</p>
                          {order.alasan_batal && (
                            <p className="mt-0.5 text-xs">Alasan: {order.alasan_batal}</p>
                          )}
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#EFE6D8]">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-[#15803D] via-[#F59E0B] to-[#C2410C] transition-all duration-500 ease-out"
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
                                className={`flex flex-col items-center gap-1 rounded-xl border px-1 py-2.5 text-center text-[11px] font-bold transition-all duration-300 ${
                                  active
                                    ? "scale-[1.03] border-[#C2410C] bg-gradient-to-b from-[#EA580C] to-[#C2410C] text-white shadow-sm"
                                    : done
                                      ? "border-[#15803D]/30 bg-[#F0FDF4] text-[#166534]"
                                      : "border-[#F0E8DC] bg-[#FAF7F2] text-[#9A8775]"
                                }`}
                              >
                                {done ? (
                                  <Check className="h-3.5 w-3.5" />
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

                    {/* Pembayaran QRIS + Upload Bukti Bayar */}
                    <QrisPaymentBox
                      order={order}
                      qrisMediaId={settings?.qris_media_id || null}
                      onProofUploaded={() => loadOrders(true)}
                    />

                    {/* Tombol Hubungi Penjual */}
                    {sellerWaUrl && (
                      <a
                        href={sellerWaUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="tm-press flex w-full items-center justify-center gap-2 rounded-2xl bg-[#15803D] px-4 py-3 text-xs font-extrabold text-white shadow-xs hover:bg-[#166534]"
                      >
                        <MessageCircle className="h-4 w-4" /> Hubungi Penjual via WhatsApp
                      </a>
                    )}

                    {/* Rincian Item */}
                    <div className="border-t border-dashed border-[#EAE2D6] pt-3.5">
                      <h3 className="mb-2 text-xs font-extrabold uppercase tracking-wide text-[#8A7460]">
                        Rincian Pesanan
                      </h3>
                      <ul className="space-y-2 text-sm">
                        {order.items.map((it, idx) => (
                          <li key={idx} className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <span className="font-bold text-[#2A1810]">
                                {it.qty}x {it.nama_snapshot}
                              </span>
                              <div className="mt-0.5 flex flex-wrap gap-1 text-xs text-[#6E5A4B]">
                                {it.level_pedas > 0 && (
                                  <span className="inline-flex items-center gap-0.5 rounded bg-orange-50 px-1.5 py-0.5 font-semibold text-[#C2410C]">
                                    <Flame className="h-3 w-3" /> Lv.{it.level_pedas}
                                  </span>
                                )}
                                {it.opsi_terpilih.map((o, i2) => (
                                  <span key={i2} className="rounded bg-[#F3ECE0] px-1.5 py-0.5">
                                    {o.pilihan}
                                  </span>
                                ))}
                              </div>
                              {it.catatan_item && (
                                <p className="text-xs italic text-[#8A7460]">"{it.catatan_item}"</p>
                              )}
                            </div>
                            <span className="tabular shrink-0 font-bold text-[#2A1810]">
                              {formatRupiah(it.subtotal)}
                            </span>
                          </li>
                        ))}
                      </ul>

                      <div className="mt-3 space-y-1 border-t border-[#F0E8DC] pt-3 text-xs">
                        <div className="flex justify-between text-[#6E5A4B]">
                          <span>Subtotal</span>
                          <span className="tabular font-semibold">
                            {formatRupiah(order.subtotal)}
                          </span>
                        </div>
                        {order.diskon > 0 && (
                          <div className="flex justify-between text-[#15803D]">
                            <span>Diskon ({order.voucher_kode || "Promo"})</span>
                            <span className="tabular font-bold">
                              -{formatRupiah(order.diskon)}
                            </span>
                          </div>
                        )}
                        {order.metode_ambil === "delivery" && (
                          <div className="flex justify-between text-[#6E5A4B]">
                            <span>Ongkir ({order.zona_ongkir_nama || "Antar"})</span>
                            <span className="tabular font-semibold">
                              {order.ongkir_perlu_konfirmasi
                                ? "Menunggu Konfirmasi"
                                : `+${formatRupiah(order.ongkir)}`}
                            </span>
                          </div>
                        )}
                        <div className="flex justify-between pt-1 text-sm font-extrabold text-[#2A1810]">
                          <span>Total</span>
                          <span className="tabular text-[#15803D]">
                            {formatRupiah(order.total)}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Info Penerimaan */}
                    <div className="space-y-1.5 rounded-2xl bg-[#FAF7F2] p-3.5 text-xs text-[#6E5A4B]">
                      <div className="flex justify-between gap-2">
                        <span>Pemesan</span>
                        <span className="font-bold text-[#2A1810]">
                          {order.nama} ({order.wa})
                        </span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span>Cara Terima</span>
                        <span className="font-bold text-[#2A1810]">
                          {FULFILLMENT_LABEL[order.metode_ambil]}
                          {order.nomor_meja ? ` · ${order.nomor_meja}` : ""}
                        </span>
                      </div>
                      {order.alamat && (
                        <div className="flex items-start justify-between gap-2">
                          <span className="inline-flex shrink-0 items-center gap-1">
                            <MapPin className="h-3.5 w-3.5" /> Alamat
                          </span>
                          <span className="text-right font-semibold text-[#2A1810]">
                            {order.alamat}
                          </span>
                        </div>
                      )}
                      <div className="flex justify-between gap-2">
                        <span>Jadwal</span>
                        <span className="font-bold text-[#2A1810]">
                          {order.kapan === "terjadwal" && order.waktu_teks
                            ? order.waktu_teks
                            : "Sekarang"}
                        </span>
                      </div>
                      {order.catatan && (
                        <div className="flex items-start justify-between gap-2">
                          <span>Catatan</span>
                          <span className="text-right font-semibold text-[#2A1810]">
                            {order.catatan}
                          </span>
                        </div>
                      )}
                    </div>
                  </section>
                );
              })}
            </div>

            {orders.length > 1 && (
              <button
                type="button"
                onClick={() => setShowOlder((v) => !v)}
                className="tm-press flex w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-white/35 bg-[#22120B]/70 py-3 text-xs font-bold text-[#FFF8EE] backdrop-blur-md hover:bg-[#22120B]/90"
              >
                {showOlder ? (
                  <>
                    <ChevronUp className="h-4 w-4" /> Sembunyikan riwayat lama
                  </>
                ) : (
                  <>
                    <ChevronDown className="h-4 w-4" /> Lihat semua riwayat pesanan ({orders.length}
                    )
                  </>
                )}
              </button>
            )}
          </>
        )}
      </main>

      <CommandDock cartCount={cartCount} savedOrderCount={orders.length} />
    </div>
  );
}
