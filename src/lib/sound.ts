// ============================================================
// src/lib/sound.ts — Alarm suara pesanan baru (Web Audio API)
// Tanpa file MP3 eksternal, bekerja instan bahkan saat offline.
// ============================================================

let audioCtx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!audioCtx) audioCtx = new Ctor();
  if (audioCtx.state === "suspended") {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

export function playOrderChime(): boolean {
  const ctx = getCtx();
  if (!ctx) return false;
  try {
    const now = ctx.currentTime;
    const notes = [
      { freq: 659.25, start: 0, dur: 0.16 }, // E5
      { freq: 880.0, start: 0.14, dur: 0.22 }, // A5
      { freq: 1046.5, start: 0.3, dur: 0.36 }, // C6
    ];
    for (const n of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(n.freq, now + n.start);
      gain.gain.setValueAtTime(0.0001, now + n.start);
      gain.gain.exponentialRampToValueAtTime(0.28, now + n.start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + n.start + n.dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + n.start);
      osc.stop(now + n.start + n.dur + 0.02);
    }
    return true;
  } catch {
    return false;
  }
}
