import {
  DEFAULT_OPERATING_HOURS,
  DEFAULT_STORE_SETTINGS,
  type ComputedStoreStatus,
  type OperatingHours,
  type StoreMode,
  type StoreSettings,
} from "../../shared/types";

const DAY_NAMES = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];

export function getWibParts(date = new Date()): {
  dateStr: string;
  dayOfWeek: "0" | "1" | "2" | "3" | "4" | "5" | "6";
  minutesOfDay: number;
  timeStr: string;
} {
  // Geser waktu ke UTC+7 secara eksak (WIB tidak punya DST)
  const wibMs = date.getTime() + 7 * 60 * 60 * 1000;
  const wib = new Date(wibMs);
  const yyyy = wib.getUTCFullYear();
  const mm = String(wib.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(wib.getUTCDate()).padStart(2, "0");
  const hh = wib.getUTCHours();
  const min = wib.getUTCMinutes();
  return {
    dateStr: `${yyyy}-${mm}-${dd}`,
    dayOfWeek: String(wib.getUTCDay()) as "0" | "1" | "2" | "3" | "4" | "5" | "6",
    minutesOfDay: hh * 60 + min,
    timeStr: `${String(hh).padStart(2, "0")}:${String(min).padStart(2, "0")}`,
  };
}

export function wibDayStartIso(wibDateStr?: string): string {
  const d = wibDateStr && /^\d{4}-\d{2}-\d{2}$/.test(wibDateStr)
    ? wibDateStr
    : getWibParts().dateStr;
  return `${d}T00:00:00+07:00`;
}

export function wibDaysAgoStartIso(daysAgo: number): string {
  const nowWib = Date.now() + 7 * 60 * 60 * 1000 - daysAgo * 86_400_000;
  const d = new Date(nowWib);
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(d.getUTCDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}T00:00:00+07:00`;
}

function parseMinutes(hhmm: string): number {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm || "");
  if (!m) return 0;
  return Number(m[1]) * 60 + Number(m[2]);
}

export function mergeStoreSettings(raw: unknown): StoreSettings {
  const obj = raw && typeof raw === "object" ? (raw as Partial<StoreSettings>) : {};
  const hours: OperatingHours = { ...DEFAULT_OPERATING_HOURS };
  if (obj.operating_hours && typeof obj.operating_hours === "object") {
    for (const k of ["0", "1", "2", "3", "4", "5", "6"] as const) {
      if (obj.operating_hours[k]) {
        hours[k] = {
          open: obj.operating_hours[k].open || DEFAULT_OPERATING_HOURS[k].open,
          close: obj.operating_hours[k].close || DEFAULT_OPERATING_HOURS[k].close,
          closed: Boolean(obj.operating_hours[k].closed),
        };
      }
    }
  }
  return {
    ...DEFAULT_STORE_SETTINGS,
    ...obj,
    operating_hours: hours,
    fulfillment_modes: {
      ...DEFAULT_STORE_SETTINGS.fulfillment_modes,
      ...(obj.fulfillment_modes || {}),
    },
  };
}

export function computeStoreStatus(settings: StoreSettings, now = new Date()): ComputedStoreStatus {
  const wib = getWibParts(now);
  const today = settings.operating_hours[wib.dayOfWeek] || DEFAULT_OPERATING_HOURS[wib.dayOfWeek];
  const todayHours = today.closed ? `${DAY_NAMES[Number(wib.dayOfWeek)]}: Libur` : `${today.open} – ${today.close} WIB`;

  // Override manual Tutup Total selalu menang
  if (settings.store_mode === "closed") {
    return {
      effective_mode: "closed",
      can_order_now: false,
      can_preorder: false,
      label: "Warung Sedang Tutup",
      detail: "Pemesanan sementara ditutup. Cek lagi nanti ya!",
      today_hours: todayHours,
    };
  }

  // Override manual Pre-Order Saja
  if (settings.store_mode === "preorder_only") {
    return {
      effective_mode: "preorder_only",
      can_order_now: false,
      can_preorder: true,
      label: "Terima Pre-Order",
      detail: "Saat ini hanya menerima pesanan terjadwal / Pre-Order.",
      today_hours: todayHours,
    };
  }

  // Mode Open: jika auto_schedule aktif, cek jam operasional WIB
  if (settings.auto_schedule) {
    const openMin = parseMinutes(today.open);
    const closeMin = parseMinutes(today.close);
    const withinHours = !today.closed && wib.minutesOfDay >= openMin && wib.minutesOfDay < closeMin;
    if (!withinHours) {
      const mode: StoreMode = "preorder_only";
      return {
        effective_mode: mode,
        can_order_now: false,
        can_preorder: true,
        label: "Di Luar Jam Buka · Pre-Order",
        detail: today.closed
          ? "Hari ini libur, tapi kamu tetap bisa pesan Pre-Order untuk besok."
          : `Jam buka ${today.open}–${today.close} WIB. Kamu tetap bisa pesan Pre-Order.`,
        today_hours: todayHours,
      };
    }
  }

  return {
    effective_mode: "open",
    can_order_now: true,
    can_preorder: true,
    label: "Buka Sekarang",
    detail: `Siap menerima pesanan langsung atau terjadwal (${todayHours}).`,
    today_hours: todayHours,
  };
}
