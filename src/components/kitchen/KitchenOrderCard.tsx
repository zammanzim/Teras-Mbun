import { useState } from "react";
import {
  Bike,
  CalendarClock,
  Check,
  CheckCircle2,
  ChefHat,
  Clock,
  Flame,
  Image as ImageIcon,
  MapPin,
  MessageCircle,
  Printer,
  RotateCcw,
  Truck,
  XCircle,
} from "lucide-react";
import {
  FULFILLMENT_LABEL,
  ORDER_STATUS_META,
  PAYMENT_STATUS_META,
  formatRupiah,
  type OrderRecord,
  type OrderStatus,
  type PaymentStatus,
} from "../../../shared/types";
import { buildKitchenToBuyerMessage, buildWhatsAppUrl } from "../../lib/whatsapp";

interface Props {
  order: OrderRecord;
  busy: boolean;
  onStatusChange: (id: string, status: OrderStatus, reason?: string) => void;
  onPaymentChange: (id: string, statusBayar: PaymentStatus) => void;
  onOngkirSave: (id: string, ongkir: number) => void;
  onViewProof: (order: OrderRecord) => void;
  onPrintReceipt: (order: OrderRecord) => void;
}

export function KitchenOrderCard({
  order,
  busy,
  onStatusChange,
  onPaymentChange,
  onOngkirSave,
  onViewProof,
  onPrintReceipt,
}: Props) {
  const [editingOngkir, setEditingOngkir] = useState(false);
  const [ongkirVal, setOngkirVal] = useState(String(order.ongkir));
  const [cancelling, setCancelling] = useState(false);
  const [cancelReason, setCancelReason] = useState("");

  const statusMeta = ORDER_STATUS_META[order.status];
  const payMeta = PAYMENT_STATUS_META[order.status_bayar];

  const jamWib = new Date(order.created_at).toLocaleTimeString("id-ID", {
    timeZone: "Asia/Jakarta",
    hour: "2-digit",
    minute: "2-digit",
  });

  const waUrl = buildWhatsAppUrl(order.wa, buildKitchenToBuyerMessage(order));

  return (
    <article className="space-y-3.5 rounded-3xl border border-[#E7DCCB] bg-white p-4 shadow-xs sm:p-5">
      {/* Baris atas: Kode, Nama, WA, Jam */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-display rounded-xl bg-[#2A1810] px-3 py-1 text-sm font-bold text-[#FBBF24]">
            #{order.kode}
          </span>
          <div>
            <h3 className="text-base font-extrabold text-[#2A1810]">{order.nama}</h3>
            <p className="text-xs font-semibold text-[#6E5A4B]">{order.wa}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 rounded-full bg-[#F3ECE0] px-2.5 py-1 text-[11px] font-bold text-[#6E5A4B]">
            <Clock className="h-3 w-3" /> {jamWib} WIB
          </span>
          <span
            className="rounded-full px-2.5 py-1 text-[11px] font-extrabold"
            style={{ backgroundColor: statusMeta.bg, color: statusMeta.color }}
          >
            {statusMeta.short}
          </span>
          <span
            className="rounded-full px-2.5 py-1 text-[11px] font-extrabold"
            style={{ backgroundColor: payMeta.bg, color: payMeta.color }}
          >
            {order.metode_bayar.toUpperCase()} · {payMeta.label}
          </span>
        </div>
      </div>

      {/* Badge Jadwal / Pre-Order & Info Pengantaran */}
      <div className="flex flex-wrap gap-1.5 text-xs">
        <span className="inline-flex items-center gap-1 rounded-lg bg-[#FAF7F2] px-2.5 py-1 font-bold text-[#2A1810] ring-1 ring-[#EAE2D6]">
          <Bike className="h-3.5 w-3.5 text-[#C2410C]" />
          {FULFILLMENT_LABEL[order.metode_ambil]}
          {order.nomor_meja ? ` · ${order.nomor_meja}` : ""}
          {order.zona_ongkir_nama ? ` · ${order.zona_ongkir_nama}` : ""}
        </span>

        {order.kapan === "terjadwal" && order.waktu_teks && (
          <span className="inline-flex items-center gap-1 rounded-lg bg-amber-50 px-2.5 py-1 font-bold text-amber-900 ring-1 ring-amber-300">
            <CalendarClock className="h-3.5 w-3.5 text-amber-700" />
            Jadwal: {order.waktu_teks}
          </span>
        )}
      </div>

      {/* Alamat & Catatan */}
      {order.alamat && (
        <div className="flex items-start gap-2 rounded-xl bg-[#FAF7F2] px-3 py-2 text-xs text-[#2A1810]">
          <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#C2410C]" />
          <span className="font-medium leading-relaxed">{order.alamat}</span>
        </div>
      )}

      {/* Daftar Item Pesanan */}
      <ul className="divide-y divide-[#F3ECE0] rounded-2xl border border-[#F0E8DC] bg-[#FAF7F2]/55 px-3.5 py-1.5">
        {order.items.map((it, idx) => (
          <li key={idx} className="flex items-start justify-between gap-2 py-2 text-sm">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-md bg-[#2A1810] px-1.5 text-xs font-extrabold text-white">
                  {it.qty}x
                </span>
                <span className="font-bold text-[#2A1810]">{it.nama_snapshot}</span>
                {it.level_pedas > 0 && (
                  <span className="inline-flex items-center gap-0.5 rounded-md bg-red-100 px-1.5 py-0.5 text-[11px] font-extrabold text-red-800">
                    <Flame className="h-3 w-3" /> Lv.{it.level_pedas}
                  </span>
                )}
              </div>
              {it.opsi_terpilih.length > 0 && (
                <p className="mt-1 text-xs font-medium text-[#6E5A4B]">
                  {it.opsi_terpilih.map((o) => `${o.grup}: ${o.pilihan}`).join(" · ")}
                </p>
              )}
              {it.catatan_item && (
                <p className="mt-0.5 text-xs font-semibold text-[#C2410C]">
                  Catatan: "{it.catatan_item}"
                </p>
              )}
            </div>
            <span className="shrink-0 text-xs font-bold text-[#6E5A4B]">
              {formatRupiah(it.subtotal)}
            </span>
          </li>
        ))}
      </ul>

      {order.catatan && (
        <p className="rounded-xl border border-orange-200 bg-orange-50 px-3 py-2 text-xs font-semibold text-[#9A3412]">
          Catatan umum: {order.catatan}
        </p>
      )}

      {/* Ringkasan Harga + Edit Ongkir Zona Konfirmasi */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-dashed border-[#EAE2D6] pt-3">
        <div className="text-xs text-[#6E5A4B]">
          {order.diskon > 0 && (
            <span className="mr-2 font-bold text-[#15803D]">
              Diskon {order.voucher_kode}: -{formatRupiah(order.diskon)}
            </span>
          )}
          {order.metode_ambil === "delivery" && (
            <span>
              Ongkir:{" "}
              <b className={order.ongkir_perlu_konfirmasi ? "text-amber-700" : "text-[#2A1810]"}>
                {order.ongkir_perlu_konfirmasi ? "Perlu konfirmasi" : formatRupiah(order.ongkir)}
              </b>
              {order.status !== "selesai" && order.status !== "batal" && !editingOngkir && (
                <button
                  type="button"
                  onClick={() => {
                    setOngkirVal(String(order.ongkir));
                    setEditingOngkir(true);
                  }}
                  className="ml-1.5 font-bold text-[#C2410C] underline"
                >
                  Atur
                </button>
              )}
            </span>
          )}
        </div>
        <span className="font-display text-lg font-bold text-[#15803D]">
          {formatRupiah(order.total)}
        </span>
      </div>

      {editingOngkir && (
        <div className="flex items-center gap-2 rounded-xl bg-amber-50 p-2.5">
          <input
            type="number"
            min={0}
            step={500}
            value={ongkirVal}
            onChange={(e) => setOngkirVal(e.target.value)}
            className="w-32 rounded-lg border border-amber-300 bg-white px-2.5 py-1.5 text-xs font-bold outline-none"
            placeholder="Nominal Rp"
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              onOngkirSave(order.id, Math.max(0, Number(ongkirVal) || 0));
              setEditingOngkir(false);
            }}
            className="rounded-lg bg-[#2A1810] px-3 py-1.5 text-xs font-bold text-white"
          >
            Simpan Ongkir
          </button>
          <button
            type="button"
            onClick={() => setEditingOngkir(false)}
            className="text-xs font-semibold text-[#6E5A4B]"
          >
            Batal
          </button>
        </div>
      )}

      {/* Baris Pembayaran & Bukti QRIS */}
      {order.status !== "batal" && (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-[#FAF7F2] p-2.5">
          {order.bukti_bayar_media_id && (
            <button
              type="button"
              onClick={() => onViewProof(order)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3 py-1.5 text-xs font-bold text-white shadow-xs hover:bg-blue-700"
            >
              <ImageIcon className="h-3.5 w-3.5" /> Lihat Bukti Bayar
            </button>
          )}
          {order.status_bayar !== "lunas" ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => onPaymentChange(order.id, "lunas")}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#15803D] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#166534] disabled:opacity-50"
            >
              <CheckCircle2 className="h-3.5 w-3.5" /> Tandai Lunas
            </button>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={() => onPaymentChange(order.id, "belum_bayar")}
              className="inline-flex items-center gap-1 rounded-xl border border-[#DFD3C3] bg-white px-2.5 py-1.5 text-[11px] font-bold text-[#6E5A4B] hover:text-[#2A1810]"
            >
              Batalkan Lunas
            </button>
          )}

          <a
            href={waUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="ml-auto inline-flex items-center gap-1.5 rounded-xl border border-[#15803D]/35 bg-[#F0FDF4] px-3 py-1.5 text-xs font-bold text-[#166534] hover:bg-[#DCFCE7]"
          >
            <MessageCircle className="h-3.5 w-3.5" /> Chat WA Pembeli
          </a>

          <button
            type="button"
            onClick={() => onPrintReceipt(order)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#DFD3C3] bg-white px-3 py-1.5 text-xs font-bold text-[#2A1810] hover:bg-[#EFE6D8]"
          >
            <Printer className="h-3.5 w-3.5" /> Struk
          </button>
        </div>
      )}

      {/* Alasan Batal */}
      {order.status === "batal" && order.alasan_batal && (
        <p className="rounded-xl bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
          Alasan dibatalkan: {order.alasan_batal}
        </p>
      )}

      {/* Form Alasan Batal */}
      {cancelling && (
        <div className="space-y-2 rounded-2xl border border-red-200 bg-red-50 p-3">
          <p className="text-xs font-bold text-red-800">
            Batalkan pesanan #{order.kode}? (Stok menu otomatis dikembalikan)
          </p>
          <input
            type="text"
            value={cancelReason}
            onChange={(e) => setCancelReason(e.target.value)}
            placeholder="Tulis alasan pembatalan (mis. bahan habis / pembeli batal)…"
            className="w-full rounded-xl border border-red-300 bg-white px-3 py-2 text-xs outline-none"
          />
          <div className="flex gap-2">
            <button
              type="button"
              disabled={busy || !cancelReason.trim()}
              onClick={() => {
                onStatusChange(order.id, "batal", cancelReason.trim());
                setCancelling(false);
                setCancelReason("");
              }}
              className="rounded-xl bg-red-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-50"
            >
              Konfirmasi Batal
            </button>
            <button
              type="button"
              onClick={() => setCancelling(false)}
              className="rounded-xl bg-white px-3 py-2 text-xs font-bold text-[#6E5A4B]"
            >
              Tutup
            </button>
          </div>
        </div>
      )}

      {/* Aksi Transisi Status Utama */}
      <div className="flex flex-wrap items-center gap-2 pt-1">
        {order.status === "menunggu" && (
          <button
            type="button"
            disabled={busy}
            onClick={() => onStatusChange(order.id, "dibuat")}
            className="flex flex-1 items-center justify-center gap-2 rounded-2xl bg-[#D97706] py-3 text-sm font-extrabold text-white shadow-xs hover:bg-[#B45309] disabled:opacity-50"
          >
            <ChefHat className="h-4 w-4" /> Mulai Masak
          </button>
        )}

        {order.status === "dibuat" && (
          <>
            {order.metode_ambil === "delivery" ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => onStatusChange(order.id, "diantar")}
                className="flex flex-1 items-center justify-center gap-2 rounded-2xl bg-blue-600 py-3 text-sm font-extrabold text-white shadow-xs hover:bg-blue-700 disabled:opacity-50"
              >
                <Truck className="h-4 w-4" /> Kirim / Sedang Diantar
              </button>
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={() => onStatusChange(order.id, "siap")}
                className="flex flex-1 items-center justify-center gap-2 rounded-2xl bg-[#15803D] py-3 text-sm font-extrabold text-white shadow-xs hover:bg-[#166534] disabled:opacity-50"
              >
                <Check className="h-4 w-4" /> Beres, Siap Diambil
              </button>
            )}
            <button
              type="button"
              disabled={busy}
              onClick={() => onStatusChange(order.id, "menunggu")}
              className="inline-flex items-center gap-1 rounded-2xl border border-[#DFD3C3] px-3 py-3 text-xs font-bold text-[#6E5A4B] hover:bg-[#FAF7F2]"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Balik
            </button>
          </>
        )}

        {(order.status === "siap" || order.status === "diantar") && (
          <>
            <button
              type="button"
              disabled={busy}
              onClick={() => onStatusChange(order.id, "selesai")}
              className="flex flex-1 items-center justify-center gap-2 rounded-2xl bg-[#2A1810] py-3 text-sm font-extrabold text-white shadow-xs hover:bg-[#15803D] disabled:opacity-50"
            >
              <CheckCircle2 className="h-4 w-4" /> Tandai Selesai
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => onStatusChange(order.id, "dibuat")}
              className="inline-flex items-center gap-1 rounded-2xl border border-[#DFD3C3] px-3 py-3 text-xs font-bold text-[#6E5A4B] hover:bg-[#FAF7F2]"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Dimasak
            </button>
          </>
        )}

        {order.status !== "selesai" && order.status !== "batal" && !cancelling && (
          <button
            type="button"
            disabled={busy}
            onClick={() => setCancelling(true)}
            className="inline-flex items-center gap-1 rounded-2xl border border-red-200 bg-red-50 px-3 py-3 text-xs font-bold text-red-700 hover:bg-red-100"
          >
            <XCircle className="h-3.5 w-3.5" /> Batalkan
          </button>
        )}
      </div>
    </article>
  );
}
