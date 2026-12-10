import type { Context } from "hono";
import type { MediaKind } from "../../shared/types";
import type { AppEnv } from "./auth";
import { getSql } from "./db";
import { sha256Hex } from "./crypto";

export const MEDIA_MAX_BYTES: Record<MediaKind, number> = {
  menu: 350 * 1024,
  qris: 350 * 1024,
  cover: 450 * 1024,
  payment_proof: 250 * 1024,
};

export function detectImageMime(bytes: Uint8Array): "image/jpeg" | "image/png" | "image/webp" | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "image/png";
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "image/webp";
  }
  return null;
}

export async function saveImageToNeon(
  env: Env,
  kind: MediaKind,
  bytes: Uint8Array,
): Promise<{ id: string; size_bytes: number; content_type: string }> {
  const max = MEDIA_MAX_BYTES[kind];
  if (bytes.byteLength === 0) {
    throw new Error("File gambar kosong.");
  }
  if (bytes.byteLength > max) {
    throw new Error(`Ukuran gambar terlalu besar (maks ${Math.round(max / 1024)} KB).`);
  }
  const mime = detectImageMime(bytes);
  if (!mime) {
    throw new Error("Format file tidak valid. Gunakan gambar JPG, PNG, atau WebP.");
  }

  const sql = getSql(env);
  const hash = await sha256Hex(bytes);

  // Deduplikasi otomatis untuk media non-bukti bayar agar irit storage Neon
  if (kind !== "payment_proof") {
    const existing = await sql`
      SELECT id, size_bytes, content_type FROM media_files
      WHERE sha256 = ${hash} AND kind = ${kind}
      LIMIT 1
    `;
    if (existing.length > 0) {
      return {
        id: String(existing[0].id),
        size_bytes: Number(existing[0].size_bytes),
        content_type: String(existing[0].content_type),
      };
    }
  }

  const hexBytea = "\\x" + Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  const rows = await sql`
    INSERT INTO media_files (kind, content_type, data, size_bytes, sha256)
    VALUES (${kind}, ${mime}, ${hexBytea}::bytea, ${bytes.byteLength}, ${hash})
    RETURNING id, size_bytes, content_type
  `;
  return {
    id: String(rows[0].id),
    size_bytes: Number(rows[0].size_bytes),
    content_type: String(rows[0].content_type),
  };
}

function decodePgBytea(raw: unknown): Uint8Array {
  if (raw instanceof Uint8Array) return raw;
  if (raw instanceof ArrayBuffer) return new Uint8Array(raw);
  if (typeof raw === "string") {
    const clean = raw.startsWith("\\x") ? raw.slice(2) : raw;
    const out = new Uint8Array(clean.length / 2);
    for (let i = 0; i < out.length; i++) {
      out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
    }
    return out;
  }
  return new Uint8Array(0);
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Menyajikan media publik (foto menu, QRIS, cover) melalui Cloudflare Edge Cache
 * sehingga Neon tidak perlu dibangunkan untuk setiap permintaan gambar pelanggan.
 */
export async function servePublicMedia(c: Context<AppEnv>, id: string): Promise<Response> {
  if (!UUID_RE.test(id)) return c.text("Not Found", 404);

  const cache = caches.default;
  const cacheUrl = new URL(c.req.url);
  cacheUrl.search = "";
  const cacheKey = new Request(cacheUrl.toString(), { method: "GET" });

  const cached = await cache.match(cacheKey);
  if (cached) return cached;

  const sql = getSql(c.env);
  const rows = await sql`
    SELECT content_type, data, sha256
    FROM media_files
    WHERE id = ${id}::uuid AND kind IN ('menu', 'qris', 'cover')
    LIMIT 1
  `;
  if (rows.length === 0) return c.text("Not Found", 404);

  const bytes = decodePgBytea(rows[0].data);
  const body = new Uint8Array(bytes.byteLength);
  body.set(bytes);
  const res = new Response(body, {
    status: 200,
    headers: {
      "Content-Type": String(rows[0].content_type),
      "Cache-Control": "public, max-age=31536000, immutable",
      ETag: `"${String(rows[0].sha256)}"`,
      "X-Content-Type-Options": "nosniff",
    },
  });

  c.executionCtx.waitUntil(cache.put(cacheKey, res.clone()));
  return res;
}

/**
 * Menyajikan bukti bayar privat (khusus staf Dapur & Owner).
 */
export async function servePrivateProof(c: Context<AppEnv>, id: string): Promise<Response> {
  if (!UUID_RE.test(id)) return c.text("Not Found", 404);

  const sql = getSql(c.env);
  const rows = await sql`
    SELECT content_type, data
    FROM media_files
    WHERE id = ${id}::uuid AND kind = 'payment_proof'
    LIMIT 1
  `;
  if (rows.length === 0) return c.text("Not Found", 404);

  const bytes = decodePgBytea(rows[0].data);
  const body = new Uint8Array(bytes.byteLength);
  body.set(bytes);
  return new Response(body, {
    status: 200,
    headers: {
      "Content-Type": String(rows[0].content_type),
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
