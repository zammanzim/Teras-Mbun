import { Hono } from "hono";
import type { AppEnv } from "./lib/auth";
import { publicRoutes } from "./routes/public";
import { authRoutes } from "./routes/auth";
import { kitchenRoutes } from "./routes/kitchen";
import { adminRoutes } from "./routes/admin";
import { wsRoutes } from "./routes/ws";

export { OrderHub } from "./durable/OrderHub";

const app = new Hono<AppEnv>();

// Security headers standar untuk seluruh respons API
app.use("/api/*", async (c, next) => {
  await next();
  c.header("X-Content-Type-Options", "nosniff");
  c.header("Referrer-Policy", "strict-origin-when-cross-origin");
});

app.get("/api/health", (c) =>
  c.json({
    ok: true,
    service: "terasmbun-v2",
    db_configured: Boolean(c.env.DATABASE_URL),
    ts: Date.now(),
  }),
);

app.route("/api/auth", authRoutes);
app.route("/api/kitchen", kitchenRoutes);
app.route("/api/admin", adminRoutes);
app.route("/api/ws", wsRoutes);
app.route("/api", publicRoutes);

app.notFound((c) => {
  if (c.req.path.startsWith("/api/")) {
    return c.json({ error: "Endpoint tidak ditemukan." }, 404);
  }
  return c.text("Not Found", 404);
});

app.onError((err, c) => {
  console.error(
    JSON.stringify({
      message: "unhandled_worker_error",
      path: c.req.path,
      method: c.req.method,
      error: err instanceof Error ? err.message : String(err),
    }),
  );
  return c.json({ error: "Terjadi kesalahan pada server. Coba lagi sebentar." }, 500);
});

export default {
  fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> | Response {
    return app.fetch(request, env, ctx);
  },
} satisfies ExportedHandler<Env>;
