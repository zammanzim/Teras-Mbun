import { useRef } from "react";
import { Copy, Printer } from "lucide-react";
import {
  FULFILLMENT_LABEL,
  PAYMENT_STATUS_META,
  formatRupiah,
  type OrderRecord,
  type StoreSettings,
} from "../../../shared/types";
import { Modal } from "../ui/Modal";
import { useToast } from "../ui/ToastProvider";

interface Props {
  order: OrderRecord | null;
  settings: StoreSettings | null;
  onClose: () => void;
}

export function Receipt58mmModal({ order, settings, onClose }: Props) {
  const { toast } = useToast();
  const lastOrderRef = useRef<OrderRecord | null>(order);
  if (order) lastOrderRef.current = order;
  const viewOrder = order || lastOrderRef.current;
  if (!viewOrder) return null;

  const waktuWib = new Date(viewOrder.created_at).toLocaleString("id-ID", {
    timeZone: "Asia/Jakarta",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

  function copyReceiptText() {
    if (!viewOrder) return;
    const lines = [
      `=== ${(settings?.store_name || "TERAS MBUN").toUpperCase()} ===`,
      `Nota: #${viewOrder.kode}`,
      `Waktu: ${waktuWib} WIB`,
      `Pemesan: ${viewOrder.nama} (${viewOrder.wa})`,
      `Metode: ${FULFILLMENT_LABEL[viewOrder.metode_ambil]}${viewOrder.nomor_meja ? ` (${viewOrder.nomor_meja})` : ""}`,
      viewOrder.alamat ? `Alamat: ${viewOrder.alamat}` : "",
      `--------------------------------`,
      ...viewOrder.items.map((it) => {
        const extra = [
          it.level_pedas > 0 ? `Lv.${it.level_pedas}` : "",
          ...it.opsi_terpilih.map((o) => o.pilihan),
          it.catatan_item ? `"${it.catatan_item}"` : "",
        ]
          .filter(Boolean)
          .join(", ");
        return `${it.qty}x ${it.nama_snapshot}${extra ? ` (${extra})` : ""} — ${formatRupiah(it.subtotal)}`;
      }),
      `--------------------------------`,
      `Subtotal: ${formatRupiah(viewOrder.subtotal)}`,
      viewOrder.diskon > 0 ? `Diskon (${viewOrder.voucher_kode || ""}): -${formatRupiah(viewOrder.diskon)}` : "",
      viewOrder.ongkir > 0 ? `Ongkir: +${formatRupiah(viewOrder.ongkir)}` : "",
      `TOTAL: ${formatRupiah(viewOrder.total)}`,
      `Bayar: ${viewOrder.metode_bayar.toUpperCase()} (${PAYMENT_STATUS_META[viewOrder.status_bayar].label})`,
      viewOrder.catatan ? `Catatan: ${viewOrder.catatan}` : "",
      `Terima kasih sudah memesan!`,
    ].filter(Boolean);

    navigator.clipboard
      ?.writeText(lines.join("\n"))
      .then(() => toast("Teks nota disalin ke clipboard!"))
      .catch(() => toast("Gagal menyalin nota.", "error"));
  }

  return (
    <Modal
      open={!!order}
      onClose={onClose}
      title={`Nota #${viewOrder.kode}`}
      subtitle="Siap cetak thermal 58mm atau salin nota digital"
      maxWidthClass="max-w-sm"
    >
      <div className="p-5">
        {/* Area yang dicetak ke thermal 58mm */}
        <div
          id="thermal-receipt-root"
          className="mx-auto w-full max-w-[260px] rounded-2xl border border-dashed border-[#CBBBA6] bg-white p-4 font-mono text-[11px] leading-relaxed text-[#1A1A1A] shadow-xs"
        >
          <div className="text-center">
            <p className="text-sm font-bold uppercase tracking-wide">
              {settings?.store_name || "TERAS MBUN"}
            </p>
            {settings?.alamat_toko && <p className="text-[10px]">{settings.alamat_toko}</p>}
            {settings?.wa_penjual && <p className="text-[10px]">WA: {settings.wa_penjual}</p>}
          </div>

          <div className="my-2 border-t border-dashed border-stone-400" />

          <div className="space-y-0.5">
            <div className="flex justify-between font-bold">
              <span>#{viewOrder.kode}</span>
              <span>{waktuWib}</span>
            </div>
            <p>Pembeli: {viewOrder.nama}</p>
            <p>WA: {viewOrder.wa}</p>
            <p>
              Terima: {FULFILLMENT_LABEL[viewOrder.metode_ambil]}
              {viewOrder.nomor_meja ? ` (${viewOrder.nomor_meja})` : ""}
            </p>
            {viewOrder.alamat && <p>Alamat: {viewOrder.alamat}</p>}
            {viewOrder.kapan === "terjadwal" && viewOrder.waktu_teks && (
              <p className="font-bold">Jadwal: {viewOrder.waktu_teks}</p>
            )}
          </div>

          <div className="my-2 border-t border-dashed border-stone-400" />

          <div className="space-y-1.5">
            {viewOrder.items.map((it, idx) => (
              <div key={idx}>
                <div className="flex justify-between gap-2 font-bold">
                  <span>
                    {it.qty}x {it.nama_snapshot}
                  </span>
                  <span>{formatRupiah(it.subtotal)}</span>
                </div>
                {(it.level_pedas > 0 || it.opsi_terpilih.length > 0 || it.catatan_item) && (
                  <p className="pl-2 text-[10px] text-stone-600">
                    {[
                      it.level_pedas > 0 ? `Pedas Lv.${it.level_pedas}` : "",
                      ...it.opsi_terpilih.map((o) => o.pilihan),
                      it.catatan_item ? `"${it.catatan_item}"` : "",
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                )}
              </div>
            ))}
          </div>

          <div className="my-2 border-t border-dashed border-stone-400" />

          <div className="space-y-0.5">
            <div className="flex justify-between">
              <span>Subtotal</span>
              <span>{formatRupiah(viewOrder.subtotal)}</span>
            </div>
            {viewOrder.diskon > 0 && (
              <div className="flex justify-between">
                <span>Diskon ({viewOrder.voucher_kode || "Promo"})</span>
                <span>-{formatRupiah(viewOrder.diskon)}</span>
              </div>
            )}
            {viewOrder.metode_ambil === "delivery" && (
              <div className="flex justify-between">
                <span>Ongkir</span>
                <span>
                  {viewOrder.ongkir_perlu_konfirmasi ? "Konfirmasi" : formatRupiah(viewOrder.ongkir)}
                </span>
              </div>
            )}
            <div className="mt-1 flex justify-between border-t border-dashed border-stone-400 pt-1 text-xs font-bold">
              <span>TOTAL</span>
              <span>{formatRupiah(viewOrder.total)}</span>
            </div>
            <div className="flex justify-between text-[10px]">
              <span>Bayar: {viewOrder.metode_bayar.toUpperCase()}</span>
              <span>{PAYMENT_STATUS_META[viewOrder.status_bayar].label}</span>
            </div>
          </div>

          {viewOrder.catatan && (
            <>
              <div className="my-2 border-t border-dashed border-stone-400" />
              <p className="text-[10px]">Catatan: {viewOrder.catatan}</p>
            </>
          )}

          <div className="mt-3 text-center text-[10px]">
            <p>Terima kasih telah memesan!</p>
          </div>
        </div>

        {/* Tombol aksi (tidak ikut tercetak) */}
        <div className="no-print mt-4 grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => window.print()}
            className="tm-press flex items-center justify-center gap-1.5 rounded-xl bg-[#2A1810] py-2.5 text-xs font-bold text-white hover:bg-[#C2410C]"
          >
            <Printer className="h-4 w-4" /> Cetak 58mm
          </button>
          <button
            type="button"
            onClick={copyReceiptText}
            className="tm-press flex items-center justify-center gap-1.5 rounded-xl border border-[#DFD3C3] bg-white py-2.5 text-xs font-bold text-[#2A1810] hover:bg-[#F3ECE0]"
          >
            <Copy className="h-4 w-4" /> Salin Teks
          </button>
        </div>
      </div>
    </Modal>
  );
}
