// ============================================================
// scripts/generate-icons.mjs — Generator ikon PWA lokal PNG 192 & 512
// Zero dependency (pure Node.js zlib) — menghasilkan ikon bulat hangat Teras Mbun
// ============================================================
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0;
    rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  }
  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    chunk("IHDR", ihdr),
    chunk("IDAT", compressed),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

function renderIcon(size) {
  const buf = Buffer.alloc(size * size * 4);
  const cx = size / 2;
  const cy = size / 2;
  const rCorner = size * 0.22;

  function setPx(x, y, r, g, b, a = 255) {
    const idx = (y * size + x) * 4;
    if (a === 255) {
      buf[idx] = r;
      buf[idx + 1] = g;
      buf[idx + 2] = b;
      buf[idx + 3] = 255;
      return;
    }
    const alpha = a / 255;
    buf[idx] = Math.round(r * alpha + buf[idx] * (1 - alpha));
    buf[idx + 1] = Math.round(g * alpha + buf[idx + 1] * (1 - alpha));
    buf[idx + 2] = Math.round(b * alpha + buf[idx + 2] * (1 - alpha));
    buf[idx + 3] = 255;
  }

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // Rounded square mask for crisp espresso icon (safe for maskable too)
      const dx = Math.max(0, Math.abs(x - cx) - (cx - rCorner));
      const dy = Math.max(0, Math.abs(y - cy) - (cy - rCorner));
      const distCorner = Math.hypot(dx, dy);
      const t = (x + y) / (2 * size);
      // Warm espresso gradient background (#3B2316 -> #22130C)
      const bgR = Math.round(59 * (1 - t) + 34 * t);
      const bgG = Math.round(35 * (1 - t) + 19 * t);
      const bgB = Math.round(22 * (1 - t) + 12 * t);
      setPx(x, y, bgR, bgG, bgB, distCorner <= rCorner + 2 ? 255 : 255);

      const nx = (x - cx) / size; // -0.5..0.5
      const ny = (y - cy) / size;

      // Subtle warm golden ring
      const rad = Math.hypot(nx, ny);
      if (Math.abs(rad - 0.38) < 0.01) {
        setPx(x, y, 245, 158, 11, 75);
      }

      // Warm bowl half-circle (ny >= -0.04, centered at (0, -0.04), radius 0.25)
      const bowlDist = Math.hypot(nx, ny + 0.04);
      if (ny >= -0.04 && bowlDist <= 0.255) {
        const gt = (nx + 0.25) / 0.5;
        const r = Math.round(245 * (1 - gt) + 217 * gt);
        const g = Math.round(158 * (1 - gt) + 119 * gt);
        const b = Math.round(11 * (1 - gt) + 6 * gt);
        setPx(x, y, r, g, b, 255);
      }

      // Bowl rim bar
      if (Math.abs(nx) <= 0.28 && ny >= -0.075 && ny <= -0.025) {
        setPx(x, y, 253, 230, 138, 255);
      }

      // Bowl base foot
      if (Math.abs(nx) <= 0.11 && ny >= 0.205 && ny <= 0.255) {
        setPx(x, y, 180, 83, 9, 255);
      }

      // 3 steam arcs above bowl
      for (const sx of [-0.11, 0, 0.11]) {
        const topY = sx === 0 ? -0.24 : -0.21;
        const botY = sx === 0 ? -0.14 : -0.12;
        if (ny >= topY && ny <= botY) {
          const wave = Math.sin(((ny - topY) / (botY - topY)) * Math.PI * 1.3) * 0.016;
          if (Math.abs(nx - (sx + wave)) < 0.017) {
            setPx(x, y, 251, 191, 36, 255);
          }
        }
      }
    }
  }

  return encodePng(size, size, buf);
}

const outDir = path.resolve(process.cwd(), "public");
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, "icon-192.png"), renderIcon(192));
fs.writeFileSync(path.join(outDir, "icon-512.png"), renderIcon(512));
console.log("Generated public/icon-192.png and public/icon-512.png");
