-- =========================================================================
-- TERAS MBUN v2 — Skema PostgreSQL (Neon Serverless)
-- Idempotent: aman dijalankan berulang kali tanpa menghapus data yang ada.
-- =========================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ── 1. Penyimpanan Media Terkompresi (Edge-Cached / Privat) ──────────────
CREATE TABLE IF NOT EXISTS media_files (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kind         TEXT NOT NULL CHECK (kind IN ('menu', 'qris', 'cover', 'payment_proof')),
  content_type TEXT NOT NULL CHECK (content_type IN ('image/jpeg', 'image/png', 'image/webp')),
  data         BYTEA NOT NULL,
  size_bytes   INTEGER NOT NULL CHECK (size_bytes > 0 AND size_bytes <= 524288),
  sha256       TEXT NOT NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_media_kind_created ON media_files (kind, created_at DESC);

-- ── 2. Staf, Sesi Login, Kode Undangan, & Rate-Limit Login ───────────────
CREATE TABLE IF NOT EXISTS staff (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email         TEXT NOT NULL UNIQUE,
  nama          TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role          TEXT NOT NULL CHECK (role IN ('owner', 'dapur')),
  aktif         BOOLEAN NOT NULL DEFAULT true,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  staff_id   UUID NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_sessions_staff ON sessions (staff_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions (expires_at);

CREATE TABLE IF NOT EXISTS staff_invites (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code       TEXT NOT NULL UNIQUE,
  role       TEXT NOT NULL CHECK (role IN ('owner', 'dapur')),
  note       TEXT,
  created_by UUID REFERENCES staff(id) ON DELETE SET NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at    TIMESTAMPTZ,
  used_by    UUID REFERENCES staff(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS login_attempts (
  id           BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  key          TEXT NOT NULL,
  attempted_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_login_attempts_key ON login_attempts (key, attempted_at DESC);

-- ── 3. Pengaturan Warung ─────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS settings (
  key        TEXT PRIMARY KEY,
  value      JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ── 4. Zona Ongkir ───────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS zona_ongkir (
  id               BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  nama             TEXT NOT NULL,
  deskripsi        TEXT,
  tarif            INTEGER NOT NULL DEFAULT 0 CHECK (tarif >= 0 AND tarif <= 1000000),
  perlu_konfirmasi BOOLEAN NOT NULL DEFAULT false,
  urutan           INTEGER NOT NULL DEFAULT 0,
  aktif            BOOLEAN NOT NULL DEFAULT true,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_zona_aktif_urutan ON zona_ongkir (aktif, urutan, id);

-- ── 5. Menu & Grup Opsi (Varian / Topping) ───────────────────────────────
CREATE TABLE IF NOT EXISTS menu (
  id               BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  nama             TEXT NOT NULL,
  harga            INTEGER NOT NULL CHECK (harga >= 0 AND harga <= 10000000),
  harga_coret      INTEGER CHECK (harga_coret IS NULL OR (harga_coret > 0 AND harga_coret <= 10000000)),
  kategori         TEXT NOT NULL DEFAULT 'makanan',
  deskripsi        TEXT,
  urutan           INTEGER NOT NULL DEFAULT 0,
  tersedia         BOOLEAN NOT NULL DEFAULT true,
  bisa_pedas       BOOLEAN NOT NULL DEFAULT false,
  maks_level_pedas SMALLINT NOT NULL DEFAULT 5 CHECK (maks_level_pedas BETWEEN 1 AND 10),
  stok             INTEGER CHECK (stok IS NULL OR stok >= 0),
  media_id         UUID REFERENCES media_files(id) ON DELETE SET NULL,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_menu_aktif_urutan ON menu (tersedia, urutan, id);

CREATE TABLE IF NOT EXISTS menu_opsi (
  id      BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  menu_id BIGINT NOT NULL REFERENCES menu(id) ON DELETE CASCADE,
  nama    TEXT NOT NULL,
  tipe    TEXT NOT NULL CHECK (tipe IN ('single', 'multi')),
  wajib   BOOLEAN NOT NULL DEFAULT false,
  urutan  INTEGER NOT NULL DEFAULT 0,
  pilihan JSONB NOT NULL DEFAULT '[]'::jsonb
);

CREATE INDEX IF NOT EXISTS idx_menu_opsi_menu ON menu_opsi (menu_id, urutan, id);

-- ── 6. Voucher / Kupon Diskon ────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS voucher (
  id             BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  kode           TEXT NOT NULL UNIQUE,
  deskripsi      TEXT,
  tipe           TEXT NOT NULL CHECK (tipe IN ('percent', 'fixed')),
  nilai          INTEGER NOT NULL CHECK (nilai > 0),
  min_belanja    INTEGER NOT NULL DEFAULT 0 CHECK (min_belanja >= 0),
  maks_potongan  INTEGER CHECK (maks_potongan IS NULL OR maks_potongan > 0),
  kuota          INTEGER CHECK (kuota IS NULL OR kuota > 0),
  terpakai       INTEGER NOT NULL DEFAULT 0 CHECK (terpakai >= 0),
  berlaku_sampai TIMESTAMPTZ,
  aktif          BOOLEAN NOT NULL DEFAULT true,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_voucher_aktif_kode ON voucher (aktif, kode);

-- ── 7. Pesanan & Item Pesanan Relasional ─────────────────────────────────
CREATE TABLE IF NOT EXISTS pesanan (
  id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kode                    TEXT NOT NULL UNIQUE,
  tracking_token          UUID NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  nama                    TEXT NOT NULL,
  wa                      TEXT NOT NULL,
  metode_ambil            TEXT NOT NULL CHECK (metode_ambil IN ('delivery', 'pickup', 'dine_in')),
  nomor_meja              TEXT,
  alamat                  TEXT,
  zona_ongkir_id          BIGINT REFERENCES zona_ongkir(id) ON DELETE SET NULL,
  zona_ongkir_nama        TEXT,
  ongkir_perlu_konfirmasi BOOLEAN NOT NULL DEFAULT false,
  ongkir                  INTEGER NOT NULL DEFAULT 0 CHECK (ongkir >= 0),
  metode_bayar            TEXT NOT NULL CHECK (metode_bayar IN ('qris', 'tunai')),
  status_bayar            TEXT NOT NULL DEFAULT 'belum_bayar' CHECK (status_bayar IN ('belum_bayar', 'menunggu_verifikasi', 'lunas')),
  bukti_bayar_media_id    UUID REFERENCES media_files(id) ON DELETE SET NULL,
  kapan                   TEXT NOT NULL DEFAULT 'sekarang' CHECK (kapan IN ('sekarang', 'terjadwal')),
  waktu_teks              TEXT,
  voucher_kode            TEXT,
  subtotal                INTEGER NOT NULL CHECK (subtotal >= 0),
  diskon                  INTEGER NOT NULL DEFAULT 0 CHECK (diskon >= 0),
  total                   INTEGER NOT NULL CHECK (total >= 0),
  catatan                 TEXT,
  status                  TEXT NOT NULL DEFAULT 'menunggu' CHECK (status IN ('menunggu', 'dibuat', 'siap', 'diantar', 'selesai', 'batal')),
  alasan_batal            TEXT,
  stok_dikembalikan       BOOLEAN NOT NULL DEFAULT false,
  created_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_pesanan_created_at ON pesanan (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_pesanan_status_created ON pesanan (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_pesanan_payment ON pesanan (status_bayar, created_at DESC);

CREATE TABLE IF NOT EXISTS pesanan_item (
  id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  pesanan_id    UUID NOT NULL REFERENCES pesanan(id) ON DELETE CASCADE,
  menu_id       BIGINT REFERENCES menu(id) ON DELETE SET NULL,
  nama_snapshot TEXT NOT NULL,
  harga_satuan  INTEGER NOT NULL CHECK (harga_satuan >= 0),
  qty           INTEGER NOT NULL CHECK (qty >= 1 AND qty <= 50),
  level_pedas   SMALLINT NOT NULL DEFAULT 0 CHECK (level_pedas BETWEEN 0 AND 10),
  opsi_terpilih JSONB NOT NULL DEFAULT '[]'::jsonb,
  catatan_item  TEXT,
  subtotal      INTEGER NOT NULL CHECK (subtotal >= 0)
);

CREATE INDEX IF NOT EXISTS idx_pesanan_item_pesanan ON pesanan_item (pesanan_id);

-- ── 8. Kunjungan Pengunjung (Throttled 1x/sesi) ──────────────────────────
CREATE TABLE IF NOT EXISTS kunjungan (
  device_id          TEXT PRIMARY KEY,
  halaman_terakhir   TEXT NOT NULL DEFAULT '/',
  perangkat          TEXT NOT NULL DEFAULT '',
  jumlah             INTEGER NOT NULL DEFAULT 1,
  kunjungan_pertama  TIMESTAMPTZ NOT NULL DEFAULT now(),
  kunjungan_terakhir TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_kunjungan_last ON kunjungan (kunjungan_terakhir DESC);

-- ── Seed Bawaan (Idempotent) ─────────────────────────────────────────────
INSERT INTO settings (key, value)
VALUES (
  'store_config',
  '{
    "store_name": "Teras Mbun",
    "tagline": "Jajanan hangat & minuman segar, dibuat langsung pas kamu pesan.",
    "store_mode": "open",
    "auto_schedule": false,
    "operating_hours": {
      "0": { "open": "09:00", "close": "21:00" },
      "1": { "open": "09:00", "close": "21:00" },
      "2": { "open": "09:00", "close": "21:00" },
      "3": { "open": "09:00", "close": "21:00" },
      "4": { "open": "09:00", "close": "21:00" },
      "5": { "open": "09:00", "close": "21:00" },
      "6": { "open": "09:00", "close": "21:00" }
    },
    "fulfillment_modes": {
      "delivery": true,
      "pickup": true,
      "dine_in": true
    },
    "wa_penjual": "",
    "alamat_toko": "Teras Mbun",
    "gmaps_url": "https://maps.app.goo.gl/4pnqfbtSeEEeg9NC9",
    "qris_media_id": null,
    "cover_media_id": null,
    "banner_notice": ""
  }'::jsonb
)
ON CONFLICT (key) DO NOTHING;

INSERT INTO zona_ongkir (nama, deskripsi, tarif, perlu_konfirmasi, urutan, aktif)
SELECT v.nama, v.deskripsi, v.tarif, v.perlu_konfirmasi, v.urutan, true
FROM (VALUES
  ('Area Dekat', 'Sekitar lingkungan Teras Mbun (< 1 km)', 3000, false, 1),
  ('Area Sedang', 'Jarak 1 – 3 km dari Teras Mbun', 5000, false, 2),
  ('Jauh / Luar Area', 'Ongkir final dikonfirmasi dapur lewat WA', 0, true, 3)
) AS v(nama, deskripsi, tarif, perlu_konfirmasi, urutan)
WHERE NOT EXISTS (SELECT 1 FROM zona_ongkir);
