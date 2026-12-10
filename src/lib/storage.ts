import type { SelectedOptionSnapshot } from "../../shared/types";

const CART_KEY = "tm_v2_cart";
const PROFILE_KEY = "tm_v2_profile";
const TOKENS_KEY = "tm_v2_order_tokens";
const DEVICE_KEY = "tm_device_id";
const VISIT_SESSION_KEY = "tm_v2_visit_logged";

export interface CartLine {
  key: string; // unik berdasar menu_id + level + opsi + catatan
  menu_id: number;
  nama: string;
  media_id: string | null;
  harga_dasar: number;
  harga_satuan: number;
  qty: number;
  level_pedas: number;
  selected_options: Array<{ group_id: number; choice_ids: string[] }>;
  opsi_labels: SelectedOptionSnapshot[];
  catatan_item: string;
}

export interface BuyerProfile {
  nama: string;
  wa: string;
  alamat: string;
}

export function buildCartLineKey(
  menuId: number,
  level: number,
  selectedOptions: Array<{ group_id: number; choice_ids: string[] }>,
  note: string,
): string {
  const optStr = selectedOptions
    .slice()
    .sort((a, b) => a.group_id - b.group_id)
    .map((g) => `${g.group_id}:${g.choice_ids.slice().sort().join(",")}`)
    .join("|");
  return `${menuId}|L${level}|${optStr}|${note.trim().toLowerCase()}`;
}

export function loadCart(): CartLine[] {
  try {
    const raw = localStorage.getItem(CART_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCart(items: CartLine[]): void {
  try {
    localStorage.setItem(CART_KEY, JSON.stringify(items));
  } catch {
    // private mode
  }
}

export function loadBuyerProfile(): BuyerProfile {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (!raw) return { nama: "", wa: "", alamat: "" };
    const p = JSON.parse(raw);
    return {
      nama: typeof p.nama === "string" ? p.nama : "",
      wa: typeof p.wa === "string" ? p.wa : "",
      alamat: typeof p.alamat === "string" ? p.alamat : "",
    };
  } catch {
    return { nama: "", wa: "", alamat: "" };
  }
}

export function saveBuyerProfile(p: BuyerProfile): void {
  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(p));
  } catch {
    // ignore
  }
}

export function loadOrderTokens(): string[] {
  try {
    const raw = localStorage.getItem(TOKENS_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export function saveOrderToken(token: string): void {
  if (!token) return;
  try {
    const cur = loadOrderTokens().filter((t) => t !== token);
    cur.unshift(token);
    localStorage.setItem(TOKENS_KEY, JSON.stringify(cur.slice(0, 25)));
  } catch {
    // ignore
  }
}

export function getOrCreateDeviceId(): string {
  try {
    const existing = localStorage.getItem(DEVICE_KEY);
    if (existing) return existing;
    const fresh =
      typeof crypto !== "undefined" && crypto.randomUUID
        ? crypto.randomUUID()
        : "dev-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
    localStorage.setItem(DEVICE_KEY, fresh);
    return fresh;
  } catch {
    return "dev-anon-" + Date.now().toString(36);
  }
}

export function shouldRecordVisitThisSession(): boolean {
  try {
    if (sessionStorage.getItem(VISIT_SESSION_KEY)) return false;
    sessionStorage.setItem(VISIT_SESSION_KEY, "1");
    return true;
  } catch {
    return false;
  }
}

export function getDeviceSummary(): string {
  const ua = navigator.userAgent || "";
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /OPR\/|Opera/.test(ua)
      ? "Opera"
      : /Firefox\//.test(ua)
        ? "Firefox"
        : /Chrome\//.test(ua)
          ? "Chrome"
          : /Safari\//.test(ua)
            ? "Safari"
            : "Browser";
  const os = /Android/.test(ua)
    ? "Android"
    : /iPhone|iPad|iPod/.test(ua)
      ? "iOS"
      : /Windows/.test(ua)
        ? "Windows"
        : /Mac OS/.test(ua)
          ? "macOS"
          : /Linux/.test(ua)
            ? "Linux"
            : "";
  const screenSize =
    typeof screen !== "undefined" && screen.width ? `${screen.width}x${screen.height}` : "";
  return [browser, os, screenSize].filter(Boolean).join(" · ");
}
