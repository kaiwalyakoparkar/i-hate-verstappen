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
#choose{margin:auto;width:100vw;height:100dvh;max-width:none;max-height:none;padding:0;border:0;border-radius:0;background:radial-gradient(ellipse at 70% 45%,#243244,#0f141d 55%,#090c12);color:#f3f6fa;overflow:auto;overscroll-behavior:contain}
#choose *{touch-action:pan-y}
#choose .cp-shell{max-width:1360px;margin:auto;padding:clamp(14px,4vw,62px);min-height:100%;display:flex;flex-direction:column;justify-content:center;gap:clamp(16px,4vh,45px)}
#choose .cp-top,#choose .cp-controls,#choose .cp-stats,#choose .cp-legend{display:flex;align-items:center;gap:14px}
#choose .cp-top{justify-content:space-between;border-bottom:1px solid #ffffff32;padding-bottom:15px}
#choose .cp-grid{display:grid;grid-template-columns:minmax(230px,32%) minmax(0,1fr);gap:6%}
#choose button{flex:none;margin:0;width:auto;color:#f3f6fa;background:#ffffff09;border:1px solid #ffffff29;border-radius:6px;padding:12px 16px}
#choose button:hover{background:#ffffff20}
#choose button:focus-visible{outline:3px solid white;outline-offset:2px}
#choose .cp-top b{font:italic 900 clamp(21px,3vw,38px) Arial;letter-spacing:-.05em}
#choose small{font:700 11px/1.3 monospace;letter-spacing:1.4px;color:#afbdcc;text-transform:uppercase}
#choose .cp-list{display:flex;flex-direction:column;gap:10px;justify-content:center}
#choose .cp-list button{display:flex;align-items:center;gap:15px;text-align:left;min-height:clamp(72px,13vh,110px)}
#choose .cp-list button[aria-pressed=true]{border-color:#ff882b;box-shadow:inset 4px 0 #ff882b;background:#ff882b15}
#choose .cp-list button[aria-pressed=true] small{color:#ff9e50}
#choose .cp-list b{font-size:clamp(24px,3vw,42px)}
#choose .cp-list div{font-size:clamp(15px,1.55vw,21px)}
#choose .cp-list small{display:block;margin-top:6px;letter-spacing:.55px}
#choose .cp-title{font:italic 900 clamp(30px,4vw,62px)/1 Arial;text-transform:uppercase;letter-spacing:-.06em;margin:7px 0}
#choose .cp-track{width:100%;height:clamp(200px,38vh,475px);display:block;background-image:radial-gradient(#c4daf72b 1px,transparent 1px);background-size:18px 18px}
#choose .cp-legend{justify-content:center;gap:20px}
#choose .cp-stats{gap:9%;border-top:1px solid #ffffff26;padding-top:12px}
#choose .cp-stats b{display:block;font:700 clamp(16px,1.6vw,24px) monospace;margin-top:4px}
#choose .cp-controls{justify-content:flex-end}
#choose #confirmCourse{background:#ff882b;color:#0c1119;font-weight:900;min-width:210px}
#choose #confirmCourse:hover{background:#ffab69}
#choose p{color:#cbd7e4;max-width:62ch;margin:14px 0;line-height:1.45}
@media(max-width:720px){
#choose .cp-grid{display:flex;flex-direction:column;gap:18px}
#choose .cp-list{display:grid;grid-template-columns:1fr 1fr;gap:6px}
#choose .cp-list button{gap:6px;padding:7px 9px;min-height:58px}
#choose .cp-list div{font-size:13px}
#choose .cp-list small{font-size:9px;margin-top:2px}
#choose .cp-track{height:30dvh}
#choose .cp-stats{justify-content:space-between;gap:4px}
#choose .cp-stats b{font-size:14px}
#choose .cp-stats small{font-size:10px;letter-spacing:.4px}
#choose .cp-controls{gap:7px}
#choose #confirmCourse{min-width:0;flex:1}
}
@media(max-height:520px) and (min-width:721px){
#choose .cp-shell{padding:10px 24px;gap:8px}
#choose .cp-track{height:33vh}
#choose .cp-top{padding-bottom:6px}
#choose p{display:none}
#choose .cp-list button{min-height:46px;padding:5px 9px}
#choose .cp-stats{padding-top:5px;margin-top:5px}
#choose button{padding:8px 12px}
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
  dialog.innerHTML = `<style>${css}</style><div class="cp-shell">
 <div class="cp-top"><b><em>///</em> GRAND PRIX</b><button id="cancel">Back　×</button></div>
 <div class="cp-grid"><div class="cp-list">${courses.map((c) => `<button id="gp-${c.id}" aria-label="${c.gp}"><b>${c.flag}</b><div>${c.name}<small>${c.gp}</small></div></button>`).join("")}</div>
 <div id="cp-preview" aria-live="polite"></div></div>
 <div class="cp-controls"><button id="cp-left" aria-label="Previous circuit">←</button><button id="cp-right" aria-label="Next circuit">→</button><button id="confirmCourse">Select circuit　↗</button></div></div>`;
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
    dialog.querySelector("#cp-preview")!.innerHTML =
      `<small>0${index + 1} / 04　 ${c.gp}</small><div class="cp-title">${c.name}</div>
 <svg class="cp-track" viewBox="0 0 576 396" role="img" aria-label="${c.name} sector map"><g fill="none" stroke-linejoin="round"><path d="${map.path}" stroke="#0b1019" stroke-width="19"/>${map.sectors}</g><rect x="${+map.start[0] - 9}" y="${+map.start[1] - 3}" width="18" height="6" fill="#fff"/>${motion}</svg>
 <div class="cp-legend">${colors.map((color, i) => `<small style="color:${color}">━ S${i + 1}</small>`).join("")}</div>
 <p>${descriptions[c.id]}</p>
 <div class="cp-stats"><div><small>Length</small><b>${map.length} km</b></div><div><small>Best lap</small><b>${stamp(best(c.id) ?? NaN)}</b></div><div><small>Style</small><b>${c.style}</b></div></div>`;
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
