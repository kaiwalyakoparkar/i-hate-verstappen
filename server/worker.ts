// Cloudflare Worker: /room/<CODE> upgrades to a WebSocket held by one
// Durable Object per room code. The object relays poses and runs Room rules.
import { DurableObject } from "cloudflare:workers";
import { GRACE_MS, Room } from "./room";

const send = (ws: WebSocket, data: unknown) => {
  try {
    ws.send(JSON.stringify(data));
  } catch {}
};

export class Rooms extends DurableObject {
  room = new Room();
  sockets = new Map<WebSocket, string>();

  constructor(ctx: DurableObjectState, env: unknown) {
    super(ctx, env);
    // The object can be evicted while every phone is reloading; keep the room.
    ctx.blockConcurrencyWhile(async () => {
      const saved = await ctx.storage.get<Partial<Room>>("room");
      if (!saved) return;
      Object.assign(this.room, saved);
      for (const p of this.room.players) p.gone ||= Date.now();
    });
  }
  // Every room change goes to all players and to storage.
  changed() {
    const { players, host, status, config, go, nextId } = this.room;
    if (players.length) void this.ctx.storage.put("room", { players, host, status, config, go, nextId });
    else void this.ctx.storage.deleteAll();
    this.broadcast(this.room.view());
  }
  async alarm() {
    if (this.room.purge(Date.now())) this.changed();
    const next = Math.min(...this.room.players.filter((p) => p.gone).map((p) => p.gone));
    if (Number.isFinite(next)) await this.ctx.storage.setAlarm(next + GRACE_MS + 250);
  }

  broadcast(data: unknown, except?: WebSocket) {
    const text = JSON.stringify(data);
    for (const ws of this.sockets.keys())
      if (ws !== except)
        try {
          ws.send(text);
        } catch {}
  }

  async fetch(req: Request) {
    if (req.headers.get("Upgrade") !== "websocket")
      return new Response("expected websocket", { status: 426 });
    const [client, server] = Object.values(new WebSocketPair());
    server.accept();
    let id = "",
      window = 0,
      count = 0;
    server.addEventListener("message", (e: MessageEvent) => {
      const now = Date.now();
      // ponytail: fixed per-second budget, 20 Hz poses plus pings fit easily.
      if (now - window > 1000) (window = now), (count = 0);
      if (++count > 60) return;
      if (typeof e.data !== "string" || e.data.length > 2048) return;
      let msg: any;
      try {
        msg = JSON.parse(e.data);
      } catch {
        return;
      }
      if (!id) {
        if (msg?.t !== "hello") return;
        this.room.purge(now);
        const seat = this.room.hello(msg);
        if (typeof seat === "string") {
          send(server, { t: "error", reason: seat });
          server.close(4000, seat);
          return;
        }
        // A reconnect replaces the seat's old socket.
        for (const [ws, sid] of this.sockets)
          if (sid === seat.id) {
            this.sockets.delete(ws);
            try {
              ws.close(4001, "replaced");
            } catch {}
          }
        id = seat.id;
        this.sockets.set(server, id);
        send(server, { t: "welcome", id });
        this.changed();
        return;
      }
      for (const out of this.room.message(id, msg, now)) {
        if (out.to === "self") send(server, out.data);
        else if ((out.data as any).t === "room") this.changed();
        else this.broadcast(out.data, out.to === "others" ? server : undefined);
      }
    });
    const closed = () => {
      if (!this.sockets.has(server)) return;
      this.sockets.delete(server);
      if (this.room.drop(id, Date.now())) {
        this.changed();
        void this.ctx.storage.getAlarm().then(
          (at) => at || this.ctx.storage.setAlarm(Date.now() + GRACE_MS + 250),
        );
      }
    };
    server.addEventListener("close", closed);
    server.addEventListener("error", closed);
    return new Response(null, { status: 101, webSocket: client });
  }
}

export default {
  async fetch(req: Request, env: { ROOMS: DurableObjectNamespace }) {
    const code = new URL(req.url).pathname.match(/^\/room\/([A-Z2-9]{4})$/)?.[1];
    if (!code) return new Response("San GP rooms", { status: 404 });
    return env.ROOMS.get(env.ROOMS.idFromName(code)).fetch(req);
  },
};
