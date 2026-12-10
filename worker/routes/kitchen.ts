import { Hono } from "hono";
import { z } from "zod";
import { requireStaff, type AppEnv } from "../lib/auth";
import { getSql, withTransaction } from "../lib/db";
import { servePrivateProof } from "../lib/media";
import { broadcastHub } from "../lib/notify";
import { hydrateOrders, loadMenusWithOptions, loadStoreSettings } from "../lib/orders";
import { wibDayStartIso } from "../lib/store";

export const kitchenRoutes = new Hono<AppEnv>();

kitchenRoutes.use("*", requireStaff);

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// ── GET /api/kitchen/orders?date=today|all|YYYY-MM-DD&q=... ──
kitchenRoutes.get("/orders", async (c) => {
  const dateParam = c.req.query("date") || "today";
  const q = (c.req.query("q") || "").trim();
  const sql = getSql(c.env);

  let rows: Record<string, unknown>[];
  if (dateParam === "all") {
    if (q) {
      const pattern = `%${q}%`;
      rows = await sql`
        SELECT * FROM pesanan
        WHERE kode ILIKE ${pattern} OR nama ILIKE ${pattern} OR wa ILIKE ${pattern}
        ORDER BY created_at DESC
        LIMIT 200
      `;
    } else {
      rows = await sql`
        SELECT * FROM pesanan
        ORDER BY created_at DESC
        LIMIT 200
      `;
    }
  } else {
    const startIso = wibDayStartIso(dateParam === "today" ? undefined : dateParam);
    const endIso =
      dateParam === "today"
        ? null
        : new Date(new Date(startIso).getTime() + 86_400_000).toISOString();

    if (q) {
      const pattern = `%${q}%`;
      rows = endIso
        ? await sql`
            SELECT * FROM pesanan
            WHERE created_at >= ${startIso}::timestamptz
              AND created_at < ${endIso}::timestamptz
              AND (kode ILIKE ${pattern} OR nama ILIKE ${pattern} OR wa ILIKE ${pattern})
            ORDER BY created_at DESC
            LIMIT 200
          `
        : await sql`
            SELECT * FROM pesanan
            WHERE created_at >= ${startIso}::timestamptz
              AND (kode ILIKE ${pattern} OR nama ILIKE ${pattern} OR wa ILIKE ${pattern})
            ORDER BY created_at DESC
            LIMIT 200
          `;
    } else {
      rows = endIso
        ? await sql`
            SELECT * FROM pesanan
            WHERE created_at >= ${startIso}::timestamptz
              AND created_at < ${endIso}::timestamptz
            ORDER BY created_at DESC
            LIMIT 200
          `
        : await sql`
            SELECT * FROM pesanan
            WHERE created_at >= ${startIso}::timestamptz
            ORDER BY created_at DESC
            LIMIT 200
          `;
    }
  }

  const [orders, settings] = await Promise.all([
    hydrateOrders(c.env, rows, true),
    loadStoreSettings(c.env),
  ]);

  return c.json({ orders, settings });
});

// ── PATCH /api/kitchen/orders/:id/status ──
const statusSchema = z.object({
  status: z.enum(["menunggu", "dibuat", "siap", "diantar", "selesai", "batal"]),
  alasan_batal: z.string().trim().max(250).optional(),
});

kitchenRoutes.patch("/orders/:id/status", async (c) => {
  const id = c.req.param("id");
  if (!UUID_RE.test(id)) return c.json({ error: "ID pesanan tidak valid." }, 400);

  const body = await c.req.json().catch(() => null);
  const parsed = statusSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "Status pesanan tidak valid." }, 400);
  }

  const { status, alasan_batal } = parsed.data;
  if (status === "batal" && !alasan_batal) {
    return c.json({ error: "Isi alasan pembatalan pesanan dulu ya." }, 400);
  }

  try {
    const updated = await withTransaction(c.env, async (client) => {
      const curRes = await client.query(
        `SELECT id, kode, tracking_token, status, status_bayar, stok_dikembalikan
         FROM pesanan
         WHERE id = $1::uuid
         FOR UPDATE`,
        [id],
      );
      if (curRes.rows.length === 0) {
        throw new Error("Pesanan tidak ditemukan.");
      }
      const cur = curRes.rows[0];

      // Jika dibatalkan & stok belum dikembalikan -> kembalikan stok menu berstok angka!
      let restored = Boolean(cur.stok_dikembalikan);
      if (status === "batal" && !restored) {
        const itemsRes = await client.query(
          `SELECT menu_id, sum(qty)::int AS total_qty
           FROM pesanan_item
           WHERE pesanan_id = $1::uuid AND menu_id IS NOT NULL
           GROUP BY menu_id`,
          [id],
        );
        for (const it of itemsRes.rows) {
          await client.query(
            `UPDATE menu
             SET stok = CASE WHEN stok IS NOT NULL THEN stok + $1 ELSE NULL END,
                 updated_at = now()
             WHERE id = $2`,
            [Number(it.total_qty), Number(it.menu_id)],
          );
        }
        restored = true;
      }

      const upd = await client.query(
        `UPDATE pesanan
         SET status = $1,
             alasan_batal = CASE WHEN $1 = 'batal' THEN $2 ELSE NULL END,
             stok_dikembalikan = $3,
             updated_at = now()
         WHERE id = $4::uuid
         RETURNING *`,
        [status, alasan_batal || null, restored, id],
      );
      return upd.rows[0];
    });

    const [hydrated] = await hydrateOrders(c.env, [updated], true);

    broadcastHub(
      c.env,
      c.executionCtx,
      ["kitchen", `order:${String(updated.tracking_token)}`],
      {
        type: "order_updated",
        order_id: hydrated.id,
        kode: hydrated.kode,
        status: hydrated.status,
        status_bayar: hydrated.status_bayar,
      },
    );

    return c.json({ order: hydrated });
  } catch (err) {
    return c.json(
      { error: err instanceof Error ? err.message : "Gagal mengubah status pesanan." },
      400,
    );
  }
});

// ── PATCH /api/kitchen/orders/:id/payment ──
const paymentSchema = z.object({
  status_bayar: z.enum(["belum_bayar", "menunggu_verifikasi", "lunas"]),
});

kitchenRoutes.patch("/orders/:id/payment", async (c) => {
  const id = c.req.param("id");
  if (!UUID_RE.test(id)) return c.json({ error: "ID pesanan tidak valid." }, 400);

  const body = await c.req.json().catch(() => null);
  const parsed = paymentSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: "Status pembayaran tidak valid." }, 400);

  const sql = getSql(c.env);
  const rows = await sql`
    UPDATE pesanan
    SET status_bayar = ${parsed.data.status_bayar}, updated_at = now()
    WHERE id = ${id}::uuid
    RETURNING *
  `;
  if (rows.length === 0) return c.json({ error: "Pesanan tidak ditemukan." }, 404);

  const [hydrated] = await hydrateOrders(c.env, rows, true);
  broadcastHub(
    c.env,
    c.executionCtx,
    ["kitchen", `order:${String(rows[0].tracking_token)}`],
    {
      type: "payment_updated",
      order_id: hydrated.id,
      kode: hydrated.kode,
      status: hydrated.status,
      status_bayar: hydrated.status_bayar,
    },
  );

  return c.json({ order: hydrated });
});

// ── PATCH /api/kitchen/orders/:id/ongkir (Finalisasi ongkir zona "Konfirmasi Admin") ──
const ongkirSchema = z.object({
  ongkir: z.number().int().min(0).max(500_000),
});

kitchenRoutes.patch("/orders/:id/ongkir", async (c) => {
  const id = c.req.param("id");
  if (!UUID_RE.test(id)) return c.json({ error: "ID pesanan tidak valid." }, 400);

  const body = await c.req.json().catch(() => null);
  const parsed = ongkirSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: "Nominal ongkir tidak valid." }, 400);

  const sql = getSql(c.env);
  const rows = await sql`
    UPDATE pesanan
    SET ongkir = ${parsed.data.ongkir},
        ongkir_perlu_konfirmasi = false,
        total = GREATEST(0, subtotal - diskon + ${parsed.data.ongkir}),
        updated_at = now()
    WHERE id = ${id}::uuid
    RETURNING *
  `;
  if (rows.length === 0) return c.json({ error: "Pesanan tidak ditemukan." }, 404);

  const [hydrated] = await hydrateOrders(c.env, rows, true);
  broadcastHub(
    c.env,
    c.executionCtx,
    ["kitchen", `order:${String(rows[0].tracking_token)}`],
    {
      type: "order_updated",
      order_id: hydrated.id,
      kode: hydrated.kode,
      status: hydrated.status,
      status_bayar: hydrated.status_bayar,
    },
  );

  return c.json({ order: hydrated });
});

// ── GET /api/kitchen/proof/:id (Bukti bayar privat khusus staf) ──
kitchenRoutes.get("/proof/:id", async (c) => {
  return servePrivateProof(c, c.req.param("id"));
});

// ── GET /api/kitchen/menus & PATCH /api/kitchen/menus/:id/stock (Toggle cepat stok dari Dapur) ──
kitchenRoutes.get("/menus", async (c) => {
  const menus = await loadMenusWithOptions(c.env);
  return c.json({ menus });
});

const quickStockSchema = z.object({
  tersedia: z.boolean().optional(),
  stok: z.number().int().min(0).max(10_000).nullable().optional(),
});

kitchenRoutes.patch("/menus/:id/stock", async (c) => {
  const id = Number(c.req.param("id"));
  if (!Number.isInteger(id) || id <= 0) return c.json({ error: "ID menu tidak valid." }, 400);

  const body = await c.req.json().catch(() => null);
  const parsed = quickStockSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: "Data stok tidak valid." }, 400);

  const sql = getSql(c.env);
  const cur = await sql`SELECT tersedia, stok FROM menu WHERE id = ${id} LIMIT 1`;
  if (cur.length === 0) return c.json({ error: "Menu tidak ditemukan." }, 404);

  const nextTersedia = parsed.data.tersedia !== undefined ? parsed.data.tersedia : Boolean(cur[0].tersedia);
  const nextStok = parsed.data.stok !== undefined ? parsed.data.stok : (cur[0].stok != null ? Number(cur[0].stok) : null);

  await sql`
    UPDATE menu
    SET tersedia = ${nextTersedia}, stok = ${nextStok}, updated_at = now()
    WHERE id = ${id}
  `;

  broadcastHub(c.env, c.executionCtx, ["kitchen"], { type: "menu_updated" });
  return c.json({ ok: true, id, tersedia: nextTersedia, stok: nextStok });
});
