import type {
  DeliveryZone,
  MenuItem,
  MenuOptionChoice,
  MenuOptionGroup,
  OrderItemSnapshot,
  OrderRecord,
  SelectedOptionSnapshot,
  StoreSettings,
  Voucher,
} from "../../shared/types";
import { getSql } from "./db";
import { mergeStoreSettings } from "./store";

export async function loadStoreSettings(env: Env): Promise<StoreSettings> {
  const sql = getSql(env);
  const rows = await sql`SELECT value FROM settings WHERE key = 'store_config' LIMIT 1`;
  return mergeStoreSettings(rows[0]?.value);
}

export async function loadMenusWithOptions(env: Env): Promise<MenuItem[]> {
  const sql = getSql(env);
  const [menuRows, opsiRows] = await Promise.all([
    sql`
      SELECT id, nama, harga, harga_coret, kategori, deskripsi, urutan,
             tersedia, bisa_pedas, maks_level_pedas, stok, media_id
      FROM menu
      ORDER BY urutan ASC, id ASC
    `,
    sql`
      SELECT id, menu_id, nama, tipe, wajib, urutan, pilihan
      FROM menu_opsi
      ORDER BY urutan ASC, id ASC
    `,
  ]);

  const opsiByMenu = new Map<number, MenuOptionGroup[]>();
  for (const r of opsiRows) {
    const mid = Number(r.menu_id);
    const list = opsiByMenu.get(mid) || [];
    const rawChoices = Array.isArray(r.pilihan) ? r.pilihan : [];
    const pilihan: MenuOptionChoice[] = rawChoices.map((p: Record<string, unknown>) => ({
      id: String(p.id || ""),
      nama: String(p.nama || ""),
      harga_tambah: Number(p.harga_tambah || 0),
    }));
    list.push({
      id: Number(r.id),
      menu_id: mid,
      nama: String(r.nama),
      tipe: r.tipe === "multi" ? "multi" : "single",
      wajib: Boolean(r.wajib),
      urutan: Number(r.urutan || 0),
      pilihan,
    });
    opsiByMenu.set(mid, list);
  }

  return menuRows.map((r) => ({
    id: Number(r.id),
    nama: String(r.nama),
    harga: Number(r.harga),
    harga_coret: r.harga_coret != null ? Number(r.harga_coret) : null,
    kategori: String(r.kategori || "makanan"),
    deskripsi: r.deskripsi != null ? String(r.deskripsi) : null,
    urutan: Number(r.urutan || 0),
    tersedia: Boolean(r.tersedia),
    bisa_pedas: Boolean(r.bisa_pedas),
    maks_level_pedas: Number(r.maks_level_pedas || 5),
    stok: r.stok != null ? Number(r.stok) : null,
    media_id: r.media_id ? String(r.media_id) : null,
    opsi: opsiByMenu.get(Number(r.id)) || [],
  }));
}

export async function loadDeliveryZones(env: Env, activeOnly = true): Promise<DeliveryZone[]> {
  const sql = getSql(env);
  const rows = activeOnly
    ? await sql`
        SELECT id, nama, deskripsi, tarif, perlu_konfirmasi, urutan, aktif
        FROM zona_ongkir
        WHERE aktif = true
        ORDER BY urutan ASC, id ASC
      `
    : await sql`
        SELECT id, nama, deskripsi, tarif, perlu_konfirmasi, urutan, aktif
        FROM zona_ongkir
        ORDER BY urutan ASC, id ASC
      `;

  return rows.map((r) => ({
    id: Number(r.id),
    nama: String(r.nama),
    deskripsi: r.deskripsi != null ? String(r.deskripsi) : null,
    tarif: Number(r.tarif || 0),
    perlu_konfirmasi: Boolean(r.perlu_konfirmasi),
    urutan: Number(r.urutan || 0),
    aktif: Boolean(r.aktif),
  }));
}

export function computeVoucherDiscount(
  v: Voucher,
  subtotal: number,
  now = new Date(),
): { valid: boolean; reason?: string; discount: number } {
  if (!v.aktif) return { valid: false, reason: "Voucher sudah tidak aktif.", discount: 0 };
  if (v.berlaku_sampai && new Date(v.berlaku_sampai).getTime() < now.getTime()) {
    return { valid: false, reason: "Masa berlaku voucher sudah habis.", discount: 0 };
  }
  if (v.kuota != null && v.terpakai >= v.kuota) {
    return { valid: false, reason: "Kuota voucher sudah habis.", discount: 0 };
  }
  if (subtotal < v.min_belanja) {
    return {
      valid: false,
      reason: `Minimal belanja Rp${v.min_belanja.toLocaleString("id-ID")} untuk pakai voucher ini.`,
      discount: 0,
    };
  }

  let disc =
    v.tipe === "percent"
      ? Math.floor((subtotal * v.nilai) / 100)
      : v.nilai;

  if (v.maks_potongan != null) {
    disc = Math.min(disc, v.maks_potongan);
  }
  disc = Math.max(0, Math.min(disc, subtotal));
  return { valid: true, discount: disc };
}

export async function hydrateOrders(
  env: Env,
  orderRows: Record<string, unknown>[],
  includeToken = false,
): Promise<OrderRecord[]> {
  if (orderRows.length === 0) return [];
  const ids = orderRows.map((r) => String(r.id));
  const sql = getSql(env);
  const itemRows = await sql`
    SELECT id, pesanan_id, menu_id, nama_snapshot, harga_satuan, qty,
           level_pedas, opsi_terpilih, catatan_item, subtotal
    FROM pesanan_item
    WHERE pesanan_id = ANY(${ids}::uuid[])
    ORDER BY id ASC
  `;

  const itemsByOrder = new Map<string, OrderItemSnapshot[]>();
  for (const r of itemRows) {
    const oid = String(r.pesanan_id);
    const list = itemsByOrder.get(oid) || [];
    const rawOpsi = Array.isArray(r.opsi_terpilih) ? r.opsi_terpilih : [];
    const opsi_terpilih: SelectedOptionSnapshot[] = rawOpsi.map((o: Record<string, unknown>) => ({
      grup: String(o.grup || ""),
      pilihan: String(o.pilihan || ""),
      harga_tambah: Number(o.harga_tambah || 0),
    }));
    list.push({
      id: Number(r.id),
      menu_id: r.menu_id != null ? Number(r.menu_id) : null,
      nama_snapshot: String(r.nama_snapshot),
      harga_satuan: Number(r.harga_satuan),
      qty: Number(r.qty),
      level_pedas: Number(r.level_pedas || 0),
      opsi_terpilih,
      catatan_item: r.catatan_item != null ? String(r.catatan_item) : null,
      subtotal: Number(r.subtotal),
    });
    itemsByOrder.set(oid, list);
  }

  return orderRows.map((r) => {
    const rec: OrderRecord = {
      id: String(r.id),
      kode: String(r.kode),
      nama: String(r.nama),
      wa: String(r.wa),
      metode_ambil: r.metode_ambil as OrderRecord["metode_ambil"],
      nomor_meja: r.nomor_meja != null ? String(r.nomor_meja) : null,
      alamat: r.alamat != null ? String(r.alamat) : null,
      zona_ongkir_id: r.zona_ongkir_id != null ? Number(r.zona_ongkir_id) : null,
      zona_ongkir_nama: r.zona_ongkir_nama != null ? String(r.zona_ongkir_nama) : null,
      ongkir_perlu_konfirmasi: Boolean(r.ongkir_perlu_konfirmasi),
      ongkir: Number(r.ongkir || 0),
      metode_bayar: r.metode_bayar as OrderRecord["metode_bayar"],
      status_bayar: r.status_bayar as OrderRecord["status_bayar"],
      bukti_bayar_media_id: r.bukti_bayar_media_id ? String(r.bukti_bayar_media_id) : null,
      kapan: r.kapan as OrderRecord["kapan"],
      waktu_teks: r.waktu_teks != null ? String(r.waktu_teks) : null,
      voucher_kode: r.voucher_kode != null ? String(r.voucher_kode) : null,
      subtotal: Number(r.subtotal || 0),
      diskon: Number(r.diskon || 0),
      total: Number(r.total || 0),
      catatan: r.catatan != null ? String(r.catatan) : null,
      status: r.status as OrderRecord["status"],
      alasan_batal: r.alasan_batal != null ? String(r.alasan_batal) : null,
      created_at: String(r.created_at),
      updated_at: String(r.updated_at),
      items: itemsByOrder.get(String(r.id)) || [],
    };
    if (includeToken && r.tracking_token) {
      rec.tracking_token = String(r.tracking_token);
    }
    return rec;
  });
}
