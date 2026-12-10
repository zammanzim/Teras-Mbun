// ============================================================
// scripts/migrate-from-supabase.mjs
// Migrasi 1x jalan dari Supabase e-learniz-v3 (skema terasmbun) -> Neon:
//   - Semua menu (termasuk foto menu yang diunduh ke tabel media_files)
//   - Info warung (wa_penjual, foto QRIS, foto cover)
//   - Opsional: data kunjungan (134 baris) bila OLD_SUPABASE_PIN diisi
//
// Cara pakai:
//   npm run db:migrate-supabase
//   (atau OLD_SUPABASE_PIN=xxxx npm run db:migrate-supabase untuk ikut bawa data kunjungan)
// ============================================================
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { neon } from "@neondatabase/serverless";

const OLD_SUPABASE_URL =
  process.env.OLD_SUPABASE_URL || "https://vttmwtlqzbbiaromohrp.supabase.co";
const OLD_SUPABASE_ANON_KEY =
  process.env.OLD_SUPABASE_ANON_KEY ||
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZ0dG13dGxxemJiaWFyb21vaHJwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjUyNjg4NTMsImV4cCI6MjA4MDg0NDg1M30.16SwOEqD5ZNAgk1oWhLrL41Eqw4kkeAKTyHxkSqmpiY";

function loadDevVars() {
  const file = path.resolve(process.cwd(), ".dev.vars");
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq < 1) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
    if (!process.env[key]) process.env[key] = val;
  }
}

async function rpcOld(fn, body = {}) {
  const res = await fetch(`${OLD_SUPABASE_URL}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: {
      apikey: OLD_SUPABASE_ANON_KEY,
      Authorization: `Bearer ${OLD_SUPABASE_ANON_KEY}`,
      "Content-Type": "application/json",
      "Content-Profile": "terasmbun",
      "Accept-Profile": "terasmbun",
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    throw new Error(`RPC ${fn} gagal (${res.status}): ${await res.text()}`);
  }
  return res.json();
}

function detectMime(buf) {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return "image/jpeg";
  }
  if (
    buf.length >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47
  ) {
    return "image/png";
  }
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }
  return null;
}

async function downloadAndSaveMedia(sql, url, kind) {
  if (!url) return null;
  try {
    const res = await fetch(url);
    if (!res.ok) {
      console.warn(`  ! Gagal unduh ${url} (${res.status})`);
      return null;
    }
    const buf = Buffer.from(await res.arrayBuffer());
    const mime = detectMime(buf);
    if (!mime) {
      console.warn(`  ! Format gambar tidak didukung: ${url}`);
      return null;
    }
    if (buf.length > 524288) {
      console.warn(`  ! Lewati ${url} (${Math.round(buf.length / 1024)} KB > 512 KB) — unggah ulang lewat Admin agar terkompresi.`);
      return null;
    }
    const sha256 = crypto.createHash("sha256").update(buf).digest("hex");
    const existing = await sql`
      SELECT id FROM media_files WHERE sha256 = ${sha256} AND kind = ${kind} LIMIT 1
    `;
    if (existing.length > 0) return existing[0].id;

    const inserted = await sql`
      INSERT INTO media_files (kind, content_type, data, size_bytes, sha256)
      VALUES (${kind}, ${mime}, ${buf}, ${buf.length}, ${sha256})
      RETURNING id
    `;
    return inserted[0].id;
  } catch (err) {
    console.warn(`  ! Error unduh ${url}:`, err.message);
    return null;
  }
}

loadDevVars();

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error("ERROR: DATABASE_URL belum diisi di .dev.vars atau environment.");
  process.exit(1);
}

const sql = neon(databaseUrl);

console.log("1/3 Mengambil daftar menu dari Supabase lama...");
const oldMenus = await rpcOld("daftar_menu");
console.log(`  Ditemukan ${oldMenus.length} menu.`);

let insertedMenus = 0;
for (const m of oldMenus) {
  // Rapikan typo kategori lama "maknan_berkuah" -> "makanan_berkuah"
  const rawKat = String(m.kategori || "makanan").trim().toLowerCase();
  const kategori = rawKat === "maknan_berkuah" ? "makanan_berkuah" : rawKat;
  const bisaPedas = kategori !== "minuman";

  const exists = await sql`
    SELECT id FROM menu WHERE lower(nama) = lower(${m.nama}) LIMIT 1
  `;
  if (exists.length > 0) {
    console.log(`  - Lewati "${m.nama}" (sudah ada di Neon)`);
    continue;
  }

  const mediaId = m.gambar ? await downloadAndSaveMedia(sql, m.gambar, "menu") : null;
  await sql`
    INSERT INTO menu (nama, harga, kategori, deskripsi, urutan, tersedia, bisa_pedas, media_id)
    VALUES (
      ${m.nama},
      ${Number(m.harga) || 0},
      ${kategori},
      ${m.deskripsi || null},
      ${Number(m.urutan) || 0},
      ${m.tersedia !== false},
      ${bisaPedas},
      ${mediaId}
    )
  `;
  insertedMenus++;
  console.log(`  + Migrasi menu: ${m.nama} (${kategori})${mediaId ? " [dengan foto]" : ""}`);
}
console.log(`  Total menu baru masuk Neon: ${insertedMenus}`);

console.log("2/3 Mengambil pengaturan warung (WA, QRIS, foto latar)...");
const oldInfo = await rpcOld("info_warung");
const qrisMediaId = oldInfo.qris ? await downloadAndSaveMedia(sql, oldInfo.qris, "qris") : null;
const coverMediaId = oldInfo.bg ? await downloadAndSaveMedia(sql, oldInfo.bg, "cover") : null;

const currentSetting = await sql`SELECT value FROM settings WHERE key = 'store_config' LIMIT 1`;
if (currentSetting.length > 0) {
  const cfg = { ...currentSetting[0].value };
  if (oldInfo.wa_penjual && oldInfo.wa_penjual !== "6200000000000") {
    cfg.wa_penjual = oldInfo.wa_penjual;
  }
  if (qrisMediaId) cfg.qris_media_id = qrisMediaId;
  if (coverMediaId) cfg.cover_media_id = coverMediaId;
  await sql`
    UPDATE settings SET value = ${JSON.stringify(cfg)}::jsonb, updated_at = now()
    WHERE key = 'store_config'
  `;
  console.log("  Pengaturan warung diperbarui (WA/QRIS/Cover).");
}

const oldPin = process.env.OLD_SUPABASE_PIN || "";
if (oldPin) {
  console.log("3/3 Mengambil data kunjungan lama dari Supabase...");
  const visitors = await rpcOld("daftar_kunjungan", { p_pin: oldPin });
  if (Array.isArray(visitors) && visitors.length > 0) {
    let count = 0;
    for (const v of visitors) {
      if (!v.device_id) continue;
      await sql`
        INSERT INTO kunjungan (device_id, halaman_terakhir, perangkat, jumlah, kunjungan_pertama, kunjungan_terakhir)
        VALUES (
          ${String(v.device_id).slice(0, 64)},
          ${String(v.halaman_terakhir || "/").slice(0, 200)},
          ${String(v.perangkat || "").slice(0, 300)},
          ${Math.max(1, Number(v.jumlah) || 1)},
          ${v.kunjungan_pertama || new Date().toISOString()},
          ${v.kunjungan_terakhir || new Date().toISOString()}
        )
        ON CONFLICT (device_id) DO NOTHING
      `;
      count++;
    }
    console.log(`  Berhasil migrasi ${count} data kunjungan.`);
  } else {
    console.log("  Tidak ada data kunjungan (atau OLD_SUPABASE_PIN tidak cocok).");
  }
} else {
  console.log("3/3 Lewati migrasi kunjungan (set OLD_SUPABASE_PIN=... jika ingin ikut memindahkan 134 data kunjungan).");
}

console.log("Migrasi dari Supabase -> Neon selesai!");
