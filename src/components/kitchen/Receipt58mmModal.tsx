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
  if (!order) return null;

  const waktuWib = new Date(order.created_at).toLocaleString("id-ID", {
    timeZone: "Asia/Jakarta",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

  function copyReceiptText() {
    if (!order) return;
    const lines = [
      `=== ${(settings?.store_name || "TERAS MBUN").toUpperCase()} ===`,
      `Nota: #${order.kode}`,
      `Waktu: ${waktuWib} WIB`,
      `Pemesan: ${order.nama} (${order.wa})`,
      `Metode: ${FULFILLMENT_LABEL[order.metode_ambil]}${order.nomor_meja ? ` (${order.nomor_meja})` : ""}`,
      order.alamat ? `Alamat: ${order.alamat}` : "",
      `--------------------------------`,
      ...order.items.map((it) => {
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
      `Subtotal: ${formatRupiah(order.subtotal)}`,
      order.diskon > 0 ? `Diskon (${order.voucher_kode || ""}): -${formatRupiah(order.diskon)}` : "",
      order.ongkir > 0 ? `Ongkir: +${formatRupiah(order.ongkir)}` : "",
      `TOTAL: ${formatRupiah(order.total)}`,
      `Bayar: ${order.metode_bayar.toUpperCase()} (${PAYMENT_STATUS_META[order.status_bayar].label})`,
      order.catatan ? `Catatan: ${order.catatan}` : "",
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
      title={`Nota #${order.kode}`}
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
              <span>#{order.kode}</span>
              <span>{waktuWib}</span>
            </div>
            <p>Pembeli: {order.nama}</p>
            <p>WA: {order.wa}</p>
            <p>
              Terima: {FULFILLMENT_LABEL[order.metode_ambil]}
              {order.nomor_meja ? ` (${order.nomor_meja})` : ""}
            </p>
            {order.alamat && <p>Alamat: {order.alamat}</p>}
            {order.kapan === "terjadwal" && order.waktu_teks && (
              <p className="font-bold">Jadwal: {order.waktu_teks}</p>
            )}
          </div>

          <div className="my-2 border-t border-dashed border-stone-400" />

          <div className="space-y-1.5">
            {order.items.map((it, idx) => (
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
              <span>{formatRupiah(order.subtotal)}</span>
            </div>
            {order.diskon > 0 && (
              <div className="flex justify-between">
                <span>Diskon ({order.voucher_kode || "Promo"})</span>
                <span>-{formatRupiah(order.diskon)}</span>
              </div>
            )}
            {order.metode_ambil === "delivery" && (
              <div className="flex justify-between">
                <span>Ongkir</span>
                <span>
                  {order.ongkir_perlu_konfirmasi ? "Konfirmasi" : formatRupiah(order.ongkir)}
                </span>
              </div>
            )}
            <div className="mt-1 flex justify-between border-t border-dashed border-stone-400 pt-1 text-xs font-bold">
              <span>TOTAL</span>
              <span>{formatRupiah(order.total)}</span>
            </div>
            <div className="flex justify-between text-[10px]">
              <span>Bayar: {order.metode_bayar.toUpperCase()}</span>
              <span>{PAYMENT_STATUS_META[order.status_bayar].label}</span>
            </div>
          </div>

          {order.catatan && (
            <>
              <div className="my-2 border-t border-dashed border-stone-400" />
              <p className="text-[10px]">Catatan: {order.catatan}</p>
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
            className="flex items-center justify-center gap-1.5 rounded-xl bg-[#2A1810] py-2.5 text-xs font-bold text-white hover:bg-[#C2410C]"
          >
            <Printer className="h-4 w-4" /> Cetak 58mm
          </button>
          <button
            type="button"
            onClick={copyReceiptText}
            className="flex items-center justify-center gap-1.5 rounded-xl border border-[#DFD3C3] bg-white py-2.5 text-xs font-bold text-[#2A1810] hover:bg-[#F3ECE0]"
          >
            <Copy className="h-4 w-4" /> Salin Teks
          </button>
        </div>
      </div>
    </Modal>
  );
}
