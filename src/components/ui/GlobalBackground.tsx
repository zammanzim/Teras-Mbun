import { useEffect, useState } from "react";
import { api } from "../../lib/api";

const BG_STORAGE_KEY = "tm_v2_bg_media_id";
const BG_EVENT = "tm:bg-media-change";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function readCachedBg(): string | null {
  try {
    const val = localStorage.getItem(BG_STORAGE_KEY);
    return val && UUID_RE.test(val) ? val : null;
  } catch {
    return null;
  }
}

export function setGlobalBgMediaId(mediaId: string | null): void {
  const clean = mediaId && UUID_RE.test(mediaId) ? mediaId : null;
  try {
    if (clean) localStorage.setItem(BG_STORAGE_KEY, clean);
    else localStorage.removeItem(BG_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
  window.dispatchEvent(new CustomEvent<string | null>(BG_EVENT, { detail: clean }));
}

/**
 * Latar belakang penuh khas Teras Mbun: foto background tetap (fixed)
 * dengan overlay gradient hangat coklat-espresso ke amber.
 * Jika foto dihapus di Admin, otomatis tampil gradient hangat solid.
 */
export function GlobalBackground() {
  const [mediaId, setMediaId] = useState<string | null>(() => readCachedBg());

  useEffect(() => {
    const onCustom = (ev: Event) => {
      const detail = (ev as CustomEvent<string | null>).detail;
      setMediaId(detail && UUID_RE.test(detail) ? detail : null);
    };
    window.addEventListener(BG_EVENT, onCustom);

    // Sinkronisasi awal untuk halaman yang tidak memuat /api/storefront (mis. /login)
    let cancelled = false;
    api
      .getStorefront()
      .then((res) => {
        if (cancelled) return;
        setGlobalBgMediaId(res.settings.cover_media_id);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      window.removeEventListener(BG_EVENT, onCustom);
    };
  }, []);

  const gradient =
    "linear-gradient(165deg, rgba(42, 24, 16, 0.72) 0%, rgba(74, 47, 30, 0.48) 48%, rgba(240, 169, 46, 0.26) 100%)";

  const backgroundImage = mediaId
    ? `${gradient}, url("/api/media/${mediaId}")`
    : gradient;

  return (
    <div
      aria-hidden="true"
      className="no-print pointer-events-none fixed inset-0 z-0 bg-[#3a2416] bg-cover bg-center bg-no-repeat"
      style={{
        backgroundImage,
        transform: "translateZ(0)",
        contain: "strict",
      }}
    />
  );
}
