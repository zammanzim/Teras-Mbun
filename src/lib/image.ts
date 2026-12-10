// ============================================================
// src/lib/image.ts — Kompresi gambar agresif di browser (Canvas)
// Menjaga file menu ~60-120 KB & bukti bayar ~45-80 KB agar Neon irit.
// ============================================================

export async function compressImage(
  file: File,
  opts: { maxSide?: number; maxBytes?: number; initialQuality?: number } = {},
): Promise<Blob> {
  const maxSide = opts.maxSide ?? 960;
  const maxBytes = opts.maxBytes ?? 220 * 1024;
  let quality = opts.initialQuality ?? 0.78;

  if (!file.type.startsWith("image/")) {
    throw new Error("File harus berupa gambar (JPG, PNG, atau WebP).");
  }

  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Browser gagal memproses gambar.");
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(bitmap, 0, 0, width, height);

    // Utamakan WebP (lebih kecil ~30%), fallback ke JPEG jika tidak didukung
    const tryEncode = (mime: string, q: number) =>
      new Promise<Blob | null>((resolve) => canvas.toBlob((b) => resolve(b), mime, q));

    let mime = "image/webp";
    let blob = await tryEncode(mime, quality);
    if (!blob || blob.type !== "image/webp") {
      mime = "image/jpeg";
      blob = await tryEncode(mime, quality);
    }

    // Turunkan kualitas bertahap bila ukuran masih melebihi batas target
    while (blob && blob.size > maxBytes && quality > 0.35) {
      quality = Math.max(0.35, quality - 0.12);
      blob = await tryEncode(mime, quality);
    }

    if (!blob) throw new Error("Gagal mengompres gambar.");
    if (blob.size > maxBytes * 1.45) {
      throw new Error("Gambar masih terlalu besar, coba pilih foto dengan resolusi lebih kecil.");
    }
    return blob;
  } finally {
    bitmap.close?.();
  }
}
