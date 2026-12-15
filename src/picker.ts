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

const css = `
#choose{margin:auto;width:100vw;height:100dvh;max-width:none;max-height:none;padding:0;border:0;border-radius:0;background:linear-gradient(90deg,#060a10f0,#060a10c4 36%,#060a1059);color:var(--ink);font:500 15px/1.4 var(--f-ui);overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:#ffffff38 transparent}
#choose::backdrop{background:#04070c73;backdrop-filter:blur(14px) saturate(.8)}
#choose *{touch-action:pan-y}
#choose .cp-shell{display:grid;grid-template-rows:auto 1fr;gap:var(--gap);min-height:100%;padding:max(12px,2.5vh) 6vw max(12px,2vh)}
#choose .cp-top{display:flex;align-items:center;justify-content:space-between;gap:16px}
#choose .cp-top b{display:flex;align-items:center;gap:12px;font:600 13px/1 var(--f-display);letter-spacing:.14em;text-transform:uppercase}
#choose .cp-top em{font:italic 900 24px/1 var(--f-display);letter-spacing:0}
#choose .cp-grid{align-self:center;display:grid;grid-template:"list preview" auto "info preview" auto "controls preview" auto/minmax(400px,40%) minmax(0,1fr);gap:clamp(14px,2.6vh,24px) clamp(24px,5vw,72px)}
#choose button{flex:none;width:auto;margin:0;display:inline-flex;align-items:center;justify-content:center;gap:10px;min-height:44px;padding:0 18px;color:var(--ink);background:var(--glass);border:1px solid var(--line);border-radius:6px;font:600 15px/1 var(--f-ui)}
#choose :focus-visible{outline:2px solid #fff;outline-offset:2px}
#choose small{display:block;font:600 12px/1 var(--f-display);letter-spacing:.14em;text-transform:uppercase;color:var(--ink-3)}
#choose .sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
/* Timing tower: one panel, a column header, hairline rows, right-aligned tabular numerals. */
#choose .cp-list{grid-area:list;align-self:start;--cols:36px 34px minmax(0,1fr) 48px 96px;background:var(--glass);border:1px solid var(--line);border-radius:8px;overflow:hidden;box-shadow:0 18px 40px -24px #000}
#choose .cp-head,#choose .cp-list button{display:grid;grid-template-columns:var(--cols);column-gap:10px;align-items:center;padding:0 16px}
#choose .cp-head{min-height:34px;border-bottom:1px solid var(--line)}
#choose .cp-head small:first-child{grid-column:1/-3}
#choose .cp-head small:not(:first-child){text-align:right}
#choose .cp-list button{width:100%;min-height:clamp(56px,9vh,80px);border:0;border-radius:0;background:transparent;text-align:left}
#choose .cp-list button+button{border-top:1px solid var(--line)}
#choose .cp-list button:focus-visible{outline-offset:-3px}
#choose .cp-mini{width:36px;height:26px;fill:none;stroke:var(--ink-3);stroke-width:1.75;stroke-linejoin:round}
#choose .cp-mini path{vector-effect:non-scaling-stroke}
#choose .cp-code{font:600 17px/1 var(--f-display);letter-spacing:.08em;color:var(--ink-2)}
#choose .cp-name{min-width:0;font:italic 900 clamp(22px,3vh,28px)/1 var(--f-display);text-transform:uppercase;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#choose .cp-name small{margin-top:5px;font:500 14px/1.2 var(--f-ui);letter-spacing:0;text-transform:none;color:var(--ink-2);overflow:hidden;text-overflow:ellipsis}
#choose .cp-list span{float:none;text-align:right;font-variant-numeric:tabular-nums}
#choose .cp-km{font:600 18px/1 var(--f-display);color:var(--ink-2)}
#choose .cp-time{font:600 24px/1 var(--f-display);color:var(--ink)}
#choose .cp-none{float:none;color:var(--ink-3)}
#choose .cp-time .cp-none{font-size:18px}
@media(hover:hover){
#choose button:hover{background:var(--glass-hi);border-color:var(--line-hi)}
#choose .cp-list button:hover{background:#ffffff12}
#choose #confirmCourse:hover{background:var(--papaya-hi)}
}
/* Selected row: full papaya fill, dark text, like a timing tower's highlighted driver. */
#choose .cp-list button[aria-pressed=true]{background:var(--papaya);color:#120d08}
#choose .cp-list [aria-pressed=true] :is(small,.cp-code,.cp-km,.cp-none){color:#3b2109}
#choose .cp-list [aria-pressed=true] .cp-mini{stroke:#120d08}
#cp-preview{grid-area:preview;min-width:0;display:flex;flex-direction:column}
#choose .cp-title{font:italic 900 var(--hero)/.9 var(--f-display);text-transform:uppercase}
#choose .cp-gp{display:flex;align-items:center;gap:10px;margin-top:8px;font:500 16px/1.2 var(--f-ui);color:var(--ink-2)}
#choose .cp-gp .cp-code{font-size:18px;color:var(--papaya-ink)}
#choose .cp-track{flex:1 1 0;width:100%;min-height:clamp(160px,24vh,280px);margin-top:var(--gap);background:#060a10b8 radial-gradient(#c4daf71c 1px,transparent 1px) 0 0/18px 18px;border:1px solid var(--line);border-radius:8px}
#choose .cp-legend{display:flex;justify-content:center;gap:22px;margin-top:10px}
#choose .cp-legend small{display:flex;align-items:center;gap:8px;color:var(--ink-2)}
#choose .cp-legend i{position:static;display:block;width:18px;height:3px;border-radius:2px}
#choose .cp-info{grid-area:info}
#choose p{max-width:60ch;margin:0 0 var(--gap);font:500 15px/1.5 var(--f-ui);color:var(--ink-2)}
#choose .cp-stats{display:flex;gap:clamp(20px,3vw,40px);padding-top:calc(var(--gap) * .75);border-top:1px solid var(--line)}
#choose .cp-stats b{display:block;margin-top:5px;font:600 clamp(20px,2.6vh,26px)/1 var(--f-display);font-variant-numeric:tabular-nums}
#choose .cp-controls{grid-area:controls;display:flex;align-items:center;gap:8px}
#choose .cp-controls button{min-height:clamp(48px,6.2vh,56px)}
#choose #cp-left,#choose #cp-right{width:clamp(48px,6.2vh,56px);padding:0}
#choose .cp-count{float:none;min-width:48px;text-align:center;font:600 18px/1 var(--f-display);font-variant-numeric:tabular-nums;color:var(--ink-2)}
#choose #confirmCourse{flex:1;justify-content:space-between;padding:0 18px 0 22px;border:0;background:var(--papaya);color:#120d08;font:italic 900 clamp(24px,3.4vh,32px)/1 var(--f-display);text-transform:uppercase;box-shadow:0 14px 30px -16px #000}
#choose #confirmCourse:active{background:#f07a14}
@media(hover:hover) and (prefers-reduced-motion:no-preference){#choose #confirmCourse:hover .ico{transform:translateX(3px)}}
@media(max-width:720px){
#choose .cp-shell{padding:16px 16px 0}
#choose .cp-grid{align-self:start;grid-template:"list" "preview" "info" "controls"/minmax(0,1fr);gap:20px}
#choose .cp-list{--cols:34px minmax(0,1fr) 44px 90px}
#choose .cp-head,#choose .cp-list button{padding:0 12px}
#choose .cp-list button{min-height:60px}
#choose .cp-mini{display:none}
#choose .cp-name{font-size:22px}
#choose .cp-time{font-size:22px}
#choose #confirmCourse{white-space:nowrap;font-size:22px}
#choose .cp-controls{position:sticky;bottom:0;margin:0 -16px;padding:12px 16px calc(12px + env(safe-area-inset-bottom));background:#070b11;border-top:1px solid var(--line)}
}
@media(max-width:1100px) and (min-width:721px){#choose .cp-list{--cols:34px minmax(0,1fr) 48px 96px}#choose .cp-mini{display:none}}
@media(max-height:540px) and (min-width:721px){#choose p{display:none}}
`;

export function mountPicker(best: (id: string) => number | undefined) {
  const dialog = document.querySelector<HTMLDialogElement>("#choose")!;
  let index = courses.indexOf(venue);
  document.getElementById("outline")!.innerHTML =
    '<path transform="scale(.16666667)" stroke="#ff882b" stroke-width="13" fill="none" d="' +
    maps[index].path +
    '"/>';
  dialog.setAttribute("aria-label", "Choose Grand Prix");
  const icon = (d: string) =>
    `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
  // Best laps change after a session, so rows and stats read them when the picker opens.
  const lap = (id: string) => {
    const t = best(id);
    return t
      ? stamp(t)
      : '<span class="cp-none" role="img" aria-label="No time">—:——.———</span>';
  };
  dialog.innerHTML = `<style>${css}</style><div class="cp-shell">
 <div class="cp-top"><b><em>///</em>Grand Prix</b><button id="cancel">${icon("M19 12H5m6-6-6 6 6 6")}Back</button></div>
 <div class="cp-grid"><div class="cp-list"><div class="cp-head" aria-hidden="true"><small>Circuit</small><small>Km</small><small>Best lap</small></div>${courses.map((c, i) => `<button id="gp-${c.id}"><svg class="cp-mini" viewBox="0 0 576 396" aria-hidden="true"><path d="${maps[i].path}"/></svg><b class="cp-code" aria-hidden="true">${c.code}</b><div class="cp-name">${c.name}<small>${c.gp}</small></div><span class="cp-km">${maps[i].length}<span class="sr"> km</span></span><span class="cp-time"></span></button>`).join("")}</div>
 <div id="cp-preview" aria-live="polite"></div><div class="cp-info"></div>
 <div class="cp-controls"><button id="cp-left" aria-label="Previous circuit">${icon("m15 6-6 6 6 6")}</button><span class="cp-count"></span><button id="cp-right" aria-label="Next circuit">${icon("m9 6 6 6-6 6")}</button><button id="confirmCourse">Select circuit${icon("M5 12h14m-6-6 6 6-6 6")}</button></div></div></div>`;
  const button = (id: string) =>
    dialog.querySelector<HTMLButtonElement>("#" + id)!;
  function show(n: number) {
    index = (n + courses.length) % courses.length;
    const c = courses[index],
      map = maps[index];
    courses.forEach((t, i) =>
      button("gp-" + t.id).setAttribute("aria-pressed", String(i === index)),
    );
    const motion = matchMedia("(prefers-reduced-motion: reduce)").matches
      ? ""
      : `<circle r="7" fill="white" stroke="#121721" stroke-width="3"><animateMotion dur="10s" repeatCount="indefinite" path="${map.path}"/></circle>`;
    dialog.querySelector(".cp-count")!.textContent =
      index + 1 + " / " + courses.length;
    dialog.querySelector("#cp-preview")!.innerHTML =
      `<div class="cp-title">${c.name}</div><div class="cp-gp"><b class="cp-code">${c.code}</b>${c.gp}</div>
 <svg class="cp-track" viewBox="0 0 576 396" role="img" aria-label="${c.name} sector map"><g fill="none" stroke-linejoin="round"><path d="${map.path}" stroke="#0b1019" stroke-width="19"/>${map.sectors}</g><rect x="${+map.start[0] - 9}" y="${+map.start[1] - 3}" width="18" height="6" fill="#fff"/>${motion}</svg>
 <div class="cp-legend">${colors.map((color, i) => `<small><i style="background:${color}"></i>S${i + 1}</small>`).join("")}</div>`;
    dialog.querySelector(".cp-info")!.innerHTML = `<p>${descriptions[c.id]}</p>
 <div class="cp-stats"><div><small>Length</small><b>${map.length} km</b></div><div><small>Best lap</small><b>${lap(c.id)}</b></div><div><small>Style</small><b>${c.style}</b></div></div>`;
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
    courses.forEach(
      (c) =>
        (button("gp-" + c.id).querySelector(".cp-time")!.innerHTML = lap(c.id)),
    );
    show(courses.indexOf(venue));
    dialog.showModal();
    button("gp-" + venue.id).focus();
    dialog.scrollTop = 0;
  };
}
