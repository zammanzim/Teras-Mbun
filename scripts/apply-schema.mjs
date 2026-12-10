// ============================================================
// scripts/apply-schema.mjs — Terapkan db/schema.sql ke Neon
// Cara pakai: npm run db:schema (membaca DATABASE_URL dari .dev.vars / env)
// ============================================================
import fs from "node:fs";
import path from "node:path";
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

loadDevVars();

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error("ERROR: DATABASE_URL belum diisi di environment atau file .dev.vars");
  process.exit(1);
}

const sql = neon(databaseUrl);
const schemaText = fs.readFileSync(path.resolve(process.cwd(), "db/schema.sql"), "utf8");

// Pisah statement dengan aman (menghormati string kutip tunggal & komentar)
function splitStatements(text) {
  const statements = [];
  let current = "";
  let inSingle = false;
  let inLineComment = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];
    if (inLineComment) {
      if (ch === "\n") {
        inLineComment = false;
        current += ch;
      }
      continue;
    }
    if (!inSingle && ch === "-" && next === "-") {
      inLineComment = true;
      i++;
      continue;
    }
    if (ch === "'") {
      current += ch;
      if (inSingle && next === "'") {
        current += next;
        i++;
      } else {
        inSingle = !inSingle;
      }
      continue;
    }
    if (!inSingle && ch === ";") {
      const stmt = current.trim();
      if (stmt) statements.push(stmt);
      current = "";
      continue;
    }
    current += ch;
  }
  const tail = current.trim();
  if (tail) statements.push(tail);
  return statements;
}

const statements = splitStatements(schemaText);
console.log(`Menerapkan ${statements.length} perintah SQL ke Neon...`);

for (let i = 0; i < statements.length; i++) {
  await sql.query(statements[i]);
}

console.log("Selesai! Skema database Teras Mbun v2 berhasil diterapkan ke Neon.");
