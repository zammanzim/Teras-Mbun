import { Hono } from "hono";
import { z } from "zod";
import {
  formatWaDisplay,
  normalizeWa,
  type MenuOptionChoice,
  type SelectedOptionSnapshot,
  type Voucher,
} from "../../shared/types";
import type { AppEnv } from "../lib/auth";
import { generateOrderCode } from "../lib/crypto";
import { getSql, withTransaction } from "../lib/db";
import { saveImageToNeon, servePublicMedia } from "../lib/media";
import { broadcastHub } from "../lib/notify";
import {
  computeVoucherDiscount,
  hydrateOrders,
  loadDeliveryZones,
  loadMenusWithOptions,
  loadStoreSettings,
} from "../lib/orders";
import { computeStoreStatus } from "../lib/store";

export const publicRoutes = new Hono<AppEnv>();

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// ── GET /api/storefront ──
publicRoutes.get("/storefront", async (c) => {
  const [settings, menus, zones] = await Promise.all([
    loadStoreSettings(c.env),
    loadMenusWithOptions(c.env),
    loadDeliveryZones(c.env, true),
  ]);
  const store_status = computeStoreStatus(settings);
  return c.json({ settings, store_status, menus, zones });
});

// ── GET /api/media/:id (Edge-cached publik: menu, qris, cover) ──
publicRoutes.get("/media/:id", async (c) => {
  return servePublicMedia(c, c.req.param("id"));
});

// ── POST /api/vouchers/validate ──
const voucherCheckSchema = z.object({
  kode: z.string().trim().min(1).max(40),
  subtotal: z.number().int().min(0).max(100_000_000),
});

publicRoutes.post("/vouchers/validate", async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = voucherCheckSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ valid: false, error: "Kode voucher tidak valid." }, 400);
  }

  const kode = parsed.data.kode.toUpperCase();
  const sql = getSql(c.env);
  const rows = await sql`
    SELECT id, kode, deskripsi, tipe, nilai, min_belanja, maks_potongan,
           kuota, terpakai, berlaku_sampai, aktif
    FROM voucher
    WHERE upper(kode) = ${kode}
    LIMIT 1
  `;
  if (rows.length === 0) {
    return c.json({ valid: false, error: "Kode voucher tidak ditemukan." }, 404);
  }

  const r = rows[0];
  const voucher: Voucher = {
    id: Number(r.id),
    kode: String(r.kode),
    deskripsi: r.deskripsi != null ? String(r.deskripsi) : null,
    tipe: r.tipe === "percent" ? "percent" : "fixed",
    nilai: Number(r.nilai),
    min_belanja: Number(r.min_belanja || 0),
    maks_potongan: r.maks_potongan != null ? Number(r.maks_potongan) : null,
    kuota: r.kuota != null ? Number(r.kuota) : null,
    terpakai: Number(r.terpakai || 0),
    berlaku_sampai: r.berlaku_sampai ? String(r.berlaku_sampai) : null,
    aktif: Boolean(r.aktif),
  };

  const evalRes = computeVoucherDiscount(voucher, parsed.data.subtotal);
  if (!evalRes.valid) {
    return c.json({ valid: false, error: evalRes.reason }, 400);
  }

  return c.json({
    valid: true,
    kode: voucher.kode,
    deskripsi: voucher.deskripsi,
    diskon: evalRes.discount,
  });
});

// ── POST /api/orders (Transaksi atomik + validasi harga, stok, zona, voucher di server) ──
const orderItemInputSchema = z.object({
  menu_id: z.number().int().positive(),
  qty: z.number().int().min(1).max(50),
  level_pedas: z.number().int().min(0).max(10).default(0),
  selected_options: z
    .array(
      z.object({
        group_id: z.number().int().positive(),
        choice_ids: z.array(z.string().min(1).max(60)).max(20),
      }),
    )
    .max(20)
    .default([]),
  catatan_item: z.string().trim().max(150).optional().default(""),
});

const createOrderSchema = z.object({
  nama: z.string().trim().min(1, "Isi nama dulu ya.").max(80),
  wa: z.string().trim().min(8, "Isi nomor WhatsApp dulu ya.").max(25),
  metode_ambil: z.enum(["delivery", "pickup", "dine_in"]),
  nomor_meja: z.string().trim().max(20).optional().default(""),
  alamat: z.string().trim().max(300).optional().default(""),
  zona_ongkir_id: z.number().int().positive().nullable().optional(),
  metode_bayar: z.enum(["qris", "tunai"]),
  kapan: z.enum(["sekarang", "terjadwal"]).default("sekarang"),
  waktu_teks: z.string().trim().max(100).optional().default(""),
  voucher_kode: z.string().trim().max(40).optional().default(""),
  catatan: z.string().trim().max(300).optional().default(""),
  items: z.array(orderItemInputSchema).min(1, "Keranjang masih kosong.").max(40),
});

publicRoutes.post("/orders", async (c) => {
  const rawBody = await c.req.json().catch(() => null);
  const parsed = createOrderSchema.safeParse(rawBody);
  if (!parsed.success) {
    const msg = parsed.error.issues[0]?.message || "Data pesanan belum lengkap.";
    return c.json({ error: msg }, 400);
  }
  const input = parsed.data;

  // Normalisasi & validasi nomor WA Indonesia
  const waDigits = normalizeWa(input.wa);
  if (!/^08\d{8,13}$/.test(waDigits)) {
    return c.json({ error: "Format nomor WhatsApp belum benar (contoh: 0812-3456-7890)." }, 400);
  }
  const waFormatted = formatWaDisplay(waDigits);

  // Cek status warung & mode penerimaan aktif
  const settings = await loadStoreSettings(c.env);
  const storeStatus = computeStoreStatus(settings);

  if (storeStatus.effective_mode === "closed") {
    return c.json({ error: "Maaf, Teras Mbun sedang tutup sementara." }, 400);
  }
  if (input.kapan === "sekarang" && !storeStatus.can_order_now) {
    return c.json(
      { error: "Saat ini hanya menerima Pre-Order / jadwal kirim. Silakan pilih waktu terjadwal." },
      400,
    );
  }
  if (input.kapan === "terjadwal" && !input.waktu_teks.trim()) {
    return c.json({ error: "Tulis tanggal / jam pesanan terjadwal dulu ya." }, 400);
  }
  if (!settings.fulfillment_modes[input.metode_ambil]) {
    return c.json({ error: "Metode penerimaan yang dipilih sedang tidak aktif." }, 400);
  }
  if (input.metode_ambil === "delivery") {
    if (!input.alamat.trim()) {
      return c.json({ error: "Isi alamat lengkap untuk pengantaran." }, 400);
    }
    if (!input.zona_ongkir_id) {
      return c.json({ error: "Pilih zona jarak ongkir terlebih dahulu." }, 400);
    }
  }

  try {
    const created = await withTransaction(c.env, async (client) => {
      // 1. Kunci baris menu yang dipesan (anti race-condition stok)
      const uniqueMenuIds = [...new Set(input.items.map((i) => i.menu_id))];
      const menuRes = await client.query(
        `SELECT id, nama, harga, tersedia, bisa_pedas, maks_level_pedas, stok
         FROM menu
         WHERE id = ANY($1::bigint[])
         FOR UPDATE`,
        [uniqueMenuIds],
      );
      const menuMap = new Map<number, Record<string, unknown>>();
      for (const row of menuRes.rows) {
        menuMap.set(Number(row.id), row);
      }

      // 2. Ambil seluruh opsi menu terkait
      const opsiRes = await client.query(
        `SELECT id, menu_id, nama, tipe, wajib, pilihan
         FROM menu_opsi
         WHERE menu_id = ANY($1::bigint[])
         ORDER BY urutan ASC, id ASC`,
        [uniqueMenuIds],
      );
      const opsiByMenu = new Map<number, Record<string, unknown>[]>();
      for (const row of opsiRes.rows) {
        const mid = Number(row.menu_id);
        const list = opsiByMenu.get(mid) || [];
        list.push(row);
        opsiByMenu.set(mid, list);
      }

      // 3. Validasi ketersediaan, stok kumulatif per menu, opsi, dan hitung subtotal server-side
      const qtyPerMenu = new Map<number, number>();
      for (const it of input.items) {
        qtyPerMenu.set(it.menu_id, (qtyPerMenu.get(it.menu_id) || 0) + it.qty);
      }
      for (const [mid, totalQty] of qtyPerMenu.entries()) {
        const m = menuMap.get(mid);
        if (!m || !m.tersedia) {
          throw new Error(`Menu "${m ? String(m.nama) : `#${mid}`}" sedang tidak tersedia.`);
        }
        if (totalQty > 50) {
          throw new Error(`Maksimal 50 porsi per menu ("${String(m.nama)}").`);
        }
        if (m.stok != null && Number(m.stok) < totalQty) {
          const sisa = Number(m.stok);
          throw new Error(
            sisa <= 0
              ? `Maaf, stok "${String(m.nama)}" baru saja habis.`
              : `Stok "${String(m.nama)}" tinggal ${sisa} porsi.`,
          );
        }
      }

      let subtotal = 0;
      const preparedItems: Array<{
        menu_id: number;
        nama_snapshot: string;
        harga_satuan: number;
        qty: number;
        level_pedas: number;
        opsi_terpilih: SelectedOptionSnapshot[];
        catatan_item: string | null;
        subtotal: number;
      }> = [];

      for (const it of input.items) {
        const m = menuMap.get(it.menu_id)!;
        const basePrice = Number(m.harga);
        const groups = opsiByMenu.get(it.menu_id) || [];
        const selectedByGroup = new Map<number, string[]>();
        for (const so of it.selected_options) {
          selectedByGroup.set(so.group_id, so.choice_ids);
        }

        const opsiSnapshot: SelectedOptionSnapshot[] = [];
        let extraPrice = 0;

        for (const g of groups) {
          const gid = Number(g.id);
          const tipe = g.tipe === "multi" ? "multi" : "single";
          const wajib = Boolean(g.wajib);
          const rawChoices = Array.isArray(g.pilihan) ? (g.pilihan as MenuOptionChoice[]) : [];
          const choiceMap = new Map(rawChoices.map((ch) => [String(ch.id), ch]));
          const pickedIds = [...new Set(selectedByGroup.get(gid) || [])].filter((id) =>
            choiceMap.has(id),
          );

          if (wajib && pickedIds.length === 0) {
            throw new Error(`Pilih "${String(g.nama)}" untuk ${String(m.nama)} dulu ya.`);
          }
          if (tipe === "single" && pickedIds.length > 1) {
            throw new Error(`"${String(g.nama)}" hanya boleh pilih 1 opsi.`);
          }

          for (const cid of pickedIds) {
            const ch = choiceMap.get(cid)!;
            const add = Math.max(0, Number(ch.harga_tambah || 0));
            extraPrice += add;
            opsiSnapshot.push({
              grup: String(g.nama),
              pilihan: String(ch.nama),
              harga_tambah: add,
            });
          }
        }

        const unitPrice = basePrice + extraPrice;
        const lineTotal = unitPrice * it.qty;
        subtotal += lineTotal;

        const maxPedas = Number(m.maks_level_pedas || 5);
        const levelPedas = m.bisa_pedas ? Math.max(0, Math.min(maxPedas, it.level_pedas)) : 0;

        preparedItems.push({
          menu_id: it.menu_id,
          nama_snapshot: String(m.nama),
          harga_satuan: unitPrice,
          qty: it.qty,
          level_pedas: levelPedas,
          opsi_terpilih: opsiSnapshot,
          catatan_item: it.catatan_item.trim() || null,
          subtotal: lineTotal,
        });
      }

      // 4. Potong stok atomik untuk menu berstok angka
      for (const [mid, totalQty] of qtyPerMenu.entries()) {
        const m = menuMap.get(mid)!;
        if (m.stok != null) {
          await client.query(`UPDATE menu SET stok = stok - $1, updated_at = now() WHERE id = $2`, [
            totalQty,
            mid,
          ]);
        }
      }

      // 5. Validasi & hitung ongkir zona (jika delivery)
      let ongkir = 0;
      let zonaId: number | null = null;
      let zonaNama: string | null = null;
      let ongkirKonfirmasi = false;

      if (input.metode_ambil === "delivery") {
        const zRes = await client.query(
          `SELECT id, nama, tarif, perlu_konfirmasi
           FROM zona_ongkir
           WHERE id = $1 AND aktif = true
           LIMIT 1`,
          [input.zona_ongkir_id],
        );
        if (zRes.rows.length === 0) {
          throw new Error("Zona ongkir yang dipilih tidak ditemukan atau tidak aktif.");
        }
        const zRow = zRes.rows[0];
        zonaId = Number(zRow.id);
        zonaNama = String(zRow.nama);
        ongkir = Number(zRow.tarif || 0);
        ongkirKonfirmasi = Boolean(zRow.perlu_konfirmasi);
      }

      // 6. Validasi & pakai voucher secara atomik (jika diisi)
      let voucherKode: string | null = null;
      let diskon = 0;

      if (input.voucher_kode.trim()) {
        const vCode = input.voucher_kode.trim().toUpperCase();
        const vRes = await client.query(
          `SELECT id, kode, deskripsi, tipe, nilai, min_belanja, maks_potongan,
                  kuota, terpakai, berlaku_sampai, aktif
           FROM voucher
           WHERE upper(kode) = $1
           FOR UPDATE`,
          [vCode],
        );
        if (vRes.rows.length === 0) {
          throw new Error("Kode voucher tidak ditemukan.");
        }
        const vr = vRes.rows[0];
        const vObj: Voucher = {
          id: Number(vr.id),
          kode: String(vr.kode),
          deskripsi: vr.deskripsi != null ? String(vr.deskripsi) : null,
          tipe: vr.tipe === "percent" ? "percent" : "fixed",
          nilai: Number(vr.nilai),
          min_belanja: Number(vr.min_belanja || 0),
          maks_potongan: vr.maks_potongan != null ? Number(vr.maks_potongan) : null,
          kuota: vr.kuota != null ? Number(vr.kuota) : null,
          terpakai: Number(vr.terpakai || 0),
          berlaku_sampai: vr.berlaku_sampai ? String(vr.berlaku_sampai) : null,
          aktif: Boolean(vr.aktif),
        };
        const evalRes = computeVoucherDiscount(vObj, subtotal);
        if (!evalRes.valid) {
          throw new Error(evalRes.reason || "Voucher tidak bisa digunakan.");
        }
        diskon = evalRes.discount;
        voucherKode = vObj.kode;
        await client.query(`UPDATE voucher SET terpakai = terpakai + 1 WHERE id = $1`, [vObj.id]);
      }

      const total = Math.max(0, subtotal - diskon + ongkir);

      // 7. Insert pesanan dengan kode acak TM-XXXX (retry jika kebetulan bentrok)
      let orderRow: Record<string, unknown> | null = null;
      for (let attempt = 0; attempt < 5; attempt++) {
        const kode = generateOrderCode();
        try {
          const ins = await client.query(
            `INSERT INTO pesanan (
               kode, nama, wa, metode_ambil, nomor_meja, alamat,
               zona_ongkir_id, zona_ongkir_nama, ongkir_perlu_konfirmasi, ongkir,
               metode_bayar, kapan, waktu_teks, voucher_kode,
               subtotal, diskon, total, catatan
             )
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)
             RETURNING *`,
            [
              kode,
              input.nama,
              waFormatted,
              input.metode_ambil,
              input.metode_ambil === "dine_in" ? input.nomor_meja.trim() || null : null,
              input.metode_ambil === "delivery" ? input.alamat.trim() : null,
              zonaId,
              zonaNama,
              ongkirKonfirmasi,
              ongkir,
              input.metode_bayar,
              input.kapan,
              input.kapan === "terjadwal" ? input.waktu_teks.trim() : null,
              voucherKode,
              subtotal,
              diskon,
              total,
              input.catatan.trim() || null,
            ],
          );
          orderRow = ins.rows[0];
          break;
        } catch (err: unknown) {
          const pgCode = (err as { code?: string })?.code;
          if (pgCode === "23505" && attempt < 4) continue;
          throw err;
        }
      }
      if (!orderRow) throw new Error("Gagal membuat kode pesanan, silakan coba lagi.");

      // 8. Insert relasional pesanan_item
      for (const item of preparedItems) {
        await client.query(
          `INSERT INTO pesanan_item (
             pesanan_id, menu_id, nama_snapshot, harga_satuan, qty,
             level_pedas, opsi_terpilih, catatan_item, subtotal
           )
           VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9)`,
          [
            orderRow.id,
            item.menu_id,
            item.nama_snapshot,
            item.harga_satuan,
            item.qty,
            item.level_pedas,
            JSON.stringify(item.opsi_terpilih),
            item.catatan_item,
            item.subtotal,
          ],
        );
      }

      return { orderRow, preparedItems };
    });

    const [hydrated] = await hydrateOrders(c.env, [created.orderRow], true);

    // Push real-time ke seluruh layar Dapur tanpa perlu polling Neon!
    broadcastHub(c.env, c.executionCtx, ["kitchen"], {
      type: "order_created",
      order_id: hydrated.id,
      kode: hydrated.kode,
      status: hydrated.status,
      status_bayar: hydrated.status_bayar,
    });

    console.log(
      JSON.stringify({
        message: "order_created",
        kode: hydrated.kode,
        total: hydrated.total,
        metode_ambil: hydrated.metode_ambil,
        metode_bayar: hydrated.metode_bayar,
      }),
    );

    return c.json({ order: hydrated }, 201);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Gagal membuat pesanan.";
    return c.json({ error: message }, 400);
  }
});

// ── GET /api/orders/track (Privasi terjaga: wajib tracking_token ATAU kode + 4 digit akhir WA) ──
publicRoutes.get("/orders/track", async (c) => {
  const tokensParam = c.req.query("tokens");
  const tokenParam = c.req.query("token");
  const kodeParam = c.req.query("kode");
  const wa4Param = c.req.query("wa4");

  const sql = getSql(c.env);

  if (tokensParam || tokenParam) {
    const rawList = (tokensParam ? tokensParam.split(",") : [tokenParam || ""])
      .map((t) => t.trim())
      .filter((t) => UUID_RE.test(t))
      .slice(0, 20);

    if (rawList.length === 0) return c.json({ orders: [] });

    const rows = await sql`
      SELECT * FROM pesanan
      WHERE tracking_token = ANY(${rawList}::uuid[])
      ORDER BY created_at DESC
    `;
    const orders = await hydrateOrders(c.env, rows, true);
    return c.json({ orders });
  }

  if (kodeParam && wa4Param) {
    const kode = kodeParam.trim().toUpperCase().replace(/^#/, "");
    const wa4 = wa4Param.replace(/\D/g, "");
    if (!kode || wa4.length !== 4) {
      return c.json({ error: "Masukkan kode pesanan dan 4 digit terakhir nomor WA." }, 400);
    }

    const rows = await sql`
      SELECT * FROM pesanan
      WHERE upper(kode) = ${kode}
        AND right(regexp_replace(wa, '\D', '', 'g'), 4) = ${wa4}
      ORDER BY created_at DESC
      LIMIT 1
    `;
    if (rows.length === 0) {
      return c.json(
        { error: "Pesanan tidak ditemukan. Cek lagi kode pesanan dan 4 digit terakhir WA kamu." },
        404,
      );
    }
    const orders = await hydrateOrders(c.env, rows, true);
    return c.json({ orders });
  }

  return c.json({ error: "Parameter pelacakan diperlukan." }, 400);
});

// ── POST /api/orders/:token/proof (Upload bukti bayar QRIS terkompresi ke tabel media privat) ──
publicRoutes.post("/orders/:token/proof", async (c) => {
  const token = c.req.param("token");
  if (!UUID_RE.test(token)) {
    return c.json({ error: "Token pesanan tidak valid." }, 400);
  }

  const sql = getSql(c.env);
  const rows = await sql`
    SELECT id, kode, metode_bayar, status, status_bayar, bukti_bayar_media_id
    FROM pesanan
    WHERE tracking_token = ${token}::uuid
    LIMIT 1
  `;
  if (rows.length === 0) {
    return c.json({ error: "Pesanan tidak ditemukan." }, 404);
  }
  const order = rows[0];
  if (order.metode_bayar !== "qris") {
    return c.json({ error: "Pesanan ini tidak memakai metode QRIS." }, 400);
  }
  if (order.status === "batal") {
    return c.json({ error: "Pesanan yang dibatalkan tidak bisa unggah bukti bayar." }, 400);
  }
  if (order.status_bayar === "lunas") {
    return c.json({ error: "Pembayaran pesanan ini sudah dikonfirmasi Lunas." }, 400);
  }

  const formData = await c.req.formData().catch(() => null);
  const file = formData?.get("file");
  if (!file || !(file instanceof File)) {
    return c.json({ error: "Pilih file gambar bukti bayar dulu ya." }, 400);
  }

  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const saved = await saveImageToNeon(c.env, "payment_proof", bytes);
    const oldProofId = order.bukti_bayar_media_id ? String(order.bukti_bayar_media_id) : null;

    await sql`
      UPDATE pesanan
      SET bukti_bayar_media_id = ${saved.id}::uuid,
          status_bayar = 'menunggu_verifikasi',
          updated_at = now()
      WHERE id = ${String(order.id)}::uuid
    `;

    // Hapus file bukti lama jika pelanggan mengunggah ulang agar storage Neon tetap bersih
    if (oldProofId && oldProofId !== saved.id) {
      c.executionCtx.waitUntil(
        sql`DELETE FROM media_files WHERE id = ${oldProofId}::uuid AND kind = 'payment_proof'`.catch(
          () => {},
        ),
      );
    }

    broadcastHub(c.env, c.executionCtx, ["kitchen", `order:${token}`], {
      type: "payment_updated",
      order_id: String(order.id),
      kode: String(order.kode),
      status: String(order.status),
      status_bayar: "menunggu_verifikasi",
    });

    return c.json({
      ok: true,
      status_bayar: "menunggu_verifikasi",
      bukti_bayar_media_id: saved.id,
    });
  } catch (err) {
    return c.json(
      { error: err instanceof Error ? err.message : "Gagal mengunggah bukti bayar." },
      400,
    );
  }
});

// ── POST /api/visit (Throttled 1x/sesi dari browser) ──
const visitSchema = z.object({
  device_id: z.string().trim().min(6).max(64),
  halaman: z.string().trim().max(200).default("/"),
  perangkat: z.string().trim().max(300).default(""),
});

publicRoutes.post("/visit", async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = visitSchema.safeParse(body);
  if (!parsed.success) return c.json({ ok: false }, 400);

  const sql = getSql(c.env);
  await sql`
    INSERT INTO kunjungan (device_id, halaman_terakhir, perangkat)
    VALUES (${parsed.data.device_id}, ${parsed.data.halaman}, ${parsed.data.perangkat})
    ON CONFLICT (device_id) DO UPDATE
      SET halaman_terakhir = EXCLUDED.halaman_terakhir,
          perangkat = EXCLUDED.perangkat,
          jumlah = kunjungan.jumlah + 1,
          kunjungan_terakhir = now()
  `;
  return c.json({ ok: true });
});
