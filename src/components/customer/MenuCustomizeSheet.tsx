import { useEffect, useMemo, useState } from "react";
import { Flame, Minus, Plus, UtensilsCrossed } from "lucide-react";
import {
  formatRupiah,
  mediaUrl,
  type MenuItem,
  type SelectedOptionSnapshot,
} from "../../../shared/types";
import { buildCartLineKey, type CartLine } from "../../lib/storage";
import { Modal } from "../ui/Modal";

interface Props {
  menu: MenuItem | null;
  onClose: () => void;
  onAdd: (line: CartLine) => void;
  canOrder: boolean;
}

export function MenuCustomizeSheet({ menu, onClose, onAdd, canOrder }: Props) {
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
    // Auto-pilih opsi pertama untuk grup wajib bertipe single agar cepat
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
    if (!menu) return 0;
    let sum = 0;
    for (const g of menu.opsi) {
      const picked = selectedMap[g.id] || [];
      for (const cid of picked) {
        const ch = g.pilihan.find((p) => p.id === cid);
        if (ch) sum += ch.harga_tambah;
      }
    }
    return sum;
  }, [menu, selectedMap]);

  if (!menu) return null;

  const soldOut = !menu.tersedia || (menu.stok != null && menu.stok <= 0);
  const maxQty = menu.stok != null ? Math.min(50, Math.max(1, menu.stok)) : 50;
  const unitPrice = menu.harga + extraTotal;
  const imgSrc = mediaUrl(menu.media_id);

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

  return (
    <Modal open={!!menu} onClose={onClose} title={menu.nama} subtitle={menu.deskripsi || undefined}>
      <div className="space-y-5 p-5">
        {/* Foto + Ringkasan Harga */}
        <div className="flex items-center gap-4 rounded-2xl border border-[#EAE2D6] bg-white p-3">
          <div className="relative h-20 w-24 shrink-0 overflow-hidden rounded-xl bg-[#F3ECE0]">
            {imgSrc ? (
              <img src={imgSrc} alt={menu.nama} className="h-full w-full object-cover" />
            ) : (
              <div className="flex h-full w-full items-center justify-center text-[#B8A593]">
                <UtensilsCrossed className="h-7 w-7" />
              </div>
            )}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-baseline gap-2">
              <span className="font-display text-xl font-bold text-[#15803D]">
                {formatRupiah(menu.harga)}
              </span>
              {menu.harga_coret && menu.harga_coret > menu.harga && (
                <span className="text-sm text-[#8A7460] line-through">
                  {formatRupiah(menu.harga_coret)}
                </span>
              )}
            </div>
            {menu.stok != null && (
              <p
                className={`mt-1 text-xs font-semibold ${
                  menu.stok <= 5 ? "text-[#C2410C]" : "text-[#6E5A4B]"
                }`}
              >
                {menu.stok <= 0 ? "Stok habis" : `Sisa stok: ${menu.stok} porsi`}
              </p>
            )}
          </div>
        </div>

        {/* Pilihan Level Pedas (hanya untuk menu bisa_pedas) */}
        {menu.bisa_pedas && (
          <div className="rounded-2xl border border-[#EAE2D6] bg-white p-4">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Flame className="h-4 w-4 text-[#C2410C]" />
                <span className="text-sm font-bold">Level Pedas</span>
              </div>
              <span className="rounded-full bg-[#FEF3C7] px-2.5 py-0.5 text-xs font-bold text-[#92400E]">
                {levelPedas === 0 ? "Tidak Pedas" : `Level ${levelPedas}`}
              </span>
            </div>
            <div className="grid grid-cols-6 gap-1.5">
              {Array.from({ length: menu.maks_level_pedas + 1 }, (_, lv) => {
                const active = levelPedas === lv;
                return (
                  <button
                    key={lv}
                    type="button"
                    onClick={() => setLevelPedas(lv)}
                    className={`rounded-xl border py-2 text-xs font-bold transition ${
                      active
                        ? "border-[#C2410C] bg-[#C2410C] text-white shadow-sm"
                        : "border-[#E5D9C5] bg-[#FAF7F2] text-[#2A1810] hover:border-[#D97706]"
                    }`}
                  >
                    {lv === 0 ? "0" : `Lv ${lv}`}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Grup Varian & Topping */}
        {menu.opsi.map((g) => {
          const picked = selectedMap[g.id] || [];
          return (
            <div key={g.id} className="rounded-2xl border border-[#EAE2D6] bg-white p-4">
              <div className="mb-2.5 flex items-center justify-between gap-2">
                <span className="text-sm font-bold text-[#2A1810]">{g.nama}</span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                    g.wajib
                      ? "bg-[#FEE2E2] text-[#991B1B]"
                      : "bg-[#F3ECE0] text-[#6E5A4B]"
                  }`}
                >
                  {g.wajib ? "Wajib · Pilih 1" : g.tipe === "multi" ? "Opsional · Bisa banyak" : "Opsional"}
                </span>
              </div>
              <div className="space-y-1.5">
                {g.pilihan.map((ch) => {
                  const isSelected = picked.includes(ch.id);
                  return (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={() => toggleChoice(g.id, ch.id, g.tipe)}
                      className={`flex w-full items-center justify-between rounded-xl border px-3.5 py-2.5 text-left text-sm transition ${
                        isSelected
                          ? "border-[#15803D] bg-[#F0FDF4] font-semibold text-[#166534]"
                          : "border-[#EAE2D6] bg-[#FAF7F2]/60 text-[#2A1810] hover:border-[#D97706]/60"
                      }`}
                    >
                      <span>{ch.nama}</span>
                      <span className="text-xs font-bold">
                        {ch.harga_tambah > 0 ? `+${formatRupiah(ch.harga_tambah)}` : "Gratis"}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}

        {/* Catatan khusus item */}
        <label className="block">
          <span className="mb-1.5 block text-xs font-bold text-[#6E5A4B]">
            Catatan menu ini (opsional)
          </span>
          <input
            type="text"
            value={catatan}
            onChange={(e) => setCatatan(e.target.value)}
            maxLength={150}
            placeholder="Misal: tanpa daun bawang, kuah dipisah, es sedikit…"
            className="w-full rounded-xl border border-[#DFD3C3] bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#D97706] focus:ring-2 focus:ring-[#D97706]/20"
          />
        </label>

        {errorMsg && (
          <p className="rounded-xl bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
            {errorMsg}
          </p>
        )}
      </div>

      {/* Footer sticky */}
      <div className="sticky bottom-0 flex items-center gap-3 border-t border-[#EAE2D6] bg-white px-5 py-4">
        <div className="flex items-center gap-2 rounded-xl border border-[#DFD3C3] bg-[#FAF7F2] p-1">
          <button
            type="button"
            disabled={qty <= 1}
            onClick={() => setQty((q) => Math.max(1, q - 1))}
            className="flex h-9 w-9 items-center justify-center rounded-lg bg-white text-[#2A1810] shadow-xs disabled:opacity-40"
            aria-label="Kurangi jumlah"
          >
            <Minus className="h-4 w-4" />
          </button>
          <span className="min-w-[28px] text-center text-sm font-extrabold">{qty}</span>
          <button
            type="button"
            disabled={qty >= maxQty}
            onClick={() => setQty((q) => Math.min(maxQty, q + 1))}
            className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#2A1810] text-white shadow-xs disabled:opacity-40"
            aria-label="Tambah jumlah"
          >
            <Plus className="h-4 w-4" />
          </button>
        </div>

        <button
          type="button"
          disabled={soldOut || !canOrder}
          onClick={handleConfirm}
          className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#C2410C] px-4 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-[#9A3412] disabled:cursor-not-allowed disabled:bg-stone-300 disabled:text-stone-600"
        >
          {soldOut
            ? "Stok Habis"
            : !canOrder
              ? "Warung Sedang Tutup"
              : `Tambah · ${formatRupiah(unitPrice * qty)}`}
        </button>
      </div>
    </Modal>
  );
}
