// ============================================================
// scripts/setup-owner.mjs — Buat / reset akun Owner pertama di Neon
// Cara pakai:
//   npm run db:setup-owner -- --email=owner@example.com --nama="Pemilik Mbun" --password="PasswordKuat123!"
// ============================================================
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import readline from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import { neon } from "@neondatabase/serverless";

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

function hashPassword(password) {
  const iterations = 100000;
  const salt = crypto.randomBytes(16);
  const derived = crypto.pbkdf2Sync(password, salt, iterations, 32, "sha256");
  return `pbkdf2$${iterations}$${salt.toString("hex")}$${derived.toString("hex")}`;
}

function getArg(name) {
  const prefix = `--${name}=`;
  const hit = process.argv.find((a) => a.startsWith(prefix));
  return hit ? hit.slice(prefix.length) : "";
}

loadDevVars();

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error("ERROR: DATABASE_URL belum disetel di .dev.vars atau environment.");
  process.exit(1);
}

const rl = readline.createInterface({ input, output });
try {
  const email = (getArg("email") || (await rl.question("Email Owner: "))).trim().toLowerCase();
  const nama = (getArg("nama") || (await rl.question("Nama Owner (default: Owner Teras Mbun): "))).trim() || "Owner Teras Mbun";
  const password = getArg("password") || (await rl.question("Password (min. 8 karakter): "));

  if (!email || !email.includes("@")) {
    console.error("Email tidak valid.");
    process.exit(1);
  }
  if (!password || password.length < 8) {
    console.error("Password minimal 8 karakter.");
    process.exit(1);
  }

  const sql = neon(databaseUrl);
  const passwordHash = hashPassword(password);

  await sql`
    INSERT INTO staff (email, nama, password_hash, role, aktif)
    VALUES (${email}, ${nama}, ${passwordHash}, 'owner', true)
    ON CONFLICT (email) DO UPDATE
      SET nama = EXCLUDED.nama,
          password_hash = EXCLUDED.password_hash,
          role = 'owner',
          aktif = true
  `;

  console.log(`Berhasil! Akun Owner (${email}) sudah aktif di Neon.`);
} finally {
  rl.close();
}
