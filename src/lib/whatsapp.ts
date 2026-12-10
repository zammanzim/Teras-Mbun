import {
  FULFILLMENT_LABEL,
  formatRupiah,
  waToInternational,
  type OrderRecord,
} from "../../shared/types";

/**
 * Membangun link wa.me aman menggunakan encodeURIComponent() agar karakter
 * '&', '#', '+', dan baris baru di alamat/catatan tidak pernah memotong pesan.
 */
export function buildWhatsAppUrl(phoneRaw: string, message: string): string {
  const intl = waToInternational(phoneRaw);
  return `https://wa.me/${intl}?text=${encodeURIComponent(message)}`;
}

export function buildBuyerToSellerMessage(order: OrderRecord): string {
  const itemLines = order.items
    .map((it) => {
      const extras: string[] = [];
      if (it.level_pedas > 0) extras.push(`Pedas Lv.${it.level_pedas}`);
      for (const o of it.opsi_terpilih) {
        extras.push(o.pilihan);
      }
      if (it.catatan_item) extras.push(`"${it.catatan_item}"`);
      return `• ${it.nama_snapshot} ${it.qty}x${extras.length ? ` (${extras.join(", ")})` : ""}`;
    })
    .join("\n");

  const lines = [
    `Halo Teras Mbun, saya mau konfirmasi pesanan:`,
    `Kode: *#${order.kode}*`,
    `Nama: ${order.nama}`,
    ``,
    itemLines,
    ``,
    `Subtotal: ${formatRupiah(order.subtotal)}`,
  ];

  if (order.diskon > 0) {
    lines.push(`Diskon (${order.voucher_kode || "Promo"}): -${formatRupiah(order.diskon)}`);
  }
  if (order.metode_ambil === "delivery") {
    const ongkirText = order.ongkir_perlu_konfirmasi
      ? "Menunggu konfirmasi"
      : formatRupiah(order.ongkir);
    lines.push(`Ongkir (${order.zona_ongkir_nama || "Antar"}): ${ongkirText}`);
  }
  lines.push(`*Total: ${formatRupiah(order.total)}*`);
  lines.push(`Cara terima: ${FULFILLMENT_LABEL[order.metode_ambil]}`);
  if (order.metode_ambil === "delivery" && order.alamat) {
    lines.push(`Alamat: ${order.alamat}`);
  }
  if (order.metode_ambil === "dine_in" && order.nomor_meja) {
    lines.push(`Meja: ${order.nomor_meja}`);
  }
  lines.push(
    `Jadwal: ${order.kapan === "terjadwal" && order.waktu_teks ? order.waktu_teks : "Sekarang"}`,
  );
  lines.push(`Bayar: ${order.metode_bayar === "qris" ? "QRIS" : "Tunai"}`);
  if (order.catatan) {
    lines.push(`Catatan: ${order.catatan}`);
  }
  return lines.join("\n");
}

export function buildKitchenToBuyerMessage(order: OrderRecord): string {
  const nama = order.nama || "Kak";
  if (order.ongkir_perlu_konfirmasi) {
    return `Halo Kak ${nama}, pesanan Teras Mbun *#${order.kode}* sudah kami terima. Untuk alamat pengantaran di ${order.alamat || "lokasi Kakak"}, ongkirnya sebesar Rp... ya. Mohon konfirmasinya 😊`;
  }
  if (order.status === "siap") {
    return `Halo Kak ${nama}, pesanan Teras Mbun *#${order.kode}* sudah *SIAP* ya! Silakan diambil di Teras Mbun 🙏`;
  }
  if (order.status === "diantar") {
    return `Halo Kak ${nama}, pesanan Teras Mbun *#${order.kode}* sedang dalam perjalanan ke alamat Kakak ya 🛵`;
  }
  if (order.status === "dibuat") {
    return `Halo Kak ${nama}, pesanan Teras Mbun *#${order.kode}* sedang kami proses/masak ya 🍳`;
  }
  if (order.status === "batal") {
    return `Halo Kak ${nama}, mohon maaf pesanan Teras Mbun *#${order.kode}* terpaksa dibatalkan${order.alasan_batal ? ` karena: ${order.alasan_batal}` : ""}. Terima kasih pengertiannya 🙏`;
  }
  return `Halo Kak ${nama}, pesanan Teras Mbun *#${order.kode}* (Total ${formatRupiah(order.total)}) sudah masuk di dapur kami ya!`;
}
