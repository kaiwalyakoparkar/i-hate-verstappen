import * as T from "three";
import { venue } from "./courses";
import { at, L, bends, mod } from "./track";

// Mountains are scaled down into the far clip plane. Preserve the apparent
// radii of the ridges by moving the observer less on each successive layer.
export function addScenery(scene: T.Scene) {
  const desert = venue.id === "bahrain",
    british = venue.id === "britain",
    italian = venue.id === "italy";
  const tau = Math.PI * 2;
  const center = new T.Box3()
    .setFromPoints(venue.points.map(([x, z]) => new T.Vector3(x, 0, z)))
    .getCenter(new T.Vector3());
  let seed = 1902;
  const random = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const cells = Float32Array.from({ length: 4096 }, random);
  function noise(t: number, freq: number, seed: number) {
    const x = t * freq,
      j = Math.floor(x),
      u = x - j;
    const a = cells[((j % freq) + seed) & 4095],
      b = cells[(((j + 1) % freq) + seed) & 4095];
    return a + (b - a) * u * u * (3 - 2 * u);
  }
  const haze = new T.Color(),
    light = new T.Color(),
    glow = { value: 0 };
  function backdrop(distance: number, hazeAmount: number, city = false) {
    return new T.ShaderMaterial({
      side: T.DoubleSide,
      uniforms: {
        center: { value: center },
        parallax: { value: distance },
        mist: { value: hazeAmount },
        fogTint: { value: haze },
        lightTint: { value: light },
        power: glow,
      },
      vertexShader: `
    uniform vec3 center;
    uniform float parallax;
    attribute vec3 color;
    varying vec3 tint;
    varying float height;
    varying vec2 facade;
    void main(){
      vec3 eye=cameraPosition-center;
      vec3 p=position-vec3(eye.x*parallax,eye.y,eye.z*parallax);
      tint=color; height=position.y;
      facade=uv;
      gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*p,1.);
    }`,
      fragmentShader: `
    uniform float mist,power;
    uniform vec3 fogTint,lightTint;
    varying float height;
    varying vec3 tint;
    varying vec2 facade;
    void main(){
      float distanceFog=mist+.28*(1.-smoothstep(0.,85.,height));
      vec3 col=mix(tint*lightTint,fogTint,min(1.,distanceFog));
      ${
        city
          ? `
      vec2 f=fract(facade);
      vec2 windowID=floor(facade);
      float on=step(.65,fract(sin(dot(windowID,vec2(12.9898,78.233)))*42758.5453));
      col+=power*vec3(.91,.57,.25)*on*step(.22,f.x)*step(.42,f.y);`
          : ""
      }
      gl_FragColor=vec4(col,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
    });
  }
  function horizonMesh(
    pos: number[],
    colors: number[],
    uv: number[],
    indices: number[],
    mat: T.Material,
  ) {
    const geo = new T.BufferGeometry();
    geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
    geo.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
    geo.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
    geo.setIndex(indices);
    const mesh = new T.Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = 3;
    scene.add(mesh);
  }
  for (let layer = 0; layer < 3; layer++) {
    const n = layer === 2 ? 3072 : 1536,
      rows = layer === 2 ? 4 : 7;
    const pos: number[] = [],
      colors: number[] = [],
      uv: number[] = [],
      indices: number[] = [];
    const radius = [1340, 935, 610][layer],
      parallax = [0.055, 0.15, 0.26][layer];
    const base = new T.Color(
      (desert
        ? [0xb78f78, 0xbc8860, 0xc59460]
        : [0x71859b, 0x425565, 0x354a3d])[layer],
    );
    const peak =
      (british ? 0.11 : italian ? 0.245 : desert ? 0.19 : 0.31) *
      radius *
      [1, 0.78, 0.55][layer];
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * tau,
        t = i / n;
      for (let j = 0; j < rows; j++) {
        const v = j / (rows - 1),
          q = (t + 0.006 * (1 - v) * Math.sin(a * 11) + 1) % 1;
        const sample = (f: number) => noise(q, f, layer * 740 + f);
        let silhouette =
          0.17 +
          0.54 * sample(8) +
          0.25 * sample(26) +
          0.14 * sample(71) +
          0.09 * sample(143) +
          0.036 * sample(400);
        if (desert)
          silhouette =
            0.5 * silhouette +
            0.5 * Math.min(0.86, Math.floor(silhouette * 5) / 5);
        const ridge =
          sample(80) * 0.38 + sample(173) * 0.26 + sample(47) * 0.36;
        const depth = radius * (1 - 0.095 * (1 - v) - 0.045 * ridge);
        const foliage = layer === 2 && !desert ? sample(n) * 6 : 0;
        const y = (peak * silhouette + foliage) * v - 10 * (1 - v);
        pos.push(depth * Math.sin(a), y, depth * Math.cos(a));
        uv.push(q, v);
        const lit =
          0.52 +
          0.58 * ridge +
          0.2 * Math.cos(a * 2) +
          0.2 * sample(320) +
          0.14 * random();
        const col = base.clone().multiplyScalar(lit);
        if (italian && layer === 0 && y > peak * (0.81 + 0.1 * sample(105)))
          col.lerp(new T.Color(0xe9f3f7), 0.7);
        colors.push(col.r, col.g, col.b);
        if (i && j) {
          const k = i * rows + j;
          indices.push(k - rows - 1, k - rows, k, k, k - 1, k - rows - 1);
        }
      }
    }
    horizonMesh(
      pos,
      colors,
      uv,
      indices,
      backdrop(parallax, [0.58, 0.39, 0.18][layer]),
    );
  }
  // Distant districts, stepped office blocks and radio masts.
  const pos: number[] = [],
    colors: number[] = [],
    uv: number[] = [],
    indices: number[] = [];
  for (let i = 0; i < 190; i++) {
    const a = [0.11, 1.8, 4.55][i % 3] + (random() - 0.5) * 0.54;
    const depth = 440 + random() * 77;
    const w = 4 + random() * 10;
    const h =
      (british ? 22 : italian ? 42 : desert ? 111 : 79) *
      (0.2 + 0.8 * random() ** 1.5);
    function facade(width: number, top: number, bottom: number) {
      const k = pos.length / 3,
        shade = 0.18 + random() * 0.19;
      for (const x of [-width, width])
        for (const y of [bottom, top]) {
          pos.push(
            Math.sin(a) * depth + x * Math.cos(a),
            y,
            Math.cos(a) * depth - x * Math.sin(a),
          );
          colors.push(shade * 0.77, shade * 0.86, shade);
          uv.push((x + width) / 3 + i * 20, y / 3.3);
        }
      indices.push(k, k + 1, k + 2, k + 2, k + 1, k + 3);
    }
    facade(w, h, -1);
    if (i % 3 === 0) facade(w * 0.66, h + 4, h);
    if (i % 9 === 0) facade(0.45, h + 18, h);
  }
  horizonMesh(pos, colors, uv, indices, backdrop(0.25, 0.22, true));

  // Three-sided corner markers, braking rubber and small safety bollards.
  const box = new T.BoxGeometry(),
    basis = new T.Object3D();
  const transforms: T.Matrix4[] = [],
    tints: T.Color[] = [];
  function block(
    s: number,
    d: number,
    h: number,
    width: number,
    height: number,
    length: number,
    color: number,
    yaw = 0,
  ) {
    basis.position.copy(at(s, d, h));
    const tangent = at(s + 1, d).sub(at(s - 1, d));
    basis.rotation.y = Math.atan2(tangent.x, tangent.z) + yaw;
    basis.scale.set(width, height, length);
    basis.updateMatrix();
    transforms.push(basis.matrix.clone());
    tints.push(new T.Color(color));
  }
  const rubberPos: number[] = [],
    rubberIndices: number[] = [],
    rubberColors: number[] = [];
  let last = -200;
  for (let s = 220; s < L - 40; s += 5) {
    if (s - last < 135 || Math.abs(bends[s]) < 0.005) continue;
    last = s;
    const f = Math.sign(bends[s]);
    for (let j = 0; j < 3; j++) {
      const a = s + j * 6;
      block(a, 10.18 * f, 0.37, 0.17, 0.74, 0.17, 0xe74627);
      block(a, 10.18 * f, 0.56, 0.18, 0.12, 0.18, 0xfafafa);
      block(a, 10.18 * f, 0.04, 0.37, 0.08, 0.37, 0x1f252c);
    }
    for (let n = 0; n < 8; n++) {
      const offset = (random() - 0.5) * 4,
        length = 30 + random() * 46;
      for (let j = 0; j <= 32; j++) {
        const t = j / 32,
          d = offset + f * (t * t * 6.7 - 3.4) + (n % 2 ? 0.82 : -0.82);
        const index = rubberPos.length / 3;
        for (const side of [-0.14, 0.14]) {
          const p = at(s + 26 - length * (1 - t), d + side, 0.004);
          rubberPos.push(p.x, p.y, p.z);
          rubberColors.push(
            0.015,
            0.012,
            0.011,
            Math.sin(t * Math.PI) * (0.12 + random() * 0.17),
          );
        }
        if (j)
          rubberIndices.push(
            index - 2,
            index - 1,
            index,
            index,
            index - 1,
            index + 1,
          );
      }
    }
  }
  // Irregular resurfacing follows the same spline as the asphalt. Most
  // patches sit near the edge; darker joints trace the machine-cut edges.
  function ribbon(points: number[][], opacity: number, color: number) {
    const tint = new T.Color(color);
    for (const [i, [s, a, b]] of points.entries()) {
      const idx = rubberPos.length / 3;
      for (const d of [a, b]) {
        const p = at(s, d, 0.003);
        rubberPos.push(p.x, p.y, p.z);
        rubberColors.push(
          tint.r,
          tint.g,
          tint.b,
          opacity * (0.82 + random() * 0.18),
        );
      }
      if (i) rubberIndices.push(idx - 2, idx - 1, idx, idx, idx - 1, idx + 1);
    }
  }
  for (let s = 25; s < L; s += 47 + random() * 105) {
    const sign = random() > 0.5 ? 1 : -1;
    const edge = sign * (4.8 + random() * 2.9),
      w = 1.1 + random() * 3.4;
    const count = 5 + Math.ceil(random() * 18);
    const patch = Array.from({ length: count }, (_, j) => {
      const a = edge + random() * 0.046;
      return [s + j * 0.79, a, a - sign * w + random() * 0.043];
    });
    ribbon(
      patch,
      0.18 + random() * 0.14,
      random() > 0.85 ? 0x9d9a91 : 0x211f20,
    );
    for (const side of [1, 2])
      ribbon(
        patch.map((point) => [point[0], point[side], point[side] + 0.032]),
        0.63,
        0x131319,
      );
    for (const point of [patch[0], patch[count - 1]])
      ribbon([point, [point[0] + 0.043, point[1], point[2]]], 0.64, 0x201d1c);
    const split = Array.from({ length: 20 }, (_, j) => {
      const d =
        edge -
        sign * (w + Math.sin(j * 0.5) * 0.07 + j * 0.034 + random() * 0.17);
      return [s + j * 0.158, d, d + 0.008 + random() * 0.031];
    });
    ribbon(split, 0.53, 0x101216);
  }
  // Rubber marbles and gravel build up at the lightly travelled outer edges.
  for (let s = 10; s < L; s += 8 + random() * 15) {
    const f = random() > 0.5 ? 1 : -1;
    for (let j = 0; j < 34; j++) {
      const d = f * (7.74 - random() ** 2 * 1.46),
        a = s + random() * 9;
      const w = 0.009 + random() ** 2 * 0.046;
      ribbon(
        [
          [a, d, d + w],
          [a + w * (0.6 + random()), d + w * 0.17, d + w * 0.82],
        ],
        0.74,
        random() > 0.94 ? 0xb8a684 : 0x1c1c1f,
      );
    }
  }
  // Edge drainage channels and grates. Interrupt the runs before kerbs.
  for (let s = 16; s < L - 16; s += 55) {
    if (Math.abs(bends[s]) > 0.001) continue;
    const side = random() > 0.5 ? 1 : -1;
    for (let j = 0; j < 4; j++) {
      const a = s + j * 0.49;
      block(a, 8.24 * side, 0.001, 0.35, 0.016, 0.475, 0x555550);
      for (let n = 0; n < 5; n++)
        block(
          a - 0.18 + n * 0.09,
          8.24 * side,
          0.011,
          0.26,
          0.007,
          0.052,
          0x1b1d20,
        );
    }
  }
  const tyreMarks = new T.BufferGeometry();
  tyreMarks.setAttribute(
    "position",
    new T.Float32BufferAttribute(rubberPos, 3),
  );
  tyreMarks.setAttribute(
    "color",
    new T.Float32BufferAttribute(rubberColors, 4),
  );
  tyreMarks.setIndex(rubberIndices);
  scene.add(
    new T.Mesh(
      tyreMarks,
      new T.MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        side: T.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      }),
    ),
  );

  // Ripple the banners with a fixed wind profile in the fabric itself.
  const fabricPos: number[] = [],
    fabricColors: number[] = [],
    fabricIndex: number[] = [];
  const palette = british
    ? [0x144887, 0xf5f5f3, 0xc62034]
    : italian
      ? [0x137542, 0xffffff, 0xe51c23]
      : desert
        ? [0xffffff, 0xba122d, 0xba122d]
        : [0xf9f9f9, 0xbe1a33, 0xf9f9f9];
  for (let s = 320; s < L; s += 189) {
    const f = bends[mod(s)] > 0 ? -1 : 1;
    for (let j = 0; j < 5; j++) {
      const a = s + j * 6;
      block(a, f * 23, 3.65, 0.075, 7.3, 0.075, 0xbcc3c7);
      for (let stripe = 0; stripe < 3; stripe++)
        for (let r = 0; r <= 10; r++) {
          const t = r / 10,
            idx = fabricPos.length / 3;
          const shade = new T.Color(
            j % 2 === 0
              ? stripe === 1
                ? 0x111214
                : 0xff7603
              : stripe === 1
                ? 0xffffff
                : palette[0],
          ).multiplyScalar(0.78 + 0.22 * Math.cos(t * 9 + j));
          for (const y of [stripe, stripe + 1]) {
            const p = at(
              a + 2.35 * t,
              23 * f + 0.16 * Math.sin(t * 9 + j) * t,
              7.25 - 0.48 * y - 0.21 * t * t,
            );
            fabricPos.push(p.x, p.y, p.z);
            fabricColors.push(shade.r, shade.g, shade.b);
          }
          if (r) fabricIndex.push(idx - 2, idx - 1, idx, idx, idx - 1, idx + 1);
        }
    }
  }
  const fabric = new T.BufferGeometry();
  fabric.setAttribute("position", new T.Float32BufferAttribute(fabricPos, 3));
  fabric.setAttribute("color", new T.Float32BufferAttribute(fabricColors, 3));
  fabric.setIndex(fabricIndex);
  fabric.computeVertexNormals();
  scene.add(
    new T.Mesh(
      fabric,
      new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }),
    ),
  );
  const details = new T.InstancedMesh(
    box,
    new T.MeshLambertMaterial(),
    transforms.length,
  );
  transforms.forEach((m, i) => {
    details.setMatrixAt(i, m);
    details.setColorAt(i, tints[i]);
  });
  details.receiveShadow = true;
  scene.add(details);
  return (time: string, wet: boolean) => {
    const dark = time === "Night",
      dusk = time === "Sunset";
    haze.set(
      dark
        ? 0x243450
        : dusk
          ? 0xdc8971
          : wet
            ? 0x9eafbd
            : desert
              ? 0xead0ae
              : 0xd2dfea,
    );
    light.set(dark ? 0x283043 : dusk ? 0xcf8275 : wet ? 0xb1bdcc : 0xffffff);
    if (wet) light.multiplyScalar(0.73);
    glow.value = dark ? 0.89 : dusk ? 0.35 : 0;
  };
}
