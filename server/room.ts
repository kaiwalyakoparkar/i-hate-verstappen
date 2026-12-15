// Online room rules. Pure logic, no Cloudflare APIs, so node tests can run it.
// The Durable Object in worker.ts owns one Room per code and moves messages.

export const TEAMS = [
  "papaya",
  "mistral",
  "astral",
  "falco",
  "orion",
  "vektor",
  "summit",
  "sakura",
  "riva",
  "north",
];
export const CIRCUITS = ["britain", "italy", "bahrain", "japan"];
const TIMES = ["Day", "Sunset", "Night"];
// Bump when the message format changes; older pages are told to reload.
export const PROTOCOL = 1;
export const MAX_PLAYERS = 8;
// A dropped phone, or one reloading onto a new circuit over slow mobile data,
// gets this long to come back before its seat is freed.
export const GRACE_MS = 45000;
// Lights-out is scheduled this far ahead: about five seconds sitting on the
// grid with everyone's cars in view, then the three-second countdown.
export const START_DELAY_MS = 8500;

export type Player = {
  id: string;
  key: string;
  name: string;
  team: string;
  racing: boolean;
  finish: number | null;
  gone: number;
};
export type Out = { to: "all" | "others" | "self"; data: unknown };

export function cleanName(name: unknown) {
  // Letters, digits, space and . _ - only: safe to drop into HTML on any client.
  const s = String(name ?? "")
    .replace(/[^\p{L}\p{N} ._-]/gu, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 14);
  return s || "Driver";
}
const num = (x: unknown, lo: number, hi: number) =>
  typeof x === "number" && Number.isFinite(x) && x >= lo && x <= hi;

export class Room {
  players: Player[] = [];
  host = "";
  status: "lobby" | "race" = "lobby";
  config = { circuit: "britain", time: "Day", wet: false, laps: 3 };
  go = 0;
  nextId = 1;

  get live() {
    return this.players.filter((p) => !p.gone);
  }
  view() {
    return {
      t: "room",
      host: this.host,
      status: this.status,
      config: this.config,
      go: this.go,
      players: this.players.map(({ id, name, team, racing, finish, gone }) => ({
        id,
        name,
        team,
        racing,
        finish,
        away: gone > 0,
      })),
    };
  }
  private freeTeam(want: unknown, self?: Player) {
    const taken = new Set(
      this.players.filter((p) => p !== self).map((p) => p.team),
    );
    if (typeof want === "string" && TEAMS.includes(want) && !taken.has(want))
      return want;
    return TEAMS.find((t) => !taken.has(t))!;
  }
  // First message on a socket. Returns the seat, or an error reason.
  hello(msg: any): Player | string {
    const key = typeof msg?.key === "string" ? msg.key.slice(0, 64) : "";
    if (msg?.v !== PROTOCOL) return "update";
    if (key.length < 8) return "bad";
    const back = this.players.find((p) => p.key === key);
    if (back) {
      back.gone = 0;
      return back;
    }
    if (msg.mode === "create" && this.players.length) return "taken";
    if (msg.mode !== "create" && !this.players.length) return "notfound";
    if (this.players.length >= MAX_PLAYERS) return "full";
    const p: Player = {
      id: String(this.nextId++),
      key,
      name: cleanName(msg.name),
      team: this.freeTeam(msg.team),
      racing: false,
      finish: null,
      gone: 0,
    };
    this.players.push(p);
    if (!this.host) this.host = p.id;
    if (msg.mode === "create" && msg.config) this.configure(msg.config);
    return p;
  }
  private configure(c: any) {
    if (CIRCUITS.includes(c.circuit)) this.config.circuit = c.circuit;
    if (TIMES.includes(c.time)) this.config.time = c.time;
    if (typeof c.wet === "boolean") this.config.wet = c.wet;
    if ([1, 3, 5].includes(c.laps)) this.config.laps = c.laps;
  }
  // Handle one message from a seated player. Returns what to send, and to whom.
  message(id: string, msg: any, now: number): Out[] {
    const me = this.players.find((p) => p.id === id);
    if (!me || !msg || typeof msg.t !== "string") return [];
    const isHost = id === this.host;
    switch (msg.t) {
      case "p": {
        // Pose: forward only known numeric fields, stamped with the sender id.
        if (this.status !== "race" || !me.racing) return [];
        const { s, d, v, y, b, k } = msg;
        if (
          !num(s, -1e3, 1e6) ||
          !num(d, -60, 60) ||
          !num(v, -100, 200) ||
          !num(y, -10, 10) ||
          !num(k, 0, 1e14)
        )
          return [];
        return [{ to: "others", data: { t: "p", id, s, d, v, y, b: b ? 1 : 0, k } }];
      }
      case "ping":
        return num(msg.c, -1e15, 1e15)
          ? [{ to: "self", data: { t: "pong", c: msg.c, s: now } }]
          : [];
      case "set":
        if (msg.name !== undefined) me.name = cleanName(msg.name);
        if (msg.team !== undefined && this.status === "lobby")
          me.team = this.freeTeam(msg.team, me);
        return [{ to: "all", data: this.view() }];
      case "config":
        if (!isHost || this.status !== "lobby") return [];
        this.configure(msg);
        return [{ to: "all", data: this.view() }];
      case "start":
        if (!isHost || this.status !== "lobby" || this.live.length < 2)
          return [];
        this.status = "race";
        this.go = now + START_DELAY_MS;
        for (const p of this.players) {
          p.racing = !p.gone;
          p.finish = null;
        }
        return [{ to: "all", data: this.view() }];
      case "fin":
        if (
          this.status !== "race" ||
          !me.racing ||
          me.finish !== null ||
          !num(msg.time, 1, 36000)
        )
          return [];
        me.finish = msg.time;
        return [{ to: "all", data: this.view() }];
      case "lobby":
        if (!isHost || this.status !== "race") return [];
        this.status = "lobby";
        this.go = 0;
        for (const p of this.players) {
          p.racing = false;
          p.finish = null;
        }
        return [{ to: "all", data: this.view() }];
      case "bye":
        this.remove(id);
        return [{ to: "all", data: this.view() }];
    }
    return [];
  }
  // Socket closed without a goodbye: hold the seat for GRACE_MS.
  drop(id: string, now: number) {
    const p = this.players.find((q) => q.id === id);
    if (!p || p.gone) return false;
    // The host keeps the room through a reload or a blip; it only passes on
    // when their seat is freed.
    p.gone = now;
    return true;
  }
  // Free seats whose grace ran out. Returns true when the room changed.
  purge(now: number) {
    const stale = this.players.filter((p) => p.gone && now - p.gone >= GRACE_MS);
    stale.forEach((p) => this.remove(p.id));
    return stale.length > 0;
  }
  private remove(id: string) {
    this.players = this.players.filter((p) => p.id !== id);
    if (this.host === id) this.host = this.live[0]?.id ?? this.players[0]?.id ?? "";
    if (!this.players.length) {
      this.status = "lobby";
      this.go = 0;
    }
  }
}
