import * as T from "three";
import { L, at, bends, pose } from "./track";
import { venue } from "./courses";

// Same centres and exclusion zones as the roof sections in world.ts.
export const standLocations = [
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
].filter(([s]) => s < L - 20 && Math.abs(bends[s]) <= 0.012);

const pi = Math.PI;
type Point = [number, number, number];
const V = T.Vector3;
const shirts = [
  0xff6815, 0xff8515, 0x192338, 0x283658, 0xf5f1eb, 0xd61732, 0x277ed2,
  0x1b242c, 0x188d7d, 0xc2d1d8, 0xdbae1d, 0x424851,
];
const skin = [
  0xe8b798, 0x8e543c, 0xbd805c, 0xf7c6a0, 0x734430, 0xcd936d, 0xc38b63,
];
const homeColor: Record<string, number> = {
  britain: 0xff7005,
  italy: 0xe31d2e,
  bahrain: 0xf3f6fe,
  japan: 0xe21e3d,
};

// A shared articulated figure. Each vertex carries a body region used for
// both material selection and motion. The root is at the spectator's feet.
function figure(close: boolean) {
  const pos: number[] = [],
    indices: number[] = [],
    regions: number[] = [];
  function tube(
    a: Point,
    b: Point,
    r: number,
    h: number,
    part: number,
    n = 4,
    depth = 0.92,
  ) {
    const origin = new V(...a),
      end = new V(...b),
      axis = end.clone().sub(origin).normalize();
    const u = new V(1, 0, 0).cross(axis).normalize(),
      v = axis.clone().cross(u);
    const base = regions.length;
    for (let row = 0; row < 2; row++) {
      for (let j = 0; j < n; j++) {
        const theta = ((j + 0.5) * 2 * pi) / n,
          R = row ? h : r;
        const p = (row ? end : origin)
          .clone()
          .addScaledVector(u, R * depth * Math.cos(theta))
          .addScaledVector(v, R * Math.sin(theta));
        pos.push(p.x, p.y, p.z);
        regions.push(part);
        const l = base + j,
          k = base + ((j + 1) % n);
        if (row) indices.push(l, k, l + n, k, k + n, l + n);
        else if (j > 0 && j < n - 1)
          indices.push(base, l + 1, l, base + n, l + n, l + n + 1);
      }
    }
  }
  tube([0, 0.42, 0], [0, 0.94, 0.052], 0.225, 0.27, 1, close ? 6 : 4, 0.68);
  tube(
    [0, 0.925, 0.05],
    [0, 1.012, 0.074],
    0.247,
    0.101,
    1,
    close ? 6 : 4,
    0.69,
  );
  tube([0, 1, 0.073], [0, 1.205, 0.092], 0.089, 0.127, 2, close ? 7 : 4, 1.12);
  tube(
    [0, 1.175, 0.09],
    [0, 1.276, 0.08],
    0.139,
    0.083,
    3,
    close ? 7 : 4,
    1.04,
  );
  if (close) {
    tube([0, 1.184, 0.15], [0, 1.204, 0.15], 0.13, 0.13, 4, 6, 1.29);
    tube([0, 1.115, 0.2], [0, 1.149, 0.2], 0.115, 0.114, 5, 4, 0.32);
    tube([0, 0.435, -0.141], [0, 0.739, -0.161], 0.268, 0.265, 6, 4, 0.21);
    tube([0, 0.0, -0.081], [0, 0.414, -0.081], 0.078, 0.072, 6);
    tube([0, 0.338, 0.077], [0, 0.446, 0.077], 0.263, 0.262, 6, 4, 0.99);
  }
  for (const f of [-1, 1]) {
    if (close) {
      tube(
        [0.104 * f, 0.065, 0.274],
        [0.104 * f, 0.42, 0.312],
        0.069,
        0.096,
        7,
      );
      tube([0.104 * f, 0.421, 0], [0.104 * f, 0.423, 0.31], 0.109, 0.094, 8);
      tube([0.104 * f, 0.06, 0.24], [0.104 * f, 0.055, 0.398], 0.082, 0.075, 9);
      tube(
        [0.19 * f, 0.913, 0.053],
        [0.239 * f, 0.729, 0.104],
        0.09,
        0.072,
        f * 11,
      );
      tube(
        [0.233 * f, 0.753, 0.095],
        [0.256 * f, 0.631, 0.135],
        0.063,
        0.056,
        f * 12,
      );
      tube(
        [0.256 * f, 0.631, 0.135],
        [0.207 * f, 0.567, 0.359],
        0.06,
        0.042,
        f * 12,
      );
      tube(
        [0.207 * f, 0.567, 0.352],
        [0.183 * f, 0.565, 0.435],
        0.055,
        0.051,
        f * 12,
      );
    } else {
      tube(
        [0.19 * f, 0.91, 0.053],
        [0.236 * f, 0.55, 0.241],
        0.09,
        0.065,
        f * 11,
      );
    }
  }
  if (!close) tube([0, 0.02, 0.147], [0, 0.51, 0.107], 0.17, 0.229, 7);
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  geo.setAttribute("region", new T.Float32BufferAttribute(regions, 1));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// Two low-cost motions use a common phase for each spectator. Only the
// uniforms change each frame, with no per-person matrix or buffer uploads.
function fanMaterial(time: { value: number }, wet: { value: number }) {
  const m = new T.MeshLambertMaterial({ emissive: 0x08080b });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.standTime = time;
    shader.uniforms.standRain = wet;
    shader.vertexShader =
      `
    attribute float region;
    attribute vec4 appearance;
    uniform float standTime;
    uniform float standRain;
   ` +
      shader.vertexShader
        .replace(
          "#include <color_vertex>",
          `
    #include <color_vertex>
    float r=abs(region);
    float bias=appearance.w;
    float cap=step(.38,fract(bias*9.83));
    vec3 hair=mix(vec3(.012,.008,.007),vec3(.26,.125,.053),pow(fract(bias*5.33),4.));
    vec3 fabric=mix(instanceColor,instanceColor*.79,standRain);
    vec3 jeans=mix(vec3(.012,.017,.026),vec3(.105,.17,.248),fract(bias*8.41));
    vec3 skinColor=appearance.xyz;
    vec3 kit=fabric;
    if (r==2.||r==12.) kit=skinColor;
    if (r==3.||r==4.) kit=mix(hair,fabric,cap);
    if (r==5.) kit=vec3(.007,.012,.021);
    if (r==6.) kit=vec3(.029,.073,.127);
    if (r==7.||r==8.) kit=jeans;
    if (r==9.) kit=mix(vec3(.028),vec3(.7),step(.67,bias));
    vColor.xyz=kit;
    float restless=sin(standTime*(2.55+bias*1.5)+bias*61.);
    float rise=step(.69,bias);
    float lift=rise*(.39+.034*restless);
    float wave=step(.54,bias)*step(.26,fract(bias*22.+sign(region)*.21));
    float angle=wave*(-2.33-.48*sin(standTime*(4.21+bias)+bias*25.+sign(region)*.42));
    mat2 bend=mat2(cos(angle),sin(angle),-sin(angle),cos(angle));
   `,
        )
        .replace(
          "#include <beginnormal_vertex>",
          `
      #include <beginnormal_vertex>
      if (r>10.) objectNormal.yz=bend*objectNormal.yz;
   `,
        )
        .replace(
          "#include <begin_vertex>",
          `
    #include <begin_vertex>
    if (r>10.) {
      transformed.yz=bend*(position.yz-vec2(.91,.053))+vec2(.91,.053);
      transformed.x+=wave*sign(region)*.13*max(0.,transformed.y-.91)*restless;
    }
    if (r==4. && cap<.5) transformed.z-=.098;
    if (r==5. && fract(bias*14.3)<.64) transformed.z-=.089;
    if(r==8.){
       float thigh=clamp(position.z/.31,0.,1.);
       transformed.y+=lift*(1.-thigh);
       transformed.z-=rise*.217*thigh;
    } else if(r==7.||r==9.) transformed.z-=rise*.217;
    else if(r!=6.){
      transformed.y+=lift;
      transformed.x+=.037*restless*max(position.y-.39,0.);
      transformed.z+=.055*sin(standTime*1.23+bias*36.)*max(position.y-.48,0.);
    }
   `,
        );
  };
  return m;
}

// Stepped concrete, seat backs at unoccupied places, and aisle rails are
// accumulated into a single indexed buffer per grandstand.
function structure() {
  const xyz: number[] = [],
    rgb: number[] = [],
    ix: number[] = [],
    uv: number[] = [];
  function quad(
    a: T.Vector3,
    b: T.Vector3,
    c: T.Vector3,
    d: T.Vector3,
    ink: number,
    weight = 0,
    right = weight,
  ) {
    const i = xyz.length / 3,
      color = new T.Color(ink);
    for (const p of [a, b, c, d]) {
      xyz.push(p.x, p.y, p.z);
      rgb.push(color.r, color.g, color.b);
    }
    uv.push(weight, 0, right, 0, right, 0, weight, 0);
    ix.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  function pipe(a: T.Vector3, b: T.Vector3, r: number, ink = 0xb4bbc1) {
    const axis = b.clone().sub(a).normalize();
    const side = new V(
      Math.abs(axis.y) > 0.94 ? 1 : 0,
      Math.abs(axis.y) > 0.94 ? 0 : 1,
      0,
    )
      .cross(axis)
      .normalize()
      .multiplyScalar(r);
    const up = axis.clone().cross(side);
    const offsets = [side, up, side.clone().negate(), up.clone().negate()];
    for (let j = 0; j < 4; j++) {
      const p = offsets[j],
        q = offsets[(j + 1) % 4];
      quad(
        a.clone().add(p),
        a.clone().add(q),
        b.clone().add(q),
        b.clone().add(p),
        ink,
      );
    }
  }
  function build() {
    const geo = new T.BufferGeometry();
    geo.setAttribute("position", new T.Float32BufferAttribute(xyz, 3));
    geo.setAttribute("color", new T.Float32BufferAttribute(rgb, 3));
    geo.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
    geo.setIndex(ix);
    geo.computeVertexNormals();
    return geo;
  }
  return { quad, pipe, build };
}

function flagColor(type: number, u: number, v: number, j: number, i: number) {
  const white = 0xf7f7ed,
    red = 0xe02231;
  if (type === 1)
    return (Math.floor(j / 3) + Math.floor(i / 3)) % 2 ? 0x13141c : white;
  if (type === 2)
    return Math.abs(u - 0.5 + 0.3 * (v - 0.5)) < 0.085 ? 0x171d29 : 0xff730c;
  if (venue.id === "japan")
    return ((u - 0.5) * 1.5) ** 2 + (v - 0.5) ** 2 < 0.092 ? red : white;
  if (venue.id === "italy")
    return u < 1 / 3 ? 0x00884a : u > 2 / 3 ? red : white;
  if (venue.id === "bahrain")
    return u < 0.24 + 0.13 * Math.abs(((v * 5) % 1) * 2 - 1) ? white : red;
  const cross = Math.min(Math.abs(u - 0.5) * 1.5, Math.abs(v - 0.5));
  const diag = Math.min(Math.abs(u - v), Math.abs(1 - u - v));
  return cross < 0.092 || diag < 0.041
    ? 0xcf1837
    : cross < 0.14 || diag < 0.096
      ? white
      : 0x102c69;
}

export function addCrowd(scene: T.Scene) {
  const time = { value: 0 },
    rain = { value: 0 };
  const people = fanMaterial(time, rain);
  const concrete = new T.MeshLambertMaterial({
    vertexColors: true,
    side: T.DoubleSide,
  });
  const cloth = new T.MeshLambertMaterial({
    side: T.DoubleSide,
    vertexColors: true,
  });
  cloth.onBeforeCompile = (shader) => {
    shader.uniforms.bannerTime = time;
    shader.uniforms.bannerRain = rain;
    shader.vertexShader =
      `uniform float bannerTime;uniform float bannerRain;\n` +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        `
      #include <begin_vertex>
      float u=uv.x;
      float phase=position.x*.41+position.z*.36+position.y*1.1;
      float wind=phase+u*7.2-bannerTime*(4.9+bannerRain);
      float flutter=u*(sin(wind)*.16+sin(wind*2.23)*.043);
      transformed+=vec3(flutter,u*.071*cos(wind+phase),flutter*.47);
     `,
      );
  };
  const nearGeo = figure(true),
    farGeo = figure(false);
  const mobile =
    typeof innerWidth !== "undefined" &&
    Math.min(innerWidth, innerHeight) < 650;
  const groups = standLocations.map(([s, f]) => {
    let seed = 458923 + s;
    function random() {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    }
    const root = new T.Group();
    root.name = "Grandstand " + s;
    const frame = structure(),
      flags = structure();
    const seats: T.Matrix4[] = [],
      kits: T.Color[] = [],
      traits: number[] = [];
    const point = (j: number, d: number, h: number) => at(s + j, f * d, h);
    const rowHeight = (row: number) => 1.61 + row * 0.749;
    const rowDepth = (row: number) => 26.54 + row * 0.763;
    const transform = new T.Object3D();
    const aisle = [-27, -13.5, 0, 13.5, 27];
    for (let row = 0; row < 9; row++) {
      const y = rowHeight(row),
        d = rowDepth(row);
      const front = (j: number, h = y) => point(j, d, h);
      const back = (j: number) => point(j, rowDepth(row + 1), y);
      for (let j = -27; j < 27; j += 1.5) {
        frame.quad(front(j), front(j + 1.5), back(j + 1.5), back(j), 0x444d57);
        frame.quad(
          front(j, y - 0.75),
          front(j + 1.5, y - 0.75),
          front(j + 1.5),
          front(j),
          0x69717f,
        );
      }
      for (const j of [-27, 27]) {
        frame.quad(
          front(j, 0),
          point(j, rowDepth(row + 1), 0),
          back(j),
          front(j),
          0x414a54,
        );
      }
      for (const j of aisle) {
        if (Math.abs(j) !== 27) {
          // Three shallow steps bridge each gap between seating decks.
          for (let k = 0; k < 3; k++) {
            const h = y + k * 0.25,
              t = d + k * 0.254;
            const corner = (u: number, w: number, b: number) =>
              point(j + u, t + w, h + b);
            frame.quad(
              corner(-0.62, 0, 0),
              corner(0.62, 0, 0),
              corner(0.62, 0.255, 0),
              corner(-0.62, 0.255, 0),
              0xaaafb0,
            );
            frame.quad(
              corner(-0.62, 0, -0.25),
              corner(0.62, 0, -0.25),
              corner(0.62, 0, 0.01),
              corner(-0.62, 0, 0.01),
              k === 0 ? 0xeaae34 : 0x85898c,
            );
          }
        }
        frame.pipe(front(j), front(j, y + 1.02), 0.029);
        if (row < 8)
          frame.pipe(
            front(j, y + 1),
            point(j, rowDepth(row + 1), rowHeight(row + 1) + 1),
            0.036,
          );
      }
      for (let block = 0; block < 4; block++) {
        const l = aisle[block] + 0.76,
          r = aisle[block + 1] - 0.76;
        const length = back(l).distanceTo(back(r));
        const count = Math.min(23, Math.round(length / 0.628));
        for (let i = 0; i < count; i++) {
          const j = l + ((r - l) * (i + 0.5)) / count;
          if (random() < 0.067) {
            frame.quad(
              point(j - 0.226, d + 0.623, y + 0.35),
              point(j + 0.226, d + 0.623, y + 0.35),
              point(j + 0.226, d + 0.679, y + 0.79),
              point(j - 0.226, d + 0.679, y + 0.79),
              0x265277,
            );
            frame.quad(
              point(j - 0.226, d + 0.623, y + 0.35),
              point(j + 0.226, d + 0.623, y + 0.35),
              point(j + 0.226, d + 0.18, y + 0.35),
              point(j - 0.226, d + 0.18, y + 0.35),
              0x386594,
            );
            continue;
          }
          pose(transform, s + j, f * (d + 0.485));
          transform.position.y = y;
          transform.rotation.y += f * pi * 0.5 + (random() - 0.5) * 0.83;
          transform.scale.set(
            0.88 + 0.21 * random(),
            0.88 + 0.18 * random(),
            0.94,
          );
          transform.updateMatrix();
          seats.push(transform.matrix.clone());
          const home = random() < (block === 1 ? 0.55 : 0.18);
          const shirt = home
            ? homeColor[venue.id]
            : shirts[Math.floor(random() * shirts.length)];
          const brightness = (0.67 + 0.53 * random()) * (1 - 0.038 * row);
          kits.push(new T.Color(shirt).multiplyScalar(brightness));
          const face = new T.Color(
            skin[Math.floor(random() * skin.length)],
          ).multiplyScalar(brightness);
          traits.push(face.r, face.g, face.b, random());
        }
      }
    }
    for (let j = -27; j < 27; j += 1.5) {
      frame.pipe(point(j, 25.72, 1.86), point(j, 25.72, 2.68), 0.038);
      for (const h of [2.12, 2.38, 2.68])
        frame.pipe(point(j, 25.72, h), point(j + 1.5, 25.72, h), 0.03);
    }
    for (let n = 0; n < 5; n++) {
      const j = -25 + n * 11.9 + (random() - 0.5) * 1.9;
      const base = n % 2 === 0 ? 0 : 6;
      const d = rowDepth(base) - 0.54,
        h = rowHeight(base) + 3.09 + 0.71 * random();
      frame.pipe(
        point(j, d, rowHeight(base) - 0.25),
        point(j, d, h + 0.1),
        0.026,
      );
      const clothPoint = (u: number, v: number) =>
        point(
          j + u * 2.16,
          d + 0.19 * u * Math.sin(u * 7),
          h - v * 1.34 - 0.21 * u,
        );
      const type = n === 0 || n === 3 ? 0 : n === 4 ? 1 : 2;
      const cols = type === 0 ? 27 : 15,
        rows = type === 0 ? 18 : 9;
      for (let a = 0; a < cols; a++)
        for (let b = 0; b < rows; b++) {
          const u = a / cols,
            v = b / rows,
            x = (a + 1) / cols,
            y = (b + 1) / rows;
          flags.quad(
            clothPoint(u, v),
            clothPoint(x, v),
            clothPoint(x, y),
            clothPoint(u, y),
            flagColor(type, (u + x) / 2, (v + y) / 2, a, b),
            u,
            x,
          );
        }
    }
    root.add(
      new T.Mesh(frame.build(), concrete),
      new T.Mesh(flags.build(), cloth),
    );
    const appearance = new T.InstancedBufferAttribute(
      new Float32Array(traits),
      4,
    );
    function layout(source: T.BufferGeometry) {
      const geo = new T.BufferGeometry();
      for (const [attribute, values] of Object.entries(source.attributes))
        geo.setAttribute(attribute, values);
      geo.setIndex(source.index);
      geo.setAttribute("appearance", appearance);
      return geo;
    }
    const detailed = layout(nearGeo),
      distant = layout(farGeo);
    const fans = new T.InstancedMesh(distant, people, seats.length);
    fans.name = "Supporters";
    seats.forEach((matrix, i) => {
      fans.setMatrixAt(i, matrix);
      fans.setColorAt(i, kits[i]);
    });
    fans.computeBoundingSphere();
    if (fans.boundingSphere) fans.boundingSphere.radius += 1.6;
    root.add(fans);
    scene.add(root);
    const center = point(0, 30, 5.7);
    return { root, center, fans, detailed, distant };
  });
  return (timeMs: number, camera: T.Camera, wet: boolean) => {
    time.value = (timeMs * 0.001) % 10000;
    rain.value = wet ? 1 : 0;
    for (const stand of groups) {
      const distance = camera.position.distanceToSquared(stand.center);
      stand.root.visible = distance < (mobile ? 156 : 245) ** 2;
      stand.fans.geometry =
        distance < (mobile ? 39 : 59) ** 2 ? stand.detailed : stand.distant;
    }
  };
}
