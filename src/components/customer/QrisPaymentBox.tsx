import { AlertTriangle, CheckCircle2, Download, MessageCircle, QrCode } from "lucide-react";
import { formatRupiah, mediaUrl, type OrderRecord } from "../../../shared/types";
import { useToast } from "../ui/ToastProvider";

interface Props {
  order: OrderRecord;
  qrisMediaId: string | null;
  sellerWaUrl: string | null;
}

export function QrisPaymentBox({ order, qrisMediaId, sellerWaUrl }: Props) {
  const { toast } = useToast();

  if (order.metode_bayar !== "qris" || order.status === "batal") return null;

  const qrisSrc = mediaUrl(qrisMediaId);

  async function handleDownloadQris() {
    if (!qrisSrc) return;
    try {
      const res = await fetch(qrisSrc);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `QRIS-Teras-Mbun-${order.kode}.jpg`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast("Gambar QRIS tersimpan! Buka aplikasi pembayaran lalu pilih dari galeri.");
    } catch {
      toast("Gagal mengunduh gambar QRIS.", "error");
    }
  }

  if (order.status_bayar === "lunas") {
    return (
      <div className="flex items-center gap-3 rounded-2xl border border-emerald-400/35 bg-emerald-500/16 p-4 text-sm text-emerald-100">
        <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-400" />
        <div>
          <p className="font-bold">Pembayaran QRIS Lunas</p>
          <p className="text-xs text-emerald-200/80">
            Terima kasih, pembayaranmu sudah dikonfirmasi dapur.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-white/12 bg-black/28 p-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#F59E0B]/20 text-[#FBBF24]">
            <QrCode className="h-4 w-4" />
          </span>
          <h4 className="font-display text-base font-bold text-[#FFF8EE]">Pembayaran QRIS</h4>
        </div>
        <span className="tabular font-display text-base font-bold text-[#FBBF24]">
          {formatRupiah(order.total)}
        </span>
      </div>

      {order.ongkir_perlu_konfirmasi && (
        <div className="mt-3 flex items-start gap-2 rounded-xl border border-amber-400/35 bg-amber-500/15 p-3 text-xs text-amber-100">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#FBBF24]" />
          <p className="leading-relaxed">
            <b>Tunggu konfirmasi ongkir dulu ya!</b> Nominal total akan diperbarui otomatis begitu
            dapur menetapkan ongkir zona luar area agar transfer QRIS langsung pas.
          </p>
        </div>
      )}

      {qrisSrc ? (
        <div className="mt-4 flex flex-col items-center">
          {/* Latar QRIS tetap putih bersih agar kamera & scanner selalu mudah membaca */}
          <div className="w-full max-w-[244px] overflow-hidden rounded-2xl bg-white p-2.5 shadow-md">
            <img
              src={qrisSrc}
              alt="Kode QRIS Teras Mbun"
              className="w-full rounded-xl object-contain"
            />
          </div>
          <button
            type="button"
            onClick={handleDownloadQris}
            className="tm-press mt-3 inline-flex items-center gap-1.5 rounded-xl border border-white/16 bg-white/10 px-3.5 py-2 text-xs font-bold text-[#FFF8EE] hover:bg-white/18"
          >
            <Download className="h-3.5 w-3.5 text-[#FBBF24]" /> Simpan Gambar QRIS (1 HP)
          </button>
        </div>
      ) : (
        <p className="mt-3 rounded-xl border border-white/10 bg-white/[0.04] p-3 text-center text-xs text-[#E7D8C9]/75">
          Gambar QRIS belum diunggah penjual. Konfirmasi pembayaran lewat WhatsApp di bawah ya.
        </p>
      )}

      {/* Ganti tombol upload bukti dengan tombol WhatsApp langsung */}
      {sellerWaUrl && (
        <div className="mt-4 border-t border-dashed border-white/14 pt-3.5">
          <a
            href={sellerWaUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="tm-press flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#16A34A] to-[#15803D] px-4 py-3 text-xs font-extrabold text-white shadow-sm hover:brightness-110"
          >
            <MessageCircle className="h-4 w-4" />
            <span>Sudah bayar? Hubungi Penjual via WhatsApp</span>
          </a>
        </div>
      )}
    </div>
  );
}
