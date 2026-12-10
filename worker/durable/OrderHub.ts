import { DurableObject } from "cloudflare:workers";

export interface HubEvent {
  type: "order_created" | "order_updated" | "payment_updated" | "menu_updated" | "settings_updated";
  kode?: string;
  order_id?: string;
  status?: string;
  status_bayar?: string;
  ts: number;
}

/**
 * OrderHub — SQLite-backed Durable Object dengan WebSocket Hibernation API.
 * Masuk Workers Free Plan dan tidak menghitung biaya durasi saat WebSocket diam,
 * sehingga Neon PostgreSQL bisa auto-suspend (0 compute) ketika tidak ada transaksi.
 *
 * Isolasi room:
 *  - "kitchen"        : seluruh layar Dapur/Admin terautentikasi
 *  - "order:<token>"  : layar lacak pesanan pelanggan tertentu (bebas kebocoran PII)
 */
export class OrderHub extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
  }

  async fetch(request: Request): Promise<Response> {
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
      return new Response("Expected WebSocket Upgrade", { status: 426 });
    }

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);

    this.ctx.acceptWebSocket(server);
    server.send(JSON.stringify({ type: "connected", ts: Date.now() }));

    return new Response(null, { status: 101, webSocket: client });
  }

  async broadcast(event: HubEvent): Promise<number> {
    const payload = JSON.stringify(event);
    const sockets = this.ctx.getWebSockets();
    let delivered = 0;

    for (const ws of sockets) {
      try {
        ws.send(payload);
        delivered++;
      } catch {
        try {
          ws.close(1011, "Send failed");
        } catch {
          // ignore
        }
      }
    }
    return delivered;
  }

  webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): void {
    if (typeof message === "string" && message === "ping") {
      try {
        ws.send(JSON.stringify({ type: "pong", ts: Date.now() }));
      } catch {
        // ignore
      }
    }
  }

  webSocketClose(ws: WebSocket, code: number, reason: string): void {
    try {
      ws.close(code, reason);
    } catch {
      // ignore
    }
  }

  webSocketError(ws: WebSocket): void {
    try {
      ws.close(1011, "WebSocket error");
    } catch {
      // ignore
    }
  }
}
