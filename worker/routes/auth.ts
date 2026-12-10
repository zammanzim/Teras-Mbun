import { Hono } from "hono";
import { z } from "zod";
import {
  clearFailedLogins,
  clearSessionCookie,
  createSessionCookie,
  isLoginRateLimited,
  recordFailedLogin,
  resolveStaff,
  type AppEnv,
} from "../lib/auth";
import { hashPassword, verifyPassword } from "../lib/crypto";
import { getSql, withTransaction } from "../lib/db";

export const authRoutes = new Hono<AppEnv>();

// ── GET /api/auth/me ──
authRoutes.get("/me", async (c) => {
  const [staff, countRows] = await Promise.all([
    resolveStaff(c),
    getSql(c.env)`SELECT count(*)::int AS cnt FROM staff`,
  ]);
  return c.json({
    staff,
    has_owner: Number(countRows[0]?.cnt || 0) > 0,
  });
});

// ── POST /api/auth/bootstrap (Hanya aktif sekali saat tabel staff masih kosong total!) ──
const bootstrapSchema = z.object({
  email: z.string().trim().email("Email tidak valid.").max(120),
  nama: z.string().trim().min(2, "Isi nama lengkap.").max(80),
  password: z.string().min(8, "Password minimal 8 karakter.").max(128),
});

authRoutes.post("/bootstrap", async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = bootstrapSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || "Input tidak valid." }, 400);
  }

  const email = parsed.data.email.toLowerCase();
  const pwHash = await hashPassword(parsed.data.password);

  try {
    const created = await withTransaction(c.env, async (client) => {
      await client.query("LOCK TABLE staff IN EXCLUSIVE MODE");
      const cnt = await client.query("SELECT count(*)::int AS cnt FROM staff");
      if (Number(cnt.rows[0]?.cnt || 0) > 0) {
        throw new Error("Akun Owner sudah terdaftar. Silakan login biasa.");
      }
      const ins = await client.query(
        `INSERT INTO staff (email, nama, password_hash, role, aktif)
         VALUES ($1, $2, $3, 'owner', true)
         RETURNING id, email, nama, role, aktif, created_at`,
        [email, parsed.data.nama, pwHash],
      );
      return ins.rows[0];
    });

    await createSessionCookie(c, String(created.id));
    return c.json({ staff: created }, 201);
  } catch (err) {
    return c.json(
      { error: err instanceof Error ? err.message : "Gagal membuat akun Owner." },
      400,
    );
  }
});

// ── POST /api/auth/login (PBKDF2 + Rate Limit 8x/15 menit) ──
const loginSchema = z.object({
  email: z.string().trim().email("Email tidak valid.").max(120),
  password: z.string().min(1, "Masukkan password.").max(128),
});

authRoutes.post("/login", async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || "Email/password wajib diisi." }, 400);
  }

  const email = parsed.data.email.toLowerCase();
  const ip = c.req.header("CF-Connecting-IP") || c.req.header("X-Forwarded-For") || "local";
  const rateKey = `${ip}:${email}`;

  if (await isLoginRateLimited(c.env, rateKey)) {
    return c.json(
      { error: "Terlalu banyak percobaan login gagal. Coba lagi dalam 15 menit." },
      429,
    );
  }

  const sql = getSql(c.env);
  const rows = await sql`
    SELECT id, email, nama, password_hash, role, aktif
    FROM staff
    WHERE lower(email) = ${email}
    LIMIT 1
  `;

  if (rows.length === 0 || !rows[0].aktif) {
    await recordFailedLogin(c.env, rateKey);
    return c.json({ error: "Email atau password salah." }, 401);
  }

  const ok = await verifyPassword(parsed.data.password, String(rows[0].password_hash));
  if (!ok) {
    await recordFailedLogin(c.env, rateKey);
    return c.json({ error: "Email atau password salah." }, 401);
  }

  await clearFailedLogins(c.env, rateKey);
  await createSessionCookie(c, String(rows[0].id));

  console.log(JSON.stringify({ message: "staff_login", email, role: rows[0].role }));

  return c.json({
    staff: {
      id: String(rows[0].id),
      email: String(rows[0].email),
      nama: String(rows[0].nama),
      role: rows[0].role,
      aktif: Boolean(rows[0].aktif),
    },
  });
});

// ── POST /api/auth/logout ──
authRoutes.post("/logout", async (c) => {
  await clearSessionCookie(c);
  return c.json({ ok: true });
});

// ── POST /api/auth/register-invite (Daftar staf Dapur/Owner pakai kode undangan 1x pakai) ──
const registerInviteSchema = z.object({
  code: z.string().trim().min(6, "Masukkan kode undangan.").max(24),
  nama: z.string().trim().min(2, "Isi nama lengkap.").max(80),
  email: z.string().trim().email("Format email tidak valid.").max(120),
  password: z.string().min(8, "Password minimal 8 karakter.").max(128),
});

authRoutes.post("/register-invite", async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = registerInviteSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || "Data pendaftaran tidak valid." }, 400);
  }

  const code = parsed.data.code.toUpperCase();
  const email = parsed.data.email.toLowerCase();
  const pwHash = await hashPassword(parsed.data.password);

  try {
    const staff = await withTransaction(c.env, async (client) => {
      const invRes = await client.query(
        `SELECT id, role, expires_at, used_at
         FROM staff_invites
         WHERE upper(code) = $1
         FOR UPDATE`,
        [code],
      );
      if (invRes.rows.length === 0) {
        throw new Error("Kode undangan tidak ditemukan.");
      }
      const inv = invRes.rows[0];
      if (inv.used_at) {
        throw new Error("Kode undangan sudah pernah dipakai.");
      }
      if (new Date(String(inv.expires_at)).getTime() < Date.now()) {
        throw new Error("Kode undangan sudah kedaluwarsa. Minta kode baru ke Owner.");
      }

      const dup = await client.query(`SELECT id FROM staff WHERE lower(email) = $1 LIMIT 1`, [
        email,
      ]);
      if (dup.rows.length > 0) {
        throw new Error("Email ini sudah terdaftar.");
      }

      const ins = await client.query(
        `INSERT INTO staff (email, nama, password_hash, role, aktif)
         VALUES ($1, $2, $3, $4, true)
         RETURNING id, email, nama, role, aktif`,
        [email, parsed.data.nama, pwHash, inv.role],
      );
      const created = ins.rows[0];

      await client.query(
        `UPDATE staff_invites SET used_at = now(), used_by = $1 WHERE id = $2`,
        [created.id, inv.id],
      );
      return created;
    });

    await createSessionCookie(c, String(staff.id));
    return c.json({ staff }, 201);
  } catch (err) {
    return c.json(
      { error: err instanceof Error ? err.message : "Gagal mendaftar staf." },
      400,
    );
  }
});
