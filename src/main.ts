import { projectTrack } from "./projection";
import { mountGarage } from "./garage";
import { telemetry } from "./telemetry";
import { armLights, lights } from "./start";
import { mountPicker } from "./picker";
import { botColors, botEntries, playerEntry, playerNumber, teams } from "./grid";
import * as net from "./online";
import { venue } from "./courses";
import { Timing, penTag, plus } from "./timing";
import { rivals, drive, seeded, type Field } from "./rivals";
import { trails, clearTrails } from "./trails";
import { RaceAudio } from "./audio";
import {
  Car,
  dt,
  clamp,
  defaults,
  raceGap,
  resolveContact,
  wrapAngle,
} from "./sim";
import {
  L,
  mod,
  profile,
  at,
  pose,
  line,
  bends,
  cam,
  renderer,
  updateMirrors,
  draw,
  car,
  weather,
} from "./world";
import { disclaimer, team } from "./brand";
import css from "./style.css?inline";
document.head.appendChild(document.createElement("style")).textContent = css;
const $ = (id: string) => document.getElementById(id) as any;
const read = (k: string, f: any) => {
  try {
    return JSON.parse(localStorage[k]) ?? f;
  } catch {
    return f;
  }
};
const save = (k: string, v: any) => {
  try {
    localStorage[k] = JSON.stringify(v);
  } catch {}
};
const opt = {
  race: true,
  time: "Day",
  wet: false,
  ...defaults,
  line: false,
  sound: true,
  exhaust: 3,
  spokes: 20,
  quality: innerWidth < 800 ? "Mobile" : "High",
  camera: 0,
  split: false,
  laps: 3,
  pace: 1,
  online: false,
  ...read("sanWeekend", read("papayaWeekend", {})),
};
// Discard deprecated switches when loading a pre-rename setup.
for (const k of Object.keys(opt))
  if (
    ![
      "race",
      "time",
      "wet",
      "line",
      "sound",
      "exhaust",
      "spokes",
      "quality",
      "camera",
      "split",
      "laps",
      "pace",
      "online",
      ...Object.keys(defaults),
    ].includes(k)
  )
    delete opt[k];
const labels: any = {
  steer: "Steering assist",
  braking: "Brake assist",
  tc: "Traction control",
  abs: "ABS",
  auto: "Automatic gears",
  line: "Racing line",
  sound: "Engine audio",
};
// Condition segments: one drawn 24px stroke set, so every option shows at once.
const ico = (d: string) =>
  `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const seg = (v: string | number, face: string, text: string) =>
  `<button role="radio" data-v="${v}">${face}<span>${text}</span></button>`;
const sky = [
  ["Day", "M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0zM12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"],
  ["Sunset", "M2.5 17h19M8 21h8M7 17a5 5 0 0 1 10 0M12 6.5V9M17.7 11.3l1.4-1.4M6.3 11.3 4.9 9.9"],
  ["Night", "M20 14.5A8 8 0 1 1 9.5 4a7.5 7.5 0 0 0 10.5 10.5zM18 2.5v3M16.5 4h3"],
]
  .map(([v, d]) => seg(v, ico(d), v))
  .join("");
const track = // Dry is open tarmac, Rain a cloud: neither reuses the sky glyphs.
  seg("Dry", ico("M4 21 9 3M20 21 15 3M12 4v1.5M12 9v2.5M12 15.5V20"), "Dry") +
  seg("Rain", ico("M6.5 14a3.5 3.5 0 0 1 .4-6.98 5 5 0 0 1 9.7 1.2A3 3 0 0 1 17 14zM8.5 17 7 20.5M12.5 17 11 20.5M16.5 17 15 20.5"), "Rain");
const distance = [1, 3, 5]
  .map((n) => seg(n, `<b>${n}</b> `, n === 1 ? "lap" : "laps"))
  .join("");
const chequer = `<svg class="ico" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 15V2.5h10v7h-10"/><path fill="currentColor" stroke="none" d="M3.5 2.5H6V6H3.5zM8.5 2.5H11V6H8.5zM6 6h2.5v3.5H6zM11 6h2.5v3.5H11z"/></svg>`;
document.querySelector("main")!.innerHTML = `
<section id="menu">
<header><strong>///</strong> RACE WEEKEND <small><b>${venue.code}</b>${venue.gp.toUpperCase()}</small></header>
<article>
<h1>SAN <em>GP</em></h1>
<div class="tag"><b>${playerNumber}</b>Morris<i></i>${team}</div>
<button id="venue"><b>${venue.name}</b><div>${venue.gp} · ${(L / 1000).toFixed(3)} km</div><small>Select circuit<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg></small><svg id="outline" viewBox="0 0 96 66" aria-hidden="true"></svg></button>
<div class="pair" id="formats" role="group" aria-label="Format"><button id="solo">Solo</button><button id="mode">AI race</button><button id="versus">2 players</button><button id="online">Online</button></div>
<div id="conditions" role="group" aria-label="Conditions"><div id="sky" role="radiogroup" aria-label="Time of day"><small aria-hidden="true">Time</small>${sky}</div><div id="rain" role="radiogroup" aria-label="Track"><small aria-hidden="true">Track</small>${track}</div><div id="laps" role="radiogroup" aria-label="Race distance"><small aria-hidden="true">${chequer}Laps</small>${distance}</div></div>
<div class="pair" id="netRow"><input id="roomCode" maxlength="4" placeholder="CODE" autocomplete="off" autocapitalize="characters" spellcheck="false" aria-label="Room code"><button id="join">Join room</button></div>
<div id="netMsg" role="status" aria-live="polite"></div>
<div id="duo">Morris · WASD / Hale · Arrows<br>First teammate across the line wins.</div>
<div class="actions"><button id="go">Drive<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14m-6-6 6 6-6 6"/></svg></button><button id="garage"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94z"/></svg>Garage</button><button id="settings"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M21 4h-7M10 4H3m18 8h-9m-4 0H3m18 8h-5m-4 0H3M14 2v4m-6 4v4m8 4v4"/></svg>Settings</button></div>
<div id="record"></div>
<div id="spec"></div>
</article><footer>${disclaimer}</footer></section>
<dialog id="workshop"></dialog><dialog id="choose"></dialog>
<dialog id="results"><button id="back">Close timing　×</button><div id="sheet"></div></dialog>
<dialog id="panel"><h2>Settings</h2>
${Object.keys(labels)
  .map(
    (k) =>
      "<label>" + labels[k] + '<input type=checkbox id="' + k + '"></label>',
  )
  .join("")}
<label>Steering<select id="steerRate"><option value="0.6">Gentle</option><option value="0.8">Smooth</option><option value="1">Standard</option><option value="1.25">Quick</option><option value="1.5">Sharp</option></select></label>
<label>Handling<select id="handling"><option value="1">Demanding</option><option value="0">Responsive</option></select></label>
<label>AI pace<select id="pace"><option value="0.83">Club</option><option value="1">Sport</option><option value="1.09">Pro</option></select></label>
<label>Exhaust<select id="exhaust"><option value="0">Engine only</option><option value="1">Deep growl</option><option value="2">High revs</option><option value="3">Rough overrun</option><option value="4">Tunnel echo</option></select></label>
<label>Camera<select id="camera"><option value="0">Close chase</option><option value="4">Far chase</option><option value="5">Rear wing</option><option value="1">T-cam</option><option value="2">Cockpit</option><option value="3">Nose</option></select></label>
<label>Graphics<select id=quality><option>Mobile</option><option>High</option><option>Ultra</option></select></label>
<p>W throttle · S brake · A/D steer · X reverse · Arrow keys also work · Space for boost · Q/E shift · C camera · R recover · Esc pause · T timing · F performance</p>
<button id="done">Done</button></dialog>
<section hidden id="hud"><div id="liveClock"></div><div id="timing"></div><div id="tower"></div><div id="lamps"></div><div id="launch"></div><div id="flag" role="status"></div><div id="tags"></div><div id="second"></div><div id="camName"></div><div id="tools"><button id="times">TIMING</button><button id="recover">RESET</button><button id="reverse">REV</button><button id="boost">ERS</button><button id="down">−</button><button id="up">+</button><button id="view">CAM</button><button id="mute" aria-pressed="false">SOUND</button><button id="pause">Ⅱ</button></div>
<canvas id="map" width="240" height="300"></canvas>
<div id="notice"></div><div id="dash"></div><div id="pedals"></div><div id="touch"><div><button id="left">◀</button><button id="right">▶</button></div><div><button id="stop">BRK</button><button id="gas">GO</button></div></div>
<div id="hint">W GAS　 S BRAKE　 A / D STEER　 X REVERSE　 R RESET　 SPACE &nbsp; BOOST　 C &nbsp; CAMERA　 ESC &nbsp; PAUSE</div></section>
<dialog id="break"><h2 id="result"></h2><div id="raceCard"></div><div id="podium"></div><button id="resume">Resume</button><button id="chart">Timing chart</button><button id="restart">Restart</button><button id="stint">Telemetry</button><button id="home">Menu</button></dialog>`;
let player = car();
const homeCar = player,
  ghost = car(0x99eaff, true);
ghost.traverse((o: any) => {
  if (o.material) {
    o.material.transparent = true;
    o.material.opacity = 0.32;
  }
});
let safeUntil = 0;
type Rival = {
  contact?: ReturnType<typeof net.opponent>;
  g: any;
  braking: boolean;
  lateralSpeed: number;
  s: number;
  d: number;
  v: number;
  yaw?: number;
  id?: string;
  css?: string;
};
const aiBots: Rival[] = Array.from({ length: 19 }, (_, i) => ({
  g: car(botColors[i], true),
  braking: false,
  lateralSpeed: 0,
  s: 0,
  d: 0,
  v: 0,
}));
// Online races swap the AI grid for the other players' cars.
let bots = aiBots,
  entries: { name: string; team: (typeof teams)[keyof typeof teams] }[] =
    botEntries;
const mateIndex = botEntries.findIndex((b) => b.name === "Hale"),
  mate = bots[mateIndex];
const teamCars = new Map<string, any>(),
  ownCars = new Map<string, any>();
let second = new Car();
const tags: HTMLElement[] = [];
let state = "menu",
  p = new Car(),
  speeds = profile(false),
  elapsed = 0,
  lapStart = 0,
  lap = 1,
  frames: number[][] = [],
  best: any = null,
  lastLap = "",
  fps = 0,
  perf = false,
  clock = 0;
const key = () => venue.id + (opt.wet ? "rainLap2" : "dryLap2");
const fmt = (t: number) =>
  Math.floor(t / 60) + ":" + (t % 60).toFixed(3).padStart(6, "0");
function resize() {
  cam.aspect = innerWidth / innerHeight;
  renderer.setPixelRatio(
    Math.min(
      devicePixelRatio,
      { Mobile: 1, High: 1.5, Ultra: 2 }[opt.quality as string] || 1,
    ),
  );
  renderer.setSize(innerWidth, innerHeight);
}
onresize = resize;
function refresh() {
  player.userData.fit(opt.tyre, opt.spokes);
  clearTrails();
  save("sanWeekend", opt);
  resize();
  weather(opt.wet, opt.time, opt.quality);
  speeds = profile(opt.wet);
  best = read(key(), null);
  const format = opt.online
    ? "online"
    : !opt.race
      ? "solo"
      : opt.split
        ? "versus"
        : "mode";
  for (let id of ["solo", "mode", "versus", "online"])
    $(id).setAttribute("aria-pressed", String(id === format));
  $("netRow").hidden = !opt.online;
  $("go").firstChild.textContent = opt.online ? "Create room " : "Drive ";
  $("laps").hidden = !opt.race;
  // One tab stop per group: the checked segment; arrows move within (see pick).
  for (const [id, v] of [
    ["sky", opt.time],
    ["rain", opt.wet ? "Rain" : "Dry"],
    ["laps", opt.laps],
  ] as [string, unknown][])
    for (const b of $(id).querySelectorAll("button")) {
      b.setAttribute("aria-checked", String(b.dataset.v === String(v)));
      b.tabIndex = b.dataset.v === String(v) ? 0 : -1;
    }
  $("duo").hidden = !opt.split;
  $("hint").textContent = opt.split
    ? "MORRIS　WASD · R RESET　　 HALE　ARROWS · P RESET　　 ESC PAUSE"
    : "W GAS　 S BRAKE　 A / D STEER　 X REVERSE　 R RESET　 SPACE BOOST　 C CAMERA　 T TIMING　 M MUTE　 ESC PAUSE";
  $("hud").classList.toggle("split", opt.split);
  $("mute").textContent = opt.sound ? "SOUND" : "MUTED";
  $("mute").setAttribute("aria-pressed", String(!opt.sound));
  // The best lap for this circuit shows in every mode; races add the grid.
  $("record").innerHTML =
    "<div><small>Personal best</small><b>" +
    (best ? fmt(best.time) : "—:——.———") +
    "</b></div>" +
    (opt.race
      ? "<div><small>Grid</small>" +
        (opt.online
          ? "Up to 8 drivers / own devices"
          : opt.split
            ? "2 local drivers / 18 AI"
            : "19 AI rivals / 10 teams") +
        "</div>"
      : "");
  $("spec").innerHTML = [
    ["Tyre", opt.tyre],
    ["Pressure", opt.pressure + " psi"],
    ["Wings", opt.frontWing + "–" + opt.wing],
    ["Spokes", opt.spokes],
  ]
    .map(([k, v]) => "<div><small>" + k + "</small>" + v + "</div>")
    .join("");
  line.visible = false;
  ghost.visible = false;
  for (const b of aiBots) b.g.visible = false;
  for (const g of teamCars.values()) g.visible = false;
}
let board = new Timing(),
  nextSample = 0;
// Track limits for each human car (0 Morris, 1 Hale): count an excursion once,
// re-arm only when the car is back inside, and show the verdict for 3 s.
let armed = [true, true],
  alerts = ["", ""],
  alertUntil = [0, 0];
const driverOf = (k: number) => (k ? board.all[mateIndex + 1] : board.me);
function offTrack(k: number) {
  if (!armed[k]) return;
  armed[k] = false;
  alerts[k] = board.limits(driverOf(k));
  alertUntil[k] = elapsed + 3;
}
function limits(k: number, d: number) {
  if (Math.abs(d) > 9.4) offTrack(k);
  else if (Math.abs(d) < 9) armed[k] = true;
}
// The verdict stays up while the car is still off, and for 3 s after.
const verdict = (k: number) => (elapsed < alertUntil[k] || !armed[k] ? alerts[k] : "");
mountPicker((id) => read(id + (opt.wet ? "rainLap2" : "dryLap2"), null)?.time);
$("times").onclick = () => {
  pause();
  $("chart").click();
};
$("chart").onclick = () => {
  $("sheet").innerHTML = board.report();
  $("results").showModal();
};
$("back").onclick = () => $("results").close();
mountGarage(opt, player, refresh, venue.name);
refresh();
for (const id of ["solo", "mode", "versus", "online"])
  $(id).onclick = () => {
    opt.race = id !== "solo";
    opt.split = id === "versus";
    opt.online = id === "online";
    $("netMsg").textContent = "";
    refresh();
  };
// Radio groups: click a segment, or arrow through them (selection follows focus).
function pick(id: string, set: (v: string) => void) {
  const group = $(id);
  group.onclick = (e: MouseEvent) => {
    const b = (e.target as Element).closest("button");
    if (!b) return;
    set(b.dataset.v!);
    refresh();
  };
  group.onkeydown = (e: KeyboardEvent) => {
    const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[
      e.key
    ];
    if (!step) return;
    e.preventDefault();
    const all = [...group.querySelectorAll("button")],
      next = all[(all.indexOf(document.activeElement) + step + all.length) % all.length];
    next.click();
    next.focus();
  };
}
pick("sky", (v) => (opt.time = v));
pick("rain", (v) => {
  opt.wet = v === "Rain";
  opt.tyre = opt.wet ? "Rain" : "Soft";
});
pick("laps", (v) => (opt.laps = +v));
$("settings").onclick = () => {
  for (let k of [...Object.keys(labels), "quality", "pace", "camera", "exhaust", "steerRate", "handling"])
    $(k)[labels[k] ? "checked" : "value"] = opt[k];
  $("panel").showModal();
};
$("done").onclick = () => {
  for (let k in labels) opt[k] = $(k).checked;
  opt.pace = +$("pace").value;
  opt.steerRate = +$("steerRate").value;
  opt.handling = +$("handling").value;
  opt.camera = +$("camera").value;
  opt.exhaust = +$("exhaust").value;
  opt.quality = $("quality").value;
  $("panel").close();
  refresh();
};
const keys = new Set<string>();
const audio = new RaceAudio();
function unlock() {
  if (opt.sound) audio.start();
}
$("up").onclick = () => (p.gear = Math.min(8, p.gear + 1));
$("down").onclick = () => (p.gear = Math.max(1, p.gear - 1));
let raceGo = 0,
  pendingGo = false,
  done = false,
  flagged = false,
  finishAt = 0;
// Your finish, placed against the room's other finish times.
function standing() {
  const v = net.room.view,
    { pos, gap } = v ? net.placing(v, finishAt) : { pos: 0, gap: 0 };
  $("break").classList.toggle("win", pos === 1);
  return (pos === 1 ? "You win" : pos ? "P" + pos : "Finished") + " · " + fmt(finishAt) + (pos > 1 ? " · +" + gap.toFixed(3) : "");
}
const seatTeam = (q: net.Seat) => teams[q.team] ?? playerEntry.team;
// Drive your chosen team's car online; the papaya car everywhere else.
function useCar(team: string) {
  const color = (teams as any)[team]?.color ?? playerEntry.team.color;
  let g = color === playerEntry.team.color ? homeCar : ownCars.get(team);
  if (!g) ownCars.set(team, (g = car(color)));
  if (g === player) return;
  player.visible = false;
  player = g;
  player.visible = true;
  player.userData.fit(opt.tyre, opt.spokes);
}
let field: Field;
function start() {
  telemetry.reset(opt, venue.name);
  const view = opt.online ? net.room.view : null,
    racers = view ? view.players.filter((q) => q.racing) : [],
    others = racers.filter((q) => q.id !== net.room.me),
    me = racers.find((q) => q.id === net.room.me),
    // Online cars line up abreast on the start line so nobody starts ahead.
    lane = (id: string) =>
      (racers.findIndex((q) => q.id === id) - (racers.length - 1) / 2) * 2.4;
  bots = view
    ? others.map((q) => {
        const team = seatTeam(q);
        let g = teamCars.get(q.team);
        if (!g) teamCars.set(q.team, (g = car(team.color, true)));
        return { g, braking: false, lateralSpeed: 0, s: 0, d: 0, v: 0, yaw: 0, id: q.id, css: team.css };
      })
    : aiBots;
  entries = view
    ? others.map((q) => ({ name: q.name, team: seatTeam(q) }))
    : botEntries;
  for (const b of aiBots) b.g.visible = false;
  board = new Timing(
    opt.laps,
    entries,
    me ? { name: me.name, team: seatTeam(me) } : playerEntry,
  );
  done = flagged = false;
  $("flag").classList.remove("show");
  armLights(opt.sound);
  second = new Car();
  armed = [true, true];
  alerts = ["", ""];
  nextSample = 0;
  $("tower").innerHTML = "";
  clearTrails();
  $("up").hidden = $("down").hidden = opt.auto;
  unlock();
  $("break").close();
  $("lobby").close();
  $("menu").hidden = true;
  $("hud").hidden = false;
  line.visible = opt.line;
  p = new Car();
  if (opt.race) p.d = me ? lane(me.id) : 2.6;
  // A fresh seed deals new personalities and tactics every race.
  field = rivals(bots.length, seeded((Math.random() * 2 ** 32) >>> 0), bends, speeds, opt.laps * L);
  bots.forEach((b, i) => {
    b.s = view ? 0 : (i + 1) * 8;
    b.braking = false;
    b.lateralSpeed = b.yaw = 0;
    b.d = view ? lane(b.id!) : i % 2 ? 2.6 : -2.6;
    b.v = 0;
    b.g.visible = opt.race;
  });
  if (opt.split) {
    bots[0].s = mate.s;
    bots[0].d = mate.d;
    second.d = mate.d = -2.6;
    second.s = mate.s = 0;
  }
  board.sample(0, 0, opt.race ? bots : []);
  $("tower").innerHTML = board.tower();
  state = "drive";
  elapsed = view ? (net.serverNow() - view.go) / 1000 : -3;
  lapStart = 0;
  lap = 1;
  frames = [];
  lastLap = "";
  keys.clear();
}
function startOnline() {
  const view = net.room.view,
    seat = net.room.seat;
  if (!view || !seat) return;
  const c = view.config;
  if (opt.wet !== c.wet) opt.tyre = c.wet ? "Rain" : "Soft";
  Object.assign(opt, { time: c.time, wet: c.wet, laps: c.laps, race: true, split: false, online: true });
  useCar(seat.team);
  safeUntil = 0;
  net.clearPoses();
  refresh();
  start();
}
// Back from a race to the room: the lobby dialog sits over the menu.
function toLobby() {
  pendingGo = false;
  state = "menu";
  audio.pause();
  $("break").close();
  $("menu").hidden = false;
  $("hud").hidden = true;
  refresh();
  if (net.room.view) net.showLobby();
}
const reasons: Record<string, string> = {
  notfound: "No room with that code. Check it with your friend.",
  full: "That room already has 8 drivers.",
  lost: "Lost the connection to the room.",
  update: "A newer version of San GP is out. Reload the page to join.",
  bad: "Couldn't join that room.",
};
net.mountOnline({
  config: () => ({ circuit: venue.id, time: opt.time, wet: opt.wet, laps: opt.laps }),
  onView(view) {
    if (!opt.online) {
      // Arrived through a shared link: switch the menu to online.
      Object.assign(opt, { online: true, race: true, split: false });
      refresh();
    }
    const seat = net.room.seat;
    if (view.status === "race" && seat?.racing && view.go !== raceGo) {
      raceGo = view.go;
      pendingGo = true;
    }
    if (view.status === "lobby" && raceGo) {
      raceGo = 0;
      if (state !== "menu" || pendingGo) toLobby();
    }
    if (done && $("break").open) {
      $("podium").innerHTML = net.results(view);
      $("result").textContent = standing();
    }
    // Someone else took the chequered flag: tell the drivers still racing.
    const win = net.winner(view);
    if (win && !flagged && !done && state !== "menu" && seat?.racing && win.id !== net.room.me) {
      flagged = true;
      const f = $("flag");
      f.textContent = win.name + " wins";
      f.style.setProperty("--c", seatTeam(win).css);
      f.classList.remove("show");
      void f.offsetWidth;
      f.classList.add("show");
    }
  },
  onClose(reason) {
    raceGo = 0;
    if (state !== "menu" || pendingGo) toLobby();
    useCar("papaya");
    refresh();
    $("netMsg").textContent = reasons[reason] ?? "";
  },
});
$("go").onclick = () => {
  $("netMsg").textContent = "";
  if (opt.online) net.openRoom("create");
  else start();
};
$("restart").onclick = start;
$("roomCode").oninput = () =>
  ($("roomCode").value = $("roomCode").value.toUpperCase().replace(/[^A-Z0-9]/g, ""));
// Braces matter: an on* handler that returns false cancels the keystroke.
$("roomCode").onkeydown = (e: KeyboardEvent) => {
  if (e.key === "Enter") $("join").click();
};
$("join").onclick = () => {
  const code = $("roomCode").value;
  $("netMsg").textContent = net.isCode(code)
    ? ""
    : "Room codes are 4 letters and numbers, like K7PQ.";
  if (net.isCode(code)) net.openRoom("join", code);
};
function pause(end = false) {
  if (state !== "drive") return;
  state = "pause";
  if (elapsed > 0 && elapsed > board.me.t)
    board.sample(elapsed, p.s, opt.race ? bots : []);
  audio.pause();
  keys.clear();
  $("break").classList.remove("win");
  if (end && opt.online) {
    done = true;
    finishAt = elapsed + board.me.penalty;
    net.finish(finishAt);
  }
  const duel =
    board.rows.indexOf(driverOf(1)) < board.rows.indexOf(board.me) ? "Hale" : "Morris";
  $("restart").hidden = opt.online;
  $("home").textContent = opt.online ? "Lobby" : "Menu";
  $("podium").innerHTML = opt.online
    ? end && net.room.view
      ? net.results(net.room.view)
      : ""
    : end
    ? (opt.split
        ? "<h3>" + duel + " wins the duel</h3>"
        : "") +
      board.rows
        .slice(0, 3)
        .map(
          (r, i) =>
            '<p style="padding-left:12px;border-left:4px solid ' +
            r.team.css +
            '">P' +
            (i + 1) +
            "　" +
            r.name +
            " · " +
            r.team.name +
            "</p>",
        )
        .join("")
    : "";
  $("result").textContent = end
    ? opt.online
      ? standing()
      : opt.split
        ? duel + " wins · " + fmt(elapsed)
        : "P" + (board.rows.indexOf(board.me) + 1) + " / 20 · " + fmt(elapsed + board.me.penalty) + plus(board.me.penalty)
    : "Paused";
  telemetry.save(end ? $("result").textContent : undefined);
  $("raceCard").innerHTML = "";
  $("resume").hidden = end;
  $("break").showModal();
  $("break").scrollTop = 0;
  if (end) telemetry.card($("raceCard"), $("result").textContent);
}
$("pause").onclick = () => pause();
$("break").oncancel = (e: Event) => e.preventDefault();
$("resume").onclick = () => {
  state = "drive";
  $("break").close();
  unlock();
};
$("home").onclick = () => {
  if (opt.online && net.room.view) return toLobby();
  state = "menu";
  $("break").close();
  $("menu").hidden = false;
  $("hud").hidden = true;
  refresh();
};
$("view").onclick = () => {
  const order = [0, 4, 5, 1, 2, 3];
  opt.camera = order[(order.indexOf(opt.camera) + 1) % order.length];
  $("camName").textContent = [
    "Close chase",
    "T-cam",
    "Cockpit",
    "Nose",
    "Far chase",
    "Rear wing",
  ][opt.camera];
  $("camName")
    .getAnimations()
    .forEach((a: Animation) => a.cancel());
  $("camName").animate(
    [{ opacity: 1 }, { opacity: 1, offset: 0.65 }, { opacity: 0 }],
    1400,
  );
  save("sanWeekend", opt);
};
$("mute").onclick = () => {
  opt.sound = !opt.sound;
  if (opt.sound && state === "drive") audio.start();
  else audio.pause();
  $("mute").textContent = opt.sound ? "SOUND" : "MUTED";
  $("mute").setAttribute("aria-pressed", String(!opt.sound));
  save("sanWeekend", opt);
};
$("recover").onclick = () => {
  p.recover();
  if (opt.online) safeUntil = net.serverNow() + 1200;
  if (elapsed > 0) offTrack(0);
};
onblur = () => {
  keys.clear();
  pause();
};
onkeydown = (e) => {
  if (
    $("workshop").open ||
    e.repeat ||
    $("panel").open ||
    $("results").open ||
    $("choose").open ||
    $("lobby").open
  )
    return;
  if (e.code === "Escape") {
    if (state === "pause" && !$("resume").hidden) $("resume").click();
    else pause();
    return;
  }
  if (state !== "drive") return;
  e.preventDefault();
  keys.add(e.code);
  if (e.code === "KeyC") $("view").click();
  if (e.code === "KeyT") $("times").click();
  if (e.code === "KeyM") $("mute").click();
  if (e.code === "KeyF") perf = !perf;
  if (opt.split && e.code === "KeyP") {
    second.recover();
    if (elapsed > 0) offTrack(1);
  }
  if (e.code === "KeyR") $("recover").click();
  if (!opt.auto)
    p.gear = clamp(p.gear + +(e.code === "KeyE") - +(e.code === "KeyQ"), 1, 8);
};
onkeyup = (e) => keys.delete(e.code);
let gas: number | null = null,
  brake: number | null = null;
for (let [id, k] of Object.entries({
  left: "ArrowLeft",
  right: "ArrowRight",
  gas: "ArrowUp",
  stop: "ArrowDown",
  reverse: "KeyX",
  boost: "Space",
})) {
  let el = $(id);
  el.onpointerdown = (e: PointerEvent) => {
    el.setPointerCapture(e.pointerId);
    keys.add(k);
    if (id === "gas") gas = 1;
  };
  el.onpointermove = (e: PointerEvent) => {
    if ((id === "gas" || id === "stop") && el.hasPointerCapture(e.pointerId)) {
      const pedal = clamp(
        ((el.getBoundingClientRect().bottom - e.clientY) / el.offsetHeight) *
          1.6,
        0,
        1,
      );
      if (id === "gas") gas = pedal;
      else brake = pedal;
    }
  };
  el.onlostpointercapture = () => {
    keys.delete(k);
    if (id === "gas") gas = null;
    if (id === "stop") brake = null;
  };
}
const held = (a: string, b: string) =>
  +(keys.has(a) || (!opt.split && keys.has(b)));
let padDown = false,
  padUp = false;
function input() {
  let pad = navigator.getGamepads?.()[0],
    trigger = (i: number) => pad?.buttons[i]?.value || 0;
  if (!opt.auto) {
    if (trigger(4) > 0.5 && !padDown) p.gear = Math.max(1, p.gear - 1);
    if (trigger(5) > 0.5 && !padUp) p.gear = Math.min(8, p.gear + 1);
  }
  padDown = trigger(4) > 0.5;
  padUp = trigger(5) > 0.5;
  return {
    turn:
      held("KeyD", "ArrowRight") - held("KeyA", "ArrowLeft") ||
      (Math.abs(pad?.axes[0] || 0) > 0.1 ? pad!.axes[0] : 0),
    gas: Math.max(trigger(7), held("KeyW", "ArrowUp") * (gas ?? 1)),
    brake: Math.max(trigger(6), held("KeyS", "ArrowDown") * (brake ?? 1)),
    reverse: keys.has("KeyX") || trigger(1) > 0.5,
    boost: keys.has("Space") || trigger(0),
  };
}
function rank() {
  return 1 + bots.filter((b) => b.s >= opt.laps * L || b.s > p.s).length;
}
function tick(u: any) {
  elapsed += dt;
  if (elapsed < 0) {
    p.rpm = 3500 + u.gas * 8300;
    p.gas = u.gas;
    p.brake = u.brake;
    return;
  }
  if (opt.split) {
    const i = Math.floor(mod(second.s));
    second.step(
      {
        gas: +keys.has("ArrowUp"),
        brake: +keys.has("ArrowDown"),
        turn: +keys.has("ArrowRight") - +keys.has("ArrowLeft"),
        boost: keys.has("ShiftRight"),
        reverse: keys.has("Slash"),
      },
      bends[i],
      speeds[mod(i + 10)],
      { ...opt, auto: true },
    );
    mate.s = second.s;
    mate.d = second.d;
    mate.v = second.v;
    mate.braking = second.brake > 0.1;
  }
  let draft = 0;
  const finish = opt.laps * L;
  if (opt.race)
    for (let [i, b] of bots.entries()) {
      if (b.s >= finish || (opt.online && (!b.contact || raceGo + elapsed * 1000 - b.contact.pose.k > 220))) continue;
      const gap = raceGap(b.s - p.s, L);
      if (gap > 0 && gap < 34 && Math.abs(b.d - p.d) < 2)
        draft = Math.max(draft, 1 - gap / 34);
      if (opt.online || (opt.split && b === mate)) continue;
      drive(field, i, b, p, bots, opt.pace);
      if (b.s >= finish) {
        b.s = finish;
        b.g.visible = false;
      }
    }
  const i = Math.floor(mod(p.s));
  p.step(u, bends[i], speeds[mod(i + 10)], opt, draft);
  if (opt.online && p.s < finish) {
    const now = raceGo + elapsed * 1000;
    if (now >= safeUntil)
      for (const b of bots)
        b.contact?.clash.touch(p, b.contact.pose, now, L, finish);
  }
  if (opt.race && !opt.online) {
    for (let j = 0; j < bots.length; j++) {
      const b = bots[j];
      if (b.s >= finish) continue;
      const body = opt.split && b === mate ? second : b;
      if (p.s < finish) resolveContact(p, body, L);
      for (let k = 0; k < j; k++) {
        const other = bots[k];
        if (other.s < finish)
          resolveContact(body, opt.split && other === mate ? second : other, L);
      }
    }
    if (opt.split) {
      mate.s = second.s;
      mate.d = second.d;
      mate.v = second.v;
      limits(1, second.d);
    }
    for (const b of bots)
      if (b.s >= finish && (!opt.split || b !== mate)) {
        b.s = finish;
        b.g.visible = false;
      }
  }

  limits(0, p.d);
  if (!opt.race && frames.length <= (elapsed - lapStart) * 25)
    frames.push([p.s - (lap - 1) * L, p.d, p.yaw + p.drift]);
  if (
    elapsed >= nextSample ||
    p.s >= L * lap ||
    (opt.split && second.s >= opt.laps * L)
  ) {
    board.sample(elapsed, p.s, opt.race ? bots : []);
    telemetry.sample(elapsed, p);
    nextSample = elapsed + 0.05;
    $("tower").innerHTML = board.tower();
  }
  if (opt.split && second.s >= opt.laps * L) {
    pause(true);
    return;
  }
  if (p.s >= L * lap) {
    // Penalty seconds earned on this lap count towards its time and the best lap.
    const pen = board.me.pens[lap - 1] || 0,
      time = elapsed - lapStart + pen;
    if (!opt.race && (!best || time < best.time)) {
      best = { time, frames, pen };
      save(key(), best);
    }
    lastLap = fmt(time) + plus(pen);
    lapStart = elapsed;
    lap++;
    frames = [];
    if (opt.race && lap > opt.laps) pause(true);
  }
}
let ctx = $("map").getContext("2d");
const route = Array.from({ length: Math.ceil(L / 8) }, (_, i) => at(i * 8));
const xx = route.map((a) => a.x),
  zz = route.map((a) => a.z);
const centerX = (Math.min(...xx) + Math.max(...xx)) / 2,
  centerZ = (Math.min(...zz) + Math.max(...zz)) / 2;
const factor = Math.min(
  207 / (Math.max(...xx) - Math.min(...xx)),
  262 / (Math.max(...zz) - Math.min(...zz)),
);
const onMap = (a: { x: number; z: number }) =>
  projectTrack(a.x, a.z, centerX, centerZ, factor, 240, 300) as [
    number,
    number,
  ];
const shape = new Path2D();
route.forEach((a) => shape.lineTo(...onMap(a)));
shape.closePath();
const sectorPaths = [0,1,2].map(i => {
  const path = new Path2D();
  for (let j=0;j<=240;j++) path.lineTo(...onMap(at(L*(i+j/240)/3)));
  return path;
});
const wideHud = matchMedia("(pointer:fine) and (min-width: 900px) and (min-height: 560px)");
function map() {
  ctx.clearRect(0, 0, 240, 300);
  ctx.strokeStyle = "#10131ab0";
  ctx.lineWidth = 11;
  ctx.stroke(shape);
  ctx.strokeStyle = "#fff";
  ctx.lineWidth = 5;
  if ($("hud").classList.contains("broadcast")) {
    sectorPaths.forEach((path,i) => {
      ctx.strokeStyle = ["#61ebdd","#c4a1ff","#ffd375"][i];
      ctx.stroke(path);
    });
    const [x,y] = onMap(at(0));
    for (let i=0;i<4;i++) for (let j=0;j<3;j++) {
      ctx.fillStyle = (i+j)%2 ? "#141622" : "#fff";
      ctx.fillRect(x+i*4,y-14+j*4,4,4);
    }
  } else ctx.stroke(shape);
  function dot(s: number, r: number, c: string) {
    let a = at(s);
    ctx.beginPath();
    ctx.arc(...onMap(a), r, 0, 7);
    ctx.fillStyle = c;
    ctx.fill();
  }
  dot(L / 3, 5, "#52ffc6");
  dot((2 * L) / 3, 5, "#52ffc6");
  if (opt.race)
    bots.forEach((b) => {
      if (b.g.visible) dot(b.s, 4, b.css ?? "#779dff");
    });
  const [x, y] = onMap(at(p.s, p.d));
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-player.rotation.y);
  ctx.beginPath();
  ctx.moveTo(0, -17);
  ctx.lineTo(12, 12);
  ctx.lineTo(0, 7);
  ctx.lineTo(-12, 12);
  ctx.closePath();
  ctx.lineWidth = 4;
  ctx.strokeStyle = "#100d09";
  ctx.stroke();
  ctx.fillStyle = "#ff901e";
  ctx.fill();
  ctx.restore();
}
function delta() {
  if (elapsed < 0 || opt.race || !best) return "";
  let a = 0,
    b = best.frames.length - 1,
    dist = mod(p.s);
  while (a < b) {
    let mid = (a + b) >> 1;
    if (best.frames[mid][0] < dist) a = mid + 1;
    else b = mid;
  }
  let gap =
    elapsed - lapStart + (board.me.pens[lap - 1] || 0) - a / 25 - (best.pen || 0);
  return "<br>Δ " + (gap >= 0 ? "+" : "") + gap.toFixed(2) + " s";
}
// Keep the tower below the timing panel and, on the broadcast HUD, below the
// alert, however many lines they wrap to.
const alertSize = new ResizeObserver(([e]) =>
  $("hud").style.setProperty("--alert", (e.target as HTMLElement).offsetHeight + "px"),
);
new ResizeObserver(() =>
  $("hud").style.setProperty("--timing", $("timing").offsetHeight + "px"),
).observe($("timing"));
// Track-limits flag: the latest verdict, else the penalty that counts, which is
// the race total or, in a time trial, this lap's.
const flag = () =>
  verdict(0) || penTag(opt.race ? board.me.penalty : board.me.pens[lap - 1] || 0);
// Keep the instruments mounted so live telemetry only updates changed values.
function updateBroadcast() {
  if (!$("sessionType")) {
    $("timing").innerHTML = `
      <div class="sessionHead"><strong>SGP</strong><div id="sessionType"></div></div>
      <div class="lineup"><b id="position"></b> <div id="lapCount"></div></div>
      <div class="stat">Personal best<b id="pbTime"></b></div>
      <div class="stat">Previous<b id="prevTime"></b></div>
      <div id="raceAlert"></div>`;
    // Drop the tower below the alert, however many lines it wraps to.
    alertSize.disconnect();
    alertSize.observe($("raceAlert"));
    $("liveClock").innerHTML = `
      <div id="bands"><div>S1</div><div>S2</div><div>S3</div></div>
      <div class="clockFace"><div id="trackName"></div><b id="lapClock"></b></div>
      <div class="stat"><div id="lapMetres"></div><b id="gapTime"></b></div>`;
    $("dash").innerHTML = `
      <div class="velocity">
        <div class="speedStack"><div id="aeroMode"></div>
          <div class="speedLine"><b id="speedNo"></b> <small>KM/H</small></div>
        </div>
        <div class="transmission"><b id="gearNo"></b><div id="gearMode"></div></div>
      </div>
      <div class="powerPack">
        <div class="batteryLine"><div>ERS <b id="battery"></b></div>
          <div class="batteryTrack"></div><div id="flow"></div></div>
        <div class="engineLine"><div id="revCount"></div><div id="tyreState"></div></div>
      </div>`;
  }
  function set(id: string, value: string) {
    if ($(id).textContent !== value) $(id).textContent = value;
  }
  set("sessionType", opt.online ? "Online race" : opt.race ? "Grand Prix" : "Time trial");
  set("position", opt.race ? "P"+rank()+" / "+(bots.length+1) : playerNumber + "  MORRIS");
  set("lapCount", "LAP "+(opt.race ? Math.min(lap,opt.laps)+" / "+opt.laps : lap));
  set("pbTime", best ? fmt(best.time) + plus(best.pen) : "—");
  set("prevTime", lastLap || "—");
  set("raceAlert", [flag(), p.damage && "WING DAMAGE", perf && fps+" FPS"].filter(Boolean).join(" · "));
  set("trackName", venue.name);
  set("lapClock", fmt(Math.max(0,elapsed-lapStart)));
  set("lapMetres", "Lap distance");
  set("gapTime", Math.floor(clamp(p.s-(lap-1)*L,0,L))+" m"+delta().replace("<br>","  "));
  const active = board.me.splits.length % 3;
  board.me.sectors.forEach((time,i) => {
    const band = $("bands").children[i];
    const label = "S"+(i+1)+(Number.isFinite(time) ? "  "+time.toFixed(2) : "");
    if (band.textContent !== label) band.textContent = label;
    band.classList.toggle("current",active===i);
  });
  set("gearNo", p.reverse ? "R" : String(p.gear));
  set("speedNo", String(Math.round(p.v*3.6)));
  set("gearMode", opt.auto ? "Auto" : "Man");
  set("revCount", Math.round(p.rpm)+" RPM");
  set("battery", Math.round(p.energy*100)+"%");
  set("flow", p.brake>0 && p.energy<1 ? "Harvest" :
    p.energy>0 && p.gas>.8 && !p.brake && p.v>16 ? "Deploy" : "Ready");
  set("aeroMode", p.straight && p.brake<.05 && p.v>30 ? "Straight mode" : "Corner mode");
  set("tyreState", Math.round(p.heat)+"°C · "+Math.round(100-p.wear*100)+"% tyres");
  $("dash").style.setProperty("--charge", (p.energy*100)+"%");
  $("dash").classList.toggle("upshift", p.rpm >= 12000);
  $("dash").classList.toggle("harvest", p.brake>0 && p.energy<1);
}
type Tagged = { s: number; g: any; name: string; css: string };
// Rivals as seen from one driver: split screen swaps Hale's car for Morris's.
function rivalsOf(viewer: "p" | "second"): Tagged[] {
  if (!opt.race) return [];
  const now = opt.online ? net.serverNow() : 0;
  const list: Tagged[] = [];
  for (const [i, b] of bots.entries()) {
    if (viewer === "second" && b === mate) continue;
    if (opt.online && (!b.contact || now - b.contact.pose.k > 220)) continue;
    list.push({ s: b.s, g: b.g, name: entries[i].name, css: entries[i].team.css });
  }
  if (viewer === "second")
    list.push({ s: p.s, g: player, name: playerEntry.name, css: playerEntry.team.css });
  return list;
}
// Tags for the viewport [x0, x0 + w) from the camera as it stands: a tag
// over cars up to 85 m ahead, and for cars tailing within 40 m or alongside
// an arrow in their colour, on a ring round your car, pointing at them.
// `used` counts tags already placed this frame by an earlier viewport.
let tagsUsed = 0;
function drawTags(me: number, body: any, rivals: Tagged[], x0: number, w: number, used = 0) {
  const taken: { x: number; y: number }[] = [];
  let ahead = 0,
    rear = 0;
  // Select the closest threats first, including lapped cars across the line.
  const distance = (r: Tagged) => raceGap(r.s - me, L);
  rivals.sort((a, b) => Math.abs(distance(a)) - Math.abs(distance(b)));
  for (const r of rivals) {
    const dist = distance(r);
    if (!r.g.visible || dist > 85 || dist < -40) continue;
    const pt = r.g.position.clone();
    pt.y += 1.62;
    let x: number, y: number;
    if (dist >= 3) {
      pt.project(cam);
      x = x0 + ((pt.x + 1) * w) / 2;
      y = ((1 - pt.y) * innerHeight) / 2;
      if (
        ahead >= 3 ||
        pt.z > 1 ||
        pt.z < 0 ||
        x < x0 + 60 ||
        x > x0 + w - 60 ||
        y < 60 ||
        taken.some((q) => Math.abs(q.x - x) < 116 && Math.abs(q.y - y) < 25)
      )
        continue;
      ahead++;
      taken.push({ x, y });
    } else {
      if (rear >= 4) continue;
      rear++;
      // Their offset from your car in camera axes (+x screen right, +z
      // back), so the arrow is right for every camera.
      const rel = pt
        .sub(body.position)
        .applyQuaternion(cam.quaternion.clone().invert());
      const a = clamp(Math.atan2(rel.x, rel.z), -1.75, 1.75);
      x = x0 + w / 2 + w * 0.28 * Math.sin(a);
      y = innerHeight * (0.62 + 0.27 * Math.cos(a));
    }
    const el = (tags[used++] ??= $("tags").appendChild(document.createElement("div")));
    el.hidden = false;
    el.className = dist < 3 ? "rear" : "";
    el.style.left = x + "px";
    el.style.top = y + "px";
    if (dist < 3) {
      // Nearer cars get a bigger arrow.
      const a = Math.atan2(x - x0 - w / 2, y - innerHeight * 0.62);
      el.textContent = "▼";
      el.style.borderLeft = "";
      el.style.color = r.css;
      el.style.transform = `translate(-50%, -50%) rotate(${-a}rad) scale(${1.4 + dist / 57})`;
    } else {
      el.textContent = r.name + "  " + Math.round(dist) + " m";
      el.style.borderLeft = "3px solid " + r.css;
      el.style.color = el.style.transform = "";
    }
  }
  for (const el of tags.slice(used)) el.hidden = true;
  return used;
}
function render(t: number, deltaTime: number) {
  cam.clearViewOffset();
  if (state === "menu") {
    pose(player, 0, 0);
    player.userData.setRain(opt.wet, t / 1000, false);
    player.userData.setAero(false, 1);
    player.userData.update?.(0, 0, 1, 3500, 0, 0);
    // Fit the rear three-quarter silhouette to the space beside the
    // controls, or above them in portrait. Preserve the lens angle as
    // the layout changes rather than altering the car's proportions.
    const panel = document
      .querySelector("#menu article")
      ?.getBoundingClientRect();
    const stacked = cam.aspect <= 1 || (panel?.width ?? 0) > innerWidth * 0.69;
    const left = stacked
      ? 0.04
      : Math.min(0.67, (panel?.right ?? innerWidth * 0.4) / innerWidth + 0.026);
    const right = 0.966;
    const top = stacked ? 0.071 : 0.19;
    const bottom = stacked
      ? Math.max(
          0.218,
          Math.min(
            0.55,
            (panel?.top ?? innerHeight * 0.45) / innerHeight - 0.027,
          ),
        )
      : 0.895;
    const span = Math.max(
      0.634 / (right - left),
      (0.24 * cam.aspect) / (bottom - top),
    );
    const motion = (player.userData.menuMotion ??= window.matchMedia?.(
      "(prefers-reduced-motion: reduce)",
    ));
    const arc = motion?.matches ? 0 : Math.sin(t * 0.00021);
    cam.fov = (360 / Math.PI) * Math.atan(span / (2 * cam.aspect));
    cam.position.set(4.62 + 0.28 * arc, 1.19 + 0.05 * arc, -5.48 + 0.23 * arc);
    cam.lookAt(0, 0.56, 0);
    cam.setViewOffset(
      innerWidth,
      innerHeight,
      innerWidth * (0.5 - (left + right) / 2 + 0.032 / span),
      innerHeight * (0.5 - (top + bottom) / 2 + (0.022 * cam.aspect) / span),
      innerWidth,
      innerHeight,
    );
  } else {
    pose(player, p.s, p.d, p.yaw + p.drift);
    player.userData.setRain(opt.wet, elapsed, p.brake > 0.1);
    player.userData.setAero(p.straight && p.brake < 0.05 && p.v > 30, deltaTime);
    if (opt.race)
      for (const b of bots) {
        pose(
          b.g,
          b.s,
          b.d,
          opt.split && b === mate ? second.yaw + second.drift : (b.yaw ?? 0),
        );
        b.g.userData.setRain(opt.wet, elapsed, b.braking);
        b.g.userData.setAero(
          !b.braking && b.v > 30 && Math.abs(bends[Math.floor(mod(b.s))]) < 0.001,
          deltaTime,
        );
      }
    let sample =
      !opt.race && best?.frames[Math.floor((elapsed - lapStart) * 25)];
    ghost.visible = !!sample;
    if (sample) pose(ghost, sample[0], sample[1], sample[2]);
    player.userData.update?.(
      p.wheel,
      p.v * (p.reverse ? -1 : 1),
      p.gear,
      p.rpm,
      p.brake,
      deltaTime,
    );
    const [y, z, focus, fov] = [
      [2.04, -7.6, 0.12, 49],
      [1.49, -0.52, -2.18, 54],
      [0.862, -0.057, 0.47, 67],
      [0.41, 2.34, 0.43, 70],
      [2.52, -9.6, 0.15, 51],
      [1.26, -4.95, 0.47, 60],
    ][opt.camera];
    const offset = Math.abs(p.d),
      rough = offset > 16 ? 0.042 : offset > 8 ? 0.024 : 0.002;
    const shake =
      Math.sin(p.s * 2.9) * rough * Math.min(1, p.v / 16) +
      p.impact * 0.05 * Math.sin(t * 0.07);
    cam.aspect = ((opt.split ? 0.5 : 1) * innerWidth) / innerHeight;
    const extra = Math.max(0, 1.13 / cam.aspect - 1);
    cam.fov = fov + p.v * (z < -3 ? 0.026 : 0.012);
    cam.position.copy(
      player.localToWorld(
        at(0).set(0, y + shake, z - (z < -3 ? extra * 2.1 : 0)),
      ),
    );
    cam.lookAt(
      player.localToWorld(
        at(0).set(-p.side * 0.009, focus - p.brake * 0.14 + shake * 0.4, 10),
      ),
    );
    cam.rotateZ(0.00059 * p.side);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    tagsUsed = drawTags(p.s, player, rivalsOf("p"), 0, opt.split ? Math.floor(innerWidth / 2) : innerWidth);
    trails(p, player, bots, opt.wet, deltaTime);
    if (opt.sound) {
      audio.pack(p, opt.race ? bots.filter((b) => b.g.visible) : [], elapsed);
      audio.update(p, opt.wet, opt.exhaust);
    }

    lights(elapsed, opt.sound);
    // The excursion's verdict (warning or penalty) rides under the off-track call.
    const call = verdict(0).replace("TRACK LIMITS · ", ""),
      under = call && "\n" + call;
    $("notice").textContent =
      elapsed < 0
        ? ""
        : offset > 16
          ? "GRAVEL" + under
          : offset > 9.4
            ? "OFF TRACK" + under
            : call
              ? "TRACK LIMITS" + under
              : Math.cos(p.yaw) < -0.3
              ? "WRONG WAY"
              : p.impact > 0.2
                ? "CONTACT"
                : "";
    $("hud").classList.toggle("fast", p.v > 14);
    $("pedals").style.setProperty("--gas", p.gas);
    $("pedals").style.setProperty("--brake", p.brake);
    const broadcast = wideHud.matches && !opt.split;
    $("hud").classList.toggle("broadcast", broadcast);
    if (broadcast) updateBroadcast();
    else {
      const flags = flag();
      $("timing").innerHTML =
        (opt.race ? "P" + rank() + " / " + (bots.length + 1) + "　" : "") +
        "LAP " +
        Math.min(lap, opt.race ? opt.laps : lap) +
        (opt.race ? " / " + opt.laps : "") +
        "<br><b>" +
        fmt(Math.max(0, elapsed - lapStart)) +
        "</b><br>" +
        (lastLap ? "LAST " + lastLap : best ? "BEST " + fmt(best.time) + plus(best.pen) : "") +
        delta() +
        (flags && "<br>" + flags) +
        (p.damage ? "<br>WING DAMAGE" : "") +
        (perf ? "<br>" + fps + " FPS" : "");
      $("dash").innerHTML =
        '<i style="width:' +
        p.rpm / 140 +
        '%"></i><em>' +
        (p.reverse ? "R" : p.gear) +
        "</em> " +
        Math.round(p.v * 3.6) +
        " <small>KM/H</small><div>ERS " +
        Math.round(p.energy * 100) +
        "%　" +
        Math.round(p.heat) +
        "°C　" +
        Math.round(100 - p.wear * 100) +
        "%</div>";
    }
    map();
  }
  // The eye camera sits inside the helmet. Keep the near plane close
  // enough to retain the halo all the way to the edge of the viewport.
  player.userData.head.visible = state === "menu" || opt.camera !== 2;
  cam.updateProjectionMatrix();
  if (state !== "menu" && (opt.camera === 1 || opt.camera === 2)) updateMirrors(player, t);
  if (!opt.split || state === "menu") {
    cam.aspect = innerWidth / innerHeight;
    cam.updateProjectionMatrix();
    draw(t, state === "menu" ? 0 : p.v, opt.split && state !== "menu");
  } else {
    const w = Math.floor(innerWidth / 2),
      h = innerHeight;
    renderer.setScissorTest(true);
    renderer.setScissor(0, 0, w, h);
    renderer.setViewport(0, 0, w, h);
    draw(t, state === "menu" ? 0 : p.v, opt.split && state !== "menu");
    renderer.setScissor(w, 0, innerWidth - w, h);
    renderer.setViewport(w, 0, innerWidth - w, h);
    cam.position.copy(
      mate.g.localToWorld(
        at(0).set(0, 1.76, -5.6 - Math.max(0, 1.13 / cam.aspect - 1) * 2.1),
      ),
    );
    cam.lookAt(mate.g.localToWorld(at(0).set(0, 0.16, 10)));
    player.userData.head.visible = true;
    cam.fov = 55 + second.v * 0.05;
    cam.updateProjectionMatrix();
    draw(t, second.v, true);
    drawTags(second.s, mate.g, rivalsOf("second"), w, innerWidth - w, tagsUsed);
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, innerWidth, h);
    const place =
      1 +
      bots.filter((b) => b !== mate && b.s > second.s).length +
      Number(p.s >= second.s);
    const flag = verdict(1) || penTag(driverOf(1).penalty);
    $("second").textContent =
      "HALE   P" +
      place +
      "   ·   " +
      Math.round(second.v * 3.6) +
      " KM/H   ·   L" +
      Math.min(opt.laps, 1 + Math.floor(Math.max(0, second.s) / L)) +
      (flag && "   ·   " + flag);
  }
}
function syncRivals() {
  const line = opt.laps * L;
  for (const b of bots) {
    b.contact = net.opponent(b.id!);
    const r = net.remote(b.id!);
    b.g.visible = !!r && r.s < line;
    if (!r) continue;
    b.s = Math.min(r.s, line);
    b.d = r.d;
    b.v = r.v;
    b.yaw = r.y;
    b.braking = r.braking;
  }
}
let prev = performance.now(),
  acc = 0,
  count = 0;
function loop(t: number) {
  let delta = Math.min(0.1, (t - prev) / 1000);
  prev = t;
  count++;
  if (t - clock >= 1000) {
    fps = Math.round((count * 1000) / (t - clock));
    count = 0;
    clock = t;
  }
  // Start as soon as the race is called: the cars sit on the grid with dark
  // lamps until the countdown, so everyone sees the field before lights.
  if (pendingGo) {
    pendingGo = false;
    startOnline();
  }
  if (state === "drive" && opt.online && raceGo) {
    // Online, the race clock is the relay's clock: every device shares
    // lights-out, and a hidden tab or pause costs real race time.
    syncRivals();
    const target = (net.serverNow() - raceGo) / 1000,
      u = input();
    // Bound catch-up work without reducing slow devices to one 2 ms
    // physics tick per frame. A paused tab still loses the skipped time.
    elapsed = Math.max(elapsed, target - 0.25);
    while (elapsed + dt <= target && state === "drive") tick(u);
  } else if (state === "drive") {
    acc += delta;
    const u = input();
    while (acc >= dt && state === "drive") {
      tick(u);
      acc -= dt;
    }
  }
  if (opt.online && raceGo && !done && state === "drive" && net.serverNow() >= safeUntil)
    net.sendPose(p.s, p.d, p.reverse ? -p.v : p.v, wrapAngle(p.yaw + p.drift), p.brake > 0.1);
  if (!$("workshop").open && state !== "pause") render(t, delta);
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
if ("serviceWorker" in navigator && import.meta.env.PROD)
  navigator.serviceWorker.register("./sw.js");
