import { useEffect, useRef, type MutableRefObject } from "react";

interface OverlayEntry {
  id: number;
  href: string;
  closedByBack: boolean;
  onCloseRef: MutableRefObject<() => void>;
}

const OVERLAY_STATE_KEY = "__tmOverlayId";

let nextOverlayId = 1;
const overlayStack: OverlayEntry[] = [];
const pendingManualCleanups = new Map<number, string>();
let cleanupInFlight = false;
let listenerAttached = false;

function currentOverlayStateId(): number | null {
  try {
    const st = window.history.state as Record<string, unknown> | null;
    if (st && typeof st === "object" && typeof st[OVERLAY_STATE_KEY] === "number") {
      return st[OVERLAY_STATE_KEY] as number;
    }
  } catch {
    // Abaikan error akses history.state
  }
  return null;
}

function drainManualCleanups() {
  if (cleanupInFlight || typeof window === "undefined") return;

  const curHref = window.location.href;
  for (const [id, savedHref] of pendingManualCleanups.entries()) {
    if (savedHref !== curHref) {
      pendingManualCleanups.delete(id);
    }
  }

  const curId = currentOverlayStateId();
  if (curId !== null && pendingManualCleanups.has(curId)) {
    const savedHref = pendingManualCleanups.get(curId);
    pendingManualCleanups.delete(curId);
    if (savedHref === curHref) {
      cleanupInFlight = true;
      window.history.back();
    }
  }
}

function handlePopState() {
  if (cleanupInFlight) {
    cleanupInFlight = false;
    drainManualCleanups();
    return;
  }

  if (overlayStack.length === 0) return;

  const top = overlayStack[overlayStack.length - 1];
  const curId = currentOverlayStateId();

  if (curId !== top.id) {
    overlayStack.pop();
    top.closedByBack = true;
    top.onCloseRef.current();
  }
}

function ensurePopStateListener() {
  if (listenerAttached || typeof window === "undefined") return;
  listenerAttached = true;
  window.addEventListener("popstate", handlePopState);
}

/**
 * Mengikat overlay (sheet, modal, spotlight, dropdown) ke tombol Back HP / browser:
 * - Menutup 1 overlay paling atas layaknya Escape tanpa keluar dari web.
 */
export function useOverlayBackClose(open: boolean, onClose: () => void, enabled = true) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open || !enabled || typeof window === "undefined") return;
    ensurePopStateListener();

    let entry: OverlayEntry | null = null;
    let cancelled = false;

    const timer = window.setTimeout(() => {
      if (cancelled) return;
      const id = nextOverlayId++;
      const href = window.location.href;
      entry = { id, href, closedByBack: false, onCloseRef };
      overlayStack.push(entry);

      try {
        const prev =
          window.history.state && typeof window.history.state === "object"
            ? (window.history.state as Record<string, unknown>)
            : {};
        window.history.pushState({ ...prev, [OVERLAY_STATE_KEY]: id }, "", href);
      } catch {
        // Abaikan jika history.pushState dibatasi
      }
    }, 0);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      if (!entry) return;

      const idx = overlayStack.indexOf(entry);
      if (idx >= 0) overlayStack.splice(idx, 1);

      if (!entry.closedByBack) {
        pendingManualCleanups.set(entry.id, entry.href);
        drainManualCleanups();
      }
    };
  }, [open, enabled]);
}
