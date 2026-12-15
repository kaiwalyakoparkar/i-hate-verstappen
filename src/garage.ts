import { blueprint } from "./blueprint";
import { benchmark } from "./sim";
import { telemetry } from "./telemetry";
import type { Group } from "three";

const controls = [
  [
    "frontWing",
    "Front wing",
    1,
    10,
    "",
    "Higher settings increase front grip and drag.",
  ],
  [
    "wing",
    "Rear wing",
    1,
    10,
    "",
    "Add downforce for stability through fast corners.",
  ],
  [
    "pressure",
    "Cold pressure",
    20,
    28,
    " psi",
    "Lower pressure improves compliance. Higher pressure reduces rolling resistance.",
  ],
  [
    "suspension",
    "Spring stiffness",
    1,
    10,
    "",
    "Soften for kerbs or stiffen for faster direction changes.",
  ],
  [
    "bias",
    "Front brake bias",
    50,
    62,
    "%",
    "Shift braking forward for stability or rearward for rotation.",
  ],
  [
    "diff",
    "Differential lock",
    1,
    10,
    "",
    "Reduce lock to help the car turn under power.",
  ],
] as const;
const compounds = ["Soft", "Medium", "Hard", "Inter", "Rain"];
const presets: Record<string, number[]> = {
  Balanced: [5, 5, 24, 5, 56, 5],
  Speed: [3, 2, 26, 7, 56, 6],
  Grip: [9, 9, 23, 6, 55, 4],
  Wet: [8, 10, 22, 3, 57, 3],
};
export function mountGarage(
  opt: any,
  car: Group,
  refresh: () => void,
  venue: string,
) {
  const box = document.querySelector<HTMLDialogElement>("#workshop")!;
  const get = (id: string) => document.getElementById(id) as any;
  box.innerHTML = `
<div class="grow"><strong>27 / Garage</strong><div id="shopConditions"></div><button id="leaveShop" aria-label="Close garage">✕</button></div>
<div class="grow" id="tabs"><button id="buildTab">Car setup</button><button id="dataTab">Stint analysis</button></div>
<div id="analysis" hidden></div>
<div id="tune"><div class="gcols">
<div>
<div class="grow"><small>01　CHASSIS  /  ORTHOGRAPHIC</small><a id="printCar" download="San-GP-27.png" >Download PNG ↓</a></div>
<img id="plan" alt="Morris 27 · top and side blueprint"><div id="imageStatus" role="status"></div>
<small>02　SIMULATION  /  Δ VS SAVED SETUP</small>
<div id="estimates"></div>
<div class="note">Full boost · warm tyres · lateral grip at 180 km/h</div>
</div>
<div>
<small>03　SETUP PRESETS</small>
<div class="grow" id="presets">${Object.keys(presets)
    .map((n) => "<button>" + n + "</button>")
    .join("")}</div>
<div class="grow"><label>Tyres<select id="tyre">${compounds.map((n) => "<option>" + n + "</option>").join("")}</select></label>
<label>Spokes<select id="spokes"><option>8</option><option>12</option><option>20</option></select></label></div>
<div id="advice" class="note"></div>
<small>04　AERO &amp; MECHANICAL</small>
${controls.map(([k, n, min, max]) => `<label>${n}<input type="range" id="t-${k}" min="${min}" max="${max}" step="${k === "pressure" ? 0.5 : 1}"><output id="v-${k}"></output></label>`).join("")}
<div class="note" id="shopHint"></div>
<div class="grow"><button id="revert">Revert</button><button id="applySetup">Apply setup ↗</button></div>
</div></div></div>`;
  let draft: any, base: any;
  const sheet = document.createElement("canvas");
  let cached = "";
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
      link.download = "San-GP-27-" + key + ".png";
      status.textContent = "";
      cached = key;
    } catch (error) {
      console.error(error);
      cached = "";
      img.removeAttribute("src");
      link.removeAttribute("href");
      status.textContent = "Blueprint unavailable. Select Revert to retry.";
    }
  }
  function update(redraw = false) {
    for (const [k, , , , unit] of controls) {
      get("t-" + k).value = draft[k];
      get("v-" + k).textContent = draft[k] + unit;
    }
    get("tyre").value = draft.tyre;
    get("tyre").style.borderColor = [
      "#ff4838",
      "#ffcd37",
      "#fff",
      "#50da78",
      "#409aff",
    ][compounds.indexOf(draft.tyre)];
    get("spokes").value = draft.spokes;
    get("advice").textContent =
      (draft.wet !== ["Inter", "Rain"].includes(draft.tyre)
        ? draft.wet
          ? "Slicks lose grip in standing water."
          : "Grooved tyres overheat on dry asphalt."
        : [
            "Peak grip · short life",
            "Balanced grip and life",
            "Durable · lower peak grip",
            "Light rain · grooved",
            "Standing water · deep tread",
          ][compounds.indexOf(draft.tyre)]) + "  /  Spokes are cosmetic.";
    if (redraw) drawSheet();
    let data: any;
    try {
      base ??= benchmark(opt);
      data = benchmark(draft);
    } catch (error) {
      console.error(error);
      get("estimates").textContent =
        "Simulation unavailable. Select Revert to retry.";
      return;
    }
    get("estimates").innerHTML = [
      ["topSpeed", "km/h"],
      ["zero100", "0–100 s"],
      ["brake100", "100–0 m"],
      ["cornerG", "Lat. G"],
    ]
      .map(([k, n]) => {
        const d = +(data[k] - base[k]).toFixed(2),
          good = k === "zero100" || k === "brake100" ? d < 0 : d > 0;
        return `<div>${n}<div>${data[k].toFixed(k === "topSpeed" ? 1 : 2)}</div><span style="color:${!d ? "#8297ac" : good ? "#50efbf" : "#ff966c"}">${d > 0 ? "+" : ""}${d.toFixed(2)}</span></div>`;
      })
      .join("");
  }
  function reset() {
    draft = { ...opt };
    base = undefined;
    get("shopHint").textContent = "Select a slider for engineering notes.";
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
    get("shopConditions").textContent =
      venue + "  /  " + opt.time + "  /  " + (opt.wet ? "Wet" : "Dry");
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
    draft.tyre =
      name === "Wet"
        ? "Rain"
        : name === "Speed"
          ? "Medium"
          : name === "Balanced" && opt.wet
            ? "Rain"
            : "Soft";
    get("shopHint").textContent =
      name + " preset loaded. Apply to save changes.";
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
