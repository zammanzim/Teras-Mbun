# TERAS MBUN v2

Web pemesanan makanan modern untuk **Teras Mbun** — dibangun ulang dari nol agar cepat, aman, dan bebas dari ketergantungan Supabase.

## Tech Stack
- **Frontend:** React 19 + TypeScript + Vite + Tailwind CSS v4 + Lucide Icons + PWA (`vite-plugin-pwa`)
- **Backend & Hosting:** Cloudflare Workers + Static Assets (`@cloudflare/vite-plugin` + Hono API)
- **Realtime:** Cloudflare SQLite Durable Object (`OrderHub`, WebSocket Hibernation — masuk Free Plan, menjaga Neon bisa *auto-suspend* saat sepi)
- **Database & Media:** Neon PostgreSQL (`@neondatabase/serverless`) + tabel `media_files` terkompresi dengan Cloudflare Edge Cache untuk foto menu/QRIS dan endpoint privat terautentikasi untuk bukti bayar

## Cara Menjalankan & Migrasi Data dari Supabase

### 1. Siapkan Database Neon
1. Buat project baru gratis di [console.neon.tech](https://console.neon.tech) — pilih region **AWS Singapore (`ap-southeast-1`)**.
2. Salin `.dev.vars.example` menjadi `.dev.vars` lalu isi `DATABASE_URL` dari Neon.

### 2. Terapkan Skema & Migrasi Data Lama (19 Menu + Foto + QRIS + Kunjungan)
```bash
# 1. Buat semua tabel, index, dan seed awal di Neon
npm run db:schema

# 2. Pindahkan menu, foto menu, WA penjual, QRIS, & cover dari Supabase lama -> Neon
npm run db:migrate-supabase
# (Opsional: ikut bawa 134 data kunjungan dengan menyetel env OLD_SUPABASE_PIN=PIN_LAMA)

# 3. Buat akun Owner pertama (atau langsung buat lewat browser di /login saat pertama kali dibuka)
npm run db:setup-owner
```

### 3. Jalankan Lokal
```bash
npm run dev
```
Buka `http://localhost:5173`.
- `/` — Storefront katalog + checkout 1 layar
- `/pesanan` — Riwayat & lacak status pesanan real-time + upload bukti QRIS
- `/login` — Login staf (`owner` & `dapur`)
- `/dapur` — Layar dapur real-time + alarm suara + chat WA pembeli + struk 58mm
- `/admin` — Dashboard Owner (Menu + Varian/Topping + Stok, Voucher, Zona Ongkir, Pengaturan Warung 3-Mode, Staf, & Omzet/CSV)

### 4. Deploy ke Cloudflare Workers
```bash
# Simpan secret DATABASE_URL ke Cloudflare Worker (1x saja)
npx wrangler secret put DATABASE_URL

# Build & deploy Frontend + API + Durable Object sekaligus
npm run deploy
```
