import { Hono } from "hono";
import { resolveStaff, type AppEnv } from "../lib/auth";

export const wsRoutes = new Hono<AppEnv>();

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// WebSocket Dapur (wajib autentikasi staf owner/dapur)
wsRoutes.get("/kitchen", async (c) => {
  const staff = await resolveStaff(c);
  if (!staff) return c.text("Unauthorized", 401);

  const stub = c.env.ORDER_HUB.getByName("kitchen");
  return stub.fetch(c.req.raw);
});

// WebSocket Lacak Pesanan Pelanggan (terisolasi per tracking_token UUID rahasia)
wsRoutes.get("/order/:token", async (c) => {
  const token = c.req.param("token");
  if (!UUID_RE.test(token)) return c.text("Bad Request", 400);

  const stub = c.env.ORDER_HUB.getByName(`order:${token}`);
  return stub.fetch(c.req.raw);
});
