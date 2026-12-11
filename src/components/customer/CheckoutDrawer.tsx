import { useEffect, useMemo, useState } from "react";
import {
  Bike,
  Banknote,
  CalendarClock,
  Check,
  Clock,
  ExternalLink,
  Loader2,
  MapPin,
  Minus,
  Plus,
  QrCode,
  Send,
  ShoppingBag,
  Store,
  Tag,
  Trash2,
  Utensils,
  UtensilsCrossed,
  X,
} from "lucide-react";
import {
  formatRupiah,
  formatWaDisplay,
  mediaUrl,
  normalizeWa,
  type ComputedStoreStatus,
  type DeliveryZone,
  type FulfillmentMethod,
  type OrderRecord,
  type OrderScheduleType,
  type PaymentMethod,
  type StoreSettings,
} from "../../../shared/types";
import { api } from "../../lib/api";
import { loadBuyerProfile, saveBuyerProfile, type CartLine } from "../../lib/storage";
import { TmSheet } from "../ui/TmSheet";
import { useToast } from "../ui/ToastProvider";

interface Props {
  open: boolean;
  onClose: () => void;
  cart: CartLine[];
  onChangeQty: (key: string, delta: number) => void;
  onRemoveLine: (key: string) => void;
  settings: StoreSettings;
  storeStatus: ComputedStoreStatus;
  zones: DeliveryZone[];
  onOrderCreated: (order: OrderRecord) => void;
}

const INPUT_DARK =
  "w-full rounded-xl border border-white/14 bg-black/30 px-3.5 py-2.5 text-sm text-[#FFF8EE] placeholder:text-[#E7D8C9]/45 outline-none transition focus:border-[#F59E0B] focus:bg-black/45 focus:ring-2 focus:ring-[#F59E0B]/25";

export function CheckoutDrawer({
  open,
  onClose,
  cart,
  onChangeQty,
  onRemoveLine,
  settings,
  storeStatus,
  zones,
  onOrderCreated,
}: Props) {
  const { toast } = useToast();

  const availableMethods = useMemo(() => {
    const list: FulfillmentMethod[] = [];
    if (settings.fulfillment_modes.delivery) list.push("delivery");
    if (settings.fulfillment_modes.pickup) list.push("pickup");
    if (settings.fulfillment_modes.dine_in) list.push("dine_in");
    return list;
  }, [settings.fulfillment_modes]);

  const [nama, setNama] = useState("");
  const [wa, setWa] = useState("");
  const [alamat, setAlamat] = useState("");
  const [nomorMeja, setNomorMeja] = useState("");
  const [metodeAmbil, setMetodeAmbil] = useState<FulfillmentMethod>(
    availableMethods[0] || "delivery",
  );
  const [zonaId, setZonaId] = useState<number | null>(zones[0]?.id ?? null);
  const [metodeBayar, setMetodeBayar] = useState<PaymentMethod>("qris");
  const [kapan, setKapan] = useState<OrderScheduleType>(
    storeStatus.can_order_now ? "sekarang" : "terjadwal",
  );
  const [waktuTeks, setWaktuTeks] = useState("");
  const [catatan, setCatatan] = useState("");

  const [voucherInput, setVoucherInput] = useState("");
  const [appliedVoucher, setAppliedVoucher] = useState<{
    kode: string;
    deskripsi: string | null;
    diskon: number;
  } | null>(null);
  const [checkingVoucher, setCheckingVoucher] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    const saved = loadBuyerProfile();
    setNama((prev) => prev || saved.nama);
    setWa((prev) => prev || saved.wa);
    setAlamat((prev) => prev || saved.alamat);
    if (!availableMethods.includes(metodeAmbil) && availableMethods[0]) {
      setMetodeAmbil(availableMethods[0]);
    }
    if (zonaId == null && zones[0]) {
      setZonaId(zones[0].id);
    }
    if (!storeStatus.can_order_now) {
      setKapan("terjadwal");
    }
  }, [open, availableMethods, zones, storeStatus.can_order_now, metodeAmbil, zonaId]);

  const totalQty = useMemo(() => cart.reduce((s, c) => s + c.qty, 0), [cart]);
  const subtotal = useMemo(
    () => cart.reduce((acc, item) => acc + item.harga_satuan * item.qty, 0),
    [cart],
  );

  useEffect(() => {
    if (appliedVoucher && subtotal === 0) {
      setAppliedVoucher(null);
    }
  }, [subtotal, appliedVoucher]);

  const selectedZone = useMemo(
    () => zones.find((z) => z.id === zonaId) || null,
    [zones, zonaId],
  );

  const ongkir = metodeAmbil === "delivery" && selectedZone ? selectedZone.tarif : 0;
  const diskon = appliedVoucher ? Math.min(appliedVoucher.diskon, subtotal) : 0;
  const grandTotal = Math.max(0, subtotal - diskon + ongkir);

  async function handleApplyVoucher() {
    const code = voucherInput.trim().toUpperCase();
    if (!code) return;
    setCheckingVoucher(true);
    try {
      const res = await api.validateVoucher(code, subtotal);
      setAppliedVoucher({
        kode: res.kode,
        deskripsi: res.deskripsi,
        diskon: res.diskon,
      });
      toast(`Voucher ${res.kode} aktif (-${formatRupiah(res.diskon)})!`);
    } catch (err) {
      setAppliedVoucher(null);
      toast(err instanceof Error ? err.message : "Voucher tidak valid.", "error");
    } finally {
      setCheckingVoucher(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (cart.length === 0) {
      toast("Keranjang masih kosong.", "info");
      return;
    }
    if (!nama.trim()) {
      toast("Isi nama pemesan dulu ya.", "error");
      return;
    }
    const waDigits = normalizeWa(wa);
    if (!/^08\d{8,13}$/.test(waDigits)) {
      toast("Nomor WhatsApp belum benar (contoh: 0812-3456-7890).", "error");
      return;
    }
    if (metodeAmbil === "delivery") {
      if (!selectedZone) {
        toast("Pilih zona ongkir dulu ya.", "error");
        return;
      }
      if (!alamat.trim()) {
        toast("Isi alamat lengkap untuk pengantaran.", "error");
        return;
      }
    }
    if (kapan === "terjadwal" && !waktuTeks.trim()) {
      toast("Tulis waktu pengantaran / pengambilan yang diinginkan.", "error");
      return;
    }

    setSubmitting(true);
    try {
      saveBuyerProfile({
        nama: nama.trim(),
        wa: formatWaDisplay(waDigits),
        alamat: alamat.trim(),
      });

      const res = await api.createOrder({
        nama: nama.trim(),
        wa: waDigits,
        metode_ambil: metodeAmbil,
        nomor_meja: metodeAmbil === "dine_in" ? nomorMeja.trim() : "",
        alamat: metodeAmbil === "delivery" ? alamat.trim() : "",
        zona_ongkir_id: metodeAmbil === "delivery" ? selectedZone?.id ?? null : null,
        metode_bayar: metodeBayar,
        kapan,
        waktu_teks: kapan === "terjadwal" ? waktuTeks.trim() : "",
        voucher_kode: appliedVoucher?.kode || "",
        catatan: catatan.trim(),
        items: cart.map((line) => ({
          menu_id: line.menu_id,
          qty: line.qty,
          level_pedas: line.level_pedas,
          selected_options: line.selected_options,
          catatan_item: line.catatan_item,
        })),
      });

      onOrderCreated(res.order);
    } catch (err) {
      toast(err instanceof Error ? err.message : "Gagal mengirim pesanan.", "error");
    } finally {
      setSubmitting(false);
    }
  }

  const footer = (
    <div className="flex items-center justify-between gap-3">
      <div className="min-w-0">
        <span className="block text-[11px] font-bold text-[#E7D8C9]/70">Total Bayar</span>
        <span
          key={grandTotal}
          className="tm-pop-bump tabular font-display block text-xl font-bold text-[#FBBF24]"
        >
          {formatRupiah(grandTotal)}
        </span>
      </div>
      <button
        type="submit"
        form="tm-checkout-form"
        disabled={submitting || cart.length === 0}
        className="tm-press inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#F59E0B] via-[#FBBF24] to-[#F59E0B] px-6 py-3.5 text-sm font-black text-[#2A1810] shadow-[0_10px_26px_rgba(245,158,11,0.35)] disabled:cursor-not-allowed disabled:opacity-45"
      >
        {submitting ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" /> Mengirim…
          </>
        ) : (
          <>
            <Send className="h-4 w-4" /> Kirim Pesanan
          </>
        )}
      </button>
    </div>
  );

  return (
    <TmSheet
      open={open}
      onClose={onClose}
      title="Checkout Pesanan"
      subtitle="Cek pesanan dan lengkapi data dalam 1 layar"
      icon={ShoppingBag}
      badge={totalQty > 0 ? `${totalQty} item` : null}
      size="default"
      theme="dark"
      footer={footer}
    >
      <form id="tm-checkout-form" onSubmit={handleSubmit} className="space-y-4 p-5">
        {/* 1. Ringkasan Keranjang dengan Thumbnail Foto */}
        <section className="rounded-2xl border border-white/12 bg-white/[0.05] p-4">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-bold text-[#FFF8EE]">Daftar Menu ({totalQty} item)</h3>
            <button
              type="button"
              onClick={onClose}
              className="text-xs font-extrabold text-[#FBBF24] hover:underline"
            >
              + Tambah lagi
            </button>
          </div>

          {cart.length === 0 ? (
            <p className="py-4 text-center text-sm text-[#E7D8C9]/65">Keranjang kamu kosong.</p>
          ) : (
            <ul className="divide-y divide-white/10">
              {cart.map((line) => {
                const thumb = mediaUrl(line.media_id);
                return (
                  <li
                    key={line.key}
                    className="flex items-start gap-3 py-3 first:pt-0 last:pb-0"
                  >
                    <div className="h-12 w-12 shrink-0 overflow-hidden rounded-xl border border-white/12 bg-[#2B180E]">
                      {thumb ? (
                        <img
                          src={thumb}
                          alt={line.nama}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-[#FBBF24]/70">
                          <UtensilsCrossed className="h-5 w-5" />
                        </div>
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold text-[#FFF8EE]">{line.nama}</p>
                      <div className="mt-1 flex flex-wrap gap-1 text-[11px]">
                        {line.level_pedas > 0 && (
                          <span className="rounded-md bg-[#EA580C]/25 px-1.5 py-0.5 font-bold text-orange-200">
                            Pedas Lv.{line.level_pedas}
                          </span>
                        )}
                        {line.opsi_labels.map((o, idx) => (
                          <span
                            key={idx}
                            className="rounded-md bg-white/10 px-1.5 py-0.5 text-[#E7D8C9]"
                          >
                            {o.pilihan}
                            {o.harga_tambah > 0 ? ` (+${formatRupiah(o.harga_tambah)})` : ""}
                          </span>
                        ))}
                      </div>
                      {line.catatan_item && (
                        <p className="mt-1 text-xs italic text-[#E7D8C9]/60">
                          "{line.catatan_item}"
                        </p>
                      )}
                      <p className="tabular mt-1 text-xs font-extrabold text-[#FBBF24]">
                        {formatRupiah(line.harga_satuan * line.qty)}
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          line.qty <= 1 ? onRemoveLine(line.key) : onChangeQty(line.key, -1)
                        }
                        className="tm-press flex h-7 w-7 items-center justify-center rounded-lg border border-white/14 bg-white/8 text-[#FFF8EE] hover:bg-white/18"
                        aria-label="Kurangi"
                      >
                        {line.qty <= 1 ? (
                          <Trash2 className="h-3.5 w-3.5 text-red-400" />
                        ) : (
                          <Minus className="h-3.5 w-3.5" />
                        )}
                      </button>
                      <span className="tabular min-w-[20px] text-center text-xs font-black text-[#FFF8EE]">
                        {line.qty}
                      </span>
                      <button
                        type="button"
                        onClick={() => onChangeQty(line.key, 1)}
                        className="tm-press flex h-7 w-7 items-center justify-center rounded-lg bg-[#F59E0B] text-[#2A1810]"
                        aria-label="Tambah"
                      >
                        <Plus className="h-3.5 w-3.5" strokeWidth={2.7} />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* 2. Data Pemesan */}
        <section className="space-y-3 rounded-2xl border border-white/12 bg-white/[0.05] p-4">
          <h3 className="text-sm font-bold text-[#FFF8EE]">Data Pemesan</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-[#E7D8C9]/80">Nama *</span>
              <input
                type="text"
                required
                maxLength={80}
                value={nama}
                onChange={(e) => setNama(e.target.value)}
                placeholder="Nama panggilan kamu"
                autoComplete="name"
                className={INPUT_DARK}
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-[#E7D8C9]/80">
                No. WhatsApp *
              </span>
              <input
                type="tel"
                required
                inputMode="tel"
                maxLength={22}
                value={wa}
                onChange={(e) => setWa(formatWaDisplay(e.target.value))}
                placeholder="08xx-xxxx-xxxx"
                autoComplete="tel"
                className={INPUT_DARK}
              />
            </label>
          </div>
        </section>

        {/* 3. Cara Terima & Zona Ongkir */}
        <section className="space-y-3 rounded-2xl border border-white/12 bg-white/[0.05] p-4">
          <h3 className="text-sm font-bold text-[#FFF8EE]">Cara Terima Pesanan</h3>
          <div className="grid grid-cols-3 gap-2">
            {availableMethods.map((m) => {
              const active = metodeAmbil === m;
              const Icon = m === "delivery" ? Bike : m === "pickup" ? Store : Utensils;
              const label =
                m === "delivery" ? "Diantar" : m === "pickup" ? "Ambil Toko" : "Makan Sini";
              return (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMetodeAmbil(m)}
                  className={`tm-press flex flex-col items-center gap-1.5 rounded-xl border px-2 py-3 text-xs font-extrabold ${
                    active
                      ? "border-[#F59E0B] bg-[#F59E0B]/18 text-[#FBBF24] shadow-xs"
                      : "border-white/12 bg-white/[0.04] text-[#E7D8C9]/75 hover:border-white/25"
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>

          {metodeAmbil === "delivery" && (
            <div className="tm-view-enter space-y-3 pt-1">
              <div>
                <span className="mb-1.5 block text-xs font-semibold text-[#E7D8C9]/80">
                  Pilih Zona Jarak Ongkir *
                </span>
                <div className="space-y-1.5">
                  {zones.map((z) => {
                    const active = zonaId === z.id;
                    return (
                      <button
                        key={z.id}
                        type="button"
                        onClick={() => setZonaId(z.id)}
                        className={`tm-press flex w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left ${
                          active
                            ? "border-[#F59E0B] bg-[#F59E0B]/16"
                            : "border-white/10 bg-white/[0.03] hover:border-white/25"
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-[#FFF8EE]">{z.nama}</p>
                          {z.deskripsi && (
                            <p className="text-[11px] text-[#E7D8C9]/65">{z.deskripsi}</p>
                          )}
                        </div>
                        <span
                          className={`tabular shrink-0 rounded-full px-2.5 py-1 text-xs font-extrabold ${
                            z.perlu_konfirmasi
                              ? "bg-amber-500/20 text-amber-200"
                              : "bg-white/10 text-[#FBBF24]"
                          }`}
                        >
                          {z.perlu_konfirmasi ? "Konfirmasi Dapur" : `+${formatRupiah(z.tarif)}`}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-[#E7D8C9]/80">
                  Alamat Lengkap &amp; Patokan *
                </span>
                <textarea
                  rows={2}
                  required
                  maxLength={300}
                  value={alamat}
                  onChange={(e) => setAlamat(e.target.value)}
                  placeholder="Nama jalan, nomor rumah, RT/RW, patokan depan rumah…"
                  className={INPUT_DARK}
                />
              </label>
            </div>
          )}

          {metodeAmbil === "pickup" && (
            <div className="tm-view-enter flex items-center justify-between gap-3 rounded-xl border border-white/12 bg-black/25 p-3">
              <div className="flex items-start gap-2.5 text-xs">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#FBBF24]" />
                <div>
                  <p className="font-bold text-[#FFF8EE]">{settings.store_name}</p>
                  <p className="text-[#E7D8C9]/70">
                    {settings.alamat_toko || "Ambil langsung di lokasi warung"}
                  </p>
                </div>
              </div>
              {settings.gmaps_url && (
                <a
                  href={settings.gmaps_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="tm-press inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#F59E0B]/20 px-3 py-1.5 text-xs font-bold text-[#FBBF24] hover:bg-[#F59E0B]/35"
                >
                  Maps <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
          )}

          {metodeAmbil === "dine_in" && (
            <label className="tm-view-enter block">
              <span className="mb-1 block text-xs font-semibold text-[#E7D8C9]/80">
                Nomor Meja / Area Duduk (opsional)
              </span>
              <input
                type="text"
                maxLength={20}
                value={nomorMeja}
                onChange={(e) => setNomorMeja(e.target.value)}
                placeholder="Misal: Meja 3 / Teras depan"
                className={INPUT_DARK}
              />
            </label>
          )}
        </section>

        {/* 4. Jadwal Pesanan & Metode Pembayaran */}
        <section className="space-y-4 rounded-2xl border border-white/12 bg-white/[0.05] p-4">
          <div>
            <h3 className="mb-2 text-sm font-bold text-[#FFF8EE]">Waktu Pesanan</h3>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={!storeStatus.can_order_now}
                onClick={() => setKapan("sekarang")}
                className={`tm-press flex items-center justify-center gap-2 rounded-xl border py-2.5 text-xs font-extrabold ${
                  kapan === "sekarang"
                    ? "border-[#F59E0B] bg-[#F59E0B]/18 text-[#FBBF24]"
                    : "border-white/12 bg-white/[0.04] text-[#E7D8C9]/75"
                } disabled:cursor-not-allowed disabled:opacity-35`}
              >
                <Clock className="h-4 w-4" /> Sekarang
              </button>
              <button
                type="button"
                onClick={() => setKapan("terjadwal")}
                className={`tm-press flex items-center justify-center gap-2 rounded-xl border py-2.5 text-xs font-extrabold ${
                  kapan === "terjadwal"
                    ? "border-[#F59E0B] bg-[#F59E0B]/18 text-[#FBBF24]"
                    : "border-white/12 bg-white/[0.04] text-[#E7D8C9]/75"
                }`}
              >
                <CalendarClock className="h-4 w-4" /> Pre-Order / Jadwalkan
              </button>
            </div>
            {!storeStatus.can_order_now && (
              <p className="mt-1.5 text-[11px] font-medium text-[#FDE68A]">
                Warung sedang dalam mode Pre-Order. Tentukan hari &amp; jam yang kamu mau di bawah.
              </p>
            )}
            {kapan === "terjadwal" && (
              <div className="tm-view-enter mt-2.5 space-y-2">
                <div className="flex flex-wrap gap-1.5">
                  {["Hari ini jam 17:00", "Habis Maghrib", "Besok jam 12:00", "Besok sore"].map(
                    (preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setWaktuTeks(preset)}
                        className="tm-press rounded-full border border-white/14 bg-white/[0.06] px-2.5 py-1 text-[11px] font-semibold text-[#E7D8C9] hover:border-[#F59E0B]/60 hover:text-[#FBBF24]"
                      >
                        {preset}
                      </button>
                    ),
                  )}
                </div>
                <input
                  type="text"
                  required
                  maxLength={100}
                  value={waktuTeks}
                  onChange={(e) => setWaktuTeks(e.target.value)}
                  placeholder="Tulis tanggal & jam (mis. Besok jam 11 siang)…"
                  className={INPUT_DARK}
                />
              </div>
            )}
          </div>

          <div className="border-t border-white/10 pt-3">
            <h3 className="mb-2 text-sm font-bold text-[#FFF8EE]">Metode Pembayaran</h3>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setMetodeBayar("qris")}
                className={`tm-press flex items-center justify-center gap-2 rounded-xl border py-2.5 text-xs font-extrabold ${
                  metodeBayar === "qris"
                    ? "border-[#F59E0B] bg-[#F59E0B]/18 text-[#FBBF24]"
                    : "border-white/12 bg-white/[0.04] text-[#E7D8C9]/75"
                }`}
              >
                <QrCode className="h-4 w-4" /> QRIS
              </button>
              <button
                type="button"
                onClick={() => setMetodeBayar("tunai")}
                className={`tm-press flex items-center justify-center gap-2 rounded-xl border py-2.5 text-xs font-extrabold ${
                  metodeBayar === "tunai"
                    ? "border-[#F59E0B] bg-[#F59E0B]/18 text-[#FBBF24]"
                    : "border-white/12 bg-white/[0.04] text-[#E7D8C9]/75"
                }`}
              >
                <Banknote className="h-4 w-4" /> Tunai
              </button>
            </div>
          </div>
        </section>

        {/* 5. Voucher & Catatan Pesanan */}
        <section className="space-y-3 rounded-2xl border border-white/12 bg-white/[0.05] p-4">
          <div>
            <span className="mb-1.5 flex items-center gap-1.5 text-xs font-bold text-[#FDE68A]">
              <Tag className="h-3.5 w-3.5 text-[#FBBF24]" /> Kode Voucher (opsional)
            </span>
            {appliedVoucher ? (
              <div className="tm-view-enter flex items-center justify-between rounded-xl border border-emerald-400/35 bg-emerald-500/18 px-3.5 py-2.5">
                <div className="flex items-center gap-2 text-xs">
                  <Check className="h-4 w-4 text-emerald-300" />
                  <span className="font-extrabold text-emerald-100">{appliedVoucher.kode}</span>
                  <span className="text-emerald-200">
                    (Hemat {formatRupiah(appliedVoucher.diskon)})
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setAppliedVoucher(null);
                    setVoucherInput("");
                  }}
                  className="rounded-lg p-1 text-emerald-200 hover:bg-emerald-500/25"
                  aria-label="Hapus voucher"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <div className="flex gap-2">
                <input
                  type="text"
                  maxLength={32}
                  value={voucherInput}
                  onChange={(e) => setVoucherInput(e.target.value.toUpperCase())}
                  placeholder="Masukkan kode promo…"
                  className={`${INPUT_DARK} uppercase`}
                />
                <button
                  type="button"
                  disabled={!voucherInput.trim() || checkingVoucher}
                  onClick={handleApplyVoucher}
                  className="tm-press shrink-0 rounded-xl bg-[#F59E0B] px-4 py-2 text-xs font-black text-[#2A1810] disabled:opacity-40"
                >
                  {checkingVoucher ? "Cek…" : "Pakai"}
                </button>
              </div>
            )}
          </div>

          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-[#E7D8C9]/80">
              Catatan Tambahan untuk Dapur (opsional)
            </span>
            <input
              type="text"
              maxLength={300}
              value={catatan}
              onChange={(e) => setCatatan(e.target.value)}
              placeholder="Misal: minta sendok plastik 2, sambal dipisah semua…"
              className={INPUT_DARK}
            />
          </label>
        </section>

        {/* 6. Rincian Nominal */}
        <section className="rounded-2xl border border-white/12 bg-white/[0.05] p-4">
          <div className="space-y-1.5 text-sm">
            <div className="flex justify-between text-[#E7D8C9]/80">
              <span>Subtotal</span>
              <span className="tabular font-semibold text-[#FFF8EE]">{formatRupiah(subtotal)}</span>
            </div>
            {diskon > 0 && (
              <div className="flex justify-between text-emerald-300">
                <span>Diskon ({appliedVoucher?.kode})</span>
                <span className="tabular font-bold">-{formatRupiah(diskon)}</span>
              </div>
            )}
            {metodeAmbil === "delivery" && (
              <div className="flex justify-between text-[#E7D8C9]/80">
                <span>Ongkir ({selectedZone?.nama || "Antar"})</span>
                <span className="tabular font-semibold text-[#FFF8EE]">
                  {selectedZone?.perlu_konfirmasi
                    ? "Konfirmasi Dapur"
                    : `+${formatRupiah(ongkir)}`}
                </span>
              </div>
            )}
          </div>
        </section>
      </form>
    </TmSheet>
  );
}
