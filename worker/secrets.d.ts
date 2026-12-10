// Deklarasi tipe runtime secret Wrangler (tidak menduplikasi binding di worker-configuration.d.ts)
interface Env {
  DATABASE_URL?: string;
  SESSION_SECRET?: string;
}
