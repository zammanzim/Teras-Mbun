import type {
  AnalyticsSummary,
  DeliveryZone,
  FulfillmentMethod,
  MenuItem,
  MenuOptionGroup,
  OrderRecord,
  OrderScheduleType,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  StaffInvite,
  StaffRole,
  StaffUser,
  StorefrontResponse,
  StoreSettings,
  VisitorRecord,
  Voucher,
} from "../../shared/types";

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    credentials: "same-origin",
    ...init,
  });
  const text = await res.text();
  let data: Record<string, unknown> | null = null;
  try {
    data = text ? (JSON.parse(text) as Record<string, unknown>) : null;
  } catch {
    data = null;
  }
  if (!res.ok) {
    const msg =
      (data && typeof data.error === "string" && data.error) ||
      `Permintaan gagal (${res.status}).`;
    throw new ApiError(msg, res.status);
  }
  return (data ?? {}) as T;
}

function jsonInit(method: string, body: unknown): RequestInit {
  return {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  };
}

export interface CreateOrderPayload {
  nama: string;
  wa: string;
  metode_ambil: FulfillmentMethod;
  nomor_meja?: string;
  alamat?: string;
  zona_ongkir_id?: number | null;
  metode_bayar: PaymentMethod;
  kapan: OrderScheduleType;
  waktu_teks?: string;
  voucher_kode?: string;
  catatan?: string;
  items: Array<{
    menu_id: number;
    qty: number;
    level_pedas: number;
    selected_options: Array<{ group_id: number; choice_ids: string[] }>;
    catatan_item?: string;
  }>;
}

export interface MenuUpsertPayload {
  nama: string;
  harga: number;
  harga_coret: number | null;
  kategori: string;
  deskripsi: string | null;
  urutan: number | null;
  tersedia: boolean;
  bisa_pedas: boolean;
  maks_level_pedas: number;
  stok: number | null;
  opsi: Array<Omit<MenuOptionGroup, "id" | "menu_id">>;
}

export const api = {
  // ── Publik / Pelanggan ──
  getStorefront: () => request<StorefrontResponse>("/api/storefront"),

  validateVoucher: (kode: string, subtotal: number) =>
    request<{ valid: boolean; kode: string; deskripsi: string | null; diskon: number }>(
      "/api/vouchers/validate",
      jsonInit("POST", { kode, subtotal }),
    ),

  createOrder: (payload: CreateOrderPayload) =>
    request<{ order: OrderRecord }>("/api/orders", jsonInit("POST", payload)),

  trackByTokens: (tokens: string[]) =>
    request<{ orders: OrderRecord[] }>(
      `/api/orders/track?tokens=${encodeURIComponent(tokens.join(","))}`,
    ),

  trackByCodeAndWa: (kode: string, wa4: string) =>
    request<{ orders: OrderRecord[] }>(
      `/api/orders/track?kode=${encodeURIComponent(kode)}&wa4=${encodeURIComponent(wa4)}`,
    ),

  uploadPaymentProof: (token: string, blob: Blob) => {
    const fd = new FormData();
    fd.append("file", blob, "bukti-bayar.webp");
    return request<{
      ok: boolean;
      status_bayar: PaymentStatus;
      bukti_bayar_media_id: string;
    }>(`/api/orders/${encodeURIComponent(token)}/proof`, {
      method: "POST",
      body: fd,
    });
  },

  recordVisit: (device_id: string, halaman: string, perangkat: string) =>
    request<{ ok: boolean }>("/api/visit", jsonInit("POST", { device_id, halaman, perangkat })),

  // ── Auth Staf ──
  getMe: () => request<{ staff: StaffUser | null; has_owner: boolean }>("/api/auth/me"),

  bootstrapOwner: (email: string, nama: string, password: string) =>
    request<{ staff: StaffUser }>("/api/auth/bootstrap", jsonInit("POST", { email, nama, password })),

  login: (email: string, password: string) =>
    request<{ staff: StaffUser }>("/api/auth/login", jsonInit("POST", { email, password })),

  logout: () => request<{ ok: boolean }>("/api/auth/logout", { method: "POST" }),

  registerInvite: (code: string, nama: string, email: string, password: string) =>
    request<{ staff: StaffUser }>(
      "/api/auth/register-invite",
      jsonInit("POST", { code, nama, email, password }),
    ),

  // ── Dapur (Owner & Dapur) ──
  getKitchenOrders: (date = "today", q = "") => {
    const params = new URLSearchParams({ date });
    if (q.trim()) params.set("q", q.trim());
    return request<{ orders: OrderRecord[]; settings: StoreSettings }>(
      `/api/kitchen/orders?${params.toString()}`,
    );
  },

  updateOrderStatus: (id: string, status: OrderStatus, alasan_batal?: string) =>
    request<{ order: OrderRecord }>(
      `/api/kitchen/orders/${encodeURIComponent(id)}/status`,
      jsonInit("PATCH", { status, alasan_batal }),
    ),

  updateOrderPayment: (id: string, status_bayar: PaymentStatus) =>
    request<{ order: OrderRecord }>(
      `/api/kitchen/orders/${encodeURIComponent(id)}/payment`,
      jsonInit("PATCH", { status_bayar }),
    ),

  updateOrderOngkir: (id: string, ongkir: number) =>
    request<{ order: OrderRecord }>(
      `/api/kitchen/orders/${encodeURIComponent(id)}/ongkir`,
      jsonInit("PATCH", { ongkir }),
    ),

  getKitchenMenus: () => request<{ menus: MenuItem[] }>("/api/kitchen/menus"),

  quickUpdateStock: (id: number, patch: { tersedia?: boolean; stok?: number | null }) =>
    request<{ ok: boolean; id: number; tersedia: boolean; stok: number | null }>(
      `/api/kitchen/menus/${id}/stock`,
      jsonInit("PATCH", patch),
    ),

  // ── Admin (Owner Only) ──
  adminGetMenus: () => request<{ menus: MenuItem[] }>("/api/admin/menus"),
  adminCreateMenu: (payload: MenuUpsertPayload) =>
    request<{ id: number }>("/api/admin/menus", jsonInit("POST", payload)),
  adminUpdateMenu: (id: number, payload: MenuUpsertPayload) =>
    request<{ ok: boolean; id: number }>(`/api/admin/menus/${id}`, jsonInit("PUT", payload)),
  adminDeleteMenu: (id: number) =>
    request<{ ok: boolean }>(`/api/admin/menus/${id}`, { method: "DELETE" }),
  adminUploadMenuPhoto: (id: number, blob: Blob) => {
    const fd = new FormData();
    fd.append("file", blob, `menu-${id}.jpg`);
    return request<{ ok: boolean; media_id: string }>(`/api/admin/menus/${id}/photo`, {
      method: "POST",
      body: fd,
    });
  },
  adminDeleteMenuPhoto: (id: number) =>
    request<{ ok: boolean }>(`/api/admin/menus/${id}/photo`, { method: "DELETE" }),
  adminRenameCategory: (from: string, to: string) =>
    request<{ ok: boolean }>("/api/admin/categories/rename", jsonInit("POST", { from, to })),

  adminGetVouchers: () => request<{ vouchers: Voucher[] }>("/api/admin/vouchers"),
  adminCreateVoucher: (payload: Omit<Voucher, "id" | "terpakai">) =>
    request<{ voucher: Voucher }>("/api/admin/vouchers", jsonInit("POST", payload)),
  adminUpdateVoucher: (id: number, payload: Omit<Voucher, "id" | "terpakai">) =>
    request<{ voucher: Voucher }>(`/api/admin/vouchers/${id}`, jsonInit("PUT", payload)),
  adminDeleteVoucher: (id: number) =>
    request<{ ok: boolean }>(`/api/admin/vouchers/${id}`, { method: "DELETE" }),

  adminGetZones: () => request<{ zones: DeliveryZone[] }>("/api/admin/zones"),
  adminCreateZone: (payload: Omit<DeliveryZone, "id">) =>
    request<{ zone: DeliveryZone }>("/api/admin/zones", jsonInit("POST", payload)),
  adminUpdateZone: (id: number, payload: Omit<DeliveryZone, "id">) =>
    request<{ zone: DeliveryZone }>(`/api/admin/zones/${id}`, jsonInit("PUT", payload)),
  adminDeleteZone: (id: number) =>
    request<{ ok: boolean }>(`/api/admin/zones/${id}`, { method: "DELETE" }),

  adminGetSettings: () => request<{ settings: StoreSettings }>("/api/admin/settings"),
  adminSaveSettings: (payload: Omit<StoreSettings, "qris_media_id" | "cover_media_id">) =>
    request<{ settings: StoreSettings }>("/api/admin/settings", jsonInit("PUT", payload)),
  adminUploadMedia: (kind: "qris" | "cover", blob: Blob) => {
    const fd = new FormData();
    fd.append("file", blob, `${kind}.jpg`);
    return request<{ ok: boolean; media_id: string; settings: StoreSettings }>(
      `/api/admin/media/${kind}`,
      { method: "POST", body: fd },
    );
  },
  adminDeleteMedia: (kind: "qris" | "cover") =>
    request<{ ok: boolean; settings: StoreSettings }>(`/api/admin/media/${kind}`, {
      method: "DELETE",
    }),

  adminGetStaff: () => request<{ staff: StaffUser[]; invites: StaffInvite[] }>("/api/admin/staff"),
  adminCreateInvite: (role: StaffRole, note?: string) =>
    request<{ invite: StaffInvite }>("/api/admin/invites", jsonInit("POST", { role, note })),
  adminDeleteInvite: (id: string) =>
    request<{ ok: boolean }>(`/api/admin/invites/${encodeURIComponent(id)}`, { method: "DELETE" }),
  adminUpdateStaff: (id: string, patch: { aktif?: boolean; role?: StaffRole }) =>
    request<{ staff: StaffUser }>(`/api/admin/staff/${encodeURIComponent(id)}`, jsonInit("PATCH", patch)),
  adminDeleteStaff: (id: string) =>
    request<{ ok: boolean }>(`/api/admin/staff/${encodeURIComponent(id)}`, { method: "DELETE" }),

  adminGetAnalytics: (range: "today" | "7d" | "30d" | "all") =>
    request<AnalyticsSummary>(`/api/admin/analytics?range=${range}`),
  adminGetVisitors: () =>
    request<{ visitors: VisitorRecord[]; total_devices: number; total_hits: number }>(
      "/api/admin/visitors",
    ),
  adminCleanupProofs: () =>
    request<{ ok: boolean; deleted_count: number; freed_bytes: number }>(
      "/api/admin/cleanup-proofs",
      { method: "POST" },
    ),
};
