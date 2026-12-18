import * as T from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { blueprint } from "./blueprint";
import { benchmark, compounds } from "./sim";
import { telemetry } from "./telemetry";
import { lap, corners, STEP, type Lap } from "./lap";
import { at, L } from "./track";
import { playerEntry, playerNumber } from "./grid";
import type { Group } from "three";

const controls = [
  ["frontWing", "Front wing", 1, 10, "", "Higher settings increase front grip and drag."],
  ["wing", "Rear wing", 1, 10, "", "Add downforce for stability through fast corners."],
  ["pressure", "Cold pressure", 20, 28, " psi", "Lower pressure improves compliance. Higher pressure reduces rolling resistance."],
  ["suspension", "Spring stiffness", 1, 10, "", "Soften for kerbs or stiffen for faster direction changes."],
  ["bias", "Front brake bias", 50, 62, "%", "Shift braking forward for stability or rearward for rotation."],
  ["diff", "Differential lock", 1, 10, "", "Reduce lock to help the car turn under power."],
] as const;
const tyreNames = ["Soft", "Medium", "Hard", "Inter", "Rain"] as const;
const tyreInk = ["#ff4838", "#ffcd37", "#f4f6f9", "#50da78", "#409aff"];
const presets: Record<string, number[]> = {
  Balanced: [5, 5, 24, 5, 56, 5],
  Speed: [3, 2, 26, 7, 56, 6],
  Grip: [9, 9, 23, 6, 55, 4],
  Wet: [8, 10, 22, 3, 57, 3],
};
const corner = ["FL", "FR", "RL", "RR"];
const cornerName = ["Front left", "Front right", "Rear left", "Rear right"];
const WINDOW = 5;
// A 240° gauge arc from fraction f0 to f1 of its scale, centred at (cx, cy).
function arc(f0: number, f1: number, r: number, cx = 80, cy = 70) {
  const p = (f: number) => {
    const a = ((210 - 240 * f) * Math.PI) / 180;
    return (cx + r * Math.cos(a)).toFixed(2) + " " + (cy - r * Math.sin(a)).toFixed(2);
  };
  return `M${p(f0)}A${r} ${r} 0 ${(f1 - f0) * 240 > 180 ? 1 : 0} 1 ${p(f1)}`;
}
const frac = (v: number, lo: number, hi: number) => Math.max(0, Math.min(1, (v - lo) / (hi - lo)));
const lineInk = ["#7fb2ff", "#ffa66b", "#4f83d9", "#e0663f"];
const svgNS = "http://www.w3.org/2000/svg";
const icon = (d: string) =>
  `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;

// Temperature against the compound's working window: blue cold, green in
// window, amber and red as the tyre overheats.
const ramp: [number, number[]][] = [
  [-25, [61, 139, 255]],
  [-5, [80, 218, 120]],
  [5, [80, 218, 120]],
  [13, [255, 205, 55]],
  [24, [255, 72, 56]],
];
function heat(t: number, target: number) {
  const d = Math.max(-25, Math.min(24, t - target));
  let i = 1;
  while (i < ramp.length - 1 && d > ramp[i][0]) i++;
  const [a, ca] = ramp[i - 1],
    [b, cb] = ramp[i],
    k = (d - a) / (b - a || 1);
  return `rgb(${ca.map((c, j) => Math.round(c + (cb[j] - c) * k)).join(",")})`;
}
const mean = (x: number[]) => x.reduce((a, b) => a + b, 0) / x.length;
const fmtLap = (t: number) =>
  Math.floor(t / 60) + ":" + (t % 60).toFixed(3).padStart(6, "0");
const signed = (x: number, digits: number) =>
  (x > 0 ? "+" : x < 0 ? "−" : "±") + Math.abs(x).toFixed(digits);

// Front and rear tyre boxes in the top-down render, in % of the frame.
const frame = { left: -1.2, right: 1.2, top: 2.95, bottom: -2.65 };
function tyreBox(i: number) {
  const front = i < 2,
    width = front ? 0.293 : 0.382,
    x = 0.974 - width / 2,
    side = i % 2 ? -1 : 1,
    z = front ? 1.8 : -1.8,
    w = frame.right - frame.left,
    h = frame.top - frame.bottom;
  return {
    left: ((frame.right - side * x - width / 2) / w) * 100,
    top: ((frame.top - z - 0.356) / h) * 100,
    width: (width / w) * 100,
    height: (0.712 / h) * 100,
  };
}
function livery(car: Group) {
  const r = new T.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  r.setPixelRatio(1);
  r.setSize(600, 1400, false);
  r.toneMapping = T.ACESFilmicToneMapping;
  r.toneMappingExposure = 1.05;
  const scene = new T.Scene(),
    pm = new T.PMREMGenerator(r);
  scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
  const sun = new T.DirectionalLight(0xffffff, 2.4);
  sun.position.set(1.5, 6, 2.5);
  scene.add(sun, new T.HemisphereLight(0xdde6ff, 0x1a1d24, 0.7));
  const copy = car.clone();
  copy.position.set(0, 0, 0);
  copy.rotation.set(0, 0, 0);
  copy.traverse((o: any) => {
    if (o.isMesh && o.material?.transparent) o.visible = false;
  });
  scene.add(copy);
  const cam = new T.OrthographicCamera(frame.left, frame.right, frame.top, frame.bottom, 0.1, 20);
  cam.position.set(0, 10, 0);
  cam.up.set(0, 0, 1);
  cam.lookAt(0, 0, 0);
  r.render(scene, cam);
  const url = r.domElement.toDataURL("image/png");
  scene.environment.dispose();
  pm.dispose();
  r.dispose();
  r.forceContextLoss();
  return url;
}

export function mountGarage(opt: any, car: Group, refresh: () => void, venue: string) {
  const box = document.querySelector<HTMLDialogElement>("#workshop")!;
  const get = (id: string) => document.getElementById(id) as any;
  box.innerHTML = `
<header class="gh">
  <div class="gh-id"><span class="gh-num">${playerNumber}</span><div><h2>Garage</h2><p>${playerEntry.name} · ${playerEntry.team.name}</p></div></div>
  <div id="tabs" class="seg" role="group" aria-label="Garage view"><button id="buildTab">Car setup</button><button id="dataTab">Stint analysis</button></div>
  <p id="shopConditions"></p>
  <button id="leaveShop" class="gh-close" aria-label="Close garage">${icon("M6 6l12 12M18 6 6 18")}</button>
</header>
<div id="analysis" hidden></div>
<div id="tune">
  <section class="gp g-setup" aria-labelledby="setupHead">
    <h3 id="setupHead">Setup</h3>
    <div id="presets" class="seg seg-4" role="group" aria-label="Presets">${Object.keys(presets).map((n) => `<button>${n}</button>`).join("")}</div>
    <label class="g-compound"><span>Compound</span><i id="tyreDot"></i><select id="tyre">${tyreNames.map((n) => `<option>${n}</option>`).join("")}</select></label>
    <p id="advice" class="g-note"></p>
    <div class="g-sliders">${controls
      .map(
        ([k, n, min, max]) =>
          `<label class="g-slider"><span>${n}</span><output id="v-${k}"></output><input type="range" id="t-${k}" min="${min}" max="${max}" step="${k === "pressure" ? 0.5 : 1}"></label>`,
      )
      .join("")}</div>
    <p id="shopHint" class="g-note" aria-live="polite"></p>
    <div class="g-actions"><button id="revert">Revert</button><button id="applySetup">Apply setup ${icon("M5 12h14m-6-6 6 6-6 6")}</button></div>
  </section>
  <section class="gp g-car" aria-labelledby="carHead">
    <h3 id="carHead" class="sr">Car ${playerNumber}</h3>
    <div class="g-bar">
      <div id="gView" class="seg" role="group" aria-label="Car view"><button aria-pressed="true">Livery</button><button aria-pressed="false">Blueprint</button></div>
      <div class="g-brake" id="gBrakeCall"></div>
      <div class="g-tools"><label class="g-spokes"><span>Spokes</span><select id="spokes"><option>8</option><option>12</option><option>20</option></select></label>
      <a id="printCar" download="San-GP-${playerNumber}.png">${icon("M12 4v11m-5-5 5 5 5-5M5 20h14")}Save PNG</a></div>
    </div>
    <div class="g-stage" id="gStage">
      <div class="g-shot" id="gShot"><img id="gLivery" alt="Car ${playerNumber} seen from above">${corner.map((_, i) => `<i class="g-glow" style="${Object.entries(tyreBox(i)).map(([k, v]) => `${k}:${v.toFixed(2)}%`).join(";")}"></i>`).join("")}
        ${corner.map((_, i) => `<i class="g-lead ${i % 2 ? "r" : "l"}" style="top:${(tyreBox(i).top + tyreBox(i).height / 2).toFixed(2)}%"></i>`).join("")}
        ${corner.map((c, i) => `<section class="g-tyre" data-c="${c}" aria-label="${cornerName[i]} tyre"></section>`).join("")}
      </div>
      <img id="plan" alt="Car ${playerNumber} top and side blueprint" hidden>
    </div>
    <div id="imageStatus" role="status"></div>
  </section>
  <section class="gp g-lap" aria-labelledby="lapHead">
    <div class="g-bar"><h3 id="lapHead">Simulated lap</h3><h3><span>${venue}</span></h3></div>
    <div class="g-time"><output id="gLapTime"></output><span id="gLapDelta"></span></div>
    <svg id="gMap" class="g-map" viewBox="0 0 300 300" role="img" aria-label="Circuit minisectors"></svg>
    <p class="g-key" id="gKey"><i class="k-draft"></i>Draft faster<i class="k-saved"></i>Saved faster</p>
    <div id="estimates"></div>
    <div id="gSplit" class="g-mix"></div>
  </section>
  <section class="gp g-trace" aria-labelledby="traceHead">
    <div class="g-tk"><h3 id="traceHead">Lap trace</h3>
      <div id="gChannel" class="seg" role="group" aria-label="Channel"><button aria-pressed="true">Speed</button><button aria-pressed="false">Tyres</button><button aria-pressed="false">Brakes</button></div>
      <p class="g-legend"><i class="k-draft"></i>Draft<i class="k-saved"></i>Saved</p>
      <p id="gReadout" class="g-readout" aria-live="off"></p>
    </div>
    <div class="g-chart" id="gChart" tabindex="0" aria-label="Lap trace, use arrow keys to inspect">
      <div class="g-turns" id="gTurns"></div>
      <svg id="gTrace" viewBox="0 0 1000 200" preserveAspectRatio="none"></svg>
      <div class="g-axis" id="gAxis"></div>
      <svg id="gDelta" viewBox="0 0 1000 60" preserveAspectRatio="none"></svg>
      <div class="g-dlabels"><span>Faster</span><span>Slower</span></div>
      <b class="g-dend" id="gGapEnd"></b>
      <i class="g-cursor" id="gCursor" hidden></i>
    </div>
  </section>
</div>`;
  let draft: any, base: any, savedLap: Lap, draftLap: Lap, bench: any;
  let channel = 0,
    cursorAt = -1,
    pending = 0;
  const turns = corners(false);
  const sheet = document.createElement("canvas");
  let cached = "",
    shot = "";

  function drawSheet() {
    const link = get("printCar"),
      img = get("plan"),
      status = get("imageStatus");
    const key = draft.tyre + "-" + draft.spokes;
    car.userData.fit(draft.tyre, draft.spokes);
    if (cached === key) return;
    try {
      blueprint(car, sheet, draft.tyre, draft.spokes);
      const url = sheet.toDataURL("image/png");
      if (!url.startsWith("data:image/png;")) throw Error("Invalid PNG");
      img.src = link.href = url;
      link.download = "San-GP-" + playerNumber + "-" + key + ".png";
      status.textContent = "";
      cached = key;
    } catch (error) {
      console.error(error);
      cached = "";
      img.removeAttribute("src");
      link.removeAttribute("href");
      status.textContent = "Blueprint unavailable. Select Revert to retry.";
    }
    if (shot !== key)
      try {
        get("gLivery").src = livery(car);
        shot = key;
      } catch (error) {
        console.error(error);
        status.textContent = "Car render unavailable. Showing the blueprint.";
        view(true);
      }
  }

  function controlsUI() {
    for (const [k, , min, max, unit] of controls) {
      const input = get("t-" + k),
        changed = draft[k] !== opt[k],
        pct = (v: number) => ((v - min) / (max - min)) * 100;
      input.value = draft[k];
      input.style.setProperty("--val", pct(draft[k]) + "%");
      input.parentElement.style.setProperty("--saved", pct(opt[k]) + "%");
      input.parentElement.classList.toggle("changed", changed);
      get("v-" + k).innerHTML =
        draft[k] + unit + (changed ? `<small>${signed(draft[k] - opt[k], k === "pressure" ? 1 : 0)}</small>` : "");
    }
    const t = tyreNames.indexOf(draft.tyre);
    get("tyre").value = draft.tyre;
    get("tyreDot").style.color = tyreInk[t];
    get("spokes").value = draft.spokes;
    const target = compounds[draft.tyre as keyof typeof compounds].target;
    get("advice").textContent =
      (draft.wet !== ["Inter", "Rain"].includes(draft.tyre)
        ? draft.wet
          ? "Slicks lose grip in standing water."
          : "Grooved tyres overheat on dry asphalt."
        : ["Peak grip, short life", "Balanced grip and life", "Durable, lower peak grip", "Light rain, grooved", "Standing water, deep tread"][t]) +
      `. Works best near ${target} °C.`;
    for (const b of get("presets").children) {
      const p = presets[b.textContent];
      b.setAttribute("aria-pressed", String(controls.every(([k], i) => draft[k] === p[i])));
    }
  }

  function simulate() {
    pending = 0;
    try {
      savedLap = lap(opt, !!opt.wet);
      draftLap = lap(draft, !!opt.wet);
      bench ??= benchmark(opt);
      base = bench;
      paint(benchmark(draft));
    } catch (error) {
      console.error(error);
      get("estimates").textContent = "Simulation unavailable. Select Revert to retry.";
    }
  }
  function schedule() {
    if (!pending) pending = requestAnimationFrame(simulate);
  }

  function paint(data: any) {
    const target = compounds[draft.tyre as keyof typeof compounds].target,
      savedTarget = compounds[opt.tyre as keyof typeof compounds].target;
    // Lap time and split.
    const dt = draftLap.time - savedLap.time;
    get("gLapTime").textContent = fmtLap(draftLap.time);
    const delta = get("gLapDelta");
    delta.textContent = Math.abs(dt) < 0.0005 ? "Saved setup" : signed(dt, 3) + " s vs saved";
    delta.className = Math.abs(dt) < 0.0005 ? "" : dt < 0 ? "good" : "bad";
    get("gKey").hidden = Math.abs(dt) < 0.0005;
    get("gSplit").innerHTML = [
      ["Full throttle", draftLap.throttle],
      ["Braking", draftLap.braking],
      ["Tyre wear / lap", draftLap.wear],
    ]
      .map(([n, a]: any) => `<div><span>${n}</span><b>${(a * 100).toFixed(1)}%</b></div>`)
      .join("");
    // Straight-line estimates.
    get("estimates").innerHTML = [
      ["topSpeed", "Top speed", "km/h"],
      ["zero100", "0–100", "s"],
      ["brake100", "100–0", "m"],
      ["cornerG", "Lateral", "G"],
    ]
      .map(([k, n, u]) => {
        const d = +(data[k] - base[k]).toFixed(2),
          good = k === "zero100" || k === "brake100" ? d < 0 : d > 0;
        return `<div><span>${n}</span><b>${data[k].toFixed(k === "topSpeed" ? 1 : 2)}<small>${u}</small></b><em class="${!d ? "" : good ? "good" : "bad"}">${d ? signed(d, 2) : "±0.00"}</em></div>`;
      })
      .join("");
    // Tyre and brake callouts on the car.
    // Tyre gauges: lap-average temperature on a 60–140 °C scale, the compound's
    // working window marked outside the arc, the saved setup as a slate tick.
    const shotEl = get("gShot"),
      [lo, hi] = [60, 140],
      life = Math.max(0, 1 - draftLap.wear);
    corner.forEach((c, i) => {
      const avg = mean(draftLap.tyres[i]),
        peak = Math.max(...draftLap.tyres[i]),
        was = mean(savedLap.tyres[i]),
        ink = heat(avg, target),
        f = frac(avg, lo, hi),
        fw = frac(was, lo, hi),
        moved = Math.abs(avg - was) >= 0.05;
      shotEl.children[1 + i].style.background = ink;
      shotEl.querySelector(`[data-c=${c}]`)!.innerHTML =
        `<header><b>${c}</b><span>${cornerName[i]}</span><em class="${moved ? (Math.abs(avg - target) < Math.abs(was - target) ? "good" : "bad") : ""}">${moved ? signed(avg - was, 1) + "° vs saved" : "as saved"}</em></header>` +
        `<svg class="g-gauge" viewBox="0 0 160 124" aria-label="${cornerName[i]} ${avg.toFixed(0)} degrees, peak ${peak.toFixed(0)}">` +
        `<path class="trk" d="${arc(0, 1, 58)}"/>` +
        `<path class="win" d="${arc(frac(target - WINDOW, lo, hi), frac(target + WINDOW, lo, hi), 69)}"/>` +
        `<path class="val" pathLength="100" d="${arc(0, 1, 58)}" style="stroke:${ink};stroke-dasharray:${(f * 100).toFixed(1)} 200"/>` +
        (moved ? `<path class="was" d="M${arc(fw, fw, 50).slice(1).split("A")[0]}L${arc(fw, fw, 66).slice(1).split("A")[0]}"/>` : "") +
        `<text class="num" x="80" y="80">${avg.toFixed(0)}<tspan class="u" dy="-20">°C</tspan></text>` +
        `<text class="sub" x="80" y="100">Peak ${peak.toFixed(0)}°</text>` +
        `<text class="sc" x="30" y="122">${lo}</text><text class="sc" x="130" y="122">${hi}</text></svg>` +
        `<footer><span class="g-win"><i></i>${target - WINDOW}–${target + WINDOW} °C ideal</span>` +
        `<span class="g-life"><svg viewBox="0 0 14 14" aria-hidden="true"><circle cx="7" cy="7" r="5" fill="none" stroke="#232834" stroke-width="2.5"/><circle cx="7" cy="7" r="5" fill="none" stroke="${heat(target + (1 - life) * 60, target)}" stroke-width="2.5" pathLength="100" stroke-dasharray="${(life * 100).toFixed(0)} 200" transform="rotate(-90 7 7)"/></svg>Life ${(life * 100).toFixed(0)}%</span></footer>`;
    });
    // Brake gauge: one temperature for the car; fade begins near 980 °C.
    const bPeak = Math.max(...draftLap.brakes),
      bWas = Math.max(...savedLap.brakes),
      bf = frac(bPeak, 0, 1200);
    get("gBrakeCall").innerHTML =
      `<svg viewBox="0 0 68 56" aria-hidden="true"><path class="trk" d="${arc(0, 1, 25, 34, 32)}"/><path class="val" pathLength="100" d="${arc(0, 1, 25, 34, 32)}" style="stroke:${heat(95 + (bPeak - 600) / 25, 95)};stroke-dasharray:${(bf * 100).toFixed(1)} 200"/></svg>` +
      `<div><span>Brakes</span><b>${bPeak.toFixed(0)}<small>°C peak</small></b><em>${Math.abs(bPeak - bWas) < 0.5 ? "as saved" : signed(bPeak - bWas, 0) + "° vs saved"}</em></div>`;
    drawMap();
    drawTrace(target, savedTarget);
  }

  // Circuit drawn from the same centreline the cars drive, oriented like the HUD map.
  const mapPts: number[][] = [];
  {
    const raw: number[][] = [];
    for (let s = 0; s < L; s += STEP) {
      const p = at(s);
      raw.push([-p.x, -p.z]);
    }
    const xs = raw.map((p) => p[0]),
      zs = raw.map((p) => p[1]),
      [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)],
      k = 190 / Math.hypot(x1 - x0, z1 - z0);
    for (const [x, z] of raw)
      mapPts.push([150 + (x - (x0 + x1) / 2) * k, 150 + (z - (z0 + z1) / 2) * k]);
  }
  function drawMap() {
    const svg = get("gMap") as SVGSVGElement,
      n = mapPts.length,
      sectors = 24,
      cx = mean(mapPts.map((p) => p[0])),
      cy = mean(mapPts.map((p) => p[1]));
    let out = `<circle class="disc" cx="150" cy="150" r="149"/>`;
    for (let j = 0; j < sectors; j++) {
      const a = Math.floor((j * n) / sectors),
        b = Math.min(n - 1, Math.floor(((j + 1) * n) / sectors));
      const gain = savedLap.t[b] - savedLap.t[a] - (draftLap.t[b] - draftLap.t[a]);
      const cls = Math.abs(gain) < 0.0005 ? "even" : gain > 0 ? "draft" : "saved";
      out += `<polyline class="ms ${cls}" points="${mapPts.slice(a, b + 1).map((p) => p.join(",")).join(" ")}"/>`;
    }
    const [sx, sy] = mapPts[0],
      [nx, ny] = mapPts[1];
    const ang = (Math.atan2(ny - sy, nx - sx) * 180) / Math.PI;
    out += `<rect class="sf" x="${sx - 1.5}" y="${sy - 7}" width="3" height="14" transform="rotate(${ang} ${sx} ${sy})"/>`;
    for (const t of turns) {
      const [px, py] = mapPts[Math.floor(t.s / STEP) % n],
        dx = px - cx,
        dy = py - cy,
        m = Math.hypot(dx, dy) || 1;
      out += `<circle class="t" cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="2.5"/><text x="${(px + (dx / m) * 13).toFixed(1)}" y="${(py + (dy / m) * 13).toFixed(1)}">${t.n}</text>`;
    }
    svg.innerHTML = out;
  }

  function series(): { lines: [number[], string, string][]; lo: number; hi: number; unit: string; band?: number[] } {
    if (channel === 0)
      return {
        lines: [
          [savedLap.v, "saved", ""],
          [draftLap.v, "draft", ""],
        ],
        lo: 0,
        hi: 0,
        unit: "km/h",
      };
    if (channel === 1) {
      const target = compounds[draft.tyre as keyof typeof compounds].target;
      return {
        lines: [
          [savedLap.tyres[0].map((_, i) => mean(savedLap.tyres.map((t) => t[i]))), "saved", ""],
          ...draftLap.tyres.map((t, i) => [t, "tyre", lineInk[i]] as [number[], string, string]),
        ],
        lo: 0,
        hi: 0,
        unit: "°C",
        band: [target - WINDOW, target + WINDOW],
      };
    }
    return {
      lines: [
        [savedLap.brakes, "saved", ""],
        [draftLap.brakes, "draft", ""],
      ],
      lo: 0,
      hi: 0,
      unit: "°C",
    };
  }
  function drawTrace(_t: number, _s: number) {
    const s = series(),
      n = draftLap.v.length,
      all = s.lines.flatMap(([v]) => v).concat(s.band ?? []);
    let lo = Math.min(...all),
      hi = Math.max(...all);
    const pad = (hi - lo) * 0.08 || 1;
    lo -= pad;
    hi += pad;
    const y = (v: number) => 200 - ((v - lo) / (hi - lo)) * 200,
      x = (i: number) => (i / (n - 1)) * 1000;
    let out = "";
    for (const t of turns) {
      const a = ((t.s - 70) / L) * 1000,
        b = ((t.s + 50) / L) * 1000;
      out += `<rect class="zone z-${t.zone}" x="${a.toFixed(1)}" y="0" width="${(b - a).toFixed(1)}" height="200"/>`;
    }
    if (s.band)
      out += `<rect class="band" x="0" width="1000" y="${y(s.band[1]).toFixed(1)}" height="${(y(s.band[0]) - y(s.band[1])).toFixed(1)}"/>`;
    for (const [v, cls, ink] of s.lines)
      out += `<path class="ln ${cls}" ${ink ? `style="stroke:${ink}"` : ""} d="M${v.map((p, i) => x(i).toFixed(1) + " " + y(p).toFixed(1)).join("L")}"/>`;
    get("gTrace").innerHTML = out;
    get("gAxis").innerHTML = `<span>${hi.toFixed(0)} ${s.unit}</span><span>${lo.toFixed(0)} ${s.unit}</span>`;
    const minGap = (22 / Math.max(1, get("gTurns").clientWidth)) * L,
      rank = { Low: 0, Medium: 1, High: 2 } as Record<string, number>,
      shown: typeof turns = [];
    for (const t of [...turns].sort((a, b) => rank[a.zone] - rank[b.zone]))
      if (shown.every((o) => Math.abs(o.s - t.s) >= minGap)) shown.push(t);
    get("gTurns").innerHTML = shown
      .map((t) => `<span class="z-${t.zone}" style="left:${((t.s / L) * 100).toFixed(2)}%">${t.n}</span>`)
      .join("");
    // Cumulative gap to the saved lap: above the line is faster.
    const gap = draftLap.t.map((t, i) => (savedLap.t[i] ?? t) - t),
      span = Math.max(0.05, ...gap.map(Math.abs)),
      gy = (g: number) => 30 - (g / span) * 26,
      d = gap.map((g, i) => x(i).toFixed(1) + " " + gy(g).toFixed(1)).join("L");
    get("gDelta").innerHTML =
      `<line class="zero" x1="0" x2="1000" y1="30" y2="30"/>` +
      `<path class="gap-fill" d="M0 30L${d}L1000 30Z"/><path class="ln gap" d="M${d}"/>`;
    const end = gap[gap.length - 1];
    get("gGapEnd").textContent = Math.abs(end) < 0.0005 ? "" : signed(-end, 2) + " s";
    get("gGapEnd").className = "g-dend " + (end > 0 ? "good" : "bad");
    get("gChart").classList.toggle("flat", span <= 0.05 && Math.max(...gap.map(Math.abs)) < 0.0005);
    if (cursorAt >= 0) inspect(cursorAt);
  }
  function inspect(i: number) {
    const n = draftLap.v.length;
    cursorAt = Math.max(0, Math.min(n - 1, i));
    const cursor = get("gCursor");
    cursor.hidden = false;
    cursor.style.left = (cursorAt / (n - 1)) * 100 + "%";
    const s = cursorAt * STEP,
      near = turns.reduce((a, t) => (Math.abs(t.s - s) < Math.abs(a.s - s) ? t : a), turns[0]),
      gap = savedLap.t[cursorAt] - draftLap.t[cursorAt];
    const value =
      channel === 0
        ? `${draftLap.v[cursorAt].toFixed(0)} km/h <i>saved ${savedLap.v[cursorAt].toFixed(0)}</i>`
        : channel === 1
          ? corner.map((c, j) => `${c} ${draftLap.tyres[j][cursorAt].toFixed(0)}°`).join(" · ")
          : `${draftLap.brakes[cursorAt].toFixed(0)} °C <i>saved ${savedLap.brakes[cursorAt].toFixed(0)}</i>`;
    get("gReadout").innerHTML =
      `<b>${(s / 1000).toFixed(2)} km</b>${Math.abs(near.s - s) < 160 ? ` <b>T${near.n}</b>` : ""} ${value} <span class="${Math.abs(gap) < 0.0005 ? "" : gap > 0 ? "good" : "bad"}">${signed(-gap, 3)} s</span>`;
  }
  const chart = get("gChart");
  chart.onpointermove = (e: PointerEvent) => {
    const r = chart.getBoundingClientRect();
    inspect(Math.round(((e.clientX - r.left) / r.width) * (draftLap.v.length - 1)));
  };
  chart.onpointerleave = () => {
    cursorAt = -1;
    get("gCursor").hidden = true;
    get("gReadout").textContent = "Point at the trace to read a corner.";
  };
  chart.onkeydown = (e: KeyboardEvent) => {
    const step = e.shiftKey ? 20 : 2;
    if (e.key === "ArrowRight") inspect((cursorAt < 0 ? 0 : cursorAt) + step);
    else if (e.key === "ArrowLeft") inspect((cursorAt < 0 ? 0 : cursorAt) - step);
    else return;
    e.preventDefault();
  };

  function update(redraw = false) {
    controlsUI();
    if (redraw) drawSheet();
    schedule();
  }
  function view(blue: boolean) {
    get("gShot").hidden = blue;
    get("plan").hidden = !blue;
    const [a, b] = get("gView").children;
    a.setAttribute("aria-pressed", String(!blue));
    b.setAttribute("aria-pressed", String(blue));
  }
  function reset() {
    draft = { ...opt };
    bench = undefined;
    get("shopHint").textContent = "Drag a setting to re-run the lap against your saved setup.";
    get("gReadout").textContent = "Point at the trace to read a corner.";
    update(true);
  }
  function tab(data: boolean) {
    get("tune").hidden = data;
    get("analysis").hidden = !data;
    get("buildTab").setAttribute("aria-pressed", String(!data));
    get("dataTab").setAttribute("aria-pressed", String(data));
    if (data) telemetry.show(get("analysis"));
    box.scrollTop = 0;
  }
  function open(paused: boolean) {
    get("shopConditions").textContent = venue + " · " + opt.time + " · " + (opt.wet ? "Wet" : "Dry");
    get("tabs").hidden = paused;
    if (!paused) reset();
    box.showModal();
    tab(paused);
  }
  get("garage").onclick = () => open(false);
  get("stint").onclick = () => open(true);
  get("dataTab").onclick = () => tab(true);
  get("buildTab").onclick = () => tab(false);
  get("leaveShop").onclick = () => box.close();
  box.onclose = () => car.userData.fit(opt.tyre, opt.spokes);
  get("gView").onclick = (e: Event) => {
    const i = [...get("gView").children].indexOf(e.target);
    if (i >= 0) view(i === 1);
  };
  get("gChannel").onclick = (e: Event) => {
    const i = [...get("gChannel").children].indexOf(e.target);
    if (i < 0) return;
    channel = i;
    [...get("gChannel").children].forEach((b: any, j) => b.setAttribute("aria-pressed", String(j === i)));
    drawTrace(0, 0);
  };
  get("revert").onclick = reset;
  get("applySetup").onclick = () => {
    Object.assign(opt, draft);
    box.close();
    refresh();
  };
  get("presets").onclick = (e: Event) => {
    const name = (e.target as HTMLElement).textContent!,
      preset = presets[name];
    if (!preset) return;
    controls.forEach(([k], i) => (draft[k] = preset[i]));
    draft.tyre = name === "Wet" ? "Rain" : name === "Speed" ? "Medium" : name === "Balanced" && opt.wet ? "Rain" : "Soft";
    get("shopHint").textContent = name + " preset loaded. Apply to keep it.";
    update(true);
  };
  for (const [k, , , , , help] of controls) {
    const input = get("t-" + k);
    input.onfocus = () => (get("shopHint").textContent = help);
    input.oninput = () => {
      draft[k] = +input.value;
      input.onfocus();
      update();
    };
  }
  for (const k of ["tyre", "spokes"])
    get(k).onchange = () => {
      draft[k] = k === "tyre" ? get(k).value : +get(k).value;
      update(true);
    };
}
