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
#choose{inset:0;margin:0;width:100vw;height:100dvh;max-width:none;max-height:none;padding:0;border:0;border-radius:0;background:linear-gradient(90deg,#05080dfa,#070b12f2 34%,#070b12e6);color:var(--text);font-family:var(--race);overflow:auto;overscroll-behavior:contain;scrollbar-color:var(--papaya) #0b1018;scrollbar-width:thin}
#choose::backdrop{background:none;backdrop-filter:none}
main:has(#choose[open]) #menu{visibility:hidden}
#choose *{touch-action:pan-y}
#choose span{float:none}
#choose small{font:700 13px var(--race);letter-spacing:var(--track);text-transform:uppercase;color:var(--muted)}
#choose .cp-shell{max-width:1360px;min-height:100%;margin:auto;padding:clamp(16px,4.5vh,52px) clamp(16px,4.5vw,64px);display:flex;flex-direction:column;justify-content:center;gap:clamp(14px,3.2vh,34px)}
#choose .cp-top{display:flex;align-items:center;justify-content:space-between;gap:16px}
#choose .cp-top b{font:italic 900 clamp(30px,3.6vw,52px)/1 var(--race);text-transform:uppercase}
#choose .cp-top em{letter-spacing:-.08em;margin-right:.14em}
#choose button{flex:none;margin:0;width:auto;min-height:48px;display:inline-flex;align-items:center;gap:12px;padding:0 20px;border:0;border-radius:0;color:var(--text);background:var(--slab);font:700 16px var(--race);letter-spacing:var(--track);text-transform:uppercase;transform:skewX(var(--lean))}
#choose button:hover{background:var(--slab-hi)}
#choose #cancel,#choose #cp-left,#choose #cp-right{box-shadow:inset 0 0 0 1px var(--hair)}
#choose button:focus-visible{outline:3px solid #fff;outline-offset:3px}
#choose button .i{width:22px;height:22px}
#choose .cp-grid{display:grid;grid-template-columns:minmax(330px,36%) minmax(0,1fr);gap:clamp(28px,5vw,88px);align-items:center}
#choose .cp-head{display:flex;justify-content:space-between;padding:0 24px 10px 26px}
#choose .cp-list{display:flex;flex-direction:column;gap:8px}
#choose .cp-list button{display:grid;grid-template-columns:auto 1fr auto;align-content:center;align-items:baseline;column-gap:16px;min-height:clamp(64px,10vh,90px);padding:8px 22px;text-align:left;text-transform:none;letter-spacing:0}
#choose .cp-list button[aria-pressed=true]{color:var(--ink);background:var(--papaya);transform:skewX(var(--lean)) translateX(12px)}
#choose .cp-list button[aria-pressed=true] small{color:#3d2512}
#choose .cp-flag{grid-row:1/3;align-self:center;width:32px;font-size:28px;line-height:1;text-align:center;transform:skewX(calc(var(--lean) * -1))}
#choose .cp-name{font:900 clamp(22px,2.2vw,32px)/1 var(--race);text-transform:uppercase;white-space:nowrap}
#choose .cp-best{font:800 clamp(17px,1.5vw,22px)/1 var(--race);font-variant-numeric:tabular-nums;text-align:right}
#choose .cp-list small{margin-top:6px}
#choose .cp-list .cp-km{text-align:right;text-transform:none;letter-spacing:.04em;font-variant-numeric:tabular-nums}
#choose #cp-preview{min-width:0}
#choose .cp-title{font:italic 900 clamp(52px,6.6vw,96px)/.84 var(--race);text-transform:uppercase;letter-spacing:-.02em;margin-left:-.04em;white-space:nowrap}
#choose .cp-sub{display:block;margin-top:12px;color:var(--papaya-hi)}
#choose .cp-track{display:block;width:100%;height:clamp(200px,34vh,420px);margin-top:clamp(6px,1.6vh,18px);background:radial-gradient(#c4daf726 1px,transparent 1px) 0 0/18px 18px}
#choose .cp-legend{display:flex;justify-content:center;gap:24px}
#choose .cp-legend small{display:flex;align-items:center;gap:8px;color:inherit}
#choose .cp-legend small::before{content:"";width:22px;height:4px;background:currentColor;transform:skewX(var(--lean))}
#choose p{max-width:60ch;margin:14px 0;font:500 16px/1.5 var(--prose);color:#cfd6df}
#choose .cp-stats{display:flex;gap:clamp(28px,5vw,72px);padding-top:14px;border-top:1px solid var(--hair)}
#choose .cp-stats b{display:block;margin-top:6px;font:800 clamp(20px,2vw,28px)/1 var(--race);font-variant-numeric:tabular-nums;color:#fff;white-space:nowrap}
#choose .cp-stats div:last-child b{font:italic 900 clamp(20px,2.1vw,30px)/1 var(--race);text-transform:uppercase}
#choose .cp-controls{display:flex;justify-content:flex-end;align-items:center;gap:10px}
#choose .cp-count{min-width:5ch;text-align:center;font:800 18px var(--race);letter-spacing:.06em;font-variant-numeric:tabular-nums;color:var(--text)}
#choose #cp-left,#choose #cp-right{width:60px;justify-content:center;padding:0}
#choose #confirmCourse{min-width:280px;min-height:64px;justify-content:space-between;padding:0 26px;font:900 26px var(--race);letter-spacing:.04em;color:var(--ink);background:var(--papaya)}
#choose #confirmCourse:hover{background:var(--papaya-hi)}
#choose #confirmCourse .i{width:28px;height:28px;stroke-width:3}
#choose #confirmCourse:hover .i{transform:translateX(5px)}
@keyframes cp-in{from{transform:translateX(-.35em)}}
@media(prefers-reduced-motion:no-preference){
#choose .cp-list button{transition:transform .35s var(--out)}
#choose #confirmCourse .i{transition:transform .3s var(--out)}
#choose .cp-title{animation:cp-in .5s var(--out)}
}
@media(max-width:720px){
#choose .cp-shell{justify-content:flex-start;padding:14px 16px 0;gap:14px}
#choose .cp-top b{font-size:30px}
#choose .cp-grid{display:flex;flex-direction:column;gap:14px}
#choose .cp-head{padding:0 16px 6px 18px}
#choose .cp-list{gap:6px}
#choose .cp-list button{min-height:56px;padding:6px 14px;column-gap:12px}
#choose .cp-flag{width:24px;font-size:20px}
#choose .cp-name{font-size:21px}
#choose .cp-best{font-size:17px}
#choose .cp-list small{margin-top:4px}
#choose .cp-title{font-size:clamp(40px,13vw,56px)}
#choose .cp-track{height:24dvh}
#choose p{font-size:15px;margin:10px 0}
#choose .cp-stats{display:grid;grid-template-columns:1fr 1fr 1.25fr;gap:8px}
#choose .cp-stats b{font-size:18px}
#choose .cp-stats div:last-child b{font-size:18px}
#choose .cp-controls{position:sticky;bottom:0;z-index:1;margin:0 -16px;padding:14px 16px calc(14px + env(safe-area-inset-bottom));background:#080c13;border-top:1px solid var(--hair)}
#choose #confirmCourse{flex:1;min-width:0;min-height:56px;padding:0 18px;font-size:20px;white-space:nowrap}
#choose #cp-left,#choose #cp-right{width:48px;min-height:56px}
#choose .cp-count{min-width:4ch;font-size:16px}
#choose .cp-list button[aria-pressed=true]{transform:skewX(var(--lean))}
}
@media(max-height:700px) and (min-width:721px){
#choose .cp-shell{padding:16px 40px;gap:12px}
#choose .cp-top b{font-size:32px}
#choose .cp-list button{min-height:56px}
#choose .cp-title{font-size:clamp(44px,6vw,76px)}
#choose .cp-track{height:30vh}
#choose p{margin:8px 0;font-size:16px}
#choose .cp-stats{padding-top:8px}
#choose #confirmCourse{min-height:54px}
}
@media(max-height:520px) and (min-width:721px){
#choose p{display:none}
#choose .cp-list button{min-height:44px}
#choose .cp-title{font-size:40px}
#choose .cp-track{height:28vh}
}
`;

export const icon = (d: string) =>
  `<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;

export function mountPicker(best: (id: string) => number | undefined) {
  const dialog = document.querySelector<HTMLDialogElement>("#choose")!;
  let index = courses.indexOf(venue);
  document.getElementById("outline")!.innerHTML =
    '<path transform="scale(.16666667)" stroke="#ff882b" stroke-width="13" fill="none" d="' +
    maps[index].path +
    '"/>';
  dialog.setAttribute("aria-label", "Choose Grand Prix");
  dialog.innerHTML = `<style>${css}</style><div class="cp-shell">
 <div class="cp-top"><b><em>///</em> Grand Prix</b><button id="cancel">Back ${icon("M6 6l12 12M18 6 6 18")}</button></div>
 <div class="cp-grid"><div><div class="cp-head" aria-hidden="true"><small>Circuit</small><small>Best lap</small></div><div class="cp-list">${courses.map((c, i) => `<button id="gp-${c.id}" aria-label="${c.gp}"><span class="cp-flag">${c.flag}</span><span class="cp-name">${c.name}</span><b class="cp-best"></b><small>${c.gp}</small><small class="cp-km">${maps[i].length} km</small></button>`).join("")}</div></div>
 <div id="cp-preview" aria-live="polite"></div></div>
 <div class="cp-controls"><button id="cp-left" aria-label="Previous circuit">${icon("M20 12H5m6-6-6 6 6 6")}</button><small class="cp-count" aria-hidden="true"></small><button id="cp-right" aria-label="Next circuit">${icon("M4 12h15m-6-6 6 6-6 6")}</button><button id="confirmCourse">Select circuit ${icon("M5 6l6 6-6 6m7-12 6 6-6 6")}</button></div></div>`;
  const lap = (id: string) => {
    const t = best(id);
    return t ? stamp(t) : "–:––.–––";
  };
  const button = (id: string) =>
    dialog.querySelector<HTMLButtonElement>("#" + id)!;
  function show(n: number) {
    index = (n + courses.length) % courses.length;
    const c = courses[index],
      map = maps[index];
    // ponytail: rebuilt on every show() so Dry/Rain toggles never leave stale tower times
    courses.forEach((t, i) => {
      const row = button("gp-" + t.id);
      row.setAttribute("aria-pressed", String(i === index));
      row.querySelector(".cp-best")!.textContent = lap(t.id);
    });
    dialog.querySelector(".cp-count")!.textContent = `${index + 1} / ${courses.length}`;
    const motion = matchMedia("(prefers-reduced-motion: reduce)").matches
      ? ""
      : `<circle r="7" fill="white" stroke="#121721" stroke-width="3"><animateMotion dur="10s" repeatCount="indefinite" path="${map.path}"/></circle>`;
    dialog.querySelector("#cp-preview")!.innerHTML =
      `<div class="cp-title">${c.name}</div><small class="cp-sub">${c.gp}</small>
 <svg class="cp-track" viewBox="0 0 576 396" role="img" aria-label="${c.name} sector map"><g fill="none" stroke-linejoin="round"><path d="${map.path}" stroke="#0b1019" stroke-width="19"/>${map.sectors}</g><rect x="${+map.start[0] - 9}" y="${+map.start[1] - 3}" width="18" height="6" fill="#fff"/>${motion}</svg>
 <div class="cp-legend">${colors.map((color, i) => `<small style="color:${color}">S${i + 1}</small>`).join("")}</div>
 <p>${descriptions[c.id]}</p>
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
    show(courses.indexOf(venue));
    dialog.showModal();
    button("gp-" + venue.id).focus();
    dialog.scrollTop = 0;
  };
}
