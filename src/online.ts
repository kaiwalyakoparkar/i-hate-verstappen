// Online rooms: one WebSocket to the room relay (server/worker.ts), a clock
// synced to the relay, remote car prediction, and the lobby dialog.
import { Clash } from "./clash";
import { teams } from "./grid";
import { courses, venue } from "./courses";

export const PROTOCOL = 1;
type TeamKey = keyof typeof teams;
export type Config = { circuit: string; time: string; wet: boolean; laps: number };
export type Seat = {
  id: string;
  name: string;
  team: TeamKey;
  racing: boolean;
  finish: number | null;
  away: boolean;
};
export type View = {
  host: string;
  status: "lobby" | "race";
  config: Config;
  go: number;
  players: Seat[];
};
type Hooks = {
  config(): Config;
  onView(view: View, prev: View | null): void;
  onClose(reason: string): void;
};

// Local pages talk to `wrangler dev`; ?relay= overrides for testing.
const local = /^(localhost|127\.|192\.168\.|10\.|172\.|.*\.local$)/.test(
  location.hostname,
);
export const RELAY =
  new URLSearchParams(location.search).get("relay") ||
  (local
    ? "ws://" + location.hostname + ":8790"
    : "wss://sangp-rooms.kaiwalya.workers.dev");
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const isCode = (s: string) => /^[A-HJ-NP-Z2-9]{4}$/.test(s);
const randomCode = () =>
  Array.from(
    crypto.getRandomValues(new Uint8Array(4)),
    (n) => ALPHABET[n % 32],
  ).join("");
const store = {
  get(k: string, f: any) {
    try {
      return JSON.parse(localStorage[k]) ?? f;
    } catch {
      return f;
    }
  },
  set(k: string, v: any) {
    try {
      localStorage[k] = JSON.stringify(v);
    } catch {}
  },
};
const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
const fmt = (t: number) =>
  Math.floor(t / 60) + ":" + (t % 60).toFixed(3).padStart(6, "0");

export const room = {
  code: "",
  me: "",
  view: null as View | null,
  state: "idle" as "idle" | "connecting" | "live" | "reconnecting",
  get seat() {
    return this.view?.players.find((p) => p.id === this.me);
  },
  get host() {
    return !!this.me && this.view?.host === this.me;
  },
};
export const driver = store.get("sanDriver", {
  name: "Driver " + (10 + Math.floor(Math.random() * 90)),
  team: "papaya",
}) as { name: string; team: TeamKey };

let hooks: Hooks,
  ws: WebSocket | null = null,
  key = "",
  mode: "create" | "join" = "join",
  createConfig: Config | null = null,
  wanted = false,
  retry = 0,
  lostAt = 0,
  lastSeen = 0,
  offset = 0,
  samples: [number, number][] = [];
const now = () => performance.timeOrigin + performance.now();
export const serverNow = () => now() + offset;

function send(data: unknown) {
  if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(data));
}
function ping() {
  send({ t: "ping", c: now() });
}
setInterval(() => {
  if (!wanted || !ws) return;
  // A phone that switched networks can hold a dead socket open for minutes,
  // and closing it politely waits on the dead link too: drop it outright.
  if (now() - lastSeen > 7000) lost(ws);
  else ping();
}, 2500);

function connect() {
  room.state = retry ? "reconnecting" : "connecting";
  status();
  const sock = new WebSocket(RELAY + "/room/" + room.code);
  ws = sock;
  lastSeen = now(); // the watchdog gives a new socket 7 s to open and answer
  sock.onopen = () => {
    lastSeen = now();
    sock.send(
      JSON.stringify({
        t: "hello",
        v: PROTOCOL,
        key,
        mode,
        name: driver.name,
        team: driver.team,
        config: createConfig,
      }),
    );
  };
  sock.onmessage = (e) => {
    lastSeen = now();
    let m: any;
    try {
      m = JSON.parse(e.data);
    } catch {
      return;
    }
    if (m.t === "p") pose(m);
    else if (m.t === "pong") {
      const t = now(),
        rtt = t - m.c;
      samples.push([rtt, m.s - (m.c + t) / 2]);
      if (samples.length > 12) samples.shift();
      // The fastest round trip has the least queueing noise in its estimate.
      offset = samples.reduce((a, b) => (b[0] < a[0] ? b : a))[1];
    } else if (m.t === "welcome") {
      room.me = m.id;
      room.state = "live";
      mode = "join";
      retry = lostAt = 0;
      try {
        sessionStorage.sanRoom = JSON.stringify({ code: room.code, key });
      } catch {}
      for (let i = 0; i < 6; i++) setTimeout(ping, i * 120);
      status();
    } else if (m.t === "room") {
      const prev = room.view;
      room.view = m;
      if (m.config.circuit !== venue.id) {
        // Every device loads the host's circuit, then resumes its seat.
        wanted = false;
        sock.close();
        location.hash = m.config.circuit;
        location.reload();
        return;
      }
      render();
      hooks.onView(m, prev);
    } else if (m.t === "error") {
      if (m.reason === "taken" && mode === "create") {
        room.code = randomCode();
        roomParam(room.code);
        render();
        setTimeout(connect, 50);
        return;
      }
      end(m.reason);
    }
  };
  sock.onclose = () => lost(sock);
}
function lost(sock: WebSocket) {
  if (ws !== sock) return;
  ws = null;
  sock.onmessage = sock.onclose = null;
  try {
    sock.close();
  } catch {}
  if (!wanted) return;
  lostAt ||= now();
  // The relay holds the seat for 45 s; stop trying a little before that.
  if (now() - lostAt > 40000) return end("lost");
  room.state = "reconnecting";
  status();
  setTimeout(connect, Math.min(3000, 250 * 2 ** retry++));
}
function end(reason: string) {
  wanted = false;
  ws?.close();
  ws = null;
  room.state = "idle";
  room.view = null;
  room.me = "";
  try {
    delete sessionStorage.sanRoom;
  } catch {}
  roomParam("");
  dialog.close();
  hooks.onClose(reason);
}

function roomParam(code: string) {
  const u = new URL(location.href);
  if (code) u.searchParams.set("room", code);
  else u.searchParams.delete("room");
  history.replaceState(null, "", u);
}
export function openRoom(how: "create" | "join", code = "", fresh = true) {
  if (fresh) key = Array.from(crypto.getRandomValues(new Uint8Array(12)), (n) => n.toString(16).padStart(2, "0")).join("");
  mode = how;
  createConfig = how === "create" ? hooks.config() : null;
  room.code = how === "create" ? randomCode() : code;
  room.view = null;
  room.me = "";
  wanted = true;
  retry = lostAt = 0;
  samples = [];
  roomParam(room.code);
  render();
  if (!dialog.open) dialog.showModal();
  connect();
}
export function leaveRoom() {
  send({ t: "bye" });
  end("left");
}
export const startRace = () => send({ t: "start" });
export const backToGrid = () => send({ t: "lobby" });
export const finish = (time: number) => send({ t: "fin", time });
export const showLobby = () => {
  render();
  if (!dialog.open) dialog.showModal();
};

// Pose stream: 20 Hz from each racing device, predicted forward on receipt.
let lastSent = 0;
export function sendPose(s: number, d: number, v: number, y: number, b: boolean) {
  const k = serverNow();
  if (k - lastSent < 50) return;
  lastSent = k;
  const r = (x: number) => Math.round(x * 100) / 100;
  send({ t: "p", s: r(s), d: r(d), v: r(v), y: r(y), b: b ? 1 : 0, k: Math.round(k) });
}
type Snap = { sent: number; k: number; s: number; d: number; v: number; y: number; b: number; dd: number };
const contacts = new Map<string, Clash>();
export function opponent(id: string) {
  const seat = room.view?.players.find(p => p.id === id);
  const pose = snaps.get(id);
  if (!pose || room.state !== "live" || !seat?.racing || seat.away || seat.finish !== null)
    return null;
  let clash = contacts.get(id);
  if (!clash) contacts.set(id, clash = new Clash());
  return { pose, clash };
}
const snaps = new Map<string, Snap>(),
  shown = new Map<string, { s: number; d: number; y: number; at: number }>();
function pose(m: any) {
  if (![m.s, m.d, m.v, m.y, m.k].every(Number.isFinite)) return;
  const old = snaps.get(m.id);
  // A slow frame can bias the ping midpoint. A car cannot have sent its
  // pose after we received it. Keep wire timestamps for ordering and speed.
  const received = serverNow();
  if (m.k > received + 500 || (old && m.k <= old.sent)) return;
  if (old && m.k - old.sent > 220) contacts.delete(m.id);
  const dd = old && m.k - old.sent <= 220 ? (m.d - old.d) / Math.max(0.02, (m.k - old.sent) / 1000) : Math.sin(m.y) * m.v;
  snaps.set(m.id, { sent: m.k, k: Math.min(m.k, received), s: m.s, d: m.d, v: m.v, y: m.y, b: m.b, dd: Math.max(-8, Math.min(8, dd)) });
}
export function clearPoses() {
  contacts.clear();
  snaps.clear();
  shown.clear();
}
// Where a remote car is now: extrapolate its last pose by its speed, then ease
// the drawn car toward that so corrections never jump. Null once stale.
export function remote(id: string) {
  const n = snaps.get(id);
  if (!n) return null;
  const age = (serverNow() - n.k) / 1000;
  if (age > 3) return null;
  const fresh = age < 0.4,
    h = Math.max(0, Math.min(age, 0.4)),
    forward = Math.cos(n.y) * n.v,
    ts = n.s + forward * h,
    td = n.d + n.dd * h,
    t = performance.now();
  let c = shown.get(id);
  if (!c || Math.abs(ts - c.s) > 30) {
    c = { s: ts, d: td, y: n.y, at: t };
    shown.set(id, c);
  } else {
    const f = Math.min(0.1, (t - c.at) / 1000),
      ease = Math.min(1, f * 8);
    if (fresh) c.s += forward * f;
    c.s += (ts - c.s) * ease;
    c.d += (td - c.d) * ease;
    c.y += (n.y - c.y) * Math.min(1, f * 12);
    c.at = t;
  }
  return { s: c.s, d: c.d, v: Math.abs(n.v), y: c.y, braking: !!n.b };
}

const finishers = (view: View) =>
  view.players
    .filter((p) => p.racing && p.finish !== null)
    .sort((a, b) => a.finish! - b.finish!);
export const winner = (view: View): Seat | undefined => finishers(view)[0];
// Where a finish time places you, before the relay has echoed it back.
export function placing(view: View, time: number) {
  // Use the same stable order as the podium, including exact ties.
  const ranked = finishers({
    ...view,
    players: view.players.map(p => p.id === room.me ? { ...p, finish: time } : p),
  });
  const pos = ranked.findIndex(p => p.id === room.me) + 1;
  return { pos, gap: pos > 1 ? time - ranked[0].finish! : 0 };
}
export function results(view: View) {
  const finished = finishers(view),
    lead = finished[0]?.finish ?? 0;
  const rest = view.players.filter((p) => p.racing && p.finish === null);
  return [...finished, ...rest]
    .map(
      (p, i) =>
        `<p class="ol-row${p.id === room.me ? " own" : ""}${p.finish !== null && !i ? " win" : ""}" style="border-left-color:${teams[p.team].css}">` +
        `<b>${p.finish !== null ? "P" + (i + 1) : "—"}</b>${esc(p.name)}` +
        `<span>${p.finish !== null ? (i ? "+" + (p.finish - lead).toFixed(3) : fmt(p.finish)) : p.away ? "Away" : "Racing"}</span></p>`,
    )
    .join("");
}

const dialog = document.createElement("dialog");
dialog.id = "lobby";
dialog.setAttribute("aria-label", "Online room");
const css = `
#lobby{margin:auto;width:100vw;height:100dvh;max-width:none;max-height:none;padding:0;border:0;border-radius:0;background:radial-gradient(ellipse at 70% 40%,#243244,#0f141d 55%,#090c12);overflow:auto;overscroll-behavior:contain}
#lobby .ol-shell{max-width:980px;margin:auto;padding:clamp(14px,4vw,48px);min-height:100%;display:flex;flex-direction:column;gap:clamp(14px,3vh,28px)}
#lobby .ol-top{display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #ffffff32;padding-bottom:14px}
#lobby .ol-top b{font:italic 900 clamp(21px,3vw,34px) Arial;letter-spacing:-.04em}
#lobby button{flex:none;width:auto;margin:0;padding:11px 15px}
#lobby button:focus-visible,#lobby input:focus-visible{outline:3px solid #fff;outline-offset:2px}
#lobby small{display:block;font:700 11px/1.4 monospace;letter-spacing:1.4px;color:#afbdcc;text-transform:uppercase}
#lobby .ol-code{display:flex;align-items:end;gap:10px;flex-wrap:wrap}
#lobby .ol-code strong{display:block;font:italic 900 clamp(54px,10vw,96px)/.9 Arial;letter-spacing:.06em;color:#ff8319;margin-right:12px}
#lobby .ol-grid{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:clamp(16px,4vw,48px)}
#lobby .ol-race{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px}
#lobby .ol-race button{flex:1}
#lobby .ol-race span{float:none;padding:10px 12px;border:1px solid #ffffff24;border-radius:5px;background:#ffffff08}
#lobby input[type=text]{width:100%;height:auto;margin-top:6px;padding:12px;font:700 17px Arial;color:#fff;background:#0b0f16;border:1px solid #ffffff40;border-radius:5px;user-select:text;touch-action:manipulation}
#lobby .ol-teams{display:grid;grid-template-columns:repeat(5,1fr);gap:6px;margin-top:8px}
#lobby .ol-teams button{height:44px;padding:0;border:2px solid #ffffff30;background:var(--c)}
#lobby .ol-teams button[aria-pressed=true]{border-color:#fff;box-shadow:0 0 0 3px #ff8319}
#lobby .ol-teams button:disabled{opacity:.18;cursor:not-allowed}
#lobby .ol-row,#podium .ol-row{display:flex;gap:12px;align-items:center;margin:6px 0;padding:11px 12px;background:#ffffff08;border-left:5px solid;font:bold 16px Arial;color:#fff}
#lobby .ol-row b,#podium .ol-row b{min-width:28px;color:#afbdcc;font:700 13px monospace}
#lobby .ol-row span,#podium .ol-row span{margin-left:auto;font:700 12px monospace;color:#afbdcc;float:none;font-variant-numeric:tabular-nums}
#lobby .ol-row.own,#podium .ol-row.own{background:#ff841d1c}
#lobby .ol-row.win,#podium .ol-row.win{padding:15px 12px;font-size:19px;font-style:italic;background:linear-gradient(90deg,#ffc93c2e,#ffc93c08)}
#lobby .ol-row.win b,#podium .ol-row.win b{color:#ffc93c;font-style:normal}
#lobby .ol-row.win span,#podium .ol-row.win span{color:#fff;font-style:normal}
#lobby .ol-foot{display:flex;gap:12px;align-items:center;margin-top:auto;border-top:1px solid #ffffff26;padding-top:16px}
#lobby .ol-foot p{margin:0;flex:1}
#lobby #olStart{background:#ff8015;color:#100e0c;font-weight:900;font-size:19px;min-width:220px;padding:15px 18px}
#lobby #olStart:disabled{background:#3a3d46;color:#9aa3af;cursor:default}
#lobby .ol-net{color:#ffcf70}
@media(max-width:720px){#lobby .ol-grid{grid-template-columns:1fr}#lobby .ol-foot{flex-direction:column;align-items:stretch}#lobby #olStart{min-width:0}}
`;
dialog.innerHTML = `<style>${css}</style><div class="ol-shell">
<div class="ol-top"><b><em>///</em> ONLINE ROOM</b><button id="olLeave">Leave　×</button></div>
<div class="ol-code"><div><small>Room code · share it</small><strong id="olCode">····</strong></div><button id="olCopy">Copy link</button><button id="olShare" hidden>Share</button></div>
<div class="ol-grid"><div>
<small>Your driver</small><input type="text" id="olName" maxlength="14" autocomplete="off" spellcheck="false" aria-label="Your name">
<small style="margin-top:16px">Team colour</small><div class="ol-teams" id="olTeams"></div>
<small style="margin-top:16px">Race</small><div class="ol-race" id="olRace"></div>
</div><div><small id="olCount">Drivers</small><div id="olPlayers"></div></div></div>
<div class="ol-foot"><p id="olStatus" role="status" aria-live="polite"></p><button id="olStart">Start race ↗</button></div></div>`;
document.body.append(dialog);
const $ = (id: string) => dialog.querySelector("#" + id) as HTMLElement;
const nameInput = $("olName") as HTMLInputElement;
nameInput.value = driver.name;
let nameTimer = 0;
nameInput.oninput = () => {
  driver.name = nameInput.value;
  store.set("sanDriver", driver);
  clearTimeout(nameTimer);
  nameTimer = setTimeout(() => send({ t: "set", name: driver.name }), 300);
};
$("olTeams").innerHTML = Object.entries(teams)
  .map(
    ([k, t]) =>
      `<button data-team="${k}" style="--c:${t.css}" aria-label="${t.name}" title="${t.name}"></button>`,
  )
  .join("");
$("olTeams").onclick = (e) => {
  const k = (e.target as HTMLElement).dataset.team as TeamKey | undefined;
  if (!k) return;
  driver.team = k;
  store.set("sanDriver", driver);
  send({ t: "set", team: k });
};
const link = () =>
  location.origin + location.pathname + "?room=" + room.code + location.hash;
$("olCopy").onclick = async () => {
  try {
    await navigator.clipboard.writeText(link());
    $("olCopy").textContent = "Copied ✓";
  } catch {
    $("olCopy").textContent = link();
  }
  setTimeout(() => ($("olCopy").textContent = "Copy link"), 2000);
};
$("olShare").hidden = !navigator.share;
$("olShare").onclick = () =>
  navigator.share?.({ title: "San GP", text: "Race me in San GP · room " + room.code, url: link() }).catch(() => {});
$("olLeave").onclick = () => leaveRoom();
dialog.oncancel = (e) => e.preventDefault();
$("olRace").onclick = (e) => {
  const what = (e.target as HTMLElement).dataset.cfg,
    c = room.view?.config;
  if (!what || !c || !room.host) return;
  const next = (list: any[], v: any) => list[(list.indexOf(v) + 1) % list.length];
  if (what === "circuit")
    send({ t: "config", circuit: next(courses.map((x) => x.id), c.circuit) });
  if (what === "time") send({ t: "config", time: next(["Day", "Sunset", "Night"], c.time) });
  if (what === "wet") send({ t: "config", wet: !c.wet });
  if (what === "laps") send({ t: "config", laps: next([1, 3, 5], c.laps) });
};
$("olStart").onclick = () => {
  if (room.view?.status === "race") backToGrid();
  else startRace();
};

function status() {
  const el = $("olStatus"),
    v = room.view,
    me = room.seat;
  el.classList.toggle("ol-net", room.state !== "live");
  if (room.state === "connecting") el.textContent = "Connecting to the room…";
  else if (room.state === "reconnecting") el.textContent = "Connection dropped · reconnecting…";
  else if (!v) el.textContent = "";
  else if (v.status === "race")
    el.textContent = me?.racing
      ? me.finish !== null
        ? "You finished. Waiting for the others."
        : "Race in progress."
      : "Race in progress · you start in the next one.";
  else if (v.players.filter((p) => !p.away).length < 2)
    el.textContent = "Send the code to a friend. The race needs 2 drivers.";
  else el.textContent = room.host ? "Everyone's here? Start when ready." : "Waiting for the host to start.";
  const start = $("olStart") as HTMLButtonElement;
  start.hidden = !room.host;
  start.textContent = v?.status === "race" ? "Back to grid" : "Start race ↗";
  start.disabled =
    room.state !== "live" ||
    (v?.status === "lobby" && v.players.filter((p) => !p.away).length < 2);
}
function render() {
  $("olCode").textContent = room.code || "····";
  const v = room.view;
  status();
  if (!v) return;
  const taken = new Map(v.players.filter((p) => p.id !== room.me).map((p) => [p.team, p.name]));
  dialog.querySelectorAll<HTMLButtonElement>("#olTeams button").forEach((b) => {
    const k = b.dataset.team as TeamKey;
    b.disabled = taken.has(k) || v.status === "race";
    b.setAttribute("aria-pressed", String(room.seat?.team === k));
    b.title = teams[k].name + (taken.has(k) ? " · " + taken.get(k) : "");
  });
  const c = v.config,
    course = courses.find((x) => x.id === c.circuit)!,
    host = room.host && v.status === "lobby";
  const item = (cfg: string, text: string) =>
    host ? `<button data-cfg="${cfg}">${text} ⇄</button>` : `<span>${text}</span>`;
  $("olRace").innerHTML =
    item("circuit", course.name) +
    item("time", c.time) +
    item("wet", c.wet ? "Rain" : "Dry") +
    item("laps", c.laps + (c.laps === 1 ? " lap" : " laps"));
  $("olCount").textContent = `Drivers · ${v.players.length} / 8`;
  $("olPlayers").innerHTML =
    v.status === "race" && room.seat?.racing
      ? results(v)
      : v.players
          .map(
            (p) =>
              `<p class="ol-row${p.id === room.me ? " own" : ""}" style="border-left-color:${teams[p.team].css}">${esc(p.name)}<span>${[
                p.id === v.host ? "HOST" : "",
                p.id === room.me ? "YOU" : "",
                p.away ? "RECONNECTING" : "",
              ]
                .filter(Boolean)
                .join(" · ")}</span></p>`,
          )
          .join("");
}

export function mountOnline(h: Hooks) {
  hooks = h;
  // A shared link (?room=CODE) or a circuit reload resumes or joins the room.
  const code = new URLSearchParams(location.search).get("room")?.toUpperCase() ?? "";
  let saved: { code: string; key: string } | null = null;
  try {
    saved = JSON.parse(sessionStorage.sanRoom ?? "null");
  } catch {}
  if (saved && saved.code === code && isCode(code)) {
    key = saved.key;
    openRoom("join", code, false);
  } else if (isCode(code)) openRoom("join", code);
}
