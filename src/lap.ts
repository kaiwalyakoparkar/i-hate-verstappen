import { Car, dt } from "./sim.ts";
import { L, bends, mod, profile } from "./track.ts";

// A flying lap driven by the steering and braking assists, so the garage can
// compare setups on the real track model instead of four straight-line tests.
export const STEP = 10;
export type Lap = {
  time: number;
  v: number[];
  t: number[];
  tyres: number[][];
  brakes: number[];
  wear: number;
  throttle: number;
  braking: number;
};
const cache = new Map<string, Lap>();
export function lap(opt: any, wet: boolean): Lap {
  const key = JSON.stringify([opt.frontWing, opt.wing, opt.pressure, opt.suspension, opt.bias, opt.diff, opt.tyre, wet, L]);
  const hit = cache.get(key);
  if (hit) return hit;
  const speeds = profile(wet),
    car = new Car(),
    o = { ...opt, wet, steer: true, braking: true, abs: true, tc: true, auto: true },
    input = { gas: 1, brake: 0, turn: 0 },
    n = Math.ceil(L / STEP),
    out: Lap = { time: 0, v: [], t: [], tyres: [[], [], [], []], brakes: [], wear: 0, throttle: 0, braking: 0 };
  let time = 0,
    start = 0,
    wear = 0,
    steps = 0,
    full = 0,
    stopping = 0;
  // One warm-up lap brings tyres and brakes to temperature; record the second.
  for (let guard = 0; car.s < 2 * L && guard < 4e5; guard++) {
    car.step(input, bends[mod(Math.floor(car.s))], speeds[mod(Math.floor(car.s) + 10)], o);
    time += dt;
    if (car.s < L) continue;
    if (!start) {
      start = time;
      wear = car.wear;
    }
    steps++;
    if (car.brake > 0.1) stopping++;
    else if (car.gas > 0.98) full++;
    const i = Math.floor((car.s - L) / STEP);
    if (i < n && out.v.length <= i) {
      out.v.push(car.v * 3.6);
      out.t.push(time - start);
      car.tyreTemps.forEach((x, j) => out.tyres[j].push(x));
      out.brakes.push(car.brakeTemp);
    }
  }
  out.time = time - start;
  out.wear = car.wear - wear;
  out.throttle = full / steps;
  out.braking = stopping / steps;
  if (cache.size > 40) cache.clear();
  cache.set(key, out);
  return out;
}

// Corners are the slow points of the speed profile, numbered from the line.
export type Corner = { n: number; s: number; kmh: number; zone: "Low" | "Medium" | "High" };
export function corners(wet = false): Corner[] {
  const speeds = profile(wet),
    top = Math.max(...speeds),
    found: Corner[] = [];
  for (let s = 0; s < L; s++) {
    const v = speeds[s];
    if (v > top * 0.93) continue;
    let low = true;
    for (let k = -60; k <= 60 && low; k++) if (speeds[mod(s + k)] < v) low = false;
    if (!low || (found.length && s - found[found.length - 1].s < 120)) continue;
    const kmh = v * 3.6;
    found.push({ n: found.length + 1, s, kmh, zone: kmh < 130 ? "Low" : kmh < 210 ? "Medium" : "High" });
  }
  return found;
}
