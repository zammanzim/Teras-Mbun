import { useEffect, useState } from "react";
import { Loader2, MapPin, Pencil, Plus, Tag, Trash2 } from "lucide-react";
import { formatRupiah, type DeliveryZone, type Voucher } from "../../../shared/types";
import { api } from "../../lib/api";
import { useToast } from "../ui/ToastProvider";

export function VoucherZoneManager() {
  const { toast } = useToast();
  const [vouchers, setVouchers] = useState<Voucher[]>([]);
  const [zones, setZones] = useState<DeliveryZone[]>([]);
  const [loading, setLoading] = useState(true);

  // Voucher form
  const [vEditId, setVEditId] = useState<number | null>(null);
  const [vKode, setVKode] = useState("");
  const [vDesk, setVDesk] = useState("");
  const [vTipe, setVTipe] = useState<"percent" | "fixed">("fixed");
  const [vNilai, setVNilai] = useState("3000");
  const [vMin, setVMin] = useState("15000");
  const [vMaks, setVMaks] = useState("");
  const [vKuota, setVKuota] = useState("");
  const [vAktif, setVAktif] = useState(true);

  // Zone form
  const [zEditId, setZEditId] = useState<number | null>(null);
  const [zNama, setZNama] = useState("");
  const [zDesk, setZDesk] = useState("");
  const [zTarif, setZTarif] = useState("3000");
  const [zKonf, setZKonf] = useState(false);
  const [zUrut, setZUrut] = useState("1");
  const [zAktif, setZAktif] = useState(true);

  async function load() {
    setLoading(true);
    try {
      const [vr, zr] = await Promise.all([api.adminGetVouchers(), api.adminGetZones()]);
      setVouchers(vr.vouchers);
      setZones(zr.zones);
    } catch (err) {
      toast(err instanceof Error ? err.message : "Gagal memuat promo & zona.", "error");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function saveVoucher(e: React.FormEvent) {
    e.preventDefault();
    const payload = {
      kode: vKode.trim().toUpperCase(),
      deskripsi: vDesk.trim() || null,
      tipe: vTipe,
      nilai: Math.max(1, Number(vNilai) || 0),
      min_belanja: Math.max(0, Number(vMin) || 0),
      maks_potongan: vMaks.trim() ? Math.max(1, Number(vMaks) || 0) : null,
      kuota: vKuota.trim() ? Math.max(1, Number(vKuota) || 0) : null,
      berlaku_sampai: null,
      aktif: vAktif,
    };
    try {
      if (vEditId) {
        await api.adminUpdateVoucher(vEditId, payload);
        toast("Voucher diperbarui!");
      } else {
        await api.adminCreateVoucher(payload);
        toast("Voucher baru dibuat!");
      }
      resetVoucherForm();
      await load();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Gagal simpan voucher.", "error");
    }
  }

  function resetVoucherForm() {
    setVEditId(null);
    setVKode("");
    setVDesk("");
    setVTipe("fixed");
    setVNilai("3000");
    setVMin("15000");
    setVMaks("");
    setVKuota("");
    setVAktif(true);
  }

  async function saveZone(e: React.FormEvent) {
    e.preventDefault();
    const payload = {
      nama: zNama.trim(),
      deskripsi: zDesk.trim() || null,
      tarif: zKonf ? 0 : Math.max(0, Number(zTarif) || 0),
      perlu_konfirmasi: zKonf,
      urutan: Math.max(0, Number(zUrut) || 0),
      aktif: zAktif,
    };
    try {
      if (zEditId) {
        await api.adminUpdateZone(zEditId, payload);
        toast("Zona ongkir diperbarui!");
      } else {
        await api.adminCreateZone(payload);
        toast("Zona ongkir ditambahkan!");
      }
      resetZoneForm();
      await load();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Gagal simpan zona.", "error");
    }
  }

  function resetZoneForm() {
    setZEditId(null);
    setZNama("");
    setZDesk("");
    setZTarif("3000");
    setZKonf(false);
    setZUrut(String(zones.length + 1));
    setZAktif(true);
  }

  if (loading) {
    return (
      <div className="flex justify-center py-12">
        <Loader2 className="h-6 w-6 animate-spin text-[#C2410C]" />
      </div>
    );
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      {/* VOUCHER */}
      <section className="space-y-4 rounded-3xl border border-[#EAE2D6] bg-white p-5 shadow-xs">
        <div className="flex items-center gap-2">
          <Tag className="h-5 w-5 text-[#C2410C]" />
          <h2 className="font-display text-lg font-bold text-[#2A1810]">Voucher & Kupon Diskon</h2>
        </div>

        <form onSubmit={saveVoucher} className="space-y-2.5 rounded-2xl bg-[#FAF7F2] p-3.5 text-xs">
          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              required
              value={vKode}
              onChange={(e) => setVKode(e.target.value.toUpperCase())}
              placeholder="Kode (mis. MBUN10)"
              className="rounded-xl border border-[#DFD3C3] bg-white px-3 py-2 font-bold uppercase outline-none"
            />
            <select
              value={vTipe}
              onChange={(e) => setVTipe(e.target.value === "percent" ? "percent" : "fixed")}
              className="rounded-xl border border-[#DFD3C3] bg-white px-3 py-2 font-semibold"
            >
              <option value="fixed">Potongan Nominal (Rp)</option>
              <option value="percent">Potongan Persen (%)</option>
            </select>
            <input
              type="number"
              required
              min={1}
              value={vNilai}
              onChange={(e) => setVNilai(e.target.value)}
              placeholder={vTipe === "percent" ? "Nilai % (mis. 10)" : "Nominal Rp (mis. 3000)"}
              className="rounded-xl border border-[#DFD3C3] bg-white px-3 py-2 outline-none"
            />
            <input
              type="number"
              min={0}
              value={vMin}
              onChange={(e) => setVMin(e.target.value)}
              placeholder="Min. belanja Rp"
              className="rounded-xl border border-[#DFD3C3] bg-white px-3 py-2 outline-none"
            />
            <input
              type="number"
              min={1}
              value={vMaks}
              onChange={(e) => setVMaks(e.target.value)}
              placeholder="Maks potongan Rp (opsional)"
              className="rounded-xl border border-[#DFD3C3] bg-white px-3 py-2 outline-none"
            />
            <input
              type="number"
              min={1}
              value={vKuota}
              onChange={(e) => setVKuota(e.target.value)}
              placeholder="Kuota pakai (kosong=bebas)"
              className="rounded-xl border border-[#DFD3C3] bg-white px-3 py-2 outline-none"
            />
          </div>
          <input
            type="text"
            value={vDesk}
            onChange={(e) => setVDesk(e.target.value)}
            placeholder="Keterangan promo (opsional)"
            className="w-full rounded-xl border border-[#DFD3C3] bg-white px-3 py-2 outline-none"
          />
          <div className="flex items-center justify-between pt-1">
            <label className="inline-flex items-center gap-1.5 font-bold">
              <input type="checkbox" checked={vAktif} onChange={(e) => setVAktif(e.target.checked)} />
              Aktif
            </label>
            <div className="flex gap-2">
              {vEditId && (
                <button type="button" onClick={resetVoucherForm} className="font-bold text-[#6E5A4B]">
                  Batal
                </button>
              )}
              <button
                type="submit"
                className="inline-flex items-center gap-1 rounded-xl bg-[#2A1810] px-3.5 py-2 font-bold text-white hover:bg-[#C2410C]"
              >
                <Plus className="h-3.5 w-3.5" /> {vEditId ? "Update" : "Tambah"} Voucher
              </button>
            </div>
          </div>
        </form>

        <div className="divide-y divide-[#F3ECE0]">
          {vouchers.length === 0 ? (
            <p className="py-4 text-center text-xs text-[#8A7460]">Belum ada voucher aktif.</p>
          ) : (
            vouchers.map((v) => (
              <div key={v.id} className="flex items-center justify-between gap-2 py-2.5 text-xs">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="rounded-lg bg-[#FEF3C7] px-2 py-0.5 font-mono font-extrabold text-[#92400E]">
                      {v.kode}
                    </span>
                    <span className="font-bold text-[#15803D]">
                      {v.tipe === "percent" ? `${v.nilai}%` : formatRupiah(v.nilai)}
                    </span>
                    {!v.aktif && (
                      <span className="rounded bg-stone-200 px-1.5 py-0.5 text-[10px] font-bold text-stone-600">
                        Nonaktif
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-[#6E5A4B]">
                    Min {formatRupiah(v.min_belanja)} · Dipakai {v.terpakai}
                    {v.kuota != null ? `/${v.kuota}` : "x"}
                  </p>
                </div>
                <div className="flex gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setVEditId(v.id);
                      setVKode(v.kode);
                      setVDesk(v.deskripsi || "");
                      setVTipe(v.tipe);
                      setVNilai(String(v.nilai));
                      setVMin(String(v.min_belanja));
                      setVMaks(v.maks_potongan != null ? String(v.maks_potongan) : "");
                      setVKuota(v.kuota != null ? String(v.kuota) : "");
                      setVAktif(v.aktif);
                    }}
                    className="rounded-lg border border-[#EAE2D6] p-1.5 text-[#6E5A4B] hover:text-[#2A1810]"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      if (!window.confirm(`Hapus voucher ${v.kode}?`)) return;
                      await api.adminDeleteVoucher(v.id);
                      toast("Voucher dihapus.");
                      load();
                    }}
                    className="rounded-lg border border-red-100 p-1.5 text-red-600 hover:bg-red-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </section>

      {/* ZONA ONGKIR */}
      <section className="space-y-4 rounded-3xl border border-[#EAE2D6] bg-white p-5 shadow-xs">
        <div className="flex items-center gap-2">
          <MapPin className="h-5 w-5 text-[#15803D]" />
          <h2 className="font-display text-lg font-bold text-[#2A1810]">Zona Ongkir Antar</h2>
        </div>

        <form onSubmit={saveZone} className="space-y-2.5 rounded-2xl bg-[#FAF7F2] p-3.5 text-xs">
          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              required
              value={zNama}
              onChange={(e) => setZNama(e.target.value)}
              placeholder="Nama zona (mis. Area Dekat)"
              className="rounded-xl border border-[#DFD3C3] bg-white px-3 py-2 font-bold outline-none"
            />
            <input
              type="number"
              min={0}
              disabled={zKonf}
              value={zTarif}
              onChange={(e) => setZTarif(e.target.value)}
              placeholder="Tarif Rp (mis. 3000)"
              className="rounded-xl border border-[#DFD3C3] bg-white px-3 py-2 outline-none disabled:opacity-45"
            />
            <input
              type="text"
              value={zDesk}
              onChange={(e) => setZDesk(e.target.value)}
              placeholder="Keterangan jarak (mis. < 1 km)"
              className="col-span-2 rounded-xl border border-[#DFD3C3] bg-white px-3 py-2 outline-none"
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex flex-wrap gap-3">
              <label className="inline-flex items-center gap-1.5 font-bold">
                <input type="checkbox" checked={zKonf} onChange={(e) => setZKonf(e.target.checked)} />
                Konfirmasi Admin dulu
              </label>
              <label className="inline-flex items-center gap-1.5 font-bold">
                <input type="checkbox" checked={zAktif} onChange={(e) => setZAktif(e.target.checked)} />
                Aktif
              </label>
            </div>
            <div className="flex gap-2">
              {zEditId && (
                <button type="button" onClick={resetZoneForm} className="font-bold text-[#6E5A4B]">
                  Batal
                </button>
              )}
              <button
                type="submit"
                className="inline-flex items-center gap-1 rounded-xl bg-[#2A1810] px-3.5 py-2 font-bold text-white hover:bg-[#15803D]"
              >
                <Plus className="h-3.5 w-3.5" /> {zEditId ? "Update" : "Tambah"} Zona
              </button>
            </div>
          </div>
        </form>

        <div className="divide-y divide-[#F3ECE0]">
          {zones.map((z) => (
            <div key={z.id} className="flex items-center justify-between gap-2 py-2.5 text-xs">
              <div>
                <p className="font-bold text-[#2A1810]">
                  {z.nama}{" "}
                  <span className="ml-1 font-extrabold text-[#15803D]">
                    {z.perlu_konfirmasi ? "(Konfirmasi Dapur)" : formatRupiah(z.tarif)}
                  </span>
                </p>
                {z.deskripsi && <p className="text-[#6E5A4B]">{z.deskripsi}</p>}
              </div>
              <div className="flex gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setZEditId(z.id);
                    setZNama(z.nama);
                    setZDesk(z.deskripsi || "");
                    setZTarif(String(z.tarif));
                    setZKonf(z.perlu_konfirmasi);
                    setZUrut(String(z.urutan));
                    setZAktif(z.aktif);
                  }}
                  className="rounded-lg border border-[#EAE2D6] p-1.5 text-[#6E5A4B] hover:text-[#2A1810]"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    if (!window.confirm(`Hapus zona "${z.nama}"?`)) return;
                    await api.adminDeleteZone(z.id);
                    toast("Zona dihapus.");
                    load();
                  }}
                  className="rounded-lg border border-red-100 p-1.5 text-red-600 hover:bg-red-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
