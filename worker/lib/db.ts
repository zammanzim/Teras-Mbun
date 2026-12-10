import { neon, Pool, type PoolClient } from "@neondatabase/serverless";

export function getSql(env: Env) {
  if (!env.DATABASE_URL) {
    throw new Error("DATABASE_URL belum dikonfigurasi pada Cloudflare Worker.");
  }
  return neon(env.DATABASE_URL);
}

/**
 * Menjalankan transaksi SQL atomik (BEGIN ... COMMIT/ROLLBACK) per-request.
 * Pool selalu ditutup di blok finally agar tidak bocor lintas isolate Worker.
 */
export async function withTransaction<T>(
  env: Env,
  fn: (client: PoolClient) => Promise<T>,
): Promise<T> {
  if (!env.DATABASE_URL) {
    throw new Error("DATABASE_URL belum dikonfigurasi pada Cloudflare Worker.");
  }
  const pool = new Pool({ connectionString: env.DATABASE_URL });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    try {
      await client.query("ROLLBACK");
    } catch {
      // ignore rollback failure
    }
    throw err;
  } finally {
    client.release();
    await pool.end();
  }
}
