import { RefreshCw, X } from "lucide-react";
import { useRegisterSW } from "virtual:pwa-register/react";

/**
 * Update PWA yang sopan (registerType: "prompt") — tidak pernah memaksa reload
 * di tengah pengisian form seperti versi lama.
 */
export function PwaUpdatePrompt() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW();

  if (!needRefresh) return null;

  return (
    <div className="animate-rise no-print fixed bottom-24 right-4 z-[90] flex max-w-xs items-center gap-3 rounded-2xl border border-white/20 bg-[#22120B]/95 p-3.5 text-[#FAF7F2] shadow-2xl backdrop-blur-lg sm:bottom-5">
      <RefreshCw className="h-5 w-5 shrink-0 text-[#F59E0B]" />
      <div className="min-w-0 flex-1 text-xs">
        <p className="font-bold">Pembaruan tersedia</p>
        <p className="text-[#E7D8C9]/80">Muat ulang untuk tampilan &amp; perbaikan terbaru.</p>
      </div>
      <button
        type="button"
        onClick={() => updateServiceWorker(true)}
        className="tm-press rounded-xl bg-gradient-to-r from-[#F59E0B] to-[#FBBF24] px-3 py-1.5 text-xs font-black text-[#2A1810]"
      >
        Perbarui
      </button>
      <button
        type="button"
        onClick={() => setNeedRefresh(false)}
        className="rounded-lg p-1 text-[#E7D8C9]/70 hover:text-white"
        aria-label="Nanti saja"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
