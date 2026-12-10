import type { Context, MiddlewareHandler } from "hono";
import { getCookie, setCookie, deleteCookie } from "hono/cookie";
import type { StaffUser } from "../../shared/types";
import { getSql } from "./db";
import { randomHex, sha256Hex } from "./crypto";

export const SESSION_COOKIE = "tm_session";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 14; // 14 hari

export type AppVariables = {
  staff: StaffUser;
};

export type AppEnv = {
  Bindings: Env;
  Variables: AppVariables;
};

export async function createSessionCookie(
  c: Context<AppEnv>,
  staffId: string,
): Promise<void> {
  const token = randomHex(32);
  const tokenHash = await sha256Hex(token);
  const expiresAt = new Date(Date.now() + SESSION_TTL_SECONDS * 1000).toISOString();

  const sql = getSql(c.env);
  await sql`
    INSERT INTO sessions (token_hash, staff_id, expires_at)
    VALUES (${tokenHash}, ${staffId}::uuid, ${expiresAt}::timestamptz)
  `;

  const isHttps = new URL(c.req.url).protocol === "https:";
  setCookie(c, SESSION_COOKIE, token, {
    httpOnly: true,
    secure: isHttps,
    sameSite: "Lax",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });
}

export async function clearSessionCookie(c: Context<AppEnv>): Promise<void> {
  const token = getCookie(c, SESSION_COOKIE);
  if (token) {
    try {
      const tokenHash = await sha256Hex(token);
      const sql = getSql(c.env);
      await sql`DELETE FROM sessions WHERE token_hash = ${tokenHash}`;
    } catch {
      // ignore cleanup error
    }
  }
  deleteCookie(c, SESSION_COOKIE, { path: "/" });
}

export async function resolveStaff(c: Context<AppEnv>): Promise<StaffUser | null> {
  const token = getCookie(c, SESSION_COOKIE);
  if (!token || token.length < 32) return null;

  const tokenHash = await sha256Hex(token);
  const sql = getSql(c.env);
  const rows = await sql`
    SELECT st.id, st.email, st.nama, st.role, st.aktif, st.created_at
    FROM sessions s
    JOIN staff st ON st.id = s.staff_id
    WHERE s.token_hash = ${tokenHash}
      AND s.expires_at > now()
      AND st.aktif = true
    LIMIT 1
  `;
  if (rows.length === 0) return null;

  const r = rows[0];
  return {
    id: String(r.id),
    email: String(r.email),
    nama: String(r.nama),
    role: r.role as StaffUser["role"],
    aktif: Boolean(r.aktif),
    created_at: r.created_at ? String(r.created_at) : undefined,
  };
}

export const requireStaff: MiddlewareHandler<AppEnv> = async (c, next) => {
  const staff = await resolveStaff(c);
  if (!staff) {
    return c.json({ error: "Silakan login dulu untuk mengakses halaman ini." }, 401);
  }
  c.set("staff", staff);
  await next();
};

export const requireOwner: MiddlewareHandler<AppEnv> = async (c, next) => {
  const staff = await resolveStaff(c);
  if (!staff) {
    return c.json({ error: "Silakan login dulu." }, 401);
  }
  if (staff.role !== "owner") {
    return c.json({ error: "Akses ditolak: fitur ini khusus Owner." }, 403);
  }
  c.set("staff", staff);
  await next();
};

export async function isLoginRateLimited(env: Env, key: string): Promise<boolean> {
  const sql = getSql(env);
  const rows = await sql`
    SELECT count(*)::int AS cnt
    FROM login_attempts
    WHERE key = ${key} AND attempted_at > now() - interval '15 minutes'
  `;
  return Number(rows[0]?.cnt || 0) >= 8;
}

export async function recordFailedLogin(env: Env, key: string): Promise<void> {
  const sql = getSql(env);
  await sql`INSERT INTO login_attempts (key) VALUES (${key})`;
  // Bersihkan catatan lama (> 24 jam)
  await sql`DELETE FROM login_attempts WHERE attempted_at < now() - interval '24 hours'`;
}

export async function clearFailedLogins(env: Env, key: string): Promise<void> {
  const sql = getSql(env);
  await sql`DELETE FROM login_attempts WHERE key = ${key}`;
}
