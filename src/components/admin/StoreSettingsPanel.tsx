import { useEffect, useRef, useState } from "react";
import { Camera, Loader2, Save, Trash2 } from "lucide-react";
import {
  DEFAULT_STORE_SETTINGS,
  mediaUrl,
  type StoreMode,
  type StoreSettings,
} from "../../../shared/types";
import { api } from "../../lib/api";
import { compressImage } from "../../lib/image";
import { setGlobalBgMediaId } from "../ui/GlobalBackground";
import { useToast } from "../ui/ToastProvider";

const DAYS: Array<{ key: "0" | "1" | "2" | "3" | "4" | "5" | "6"; label: string }> = [
  { key: "1", label: "Senin" },
  { key: "2", label: "Selasa" },
  { key: "3", label: "Rabu" },
  { key: "4", label: "Kamis" },
  { key: "5", label: "Jumat" },
  { key: "6", label: "Sabtu" },
  { key: "0", label: "Minggu" },
];

export function StoreSettingsPanel() {
  const { toast } = useToast();
  const [settings, setSettings] = useState<StoreSettings>(DEFAULT_STORE_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const qrisRef = useRef<HTMLInputElement>(null);
  const coverRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    api
      .adminGetSettings()
      .then((res) => setSettings(res.settings))
      .catch(() => toast("Gagal memuat pengaturan warung.", "error"))
      .finally(() => setLoading(false));
  }, [toast]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const { qris_media_id: _q, cover_media_id: _c, ...payload } = settings;
      const res = await api.adminSaveSettings(payload);
      setSettings(res.settings);
      toast("Pengaturan warung tersimpan!");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Gagal menyimpan pengaturan.", "error");
    } finally {
      setSaving(false);
    }
  }

  async function handleUploadMedia(kind: "qris" | "cover", file: File | undefined) {
    if (!file) return;
    try {
      toast(`Mengompres & mengunggah ${kind === "qris" ? "QRIS" : "cover"}…`, "info");
      const blob = await compressImage(file, {
        maxSide: kind === "qris" ? 1000 : 1200,
        maxBytes: kind === "qris" ? 280 * 1024 : 340 * 1024,
      });
      const res = await api.adminUploadMedia(kind, blob);
      setSettings(res.settings);
      if (kind === "cover") setGlobalBgMediaId(res.settings.cover_media_id);
      toast(kind === "qris" ? "Gambar QRIS diperbarui!" : "Foto latar web diperbarui!");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Gagal unggah gambar.", "error");
    }
  }

  async function handleDeleteMedia(kind: "qris" | "cover") {
    if (!window.confirm(`Hapus ${kind === "qris" ? "gambar QRIS" : "foto latar web"}?`)) return;
    try {
      const res = await api.adminDeleteMedia(kind);
      setSettings(res.settings);
      if (kind === "cover") setGlobalBgMediaId(null);
      toast("Gambar dihapus.");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Gagal hapus gambar.", "error");
    }
  }

  if (loading) {
    return (
      <div className="flex justify-center py-12">
        <Loader2 className="h-6 w-6 animate-spin text-[#C2410C]" />
      </div>
    );
  }

  const qrisSrc = mediaUrl(settings.qris_media_id);
  const coverSrc = mediaUrl(settings.cover_media_id);

  return (
    <div className="space-y-6">
      <form onSubmit={handleSave} className="space-y-5 rounded-3xl border border-[#EAE2D6] bg-white p-5 shadow-xs">
        <h2 className="font-display text-lg font-bold text-[#2A1810]">Status & Operasional Warung</h2>

        {/* 3 Mode Buka / Pre-Order / Tutup */}
        <div>
          <span className="mb-2 block text-xs font-bold text-[#6E5A4B]">Status Penerimaan Pesanan</span>
          <div className="grid gap-2 sm:grid-cols-3">
            {(
              [
                ["open", "Buka Normal", "Terima pesanan langsung & terjadwal"],
                ["preorder_only", "Terima Pre-Order", "Tutup sementara, tetap buka Pre-Order"],
                ["closed", "Tutup Total", "Kunci checkout sampai dibuka lagi"],
              ] as Array<[StoreMode, string, string]>
            ).map(([mode, title, sub]) => {
              const active = settings.store_mode === mode;
              return (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setSettings((s) => ({ ...s, store_mode: mode }))}
                  className={`rounded-2xl border p-3.5 text-left transition ${
                    active
                      ? mode === "open"
                        ? "border-[#15803D] bg-[#F0FDF4]"
                        : mode === "preorder_only"
                          ? "border-[#D97706] bg-[#FEF3C7]"
                          : "border-red-500 bg-red-50"
                      : "border-[#EAE2D6] bg-[#FAF7F2]/60"
                  }`}
                >
                  <p className="text-sm font-extrabold text-[#2A1810]">{title}</p>
                  <p className="mt-0.5 text-[11px] text-[#6E5A4B]">{sub}</p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Toggle Mode Terima */}
        <div>
          <span className="mb-2 block text-xs font-bold text-[#6E5A4B]">Mode Terima yang Aktif</span>
          <div className="flex flex-wrap gap-3 text-xs font-bold">
            {(
              [
                ["delivery", "Diantar (Delivery)"],
                ["pickup", "Ambil di Toko"],
                ["dine_in", "Makan di Tempat"],
              ] as const
            ).map(([k, label]) => (
              <label
                key={k}
                className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-[#EAE2D6] bg-[#FAF7F2] px-3.5 py-2"
              >
                <input
                  type="checkbox"
                  checked={settings.fulfillment_modes[k]}
                  onChange={(e) =>
                    setSettings((s) => ({
                      ...s,
                      fulfillment_modes: { ...s.fulfillment_modes, [k]: e.target.checked },
                    }))
                  }
                  className="h-4 w-4 accent-[#15803D]"
                />
                {label}
              </label>
            ))}
          </div>
        </div>

        {/* Jam Operasional WIB */}
        <div className="rounded-2xl border border-[#EAE2D6] bg-[#FAF7F2] p-4">
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-extrabold text-[#2A1810]">
            <input
              type="checkbox"
              checked={settings.auto_schedule}
              onChange={(e) => setSettings((s) => ({ ...s, auto_schedule: e.target.checked }))}
              className="h-4 w-4 accent-[#D97706]"
            />
            Otomatis beralih ke mode Pre-Order di luar Jam Operasional WIB
          </label>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {DAYS.map(({ key, label }) => {
              const d = settings.operating_hours[key];
              return (
                <div
                  key={key}
                  className="flex items-center justify-between gap-2 rounded-xl bg-white px-3 py-2 text-xs"
                >
                  <span className="w-14 font-bold text-[#2A1810]">{label}</span>
                  <div className="flex items-center gap-1">
                    <input
                      type="time"
                      disabled={d.closed}
                      value={d.open}
                      onChange={(e) =>
                        setSettings((s) => ({
                          ...s,
                          operating_hours: {
                            ...s.operating_hours,
                            [key]: { ...d, open: e.target.value },
                          },
                        }))
                      }
                      className="rounded-lg border border-[#DFD3C3] px-1.5 py-1 text-xs disabled:opacity-40"
                    />
                    <span>–</span>
                    <input
                      type="time"
                      disabled={d.closed}
                      value={d.close}
                      onChange={(e) =>
                        setSettings((s) => ({
                          ...s,
                          operating_hours: {
                            ...s.operating_hours,
                            [key]: { ...d, close: e.target.value },
                          },
                        }))
                      }
                      className="rounded-lg border border-[#DFD3C3] px-1.5 py-1 text-xs disabled:opacity-40"
                    />
                  </div>
                  <label className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#6E5A4B]">
                    <input
                      type="checkbox"
                      checked={Boolean(d.closed)}
                      onChange={(e) =>
                        setSettings((s) => ({
                          ...s,
                          operating_hours: {
                            ...s.operating_hours,
                            [key]: { ...d, closed: e.target.checked },
                          },
                        }))
                      }
                    />
                    Libur
                  </label>
                </div>
              );
            })}
          </div>
        </div>

        {/* Profil Warung */}
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1 block text-xs font-bold text-[#6E5A4B]">Nama Warung</span>
            <input
              type="text"
              required
              value={settings.store_name}
              onChange={(e) => setSettings((s) => ({ ...s, store_name: e.target.value }))}
              className="w-full rounded-xl border border-[#DFD3C3] px-3.5 py-2.5 text-sm outline-none focus:border-[#D97706]"
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-bold text-[#6E5A4B]">No. WA Penjual (628xx / 08xx)</span>
            <input
              type="text"
              value={settings.wa_penjual}
              onChange={(e) => setSettings((s) => ({ ...s, wa_penjual: e.target.value }))}
              placeholder="6281234567890"
              className="w-full rounded-xl border border-[#DFD3C3] px-3.5 py-2.5 text-sm outline-none focus:border-[#D97706]"
            />
          </label>
          <label className="block sm:col-span-2">
            <span className="mb-1 block text-xs font-bold text-[#6E5A4B]">Tagline</span>
            <input
              type="text"
              value={settings.tagline}
              onChange={(e) => setSettings((s) => ({ ...s, tagline: e.target.value }))}
              className="w-full rounded-xl border border-[#DFD3C3] px-3.5 py-2.5 text-sm outline-none focus:border-[#D97706]"
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-bold text-[#6E5A4B]">Alamat Toko</span>
            <input
              type="text"
              value={settings.alamat_toko}
              onChange={(e) => setSettings((s) => ({ ...s, alamat_toko: e.target.value }))}
              className="w-full rounded-xl border border-[#DFD3C3] px-3.5 py-2.5 text-sm outline-none focus:border-[#D97706]"
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-bold text-[#6E5A4B]">Link Google Maps</span>
            <input
              type="url"
              value={settings.gmaps_url}
              onChange={(e) => setSettings((s) => ({ ...s, gmaps_url: e.target.value }))}
              className="w-full rounded-xl border border-[#DFD3C3] px-3.5 py-2.5 text-sm outline-none focus:border-[#D97706]"
            />
          </label>
          <label className="block sm:col-span-2">
            <span className="mb-1 block text-xs font-bold text-[#6E5A4B]">
              Pengumuman Banner Khusus (opsional)
            </span>
            <input
              type="text"
              value={settings.banner_notice}
              onChange={(e) => setSettings((s) => ({ ...s, banner_notice: e.target.value }))}
              placeholder="Mis. Promo Jumat Berkah pakai kode MBUN10!"
              className="w-full rounded-xl border border-[#DFD3C3] px-3.5 py-2.5 text-sm outline-none focus:border-[#D97706]"
            />
          </label>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 rounded-2xl bg-[#15803D] px-6 py-3 text-sm font-extrabold text-white hover:bg-[#166534] disabled:opacity-50"
        >
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          Simpan Pengaturan
        </button>
      </form>

      {/* Upload QRIS & Banner Cover */}
      <div className="grid gap-4 sm:grid-cols-2">
        <section className="space-y-3 rounded-3xl border border-[#EAE2D6] bg-white p-5 shadow-xs">
          <h3 className="font-display text-base font-bold text-[#2A1810]">Gambar QRIS Pembayaran</h3>
          <div className="flex h-48 items-center justify-center overflow-hidden rounded-2xl border border-[#EAE2D6] bg-[#FAF7F2]">
            {qrisSrc ? (
              <img src={qrisSrc} alt="QRIS" className="h-full w-full object-contain bg-white" />
            ) : (
              <span className="text-xs font-semibold text-[#8A7460]">Belum ada gambar QRIS</span>
            )}
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => qrisRef.current?.click()}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#2A1810] py-2.5 text-xs font-bold text-white"
            >
              <Camera className="h-3.5 w-3.5" /> Ganti QRIS
            </button>
            {qrisSrc && (
              <button
                type="button"
                onClick={() => handleDeleteMedia("qris")}
                className="rounded-xl border border-red-200 px-3 py-2.5 text-red-600 hover:bg-red-50"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            )}
          </div>
          <input
            ref={qrisRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              handleUploadMedia("qris", f);
            }}
          />
        </section>

        <section className="space-y-3 rounded-3xl border border-[#EAE2D6] bg-white p-5 shadow-xs">
          <div>
            <h3 className="font-display text-base font-bold text-[#2A1810]">
              Foto Latar Web (Background)
            </h3>
            <p className="mt-0.5 text-xs text-[#6E5A4B]">
              Tampil penuh di latar belakang seluruh halaman. Jika dihapus, kembali ke gradient hangat.
            </p>
          </div>
          <div className="flex h-48 items-center justify-center overflow-hidden rounded-2xl border border-[#EAE2D6] bg-[#2A1810]">
            {coverSrc ? (
              <img src={coverSrc} alt="Foto latar" className="h-full w-full object-cover" />
            ) : (
              <span className="text-xs font-semibold text-[#E7D8C9]">Gradient Hangat Default</span>
            )}
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => coverRef.current?.click()}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#2A1810] py-2.5 text-xs font-bold text-white"
            >
              <Camera className="h-3.5 w-3.5" /> Ganti Foto Latar
            </button>
            {coverSrc && (
              <button
                type="button"
                onClick={() => handleDeleteMedia("cover")}
                className="rounded-xl border border-red-200 px-3 py-2.5 text-red-600 hover:bg-red-50"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            )}
          </div>
          <input
            ref={coverRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              handleUploadMedia("cover", f);
            }}
          />
        </section>
      </div>
    </div>
  );
}
