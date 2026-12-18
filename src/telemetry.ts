import type { Car } from "./sim";
import { courses } from "./courses.ts";
import { playerNumber } from "./grid.ts";

const storageKey = "san-gp.telemetry.v1";
// Integer display units keep a full 20 Hz, ten-minute trace below 1 MB.
const limit = 12000;
type Trace = {
  label: string;
  started: number;
  rows: number[][];
  trimmed: boolean;
  result?:string;
};
type RunOptions = {
  race: boolean;
  wet: boolean;
  time: string;
  tyre: string;
  split?: boolean;
};
let active: Trace | undefined;
let volatile = false;
const clock = (ms: number) =>
  Math.floor(ms / 60000) +
  ":" +
  ((ms % 60000) / 1000).toFixed(1).padStart(4, "0");
function load(): Trace | undefined {
  try {
    const run = JSON.parse(localStorage.getItem(storageKey) ?? "null");
    if (
      run &&
      typeof run.label === "string" &&
      Number.isFinite(run.started) &&
      Array.isArray(run.rows) &&
      run.rows.length > 0 &&
      run.rows.length <= limit &&
      run.rows.every(
        (r: number[], i: number) =>
          Array.isArray(r) &&
          r.length === 16 &&
          r.every(Number.isFinite) &&
          r[0] >= 0 &&
          (!i || r[0] > run.rows[i - 1][0]),
      )
    )
      return run;
  } catch {}
}

const css = `
.stint{font:500 14px/1.45 system-ui,sans-serif;color:#ecf2ff;font-variant-numeric:tabular-nums;container-type:inline-size;--dim:#a8b7cf;--rule:#ffffff20}
.stint .st-label{color:var(--dim);font-size:13px;overflow-wrap:anywhere}
.stint .st-metrics{display:grid;grid-template-columns:repeat(4,1fr);gap:13px;border-block:1px solid var(--rule);margin:14px 0;padding:14px 0}
.stint .st-data{font:600 11px/1.5 system-ui;text-transform:uppercase;color:var(--dim);letter-spacing:.08em}
.stint .st-value{font:700 clamp(17px,3.5cqw,28px)/1.3 ui-monospace,monospace;letter-spacing:-.04em;color:#f6f7ff;text-transform:none;white-space:nowrap}
.stint .st-metrics .st-data:first-child .st-value{color:#ff913c}
.stint .st-head{display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap;font-size:13px;margin-top:10px}
.stint .st-chart{display:block;width:100%;height:clamp(82px,17cqw,146px);background:linear-gradient(#ffffff06,#ffffff01)}
.stint .st-graphs{cursor:crosshair;touch-action:pan-y}
.stint .st-head output{font:700 14px ui-monospace,monospace}
.stint .st-axes{display:flex;justify-content:space-between;color:var(--dim);font:11px ui-monospace,monospace}
.stint input[type=range]{display:block;border:none;box-shadow:none;padding:0;width:100%;height:26px;touch-action:none;margin:4px 0;accent-color:#ff882b}
.stint .st-cursor{display:flex;justify-content:space-between;align-items:center;gap:10px;color:var(--dim);font-size:12px}
.stint .st-cursor output{font:700 15px ui-monospace,monospace;color:#fff}
.stint .st-detail{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;padding-top:14px;margin-top:12px;border-top:1px solid var(--rule)}
.stint .st-detail output{display:block;font:700 16px/1.6 ui-monospace,monospace;letter-spacing:0;color:white;text-transform:none}
@container(max-width:540px){.stint .st-metrics,.stint .st-detail{grid-template-columns:repeat(2,1fr)}.stint .st-head{font-size:12px}}
`;
function render(container: HTMLElement) {
  const run = active?.rows.length ? active : load();
  if (!run) {
    container.textContent =
      "Drive a stint and pause to see your speed, pedal inputs and tyre temperatures here.";
    return;
  }
  const rows = run.rows,
    last = rows.length - 1;
  const start = rows[0][0],
    end = rows[last][0],
    duration = Math.max(1, end - start);
  const x = (i: number) => (1000 * (rows[i][0] - start)) / duration;
  const peak = (col: number) =>
    rows.reduce((v, row) => Math.max(v, row[col]), 0);
  const maxSpeed = peak(1),
    speedScale = Math.max(50, Math.ceil(maxSpeed / 50) * 50);
  // Keep both extrema within each display bucket, preserving brief brake taps.
  function trace(col: number, scale: number, color: string, fill = false) {
    const step = Math.max(1, Math.ceil(rows.length / 620));
    let points = "";
    for (let a = 0; a <= last; a += step) {
      let low = a,
        high = a;
      for (let i = a + 1; i <= last && i < a + step; i++) {
        if (rows[i][col] < rows[low][col]) low = i;
        if (rows[i][col] > rows[high][col]) high = i;
      }
      for (const i of low === high
        ? [low]
        : [Math.min(low, high), Math.max(low, high)])
        points +=
          x(i).toFixed(2) +
          "," +
          (99 - (97 * rows[i][col]) / scale).toFixed(2) +
          " ";
    }
    points += x(last) + "," + (99 - (97 * rows[last][col]) / scale);
    return (
      (fill
        ? `<polygon points="0,100 ${points} 1000,100" fill="${color}" opacity=".105"/>`
        : "") +
      `<polyline points="${points}" stroke="${color}" stroke-width="2" fill="none" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>`
    );
  }
  function chart(name: string, lines: string) {
    return `<svg class="st-chart" viewBox="0 0 1000 100" preserveAspectRatio="none" role="img" aria-label="${name}"><path d="M0 1H1000M0 50H1000M0 99H1000M250 0V100M500 0V100M750 0V100" stroke="#ffffff21" stroke-dasharray="3 4" vector-effect="non-scaling-stroke"/>${lines}<path class="st-pointer" d="M0 0V100" stroke="#fff" stroke-width="1.5" vector-effect="non-scaling-stroke"/></svg>`;
  }
  const metric = (name: string, value: string) =>
    `<div class="st-data">${name}<div class="st-value">${value}</div></div>`;
  const detail = [
    "Engine",
    "Gear",
    "Lateral load",
    "ERS",
    "Front left",
    "Front right",
    "Rear left",
    "Rear right",
    "Brakes",
    "Tyre wear",
    "Fuel",
    "Longitudinal",
  ];
  container.innerHTML = `<div class="stint"><style>${css}</style>
 <div class="st-label"></div>
 <div class="st-metrics">${metric("Top speed", maxSpeed + " km/h")}${metric("Peak cornering", (peak(6) / 100).toFixed(2) + " g")}${metric("Peak brakes", peak(7) + " °C")}${metric("Peak tyre", Math.max(...[8, 9, 10, 11].map(peak)) + " °C")}</div>
 <div class="st-graphs">
 <div class="st-head"><div>Speed · 0–${speedScale} km/h</div><output style="color:#ff913c"></output></div>
 ${chart("Speed over time", trace(1, speedScale, "#ff913c", true))}
 <div class="st-head"><div style="color:#68e8c0">Throttle <output></output></div><div style="color:#ff7692">Brake <output></output></div></div>
 ${chart("Throttle and brake over time", trace(2, 100, "#68e8c0", true) + trace(3, 100, "#ff7692"))}
 <div class="st-axes">${[0, 0.25, 0.5, 0.75, 1].map((f) => "<div>" + clock(start + f * (end - start)) + "</div>").join("")}</div></div>
 <input type="range" min="0" max="${last}" value="${last}" aria-label="Inspect stint time">
 <div class="st-cursor">Drag to inspect the stint<output></output></div>
 <div class="st-detail">${detail.map((name) => '<div class="st-data">' + name + "<output></output></div>").join("")}</div></div>`;
  const $ = (s: string) => container.querySelector<HTMLElement>(s)!;
  $(".st-label").textContent = [
    run.label,
    new Date(run.started).toLocaleString(),
    run.trimmed ? "Latest samples only" : "",
    volatile ? "Temporary record · storage unavailable" : "",
  ]
    .filter(Boolean)
    .join("  ·  ");
  const values = container.querySelectorAll("output"),
    pointers = container.querySelectorAll(".st-pointer");
  const slider = $("input") as HTMLInputElement;
  function inspect(i: number) {
    const [
      time,
      v,
      gas,
      brake,
      rpm,
      gear,
      g,
      brakes,
      fl,
      fr,
      rl,
      rr,
      wear,
      energy,
      fuel,
      longG,
    ] = rows[i];
    const data = [
      v + " km/h",
      gas + "%",
      brake + "%",
      clock(time),
      rpm.toLocaleString() + " rpm",
      gear < 0 ? "R" : String(gear),
      (g / 100).toFixed(2) + " g",
      energy + "%",
      ...[fl, fr, rl, rr, brakes].map((t) => t + " °C"),
      (wear / 10).toFixed(1) + "%",
      (fuel / 100).toFixed(2) + " kg",
      (longG / 100).toFixed(2) + " g",
    ];
    data.forEach((value, n) => (values[n].textContent = value));
    slider.value = String(i);
    slider.setAttribute("aria-valuetext", clock(time));
    pointers.forEach((p) =>
      p.setAttribute("transform", "translate(" + x(i) + " 0)"),
    );
  }
  slider.oninput = () => inspect(+slider.value);
  const graphs = $(".st-graphs");
  function seek(e: PointerEvent) {
    const bounds = graphs.getBoundingClientRect(),
      target = start + (duration * (e.clientX - bounds.left)) / bounds.width;
    let lo = 0,
      hi = last;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (rows[m][0] < target) lo = m + 1;
      else hi = m;
    }
    inspect(
      lo && target - rows[lo - 1][0] < rows[lo][0] - target ? lo - 1 : lo,
    );
  }
  graphs.onpointerdown = (e) => {
    graphs.setPointerCapture(e.pointerId);
    seek(e);
  };
  graphs.onpointermove = (e) => {
    if (e.buttons) seek(e);
  };
  inspect(last);
  card(container,typeof run.result==="string"?run.result:"Stint · "+clock(rows[last][0]));
}
// Render once at export resolution rather than capturing a scaled dialog.
// No external images, page markup or user identifiers enter the PNG.
function card(container: HTMLElement, title: string) {
  container.querySelector("[data-stint-card]")?.remove();
  const run = active?.rows.length ? active : load();
  if (!run?.rows.length) return;
  const box = document.createElement("div");
  box.dataset.stintCard = "";
  box.style.cssText = "margin:12px auto;max-width:620px";
  const canvas = document.createElement("canvas");
  canvas.width = 1200;
  canvas.height = 675;
  canvas.style.cssText =
    "position:static;display:block;width:100%;height:auto;border-radius:7px;border:1px solid #ffffff24";
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const accent = "#ff8a31",
    white = "#f7f8fa",
    grey = "#a2b5cd";
  const bg = ctx.createLinearGradient(80, 620, 1090, 15);
  bg.addColorStop(0, "#070e18");
  bg.addColorStop(0.63, "#132035");
  bg.addColorStop(1, "#243650");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1200, 675);
  const rows = run.rows,
    last = rows[rows.length - 1],
    start = rows[0][0];
  const [venue, ...meta] = run.label.split(" · ");
  const course = courses.find((c) => c.name === venue);
  if (course) {
    // Stamp the circuit behind the headline as a continuous quadratic path.
    const points = course.points;
    const xs = points.map((p) => p[0]),
      zs = points.map((p) => p[1]);
    const l = Math.min(...xs),
      r = Math.max(...xs),
      bottom = Math.min(...zs),
      top = Math.max(...zs);
    const scale = Math.min(326 / (r - l), 255 / (top - bottom));
    const pts = points.map(([x, z]) => [
      953 - scale * (x - (l + r) / 2),
      160 - scale * (z - (top + bottom) / 2),
    ]);
    ctx.save();
    ctx.lineJoin = "round";
    ctx.lineWidth = 19;
    ctx.strokeStyle = "#7392b92c";
    ctx.beginPath();
    pts.forEach(([x, y], i) => {
      const prev = pts[(i + pts.length - 1) % pts.length],
        next = pts[(i + 1) % pts.length];
      if (!i) ctx.moveTo((x + prev[0]) / 2, (y + prev[1]) / 2);
      ctx.quadraticCurveTo(x, y, (x + next[0]) / 2, (y + next[1]) / 2);
    });
    ctx.closePath();
    ctx.stroke();
    ctx.restore();
  }
  const text = (
    value: string,
    x: number,
    y: number,
    font: string,
    color = white,
    width = 1088,
    right = false,
  ) => {
    ctx.font = font;
    ctx.textAlign = right ? "right" : "left";
    ctx.fillStyle = color;
    ctx.fillText(value, x, y, width);
  };
  const mono = "bold 24px Menlo, monospace";
  text("///", 54, 70, "italic 900 46px Arial", accent);
  text("SAN GP", 108, 70, "italic 900 44px Arial");
  text(playerNumber + "    MORRIS", 1146, 67, mono, white, 390, true);
  text(venue.toUpperCase(), 54, 133, "900 32px Arial", accent, 500);
  text(
    meta.join("  /  ").toUpperCase(),
    1146,
    132,
    "bold 22px Menlo, monospace",
    grey,
    590,
    true,
  );
  const headline = title.trim() || "Stint";
  text(headline, 48, 248, "italic 900 123px Arial", white, 1086);
  const peak = (column: number) =>
    rows.reduce((n, row) => Math.max(row[column], n), 0);
  const speed = peak(1),
    max = Math.max(50, Math.ceil(speed / 50) * 50);
  text(
    run.trimmed ? "SPEED   /   LATEST SAMPLES" : "SPEED   /   KM/H",
    54,
    313,
    mono,
    grey,
  );
  text(clock(start) + " – " + clock(last[0]), 1146, 313, mono, grey, 415, true);
  ctx.fillStyle = "#a5c6ee20";
  for (let j = 0; j <= 4; j++) ctx.fillRect(54, 342 + 38 * j, 1092, 1.5);
  for (let j = 0; j <= 12; j++) ctx.fillRect(54 + 91 * j, 342, 1, 152);
  const duration = Math.max(1, last[0] - start);
  ctx.beginPath();
  rows.forEach(([t, v], i) => {
    const x = 54 + (1092 * (t - start)) / duration,
      y = 494 - (152 * v) / max;
    if (i) ctx.lineTo(x, y);
    else ctx.moveTo(x, y);
  });
  ctx.lineJoin = "round";
  ctx.strokeStyle = accent;
  ctx.lineWidth = 5;
  ctx.stroke();
  const fade = ctx.createLinearGradient(0, 340, 0, 495);
  fade.addColorStop(0, "#ff862a80");
  fade.addColorStop(1, "#ff862a06");
  ctx.lineTo(1146, 495);
  ctx.lineTo(54, 495);
  ctx.closePath();
  ctx.fillStyle = fade;
  ctx.fill();
  const stats = [
    ["TOP SPEED", speed + " km/h"],
    ["CORNERING", (peak(6) / 100).toFixed(2) + " g"],
    ["PEAK BRAKES", peak(7) + " °C"],
    ["TYRE WEAR", (last[12] / 10).toFixed(1) + "%"],
  ];
  stats.forEach(([label, value], i) => {
    const x = 54 + 280 * i;
    text(label, x, 552, mono, grey, 237);
    text(value, x, 610, "bold 48px Arial", i ? white : accent, 241);
  });
  ctx.fillStyle = accent;
  ctx.fillRect(0, 663, 1200, 12);
  const summary = [
    "SAN GP",
    run.label,
    headline,
    ...stats.map(([k, v]) => k + " " + v),
  ].join(" · ");
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", summary);
  const actions = document.createElement("div");
  actions.style.cssText = "display:flex;gap:8px;margin-top:4px";
  const status = document.createElement("div");
  status.style.cssText = "font:13px/1.4 system-ui;color:#ffb486";
  status.setAttribute("role", "status");
  box.append(canvas, actions, status);
  container.append(box);
  function button(label: string) {
    const el = document.createElement("button");
    el.type = "button";
    el.textContent = label;
    el.style.cssText =
      "flex:1;min-width:0;padding:11px 7px;font:700 14px Arial";
    actions.append(el);
    return el;
  }
  const filename =
    "san-gp-" + venue.toLowerCase().replace(/[^a-z0-9]+/g, "-") + ".png";
  const download = button("Download PNG");
  download.disabled = true;
  // Prepare the file before the user taps Share. Safari requires share()
  // itself to run synchronously in the click handler.
  canvas.toBlob((blob) => {
    if (!blob) {
      status.textContent =
        "Image export failed. Try again after reopening the menu.";
      return;
    }
    download.disabled = false;
    download.onclick = () => {
      const link = document.createElement("a");
      link.download = filename;
      link.href = URL.createObjectURL(blob);
      box.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(link.href), 30000);
    };
    if (!navigator.share || !navigator.canShare || typeof File === "undefined")
      return;
    const data = {
      title: "SAN GP · " + headline,
      files: [new File([blob], filename, { type: "image/png" })],
    };
    try {
      if (!navigator.canShare(data)) return;
    } catch {
      return;
    }
    const share = button("Share");
    share.style.background = accent;
    share.style.color = "#101521";
    share.onclick = async () => {
      status.textContent = "";
      share.disabled = true;
      try {
        await navigator.share(data);
      } catch (error) {
        if ((error as Error).name !== "AbortError")
          status.textContent =
            "Sharing unavailable. Use Download PNG to save the card.";
      } finally {
        share.disabled = false;
      }
    };
  }, "image/png");
}
export const telemetry = {
  card,
  reset(opt: RunOptions, venueName: string) {
    active = {
      label: [
        venueName,
        opt.split ? "Split screen" : opt.race ? "Race" : "Time trial",
        opt.time,
        opt.wet ? "Wet" : "Dry",
        opt.tyre,
      ].join(" · "),
      started: Date.now(),
      rows: [],
      trimmed: false,
    };
    volatile = false;
  },
  sample(elapsedSeconds: number, car: Car) {
    if (!active || elapsedSeconds < 0) return;
    const row = [
      elapsedSeconds * 1000,
      car.v * 3.6,
      car.gas * 100,
      car.brake * 100,
      car.rpm,
      car.reverse ? -1 : car.gear,
      (Math.abs(car.side) * 100) / 9.81,
      car.brakeTemp,
      ...car.tyreTemps,
      car.wear * 1000,
      car.energy * 100,
      car.fuel * 100,
      car.longG * 100,
    ].map(Math.round);
    if (
      row.length !== 16 ||
      !row.every(Number.isFinite) ||
      row[0] <= (active.rows.at(-1)?.[0] ?? -1)
    )
      return;
    active.rows.push(row);
    if (active.rows.length > limit) {
      active.rows.splice(0, 200);
      active.trimmed = true;
    }
  },
  save(result?:string) {
    if (!active?.rows.length) return;
    if(result)active.result=result;
    try {
      localStorage.setItem(storageKey, JSON.stringify(active));
      volatile = false;
    } catch {
      volatile = true;
    }
  },
  show: render,
};
