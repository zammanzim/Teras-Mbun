import type { HubEvent } from "../durable/OrderHub";

/**
 * Mengirim notifikasi WebSocket secara non-blocking melalui ctx.waitUntil()
 * ke room Dapur ("kitchen") dan/atau room pesanan pelanggan ("order:<token>").
 */
export function broadcastHub(
  env: Env,
  ctx: Pick<ExecutionContext, "waitUntil">,
  rooms: string[],
  event: Omit<HubEvent, "ts">,
): void {
  const fullEvent: HubEvent = { ...event, ts: Date.now() };
  ctx.waitUntil(
    Promise.allSettled(
      rooms.map(async (room) => {
        const stub = env.ORDER_HUB.getByName(room);
        await stub.broadcast(fullEvent);
      }),
    ),
  );
}
