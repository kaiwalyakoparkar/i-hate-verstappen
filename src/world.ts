import { precipitation } from "./precipitation";
import { addCrowd } from "./crowd";
import { addScenery } from "./scenery";
import { optics, wetFilm } from "./optics";
import { venue } from "./courses";
const desert = venue.id === "bahrain";
const local = {
  britain: ["#124267", "#ed5037"],
  italy: ["#046846", "#ea2c2a"],
  bahrain: ["#a6182d", "#e6b460"],
  japan: ["#bb1531", "#122349"],
}[venue.id];
import * as T from "three";
import { L, at, pose, bends, mod } from "./track";
export * from "./track";
export { car } from "./car";

export const scene = new T.Scene(),
  cam = new T.PerspectiveCamera(60, 1, 0.045, 1800),
  renderer = new T.WebGLRenderer({
    antialias: true,
    powerPreference: "high-performance",
  });
document.body.prepend(renderer.domElement);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFSoftShadowMap;
renderer.toneMapping = T.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;
const sun = new T.DirectionalLight(0xffedcd, 3),
  ambient = new T.HemisphereLight(0xddeeff, 0x908676, 1);
scene.add(sun, sun.target, ambient);
sun.castShadow = true;
const small = innerWidth < 800 || matchMedia("(pointer: coarse)").matches;
sun.shadow.mapSize.setScalar(small ? 1024 : 2048);
Object.assign(sun.shadow.camera, {
  near: 2,
  far: 220,
  left: -42,
  right: 42,
  top: 42,
  bottom: -42,
});
sun.shadow.camera.updateProjectionMatrix();
sun.shadow.bias = -0.00014;
sun.shadow.normalBias = 0.023;
const sunlight = new T.Vector3(0.74, 0.66, 0.32).normalize();
let seed = 147;
function rand() {
  seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
  return seed / 4294967296;
}
const field = Float32Array.from({ length: 65536 }, rand);
function noise(x: number, y: number) {
  let u = Math.floor(x),
    v = Math.floor(y),
    a = x - u,
    b = y - v;
  a *= a * (3 - 2 * a);
  b *= b * (3 - 2 * b);
  let i = (u & 255) + 256 * (v & 255),
    j = ((u + 1) & 255) + 256 * (v & 255);
  return (
    (field[i] * (1 - a) + field[j] * a) * (1 - b) +
    (field[(i + 256) & 65535] * (1 - a) + field[(j + 256) & 65535] * a) * b
  );
}
function texture(
  w: number,
  h: number,
  paint: (c: CanvasRenderingContext2D) => void,
) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  paint(canvas.getContext("2d")!);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return map;
}
// A panoramic sky is shared by the background, glossy surfaces and diffuse IBL.
function panorama(wet: boolean, time: string) {
  const w = small ? 1024 : 2048,
    h = small ? 512 : 1024;
  const dusk = time === "Sunset",
    dark = time === "Night";
  let map = texture(w, h, (c) => {
    let img = c.createImageData(w, h),
      data = img.data;
    for (let y = 0; y < h; y++) {
      let a = (0.5 - y / h) * Math.PI,
        alt = Math.sin(a),
        r = Math.cos(a),
        height = Math.sqrt(Math.max(0, alt));
      for (let x = 0; x < w; x++) {
        let phi = (x / w - 0.5) * Math.PI * 2,
          dx = Math.cos(phi) * r,
          dz = Math.sin(phi) * r;
        let t = 4 / (Math.max(0, alt) + 0.075),
          u = dx * t,
          v = dz * t;
        let f =
          noise(u, v) * 0.51 +
          noise(u * 2.3, v * 2.3) * 0.25 +
          noise(u * 5, v * 5) * 0.12 +
          noise(u * 12, v * 12) * 0.06 +
          noise(u * 31, v * 31) * 0.038 +
          noise(u * 58, v * 58) * 0.016 +
          noise(u * 127, v * 127) * 0.006;
        let cloud =
          Math.min(1, Math.max(0, (f - 0.41) * 5)) * Math.min(1, height * 2.4);
        let l = Math.max(
          0,
          dx * sunlight.x + alt * sunlight.y + dz * sunlight.z,
        );
        let glow = l ** 14 * 42 + l ** 210 * 80 + l ** 3400 * 190;
        let i = (x + y * w) * 4;
        let light =
          244 - 96 * Math.max(0, f - 0.52) * 2.1 + Math.min(15, glow * 0.35);
        if (alt < 0) {
          data[i] = 74;
          data[i + 1] = 76;
          data[i + 2] = 72;
        } else if (dark) {
          const n = 1 - height,
            haze = n * n * 47 + cloud * 11 + f * 5,
            stars =
              !wet && height > 0.37 && noise(x * 4.1, y * 3.7) > 0.965
                ? 102
                : 0;
          data[i] = 4 + haze * 0.53 + stars;
          data[i + 1] = 9 + haze * 0.72 + stars;
          data[i + 2] = 24 + haze + stars;
        } else if (dusk) {
          const band = Math.exp(-alt * 5),
            hot =
              l ** 6 * 65 +
              l ** 170 * 85 +
              l ** 1750 * 140 +
              (l > 0.99972 ? 180 : 0);
          const density = (f - 0.44) * cloud * 180,
            shading = wet ? 0.71 : 1;
          data[i] = (48 + 202 * band + hot + cloud * 38 - density) * shading;
          data[i + 1] =
            (47 + 95 * band + hot * 0.76 + cloud * 9 - density * 0.67) *
            shading;
          data[i + 2] =
            (99 + 22 * band + hot * 0.36 - density * 0.52) * shading;
        } else if (wet) {
          let n = 188 - 69 * height + f * 48;
          data[i] = n * 0.84;
          data[i + 1] = n * 0.93;
          data[i + 2] = n;
        } else {
          data[i] = (224 - height * 131) * (1 - cloud) + cloud * light + glow;
          data[i + 1] =
            (233 - height * 104) * (1 - cloud) + cloud * light + glow * 0.91;
          data[i + 2] =
            (240 - height * 63) * (1 - cloud) +
            cloud * (light + 4) +
            glow * 0.73;
        }
        data[i + 3] = 255;
      }
    }
    c.putImageData(img, 0, 0);
  });
  map.mapping = T.EquirectangularReflectionMapping;
  return map;
}
const skies = new Map<string, T.CanvasTexture>();
const halo = texture(128, 128, (c) => {
  const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, "#fff");
  g.addColorStop(0.075, "#ffffffbf");
  g.addColorStop(0.22, "#ffffff46");
  g.addColorStop(0.55, "#ffffff13");
  g.addColorStop(1, "#ffffff00");
  c.fillStyle = g;
  c.fillRect(0, 0, 128, 128);
});
const sundisc = new T.Sprite(
  new T.SpriteMaterial({
    map: halo,
    blending: T.AdditiveBlending,
    depthWrite: false,
    fog: false,
    color: 0xffcf77,
    toneMapped: false,
  }),
);
sundisc.scale.set(115, 115, 1);
scene.add(sundisc);

// Real-world scale grain, longitudinal rubber and patched lane seams.
function surface(type: string) {
  const road = type === "road",
    size = road && !small ? 1536 : 768;
  return texture(size, size, (c) => {
    let img = c.createImageData(size, size),
      data = img.data;
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        let i = 4 * (x + y * size),
          u = x / size,
          v = y / size;
        let n = rand() + rand() - 1;
        let base =
          noise(u * 64, v * 64) * 10 +
          noise(u * 256, v * 256) * 15 +
          noise(u * 11, v * 11) * 14;
        let d = Math.abs(u - 0.5),
          rubber =
            18 * Math.exp(-((d - 0.065) ** 2) / 0.003) +
            7 * Math.exp((-d * d) / 0.029);
        let b = road
          ? 66 +
            base +
            n * 29 -
            rubber * 0.72 +
            noise(u * 256, v * 9) * 10 +
            (rand() > 0.986 ? 42 : 0)
          : type === "grass"
            ? 78 +
              base +
              n * 51 +
              Math.sin(u * Math.PI * 4) * 5 +
              noise(u * 24, v * 21) * 12
            : 106 + base + n * 91;
        data[i] =
          type === "grass" ? b * 0.81 : type === "gravel" ? b * 1.12 : b;
        data[i + 1] = b + 1;
        data[i + 2] =
          type === "grass" ? b * 0.42 : type === "gravel" ? b * 0.8 : b + 3;
        data[i + 3] = 255;
      }
    c.putImageData(img, 0, 0);
    if (!road) {
      if (type === "grass") {
        // Fine grass stubble catches light on one side; dry thatch near runoff.
        for (let j = 0; j < 54000; j++) {
          const x = rand() * size,
            y = rand() * size;
          c.fillStyle =
            rand() < 0.55
              ? "#28421468"
              : rand() < 0.3
                ? "#cfb57861"
                : "#a3bd5663";
          c.fillRect(x, y, 0.6 + rand() * 1.1, 1 + rand() * 6);
        }
      } else {
        for (let j = 0; j < 18000; j++) {
          const x = rand() * size,
            y = rand() * size,
            w = 0.75 + rand() * 3.6;
          c.fillStyle = "#231b174e";
          c.fillRect(x + 0.6, y + 1, w, w * 0.72);
          c.fillStyle = rand() > 0.48 ? "#ebdac098" : "#7d695b89";
          c.fillRect(x, y, w, w * 0.67);
        }
      }
      return;
    }
    c.scale(size / 1024, size / 1024);
    for (let i = 0; i < 480; i++) {
      let x = 512 + (rand() - 0.5) * 278 + (rand() - 0.5) * 132,
        y = rand() * 1024;
      c.fillStyle = "rgba(12,13,12," + rand() * 0.12 + ")";
      c.fillRect(x, y, 1 + rand() * 3, rand() * 340);
    }
    for (let x of [274, 747]) {
      c.fillStyle = "#16191955";
      c.fillRect(x, 0, 1, size);
      c.fillStyle = "#ffffff0f";
      c.fillRect(x + 1, 0, 1, size);
    }
    for (let i = 0; i < 4300; i++) {
      c.fillStyle = "#19181a88";
      c.fillRect(
        (rand() < 0.5 ? 0 : 824) + 200 * rand(),
        rand() * size,
        rand() * 3,
        rand() * 4,
      );
    }
  });
}
const asphalt = surface("road");
const road = new T.MeshStandardMaterial({
  map: asphalt,
  bumpMap: asphalt,
  bumpScale: 0.006,
  roughness: 0.88,
});
const gravel = new T.MeshLambertMaterial({ map: surface("gravel") });
const turf = surface(desert ? "gravel" : "grass");
const grass = new T.MeshLambertMaterial({ map: turf });
// Composite two incommensurate detail scales over the same base map.
// The secondary UV stretches longitudinally on the tarmac, turns across the
// fields and modulates dry patches independently of the surface grain.
function detail(
  mat: T.MeshLambertMaterial | T.MeshStandardMaterial,
  road = false,
) {
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <map_fragment>",
      `
 #include <map_fragment>
 vec2 fineUV=${road ? "vMapUv * vec2(3.773,5.689)" : "mat2(2.619,1.432,-1.432,2.619)*vMapUv"};
 vec3 fineGrain=texture2D(map,fineUV).rgb;
 vec2 coarseUV=mat2(.512,.287,-.287,.512)*vMapUv;
 float blotch=texture2D(map,coarseUV).g;
 diffuseColor.rgb*=${road ? "clamp(.61+fineGrain.g*2.36+blotch*1.42,.70,1.64)" : "clamp(.60+fineGrain.g*1.65+blotch*.73,.67,1.62)"};
 `,
    );
    // Polished rubber catches the sun more sharply than the aggregate.
    if (road) shader.fragmentShader = shader.fragmentShader.replace(
      "#include <roughnessmap_fragment>",
      `#include <roughnessmap_fragment>
       if (roughness > .5) {
         float polish = 1. - smoothstep(.035,.105,sampledDiffuseColor.g);
         roughnessFactor += .055 - .16*polish + .28*(fineGrain.g-.10);
       }`,
    ).replace(
      "#include <lights_fragment_end>",
      `#include <lights_fragment_end>
       // Keep grid markings readable in the low sun on dry asphalt.
       if (roughness > .5) reflectedLight.directSpecular *= .29;`,
    );
  };
  mat.customProgramCacheKey = () => (road ? "road-detail" : "field-detail");
}
detail(road, true);
detail(grass);
detail(gravel);
const ground = new T.Mesh(new T.PlaneGeometry(4200, 4200), grass);
turf.repeat.setScalar(1);
const farGrass = turf.clone();
farGrass.repeat.setScalar(125);
ground.material = new T.MeshLambertMaterial({ map: farGrass });
detail(ground.material);
ground.rotation.x = -Math.PI / 2;
ground.position.set(0, -0.045, 300);
scene.add(ground);
if (desert) {
  grass.color.setRGB(1.5, 1.33, 1.18);
  ground.material.color.copy(grass.color);
  gravel.color.setRGB(1.24, 1.05, 0.91);
}
function strip(
  a: number,
  b: number,
  h: number,
  k: number,
  mat: T.Material,
  every = 16,
  filter?: (s: number) => boolean,
) {
  let pos: number[] = [],
    uv: number[] = [],
    shade: number[] = [],
    index: number[] = [];
  const step = 2;
  for (let s = 0; s < L + step; s += step) {
    let t = Math.min(L, s);
    pos.push(...at(t, a, h).toArray(), ...at(t, b, k).toArray());
    if (a === b) uv.push(t / every, 0, t / every, 1);
    else uv.push(0, t / every, 1, t / every);
    if (mat === road || mat === grass || mat === gravel) {
      for (const d of [a, b]) {
        const coast = noise(t * 0.062, d * 1.24),
          dirt = noise(t * 0.21, d * 4.3);
        if (mat === road) {
          const v = 0.84 + coast * 0.21 + noise(t * 0.011, d * 0.086) * 0.1;
          shade.push(v, v, v * 1.015);
        } else if (mat === grass && !desert) {
          const dry =
            (Math.abs(d) === 8 ? 0.29 : 0) + coast * 0.48 + dirt * 0.27;
          shade.push(0.79 + dry * 0.6, 1.06 - dry * 0.34, 0.86 - dry * 0.31);
        } else {
          const v = 0.79 + coast * 0.24 + dirt * 0.22;
          shade.push(v, v, v * 0.98);
        }
      }
    }
    if (s === 0 || (filter && !filter(s - step))) continue;
    let i = s - 2;
    if (b > a) index.push(i, i + 1, i + 2, i + 2, i + 1, i + 3);
    else index.push(i, i + 2, i + 1, i + 1, i + 2, i + 3);
  }
  let geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  geo.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  if (shade.length) {
    geo.setAttribute("color", new T.Float32BufferAttribute(shade, 3));
    mat.vertexColors = true;
  }
  geo.setIndex(index);
  geo.computeVertexNormals();
  let mesh = new T.Mesh(geo, mat);
  mesh.receiveShadow = true;
  scene.add(mesh);
  return mesh;
}
const roadMesh = strip(-8, 8, 0, 0, road, 23);
const film = wetFilm(roadMesh.geometry, asphalt);
scene.add(film);
const falling = precipitation(scene),
  spectators = addCrowd(scene);
const renderCamera = optics(renderer);
const environment = addScenery(scene);
let weatherState = { wet: false, time: "Day", quality: "High" };

const paint = new T.MeshLambertMaterial({
  map: texture(64, 1024, (c) => {
    c.fillStyle = "#e5e4dd";
    c.fillRect(0, 0, 64, 1024);
    for (let i = 0; i < 7000; i++) {
      c.fillStyle = rand() > 0.8 ? "#30332d50" : "#6f6f6326";
      c.fillRect(rand() * 64, rand() * 1024, rand() * 4, rand() * 11);
    }
    for (let y = 0; y < 1024; y += 2) {
      c.fillStyle = "#595a55";
      c.fillRect(0, y, rand() * 4, 2);
      c.fillRect(64 - rand() * 4, y, 4, 2);
    }
  }),
});
const curb = new T.MeshStandardMaterial({
  roughness: 0.72,
  map: texture(128, 512, (c) => {
    c.fillStyle = "#eeeeea";
    c.fillRect(0, 0, 128, 512);
    c.fillStyle = local[venue.id === "italy" ? 1 : 0];
    c.fillRect(0, 0, 128, 256);
    // Edge abrasion and rubber deposited by cars brushing the apex.
    for (let i = 0; i < 170; i++) {
      c.fillStyle = rand() > 0.2 ? "#171d2430" : "#c3a17840";
      c.fillRect(
        rand() ** 2 * 127,
        rand() * 512,
        rand() * 2,
        20 + rand() * 160,
      );
    }
    c.fillStyle = "#1b171ad4";
    c.fillRect(0, 0, 128, 3);
    c.fillRect(0, 256, 128, 3);

    for (let i = 0; i < 512; i += 32) {
      c.fillStyle = "#00000038";
      c.fillRect(0, i, 128, 4);
      c.fillStyle = "#ffffff44";
      c.fillRect(0, i + 4, 128, 3);
    }
    for (let i = 0; i < 3500; i++) {
      c.fillStyle = "#19170f40";
      c.fillRect(rand() * 128, rand() * 512, rand() * 3, rand() * 9);
    }
  }),
});
curb.bumpMap = curb.map;
curb.bumpScale = 0.029;
const rail = new T.MeshLambertMaterial({
  side: T.DoubleSide,
  map: texture(256, 128, (c) => {
    for (let i = 0; i < 128; i++) {
      let b = 150 + 55 * Math.sin(i * 0.296);
      c.fillStyle = "rgb(" + b + "," + b + "," + (b + 4) + ")";
      c.fillRect(0, i, 256, 1);
    }
    c.fillStyle = "#12161980";
    c.fillRect(0, 0, 2, 128);
    for (let y of [23, 64, 105]) {
      c.fillRect(8, y, 5, 5);
      c.fillRect(243, y, 5, 5);
    }
  }),
});
const fence = new T.MeshBasicMaterial({
  transparent: true,
  depthWrite: false,
  side: T.DoubleSide,
  opacity: 0.48,
  map: texture(256, 256, (c) => {
    c.fillStyle = "#252931";
    for (let i = 0; i < 256; i += 12) {
      c.fillRect(i, 0, 1, 256);
      c.fillRect(0, i, 256, 1);
    }
    for (let i = 0; i < 256; i += 64) c.fillRect(0, i, 256, 2);
  }),
});
const verge = new T.MeshLambertMaterial({ color: local[1] });
const inside = (i: number) => Math.abs(bends[mod(i)]) > 0.0017;
for (let f of [-1, 1]) {
  strip(7.76 * f, 8 * f, 0.009, 0.009, paint, 6.6);
  strip(
    8 * f,
    9.4 * f,
    0,
    0.048,
    curb,
    4,
    (s) => inside(s) || inside(s + 18) || inside(s - 18),
  );
  strip(
    9.4 * f,
    9.72 * f,
    0.048,
    0.002,
    verge,
    4,
    (s) => inside(s) || inside(s + 18) || inside(s - 18),
  );
  strip(8 * f, 16 * f, -0.006, -0.012, grass, 11.53);
  strip(16 * f, 22 * f, -0.012, -0.01, gravel, 8.23);
  strip(22 * f, 22 * f, -0.02, 1.03, rail, 4);
  strip(22.17 * f, 22.17 * f, 1, 4.4, fence, 4);
}
const guide = new T.MeshBasicMaterial({
  color: 0x6cebc1,
  opacity: 0.56,
  transparent: true,
  depthWrite: false,
});
export const line = strip(
  -0.092,
  0.092,
  0.016,
  0.016,
  guide,
  6,
  (s) => s % 6 === 0,
);
// Batch identical structures to keep draw calls independent of circuit length.
const cube = new T.BoxGeometry(1, 1, 1),
  sheet = new T.PlaneGeometry(1, 1);
const batches = new Map<
  any,
  {
    geo: T.BufferGeometry;
    mat: T.Material;
    trans: T.Matrix4[];
    colors: T.Color[];
    shadow: boolean;
  }
>();
const steel = new T.MeshLambertMaterial(),
  flat = new T.MeshLambertMaterial();
function add(
  s: number,
  d: number,
  y: number,
  w: number,
  h: number,
  l: number,
  color: number,
  mat: T.Material = steel,
  rot = 0,
  tilt = 0,
) {
  const obj = new T.Object3D();
  pose(obj, s, d);
  obj.position.y = y;
  obj.rotateY(rot);
  obj.rotateZ(tilt);
  obj.scale.set(w, h, l || 1);
  obj.updateMatrix();
  if (!batches.has(mat))
    batches.set(mat, {
      geo: l ? cube : sheet,
      mat,
      trans: [],
      colors: [],
      shadow: !!l && mat !== flat,
    });
  let b = batches.get(mat)!;
  b.trans.push(obj.matrix);
  b.colors.push(new T.Color(color));
}
function label(text: string, bg: string, fg: string, square = false) {
  let width = square ? 320 : 1536;
  let map = texture(width, 160, (c) => {
    c.fillStyle = bg;
    c.fillRect(0, 0, width, 160);
    c.fillStyle = fg;
    c.textAlign = "center";
    c.font = square ? "900 134px Arial" : "italic 900 108px Arial";
    c.fillText(text, width / 2, 120, width * 0.94);
  });
  return new T.MeshLambertMaterial({ map });
}
const boards = [150, 100, 50].map((n) =>
  label(String(n), "#fcfaf4", "#0a121c", true),
);
const turns: number[] = [];
for (let s = 285; s < L - 60; s += 5) {
  if (
    Math.abs(bends[s]) > 0.0038 &&
    Math.abs(bends[s - 50]) < 0.0038 &&
    (!turns.length || s - turns[turns.length - 1] > 205)
  )
    turns.push(s);
}
for (let turn of turns) {
  let side = bends[turn] > 0 ? -1 : 1;
  boards.forEach((mat, i) => {
    let s = turn - 150 + i * 50;
    add(s, side * 10.85, 0.68, 2.46, 1.2, 0, 0xffffff, mat, Math.PI);
    add(s + 0.1, side * 10.85, 0.68, 2.46, 1.2, 0.17, 0xd0d4d7);
  });
}
const names = [
  label(venue.name.toUpperCase() + "    /    GP", local[0], "#ffffff"),
  label("SAN GP     ///     RACING", "#f9660c", "#171619"),
  label("A P E X    M O T O R S", "#efece6", "#182039"),
];
for (let [i, s] of Array.from(
  { length: 8 },
  (_, i) => 56 + Math.floor((i * L) / 8),
).entries()) {
  for (let f of [-1, 1])
    for (let z of [-1, 1]) add(s + z, f * 22.75, 4, 0.32, 8, 0.32, 0x616774);
  for (let z of [-1, 1]) add(s + z, 0, 7.6, 46, 2.88, 0.32, 0x1a222a);
  for (let f of [-1, 1])
    add(s - 1.19, f * 11.5, 7.6, 23, 2.85, 0, 0xffffff, names[i % 3], Math.PI);
  for (let j = -22; j <= 22; j += 2)
    add(s, j, 6.33, 0.18, 0.2, 2, 0x616774, flat);
}
for (let i = -16; i < 16; i++)
  for (let j = 0; j < 2; j++)
    add(
      0.5 * j,
      i * 0.5 + 0.25,
      0.008,
      0.5,
      0.01,
      0.5,
      (i + j) % 2 ? 0xfafafa : 0x18181a,
      flat,
    );
for (let i = 0; i < 20; i++) {
  let s = i * 8,
    d = i % 2 ? -2.6 : 2.6;
  add(s + 2.8, d, 0.011, 2.85, 0.01, 0.13, 0xf6f3ea, flat);
  for (let f of [-1, 1])
    add(s + 2.4, d + 1.37 * f, 0.011, 0.11, 0.01, 0.85, 0xf6f3ea, flat);
  add(s + 1.6, d, 0.011, 0.88, 0.01, 0.09, 0xedcc55, flat);
}
const lights = new T.MeshBasicMaterial({
  color: 0xffffff,
  map: texture(128, 48, (c) => {
    c.fillStyle = "#354657";
    c.fillRect(0, 0, 128, 48);
    c.fillStyle = "#fff";
    for (let x = 2; x < 128; x += 16)
      for (let y = 2; y < 48; y += 16) c.fillRect(x, y, 13, 13);
  }),
});
const fixtures: T.Vector3[] = [];
const bloom = new T.MeshBasicMaterial({
  map: halo,
  blending: T.AdditiveBlending,
  depthWrite: false,
  transparent: true,
  side: T.DoubleSide,
  toneMapped: false,
  color: 0xc1dfff,
});
const lamps = Array.from({ length: small ? 2 : 4 }, () => {
  const lamp = new T.PointLight(0xe4f1ff, 0, 60, 2);
  scene.add(lamp);
  return lamp;
});
const pitWindows = new T.MeshStandardMaterial({
  metalness: 0.48,
  roughness: 0.18,
  envMapIntensity: 1.35,
  color: 0x274252,
  emissive: 0xffcb80,
});

for (let f of [-1, 1]) {
  for (let s = 0; s < L; s += 6)
    add(s, 22.26 * f, 2.2, 0.09, 4.45, 0.09, 0x565c60, flat);
  for (let s = f > 0 ? 20 : 0; s < L; s += 48) {
    fixtures.push(at(s, 21 * f, 15));
    add(s - 0.5, 22 * f, 16, 18, 13, 0, 0xffffff, bloom, f * 1.12);
    add(s, 23.2 * f, 8, 0.2, 16, 0.2, 0x8b969b);
    add(s, 23.2 * f, 16, 4, 1.5, 0.46, 0x384044, steel, f * 1.2);
    add(s - 0.15, 22.91 * f, 16, 3.9, 1.35, 0.38, 0xffffff, lights, f * 1.2);
  }
}
// Pit suites, tinted curtain wall and individual garage shutters
for (let s = 5; s < 276; s += 12) {
  add(s, 30.6, 4.55, 13, 9.1, 12.1, 0x9ca2a7);
  add(s, 24, 2.2, 0.22, 4.36, 11.3, 0x272a2c);
  // Recessed roller doors, service lights and the hospitality balcony.
  for (const offset of [-3, 3]) {
    const bay = s + offset;
    add(bay, 23.72, 2.1, .28, 4.2, .18, 0xa2a9ae, flat);
    add(bay, 23.63, 4.04, .36, .08, 4.6, 0xfff4da, lights);
    for (let j = 0; j < 7; j++)
      add(bay, 23.84, 1.55 + j * .34, .14, .045, 5.48, 0x59616a, flat);
  }
  add(s, 22.88, 4.93, 2.42, .18, 12, 0xbfc4c8);
  for (const y of [5.42, 5.94, 8.96])
    add(s, 21.74, y, .09, .085, 12, 0xccd2d5, flat);
  for (let j = -6; j < 6; j += 2)
    add(s+j, 21.74, 5.46, .08, 1.04, .08, 0x9ca4ab, flat);
  add(s, 23.8, 4.6, 0.62, 0.48, 12, 0xd35220);
  add(s, 23.87, 6.84, 0.32, 3.39, 12.1, 0xffffff, pitWindows);
  add(s, 29.4, 9.51, 17, 0.58, 12.15, 0xe4e8e9);
  for (let j = -5; j <= 5; j += 2)
    add(s + j, 23.64, 6.84, 0.15, 3.39, 0.13, 0xb0babc, flat);
}
for (let [s, f] of [
  [0, -1],
  [63, -1],
  [126, -1],
  [189, -1],
  [252, -1],
  [441, -1],
  [848, 1],
  [1560, -1],
  [2210, 1],
  [2880, -1],
  [3590, 1],
  [4280, 1],
  [4610, -1],
]) {
  if (s >= L - 20 || Math.abs(bends[s]) > 0.012) continue;
  for (let j = -26; j <= 26; j += 4) {
    add(s + j, f * 34, 4.4, 1, 8.8, 4.03, 0x353a42);
  }
  for (let j = -25; j <= 25; j += 10) {
    add(s + j, f * 35, 6.8, 0.33, 13.6, 0.33, 0xc5cbd0);
    add(s + j, f * 30, 11.76, 14, 0.25, 0.25, 0x828991, steel, 0, -f * 0.17);
  }
  // Exposed cross beams and longitudinal rails under the canopy.
  for (let j = -27; j <= 27; j += 4.5)
    add(s+j, f*30, 12.98, 15.6, .38, .18, 0xbfc5cc, flat, 0, f*.12);
  for (const d of [24, 28, 32])
    add(s, f*d, 12.7+(d-30)*.12, .15, .19, 57, 0x909aa2, flat);
  add(s, f * 30, 13.42, 16, 0.46, 57, 0xe3e7e8, steel, 0, f * 0.12);
  add(s, f * 22.7, 14.2, 0.6, 0.86, 57, 0x384351);
  add(s, f * 26, 0.95, 1, 1.9, 56, 0xa3a6ab);
}
// Build trees as radiating woody limbs carrying multiple independently
// positioned sprays of leaves. Clusters retain depth in both the driving
// camera and its mirrored pass without two flat silhouettes intersecting.
const path = Array.from({ length: Math.ceil(L / 12) }, (_, i) => at(i * 12));
const leafMaterial = new T.MeshBasicMaterial({ alphaTest: 0.37 });
if (!desert) {
  const leafMap = texture(384, 384, (c) => {
    // Dark inner crown with translucent ragged edges.
    for (let branch = 0; branch < 90; branch++) {
      const theta = branch * 2.39996,
        radius = Math.sqrt(rand()) * 124;
      const x = 192 + Math.cos(theta) * radius,
        y = 190 + Math.sin(theta) * radius * 0.96;
      c.fillStyle = "#20341c";
      c.beginPath();
      c.arc(x, y, 12 + rand() * 26, 0, Math.PI * 2);
      c.fill();
      for (let j = 0; j < 325; j++) {
        const t = rand() * 6.283,
          r = Math.sqrt(rand()) * 48;
        const dir = Math.cos(t) * 0.29 - Math.sin(t) * 0.58;
        const value = 38 + rand() * 56 + dir * 40 + (204 - y) * 0.23;
        c.fillStyle =
          "rgb(" + value * 0.79 + "," + value + "," + value * 0.46 + ")";
        c.fillRect(
          x + r * Math.cos(t),
          y + r * Math.sin(t),
          1 + rand() * 5,
          2 + rand() * 7,
        );
      }
    }
  });
  leafMap.anisotropy = 1;
  leafMap.wrapS = leafMap.wrapT = T.ClampToEdgeWrapping;
  leafMaterial.map = leafMap;
  leafMaterial.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      "#include <project_vertex>",
      `
    vec4 mvPosition=modelViewMatrix*instanceMatrix[3];
    mvPosition.xy+=position.xy*vec2(instanceMatrix[0].x,instanceMatrix[1].y);
    gl_Position=projectionMatrix*mvPosition;
   `,
    );
  };
  const leaves: T.Matrix4[] = [],
    tints: T.Color[] = [],
    limbs: T.Matrix4[] = [];
  const obj = new T.Object3D(),
    up = new T.Vector3(0, 1, 0);
  function limb(a: T.Vector3, b: T.Vector3, width: number) {
    const axis = b.clone().sub(a);
    obj.position.lerpVectors(a, b, 0.5);
    obj.scale.set(width, axis.length(), width);
    obj.quaternion.setFromUnitVectors(up, axis.normalize());
    obj.updateMatrix();
    limbs.push(obj.matrix.clone());
  }
  for (let i = 0; i < (small ? 870 : 1430); i++) {
    const s = rand() * L,
      side = rand() > 0.5 ? 1 : -1;
    const d = side * (40 + rand() * 104),
      p = at(s, d);
    if (path.some((v) => v.distanceToSquared(p) < 39 * 39)) continue;
    const cypress = venue.id === "italy" && rand() < 0.65;
    const h = 7 + rand() * 15,
      r = h * (cypress ? 0.117 : 0.32 + rand() * 0.12);
    const root = p.clone().setY(h * 0.33);
    limb(p, p.clone().setY(h * 0.72), 0.019 * h);
    const tint = new T.Color().setHSL(
      0.209 + rand() * 0.073,
      0.28 + rand() * 0.18,
      0.77 + rand() * 0.16,
    );
    const count = Math.abs(d) < 71 ? 9 : 6;
    for (let j = 0; j < count; j++) {
      const a = 2.4 * j + i,
        level = j / (count - 1);
      const spread = r * (1 - level) * (0.42 + rand() * 0.46);
      const top = p
        .clone()
        .add(
          new T.Vector3(
            Math.cos(a) * spread,
            h * (0.44 + level * 0.39),
            Math.sin(a) * spread,
          ),
        );
      if (j < 3 && !cypress) limb(root, top, 0.009 * h);
      const w = r * (1.17 + rand() * 0.45) * (cypress ? 1.38 - level * 0.7 : 1);
      const z = h * (0.29 + rand() * 0.17);
      leaves.push(new T.Matrix4().makeScale(w, z, 1).setPosition(top));
      tints.push(
        tint.clone().multiplyScalar(0.49 + 0.72 * level + rand() * 0.25),
      );
    }
  }
  const trunks = new T.InstancedMesh(
    new T.CylinderGeometry(0.42, 1, 1, 5, 1, true),
    new T.MeshLambertMaterial({ color: 0x514634 }),
    limbs.length,
  );
  const treeCrowns = new T.InstancedMesh(
    new T.PlaneGeometry(),
    leafMaterial,
    leaves.length,
  );
  limbs.forEach((matrix, i) => trunks.setMatrixAt(i, matrix));
  leaves.forEach((matrix, i) => {
    treeCrowns.setMatrixAt(i, matrix);
    treeCrowns.setColorAt(i, tints[i]);
  });
  scene.add(trunks, treeCrowns);
}
// Landmark structures and spectator flags face the start straight.
const flags = new T.MeshLambertMaterial({
  side: T.DoubleSide,
  map: texture(240, 160, (c) => {
    c.fillStyle = "#fff";
    c.fillRect(0, 0, 240, 160);
    if (venue.id === "britain") {
      c.fillStyle = "#113473";
      c.fillRect(0, 0, 240, 160);
      for (let diagonal of [true, false])
        for (let white of [true, false]) {
          c.lineWidth = (white ? 40 : 23) * (diagonal ? 0.55 : 1);
          c.strokeStyle = white ? "#fff" : "#cc1431";
          c.beginPath();
          if (diagonal) {
            c.moveTo(0, 0);
            c.lineTo(240, 160);
            c.moveTo(0, 160);
            c.lineTo(240, 0);
          } else {
            c.moveTo(120, 0);
            c.lineTo(120, 160);
            c.moveTo(0, 80);
            c.lineTo(240, 80);
          }
          c.stroke();
        }
    } else if (venue.id === "italy") {
      c.fillStyle = "#168645";
      c.fillRect(0, 0, 80, 160);
      c.fillStyle = "#cf2334";
      c.fillRect(160, 0, 80, 160);
    } else if (desert) {
      c.fillStyle = "#bb1231";
      c.beginPath();
      c.moveTo(240, 0);
      for (let j = 0; j < 5; j++) {
        c.lineTo(66, j * 32);
        c.lineTo(105, j * 32 + 16);
        c.lineTo(66, j * 32 + 32);
      }
      c.lineTo(240, 160);
      c.fill();
    } else {
      c.fillStyle = "#bb1633";
      c.beginPath();
      c.arc(120, 80, 46, 0, Math.PI * 2);
      c.fill();
    }
  }),
});
for (let s = 12; s < 273; s += 23) {
  add(s, -23.8, 16, 0.08, 9, 0.08, 0xeeeeee);
  add(s + 1.6, -23.8, 19, 3.4, 2.2, 0, 0xffffff, flags, -Math.PI / 2);
}
const landmark = new T.Group();
pose(landmark, 220, 64);
scene.add(landmark);
const trim = new T.MeshStandardMaterial({ color: 0xe7eaee, metalness: 0.28 });
const glowTrim = new T.MeshBasicMaterial({ color: local[1] });
const glass = new T.MeshStandardMaterial({
  color: 0x295375,
  metalness: 0.62,
  roughness: 0.24,
});
function part(
  geo: T.BufferGeometry,
  material: T.Material,
  x: number,
  y: number,
  z: number,
  angle = 0,
) {
  const mesh = new T.Mesh(geo, material);
  mesh.position.set(x, y, z);
  mesh.rotation.z = angle;
  landmark.add(mesh);
  return mesh;
}
if (venue.id === "japan") {
  for (let r of [32, 34])
    part(
      new T.TorusGeometry(r, 0.49, 6, 80),
      r === 32 ? trim : glowTrim,
      0,
      43,
      0,
    );
  for (let i = 0; i < 24; i++) {
    const a = (i * Math.PI) / 12;
    if (i < 12) part(new T.BoxGeometry(0.26, 68, 0.26), trim, 0, 43, 0, a);
    part(
      new T.BoxGeometry(3.5, 3.9, 3),
      i % 2 ? glowTrim : trim,
      34 * Math.cos(a),
      41 + 34 * Math.sin(a),
      0,
    );
  }
  for (let f of [-1, 1])
    part(new T.BoxGeometry(2, 47, 2), trim, 8 * f, 21, 0, 0.36 * f);
} else if (desert) {
  part(new T.CylinderGeometry(14, 10, 55, 36), glass, 0, 27, 0);
  for (let i = 0; i < 10; i++)
    part(
      new T.CylinderGeometry(13 + i * 0.38, 13 + i * 0.38, 1.6, 40),
      i % 3 ? trim : glowTrim,
      0,
      5 + i * 5.5,
      0,
    );
  part(new T.ConeGeometry(19, 12, 40), trim, 0, 61, 0);
  part(new T.CylinderGeometry(0.2, 0.24, 18), trim, 0, 68, 0);
  for (let s = 0; s < L; s += 80) {
    const p = at(s, 66);
    if (path.some((v) => v.distanceToSquared(p) < 60 * 60)) continue;
    add(s, 66, 6, 0.65, 12, 0.65, 0x885433);
    for (let a = 0; a < 6; a++)
      add(s, 66, 11, 10, 0.41, 1.6, 0x648238, flat, a * 1.047, 0.18);
  }
} else {
  part(new T.BoxGeometry(7, 28, 8), trim, 0, 14, 0);
  for (let y of [24, 30]) {
    part(new T.BoxGeometry(16, 5, 14), glass, 0, y, 0);
    part(new T.BoxGeometry(18, 1, 16), glowTrim, 0, y + 3, 0);
  }
  part(new T.BoxGeometry(0.26, 18, 0.26), trim, 0, 42, 0);
  for (let f of [-1, 1])
    part(new T.BoxGeometry(0.1, 18, 0.1), trim, f * 3, 42, 0);
}
for (let { geo, mat, trans, colors, shadow } of batches.values()) {
  let m = new T.InstancedMesh(geo, mat, trans.length);
  trans.forEach((v, i) => {
    m.setMatrixAt(i, v);
    m.setColorAt(i, colors[i]);
  });
  m.castShadow = shadow;
  m.receiveShadow = true;
  scene.add(m);
}
let power = 0;
export function weather(wet: boolean, time: string = "Day", quality = "High") {
  environment(time, wet);
  weatherState = { wet, time, quality };
  film.visible =
    wet &&
    quality !== "Mobile" &&
    renderer.extensions.has("EXT_color_buffer_float");
  renderer.toneMappingExposure =
    time === "Night" ? 1.18 : time === "Sunset" ? 1.04 : wet ? 1.06 : 1;

  const night = time === "Night",
    sunset = time === "Sunset",
    key = time + wet;
  if (sunset) sunlight.set(0.255, 0.154, 1).normalize();
  else if (!wet && !night) {
    // Raking daylight along each circuit's home straight.
    sunlight.copy(at(40)).sub(at(0)).normalize()
      .applyAxisAngle(new T.Vector3(0, 1, 0), 0.105)
      .setY(0.24).normalize();
  } else sunlight.set(0.74, 0.66, 0.32).normalize();
  if (!skies.has(key)) skies.set(key, panorama(wet, time));
  scene.background = scene.environment = skies.get(key)!;
  sundisc.visible = sunset && !wet;
  scene.backgroundIntensity = night ? 0.9 : 1;
  scene.environmentIntensity = night ? 1.28 : sunset ? 1.13 : 0.83;
  sun.intensity = night ? 0.51 : wet ? 0.96 : sunset ? 3.8 : 4.2;
  sun.color.set(
    night ? 0x95baff : wet ? 0xcfdcff : sunset ? 0xffae68 : 0xffe3c4,
  );
  ambient.intensity = night ? 0.81 : sunset ? 1.15 : 1.12;
  ambient.color.set(night ? 0x94b8ff : sunset ? 0xe6d5ff : 0xddeeff);
  const horizon = night
    ? 0x19273d
    : sunset
      ? wet
        ? 0xad6d62
        : 0xffb082
      : wet
        ? 0x9eafbd
        : desert
          ? 0xf0ddbb
          : 0xe7dfd3;
  scene.fog = new T.FogExp2(
    horizon,
    wet ? 0.005 : night ? 0.0036 : desert ? 0.0029 : 0.00215,
  );
  leafMaterial.color
    .set(sunset ? 0xffd7b0 : 0xffffff)
    .multiplyScalar(night ? 0.09 : sunset ? 0.74 : wet ? 0.69 : 1.21);
  road.color.set(wet ? 0x838b98 : night ? 0xffffff : 0xc2bcb8);
  road.roughness = wet ? 0.245 : night ? 0.68 : 0.61;
  road.envMapIntensity = wet ? 2.5 : night ? 0.79 : 0.42;
  power = night ? 1950 : sunset ? 500 : wet ? 360 : 0;
  bloom.opacity = night ? 0.94 : sunset ? 0.48 : wet ? 0.26 : 0;
  lights.color.setScalar(night ? 6 : sunset ? 3 : 0.84);
  pitWindows.emissiveIntensity = night ? 0.84 : sunset ? 0.34 : 0;
}
const direction = new T.Vector3();
// Sample the two sides of one rear-facing panorama. Skip the second
// scene traversal on mobile and reuse the shadow map from the main pass.
const rear = new T.PerspectiveCamera(22, 6, .3, 360);
const rearBuffer = new T.WebGLRenderTarget(576, 96);
export const mirrorMap = rearBuffer.texture;
let lastRear = -Infinity;
export function updateMirrors(body: T.Object3D, t: number) {
  if (weatherState.quality === "Mobile" || t - lastRear < 50) return;
  lastRear = t;
  rear.position.set(0, .94, .55).applyMatrix4(body.matrixWorld);
  rear.lookAt(new T.Vector3(0, .55, -10).applyMatrix4(body.matrixWorld));
  const target = renderer.getRenderTarget(), shadows = renderer.shadowMap.autoUpdate;
  const reflect = film.visible, visible = body.visible;
  try {
    film.visible = body.visible = renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(rearBuffer);
    renderer.render(scene, rear);
  } finally {
    renderer.setRenderTarget(target);
    renderer.shadowMap.autoUpdate = shadows;
    body.visible = visible;
    film.visible = reflect;
  }
}
export function draw(time: number, speed = 0, split = false) {
  cam.getWorldDirection(direction);
  sundisc.position.copy(cam.position).addScaledVector(sunlight, 540);
  if (power) {
    const focus = direction.clone().multiplyScalar(12).add(cam.position);
    fixtures.sort(
      (a, b) => a.distanceToSquared(focus) - b.distanceToSquared(focus),
    );
    lamps.forEach((lamp, i) => {
      lamp.position.copy(fixtures[i]);
      const dist = fixtures[i].distanceTo(focus);
      lamp.intensity = power * (1 - T.MathUtils.smoothstep(dist, 37, 57));
    });
  } else lamps.forEach((lamp) => (lamp.intensity = 0));

  sun.target.position.copy(cam.position).addScaledVector(direction, 20);
  sun.target.position.y = 0;
  sun.position.copy(sun.target.position).addScaledVector(sunlight, 103);
  const reflect = film.visible;
  if (split) film.visible = false;
  falling(
    cam,
    time,
    speed,
    weatherState.wet,
    weatherState.time,
    weatherState.quality === "Mobile",
  );
  spectators(time, cam, weatherState.wet);
  renderCamera(
    scene,
    cam,
    time,
    speed,
    weatherState.wet,
    weatherState.time,
    sunlight,
    weatherState.quality,
  );
  film.visible = reflect;
}
