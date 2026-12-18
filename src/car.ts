import * as T from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { scene, mirrorMap } from "./world";
import { botEntries, playerEntry, playerNumber } from "./grid.ts";

type Point = [number, number, number];
const pi = Math.PI,
  v = (a: Point) => new T.Vector3(...a);
function batch(group: T.Group) {
  const bundles = new Map<T.Material, T.BufferGeometry[]>();
  for (const o of [...group.children]) {
    if (!(o instanceof T.Mesh)) continue;
    o.updateMatrix();
    const geo: T.BufferGeometry = o.geometry.index
      ? o.geometry.toNonIndexed()
      : o.geometry.clone();
    geo.applyMatrix4(o.matrix);
    if (o.material.userData.weave) {
      // Continuous workshop-space grain across joined parts and machined seams.
      const pos = geo.getAttribute("position"),
        uv = new Float32Array(pos.count * 2);
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i),
          y = pos.getY(i),
          z = pos.getZ(i);
        uv[2 * i] = (x + z * 0.65 - y * 0.58) * 15;
        uv[2 * i + 1] = (x * 0.7 - z + y) * 15;
      }
      geo.setAttribute("uv", new T.BufferAttribute(uv, 2));
    } else if (!o.material.map) geo.deleteAttribute("uv");
    if (!bundles.has(o.material)) bundles.set(o.material, []);
    bundles.get(o.material)!.push(geo);
    group.remove(o);
  }
  for (const [mat, geos] of bundles) {
    const mesh = new T.Mesh(mergeGeometries(geos), mat);
    mesh.castShadow = mesh.receiveShadow = !mat.transparent;
    group.add(mesh);
  }
}
function texture(
  w: number,
  h: number,
  paint: (ctx: CanvasRenderingContext2D) => void,
) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  paint(canvas.getContext("2d")!);
  const t = new T.CanvasTexture(canvas);
  t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
// Match entries by constructor and occurrence. Ghosts and car previews
// outside the grid never consume a racing number.
const entriesByColor = new Map<number, number[]>();
for (const [i, { team }] of botEntries.entries()) {
  const slots = entriesByColor.get(team.color) ?? [];
  slots.push(i);
  entriesByColor.set(team.color, slots);
}
const counts = new Map<number, number>();
function entryFor(color: number, simple: boolean) {
  const slots = entriesByColor.get(color);
  if (!simple || !slots?.length) return { ...playerEntry, number: playerNumber };
  const seen = counts.get(color) ?? 0;
  counts.set(color, seen + 1);
  const i = slots[seen % slots.length];
  return { ...botEntries[i], number: i + 1 < playerNumber ? i + 1 : i + 2 };
}

// Apply the same spanwise sweep and chordwise camber to the structural
// surfaces and the printed skin. Both are built in chassis coordinates.
function bendFlap(geo: T.BufferGeometry) {
  const p = geo.getAttribute("position");
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i);
    const s = (x / 0.572) ** 2,
      t = (y - 0.849) / 0.091;
    const rise = 0.032 * s * s + 0.014 * s - 0.014;
    p.setXYZ(i, x, y + rise, z + 0.039 * s + 0.011 * t * t - 0.01);
  }
  geo.computeVertexNormals();
  return geo;
}

// One material and atlas per entry. The rear and two endplate faces share
// a single draw. Coordinates are in the rear wing frame, looking down +Z.
function wingDecals(
  g: T.Group,
  color: number,
  entry: ReturnType<typeof entryFor>,
  simple: boolean,
) {
  const ink = "#" + new T.Color(color).getHexString();
  const { number } = entry;
  const team = entry.team.name.toUpperCase();
  const papaya = entry.team === playerEntry.team;
  const foreground =
    new T.Color(color).g > 0.15 || papaya ? "#101116" : "#ffffff";
  // A distant AI wing rarely spans 200 pixels. Keep a larger map only
  // for the chase cameras on the player car.
  const scale = simple ? 0.5 : 1;
  const atlas = texture(1024 * scale, 512 * scale, (c) => {
    c.scale(scale, scale);
    c.fillStyle = "#101116";
    c.fillRect(0, 0, 1024, 512);
    if (!simple) {
      for (let y = 0; y < 172; y += 7)
        for (let x = -14; x < 1024; x += 14) {
          c.fillStyle = (y / 7 + x / 14) % 2 === 0 ? "#25272e" : "#171921";
          c.fillRect(x + (y % 28) / 2, y, 13, 6);
        }
    }
    c.fillStyle = ink;
    c.fillRect(0, 0, 1024, 10);
    c.fillRect(0, 164, 1024, 8);
    c.fillStyle = ink;
    c.beginPath();
    c.moveTo(192, 10);
    c.lineTo(835, 10);
    c.lineTo(775, 164);
    c.lineTo(132, 164);
    c.closePath();
    c.fill();
    c.fillStyle = foreground;
    c.textAlign = "center";
    c.font = "italic 1000 135px Arial";
    c.fillText(
      team.length < 7 ? team.split("").join(" ") : team,
      480,
      134,
      562,
    );
    c.fillStyle = "#f5f8f9";
    c.font = "italic 900 93px Arial";
    c.fillText(String(number), 926, 118, 129);
    for (const [x, width] of [
      [-55, 72],
      [32, 24],
      [71, 10],
      [791, 14],
    ]) {
      c.save();
      c.translate(x, 0);
      c.transform(1, 0, -0.39, 1, 69, 0);
      c.fillStyle = ink;
      c.fillRect(0, 10, width, 154);
      c.restore();
    }
    c.fillStyle = ink;
    c.fillRect(0, 184, 462, 328);
    c.save();
    c.translate(0, 184);
    c.beginPath();
    c.moveTo(0, 0);
    c.lineTo(424, 0);
    c.lineTo(191, 328);
    c.lineTo(0, 328);
    c.closePath();
    c.fillStyle = "#101116";
    c.fill();
    c.font = "italic 1000 230px Arial";
    c.strokeStyle = "#101116";
    c.fillStyle = "#ffffff";
    c.lineWidth = 17;
    const text = String(number);
    c.strokeText(text, 215, 240, 296);
    c.fillText(text, 215, 240, 296);
    c.textAlign = "left";
    c.font = "bold 38px Arial";
    c.fillText(entry.name.toUpperCase(), 16, 43, 239);
    c.fillStyle = ink;
    c.fillRect(16, 54, 102, 6);
    c.fillRect(16, 65, 62, 4);
    c.restore();
  });
  function panel(
    w: number,
    h: number,
    crop: number[],
    at: Point,
    side: number,
  ) {
    const geo = new T.PlaneGeometry(
      w,
      h,
      side || simple ? 1 : 36,
      side || simple ? 1 : 6,
    );
    const uv = geo.getAttribute("uv");
    const [x, y, dx, dy] = crop;
    for (let i = 0; i < uv.count; i++)
      uv.setXY(
        i,
        (x + uv.getX(i) * dx) / 1024,
        1 - (y + dy * (1 - uv.getY(i))) / 512,
      );
    if (side) geo.rotateY((side * pi) / 2).rotateX(-0.18);
    else geo.rotateY(pi).rotateX(-0.36);
    geo.translate(...at);
    return !side && !simple ? bendFlap(geo) : geo;
  }
  const material = new T.MeshStandardMaterial({
    map: atlas,
    roughness: 0.34,
    metalness: 0.08,
    emissiveMap: atlas,
    emissive: 0x282828,
  });
  const face = new T.Mesh(
    mergeGeometries(
      [-1, 1].map((f) =>
        panel(0.38, 0.27, [1, 185, 460, 326], [0.622 * f, 0.81, -2.153], f),
      ),
    ),
    material,
  );
  // The team name is printed on the moving flap.
  const flap = g.getObjectByName("Rear flap")!;
  const { x, y, z } = flap.position;
  const name = new T.Mesh(
    panel(1.088, 0.173, [0, 0, 1024, 172], [0, 0.849, -2.344], 0).translate(
      -x,
      -y,
      -z,
    ),
    material,
  );
  face.receiveShadow = name.receiveShadow = true;
  face.name = "Team plates";
  g.add(face);
  flap.add(name);
}

// Each LED has a bright centre and a broader red bloom. The low-frequency
// layer stays visible when the individual diodes merge in the distance.
function glowMap(reflected: boolean) {
  const n = 128,
    data = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const i = (y * n + x) * 4;
      const u = (x + 0.5) / n - 0.5,
        v = (y + 0.5) / n - 0.5;
      const spot = Math.exp(-24 * u * u - 16 * v * v);
      const core = Math.abs(u) < 0.128 && Math.abs(v) < 0.179;
      const diode = core
        ? Math.max(
            0,
            1 - 1.6 * (Math.sin(16 * pi * u) ** 2 + Math.sin(17 * pi * v) ** 2),
          )
        : 0;
      const grain =
        0.53 + 0.19 * Math.sin(57 * y) + 0.28 * Math.sin(3.4 * y + 0.14 * x);
      data[i] = 255;
      data[i + 1] = Math.round(9 + diode * 202);
      data[i + 2] = Math.round(4 + diode * 148);
      data[i + 3] = Math.round(
        255 *
          (reflected
            ? spot * grain
            : core
              ? 0.92 + 0.08 * diode
              : 0.44 * spot ** 2 + 0.14 * spot),
      );
    }
  const map = new T.DataTexture(data, n, n);
  map.magFilter = T.LinearFilter;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.colorSpace = T.SRGBColorSpace;
  map.needsUpdate = true;
  return map;
}
const leds = glowMap(false),
  wetGlow = glowMap(true);
const emitters = mergeGeometries([
  new T.PlaneGeometry(0.51, 0.495).rotateY(pi).translate(0, 0.293, -2.399),
  ...[-1, 1].map((f) =>
    new T.PlaneGeometry(0.159, 0.49)
      .rotateY(pi)
      .translate(0.602 * f, 0.793, -2.422),
  ),
]);
const reflection = new T.PlaneGeometry(1.47, 2.37)
  .rotateX(-pi / 2)
  .translate(0, 0.024, -2.84);
function rearKit(g: T.Group, color: number, simple: boolean) {
  const entry = entryFor(color, simple);
  const { number } = entry;
  g.userData.driver = entry.name;
  g.userData.team = entry.team.name;
  g.userData.raceNumber = number;
  wingDecals(g, color, entry, simple);
  const glow = (map: T.Texture) =>
    new T.MeshBasicMaterial({
      map,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      toneMapped: false,
      fog: false,
    });
  const lamps = new T.Mesh(emitters, glow(leds));
  const spill = new T.Mesh(reflection, glow(wetGlow));
  lamps.name = "Rain lamps";
  spill.name = "Rain reflection";
  g.add(lamps, spill);
  let currentWet = false,
    currentTime = 0;
  g.userData.setRain = (wet: boolean, elapsed: number, braking: boolean) => {
    currentWet = wet;
    currentTime = elapsed;
    // Offset drivers so a queue of cars doesn't blink in unison.
    const pulse =
      0.5 + 0.5 * Math.cos(2 * pi * (elapsed * 1.78 + number * 0.381966));
    // Dark in the dry unless the car is braking.
    const power = braking ? 1 : wet ? 0.4 + 0.6 * pulse ** 2 : 0;
    lamps.visible = power > 0;
    lamps.material.opacity = power;
    spill.visible = wet;
    spill.material.opacity = power * 0.63;
  };
  g.userData.setRain(false, 0, false);
  // Opens in about a quarter second; braking or a corner shuts it faster.
  const flap = g.getObjectByName("Rear flap")!;
  let open = 0;
  g.userData.setAero = (straight: boolean, dt: number) => {
    open = Math.min(1, Math.max(0, open + (straight ? 4 : -6) * dt));
    flap.rotation.x = -0.6 * open;
  };
  return (braking: boolean) =>
    g.userData.setRain(currentWet, currentTime, braking);
}

// Parts are modelled on axles at ±1.68 m; the finished car puts them at ±AXLE.
export const AXLE = 1.8;
const stretch = (z: number) =>
  Math.abs(z) < 1.68 ? (z * AXLE) / 1.68 : z + Math.sign(z) * (AXLE - 1.68);
const cached = new Map<number, T.Group>();
export function car(color = playerEntry.team.color, simple = false) {
  const prior = cached.get(color);
  if (simple && prior) {
    let copy = prior.clone();
    scene.add(copy);
    rearKit(copy, color, true);
    return copy;
  }
  const g = new T.Group();
  scene.add(g);
  const finish = (color: number, roughness = 0.46, metalness = 0.18) =>
    new T.MeshStandardMaterial({ color, roughness, metalness });
  const paint = simple
    ? finish(color, 0.28)
    : new T.MeshPhysicalMaterial({
        color,
        roughness: 0.34,
        metalness: 0.32,
        clearcoat: 0.42,
        clearcoatRoughness: 0.19,
      });
  const black = finish(0x101116, 0.395, 0.22),
    rubber = finish(0x202023, 0.81, 0),
    metal = finish(0x8a8e92, 0.35, 0.82),
    dark = simple ? black : finish(0x040508, 0.64),
    gold = finish(0xcd9d52, 0.32, 0.68);
  if (!simple) {
    const weave = texture(128, 128, (c) => {
      for (let y = 0; y < 128; y++)
        for (let x = 0; x < 128; x += 2) {
          const across = (Math.floor(x / 8) - Math.floor(y / 8) + 16) % 4 < 2;
          const t = across ? y : x;
          const shade =
            (across ? 34 : 12) +
            7 * Math.sin((t * pi) / 8) +
            3 * Math.cos(pi * t);
          c.fillStyle =
            "rgb(" + shade + "," + (shade + 1) + "," + (shade + 4) + ")";
          c.fillRect(x, y, 2, 1);
        }
    });
    weave.wrapS = weave.wrapT = T.RepeatWrapping;
    // Keep the weave just above pixel size in the close chase view.
    weave.repeat.setScalar(1.35);
    black.roughness = .49;
    black.envMapIntensity = .54;
    black.map = weave;
    black.color.set(0xffffff);
    black.userData.weave = true;
    let seed = 17;
    const noise = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const tread = texture(1024, 256, (c) => {
      c.fillStyle = "#222225";
      c.fillRect(0, 0, 1024, 256);
      for (let i = 0; i < 6800; i++) {
        const y = noise() * 256;
        c.fillStyle =
          noise() > 0.47 ? "rgba(130,122,108,.113)" : "rgba(0,0,6,.23)";
        c.fillRect(noise() * 1024, y, 1 + noise() ** 5 * 148, 1);
      }
      for (let i = 0; i < 490; i++) {
        c.fillStyle = "rgba(11,10,12,.44)";
        c.fillRect(
          noise() * 1024,
          noise() * 125 + 64,
          noise() * 13,
          noise() * 3,
        );
      }
      // Picked-up rubber and ragged shoulder wear. Marks run parallel to
      // the circumference; the cross-section below maps all of the crown.
      for (let j = 0; j < 460; j++) {
        const u = noise() * 1024,
          v = (noise() > 0.5 ? 63 : 193) + (noise() - 0.5) * 37;
        c.fillStyle = noise() > 0.24 ? "rgba(8,8,9,.44)" : "rgba(92,84,73,.29)";
        c.beginPath();
        c.ellipse(
          u,
          v,
          1 + noise() ** 3 * 16,
          0.25 + noise() * 1.4,
          (noise() - 0.5) * 0.42,
          0,
          2 * pi,
        );
        c.fill();
      }
      for (let j = 0; j < 96; j++) {
        c.strokeStyle =
          noise() > 0.5 ? "rgba(9,9,10,.4)" : "rgba(133,123,118,.16)";
        c.lineWidth = 0.27 + noise() * 1.39;
        const u = noise() * 1024,
          v = noise() * 125 + 63;
        c.beginPath();
        c.moveTo(u, v);
        c.lineTo(u + 3 + noise() ** 2 * 58, v + noise() * 2 - 1);
        c.stroke();
      }
      for (const y of [54, 202]) {
        c.fillStyle = "rgba(217,194,132,.36)";
        c.fillRect(0, y, 1024, 1);
      }
    });
    tread.wrapS = T.RepeatWrapping;
    rubber.map = tread;
    rubber.color.set(0xffffff);
    rubber.bumpMap = tread;
    rubber.bumpScale = 0.00031;
    rubber.roughness = 0.68;
  }
  const red = new T.MeshBasicMaterial({ color: 0xff1f09 });
  const mesh = (
    geo: T.BufferGeometry,
    m: T.Material,
    p: Point = [0, 0, 0],
    parent = g,
  ) => {
    const o = new T.Mesh(geo, m);
    o.position.set(...p);
    parent.add(o);
    return o;
  };
  const box = (
    m: T.Material,
    p: Point,
    w: number,
    h: number,
    l: number,
    r = 0,
    parent = g,
  ) =>
    mesh(
      r && !simple
        ? new RoundedBoxGeometry(w, h, l, 2, r)
        : new T.BoxGeometry(w, h, l),
      m,
      p,
      parent,
    );
  const rod = (m: T.Material, a: Point, b: Point, r: number) => {
    const axis = v(b).sub(v(a)),
      o = mesh(
        new T.CylinderGeometry(r, r, axis.length(), simple ? 5 : 10),
        m,
        v(a).lerp(v(b), 0.5).toArray(),
      );
    o.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), axis.normalize());
    return o;
  };
  // Sweep softly squared elliptical sections from tail to nose.
  function skin(
    m: T.Material,
    sections: number[][],
    power = 0.64,
    wing = false,
  ) {
    const n = simple ? 10 : 32,
      xyz: number[] = [],
      indices: number[] = [];
    const wrap = !!m.map && !m.userData.weave,
      stride = n + Number(wrap);
    const shape = (t: number) => Math.sign(t) * Math.abs(t) ** power;
    for (const [i, [z, x, y, w, h]] of sections.entries()) {
      for (let j = 0; j < stride; j++) {
        const a = (2 * pi * j) / n,
          X = x + w * shape(Math.cos(a)),
          Y = y + h * shape(Math.sin(a));
        if (wing) xyz.push(z, Y, -X);
        else xyz.push(X, Y, z);
        if (j === n) continue;
        const l = i * stride + j,
          r = i * stride + ((j + 1) % stride);
        if (i) indices.push(l - stride, r - stride, l, r - stride, r, l);
        if (j > 0 && j < n - 1) {
          if (i === 0) indices.push(0, j + 1, j);
          if (i === sections.length - 1) indices.push(i * stride, l, l + 1);
        }
      }
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute("position", new T.Float32BufferAttribute(xyz, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    if (wrap) {
      // A circumferential wrap avoids stretching on the tapering nose.
      const uv: number[] = [];
      for (const [z] of sections)
        for (let j = 0; j < stride; j++)
          uv.push(j / n, m.userData.coaming
            ? (z + .32) / 1.01
            : 1 - Math.max(.002, (z - .46) / 2.09));
      geo.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
    }
    mesh(geo, m);
  }
  const tail = -1.68,
    front = 1.68;
  skin(
    black,
    [
      [-2.14, 0, 0.17, 0.55, 0.083],
      [-1.28, 0, 0.12, 0.63, 0.06],
      [-1.13, 0, 0.104, 0.88, 0.036],
      [0.36, 0, 0.104, 0.88, 0.036],
      [0.66, 0, 0.105, 0.29, 0.035],
    ],
    0.23,
  );
  const nose = paint.clone();
  if (!simple) {
    nose.color.set(0xffffff);
    nose.map = texture(2048, 2048, (c) => {
      c.fillStyle = "#" + paint.color.getHexString();
      c.fillRect(0, 0, 2048, 2048);
      c.translate(512, 0);
      c.scale(-1, 1);
      // Split graphite sweep with a fine ivory keyline.
      for (const sign of [-1, 1]) {
        c.save();
        c.scale(sign, 1);
        c.beginPath();
        c.moveTo(176, 0);
        c.bezierCurveTo(48, 740, 244, 1340, 135, 2048);
        c.lineTo(480, 2048);
        c.lineTo(480, 0);
        c.closePath();
        c.fillStyle = "#11131a";
        c.fill();
        c.strokeStyle = "#ffeacc";
        c.lineWidth = 6;
        c.stroke();
        c.beginPath();
        c.moveTo(218, 0);
        c.lineTo(178, 656);
        c.lineTo(249, 0);
        c.fillStyle = "#ff8100";
        c.fill();
        c.restore();
      }
      c.fillStyle = "#141821";
      c.textAlign = "center";
      c.font = "italic 1000 360px Arial";
      c.fillText(String(playerNumber), 0, 1075, 264);
      c.fillRect(-99, 1140, 198, 9);
      c.font = "900 68px Arial";
      c.fillText("SAN GP", 0, 1234, 225);
      c.font = "bold 37px Arial";
      c.fillText("R A C I N G", 0, 1290, 188);
      c.save();
      c.translate(0, 401);
      c.rotate(pi);
      c.font = "italic 1000 112px Arial";
      c.fillText("P / " + playerNumber, 0, 42, 220);
      c.restore();
      for (let j = 0; j < 3; j++) {
        c.beginPath();
        c.moveTo(-71, 1590 + j * 73);
        c.lineTo(0, 1640 + j * 73);
        c.lineTo(71, 1590 + j * 73);
        c.lineWidth = 15;
        c.strokeStyle = "#15171f";
        c.stroke();
      }
    });
  }
  skin(simple ? paint : nose, [
    [-1.97, 0, 0.35, 0.14, 0.16],
    [-0.83, 0, 0.41, 0.29, 0.27],
    [-0.36, 0, 0.43, 0.36, 0.295],
    [-0.19, 0, 0.34, 0.33, 0.135],
    [0.49, 0, 0.34, 0.33, 0.125],
    [0.63, 0, 0.465, 0.31, 0.244],
    [0.97, 0, 0.445, 0.244, 0.16],
    [1.67, 0, 0.388, 0.14, 0.122],
    [2.05, 0, 0.31, 0.121, 0.095],
    [2.42, 0, 0.204, 0.107, 0.069],
    [2.52, 0, 0.183, 0.092, 0.044],
    [2.55, 0, 0.18, 0.07, 0.02],
  ]);
  // Spine, dorsal fin and induction scoop.
  skin(
    black,
    [
      [-1.97, 0, 0.45, 0.105, 0.096],
      [-1.36, 0, 0.543, 0.16, 0.178],
      [-0.79, 0, 0.63, 0.23, 0.284],
      [-0.44, 0, 0.69, 0.285, 0.37],
      [-0.25, 0, 0.701, 0.26, 0.248],
    ],
    0.94,
  );
  skin(
    paint,
    [
      [-1.82, 0, 0.632, 0.015, 0.024],
      [-1.5, 0, 0.733, 0.035, 0.1],
      [-0.8, 0, 0.913, 0.061, 0.13],
      [-0.49, 0, 1, 0.135, 0.116],
      [-0.318, 0, 1.001, 0.15, 0.129],
    ],
    0.85,
  );
  skin(
    dark,
    [
      [-0.317, 0, 1.001, 0.122, 0.105],
      [-0.311, 0, 1.001, 0.119, 0.101],
    ],
    0.9,
  );
  box(black, [0, 1.144, -0.44], 0.078, 0.08, 0.136, 0.019);
  box(paint, [0, 1.19, -0.44], 0.318, 0.048, 0.095, 0.021);
  // Open cockpit with a recessed tub and separate raised coaming.
  // Satin carbon around the driver. Wrap the fabric along the tub,
  // leaving an exposed team-colour edge under the lacquer.
  const rim = simple ? paint : new T.MeshPhysicalMaterial({
    roughness: .51, metalness: .46, clearcoat: .17,
    clearcoatRoughness: .28, envMapIntensity: .5, specularIntensity: .42,
  });
  if (!simple) {
    rim.userData.coaming = true;
    // Directional variations in the resin break up long specular bands.
    rim.roughnessMap = texture(256,256,c => {
      for (let y=0; y<256; y++) for (let x=0; x<256; x++) {
        const strand = ((x>>2)+(y>>2))%4 < 2;
        const value = (strand ? 212 : 238) + 12*Math.cos((strand ? x : y)*pi/2);
        c.fillStyle = "rgb(0,"+value+",0)";
        c.fillRect(x,y,1,1);
      }
    });
    rim.roughnessMap.colorSpace = T.NoColorSpace;
    rim.roughnessMap.wrapS = rim.roughnessMap.wrapT = T.RepeatWrapping;
    rim.roughnessMap.repeat.set(5,6);
    rim.map = texture(1024, 1024, c => {
      const tile = document.createElement("canvas");
      tile.width = tile.height = 16;
      const ctx = tile.getContext("2d")!;
      for (let y=0;y<16;y++) for (let x=0;x<16;x++) {
        const warp = ((x>>2) + (y>>2)) % 4 < 2;
        const shade = (warp ? 22 : 12) + [0,5,7,2][(warp ? x : y)%4];
        ctx.fillStyle = "rgb("+shade+","+(shade+3)+","+(shade+10)+")";
        ctx.fillRect(x,y,1,1);
      }
      c.fillStyle = c.createPattern(tile,"repeat")!;
      c.fillRect(0,0,1024,1024);
      c.fillStyle = "#" + paint.color.getHexString();
      c.fillRect(185,0,11,1024);
      c.fillRect(316,0,11,1024);
      c.fillStyle = "#ccd1d6";
      c.fillRect(202,0,2,1024);
      c.fillRect(308,0,2,1024);
      c.translate(256,638);
      c.rotate(-Math.PI/2);
      c.textAlign = "center";
      c.font = "italic 900 40px Arial";
      c.fillText("SAN   /   " + playerNumber,0,13,152);
    });
  }
  box(dark, [0, .51, .2], .52, .08, .74, .025);
  for (const f of [-1, 1]) {
    skin(rim, [
      [-.32, f*.25, .58, .074, .156],
      [.13, f*.27, .57, .08, .198],
      [.47, f*.248, .58, .087, .184],
      [.69, f*.166, .57, .115, .126],
    ]);
    if (!simple) {
      for (const z of [.14, .36]) {
        const x = f * (.27 - (z-.13)*.065);
        const y = .768 - (z-.13)*.012;
        rod(metal, [x,y-.007,z], [x,y+.003,z], .008);
        rod(dark, [x,y+.003,z], [x,y+.004,z], .0035);
      }
    }
    box(dark, [f*.201, .565, .19], .035, .234, .69, .016);

  }
  skin(black, [
    [.566, 0, .564, .208, .128],
    [.64, 0, .575, .242, .159],
    [.74, 0, .567, .226, .135],
  ]);
  box(dark, [0,.52,.5], .41,.13,.114,.025);
  const headStart = g.children.length;
  const helmet = mesh(
    new T.SphereGeometry(0.163, simple ? 10 : 40, simple ? 8 : 24),
    paint,
    [0, 0.822, -0.017],
  );
  if (!simple) {
    // Wrap the helmet in concentric painted bands around the crown.
    const shell = finish(0xffffff, .28, .26);
    shell.map = texture(1024, 512, c => {
      c.fillStyle = "#10151e";
      c.fillRect(0,0,1024,512);
      for (const [y,h] of [[0,62],[70,5],[94,32],[137,3],[254,93]]) {
        c.fillStyle = "#"+paint.color.getHexString();
        c.fillRect(0,y,1024,h);
      }
      for (const y of [66,88,131,244,360]) {
        c.fillStyle = "#ded6bf";
        c.fillRect(0,y,1024,3);
      }
    });
    helmet.material = shell;
  }
  helmet.scale.z = 1.14;
  helmet.userData.rigid = true;
  box(black, [0, 0.864, 0.12], 0.29, 0.082, 0.111, 0.04);
  if (!simple) {
    box(metal, [0, 0.894, 0.166], 0.241, 0.006, 0.022, 0.003);
    box(black, [0, 0.825, 0.127], 0.297, 0.007, 0.1, 0.003);
    for (const f of [-1, 1])
      rod(black, [f * 0.072, 0.963, -0.08], [f * 0.062, 0.968, 0.033], 0.012);
  }
  const headParts = g.children.slice(headStart);
  const haloStart = g.children.length;
  const path = new T.CatmullRomCurve3(
    [
      [-0.274, 0.744, -0.245],
      [-0.318, 0.984, -0.168],
      [-0.295, 1.06, 0.23],
      [-0.231, 1.065, 0.41],
      [0, 1.071, 0.536],
      [0.231, 1.065, 0.41],
      [0.295, 1.06, 0.23],
      [0.318, 0.984, -0.168],
      [0.274, 0.744, -0.245],
    ].map((a) => v(a as Point)),
  );
  const hoop = new T.TubeGeometry(path, simple ? 12 : 96, .045, simple ? 6 : 32);
  if (simple) mesh(hoop, black);
  else {
    const coating = finish(0xffffff, .34, .2);
    coating.map = texture(2048, 128, c => {
      c.fillStyle = "#171921";
      c.fillRect(0,0,2048,128);
      c.textAlign = "center";
      c.fillStyle = "#efeee8";
      c.font = "italic 900 39px Arial";
      c.fillText("SAN GP",1024,77,130);
      c.font = "bold 28px Arial";
      for (const x of [816,1232]) c.fillText("RACING",x,74,108);
    });
    const {uv, normal} = hoop.attributes;
    for (let i=0; i<uv.count; i++)
      uv.setXY(i, 1-uv.getX(i), .5+.5*normal.getY(i));
    mesh(hoop, coating);
  }
  const pillar = rod(black, [0, 1.07, 0.531], [0, 0.638, 0.667], 0.023);
  pillar.scale.x = .6;
  if (!simple) {
    // Curved fillet where the central strut meets the hoop.
    const joint = mesh(new T.LatheGeometry([
      new T.Vector2(.011,0), new T.Vector2(.019,.046),
      new T.Vector2(.034,.074), new T.Vector2(.058,.099),
      new T.Vector2(.095,.116), new T.Vector2(.126,.122),
    ], 36), black, [0,.934,.536]);
    joint.scale.set(.74,1,.3);
    joint.rotation.x = -.26;
    joint.position.z = .567;
  }
  if (!simple) {
    for (const f of [-1, 1]) {
      // Paint witness stripes on each halo cheek, plus the mounting rivets.
      for (const shift of [0, 0.014]) {
        const t = 0.5 + f * (0.138 + shift);
        const p = path.getPointAt(t),
          tangent = path.getTangentAt(t).multiplyScalar(0.008);
        rod(
          shift ? metal : paint,
          p.clone().sub(tangent).toArray(),
          p.add(tangent).toArray(),
          0.0456,
        );
      }
      for (let j = 0; j < 4; j++)
        rod(
          metal,
          [f * 0.275, 0.651, 0.32 + j * 0.048],
          [f * 0.275, 0.654, 0.32 + j * 0.048],
          0.005,
        );
    }
  }
  // Keep the halo above the sightline after the body compression pass.
  for (const part of g.children.slice(haloStart)) {
    part.userData.halo = true;
  }
  // Main planes, flaps and beam wing.
  for (let i = 0; i < 3; i++) {
    const z = 2.502 - i * 0.165;
    skin(
      i === 1 ? paint : black,
      [-0.924, -0.801, -0.493, -0.28, 0, 0.28, 0.493, 0.801, 0.924].map((x) => {
        const f = Math.abs(x);
        return [
          x,
          -z + 0.155 * f * f,
          0.123 + 0.057 * i + 0.047 * Math.sin(5 * f) + 0.043 * f,
          0.115,
          0.021,
        ];
      }),
      0.9,
      true,
    );
  }
  for (const [z, y, w, h] of [
    [-1.99, 0.787, 0.143, 0.042],
    simple ? [-2.17, 0.922, 0.085, 0.035] : [-2.084, 0.899, 0.082, 0.023],
    [-2.016, 0.423, 0.128, 0.023],
  ]) {
    skin(
      black,
      [-0.61, -0.565, -0.465, 0, 0.465, 0.565, 0.61].map((x) => [
        x,
        -z - 0.11 * x * x,
        y + 0.39 * x ** 4,
        w,
        h,
      ]),
      0.84,
      true,
    );
  }
  let moving: T.Object3D[];
  if (!simple) {
    // Slotted lower flap, carbon trailing edge and narrow painted pinstripe.
    const element = (
      m: T.Material,
      y: number,
      z: number,
      h: number,
      d: number,
    ) => {
      const geo = new T.BoxGeometry(1.174, h, d, 36, h > 0.08 ? 8 : 1, 1);
      geo.rotateX(-0.36).translate(0, y, z);
      return mesh(bendFlap(geo), m);
    };
    moving = [
      element(black, 0.849, -2.201, 0.19, 0.031),
      element(black, 0.944, -2.253, 0.016, 0.042),
      element(paint, 0.951, -2.268, 0.008, 0.015),
    ];
    element(black, 0.727, -2.069, 0.028, 0.111);
    element(black, 0.71, -2.132, 0.01, 0.024);
  } else {
    moving = [
      box(paint, [0, 0.958, -2.22], 1.1, 0.015, 0.042),
      box(black, [0, 0.85, -2.19], 1.1, 0.184, 0.059, 0.013),
    ];
    moving[1].rotation.x = -0.36;
  }
  // Active aero: the upper flap pivots on its trailing edge and lies flat in
  // straight mode. It sits outside the body batch so it can move, and is
  // placed after the wheelbase stretch by hand.
  const flap = new T.Group();
  flap.name = "Rear flap";
  flap.position.set(0, 0.93, stretch(-2.24));
  for (const o of moving) {
    o.position.y -= 0.93;
    o.position.z += 2.24;
    flap.add(o);
  }
  g.add(flap);
  batch(flap);
  // Rear crash structure, diffuser lips and the thermal edge of the tailpipe.
  box(black, [0, 0.29, -2.123], 0.163, 0.216, 0.284, 0.024);
  box(dark, [0, 0.293, -2.263], 0.148, 0.194, 0.022, 0.009);
  box(black, [0, 0.233, -2.141], 1.083, 0.024, 0.056);
  if (simple) {
    rod(black, [0, 0.543, -1.847], [0, 0.543, -2.137], 0.073);
  } else {
    // Rolled metal rim and recessed bore. Fine axial rings carry the heat
    // tint as vertex colours so nickel, straw, violet and soot share one draw.
    const pipe: [number, number, number][] = [
      [0.078, 0, 0x8d877f],
      [0.075, 0.091, 0x877f76],
      [0.074, 0.127, 0x655c5e],
      [0.075, 0.154, 0x473f69],
      [0.077, 0.173, 0x6b77a1],
      [0.078, 0.196, 0xb18b57],
      [0.079, 0.22, 0xc39865],
      [0.08, 0.234, 0x989595],
      [0.081, 0.237, 0xdfd6bf],
      [0.08, 0.241, 0xeedbb9],
      [0.074, 0.241, 0xa3927a],
      [0.071, 0.238, 0x51474a],
      [0.07, 0.225, 0x332c25],
      [0.069, 0.178, 0x171316],
      [0.066, 0.097, 0x08080a],
    ];
    const barrel = new T.LatheGeometry(
      pipe.map(([r, z]) => new T.Vector2(r, z)),
      64,
    );
    const colors: number[] = [];
    for (let i = 0; i <= 64; i++)
      for (const [, , color] of pipe) {
        const c = new T.Color(color).multiplyScalar(
          0.93 + 0.07 * Math.cos((i * pi) / 4),
        );
        colors.push(c.r, c.g, c.b);
      }
    barrel.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
    const alloy = new T.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.29,
      metalness: 0.76,
    });
    mesh(barrel, alloy, [0, 0.543, -1.91]).rotation.x = -pi / 2;
    rod(dark, [0, 0.543, -1.99], [0, 0.543, -2.026], 0.065);
    for (let j = 0; j < 3; j++)
      mesh(new T.TorusGeometry(0.076, 0.0027, 6, 36), metal, [
        0,
        0.543,
        -2.018 - j * 0.017,
      ]);
    // Upper element and the centre actuator.
    box(black, [0, 0.87, -2.011], 0.059, 0.132, 0.246, 0.024);
    box(metal, [0, 0.913, -2.121], 0.012, 0.035, 0.148, 0.005).rotation.x =
      0.39;
    for (const f of [-1, 1]) {
      rod(
        metal,
        [0.018 * f, 0.888, -2.043],
        [0.018 * f, 0.941, -2.155],
        0.0055,
      );
      for (const [i, z] of [
        [0, -2.122],
        [1, -1.963],
        [2, -1.889],
      ]) {
        const y = 0.969 - i * 0.043;
        rod(metal, [0.567 * f, y, z], [0.597 * f, y, z], 0.008);
      }
      const brace = new T.CatmullRomCurve3(
        [
          [0.063, 0.42, -1.934],
          [0.088, 0.569, -1.96],
          [0.145, 0.704, -2.024],
          [0.168, 0.774, -1.962],
        ].map(([x, y, z]) => new T.Vector3(f * x, y, z)),
      );
      mesh(new T.TubeGeometry(brace, 15, 0.018, 8), black);
    }
    for (let j = 0; j < 6; j++)
      box(black, [0, 0.229 + j * 0.026, -2.276], 0.125, 0.004, 0.004);
  }
  for (const f of [-1, 1]) {
    const p = (x: number, y: number, z: number): Point => [x * f, y, z];
    box(black, p(0.603, 0.79, -2.255), 0.049, 0.226, 0.08, 0.015);
    box(dark, p(0.602, 0.791, -2.291), 0.043, 0.195, 0.014, 0.005);
    box(black, p(0.603, 0.63, -2.062), 0.035, 0.045, 0.414, 0.008).rotation.x =
      -0.18;
    box(black, p(0.338, 0.141, -2.126), 0.394, 0.032, 0.113, 0.01).rotation.x =
      0.14;
    for (let i = 1; i <= 3; i++)
      box(black, p(0.132 * i, 0.18, -2.138), 0.012, 0.118, 0.09);
    rod(black, p(0.09, 0.407, -2.028), p(0.49, 0.18, -2.08), 0.014);
    if (!simple) {
      for (let j = 0; j < 3; j++) {
        box(paint, p(0.462, 0.227, -2.178 + j * 0.025), 0.126, 0.008, 0.009);
        box(metal, p(0.603, 0.719 + j * 0.071, -2.297), 0.041, 0.007, 0.004);
      }
      for (let j of [-1, 1])
        rod(
          metal,
          p(0.066, 0.29 + j * 0.082, -2.27),
          p(0.066, 0.29 + j * 0.082, -2.277),
          0.005,
        );
      rod(metal, p(0.041, 0.543, -2.053), p(0.094, 0.603, -2.034), 0.012);
    }
    // Match the lower beam-wing tips to the endplates so a car remains
    // recognisable even at distance when its lettering is no longer legible.
    box(paint, p(0.475, 0.452, -2.11), 0.203, 0.025, 0.049, 0.007);
    box(paint, p(0.424, 0.207, -2.183), 0.221, 0.022, 0.023, 0.005);
    // Undercut cooling inlets and downwash shoulders.
    skin(black, [
      [-1.47, 0.24 * f, 0.262, 0.13, 0.11],
      [-0.88, 0.37 * f, 0.29, 0.216, 0.163],
      [-0.31, 0.439 * f, 0.334, 0.275, 0.214],
      [0.312, 0.467 * f, 0.382, 0.257, 0.153],
      [0.417, 0.474 * f, 0.433, 0.251, 0.121],
    ]);
    skin(paint, [
      [-1.373, 0.291 * f, 0.383, 0.11, 0.041],
      [-0.97, 0.406 * f, 0.421, 0.179, 0.073],
      [-0.31, 0.511 * f, 0.526, 0.246, 0.104],
      [0.111, 0.526 * f, 0.561, 0.266, 0.085],
      [0.397, 0.527 * f, 0.557, 0.261, 0.067],
      [0.495, 0.523 * f, 0.578, 0.212, 0.03],
    ]);
    skin(dark, [
      [0.41, 0.517 * f, 0.484, 0.227, 0.061],
      [0.442, 0.517 * f, 0.489, 0.213, 0.053],
    ]);
    box(black, p(0.93, 0.198, 2.244), 0.027, 0.209, 0.492, 0.013).rotation.x =
      0.145;
    box(paint, p(0.93, 0.279, 2.225), 0.03, 0.034, 0.434, 0.014).rotation.x =
      0.145;
    box(paint, p(0.603, 0.781, -2.03), 0.032, 0.396, 0.427, 0.012).rotation.x =
      -0.18;
    if (simple)
      rod(black, p(0.102, 0.3, -1.868), p(0.102, 0.81, -2.013), 0.029);
    for (const z of [front, tail]) {
      for (const j of [-1, 1])
        for (const h of [0.222, 0.503])
          rod(black, p(z === front ? .075 : .15, z === front && j === 1 ? (h > .4 ? .345 : .284) : h, z + j * 0.403), p(0.785, h - 0.045, z), 0.019);
      rod(black, p(z === front ? .078 : .186, z === front ? .398 : .542, z + .14), p(0.721, 0.206, z), 0.021);
    }
    rod(black, p(0.266, 0.635, 0.524), p(0.571, 0.994, 0.547), 0.014);
    box(black, p(0.584, 1.006, 0.571), 0.19, 0.074, 0.113, 0.031);
    box(black, p(0.584, 1.006, 0.509), 0.163, 0.053, 0.008, 0.004);
    if (!simple) {
      for (let i = 0; i < 9; i++)
        box(
          black,
          p(0.442, 0.642 - i * 0.005, 0.149 - i * 0.048),
          0.205,
          0.012,
          0.021,
          0.005,
        ).rotation.y = f * 0.31;
      for (let j = 1; j <= 5; j++)
        box(black, p(j * 0.106, 0.174, -1.984), 0.011, 0.205, 0.39).rotation.x =
          0.157;
      for (let j = 0; j < 3; j++)
        box(
          black,
          p(0.828 - j * 0.042, 0.168, 0.246),
          0.012,
          0.097,
          0.433,
        ).rotation.y = -f * 0.137;
      rod(black, p(0.771, 0.127, -1.04), p(0.83, 0.16, 0.31), 0.023);
      rod(metal, p(0.647, 0.569, 0.312), p(0.619, 0.994, 0.572), 0.007);
    }
  }
  // One shared pair of disc materials. Cooling between corners leaves a
  // residual orange ring that fades as the car rolls down the straight.
  const rotors = [0, 1].map((i) => {
    const material = finish(0x474643, 0.47, 0.44);
    material.emissive.set(0xff3709);
    material.emissiveIntensity = 0;
    material.name = i ? "Rear rotor" : "Front rotor";
    return material;
  });
  const wheels: T.Group[] = [];
  const spokeSets: T.Group[][] = [];
  const tireFace = simple
    ? black
    : new T.MeshStandardMaterial({
        roughness: 0.77,
        map: texture(512, 512, (c) => {
          c.translate(256, 256);
          c.fillStyle = "#19191c";
          c.fillRect(-256, -256, 512, 512);
          c.strokeStyle = "#ffffff";
          c.lineWidth = 3;
          for (const r of [194, 235]) {
            c.beginPath();
            c.arc(0, 0, r, 0, 2 * pi);
            c.stroke();
          }
          c.font = "italic 900 28px Arial";
          c.fillStyle = "#ffffff";
          c.textAlign = "center";
          for (let i = 0; i < 4; i++) {
            c.save();
            c.rotate(-0.274);
            for (let a of "SPRINT") {
              c.fillText(a, 0, -205);
              c.rotate(0.107);
            }
            c.restore();
            c.rotate(pi / 2);
          }
        }),
      });
  for (let z of [front, tail])
    for (let f of [-1, 1]) {
      const width = z > 0 ? 0.293 : 0.382,
        R = 0.356,
        x = f * (0.974 - width / 2);
      let holder = new T.Group(),
        spin = new T.Group();
      // Simplified wheels are baked into the body and stretched there.
      holder.position.set(x, R, simple ? z : stretch(z));
      holder.add(spin);
      wheels.push(holder);
      g.add(holder);
      const profile = [
        [-0.5, 0.22],
        [-0.5, 0.308],
        [-0.47, 0.34],
        [-0.42, 0.353],
        [-0.36, 0.356],
        [0.36, 0.356],
        [0.42, 0.353],
        [0.47, 0.34],
        [0.5, 0.308],
        [0.5, 0.22],
      ];
      const casing = new T.LatheGeometry(
        profile.map(([a, r]) => new T.Vector2(r, a * width)),
        simple ? 20 : 80,
      );
      if (!simple) {
        const uv = casing.getAttribute("uv");
        const tyreBand = [
          0, 0.059, 0.118, 0.152, 0.18, 0.82, 0.848, 0.882, 0.941, 1,
        ];
        for (let i = 0; i < uv.count; i++) {
          const ring = i % profile.length;
          uv.setXY(i, uv.getX(i), tyreBand[ring]);
        }
      }
      mesh(casing, rubber, [0, 0, 0], spin).rotation.z = pi / 2;
      mesh(
        new T.CylinderGeometry(0.226, 0.226, width + 0.004, simple ? 20 : 64),
        black,
        [0, 0, 0],
        spin,
      ).rotation.z = pi / 2;
      if (simple) {
        spin.updateMatrix();
        holder.updateMatrix();
        for (const o of [...spin.children]) {
          o.userData.rigid = true;
          g.attach(o);
        }
        g.remove(holder);
        continue;
      }
      const face = (geo: T.BufferGeometry, m: T.Material, d: number) => {
        mesh(geo, m, [(width / 2 + d) * f, 0, 0], spin).rotation.y =
          (f * pi) / 2;
      };
      face(new T.RingGeometry(0.224, 0.319, 96), tireFace, 0.0008);
      mesh(
        new T.RingGeometry(0.224, 0.319, 96),
        tireFace,
        [-f * (width / 2 + 0.0008), 0, 0],
        spin,
      ).rotation.y = (-f * pi) / 2;
      face(new T.TorusGeometry(0.222, 0.005, 8, 64), metal, 0.004);
      face(new T.CircleGeometry(0.204, 64), dark, 0.004);
      const rotor = rotors[z > 0 ? 0 : 1];
      for (const side of [-1, 1]) {
        const rim = (geo: T.BufferGeometry, m: T.Material, d: number) => {
          mesh(geo, m, [side * f * (width / 2 + d), 0, 0], spin).rotation.y =
            (side * f * pi) / 2;
        };
        rim(new T.RingGeometry(0.115, 0.192, 64), rotor, 0.006);
        for (const r of [0.118, 0.166, 0.188]) {
          rim(new T.RingGeometry(r, r + 0.0026, 64), metal, 0.007);
        }
        // Recessed ventilation channels between the hub and rim.
        for (let j = 0; j < 14; j++) {
          const angle = (j * pi) / 7;
          box(
            dark,
            [
              side * f * (width / 2 + 0.0077),
              0.145 * Math.cos(angle),
              0.145 * Math.sin(angle),
            ],
            0.002,
            0.034,
            0.007,
            0,
            spin,
          ).rotation.x = angle + 0.48;
        }
      }
      // The fixed caliper follows the upright while the vented disc rotates.
      // Its face sits in the slot between the brake track and the spokes.
      mesh(
        new T.RingGeometry(
          0.124,
          0.194,
          12,
          1,
          f === 1 ? -0.43 : pi - 0.43,
          0.86,
        ),
        gold,
        [f * (width / 2 + 0.0095), 0, 0],
        holder,
      ).rotation.y = (f * pi) / 2;

      face(new T.TorusGeometry(0.063, 0.005, 8, 48), metal, 0.01);
      face(new T.CircleGeometry(0.047, 6), f > 0 ? red : gold, 0.011);
      face(new T.CircleGeometry(0.028, 16), dark, 0.012);
      const options = [8, 12, 20].map((count) => {
        const set = new T.Group();
        for (let j = 0; j < count; j++) {
          const a = (2 * pi * j) / count;
          box(
            metal,
            [f * (width / 2 + 0.015), 0.131 * Math.cos(a), 0.131 * Math.sin(a)],
            0.009,
            0.151,
            0.25 / count,
            0,
            set,
          ).rotation.x = a + 0.2;
        }
        batch(set);
        spin.add(set);
        set.visible = count === 20;
        return set;
      });
      spokeSets.push(options);
      batch(spin);
    }
  // Real cars stop at 0.95 m. Compress bodywork above the sidepods so the rear
  // wing, not the airbox, tops the silhouette. Wheels and rear wing keep shape.
  // The body is also built on a short 3.36 m wheelbase: stretch it between
  // the axles to 3.6 m and carry the wings and overhangs out with them.
  const lid = 0.55,
    squash = (y: number) => (y > lid ? lid + (y - lid) * 0.6 : y);
  for (const o of g.children) {
    if (!(o instanceof T.Mesh)) continue;
    o.updateMatrix();
    const geo: T.BufferGeometry = o.geometry.clone().applyMatrix4(o.matrix);
    geo.computeBoundingBox();
    const c = geo.boundingBox!.getCenter(new T.Vector3());
    const lower =
      Math.abs(c.x) < 0.7 && c.z > -1.85 && geo.boundingBox!.max.y > lid;
    o.geometry = geo;
    o.position.set(0, 0, 0);
    o.quaternion.identity();
    o.scale.set(1, 1, 1);
    if (o.userData.rigid) {
      geo.translate(0, lower ? squash(c.y) - c.y : 0, stretch(c.z) - c.z);
      continue;
    }
    const pos = geo.getAttribute("position");
    for (let i = 0; i < pos.count; i++) {
      pos.setZ(i, stretch(pos.getZ(i)));
      if (lower) {
        const y = pos.getY(i);
        pos.setY(i, squash(y) + (o.userData.halo ? (.14 - .22 * Math.max(0, .536 - pos.getZ(i) / 1.07143)) * T.MathUtils.smoothstep(y, .74, 1.06) : 0));
      }
    }
    if (lower) geo.computeVertexNormals();
  }
  if (!simple) {
    const head = new T.Group();
    head.add(...headParts);
    head.position.y = .105;
    batch(head);
    g.add(head);
    g.userData.head = head;
  }
  batch(g);
  // Soft proximity shadow under the plank, wings and four contact patches.
  const density = new Uint8Array(128 * 256 * 4);
  for (let i = 0; i < 128 * 256; i++) {
    const x = Math.abs(((i % 128) - 63.5) / 48),
      z = ((i >> 7) - 127.5) / 44;
    const spot = (u: number, v: number) => Math.exp(-u * u - v * v);
    const a =
      0.85 * spot(x / 0.75, (z + 0.38) / 1.46) +
      0.36 * spot(x / 0.63, (z + 1.92) / 0.49) +
      0.29 * spot(x / 0.89, (z - 0.34) / 0.69) +
      0.47 * spot(x / 0.42, z / 2.35) +
      0.46 * spot(x / 0.75, (z - 2.43) / 0.215) +
      0.58 *
        spot(
          (x - (z < 0 ? 0.785 : 0.828)) / 0.226,
          (Math.abs(z) - AXLE) / 0.381,
        ) +
      0.99 *
        spot(
          ((x - (z < 0 ? 0.785 : 0.828)) / (z < 0 ? 0.18 : 0.132)) ** 2,
          (Math.abs(z) - AXLE) / 0.14,
        );
    const fade = Math.max(
      0,
      Math.min(1, (1.32 - x) * 5, (2.88 - Math.abs(z)) * 4),
    );
    density[i * 4 + 3] = Math.min(251, a * 255) * fade;
  }
  const occlusion = new T.DataTexture(density, 128, 256);
  occlusion.magFilter = T.LinearFilter;
  occlusion.minFilter = T.LinearMipmapLinearFilter;
  occlusion.generateMipmaps = true;
  occlusion.needsUpdate = true;
  mesh(
    new T.PlaneGeometry(128 / 48, 256 / 44),
    new T.MeshBasicMaterial({
      map: occlusion,
      transparent: true,
      depthWrite: false,
    }),
    [0, 0.019, 0],
  ).rotation.x = -pi / 2;

  // Cache only the immutable shell. Each cloned car needs its own number,
  // light state and animation callback.
  if (simple) cached.set(color, g.clone());
  const setBrake = rearKit(g, color, simple);
  if (simple) return g;
  const compounds: Record<string, string> = {
    Soft: "#ff4735",
    Medium: "#ffcb2a",
    Hard: "#ffffff",
    Inter: "#45d879",
    Rain: "#3998ff",
  };
  const slick = rubber.map;
  const treadSets = new Map<string, T.Texture>();
  g.userData.fit = (tyre: string, count: number) => {
    tireFace.color.set(compounds[tyre] || "#fff");
    for (const choices of spokeSets)
      choices.forEach((group, i) => (group.visible = count === [8, 12, 20][i]));
    if (slick && (tyre === "Inter" || tyre === "Rain")) {
      if (!treadSets.has(tyre)) {
        const grooved = texture(1024, 256, (c) => {
          c.drawImage(slick.image, 0, 0);
          c.lineWidth = tyre === "Rain" ? 8 : 4;
          c.strokeStyle = "#06070a";
          for (let x = -80; x <= 1100; x += 32) {
            c.beginPath();
            c.moveTo(x, 0);
            c.lineTo(x + 44, 128);
            c.lineTo(x, 256);
            c.stroke();
          }
          for (let y of [65, 128, 191]) c.fillRect(0, y, 1024, 6);
        });
        grooved.wrapS = grooved.wrapT = T.RepeatWrapping;
        treadSets.set(tyre, grooved);
      }
      rubber.map = treadSets.get(tyre)!;
    } else rubber.map = slick;
    rubber.bumpMap = rubber.map;
  };

  const glass = new T.MeshBasicMaterial({map: mirrorMap, color: 0xd2deed});
  for (const f of [-1,1]) {
    const pane = new T.PlaneGeometry(.16,.05);
    const uv = pane.attributes.uv;
    for (let i=0; i<uv.count; i++)
      uv.setX(i, (f > 0 ? 1 : .5) - uv.getX(i)*.5);
    const mirror = mesh(pane, glass, [f*.584,.55+(.456*.6),stretch(.503)]);
    mirror.rotation.y = pi;
    mirror.scale.y = .6;
  }
  const textile = finish(0x191b22, .94, 0);
  textile.envMapIntensity = .36;
  const seam = finish(0x85421e, .85, 0);
  const wheel = new T.Group();
  wheel.position.set(0, 0.677, stretch(0.523));
  wheel.scale.setScalar(.84);
  g.add(wheel);
  box(black, [0, 0, 0], 0.316, 0.183, 0.068, 0.024, wheel);
  for (let f of [-1, 1]) {
    box(dark, [0.152 * f, 0, 0], 0.051, 0.208, 0.079, 0.022, wheel);
    for (let j = 0; j < 4; j++)
      box(
        [red, gold, metal, paint][j],
        [f * 0.107, 0.051 - j * 0.034, -0.043],
        0.024,
        0.024,
        0.019,
        0.009,
        wheel,
      );
    box(textile, [f * 0.161, -0.054, -0.042], 0.086, 0.143, 0.097, 0.036, wheel);
    box(seam, [f * 0.16, -0.055, -0.093], 0.063, 0.005, 0.01, 0.005, wheel);
  }
  for (const f of [-1, 1]) {
    // Ribbed rotary selectors, shift paddles and knuckle guards.
    for (let i = 0; i < 2; i++) {
      const x = f * (0.031 + 0.041 * i);
      mesh(
        new T.CylinderGeometry(0.016, 0.016, 0.016, 14),
        i ? metal : paint,
        [x, -0.069, -0.041],
        wheel,
      ).rotation.x = pi / 2;
      box(
        dark,
        [x, -0.069, -0.05],
        0.006,
        0.025,
        0.003,
        0.001,
        wheel,
      ).rotation.z = i ? 0.32 : -0.45;
    }
    box(metal, [f * 0.122, 0.021, 0.046], 0.054, 0.087, 0.008, 0.004, wheel);
    for (let i = 0; i < 3; i++)
      box(
        dark,
        [f * 0.161, -0.012 - i * 0.025, -0.091],
        0.068,
        0.009,
        0.009,
        0.004,
        wheel,
      );
    for (let j of [-1, 1])
      box(
        metal,
        [f * 0.09, j * 0.067, -0.035],
        0.006,
        0.006,
        0.004,
        0.002,
        wheel,
      );
  }
  // Raised bezel, glove seams and contrasting grip panels.
  for (const f of [-1, 1]) {
    box(metal, [0, f*.053, -.036], .174, .002, .003, .0008, wheel);
    box(textile, [f*.159, .037, -.047], .048, .083, .028, .012, wheel);
    for (let j = 0; j < 4; j++) {
      const y = .065 - j*.024;
      box(dark, [f*.158, y, -.06], .044, .019, .014, .006, wheel);
      box(seam, [f*.162, y, -.068], .018, .002, .002, .0007, wheel);
    }
    box(textile, [f*.131, -.014, -.073], .036, .065, .046, .017, wheel)
      .rotation.z = f*.42;
  }
  for (const f of [-1, 1]) {
    const sleeve = mesh(new T.CylinderGeometry(.051,.079,.31,24), textile,
      [f*.188,-.138,-.175],wheel);
    sleeve.rotation.x = 1.03;
    sleeve.rotation.z = f*.17;
    for (const j of [0,1,2]) {
      const cuff = mesh(new T.CylinderGeometry(.061,.062,.009,24), j===1 ? seam : textile,
        [f*.176,-.101-j*.009,-.113-j*.015],wheel);
      cuff.rotation.copy(sleeve.rotation);
    }
  }
  batch(wheel);
  const lcd = texture(256, 128, () => {});
  const display = mesh(
    new T.PlaneGeometry(0.17, 0.1),
    new T.MeshBasicMaterial({ map: lcd }),
    [0, 0, -0.035],
    wheel,
  );
  display.rotation.y = pi;
  // A soft rear fill keeps the carbon and painted panels legible in
  // the paddock shot. Reuse existing PBR materials and the scene environment
  // so entering a race never changes the number of shader lights.
  const wing = (g.getObjectByName("Team plates") as T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>).material;
  let showing = false;
  function presentation(enabled:boolean){
    if(enabled===showing)return
    showing=enabled
    wing.emissiveIntensity=enabled?5:1
    paint.emissive.setHex(enabled?0x482200:0)
    nose.emissive.setHex(enabled?0x2a1302:0)
    black.emissive.setHex(enabled?0x080b10:0)
    rubber.emissive.setHex(enabled?0x08090b:0)
    metal.emissive.setHex(enabled?0x181a20:0)
  }
  const discHeat = [0, 0];
  let distance = 0;
  let last = "";
  g.userData.update = (
    turn = 0,
    speed = 0,
    gear = 1,
    rpm = 3500,
    brake = 0,
    dt = 1 / 60,
  ) => {
    presentation(dt===0);
    for (const o of wheels) {
      if (o.position.z > 0)
        o.rotation.y = -turn * Math.min(0.43, 135 / (speed * speed + 300));
      o.children[0].rotation.x += (dt * speed) / 0.356;
    }
    wheel.rotation.z = turn * 0.643;
    setBrake(brake > 0.04);
    const velocity = Math.abs(speed);
    if (dt === 0) distance = 0;
    distance += velocity * dt;
    if (rubber.map) {
      // Mute high-frequency contrast when rubber goes past the camera at speed.
      rubber.bumpScale = 0.00039 / (1 + 0.058 * velocity);
      rubber.roughness = 0.69 - 0.095 * Math.min(1, distance / 5500);
      rubber.color.setScalar(0.92 + 0.11 * Math.min(1, distance / 13000));
    }
    for (let axle = 0; axle < 2; axle++) {
      const flux = brake * velocity * (axle ? 0.014 : 0.018);
      const cooling = 0.27 + 0.003 * velocity;
      discHeat[axle] =
        dt === 0
          ? 0
          : Math.min(
              1.2,
              (discHeat[axle] + flux * dt) * Math.exp(-cooling * dt),
            );
      const hot = Math.max(0, discHeat[axle] - 0.29);
      rotors[axle].emissiveIntensity = 3.25 * hot ** 2;
    }

    const kph = Math.round(Math.abs(speed) * 3.6),
      lights = Math.floor(rpm / 900),
      key = gear + "/" + kph + "/" + lights + "/" + Math.round(rpm / 100) + "/" + Math.round(brake * 30);
    if (last === key) return;
    last = key;
    const c = lcd.image.getContext("2d");
    c.fillStyle = "#080910";
    c.fillRect(0, 0, 256, 128);
    for (let i = 0; i < 14; i++) {
      c.fillStyle =
        i >= lights
          ? "#20232c"
          : i < 6
            ? "#5aff7d"
            : i < 10
              ? "#ff3123"
              : "#659fff";
      c.fillRect(4 + i * 18, 3, 14, 15);
    }
    c.fillStyle = "#fff";
    c.fillStyle = "#121b22";
    c.fillRect(3, 23, 83, 101);
    c.fillRect(91, 23, 162, 51);
    c.font = "bold 94px monospace";
    c.fillStyle = "#fff";
    c.fillText(gear, 15, 108);
    c.font = "bold 44px monospace";
    c.fillText(String(kph).padStart(3, "0"), 96, 64);
    c.font = "bold 19px monospace";
    c.fillStyle = "#ffac56";
    c.fillText("KM/H", 191, 61);
    c.fillStyle = "#63efd1";
    c.fillText("RPM " + Math.round(rpm / 100) * 100, 96, 98);
    c.fillStyle = "#202c35";
    c.fillRect(96, 108, 154, 11);
    c.fillStyle = brake > .05 ? "#ff5043" : "#49dac8";
    c.fillRect(96, 108, 154 * Math.min(1, brake > .05 ? brake : rpm / 13000), 11);
    lcd.needsUpdate = true;
  };
  g.userData.update();
  return g;
}
