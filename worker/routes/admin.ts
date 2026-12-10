import { Hono } from "hono";
import { z } from "zod";
import { requireOwner, type AppEnv } from "../lib/auth";
import { generateInviteCode } from "../lib/crypto";
import { getSql, withTransaction } from "../lib/db";
import { saveImageToNeon } from "../lib/media";
import { broadcastHub } from "../lib/notify";
import { loadDeliveryZones, loadMenusWithOptions, loadStoreSettings } from "../lib/orders";
import { mergeStoreSettings, wibDayStartIso, wibDaysAgoStartIso } from "../lib/store";

export const adminRoutes = new Hono<AppEnv>();

adminRoutes.use("*", requireOwner);

// =========================================================================
// 1. KELOLA MENU, OPSI (VARIAN/TOPPING), FOTO, & KATEGORI
// =========================================================================

const optionChoiceSchema = z.object({
  id: z.string().trim().min(1).max(60),
  nama: z.string().trim().min(1).max(60),
  harga_tambah: z.number().int().min(0).max(1_000_000).default(0),
});

const optionGroupSchema = z.object({
  nama: z.string().trim().min(1).max(60),
  tipe: z.enum(["single", "multi"]).default("single"),
  wajib: z.boolean().default(false),
  urutan: z.number().int().min(0).max(999).default(0),
  pilihan: z.array(optionChoiceSchema).min(1).max(30),
});

const menuUpsertSchema = z.object({
  nama: z.string().trim().min(1, "Nama menu wajib diisi.").max(80),
  harga: z.number().int().min(0).max(10_000_000),
  harga_coret: z.number().int().min(1).max(10_000_000).nullable().optional(),
  kategori: z.string().trim().min(1, "Kategori wajib diisi.").max(40),
  deskripsi: z.string().trim().max(300).nullable().optional(),
  urutan: z.number().int().min(0).max(9999).nullable().optional(),
  tersedia: z.boolean().default(true),
  bisa_pedas: z.boolean().default(false),
  maks_level_pedas: z.number().int().min(1).max(10).default(5),
  stok: z.number().int().min(0).max(10_000).nullable().optional(),
  opsi: z.array(optionGroupSchema).max(15).default([]),
});

function normalizeCategory(raw: string): string {
  return raw.trim().toLowerCase().replace(/\s+/g, "_");
}

adminRoutes.get("/menus", async (c) => {
  const menus = await loadMenusWithOptions(c.env);
  return c.json({ menus });
});

adminRoutes.post("/menus", async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = menuUpsertSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || "Data menu tidak valid." }, 400);
  }
  const d = parsed.data;
  const kat = normalizeCategory(d.kategori);

  const createdId = await withTransaction(c.env, async (client) => {
    let urutan = d.urutan;
    if (urutan == null) {
      const maxRes = await client.query(`SELECT coalesce(max(urutan), 0)::int + 1 AS next_urut FROM menu`);
      urutan = Number(maxRes.rows[0]?.next_urut || 1);
    }

    const ins = await client.query(
      `INSERT INTO menu (
         nama, harga, harga_coret, kategori, deskripsi, urutan,
         tersedia, bisa_pedas, maks_level_pedas, stok
       )
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
       RETURNING id`,
      [
        d.nama,
        d.harga,
        d.harga_coret ?? null,
        kat,
        d.deskripsi?.trim() || null,
        urutan,
        d.tersedia,
        d.bisa_pedas,
        d.maks_level_pedas,
        d.stok ?? null,
      ],
    );
    const menuId = Number(ins.rows[0].id);

    for (let i = 0; i < d.opsi.length; i++) {
      const g = d.opsi[i];
      await client.query(
        `INSERT INTO menu_opsi (menu_id, nama, tipe, wajib, urutan, pilihan)
         VALUES ($1,$2,$3,$4,$5,$6::jsonb)`,
        [menuId, g.nama, g.tipe, g.wajib, g.urutan ?? i, JSON.stringify(g.pilihan)],
      );
    }
    return menuId;
  });

  broadcastHub(c.env, c.executionCtx, ["kitchen"], { type: "menu_updated" });
  return c.json({ id: createdId }, 201);
});

adminRoutes.put("/menus/:id", async (c) => {
  const id = Number(c.req.param("id"));
  if (!Number.isInteger(id) || id <= 0) return c.json({ error: "ID menu tidak valid." }, 400);

  const body = await c.req.json().catch(() => null);
  const parsed = menuUpsertSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || "Data menu tidak valid." }, 400);
  }
  const d = parsed.data;
  const kat = normalizeCategory(d.kategori);

  try {
    await withTransaction(c.env, async (client) => {
      const upd = await client.query(
        `UPDATE menu
         SET nama = $1,
             harga = $2,
             harga_coret = $3,
             kategori = $4,
             deskripsi = $5,
             urutan = coalesce($6, urutan),
             tersedia = $7,
             bisa_pedas = $8,
             maks_level_pedas = $9,
             stok = $10,
             updated_at = now()
         WHERE id = $11
         RETURNING id`,
        [
          d.nama,
          d.harga,
          d.harga_coret ?? null,
          kat,
          d.deskripsi?.trim() || null,
          d.urutan ?? null,
          d.tersedia,
          d.bisa_pedas,
          d.maks_level_pedas,
          d.stok ?? null,
          id,
        ],
      );
      if (upd.rows.length === 0) throw new Error("Menu tidak ditemukan.");

      await client.query(`DELETE FROM menu_opsi WHERE menu_id = $1`, [id]);
      for (let i = 0; i < d.opsi.length; i++) {
        const g = d.opsi[i];
        await client.query(
          `INSERT INTO menu_opsi (menu_id, nama, tipe, wajib, urutan, pilihan)
           VALUES ($1,$2,$3,$4,$5,$6::jsonb)`,
          [id, g.nama, g.tipe, g.wajib, g.urutan ?? i, JSON.stringify(g.pilihan)],
        );
      }
    });

    broadcastHub(c.env, c.executionCtx, ["kitchen"], { type: "menu_updated" });
    return c.json({ ok: true, id });
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : "Gagal update menu." }, 400);
  }
});

adminRoutes.delete("/menus/:id", async (c) => {
  const id = Number(c.req.param("id"));
  if (!Number.isInteger(id) || id <= 0) return c.json({ error: "ID menu tidak valid." }, 400);

  const sql = getSql(c.env);
  const rows = await sql`DELETE FROM menu WHERE id = ${id} RETURNING media_id`;
  if (rows.length === 0) return c.json({ error: "Menu tidak ditemukan." }, 404);

  const oldMediaId = rows[0].media_id ? String(rows[0].media_id) : null;
  if (oldMediaId) {
    c.executionCtx.waitUntil(
      sql`
        DELETE FROM media_files
        WHERE id = ${oldMediaId}::uuid
          AND kind = 'menu'
          AND NOT EXISTS (SELECT 1 FROM menu WHERE media_id = ${oldMediaId}::uuid)
      `.catch(() => {}),
    );
  }

  broadcastHub(c.env, c.executionCtx, ["kitchen"], { type: "menu_updated" });
  return c.json({ ok: true });
});

adminRoutes.post("/menus/:id/photo", async (c) => {
  const id = Number(c.req.param("id"));
  if (!Number.isInteger(id) || id <= 0) return c.json({ error: "ID menu tidak valid." }, 400);

  const formData = await c.req.formData().catch(() => null);
  const file = formData?.get("file");
  if (!file || !(file instanceof File)) return c.json({ error: "Pilih file foto dulu." }, 400);

  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const saved = await saveImageToNeon(c.env, "menu", bytes);
    const sql = getSql(c.env);

    const oldRows = await sql`SELECT media_id FROM menu WHERE id = ${id} LIMIT 1`;
    if (oldRows.length === 0) return c.json({ error: "Menu tidak ditemukan." }, 404);
    const oldMediaId = oldRows[0].media_id ? String(oldRows[0].media_id) : null;

    await sql`UPDATE menu SET media_id = ${saved.id}::uuid, updated_at = now() WHERE id = ${id}`;

    if (oldMediaId && oldMediaId !== saved.id) {
      c.executionCtx.waitUntil(
        sql`
          DELETE FROM media_files
          WHERE id = ${oldMediaId}::uuid
            AND kind = 'menu'
            AND NOT EXISTS (SELECT 1 FROM menu WHERE media_id = ${oldMediaId}::uuid)
        `.catch(() => {}),
      );
    }

    return c.json({ ok: true, media_id: saved.id, size_bytes: saved.size_bytes });
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : "Gagal unggah foto." }, 400);
  }
});

adminRoutes.delete("/menus/:id/photo", async (c) => {
  const id = Number(c.req.param("id"));
  if (!Number.isInteger(id) || id <= 0) return c.json({ error: "ID menu tidak valid." }, 400);

  const sql = getSql(c.env);
  const oldRows = await sql`SELECT media_id FROM menu WHERE id = ${id} LIMIT 1`;
  if (oldRows.length === 0) return c.json({ error: "Menu tidak ditemukan." }, 404);
  const oldMediaId = oldRows[0].media_id ? String(oldRows[0].media_id) : null;

  await sql`UPDATE menu SET media_id = NULL, updated_at = now() WHERE id = ${id}`;
  if (oldMediaId) {
    c.executionCtx.waitUntil(
      sql`
        DELETE FROM media_files
        WHERE id = ${oldMediaId}::uuid
          AND kind = 'menu'
          AND NOT EXISTS (SELECT 1 FROM menu WHERE media_id = ${oldMediaId}::uuid)
      `.catch(() => {}),
    );
  }
  return c.json({ ok: true });
});

adminRoutes.post("/categories/rename", async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = z
    .object({
      from: z.string().trim().min(1).max(40),
      to: z.string().trim().min(1).max(40),
    })
    .safeParse(body);
  if (!parsed.success) return c.json({ error: "Nama kategori tidak valid." }, 400);

  const fromCat = normalizeCategory(parsed.data.from);
  const toCat = normalizeCategory(parsed.data.to);
  const sql = getSql(c.env);
  await sql`UPDATE menu SET kategori = ${toCat}, updated_at = now() WHERE kategori = ${fromCat}`;
  return c.json({ ok: true, from: fromCat, to: toCat });
});

// =========================================================================
// 2. VOUCHER / KUPON DISKON
// =========================================================================

const voucherSchema = z.object({
  kode: z.string().trim().min(2, "Kode voucher minimal 2 karakter.").max(32),
  deskripsi: z.string().trim().max(150).nullable().optional(),
  tipe: z.enum(["percent", "fixed"]),
  nilai: z.number().int().min(1).max(10_000_000),
  min_belanja: z.number().int().min(0).max(10_000_000).default(0),
  maks_potongan: z.number().int().min(1).max(10_000_000).nullable().optional(),
  kuota: z.number().int().min(1).max(100_000).nullable().optional(),
  berlaku_sampai: z.string().nullable().optional(),
  aktif: z.boolean().default(true),
});

adminRoutes.get("/vouchers", async (c) => {
  const sql = getSql(c.env);
  const rows = await sql`
    SELECT id, kode, deskripsi, tipe, nilai, min_belanja, maks_potongan,
           kuota, terpakai, berlaku_sampai, aktif
    FROM voucher
    ORDER BY created_at DESC, id DESC
  `;
  return c.json({ vouchers: rows });
});

adminRoutes.post("/vouchers", async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = voucherSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || "Data voucher tidak valid." }, 400);
  }
  const d = parsed.data;
  if (d.tipe === "percent" && d.nilai > 100) {
    return c.json({ error: "Diskon persen maksimal 100%." }, 400);
  }
  const kode = d.kode.toUpperCase().replace(/\s+/g, "");
  const sql = getSql(c.env);

  try {
    const rows = await sql`
      INSERT INTO voucher (
        kode, deskripsi, tipe, nilai, min_belanja, maks_potongan,
        kuota, berlaku_sampai, aktif
      )
      VALUES (
        ${kode}, ${d.deskripsi?.trim() || null}, ${d.tipe}, ${d.nilai},
        ${d.min_belanja}, ${d.maks_potongan ?? null}, ${d.kuota ?? null},
        ${d.berlaku_sampai || null}::timestamptz, ${d.aktif}
      )
      RETURNING *
    `;
    return c.json({ voucher: rows[0] }, 201);
  } catch {
    return c.json({ error: "Kode voucher sudah digunakan." }, 400);
  }
});

adminRoutes.put("/vouchers/:id", async (c) => {
  const id = Number(c.req.param("id"));
  if (!Number.isInteger(id) || id <= 0) return c.json({ error: "ID voucher tidak valid." }, 400);

  const body = await c.req.json().catch(() => null);
  const parsed = voucherSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || "Data voucher tidak valid." }, 400);
  }
  const d = parsed.data;
  if (d.tipe === "percent" && d.nilai > 100) {
    return c.json({ error: "Diskon persen maksimal 100%." }, 400);
  }
  const kode = d.kode.toUpperCase().replace(/\s+/g, "");
  const sql = getSql(c.env);

  try {
    const rows = await sql`
      UPDATE voucher
      SET kode = ${kode},
          deskripsi = ${d.deskripsi?.trim() || null},
          tipe = ${d.tipe},
          nilai = ${d.nilai},
          min_belanja = ${d.min_belanja},
          maks_potongan = ${d.maks_potongan ?? null},
          kuota = ${d.kuota ?? null},
          berlaku_sampai = ${d.berlaku_sampai || null}::timestamptz,
          aktif = ${d.aktif}
      WHERE id = ${id}
      RETURNING *
    `;
    if (rows.length === 0) return c.json({ error: "Voucher tidak ditemukan." }, 404);
    return c.json({ voucher: rows[0] });
  } catch {
    return c.json({ error: "Kode voucher bentrok dengan voucher lain." }, 400);
  }
});

adminRoutes.delete("/vouchers/:id", async (c) => {
  const id = Number(c.req.param("id"));
  if (!Number.isInteger(id) || id <= 0) return c.json({ error: "ID voucher tidak valid." }, 400);
  const sql = getSql(c.env);
  await sql`DELETE FROM voucher WHERE id = ${id}`;
  return c.json({ ok: true });
});

// =========================================================================
// 3. ZONA ONGKIR
// =========================================================================

const zoneSchema = z.object({
  nama: z.string().trim().min(1, "Nama zona wajib diisi.").max(60),
  deskripsi: z.string().trim().max(150).nullable().optional(),
  tarif: z.number().int().min(0).max(500_000),
  perlu_konfirmasi: z.boolean().default(false),
  urutan: z.number().int().min(0).max(999).default(0),
  aktif: z.boolean().default(true),
});

adminRoutes.get("/zones", async (c) => {
  const zones = await loadDeliveryZones(c.env, false);
  return c.json({ zones });
});

adminRoutes.post("/zones", async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = zoneSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || "Data zona tidak valid." }, 400);
  }
  const d = parsed.data;
  const sql = getSql(c.env);
  const rows = await sql`
    INSERT INTO zona_ongkir (nama, deskripsi, tarif, perlu_konfirmasi, urutan, aktif)
    VALUES (${d.nama}, ${d.deskripsi?.trim() || null}, ${d.tarif}, ${d.perlu_konfirmasi}, ${d.urutan}, ${d.aktif})
    RETURNING *
  `;
  return c.json({ zone: rows[0] }, 201);
});

adminRoutes.put("/zones/:id", async (c) => {
  const id = Number(c.req.param("id"));
  if (!Number.isInteger(id) || id <= 0) return c.json({ error: "ID zona tidak valid." }, 400);
  const body = await c.req.json().catch(() => null);
  const parsed = zoneSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || "Data zona tidak valid." }, 400);
  }
  const d = parsed.data;
  const sql = getSql(c.env);
  const rows = await sql`
    UPDATE zona_ongkir
    SET nama = ${d.nama},
        deskripsi = ${d.deskripsi?.trim() || null},
        tarif = ${d.tarif},
        perlu_konfirmasi = ${d.perlu_konfirmasi},
        urutan = ${d.urutan},
        aktif = ${d.aktif}
    WHERE id = ${id}
    RETURNING *
  `;
  if (rows.length === 0) return c.json({ error: "Zona tidak ditemukan." }, 404);
  return c.json({ zone: rows[0] });
});

adminRoutes.delete("/zones/:id", async (c) => {
  const id = Number(c.req.param("id"));
  if (!Number.isInteger(id) || id <= 0) return c.json({ error: "ID zona tidak valid." }, 400);
  const sql = getSql(c.env);
  await sql`DELETE FROM zona_ongkir WHERE id = ${id}`;
  return c.json({ ok: true });
});

// =========================================================================
// 4. PENGATURAN WARUNG & MEDIA (QRIS / COVER)
// =========================================================================

const dayHoursSchema = z.object({
  open: z.string().regex(/^\d{2}:\d{2}$/),
  close: z.string().regex(/^\d{2}:\d{2}$/),
  closed: z.boolean().optional(),
});

const settingsSchema = z.object({
  store_name: z.string().trim().min(1).max(60),
  tagline: z.string().trim().max(180),
  store_mode: z.enum(["open", "preorder_only", "closed"]),
  auto_schedule: z.boolean(),
  operating_hours: z.object({
    "0": dayHoursSchema,
    "1": dayHoursSchema,
    "2": dayHoursSchema,
    "3": dayHoursSchema,
    "4": dayHoursSchema,
    "5": dayHoursSchema,
    "6": dayHoursSchema,
  }),
  fulfillment_modes: z.object({
    delivery: z.boolean(),
    pickup: z.boolean(),
    dine_in: z.boolean(),
  }),
  wa_penjual: z.string().trim().max(30),
  alamat_toko: z.string().trim().max(250),
  gmaps_url: z.string().trim().max(400),
  banner_notice: z.string().trim().max(250),
});

adminRoutes.get("/settings", async (c) => {
  const settings = await loadStoreSettings(c.env);
  return c.json({ settings });
});

adminRoutes.put("/settings", async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = settingsSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || "Pengaturan tidak valid." }, 400);
  }
  const current = await loadStoreSettings(c.env);
  const next = mergeStoreSettings({
    ...current,
    ...parsed.data,
    qris_media_id: current.qris_media_id,
    cover_media_id: current.cover_media_id,
  });

  const sql = getSql(c.env);
  await sql`
    INSERT INTO settings (key, value, updated_at)
    VALUES ('store_config', ${JSON.stringify(next)}::jsonb, now())
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()
  `;

  broadcastHub(c.env, c.executionCtx, ["kitchen"], { type: "settings_updated" });
  return c.json({ settings: next });
});

adminRoutes.post("/media/:kind", async (c) => {
  const kind = c.req.param("kind");
  if (kind !== "qris" && kind !== "cover") {
    return c.json({ error: "Jenis media harus qris atau cover." }, 400);
  }

  const formData = await c.req.formData().catch(() => null);
  const file = formData?.get("file");
  if (!file || !(file instanceof File)) return c.json({ error: "Pilih gambar dulu." }, 400);

  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const saved = await saveImageToNeon(c.env, kind, bytes);
    const current = await loadStoreSettings(c.env);
    const oldId = kind === "qris" ? current.qris_media_id : current.cover_media_id;
    const next = {
      ...current,
      ...(kind === "qris" ? { qris_media_id: saved.id } : { cover_media_id: saved.id }),
    };

    const sql = getSql(c.env);
    await sql`
      UPDATE settings
      SET value = ${JSON.stringify(next)}::jsonb, updated_at = now()
      WHERE key = 'store_config'
    `;

    if (oldId && oldId !== saved.id) {
      c.executionCtx.waitUntil(
        sql`DELETE FROM media_files WHERE id = ${oldId}::uuid AND kind = ${kind}`.catch(() => {}),
      );
    }

    return c.json({ ok: true, media_id: saved.id, settings: next });
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : "Gagal unggah media." }, 400);
  }
});

adminRoutes.delete("/media/:kind", async (c) => {
  const kind = c.req.param("kind");
  if (kind !== "qris" && kind !== "cover") {
    return c.json({ error: "Jenis media harus qris atau cover." }, 400);
  }

  const current = await loadStoreSettings(c.env);
  const oldId = kind === "qris" ? current.qris_media_id : current.cover_media_id;
  const next = {
    ...current,
    ...(kind === "qris" ? { qris_media_id: null } : { cover_media_id: null }),
  };

  const sql = getSql(c.env);
  await sql`
    UPDATE settings
    SET value = ${JSON.stringify(next)}::jsonb, updated_at = now()
    WHERE key = 'store_config'
  `;

  if (oldId) {
    c.executionCtx.waitUntil(
      sql`DELETE FROM media_files WHERE id = ${oldId}::uuid AND kind = ${kind}`.catch(() => {}),
    );
  }
  return c.json({ ok: true, settings: next });
});

// =========================================================================
// 5. MANAJEMEN STAF & KODE UNDANGAN 1x PAKAI
// =========================================================================

adminRoutes.get("/staff", async (c) => {
  const sql = getSql(c.env);
  const [staff, invites] = await Promise.all([
    sql`SELECT id, email, nama, role, aktif, created_at FROM staff ORDER BY created_at ASC`,
    sql`
      SELECT id, code, role, note, expires_at, used_at, created_at
      FROM staff_invites
      ORDER BY created_at DESC
      LIMIT 30
    `,
  ]);
  return c.json({ staff, invites });
});

adminRoutes.post("/invites", async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = z
    .object({
      role: z.enum(["dapur", "owner"]).default("dapur"),
      note: z.string().trim().max(100).optional(),
    })
    .safeParse(body || {});
  if (!parsed.success) return c.json({ error: "Input undangan tidak valid." }, 400);

  const me = c.get("staff");
  const code = generateInviteCode();
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
  const sql = getSql(c.env);

  const rows = await sql`
    INSERT INTO staff_invites (code, role, note, created_by, expires_at)
    VALUES (${code}, ${parsed.data.role}, ${parsed.data.note || null}, ${me.id}::uuid, ${expiresAt}::timestamptz)
    RETURNING id, code, role, note, expires_at, used_at, created_at
  `;
  return c.json({ invite: rows[0] }, 201);
});

adminRoutes.delete("/invites/:id", async (c) => {
  const id = c.req.param("id");
  const sql = getSql(c.env);
  await sql`DELETE FROM staff_invites WHERE id = ${id}::uuid`;
  return c.json({ ok: true });
});

adminRoutes.patch("/staff/:id", async (c) => {
  const id = c.req.param("id");
  const me = c.get("staff");
  if (id === me.id) {
    return c.json({ error: "Tidak bisa menonaktifkan atau menurunkan role akun sendiri." }, 400);
  }
  const body = await c.req.json().catch(() => null);
  const parsed = z
    .object({
      aktif: z.boolean().optional(),
      role: z.enum(["owner", "dapur"]).optional(),
    })
    .safeParse(body);
  if (!parsed.success) return c.json({ error: "Data staf tidak valid." }, 400);

  const sql = getSql(c.env);
  const rows = await sql`
    UPDATE staff
    SET aktif = coalesce(${parsed.data.aktif ?? null}, aktif),
        role = coalesce(${parsed.data.role ?? null}, role)
    WHERE id = ${id}::uuid
    RETURNING id, email, nama, role, aktif
  `;
  if (rows.length === 0) return c.json({ error: "Staf tidak ditemukan." }, 404);

  // Jika dinonaktifkan, cabut semua sesi aktifnya segera
  if (parsed.data.aktif === false) {
    await sql`DELETE FROM sessions WHERE staff_id = ${id}::uuid`;
  }
  return c.json({ staff: rows[0] });
});

adminRoutes.delete("/staff/:id", async (c) => {
  const id = c.req.param("id");
  const me = c.get("staff");
  if (id === me.id) return c.json({ error: "Tidak bisa menghapus akun sendiri." }, 400);
  const sql = getSql(c.env);
  await sql`DELETE FROM staff WHERE id = ${id}::uuid`;
  return c.json({ ok: true });
});

// =========================================================================
// 6. ANALITIK OMZET, EXPORT CSV, PENGUNJUNG, & BERSIHKAN BUKTI BAYAR
// =========================================================================

function rangeStartIso(range: string): string | null {
  if (range === "today") return wibDayStartIso();
  if (range === "7d") return wibDaysAgoStartIso(6);
  if (range === "30d") return wibDaysAgoStartIso(29);
  return null;
}

adminRoutes.get("/analytics", async (c) => {
  const rawRange = c.req.query("range") || "today";
  const range = (["today", "7d", "30d", "all"].includes(rawRange) ? rawRange : "today") as
    | "today"
    | "7d"
    | "30d"
    | "all";
  const since = rangeStartIso(range);
  const sql = getSql(c.env);

  const [summaryRows, topMenuRows, dailyRows, storageRows] = await Promise.all([
    since
      ? sql`
          SELECT
            count(*)::int AS total_orders,
            count(*) FILTER (WHERE status = 'selesai')::int AS completed_orders,
            count(*) FILTER (WHERE status = 'batal')::int AS cancelled_orders,
            coalesce(sum(total) FILTER (WHERE status <> 'batal'), 0)::int AS gross_revenue,
            coalesce(sum(diskon) FILTER (WHERE status <> 'batal'), 0)::int AS total_discount,
            coalesce(sum(ongkir) FILTER (WHERE status <> 'batal'), 0)::int AS total_ongkir,
            coalesce(sum(total) FILTER (WHERE status <> 'batal' AND metode_bayar = 'qris'), 0)::int AS qris_revenue,
            coalesce(sum(total) FILTER (WHERE status <> 'batal' AND metode_bayar = 'tunai'), 0)::int AS tunai_revenue
          FROM pesanan
          WHERE created_at >= ${since}::timestamptz
        `
      : sql`
          SELECT
            count(*)::int AS total_orders,
            count(*) FILTER (WHERE status = 'selesai')::int AS completed_orders,
            count(*) FILTER (WHERE status = 'batal')::int AS cancelled_orders,
            coalesce(sum(total) FILTER (WHERE status <> 'batal'), 0)::int AS gross_revenue,
            coalesce(sum(diskon) FILTER (WHERE status <> 'batal'), 0)::int AS total_discount,
            coalesce(sum(ongkir) FILTER (WHERE status <> 'batal'), 0)::int AS total_ongkir,
            coalesce(sum(total) FILTER (WHERE status <> 'batal' AND metode_bayar = 'qris'), 0)::int AS qris_revenue,
            coalesce(sum(total) FILTER (WHERE status <> 'batal' AND metode_bayar = 'tunai'), 0)::int AS tunai_revenue
          FROM pesanan
        `,
    since
      ? sql`
          SELECT pi.nama_snapshot AS nama,
                 sum(pi.qty)::int AS qty,
                 sum(pi.subtotal)::int AS revenue
          FROM pesanan_item pi
          JOIN pesanan p ON p.id = pi.pesanan_id
          WHERE p.status <> 'batal' AND p.created_at >= ${since}::timestamptz
          GROUP BY pi.nama_snapshot
          ORDER BY qty DESC, revenue DESC
          LIMIT 10
        `
      : sql`
          SELECT pi.nama_snapshot AS nama,
                 sum(pi.qty)::int AS qty,
                 sum(pi.subtotal)::int AS revenue
          FROM pesanan_item pi
          JOIN pesanan p ON p.id = pi.pesanan_id
          WHERE p.status <> 'batal'
          GROUP BY pi.nama_snapshot
          ORDER BY qty DESC, revenue DESC
          LIMIT 10
        `,
    since
      ? sql`
          SELECT to_char(created_at AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD') AS tanggal,
                 count(*) FILTER (WHERE status <> 'batal')::int AS orders,
                 coalesce(sum(total) FILTER (WHERE status <> 'batal'), 0)::int AS revenue
          FROM pesanan
          WHERE created_at >= ${since}::timestamptz
          GROUP BY 1
          ORDER BY 1 ASC
        `
      : sql`
          SELECT to_char(created_at AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD') AS tanggal,
                 count(*) FILTER (WHERE status <> 'batal')::int AS orders,
                 coalesce(sum(total) FILTER (WHERE status <> 'batal'), 0)::int AS revenue
          FROM pesanan
          GROUP BY 1
          ORDER BY 1 DESC
          LIMIT 30
        `,
    sql`
      SELECT
        count(*)::int AS total_files,
        coalesce(sum(size_bytes), 0)::int AS total_bytes,
        count(*) FILTER (WHERE kind = 'payment_proof')::int AS proof_files,
        coalesce(sum(size_bytes) FILTER (WHERE kind = 'payment_proof'), 0)::int AS proof_bytes,
        count(*) FILTER (WHERE kind = 'payment_proof' AND created_at < now() - interval '30 days')::int AS old_proof_files
      FROM media_files
    `,
  ]);

  const s = summaryRows[0] || {};
  const st = storageRows[0] || {};

  return c.json({
    range,
    total_orders: Number(s.total_orders || 0),
    completed_orders: Number(s.completed_orders || 0),
    cancelled_orders: Number(s.cancelled_orders || 0),
    gross_revenue: Number(s.gross_revenue || 0),
    total_discount: Number(s.total_discount || 0),
    total_ongkir: Number(s.total_ongkir || 0),
    qris_revenue: Number(s.qris_revenue || 0),
    tunai_revenue: Number(s.tunai_revenue || 0),
    top_menus: topMenuRows.map((r) => ({
      nama: String(r.nama),
      qty: Number(r.qty),
      revenue: Number(r.revenue),
    })),
    daily_series: dailyRows.map((r) => ({
      tanggal: String(r.tanggal),
      orders: Number(r.orders),
      revenue: Number(r.revenue),
    })),
    storage_stats: {
      total_files: Number(st.total_files || 0),
      total_bytes: Number(st.total_bytes || 0),
      proof_files: Number(st.proof_files || 0),
      proof_bytes: Number(st.proof_bytes || 0),
      old_proof_files: Number(st.old_proof_files || 0),
    },
  });
});

function csvCell(val: unknown): string {
  let str = String(val ?? "");
  // Cegah CSV formula injection di Excel/Sheets
  if (/^[=+\-@\t\r]/.test(str)) str = "'" + str;
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

adminRoutes.get("/export-csv", async (c) => {
  const range = c.req.query("range") || "30d";
  const since = rangeStartIso(range);
  const sql = getSql(c.env);

  const rows = since
    ? await sql`
        SELECT p.kode,
               to_char(p.created_at AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD HH24:MI') AS waktu_wib,
               p.nama, p.wa, p.metode_ambil, p.zona_ongkir_nama, p.metode_bayar,
               p.status_bayar, p.status, p.voucher_kode, p.subtotal, p.diskon, p.ongkir, p.total,
               p.catatan, p.alasan_batal,
               coalesce(string_agg(pi.nama_snapshot || ' x' || pi.qty, '; '), '') AS ringkasan_item
        FROM pesanan p
        LEFT JOIN pesanan_item pi ON pi.pesanan_id = p.id
        WHERE p.created_at >= ${since}::timestamptz
        GROUP BY p.id
        ORDER BY p.created_at DESC
      `
    : await sql`
        SELECT p.kode,
               to_char(p.created_at AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD HH24:MI') AS waktu_wib,
               p.nama, p.wa, p.metode_ambil, p.zona_ongkir_nama, p.metode_bayar,
               p.status_bayar, p.status, p.voucher_kode, p.subtotal, p.diskon, p.ongkir, p.total,
               p.catatan, p.alasan_batal,
               coalesce(string_agg(pi.nama_snapshot || ' x' || pi.qty, '; '), '') AS ringkasan_item
        FROM pesanan p
        LEFT JOIN pesanan_item pi ON pi.pesanan_id = p.id
        GROUP BY p.id
        ORDER BY p.created_at DESC
      `;

  const headers = [
    "Kode",
    "Waktu WIB",
    "Nama",
    "No WA",
    "Metode",
    "Zona Ongkir",
    "Bayar",
    "Status Bayar",
    "Status Pesanan",
    "Voucher",
    "Subtotal",
    "Diskon",
    "Ongkir",
    "Total",
    "Item",
    "Catatan",
    "Alasan Batal",
  ];
  const lines = [
    headers.map(csvCell).join(","),
    ...rows.map((r) =>
      [
        r.kode,
        r.waktu_wib,
        r.nama,
        r.wa,
        r.metode_ambil,
        r.zona_ongkir_nama || "",
        r.metode_bayar,
        r.status_bayar,
        r.status,
        r.voucher_kode || "",
        r.subtotal,
        r.diskon,
        r.ongkir,
        r.total,
        r.ringkasan_item,
        r.catatan || "",
        r.alasan_batal || "",
      ]
        .map(csvCell)
        .join(","),
    ),
  ];

  return new Response("\uFEFF" + lines.join("\r\n"), {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="rekap-terasmbun-${range}.csv"`,
      "Cache-Control": "no-store",
    },
  });
});

adminRoutes.get("/visitors", async (c) => {
  const sql = getSql(c.env);
  const rows = await sql`
    SELECT device_id, halaman_terakhir, perangkat, jumlah,
           kunjungan_pertama, kunjungan_terakhir
    FROM kunjungan
    ORDER BY kunjungan_terakhir DESC
    LIMIT 300
  `;
  const totalHits = rows.reduce((acc, r) => acc + Number(r.jumlah || 1), 0);
  return c.json({
    visitors: rows,
    total_devices: rows.length,
    total_hits: totalHits,
  });
});

adminRoutes.post("/cleanup-proofs", async (c) => {
  const sql = getSql(c.env);
  const deleted = await sql`
    DELETE FROM media_files m
    WHERE m.kind = 'payment_proof'
      AND m.created_at < now() - interval '30 days'
      AND NOT EXISTS (
        SELECT 1 FROM pesanan p
        WHERE p.bukti_bayar_media_id = m.id
          AND p.status NOT IN ('selesai', 'batal')
      )
    RETURNING id, size_bytes
  `;
  const freedBytes = deleted.reduce((s, r) => s + Number(r.size_bytes || 0), 0);
  return c.json({ ok: true, deleted_count: deleted.length, freed_bytes: freedBytes });
});
