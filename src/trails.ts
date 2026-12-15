import * as T from "three";
import { scene } from "./world";
import type { Car } from "./sim";
import { AXLE } from "./car";

// One turbulent density map for airborne particles, one striped tyre contact patch.
function texture(rubber = false) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const c = canvas.getContext("2d")!,
    image = c.createImageData(128, 128);
  const random = Float32Array.from({ length: 128 * 128 }, Math.random);
  function noise(x: number, y: number, size: number) {
    const u = x / size,
      v = y / size,
      a = u % 1,
      b = v % 1,
      i = Math.floor(u) + 128 * Math.floor(v);
    return (
      ((1 - a) * random[i] + a * random[i + 1]) * (1 - b) +
      ((1 - a) * random[i + 128] + a * random[i + 129]) * b
    );
  }
  for (let j = 0; j < 128; j++)
    for (let i = 0; i < 128; i++) {
      const x = (i - 64) / 64,
        y = (j - 64) / 64;
      const density =
        noise(i, j, 32) * 0.5 +
        noise(i, j, 16) * 0.26 +
        noise(i, j, 8) * 0.16 +
        noise(i, j, 4) * 0.08;
      const alpha = rubber
        ? Math.min(1, (1 - Math.abs(x)) * 8) *
          (0.34 + 0.47 * random[i] + 0.19 * Math.random())
        : Math.max(0, 1 - Math.hypot(x, y) + 0.44 * (density - 0.5)) ** 1.45 *
          (density + 0.45);
      const index = (j * 128 + i) * 4;
      image.data.fill(255, index, index + 3);
      image.data[index + 3] = alpha * 255;
    }
  c.putImageData(image, 0, 0);
  const tex = new T.CanvasTexture(canvas);
  tex.anisotropy = 4;
  return tex;
}
function batch(count: number, rubber = false) {
  const geo = new T.PlaneGeometry();
  const mat = new T.MeshBasicMaterial({
    color: rubber ? 0x09080a : 0xffffff,
    map: texture(rubber),
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    polygonOffset: rubber,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  mat.forceSinglePass = true;
  const opacity = new T.InstancedBufferAttribute(new Float32Array(count), 1);
  geo.setAttribute("density", opacity);
  mat.customProgramCacheKey = () => (rubber ? "skid" : "spray");
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader =
      "attribute float density; varying float alphaScale;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nalphaScale=density;",
      );
    if (!rubber)
      shader.vertexShader = shader.vertexShader.replace(
        "#include <project_vertex>",
        `
    vec4 mvPosition=modelViewMatrix*instanceMatrix[3];
    mvPosition.xy+=(instanceMatrix*vec4(transformed,0.)).xy;
    gl_Position=projectionMatrix*mvPosition;`,
      );
    shader.fragmentShader =
      "varying float alphaScale;\n" +
      shader.fragmentShader.replace(
        "#include <map_fragment>",
        "#include <map_fragment>\ndiffuseColor.a*=alphaScale;",
      );
  };
  const mesh = new T.InstancedMesh(geo, mat, count);
  mesh.count = 0;
  mesh.frustumCulled = false;
  mesh.renderOrder = rubber ? 1 : 3;
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  scene.add(mesh);
  return { mesh, opacity };
}
const capacity = 600;
const smoke = batch(capacity),
  marks = batch(1800, true);
const sun = scene.children.find(
  (x) => x instanceof T.DirectionalLight,
) as T.DirectionalLight;
const front = new T.Vector3(),
  point = new T.Vector3(),
  temp = new T.Object3D();
const previous = [new T.Vector3(), new T.Vector3()];
let writing = false,
  markIndex = 0,
  next = 0;
function rubber(p: Car, g: T.Group, stress: number) {
  if (stress <= 0.03 || p.v < 5 || Math.abs(p.d) > 7) {
    writing = false;
    return;
  }
  const axle = p.brake > 0.7 ? AXLE : -AXLE;
  if (writing && front.z !== axle) writing = false;
  front.z = axle;
  for (let i = 0; i < 2; i++) {
    point
      .set(i ? 0.8 : -0.8, 0.005, axle)
      .applyQuaternion(g.quaternion)
      .add(g.position);
    point.y = 0.005;
    const prev = previous[i];
    if (writing) {
      const distance = prev.distanceTo(point);
      if (distance < 0.16) continue;
      if (distance < 11) {
        temp.position.lerpVectors(prev, point, 0.5);
        temp.rotation.set(
          -Math.PI / 2,
          Math.atan2(point.x - prev.x, point.z - prev.z),
          0,
          "YXZ",
        );
        temp.scale.set(axle > 0 ? 0.28 : 0.35, distance + 0.035, 1);
        temp.updateMatrix();
        const slot = markIndex++ % 1800;
        marks.mesh.setMatrixAt(slot, temp.matrix);
        marks.opacity.setX(slot, 0.73 * stress);
        marks.mesh.count = Math.min(1800, markIndex);
        marks.opacity.needsUpdate =
          marks.mesh.instanceMatrix.needsUpdate = true;
      }
    }
    prev.copy(point);
  }
  writing = true;
}
const pool = Array.from({ length: capacity }, () => ({
  pos: new T.Vector3(),
  vel: new T.Vector3(),
  age: 1,
  color: new T.Color(),
  life: 1,
  size: 1,
  spin: 0,
  density: 0,
  spray: false,
}));
function emit(
  g: T.Group,
  speed: number,
  kind: "dust" | "spray" | "smoke",
  amount: number,
  braking: boolean,
  dt: number,
) {
  const spray = kind === "spray",
    dust = kind === "dust",
    rand = Math.random;
  for (let i = 0; i < amount; i++) {
    const part = pool[next++ % capacity],
      side = next % 2 ? 1 : -1;
    const axle = braking && Math.random() < 0.66 ? AXLE : -AXLE;
    part.age = 0;
    part.spray = spray;
    part.spin = rand() * 6;
    part.density = spray ? 0.4 : dust ? 0.57 : 0.47;
    part.size = (0.8 + 0.5 * rand()) * (spray ? 1.25 : 1);
    part.life = (0.68 + 0.55 * rand()) * (spray ? 0.63 : dust ? 1.6 : 2.1);
    part.pos
      .set(0.81 * side, 0.09, axle - speed * dt * rand())
      .applyQuaternion(g.quaternion)
      .add(g.position);
    part.vel
      .set(
        side * (0.7 + rand() * 1.7),
        spray ? 1.8 + rand() * speed * 0.09 : 0.54 + rand() * 1.84,
        speed * (0.03 + 0.16 * rand()),
      )
      .applyQuaternion(g.quaternion);
    part.color.set(dust ? 0xcba777 : spray ? 0xbed1db : 0xd9dade);
    if (sun) {
      part.color
        .lerp(sun.color, 0.21)
        .multiplyScalar((0.21 + sun.intensity * 0.23) * (0.75 + rand() * 0.53));
    }
  }
}
export function clearTrails() {
  marks.mesh.count = markIndex = smoke.mesh.count = next = 0;
  writing = false;
  for (const part of pool) part.age = 1;
}
export function trails(
  p: Car,
  player: T.Group,
  bots: { g: T.Group; v: number; braking?: boolean }[],
  wet: boolean,
  dt: number,
) {
  const dust = Math.abs(p.d) > 9.4;
  const stress = Math.min(
    1,
    Math.max(
      0,
      (p.slip - 0.98) * 1.3,
      Math.abs(p.drift) * 4,
      (p.brake - 0.83) * 3,
    ),
  );
  rubber(p, player, wet ? stress * 0.17 : stress);
  const amount = (n: number) =>
    Math.min(20, Math.floor(n * dt + Math.random()));
  if (p.v > 4 && (dust || wet || stress > 0.08)) {
    emit(
      player,
      p.v,
      dust ? "dust" : wet ? "spray" : "smoke",
      amount((20 + p.v * 3) * (wet || dust ? 1 : stress)),
      p.brake > 0.7,
      dt,
    );
  }
  for (const b of bots) {
    if (!b.g.visible || b.v < 9) continue;
    const dist = b.g.position.distanceToSquared(player.position);
    if (dist > 6000) continue;
    if (wet)
      emit(
        b.g,
        b.v,
        "spray",
        amount((2.8 * b.v) / (1 + dist * 0.001)),
        false,
        dt,
      );
    else if (b.braking && b.v > 38 && dist < 900)
      emit(b.g, b.v, "smoke", amount(8), true, dt);
  }
  let count = 0;
  for (const part of pool) {
    if (part.age >= 1) continue;
    const age = (part.age += dt / part.life);
    if (age >= 1) continue;
    part.pos.addScaledVector(part.vel, dt);
    part.vel.multiplyScalar(Math.exp(-dt * 1.15));
    part.vel.y += dt * (part.spray ? -6.8 : 0.38);
    part.vel.x += dt * 0.68;
    if (part.pos.y < 0) {
      part.age = 1;
      continue;
    }
    temp.position.copy(part.pos);
    const scale = part.size * (0.45 + age * 4.8);
    temp.scale.set(scale * 1.28, scale, 1);
    temp.rotation.set(0, 0, part.spin + age * 0.85);
    temp.updateMatrix();
    smoke.mesh.setMatrixAt(count, temp.matrix);
    smoke.mesh.setColorAt(count, part.color);
    smoke.opacity.setX(count++, part.density * (1 - age) ** 1.8);
  }
  smoke.mesh.count = count;
  smoke.mesh.instanceMatrix.needsUpdate = smoke.opacity.needsUpdate = true;
  if (smoke.mesh.instanceColor) smoke.mesh.instanceColor.needsUpdate = true;
}
