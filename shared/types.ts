// ============================================================
// shared/types.ts — Tipe data & utilitas murni bersama
// (dipakai oleh Frontend React & Backend Cloudflare Worker)
// ============================================================

export type StaffRole = "owner" | "dapur";

export type StoreMode = "open" | "preorder_only" | "closed";

export type FulfillmentMethod = "delivery" | "pickup" | "dine_in";

export type PaymentMethod = "qris" | "tunai";

export type PaymentStatus = "belum_bayar" | "menunggu_verifikasi" | "lunas";

export type OrderScheduleType = "sekarang" | "terjadwal";

export type OrderStatus =
  | "menunggu"
  | "dibuat"
  | "siap"
  | "diantar"
  | "selesai"
  | "batal";

export type MediaKind = "menu" | "qris" | "cover" | "payment_proof";

export interface DayHours {
  open: string; // "HH:MM" WIB
  close: string; // "HH:MM" WIB
  closed?: boolean;
}

export type OperatingHours = Record<
  "0" | "1" | "2" | "3" | "4" | "5" | "6",
  DayHours
>;

export interface FulfillmentConfig {
  delivery: boolean;
  pickup: boolean;
  dine_in: boolean;
}

export interface StoreSettings {
  store_name: string;
  tagline: string;
  store_mode: StoreMode;
  auto_schedule: boolean;
  operating_hours: OperatingHours;
  fulfillment_modes: FulfillmentConfig;
  wa_penjual: string;
  alamat_toko: string;
  gmaps_url: string;
  qris_media_id: string | null;
  cover_media_id: string | null;
  banner_notice: string;
}

export interface ComputedStoreStatus {
  effective_mode: StoreMode;
  can_order_now: boolean;
  can_preorder: boolean;
  label: string;
  detail: string;
  today_hours: string;
}

export interface MenuOptionChoice {
  id: string;
  nama: string;
  harga_tambah: number;
}

export interface MenuOptionGroup {
  id: number;
  menu_id: number;
  nama: string;
  tipe: "single" | "multi";
  wajib: boolean;
  urutan: number;
  pilihan: MenuOptionChoice[];
}

export interface MenuItem {
  id: number;
  nama: string;
  harga: number;
  harga_coret: number | null;
  kategori: string;
  deskripsi: string | null;
  urutan: number;
  tersedia: boolean;
  bisa_pedas: boolean;
  maks_level_pedas: number;
  stok: number | null; // null = tak terbatas (toggle tersedia), >=0 = stok otomatis
  media_id: string | null;
  opsi: MenuOptionGroup[];
}

export interface DeliveryZone {
  id: number;
  nama: string;
  deskripsi: string | null;
  tarif: number;
  perlu_konfirmasi: boolean;
  urutan: number;
  aktif: boolean;
}

export interface Voucher {
  id: number;
  kode: string;
  deskripsi: string | null;
  tipe: "percent" | "fixed";
  nilai: number;
  min_belanja: number;
  maks_potongan: number | null;
  kuota: number | null;
  terpakai: number;
  berlaku_sampai: string | null;
  aktif: boolean;
}

export interface SelectedOptionSnapshot {
  grup: string;
  pilihan: string;
  harga_tambah: number;
}

export interface OrderItemSnapshot {
  id?: number;
  menu_id: number | null;
  nama_snapshot: string;
  harga_satuan: number;
  qty: number;
  level_pedas: number;
  opsi_terpilih: SelectedOptionSnapshot[];
  catatan_item: string | null;
  subtotal: number;
}

export interface OrderRecord {
  id: string;
  kode: string;
  tracking_token?: string;
  nama: string;
  wa: string;
  metode_ambil: FulfillmentMethod;
  nomor_meja: string | null;
  alamat: string | null;
  zona_ongkir_id: number | null;
  zona_ongkir_nama: string | null;
  ongkir_perlu_konfirmasi: boolean;
  ongkir: number;
  metode_bayar: PaymentMethod;
  status_bayar: PaymentStatus;
  bukti_bayar_media_id: string | null;
  kapan: OrderScheduleType;
  waktu_teks: string | null;
  voucher_kode: string | null;
  subtotal: number;
  diskon: number;
  total: number;
  catatan: string | null;
  status: OrderStatus;
  alasan_batal: string | null;
  created_at: string;
  updated_at: string;
  items: OrderItemSnapshot[];
}

export interface StaffUser {
  id: string;
  email: string;
  nama: string;
  role: StaffRole;
  aktif: boolean;
  created_at?: string;
}

export interface StaffInvite {
  id: string;
  code: string;
  role: StaffRole;
  note: string | null;
  expires_at: string;
  used_at: string | null;
  created_at: string;
}

export interface VisitorRecord {
  device_id: string;
  halaman_terakhir: string;
  perangkat: string;
  jumlah: number;
  kunjungan_pertama: string;
  kunjungan_terakhir: string;
}

export interface StorefrontResponse {
  settings: StoreSettings;
  store_status: ComputedStoreStatus;
  menus: MenuItem[];
  zones: DeliveryZone[];
}

export interface AnalyticsSummary {
  range: "today" | "7d" | "30d" | "all";
  total_orders: number;
  completed_orders: number;
  cancelled_orders: number;
  gross_revenue: number;
  total_discount: number;
  total_ongkir: number;
  qris_revenue: number;
  tunai_revenue: number;
  top_menus: Array<{ nama: string; qty: number; revenue: number }>;
  daily_series: Array<{ tanggal: string; orders: number; revenue: number }>;
  storage_stats: {
    total_files: number;
    total_bytes: number;
    proof_files: number;
    proof_bytes: number;
    old_proof_files: number;
  };
}

// ── Utilitas format & normalisasi murni ──

export function formatRupiah(n: number): string {
  const num = Number.isFinite(n) ? Math.round(n) : 0;
  return "Rp" + num.toLocaleString("id-ID");
}

export function normalizeWa(raw: string): string {
  let d = String(raw || "").replace(/\D/g, "");
  if (/^62\d{8,}$/.test(d)) d = "0" + d.slice(2);
  else if (/^8\d{7,}$/.test(d)) d = "0" + d;
  return d;
}

export function formatWaDisplay(raw: string): string {
  const d = normalizeWa(raw);
  if (/^08\d{8,}$/.test(d)) {
    return d.replace(/^(\d{4})(\d{4})(\d+)$/, "$1-$2-$3");
  }
  return d;
}

export function waToInternational(raw: string): string {
  const d = normalizeWa(raw);
  if (d.startsWith("0")) return "62" + d.slice(1);
  return d;
}

export function formatCategoryLabel(cat: string): string {
  const clean = String(cat || "lain").replace(/_/g, " ").trim();
  return clean.replace(/\b\w/g, (c) => c.toUpperCase());
}

export function mediaUrl(id: string | null | undefined): string | null {
  return id ? `/api/media/${id}` : null;
}

export const ORDER_STATUS_META: Record<
  OrderStatus,
  { label: string; short: string; color: string; bg: string }
> = {
  menunggu: {
    label: "Menunggu Konfirmasi",
    short: "Menunggu",
    color: "#92400E",
    bg: "#FEF3C7",
  },
  dibuat: {
    label: "Sedang Dimasak",
    short: "Dimasak",
    color: "#9A3412",
    bg: "#FFEDD5",
  },
  siap: {
    label: "Siap Diambil",
    short: "Siap",
    color: "#065F46",
    bg: "#D1FAE5",
  },
  diantar: {
    label: "Sedang Diantar",
    short: "Diantar",
    color: "#1E40AF",
    bg: "#DBEAFE",
  },
  selesai: {
    label: "Selesai",
    short: "Selesai",
    color: "#166534",
    bg: "#DCFCE7",
  },
  batal: {
    label: "Dibatalkan",
    short: "Batal",
    color: "#991B1B",
    bg: "#FEE2E2",
  },
};

export const PAYMENT_STATUS_META: Record<
  PaymentStatus,
  { label: string; color: string; bg: string }
> = {
  belum_bayar: { label: "Belum Bayar", color: "#92400E", bg: "#FEF3C7" },
  menunggu_verifikasi: {
    label: "Cek Bukti Bayar",
    color: "#1E40AF",
    bg: "#DBEAFE",
  },
  lunas: { label: "Lunas", color: "#166534", bg: "#DCFCE7" },
};

export const FULFILLMENT_LABEL: Record<FulfillmentMethod, string> = {
  delivery: "Diantar",
  pickup: "Ambil di Toko",
  dine_in: "Makan di Tempat",
};

export const DEFAULT_OPERATING_HOURS: OperatingHours = {
  "0": { open: "09:00", close: "21:00" },
  "1": { open: "09:00", close: "21:00" },
  "2": { open: "09:00", close: "21:00" },
  "3": { open: "09:00", close: "21:00" },
  "4": { open: "09:00", close: "21:00" },
  "5": { open: "09:00", close: "21:00" },
  "6": { open: "09:00", close: "21:00" },
};

export const DEFAULT_STORE_SETTINGS: StoreSettings = {
  store_name: "Teras Mbun",
  tagline: "Jajanan hangat & minuman segar, dibuat langsung pas kamu pesan.",
  store_mode: "open",
  auto_schedule: false,
  operating_hours: DEFAULT_OPERATING_HOURS,
  fulfillment_modes: {
    delivery: true,
    pickup: true,
    dine_in: true,
  },
  wa_penjual: "",
  alamat_toko: "Teras Mbun",
  gmaps_url: "https://maps.app.goo.gl/4pnqfbtSeEEeg9NC9",
  qris_media_id: null,
  cover_media_id: null,
  banner_notice: "",
};
