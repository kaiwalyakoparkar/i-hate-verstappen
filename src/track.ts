import { venue } from "./courses.ts";
import * as T from "three";
const V = T.Vector3,
  curve = new T.CatmullRomCurve3(
    venue.points.map(([x, z]) => new V(x, 0, z)),
    true,
  );
curve.arcLengthDivisions = 5000;
export const L = Math.round(curve.getLength()),
  mod = (s: number) => ((s % L) + L) % L;
const pts = curve.getSpacedPoints(L),
  angles = pts.map((p, i) => {
    let a = pts[mod(i + 2)].clone().sub(pts[mod(i - 2)]);
    return Math.atan2(a.x, a.z);
  });
const diff = (x: number) => Math.atan2(Math.sin(x), Math.cos(x));
export const bends = angles.map(
  (a, i) => diff(angles[mod(i - 6)] - angles[mod(i + 6)]) / 12,
);
export function profile(wet: boolean) {
  let speed = bends
    .slice(0, L)
    .map((k) =>
      Math.min(94, Math.sqrt((wet ? 9 : 19) / Math.max(0.0001, Math.abs(k)))),
    );
  for (let i = L * 2 - 1; i >= 0; i--)
    speed[i % L] = Math.min(
      speed[i % L],
      Math.sqrt(speed[(i + 1) % L] ** 2 + (wet ? 17 : 32)),
    );
  const margin =
    venue.id === "italy"
      ? wet
        ? 0.95
        : 0.9
      : venue.id === "japan" && wet
        ? 0.95
        : 1;
  return speed.map((v) => v * margin);
}
export function at(s: number, d = 0, y = 0) {
  s = mod(s);
  let i = Math.floor(s),
    a = angles[i];
  return pts[i]
    .clone()
    .lerp(pts[i + 1], s - i)
    .add(new V(-Math.cos(a) * d, y, Math.sin(a) * d));
}
export function pose(g: T.Object3D, s: number, d: number, yaw = 0) {
  let i = Math.floor(mod(s));
  g.position.copy(at(s, d));
  g.rotation.y =
    angles[i] + diff(angles[i + 1] - angles[i]) * (s - Math.floor(s)) - yaw;
}
