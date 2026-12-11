import { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  CupSoda,
  Flame,
  MessageSquareText,
  Minus,
  Plus,
  ShoppingBag,
  Sparkles,
  UtensilsCrossed,
} from "lucide-react";
import {
  formatCategoryLabel,
  formatRupiah,
  mediaUrl,
  type MenuItem,
  type SelectedOptionSnapshot,
} from "../../../shared/types";
import { buildCartLineKey, type CartLine } from "../../lib/storage";
import { TmSheet } from "../ui/TmSheet";

interface Props {
  menu: MenuItem | null;
  onClose: () => void;
  onAdd: (line: CartLine) => void;
  canOrder: boolean;
}

const SPICE_META: Array<{ label: string; activeBg: string }> = [
  { label: "Tidak Pedas", activeBg: "from-[#15803D] to-[#16A34A] border-emerald-400/50" },
  { label: "Ringan", activeBg: "from-[#D97706] to-[#F59E0B] border-amber-300/60" },
  { label: "Sedang", activeBg: "from-[#EA580C] to-[#F97316] border-orange-300/60" },
  { label: "Pedas", activeBg: "from-[#C2410C] to-[#EA580C] border-orange-400/60" },
  { label: "Nampol", activeBg: "from-[#B91C1C] to-[#DC2626] border-red-400/60" },
  { label: "Extreme", activeBg: "from-[#991B1B] to-[#DC2626] border-red-300/70" },
];

const FOOD_NOTE_PRESETS = ["Sambal dipisah", "Tanpa daun bawang", "Kuah dipisah", "Jangan terlalu asin"];
const DRINK_NOTE_PRESETS = ["Es sedikit", "Tanpa es", "Manis sedang", "Kurangi gula"];

export function MenuCustomizeSheet({ menu, onClose, onAdd, canOrder }: Props) {
  const lastMenuRef = useRef<MenuItem | null>(menu);
  if (menu) lastMenuRef.current = menu;
  const activeMenu = menu || lastMenuRef.current;

  const [qty, setQty] = useState(1);
  const [levelPedas, setLevelPedas] = useState(0);
  const [selectedMap, setSelectedMap] = useState<Record<number, string[]>>({});
  const [catatan, setCatatan] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    if (!menu) return;
    setQty(1);
    setLevelPedas(menu.bisa_pedas ? 1 : 0);
    setCatatan("");
    setErrorMsg("");
    const initial: Record<number, string[]> = {};
    for (const g of menu.opsi) {
      if (g.wajib && g.tipe === "single" && g.pilihan.length > 0) {
        initial[g.id] = [g.pilihan[0].id];
      } else {
        initial[g.id] = [];
      }
    }
    setSelectedMap(initial);
  }, [menu]);

  const extraTotal = useMemo(() => {
    if (!activeMenu) return 0;
    let sum = 0;
    for (const g of activeMenu.opsi) {
      const picked = selectedMap[g.id] || [];
      for (const cid of picked) {
        const ch = g.pilihan.find((p) => p.id === cid);
        if (ch) sum += ch.harga_tambah;
      }
    }
    return sum;
  }, [activeMenu, selectedMap]);

  if (!activeMenu) return null;

  const soldOut = !activeMenu.tersedia || (activeMenu.stok != null && activeMenu.stok <= 0);
  const maxQty = activeMenu.stok != null ? Math.min(50, Math.max(1, activeMenu.stok)) : 50;
  const unitPrice = activeMenu.harga + extraTotal;
  const imgSrc = mediaUrl(activeMenu.media_id);
  const hasPromo = activeMenu.harga_coret != null && activeMenu.harga_coret > activeMenu.harga;
  const isDrink = (activeMenu.kategori || "").toLowerCase().includes("minum");
  const notePresets = isDrink ? DRINK_NOTE_PRESETS : FOOD_NOTE_PRESETS;
  const spiceInfo = SPICE_META[Math.min(levelPedas, SPICE_META.length - 1)] || SPICE_META[0];

  function toggleChoice(groupId: number, choiceId: string, tipe: "single" | "multi") {
    setErrorMsg("");
    setSelectedMap((prev) => {
      const cur = prev[groupId] || [];
      if (tipe === "single") {
        return { ...prev, [groupId]: [choiceId] };
      }
      const exists = cur.includes(choiceId);
      return {
        ...prev,
        [groupId]: exists ? cur.filter((x) => x !== choiceId) : [...cur, choiceId],
      };
    });
  }

  function appendNotePreset(text: string) {
    setCatatan((prev) => {
      const trimmed = prev.trim();
      if (!trimmed) return text;
      if (trimmed.toLowerCase().includes(text.toLowerCase())) return prev;
      return `${trimmed}, ${text}`.slice(0, 150);
    });
  }

  function handleConfirm() {
    if (!menu) return;
    for (const g of menu.opsi) {
      const picked = selectedMap[g.id] || [];
      if (g.wajib && picked.length === 0) {
        setErrorMsg(`Pilih "${g.nama}" terlebih dahulu ya.`);
        return;
      }
    }

    const selected_options = menu.opsi
      .map((g) => ({ group_id: g.id, choice_ids: selectedMap[g.id] || [] }))
      .filter((x) => x.choice_ids.length > 0);

    const opsi_labels: SelectedOptionSnapshot[] = [];
    for (const g of menu.opsi) {
      const picked = selectedMap[g.id] || [];
      for (const cid of picked) {
        const ch = g.pilihan.find((p) => p.id === cid);
        if (ch) {
          opsi_labels.push({
            grup: g.nama,
            pilihan: ch.nama,
            harga_tambah: ch.harga_tambah,
          });
        }
      }
    }

    const lvl = menu.bisa_pedas ? levelPedas : 0;
    const key = buildCartLineKey(menu.id, lvl, selected_options, catatan);
    onAdd({
      key,
      menu_id: menu.id,
      nama: menu.nama,
      media_id: menu.media_id,
      harga_dasar: menu.harga,
      harga_satuan: unitPrice,
      qty,
      level_pedas: lvl,
      selected_options,
      opsi_labels,
      catatan_item: catatan.trim(),
    });
    onClose();
  }

  const footer = (
    <div className="flex items-center gap-3">
      <div className="flex items-center gap-1.5 rounded-2xl border border-white/14 bg-white/[0.06] p-1">
        <button
          type="button"
          disabled={qty <= 1}
          onClick={() => setQty((q) => Math.max(1, q - 1))}
          className="tm-press flex h-10 w-10 items-center justify-center rounded-xl bg-white/10 text-[#FFF8EE] hover:bg-white/20 disabled:opacity-35"
          aria-label="Kurangi jumlah"
        >
          <Minus className="h-4 w-4" />
        </button>
        <span
          key={qty}
          className="tm-pop-bump tabular min-w-[28px] text-center text-base font-black text-[#FFF8EE]"
        >
          {qty}
        </span>
        <button
          type="button"
          disabled={qty >= maxQty}
          onClick={() => setQty((q) => Math.min(maxQty, q + 1))}
          className="tm-press flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-[#FBBF24] to-[#D97706] text-[#2A1810] shadow-xs disabled:opacity-35"
          aria-label="Tambah jumlah"
        >
          <Plus className="h-4 w-4" strokeWidth={2.7} />
        </button>
      </div>

      <button
        type="button"
        disabled={soldOut || !canOrder}
        onClick={handleConfirm}
        className="tm-press flex flex-1 items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#F59E0B] via-[#FBBF24] to-[#F59E0B] px-4 py-3.5 text-sm font-black text-[#2A1810] shadow-[0_10px_26px_rgba(245,158,11,0.35)] hover:brightness-105 disabled:cursor-not-allowed disabled:from-white/15 disabled:to-white/15 disabled:text-white/40 disabled:shadow-none"
      >
        <ShoppingBag className="h-4 w-4" strokeWidth={2.5} />
        <span className="tabular">
          {soldOut
            ? "Stok Habis"
            : !canOrder
              ? "Warung Sedang Tutup"
              : `Tambah · ${formatRupiah(unitPrice * qty)}`}
        </span>
      </button>
    </div>
  );

  return (
    <TmSheet
      open={!!menu}
      onClose={onClose}
      title={activeMenu.nama}
      size="compact"
      theme="dark"
      heroMode
      footer={footer}
    >
      {/* ===== FULL-WIDTH HERO FOTO DI ATAS ===== */}
      <div className="relative h-56 w-full overflow-hidden bg-[#2B180E] sm:h-64">
        {imgSrc ? (
          <img
            src={imgSrc}
            alt={activeMenu.nama}
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="relative flex h-full w-full flex-col items-center justify-center gap-2 bg-gradient-to-br from-[#472916] via-[#2B170D] to-[#1A0F09]">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute h-40 w-40 rounded-full bg-[#F59E0B]/22 blur-3xl"
            />
            <span className="relative flex h-16 w-16 items-center justify-center rounded-3xl border border-[#F59E0B]/30 bg-[#F59E0B]/15 text-[#FBBF24] shadow-inner">
              {isDrink ? <CupSoda className="h-8 w-8" /> : <UtensilsCrossed className="h-8 w-8" />}
            </span>
            <span className="relative text-[11px] font-extrabold uppercase tracking-[0.18em] text-[#FDE68A]/70">
              {formatCategoryLabel(activeMenu.kategori)}
            </span>
          </div>
        )}

        {/* Gradasi bawah menyatu mulus ke bodi sheet gelap */}
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#1A0F09] via-[#1A0F09]/45 to-black/25" />

        {/* Floating Badges Kiri Atas */}
        <div className="absolute left-4 top-9 flex flex-wrap gap-1.5">
          <span className="rounded-full border border-white/20 bg-black/50 px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider text-[#FDE68A] backdrop-blur-md">
            {formatCategoryLabel(activeMenu.kategori)}
          </span>
          {hasPromo && (
            <span className="inline-flex items-center gap-1 rounded-full bg-[#EA580C] px-2.5 py-1 text-[10px] font-extrabold text-white shadow-sm">
              <Sparkles className="h-3 w-3" /> Promo
            </span>
          )}
          {activeMenu.stok != null && activeMenu.stok > 0 && activeMenu.stok <= 10 && (
            <span className="rounded-full border border-amber-300/35 bg-amber-500/25 px-2.5 py-1 text-[10px] font-extrabold text-amber-100 backdrop-blur-md">
              Sisa {activeMenu.stok}
            </span>
          )}
        </div>

        {/* Judul & Harga Menempel Halus di Bawah Foto Full-Width */}
        <div className="absolute inset-x-0 bottom-0 px-5 pb-4">
          <h2 className="font-display text-2xl font-bold leading-tight text-[#FFF8EE] drop-shadow-[0_3px_14px_rgba(0,0,0,0.75)] sm:text-[28px]">
            {activeMenu.nama}
          </h2>
          <div className="mt-1.5 flex flex-wrap items-baseline gap-2.5">
            <span className="tabular font-display text-xl font-bold text-[#FBBF24]">
              {formatRupiah(activeMenu.harga)}
            </span>
            {hasPromo && (
              <span className="tabular text-sm text-[#E7D8C9]/50 line-through">
                {formatRupiah(activeMenu.harga_coret!)}
              </span>
            )}
            {extraTotal > 0 && (
              <span className="tabular rounded-full bg-[#F59E0B]/20 px-2 py-0.5 text-[11px] font-extrabold text-[#FDE68A]">
                +{formatRupiah(extraTotal)} opsi
              </span>
            )}
          </div>
        </div>
      </div>

      {/* ===== KONTEN KUSTOMISASI SMOKED ESPRESSO ===== */}
      <div className="space-y-4 px-5 pb-6 pt-2">
        {activeMenu.deskripsi && (
          <p className="text-xs leading-relaxed text-[#E7D8C9]/80 sm:text-sm">
            {activeMenu.deskripsi}
          </p>
        )}

        {/* Pilihan Level Pedas dengan Heat Meter */}
        {activeMenu.bisa_pedas && (
          <div className="rounded-2xl border border-white/12 bg-white/[0.05] p-4">
            <div className="mb-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#EA580C]/25 text-[#FB923C]">
                  <Flame className="h-4 w-4" />
                </span>
                <div>
                  <span className="block text-sm font-bold text-[#FFF8EE]">Level Pedas</span>
                  <span className="block text-[11px] text-[#E7D8C9]/65">
                    Pilih tingkat pedas favoritmu
                  </span>
                </div>
              </div>
              <span
                key={levelPedas}
                className={`tm-pop-bump rounded-full border bg-gradient-to-r px-3 py-1 text-[11px] font-black text-white shadow-xs ${spiceInfo.activeBg}`}
              >
                {levelPedas === 0 ? "Tidak Pedas" : `Lv ${levelPedas} · ${spiceInfo.label}`}
              </span>
            </div>

            <div className="grid grid-cols-6 gap-1.5">
              {Array.from({ length: activeMenu.maks_level_pedas + 1 }, (_, lv) => {
                const active = levelPedas === lv;
                const meta = SPICE_META[Math.min(lv, SPICE_META.length - 1)] || SPICE_META[0];
                return (
                  <button
                    key={lv}
                    type="button"
                    onClick={() => setLevelPedas(lv)}
                    className={`tm-press flex flex-col items-center justify-center gap-0.5 rounded-xl border py-2.5 text-xs font-extrabold ${
                      active
                        ? `bg-gradient-to-b text-white shadow-md ${meta.activeBg}`
                        : "border-white/12 bg-white/[0.04] text-[#E7D8C9]/80 hover:border-[#F59E0B]/50 hover:bg-white/[0.08]"
                    }`}
                  >
                    <span>{lv === 0 ? "0" : `Lv ${lv}`}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Grup Varian & Topping */}
        {activeMenu.opsi.map((g) => {
          const picked = selectedMap[g.id] || [];
          return (
            <div
              key={g.id}
              className="rounded-2xl border border-white/12 bg-white/[0.05] p-4"
            >
              <div className="mb-3 flex items-center justify-between gap-2">
                <span className="text-sm font-bold text-[#FFF8EE]">{g.nama}</span>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[10.5px] font-extrabold ${
                    g.wajib
                      ? "bg-red-500/20 text-red-200 ring-1 ring-red-400/35"
                      : "bg-white/10 text-[#FDE68A]/85"
                  }`}
                >
                  {g.wajib
                    ? "Wajib · Pilih 1"
                    : g.tipe === "multi"
                      ? "Opsional · Bisa banyak"
                      : "Opsional"}
                </span>
              </div>
              <div className="space-y-2">
                {g.pilihan.map((ch) => {
                  const isSelected = picked.includes(ch.id);
                  return (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={() => toggleChoice(g.id, ch.id, g.tipe)}
                      className={`tm-press flex w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left text-sm ${
                        isSelected
                          ? "border-[#F59E0B] bg-[#F59E0B]/16 font-bold text-[#FFF8EE] shadow-xs"
                          : "border-white/10 bg-white/[0.03] text-[#E7D8C9] hover:border-white/25 hover:bg-white/[0.07]"
                      }`}
                    >
                      <span className="flex items-center gap-2.5">
                        <span
                          className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition ${
                            isSelected
                              ? "border-[#FBBF24] bg-[#FBBF24] text-[#2A1810]"
                              : "border-white/25 bg-transparent"
                          }`}
                        >
                          {isSelected && <Check className="h-3 w-3" strokeWidth={3} />}
                        </span>
                        <span>{ch.nama}</span>
                      </span>
                      <span
                        className={`tabular text-xs font-extrabold ${
                          isSelected ? "text-[#FBBF24]" : "text-[#E7D8C9]/70"
                        }`}
                      >
                        {ch.harga_tambah > 0 ? `+${formatRupiah(ch.harga_tambah)}` : "Gratis"}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}

        {/* Catatan khusus + Chip Cepat */}
        <div className="rounded-2xl border border-white/12 bg-white/[0.05] p-4">
          <label className="block">
            <span className="mb-2 flex items-center gap-1.5 text-xs font-bold text-[#FDE68A]">
              <MessageSquareText className="h-3.5 w-3.5" /> Catatan untuk dapur (opsional)
            </span>
            <input
              type="text"
              value={catatan}
              onChange={(e) => setCatatan(e.target.value)}
              maxLength={150}
              placeholder={
                isDrink
                  ? "Misal: es sedikit, manis sedang…"
                  : "Misal: tanpa daun bawang, kuah dipisah…"
              }
              className="w-full rounded-xl border border-white/14 bg-black/30 px-3.5 py-2.5 text-sm text-[#FFF8EE] placeholder:text-[#E7D8C9]/45 outline-none transition focus:border-[#F59E0B] focus:bg-black/45 focus:ring-2 focus:ring-[#F59E0B]/25"
            />
          </label>
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {notePresets.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => appendNotePreset(preset)}
                className="tm-press rounded-full border border-white/12 bg-white/[0.06] px-2.5 py-1 text-[11px] font-semibold text-[#E7D8C9]/85 hover:border-[#F59E0B]/60 hover:bg-[#F59E0B]/15 hover:text-[#FDE68A]"
              >
                + {preset}
              </button>
            ))}
          </div>
        </div>

        {errorMsg && (
          <p className="tm-view-enter rounded-xl border border-red-400/35 bg-red-500/20 px-3.5 py-2.5 text-xs font-bold text-red-100">
            {errorMsg}
          </p>
        )}
      </div>
    </TmSheet>
  );
}
