import { useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Download,
  Loader2,
  QrCode,
  Upload,
} from "lucide-react";
import { formatRupiah, mediaUrl, type OrderRecord } from "../../../shared/types";
import { api } from "../../lib/api";
import { compressImage } from "../../lib/image";
import { useToast } from "../ui/ToastProvider";

interface Props {
  order: OrderRecord;
  qrisMediaId: string | null;
  onProofUploaded: () => void;
}

export function QrisPaymentBox({ order, qrisMediaId, onProofUploaded }: Props) {
  const { toast } = useToast();
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);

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

  async function handleFileChange(file: File | undefined) {
    if (!file || !order.tracking_token) return;
    setUploading(true);
    try {
      const compressed = await compressImage(file, {
        maxSide: 900,
        maxBytes: 180 * 1024,
        initialQuality: 0.75,
      });
      await api.uploadPaymentProof(order.tracking_token, compressed);
      toast("Bukti bayar terkirim! Dapur akan segera memverifikasi.");
      onProofUploaded();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Gagal unggah bukti bayar.", "error");
    } finally {
      setUploading(false);
    }
  }

  if (order.status_bayar === "lunas") {
    return (
      <div className="flex items-center gap-3 rounded-2xl border border-[#15803D]/30 bg-[#F0FDF4] p-4 text-sm text-[#166534]">
        <CheckCircle2 className="h-5 w-5 shrink-0" />
        <div>
          <p className="font-bold">Pembayaran QRIS Lunas</p>
          <p className="text-xs opacity-85">Terima kasih, pembayaranmu sudah diverifikasi dapur.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-[#E5D9C5] bg-[#FAF7F2] p-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <QrCode className="h-4 w-4 text-[#C2410C]" />
          <h4 className="font-display text-base font-bold text-[#2A1810]">Pembayaran QRIS</h4>
        </div>
        <span className="font-display text-base font-bold text-[#15803D]">
          {formatRupiah(order.total)}
        </span>
      </div>

      {order.ongkir_perlu_konfirmasi && (
        <div className="mt-3 flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <p>
            <b>Tunggu konfirmasi ongkir dulu ya!</b> Nominal total akan diperbarui otomatis begitu
            dapur menetapkan ongkir zona luar area agar transfer QRIS langsung pas.
          </p>
        </div>
      )}

      {qrisSrc ? (
        <div className="mt-3 flex flex-col items-center">
          <div className="w-full max-w-[260px] overflow-hidden rounded-2xl border border-[#DFD3C3] bg-white p-2 shadow-xs">
            <img src={qrisSrc} alt="Kode QRIS Teras Mbun" className="w-full rounded-xl object-contain" />
          </div>
          <button
            type="button"
            onClick={handleDownloadQris}
            className="mt-2.5 inline-flex items-center gap-1.5 rounded-xl border border-[#DFD3C3] bg-white px-3.5 py-2 text-xs font-bold text-[#2A1810] shadow-xs hover:bg-[#F3ECE0]"
          >
            <Download className="h-3.5 w-3.5 text-[#C2410C]" /> Simpan Gambar QRIS (1 HP)
          </button>
        </div>
      ) : (
        <p className="mt-3 rounded-xl bg-white p-3 text-center text-xs text-[#6E5A4B]">
          Gambar QRIS belum diunggah penjual. Hubungi penjual lewat WhatsApp di bawah ya.
        </p>
      )}

      {/* Upload Bukti Bayar */}
      <div className="mt-4 border-t border-dashed border-[#DFD3C3] pt-3.5">
        {order.status_bayar === "menunggu_verifikasi" ? (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50 p-3 text-xs text-blue-900">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 shrink-0 text-blue-600" />
              <div>
                <p className="font-bold">Bukti bayar terkirim</p>
                <p className="text-[11px] opacity-85">Menunggu dicek & ditandai Lunas oleh dapur.</p>
              </div>
            </div>
            <button
              type="button"
              disabled={uploading}
              onClick={() => inputRef.current?.click()}
              className="shrink-0 rounded-lg bg-white px-2.5 py-1.5 text-[11px] font-bold text-blue-700 shadow-xs hover:bg-blue-100"
            >
              Ganti Foto
            </button>
          </div>
        ) : (
          <button
            type="button"
            disabled={uploading || !order.tracking_token}
            onClick={() => inputRef.current?.click()}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#2A1810] px-4 py-3 text-xs font-bold text-white shadow-xs transition hover:bg-[#43271A] disabled:opacity-50"
          >
            {uploading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" /> Mengompres & Mengunggah…
              </>
            ) : (
              <>
                <Upload className="h-4 w-4" /> Sudah Bayar? Upload Bukti Transfer
              </>
            )}
          </button>
        )}

        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            handleFileChange(f);
          }}
        />
      </div>
    </div>
  );
}
