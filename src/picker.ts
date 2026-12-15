import { projectTrack } from "./projection";
import { CatmullRomCurve3, Vector3 } from "three";
import { courses, venue } from "./courses";
import { stamp } from "./timing";

const descriptions: Record<string, string> = {
  britain:
    "Carry speed through the opening sweepers. Leave room on exit for the next change of direction.",
  italy:
    "Use the long straights to build speed, then brake in a straight line before the tight bends.",
  bahrain:
    "Heavy braking zones reward a patient entry. Straighten the car before putting the power down.",
  japan:
    "Link the esses in one flowing sequence. A clean first apex sets up the rest of the lap.",
};
const colors = ["#ff882b", "#60e1cc", "#a396ff"];
const maps = courses.map((course) => {
  const curve = new CatmullRomCurve3(
    course.points.map(([x, z]) => new Vector3(x, 0, z)),
    true,
  );
  curve.arcLengthDivisions = 5000;
  const points = curve.getSpacedPoints(540);
  function axis(values: number[]) {
    const min = Math.min(...values),
      max = Math.max(...values);
    return { mid: (min + max) / 2, size: max - min };
  }
  const h = axis(points.map((p) => p.x)),
    v = axis(points.map((p) => p.z));
  const k = Math.min(510 / h.size, 334 / v.size);
  const coords = points.map((p) =>
    projectTrack(p.x, p.z, h.mid, v.mid, k, 576, 396)
      .map((n) => n.toFixed(1))
      .join(","),
  );
  const path = "M" + coords.join("L") + "Z";
  const sectors = colors
    .map(
      (color, i) =>
        '<polyline points="' +
        coords.slice(i * 180, i * 180 + 181).join(" ") +
        '" stroke="' +
        color +
        '" stroke-width="8"/>',
    )
    .join("");
  return {
    length: (curve.getLength() / 1000).toFixed(3),
    path,
    sectors,
    start: coords[0].split(","),
  };
});

// Inline stroke icon; one drawn set instead of Unicode arrows.
export const icon = (d: string) =>
  `<svg class="ico" viewBox="0 0 16 16" aria-hidden="true"><path d="${d}"/></svg>`;
// Timing-tower country codes in place of flag emoji; unknown ids fall back to their first letters.
const codes: Record<string, string> = {
  britain: "GBR",
  italy: "ITA",
  bahrain: "BHR",
  japan: "JPN",
};
export const code = (c: { id: string }) => codes[c.id] ?? c.id.slice(0, 3).toUpperCase();

const css = `
#choose{margin:0;inset:0;width:100vw;height:100dvh;max-width:none;max-height:none;padding:0;border:0;border-radius:0;background:linear-gradient(90deg,#07090ef7,#07090ee6 48%,#07090eb3),linear-gradient(0deg,#05070ad9,#05070a00 45%);color:var(--ink);font:500 16px/1.4 var(--race);font-stretch:condensed;overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:#ffffff38 transparent}
#choose::backdrop{background:#05070a40;backdrop-filter:blur(6px) saturate(.85)}
#choose *{touch-action:pan-y}
#choose ::selection{background:var(--papaya);color:#140d06}
#choose .cp-shell{max-width:1320px;min-height:100%;margin:auto;padding:clamp(16px,4vw,56px);display:grid;grid-template-columns:minmax(360px,40%) minmax(0,1fr);grid-template-areas:"top top" "tower prev" "notes prev" "ctrl prev";align-content:center;gap:clamp(16px,3.2vh,28px) clamp(24px,5vw,72px)}
#choose .cp-top{grid-area:top;display:flex;align-items:center;justify-content:space-between;gap:16px;padding-bottom:12px;border-bottom:1px solid var(--line)}
#choose .cp-top b{font:italic 800 clamp(28px,3vw,40px)/1 var(--race);letter-spacing:-.01em;text-shadow:0 4px 16px #000a}
#choose .cp-top em{color:var(--papaya);margin-right:.12em}
#choose button{flex:none;margin:0;width:auto;min-height:48px;display:inline-flex;align-items:center;justify-content:center;gap:10px;padding:0 18px;color:var(--ink);background:#ffffff0a;border:1px solid #ffffff30;border-radius:4px;font:600 17px var(--race);cursor:pointer}
#choose button:hover{background:#ffffff1a;border-color:#ffffff55}
#choose button:focus-visible{outline:2px solid #fff;outline-offset:2px}
#choose .cp-tower{grid-area:tower;--cols:52px 42px minmax(0,1fr) 50px 84px;background:#0a0d13d9;border:1px solid var(--line);border-radius:4px;overflow:hidden;box-shadow:0 16px 40px #0007}
#choose .cp-head,#choose .cp-list button{display:grid;grid-template-columns:var(--cols);column-gap:12px;align-items:center;padding:0 16px}
#choose .cp-head{min-height:36px;font:700 12px var(--race);letter-spacing:.14em;text-transform:uppercase;color:var(--ink3);border-bottom:1px solid var(--line)}
#choose .cp-head div:first-child{grid-column:1/4}
#choose .cp-head div+div,#choose .cp-num{text-align:right}
#choose .cp-list button{width:100%;min-height:76px;border:0;border-radius:0;background:transparent;text-align:left}
#choose .cp-list button+button{border-top:1px solid var(--line)}
#choose .cp-list button:hover{background:#ffffff12}
#choose .cp-list button:focus-visible{outline-offset:-3px}
#choose .cp-mini{width:100%;height:36px;fill:none;stroke:var(--ink3);stroke-width:2;stroke-linejoin:round}
#choose .cp-code{font:800 18px/1 var(--race);letter-spacing:.06em}
#choose .cp-name{min-width:0;font:700 21px/1.1 var(--race);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#choose .cp-name small{display:block;margin-top:3px;font:600 13px/1.3 var(--race);letter-spacing:.02em;color:var(--ink3);overflow:hidden;text-overflow:ellipsis}
#choose .cp-num{font:600 18px var(--race);font-variant-numeric:tabular-nums;color:var(--ink)}
#choose .cp-num.cp-none{color:var(--ink3)}
#choose .cp-list button[aria-pressed=true]{background:var(--papaya);color:#140d06}
#choose .cp-list button[aria-pressed=true] :is(small,.cp-num){color:#3b2109}
#choose .cp-list button[aria-pressed=true] .cp-num:not(.cp-none){color:#140d06}
#choose .cp-list button[aria-pressed=true] .cp-mini{stroke:#140d06}
#choose #cp-preview{grid-area:prev;display:flex;flex-direction:column;min-height:0}
#choose .cp-title{font:italic 800 clamp(44px,5vw,72px)/.9 var(--race);text-transform:uppercase;letter-spacing:-.01em;text-shadow:0 4px 18px #000a}
#choose .cp-gp{margin-top:8px;font:600 18px var(--race);color:var(--ink2)}
#choose .cp-gp b{margin-right:10px;font:800 18px var(--race);letter-spacing:.06em;color:var(--papaya-hi)}
#choose .cp-map{flex:1 1 0;display:flex;flex-direction:column;min-height:0;margin-top:clamp(12px,2.4vh,24px);padding:16px 16px 14px;background:radial-gradient(#ffffff17 1px,transparent 1px) 0 0/18px 18px,#0a0d13d9;border:1px solid var(--line);border-radius:4px;box-shadow:0 16px 40px #0007}
#choose .cp-track{display:block;flex:1 1 0;width:100%;min-height:200px}
#choose .cp-sectors{display:flex;gap:6px;margin-top:12px}
#choose .cp-sectors div{flex:1;padding-top:6px;border-top:3px solid var(--s);font:700 13px var(--race);letter-spacing:.14em;text-align:center;color:var(--s)}
#choose .cp-notes{grid-area:notes}
#choose p{max-width:60ch;margin:0;font:400 16px/1.55 var(--text);font-stretch:normal;color:var(--ink2)}
#choose .cp-stats{display:flex;gap:clamp(24px,3vw,48px);margin:18px 0 0;padding-top:14px;border-top:1px solid var(--line)}
#choose dt{font:700 12px var(--race);letter-spacing:.14em;text-transform:uppercase;color:var(--ink3)}
#choose dd{margin:4px 0 0;font:700 28px/1.1 var(--race);font-variant-numeric:tabular-nums;color:#fff;white-space:nowrap}
#choose dd small{font:600 17px var(--race);color:var(--ink2)}
#choose .cp-controls{grid-area:ctrl;align-self:end;display:flex;align-items:center;gap:8px}
#choose #cp-left,#choose #cp-right{width:48px;padding:0}
#choose .cp-count{min-width:56px;text-align:center;font:600 17px var(--race);font-variant-numeric:tabular-nums;color:var(--ink2)}
#choose #confirmCourse{flex:1;min-width:0;margin-left:8px;justify-content:space-between;white-space:nowrap;background:var(--papaya);border-color:var(--papaya);color:#140d06;font:italic 800 21px var(--race);text-transform:uppercase}
#choose #confirmCourse:hover{background:var(--papaya-hi);border-color:var(--papaya-hi)}
#choose .ico{width:18px;height:18px}
@media(prefers-reduced-motion:no-preference){
#choose .cp-title{animation:cp-in .32s cubic-bezier(.16,1,.3,1)}
@keyframes cp-in{from{transform:translateX(-12px)}}
}
@media(max-width:720px){
#choose .cp-shell{grid-template-columns:100%;grid-template-areas:"top" "tower" "prev" "notes" "ctrl";align-content:start;gap:16px;padding:16px 16px 0}
#choose .cp-top b{font-size:28px}
#choose .cp-tower{--cols:36px 34px minmax(0,1fr) 42px 70px}
#choose .cp-head,#choose .cp-list button{column-gap:9px;padding:0 12px}
#choose .cp-list button{min-height:56px}
#choose .cp-mini{height:26px}
#choose .cp-code{font-size:16px}
#choose .cp-name{font-size:18px}
#choose .cp-name small{font-size:12px}
#choose .cp-num{font-size:15px}
#choose .cp-title{font-size:44px}
#choose .cp-gp{font-size:16px}
#choose .cp-map{flex:none;padding:12px 12px 10px}
#choose .cp-track{flex:none;height:28dvh;min-height:0}
#choose .cp-stats{justify-content:space-between;gap:12px}
#choose dd{font-size:22px}
#choose dd small{font-size:14px}
#choose .cp-controls{position:sticky;bottom:0;margin:0 -16px;padding:12px 16px calc(12px + env(safe-area-inset-bottom));background:#0a0d13;border-top:1px solid var(--line)}
#choose .cp-count{min-width:36px}
#choose #confirmCourse{padding:0 14px;font-size:18px}
}
@media(max-height:720px) and (min-width:721px){
#choose .cp-shell{padding:16px 40px;gap:12px 40px}
#choose .cp-top{padding-bottom:8px}
#choose .cp-top b{font-size:28px}
#choose .cp-title{font-size:48px}
#choose .cp-map{margin-top:8px;padding:10px 12px}
#choose .cp-track{min-height:140px}
#choose .cp-list button{min-height:50px}
#choose .cp-mini{height:28px}
#choose p{font-size:15px;line-height:1.45}
#choose .cp-stats{margin-top:10px;padding-top:8px}
#choose dd{font-size:22px}
}
@media(max-height:520px) and (min-width:721px){
#choose .cp-shell{padding:10px 24px;gap:8px 24px}
#choose .cp-top{padding-bottom:6px}
#choose .cp-title{font-size:36px}
#choose .cp-track{min-height:120px}
#choose p{display:none}
#choose .cp-stats{margin-top:0}
#choose .cp-list button{min-height:46px}
}
`;

export function mountPicker(best: (id: string) => number | undefined) {
  const dialog = document.querySelector<HTMLDialogElement>("#choose")!;
  let index = courses.indexOf(venue);
  document.getElementById("outline")!.innerHTML =
    '<path transform="scale(.16666667)" stroke="#ff882b" stroke-width="13" fill="none" d="' +
    maps[index].path +
    '"/>';
  dialog.setAttribute("aria-label", "Choose Grand Prix");
  // No stored time reads as the menu's empty personal-best readout.
  const lap = (id: string) => {
    const t = best(id);
    return t == null ? "—:——.———" : stamp(t);
  };
  dialog.innerHTML = `<style>${css}</style><div class="cp-shell">
 <div class="cp-top"><b><em>///</em> GRAND PRIX</b><button id="cancel">${icon("M10 3 5 8l5 5")} Back</button></div>
 <div class="cp-tower"><div class="cp-head" aria-hidden="true"><div>Circuit</div><div>km</div><div>Best lap</div></div><div class="cp-list">${courses.map((c, i) => `<button id="gp-${c.id}" aria-label="${c.gp}"><svg class="cp-mini" viewBox="0 0 576 396" aria-hidden="true"><path d="${maps[i].path}" vector-effect="non-scaling-stroke"/></svg><b class="cp-code">${code(c)}</b><div class="cp-name">${c.name}<small>${c.gp}</small></div><div class="cp-num">${maps[i].length}</div><div class="cp-num"></div></button>`).join("")}</div></div>
 <div id="cp-preview" aria-live="polite"></div>
 <div class="cp-notes"></div>
 <div class="cp-controls"><button id="cp-left" aria-label="Previous circuit">${icon("M10 3 5 8l5 5")}</button><div class="cp-count"></div><button id="cp-right" aria-label="Next circuit">${icon("M6 3l5 5-5 5")}</button><button id="confirmCourse">Select circuit ${icon("M2 8h11M9 4l4 4-4 4")}</button></div></div>`;
  const button = (id: string) =>
    dialog.querySelector<HTMLButtonElement>("#" + id)!;
  function show(n: number) {
    index = (n + courses.length) % courses.length;
    const c = courses[index],
      map = maps[index];
    // Best laps change with Dry/Rain and new records, so the tower re-reads them on every show.
    courses.forEach((t, i) => {
      const row = button("gp-" + t.id),
        cell = row.lastElementChild!;
      row.setAttribute("aria-pressed", String(i === index));
      cell.textContent = lap(t.id);
      cell.classList.toggle("cp-none", best(t.id) == null);
    });
    const motion = matchMedia("(prefers-reduced-motion: reduce)").matches
      ? ""
      : `<circle r="7" fill="white" stroke="#121721" stroke-width="3"><animateMotion dur="10s" repeatCount="indefinite" path="${map.path}"/></circle>`;
    dialog.querySelector(".cp-count")!.textContent =
      index + 1 + " / " + courses.length;
    dialog.querySelector("#cp-preview")!.innerHTML =
      `<div class="cp-title">${c.name}</div><div class="cp-gp"><b>${code(c)}</b>${c.gp}</div>
 <div class="cp-map"><svg class="cp-track" viewBox="0 0 576 396" role="img" aria-label="${c.name} sector map"><g fill="none" stroke-linejoin="round"><path d="${map.path}" stroke="#0b1019" stroke-width="19"/>${map.sectors}</g><rect x="${+map.start[0] - 9}" y="${+map.start[1] - 3}" width="18" height="6" fill="#fff"/>${motion}</svg>
 <div class="cp-sectors" aria-hidden="true">${colors.map((color, i) => `<div style="--s:${color}">S${i + 1}</div>`).join("")}</div></div>`;
    dialog.querySelector(".cp-notes")!.innerHTML =
      `<p>${descriptions[c.id]}</p>
 <dl class="cp-stats"><div><dt>Length</dt><dd>${map.length}<small> km</small></dd></div><div><dt>Best lap</dt><dd>${lap(c.id)}</dd></div><div><dt>Style</dt><dd>${c.style}</dd></div></dl>`;
  }
  courses.forEach((c, i) => (button("gp-" + c.id).onclick = () => show(i)));
  button("cancel").onclick = () => dialog.close();
  button("cp-left").onclick = () => show(index - 1);
  button("cp-right").onclick = () => show(index + 1);
  button("confirmCourse").onclick = () => {
    dialog.close();
    if (courses[index] !== venue) {
      location.hash = courses[index].id;
      location.reload();
    }
  };
  dialog.onkeydown = (e) => {
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault();
      show(index + (e.key === "ArrowLeft" ? -1 : 1));
      button("gp-" + courses[index].id).focus();
    }
  };
  document.getElementById("venue")!.onclick = () => {
    show(courses.indexOf(venue));
    dialog.showModal();
    button("gp-" + venue.id).focus();
    dialog.scrollTop = 0;
  };
}
