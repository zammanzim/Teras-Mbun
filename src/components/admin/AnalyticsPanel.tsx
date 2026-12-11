import { useEffect, useState } from "react";
import {
  BarChart3,
  Download,
  HardDrive,
  Loader2,
  Smartphone,
  Trash2,
  TrendingUp,
  Users,
} from "lucide-react";
import { formatRupiah, type AnalyticsSummary, type VisitorRecord } from "../../../shared/types";
import { api } from "../../lib/api";
import { useToast } from "../ui/ToastProvider";

type RangeKey = "today" | "7d" | "30d" | "all";

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function AnalyticsPanel() {
  const { toast } = useToast();
  const [range, setRange] = useState<RangeKey>("today");
  const [summary, setSummary] = useState<AnalyticsSummary | null>(null);
  const [visitors, setVisitors] = useState<{
    visitors: VisitorRecord[];
    total_devices: number;
    total_hits: number;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [cleaning, setCleaning] = useState(false);

  async function load(r: RangeKey) {
    setLoading(true);
    try {
      const [an, vis] = await Promise.all([api.adminGetAnalytics(r), api.adminGetVisitors()]);
      setSummary(an);
      setVisitors(vis);
    } catch (err) {
      toast(err instanceof Error ? err.message : "Gagal memuat analitik.", "error");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load(range);
  }, [range]);

  async function handleCleanupProofs() {
    if (!window.confirm("Hapus foto bukti bayar pesanan selesai/batal yang lebih dari 30 hari?")) {
      return;
    }
    setCleaning(true);
    try {
      const res = await api.adminCleanupProofs();
      toast(
        res.deleted_count > 0
          ? `${res.deleted_count} bukti bayar lama dibersihkan (${formatBytes(res.freed_bytes)} bebas).`
          : "Tidak ada bukti bayar > 30 hari yang perlu dihapus.",
        "info",
      );
      await load(range);
    } catch (err) {
      toast(err instanceof Error ? err.message : "Gagal membersihkan bukti bayar.", "error");
    } finally {
      setCleaning(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Filter Rentang + Export CSV */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ["today", "Hari Ini (WIB)"],
              ["7d", "7 Hari"],
              ["30d", "30 Hari"],
              ["all", "Semua"],
            ] as Array<[RangeKey, string]>
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => setRange(k)}
              className={`rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                range === k
                  ? "bg-gradient-to-r from-[#F59E0B] to-[#FBBF24] text-[#2A1810] shadow-xs"
                  : "border border-white/18 bg-[#2A1810]/70 text-[#FFF8EE] backdrop-blur-sm hover:bg-[#2A1810]/90"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <a
          href={`/api/admin/export-csv?range=${range}`}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#15803D] px-4 py-2 text-xs font-extrabold text-white shadow-xs hover:bg-[#166534]"
        >
          <Download className="h-3.5 w-3.5" /> Export Rekap CSV
        </a>
      </div>

      {loading || !summary ? (
        <div className="flex justify-center py-12">
          <Loader2 className="h-6 w-6 animate-spin text-[#C2410C]" />
        </div>
      ) : (
        <>
          {/* KPI Cards */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-2xl border border-[#EAE2D6] bg-white p-4 shadow-xs">
              <p className="text-xs font-semibold text-[#8A7460]">Omzet Aktif</p>
              <p className="font-display mt-1 text-xl font-bold text-[#15803D]">
                {formatRupiah(summary.gross_revenue)}
              </p>
              <p className="mt-1 text-[11px] text-[#6E5A4B]">
                Diskon: {formatRupiah(summary.total_discount)}
              </p>
            </div>
            <div className="rounded-2xl border border-[#EAE2D6] bg-white p-4 shadow-xs">
              <p className="text-xs font-semibold text-[#8A7460]">Total Pesanan</p>
              <p className="font-display mt-1 text-xl font-bold text-[#2A1810]">
                {summary.total_orders}
              </p>
              <p className="mt-1 text-[11px] text-[#6E5A4B]">
                Selesai: {summary.completed_orders} · Batal: {summary.cancelled_orders}
              </p>
            </div>
            <div className="rounded-2xl border border-[#EAE2D6] bg-white p-4 shadow-xs">
              <p className="text-xs font-semibold text-[#8A7460]">Via QRIS</p>
              <p className="font-display mt-1 text-xl font-bold text-[#2A1810]">
                {formatRupiah(summary.qris_revenue)}
              </p>
              <p className="mt-1 text-[11px] text-[#6E5A4B]">Non-tunai</p>
            </div>
            <div className="rounded-2xl border border-[#EAE2D6] bg-white p-4 shadow-xs">
              <p className="text-xs font-semibold text-[#8A7460]">Via Tunai</p>
              <p className="font-display mt-1 text-xl font-bold text-[#2A1810]">
                {formatRupiah(summary.tunai_revenue)}
              </p>
              <p className="mt-1 text-[11px] text-[#6E5A4B]">
                Ongkir: {formatRupiah(summary.total_ongkir)}
              </p>
            </div>
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            {/* Menu Terlaris */}
            <section className="rounded-3xl border border-[#EAE2D6] bg-white p-5 shadow-xs">
              <div className="mb-3 flex items-center gap-2">
                <TrendingUp className="h-5 w-5 text-[#C2410C]" />
                <h3 className="font-display text-base font-bold text-[#2A1810]">Menu Terlaris</h3>
              </div>
              {summary.top_menus.length === 0 ? (
                <p className="py-6 text-center text-xs text-[#8A7460]">Belum ada penjualan di periode ini.</p>
              ) : (
                <ul className="space-y-2.5">
                  {summary.top_menus.map((m, idx) => {
                    const maxQty = summary.top_menus[0]?.qty || 1;
                    const pct = Math.max(8, Math.round((m.qty / maxQty) * 100));
                    return (
                      <li key={idx} className="space-y-1 text-xs">
                        <div className="flex justify-between font-bold">
                          <span className="text-[#2A1810]">
                            {idx + 1}. {m.nama}
                          </span>
                          <span className="text-[#15803D]">
                            {m.qty} porsi · {formatRupiah(m.revenue)}
                          </span>
                        </div>
                        <div className="h-2 overflow-hidden rounded-full bg-[#F3ECE0]">
                          <div
                            className="h-full rounded-full bg-[#D97706]"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            {/* Rekap Harian */}
            <section className="rounded-3xl border border-[#EAE2D6] bg-white p-5 shadow-xs">
              <div className="mb-3 flex items-center gap-2">
                <BarChart3 className="h-5 w-5 text-[#15803D]" />
                <h3 className="font-display text-base font-bold text-[#2A1810]">Omzet per Hari (WIB)</h3>
              </div>
              {summary.daily_series.length === 0 ? (
                <p className="py-6 text-center text-xs text-[#8A7460]">Belum ada data harian.</p>
              ) : (
                <div className="max-h-64 divide-y divide-[#F3ECE0] overflow-y-auto text-xs">
                  {summary.daily_series.map((d) => (
                    <div key={d.tanggal} className="flex items-center justify-between py-2">
                      <span className="font-bold text-[#2A1810]">{d.tanggal}</span>
                      <span className="text-[#6E5A4B]">{d.orders} pesanan</span>
                      <span className="font-extrabold text-[#15803D]">{formatRupiah(d.revenue)}</span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          {/* Pemakaian Storage Media Neon + Cleanup */}
          <section className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-[#EAE2D6] bg-white p-5 shadow-xs">
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#FEF3C7] text-[#C2410C]">
                <HardDrive className="h-5 w-5" />
              </span>
              <div className="text-xs">
                <h3 className="font-display text-base font-bold text-[#2A1810]">
                  Storage Media di Neon
                </h3>
                <p className="mt-0.5 text-[#6E5A4B]">
                  Total <b>{summary.storage_stats.total_files} file</b> (
                  <b>{formatBytes(summary.storage_stats.total_bytes)}</b>) · Bukti bayar:{" "}
                  <b>{summary.storage_stats.proof_files} file</b> (
                  {formatBytes(summary.storage_stats.proof_bytes)})
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={cleaning}
              onClick={handleCleanupProofs}
              className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-bold text-red-700 hover:bg-red-100 disabled:opacity-50"
            >
              {cleaning ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
              Bersihkan Bukti Bayar &gt; 30 Hari ({summary.storage_stats.old_proof_files})
            </button>
          </section>

          {/* Statistik Pengunjung (pindahan dari Dapur, throttled 1x/sesi) */}
          {visitors && (
            <section className="rounded-3xl border border-[#EAE2D6] bg-white p-5 shadow-xs">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Users className="h-5 w-5 text-[#2A1810]" />
                  <h3 className="font-display text-base font-bold text-[#2A1810]">
                    Pengunjung Web
                  </h3>
                </div>
                <div className="flex gap-2 text-xs">
                  <span className="rounded-full bg-[#FEF3C7] px-3 py-1 font-extrabold text-[#92400E]">
                    {visitors.total_devices} device
                  </span>
                  <span className="rounded-full bg-[#DCFCE7] px-3 py-1 font-extrabold text-[#166534]">
                    {visitors.total_hits}x dibuka
                  </span>
                </div>
              </div>
              <div className="max-h-72 divide-y divide-[#F3ECE0] overflow-y-auto text-xs">
                {visitors.visitors.length === 0 ? (
                  <p className="py-6 text-center text-[#8A7460]">Belum ada data pengunjung.</p>
                ) : (
                  visitors.visitors.map((v) => (
                    <div key={v.device_id} className="flex items-center justify-between gap-3 py-2.5">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <Smartphone className="h-4 w-4 shrink-0 text-[#8A7460]" />
                        <div className="min-w-0">
                          <p className="truncate font-bold text-[#2A1810]">
                            Device {v.device_id.slice(0, 8)}…
                          </p>
                          <p className="truncate text-[11px] text-[#6E5A4B]">
                            {v.perangkat || "Perangkat"} ·{" "}
                            {new Date(v.kunjungan_terakhir).toLocaleString("id-ID", {
                              timeZone: "Asia/Jakarta",
                              day: "numeric",
                              month: "short",
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </p>
                        </div>
                      </div>
                      <span className="shrink-0 rounded-full bg-[#F3ECE0] px-2.5 py-0.5 font-bold text-[#2A1810]">
                        {v.jumlah}x
                      </span>
                    </div>
                  ))
                )}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
