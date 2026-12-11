import { useEffect, useMemo, useRef, useState } from "react";
import {
  Camera,
  CheckCircle2,
  Flame,
  Loader2,
  Moon,
  Pencil,
  Plus,
  SlidersHorizontal,
  Trash2,
  UtensilsCrossed,
  X,
} from "lucide-react";
import {
  formatCategoryLabel,
  formatRupiah,
  mediaUrl,
  type MenuItem,
  type MenuOptionGroup,
} from "../../../shared/types";
import { api } from "../../lib/api";
import { compressImage } from "../../lib/image";
import { Modal } from "../ui/Modal";
import { useToast } from "../ui/ToastProvider";

type DraftOptionGroup = Omit<MenuOptionGroup, "id" | "menu_id">;

export function MenuManager() {
  const { toast } = useToast();
  const [menus, setMenus] = useState<MenuItem[]>([]);
  const [loading, setLoading] = useState(true);

  const [formOpen, setFormOpen] = useState(false);
  const [editId, setEditId] = useState<number | null>(null);
  const [nama, setNama] = useState("");
  const [harga, setHarga] = useState("");
  const [hargaCoret, setHargaCoret] = useState("");
  const [kategori, setKategori] = useState("makanan");
  const [urutan, setUrutan] = useState("");
  const [deskripsi, setDeskripsi] = useState("");
  const [tersedia, setTersedia] = useState(true);
  const [bisaPedas, setBisaPedas] = useState(false);
  const [maksPedas, setMaksPedas] = useState("5");
  const [stok, setStok] = useState("");
  const [opsi, setOpsi] = useState<DraftOptionGroup[]>([]);
  const [stagedPhoto, setStagedPhoto] = useState<Blob | null>(null);
  const [stagedPreview, setStagedPreview] = useState<string>("");
  const [saving, setSaving] = useState(false);

  const quickPhotoInputRef = useRef<HTMLInputElement>(null);
  const formPhotoInputRef = useRef<HTMLInputElement>(null);
  const [photoTargetId, setPhotoTargetId] = useState<number | null>(null);

  // Rename kategori cepat (mis. merapikan typo maknan_berkuah)
  const [renameFrom, setRenameFrom] = useState<string | null>(null);
  const [renameTo, setRenameTo] = useState("");

  async function load() {
    setLoading(true);
    try {
      const res = await api.adminGetMenus();
      setMenus(res.menus);
    } catch (err) {
      toast(err instanceof Error ? err.message : "Gagal memuat menu.", "error");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  const categories = useMemo(
    () => [...new Set(menus.map((m) => m.kategori).filter(Boolean))],
    [menus],
  );

  const grouped = useMemo(() => {
    const map = new Map<string, MenuItem[]>();
    for (const m of menus) {
      const k = m.kategori || "lain";
      const arr = map.get(k) || [];
      arr.push(m);
      map.set(k, arr);
    }
    return [...map.entries()];
  }, [menus]);

  function openForm(m: MenuItem | null) {
    if (stagedPreview) URL.revokeObjectURL(stagedPreview);
    setStagedPhoto(null);
    setStagedPreview("");

    if (m) {
      setEditId(m.id);
      setNama(m.nama);
      setHarga(String(m.harga));
      setHargaCoret(m.harga_coret != null ? String(m.harga_coret) : "");
      setKategori(m.kategori);
      setUrutan(String(m.urutan));
      setDeskripsi(m.deskripsi || "");
      setTersedia(m.tersedia);
      setBisaPedas(m.bisa_pedas);
      setMaksPedas(String(m.maks_level_pedas || 5));
      setStok(m.stok != null ? String(m.stok) : "");
      setOpsi(
        m.opsi.map((g) => ({
          nama: g.nama,
          tipe: g.tipe,
          wajib: g.wajib,
          urutan: g.urutan,
          pilihan: g.pilihan.map((p) => ({ ...p })),
        })),
      );
    } else {
      setEditId(null);
      setNama("");
      setHarga("");
      setHargaCoret("");
      setKategori("makanan");
      setUrutan("");
      setDeskripsi("");
      setTersedia(true);
      setBisaPedas(false);
      setMaksPedas("5");
      setStok("");
      setOpsi([]);
    }
    setFormOpen(true);
  }

  async function handleFormPhoto(file: File | undefined) {
    if (!file) return;
    try {
      const blob = await compressImage(file, { maxSide: 960, maxBytes: 240 * 1024 });
      if (stagedPreview) URL.revokeObjectURL(stagedPreview);
      setStagedPhoto(blob);
      setStagedPreview(URL.createObjectURL(blob));
      toast(`Foto terkompresi (${Math.round(blob.size / 1024)} KB) — siap disimpan.`);
    } catch (err) {
      toast(err instanceof Error ? err.message : "Gagal memproses foto.", "error");
    }
  }

  async function handleQuickPhoto(file: File | undefined) {
    if (!file || photoTargetId == null) return;
    const targetId = photoTargetId;
    setPhotoTargetId(null);
    try {
      toast("Mengompres & mengunggah foto…", "info");
      const blob = await compressImage(file, { maxSide: 960, maxBytes: 240 * 1024 });
      await api.adminUploadMenuPhoto(targetId, blob);
      toast(`Foto menu tersimpan (${Math.round(blob.size / 1024)} KB)!`);
      await load();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Gagal unggah foto.", "error");
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleanedOpsi = opsi
      .filter((g) => g.nama.trim())
      .map((g, gi) => ({
        nama: g.nama.trim(),
        tipe: g.tipe,
        wajib: g.tipe === "single" ? g.wajib : false,
        urutan: gi,
        pilihan: g.pilihan
          .filter((p) => p.nama.trim())
          .map((p, pi) => ({
            id: p.id || `opt-${gi}-${pi}-${Date.now().toString(36)}`,
            nama: p.nama.trim(),
            harga_tambah: Math.max(0, Number(p.harga_tambah) || 0),
          })),
      }))
      .filter((g) => g.pilihan.length > 0);

    const payload = {
      nama: nama.trim(),
      harga: Math.max(0, Number(harga) || 0),
      harga_coret: hargaCoret.trim() ? Math.max(1, Number(hargaCoret) || 0) : null,
      kategori: kategori.trim() || "makanan",
      deskripsi: deskripsi.trim() || null,
      urutan: urutan.trim() ? Number(urutan) : null,
      tersedia,
      bisa_pedas: bisaPedas,
      maks_level_pedas: Math.max(1, Math.min(10, Number(maksPedas) || 5)),
      stok: stok.trim() === "" ? null : Math.max(0, Number(stok) || 0),
      opsi: cleanedOpsi,
    };

    setSaving(true);
    try {
      let id = editId;
      if (id == null) {
        const res = await api.adminCreateMenu(payload);
        id = res.id;
      } else {
        await api.adminUpdateMenu(id, payload);
      }

      if (stagedPhoto && id != null) {
        await api.adminUploadMenuPhoto(id, stagedPhoto);
      }
      toast(editId ? "Menu berhasil diperbarui!" : "Menu baru ditambahkan!");
      setFormOpen(false);
      await load();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Gagal menyimpan menu.", "error");
    } finally {
      setSaving(false);
    }
  }

  async function toggleAvailable(m: MenuItem) {
    try {
      await api.quickUpdateStock(m.id, { tersedia: !m.tersedia });
      setMenus((prev) => prev.map((x) => (x.id === m.id ? { ...x, tersedia: !m.tersedia } : x)));
      toast(!m.tersedia ? `"${m.nama}" tersedia lagi.` : `"${m.nama}" ditandai habis.`, "info");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Gagal mengubah status.", "error");
    }
  }

  async function handleDelete(m: MenuItem) {
    if (!window.confirm(`Hapus permanen menu "${m.nama}"?`)) return;
    try {
      await api.adminDeleteMenu(m.id);
      toast(`"${m.nama}" dihapus.`);
      await load();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Gagal menghapus menu.", "error");
    }
  }

  async function handleRenameCategory(e: React.FormEvent) {
    e.preventDefault();
    if (!renameFrom || !renameTo.trim()) return;
    try {
      await api.adminRenameCategory(renameFrom, renameTo.trim());
      toast(`Kategori "${renameFrom}" diubah menjadi "${renameTo.trim()}".`);
      setRenameFrom(null);
      setRenameTo("");
      await load();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Gagal mengubah nama kategori.", "error");
    }
  }

  function addOptionGroup() {
    setOpsi((prev) => [
      ...prev,
      {
        nama: "",
        tipe: "single",
        wajib: false,
        urutan: prev.length,
        pilihan: [{ id: `c-${Date.now().toString(36)}`, nama: "", harga_tambah: 0 }],
      },
    ]);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-3xl border border-white/15 bg-[#2A1810]/72 px-5 py-4 text-[#FFF8EE] backdrop-blur-md">
        <div>
          <h2 className="font-display text-xl font-bold text-[#FBBF24]">Daftar Menu ({menus.length})</h2>
          <p className="text-xs text-[#F3E6D3]/85">
            Atur harga coret promo, level pedas per item, varian/topping, stok angka, & foto.
          </p>
        </div>
        <button
          type="button"
          onClick={() => openForm(null)}
          className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#F59E0B] to-[#FBBF24] px-4 py-2.5 text-xs font-extrabold text-[#2A1810] shadow-xs hover:brightness-105"
        >
          <Plus className="h-4 w-4" /> Tambah Menu
        </button>
      </div>

      {loading ? (
        <div className="flex justify-center py-12">
          <Loader2 className="h-6 w-6 animate-spin text-[#C2410C]" />
        </div>
      ) : grouped.length === 0 ? (
        <div className="rounded-3xl border border-[#EAE2D6] bg-white p-10 text-center text-sm text-[#8A7460]">
          Belum ada menu. Klik "Tambah Menu" untuk memulai.
        </div>
      ) : (
        <div className="space-y-5">
          {grouped.map(([cat, items]) => (
            <section key={cat} className="rounded-3xl border border-[#EAE2D6] bg-white p-4 shadow-xs">
              <div className="mb-3 flex items-center justify-between gap-2 border-b border-[#F3ECE0] pb-2.5">
                <h3 className="font-display text-base font-bold text-[#2A1810]">
                  {formatCategoryLabel(cat)}{" "}
                  <span className="font-sans text-xs font-semibold text-[#8A7460]">
                    ({items.length})
                  </span>
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    setRenameFrom(cat);
                    setRenameTo(cat);
                  }}
                  className="text-[11px] font-bold text-[#6E5A4B] hover:text-[#C2410C] hover:underline"
                >
                  Ubah nama kategori
                </button>
              </div>

              <div className="divide-y divide-[#F3ECE0]">
                {items.map((m) => {
                  const imgSrc = mediaUrl(m.media_id);
                  return (
                    <div
                      key={m.id}
                      className={`flex items-center gap-3 py-3 first:pt-0 last:pb-0 ${
                        !m.tersedia ? "opacity-60" : ""
                      }`}
                    >
                      <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-[#F3ECE0]">
                        {imgSrc ? (
                          <img src={imgSrc} alt={m.nama} className="h-full w-full object-cover" />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-[#B09B86]">
                            <UtensilsCrossed className="h-5 w-5" />
                          </div>
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate text-sm font-bold text-[#2A1810]">{m.nama}</span>
                          {!m.tersedia && (
                            <span className="rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-extrabold text-red-700">
                              HABIS
                            </span>
                          )}
                          {m.bisa_pedas && (
                            <span className="inline-flex items-center gap-0.5 rounded-full bg-orange-50 px-1.5 py-0.5 text-[10px] font-bold text-[#C2410C]">
                              <Flame className="h-2.5 w-2.5" /> Pedas
                            </span>
                          )}
                          {m.opsi.length > 0 && (
                            <span className="inline-flex items-center gap-0.5 rounded-full bg-[#F3ECE0] px-1.5 py-0.5 text-[10px] font-bold text-[#6E5A4B]">
                              <SlidersHorizontal className="h-2.5 w-2.5" /> {m.opsi.length} opsi
                            </span>
                          )}
                          {m.stok != null && (
                            <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                              Stok: {m.stok}
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-xs text-[#6E5A4B]">
                          <b className="text-[#15803D]">{formatRupiah(m.harga)}</b>
                          {m.harga_coret && (
                            <span className="ml-1.5 text-[#8A7460] line-through">
                              {formatRupiah(m.harga_coret)}
                            </span>
                          )}
                          {m.deskripsi ? ` · ${m.deskripsi}` : ""}
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openForm(m)}
                          className="rounded-xl border border-[#EAE2D6] p-2 text-[#6E5A4B] hover:border-[#D97706] hover:text-[#2A1810]"
                          title="Edit menu"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setPhotoTargetId(m.id);
                            quickPhotoInputRef.current?.click();
                          }}
                          className="rounded-xl border border-[#EAE2D6] p-2 text-[#6E5A4B] hover:border-[#D97706] hover:text-[#2A1810]"
                          title="Ganti foto"
                        >
                          <Camera className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleAvailable(m)}
                          className="rounded-xl border border-[#EAE2D6] p-2 text-[#6E5A4B] hover:border-[#15803D] hover:text-[#15803D]"
                          title={m.tersedia ? "Tandai Habis" : "Tandai Tersedia"}
                        >
                          {m.tersedia ? <Moon className="h-3.5 w-3.5" /> : <CheckCircle2 className="h-3.5 w-3.5 text-[#15803D]" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(m)}
                          className="rounded-xl border border-red-100 p-2 text-red-600 hover:bg-red-50"
                          title="Hapus menu"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}

      <input
        ref={quickPhotoInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          handleQuickPhoto(f);
        }}
      />

      {/* Modal Form Tambah / Edit Menu */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editId ? "Edit Menu" : "Tambah Menu Baru"}
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={handleSubmit} className="space-y-4 p-5">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block sm:col-span-2">
              <span className="mb-1 block text-xs font-bold text-[#6E5A4B]">Nama Menu *</span>
              <input
                type="text"
                required
                value={nama}
                onChange={(e) => setNama(e.target.value)}
                placeholder="Mis. Cireng Banjur Pedas"
                className="w-full rounded-xl border border-[#DFD3C3] bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#D97706]"
              />
            </label>

            <label className="block">
              <span className="mb-1 block text-xs font-bold text-[#6E5A4B]">Harga Jual (Rp) *</span>
              <input
                type="number"
                required
                min={0}
                value={harga}
                onChange={(e) => setHarga(e.target.value)}
                placeholder="15000"
                className="w-full rounded-xl border border-[#DFD3C3] bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#D97706]"
              />
            </label>

            <label className="block">
              <span className="mb-1 block text-xs font-bold text-[#6E5A4B]">
                Harga Coret / Promo (opsional)
              </span>
              <input
                type="number"
                min={0}
                value={hargaCoret}
                onChange={(e) => setHargaCoret(e.target.value)}
                placeholder="Mis. 18000 (biar muncul badge Promo)"
                className="w-full rounded-xl border border-[#DFD3C3] bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#D97706]"
              />
            </label>

            <label className="block">
              <span className="mb-1 block text-xs font-bold text-[#6E5A4B]">Kategori *</span>
              <input
                type="text"
                required
                list="tm-kat-list"
                value={kategori}
                onChange={(e) => setKategori(e.target.value)}
                placeholder="makanan, minuman, snack…"
                className="w-full rounded-xl border border-[#DFD3C3] bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#D97706]"
              />
              <datalist id="tm-kat-list">
                {categories.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </label>

            <div className="grid grid-cols-2 gap-2">
              <label className="block">
                <span className="mb-1 block text-xs font-bold text-[#6E5A4B]">Urutan</span>
                <input
                  type="number"
                  min={0}
                  value={urutan}
                  onChange={(e) => setUrutan(e.target.value)}
                  placeholder="Auto"
                  className="w-full rounded-xl border border-[#DFD3C3] bg-white px-3 py-2.5 text-sm outline-none focus:border-[#D97706]"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-bold text-[#6E5A4B]">Stok Angka</span>
                <input
                  type="number"
                  min={0}
                  value={stok}
                  onChange={(e) => setStok(e.target.value)}
                  placeholder="Kosong=Bebas"
                  className="w-full rounded-xl border border-[#DFD3C3] bg-white px-3 py-2.5 text-sm outline-none focus:border-[#D97706]"
                />
              </label>
            </div>

            <label className="block sm:col-span-2">
              <span className="mb-1 block text-xs font-bold text-[#6E5A4B]">Deskripsi Singkat</span>
              <textarea
                rows={2}
                maxLength={300}
                value={deskripsi}
                onChange={(e) => setDeskripsi(e.target.value)}
                placeholder="Jelaskan rasa, isian, atau porsinya…"
                className="w-full rounded-xl border border-[#DFD3C3] bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#D97706]"
              />
            </label>
          </div>

          {/* Toggle Tersedia & Level Pedas */}
          <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-[#EAE2D6] bg-white p-3.5 text-xs">
            <label className="inline-flex cursor-pointer items-center gap-2 font-bold">
              <input
                type="checkbox"
                checked={tersedia}
                onChange={(e) => setTersedia(e.target.checked)}
                className="h-4 w-4 accent-[#15803D]"
              />
              Tersedia dijual
            </label>
            <label className="inline-flex cursor-pointer items-center gap-2 font-bold">
              <input
                type="checkbox"
                checked={bisaPedas}
                onChange={(e) => setBisaPedas(e.target.checked)}
                className="h-4 w-4 accent-[#C2410C]"
              />
              Aktifkan Pilihan Level Pedas
            </label>
            {bisaPedas && (
              <label className="inline-flex items-center gap-1.5 font-semibold text-[#6E5A4B]">
                Maks Level:
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={maksPedas}
                  onChange={(e) => setMaksPedas(e.target.value)}
                  className="w-14 rounded-lg border border-[#DFD3C3] px-2 py-1 text-center font-bold text-[#2A1810]"
                />
              </label>
            )}
          </div>

          {/* Upload Foto di Form */}
          <div className="rounded-2xl border border-dashed border-[#D97706]/60 bg-white p-3.5">
            <div className="flex items-center justify-between gap-3">
              <div className="text-xs">
                <p className="font-bold text-[#2A1810]">Foto Menu (opsional)</p>
                <p className="text-[#6E5A4B]">Otomatis dikompres ringan sebelum masuk Neon.</p>
              </div>
              <button
                type="button"
                onClick={() => formPhotoInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#FAF7F2] px-3 py-2 text-xs font-bold text-[#2A1810] ring-1 ring-[#DFD3C3] hover:bg-[#EFE6D8]"
              >
                <Camera className="h-3.5 w-3.5" /> Pilih Foto
              </button>
              <input
                ref={formPhotoInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  handleFormPhoto(f);
                }}
              />
            </div>
            {stagedPreview && (
              <img
                src={stagedPreview}
                alt="Preview"
                className="mt-3 h-36 w-full rounded-xl object-cover"
              />
            )}
          </div>

          {/* Builder Varian & Topping Berbayar */}
          <div className="space-y-3 rounded-2xl border border-[#EAE2D6] bg-white p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-bold text-[#2A1810]">Varian & Topping (+Rp)</p>
                <p className="text-[11px] text-[#6E5A4B]">
                  Opsional — misal Ukuran (Biasa/Jumbo) atau Tambahan Topping (Keju +Rp2.000).
                </p>
              </div>
              <button
                type="button"
                onClick={addOptionGroup}
                className="inline-flex items-center gap-1 rounded-xl bg-[#2A1810] px-3 py-1.5 text-xs font-bold text-white"
              >
                <Plus className="h-3.5 w-3.5" /> Grup Opsi
              </button>
            </div>

            {opsi.map((g, gi) => (
              <div key={gi} className="space-y-2 rounded-xl border border-[#EAE2D6] bg-[#FAF7F2] p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={g.nama}
                    onChange={(e) =>
                      setOpsi((prev) =>
                        prev.map((x, idx) => (idx === gi ? { ...x, nama: e.target.value } : x)),
                      )
                    }
                    placeholder="Nama grup (mis. Topping / Ukuran)"
                    className="flex-1 rounded-lg border border-[#DFD3C3] bg-white px-2.5 py-1.5 text-xs font-bold outline-none"
                  />
                  <select
                    value={g.tipe}
                    onChange={(e) =>
                      setOpsi((prev) =>
                        prev.map((x, idx) =>
                          idx === gi
                            ? { ...x, tipe: e.target.value === "multi" ? "multi" : "single" }
                            : x,
                        ),
                      )
                    }
                    className="rounded-lg border border-[#DFD3C3] bg-white px-2 py-1.5 text-xs font-semibold"
                  >
                    <option value="single">Pilih 1</option>
                    <option value="multi">Pilih Banyak</option>
                  </select>
                  {g.tipe === "single" && (
                    <label className="inline-flex items-center gap-1 text-[11px] font-bold">
                      <input
                        type="checkbox"
                        checked={g.wajib}
                        onChange={(e) =>
                          setOpsi((prev) =>
                            prev.map((x, idx) =>
                              idx === gi ? { ...x, wajib: e.target.checked } : x,
                            ),
                          )
                        }
                      />
                      Wajib
                    </label>
                  )}
                  <button
                    type="button"
                    onClick={() => setOpsi((prev) => prev.filter((_, idx) => idx !== gi))}
                    className="rounded-lg p-1 text-red-600 hover:bg-red-100"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="space-y-1.5">
                  {g.pilihan.map((ch, ci) => (
                    <div key={ci} className="flex items-center gap-2">
                      <input
                        type="text"
                        value={ch.nama}
                        onChange={(e) =>
                          setOpsi((prev) =>
                            prev.map((x, idx) =>
                              idx === gi
                                ? {
                                    ...x,
                                    pilihan: x.pilihan.map((p, pIdx) =>
                                      pIdx === ci ? { ...p, nama: e.target.value } : p,
                                    ),
                                  }
                                : x,
                            ),
                          )
                        }
                        placeholder="Nama pilihan (mis. Ekstra Keju)"
                        className="flex-1 rounded-lg border border-[#DFD3C3] bg-white px-2.5 py-1.5 text-xs outline-none"
                      />
                      <input
                        type="number"
                        min={0}
                        step={500}
                        value={ch.harga_tambah}
                        onChange={(e) =>
                          setOpsi((prev) =>
                            prev.map((x, idx) =>
                              idx === gi
                                ? {
                                    ...x,
                                    pilihan: x.pilihan.map((p, pIdx) =>
                                      pIdx === ci
                                        ? { ...p, harga_tambah: Number(e.target.value) || 0 }
                                        : p,
                                    ),
                                  }
                                : x,
                            ),
                          )
                        }
                        placeholder="+Rp"
                        className="w-24 rounded-lg border border-[#DFD3C3] bg-white px-2.5 py-1.5 text-xs outline-none"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setOpsi((prev) =>
                            prev.map((x, idx) =>
                              idx === gi
                                ? { ...x, pilihan: x.pilihan.filter((_, pIdx) => pIdx !== ci) }
                                : x,
                            ),
                          )
                        }
                        className="rounded-lg p-1 text-[#8A7460] hover:text-red-600"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() =>
                      setOpsi((prev) =>
                        prev.map((x, idx) =>
                          idx === gi
                            ? {
                                ...x,
                                pilihan: [
                                  ...x.pilihan,
                                  {
                                    id: `c-${gi}-${Date.now().toString(36)}`,
                                    nama: "",
                                    harga_tambah: 0,
                                  },
                                ],
                              }
                            : x,
                        ),
                      )
                    }
                    className="text-[11px] font-bold text-[#C2410C] hover:underline"
                  >
                    + Tambah pilihan
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="flex gap-2 pt-1">
            <button
              type="submit"
              disabled={saving}
              className="flex flex-1 items-center justify-center gap-2 rounded-2xl bg-[#15803D] py-3 text-sm font-extrabold text-white hover:bg-[#166534] disabled:opacity-50"
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              Simpan Menu
            </button>
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="rounded-2xl border border-[#DFD3C3] bg-white px-5 py-3 text-sm font-bold text-[#6E5A4B]"
            >
              Batal
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal Ganti Nama Kategori */}
      <Modal
        open={!!renameFrom}
        onClose={() => setRenameFrom(null)}
        title="Ubah Nama Kategori"
        subtitle={renameFrom ? `Ubah semua menu di kategori "${renameFrom}"` : ""}
        maxWidthClass="max-w-sm"
      >
        <form onSubmit={handleRenameCategory} className="space-y-3 p-5">
          <input
            type="text"
            required
            value={renameTo}
            onChange={(e) => setRenameTo(e.target.value)}
            placeholder="Nama kategori baru…"
            className="w-full rounded-xl border border-[#DFD3C3] bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#D97706]"
          />
          <button
            type="submit"
            className="w-full rounded-xl bg-[#2A1810] py-2.5 text-xs font-bold text-white"
          >
            Simpan Nama Baru
          </button>
        </form>
      </Modal>
    </div>
  );
}
