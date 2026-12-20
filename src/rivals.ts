// AI racecraft: per-race personalities, a racing line, and varied attacks,
// defences, pace phases and mistakes. Pure (no three.js, no DOM) and driven
// by an injected RNG, so a seed replays a race exactly (see rivals.test.mjs).
import { clamp, dt, raceGap } from "./sim.ts";

export type Rng = () => number;
// mulberry32
export const seeded =
  (a: number): Rng =>
  () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
type Body = { s: number; d: number; v: number };
type Bot = Body & { lateralSpeed: number; braking: boolean; yaw?: number };
export const moves = ["slip", "feint", "dive", "switchback"] as const;
export const guards = ["cover", "hold", "block"] as const;
type Move = (typeof moves)[number];
type Guard = (typeof guards)[number];
// corner: corner-speed factor. late: metres later on the brakes. attack and
// defend: chance to engage. moves / guards: pattern weights, in the order
// above. slip: mistake chance per braking zone. wander: line variance (m).
export const styles = {
  "late-braker": { corner: 0.985, late: 7, attack: 0.85, defend: 0.5, moves: [0.6, 0.7, 2.2, 0.8], guards: [1, 0.8, 0.8], slip: 0.015, wander: 0.5 },
  defender: { corner: 0.997, late: 2, attack: 0.4, defend: 1, moves: [1, 0.8, 1, 1.3], guards: [1.6, 0.5, 1.3], slip: 0.008, wander: 0.4 },
  smooth: { corner: 1.008, late: 0, attack: 0.5, defend: 0.45, moves: [1.4, 0.5, 0.8, 1.4], guards: [0.6, 2, 0.4], slip: 0.003, wander: 0.15 },
  slipstreamer: { corner: 0.99, late: 3, attack: 0.75, defend: 0.6, moves: [2.2, 1.3, 0.6, 0.7], guards: [1, 1, 1], slip: 0.008, wander: 0.4 },
  wild: { corner: 0.99, late: 6, attack: 0.9, defend: 0.8, moves: [1, 1.8, 1.3, 1], guards: [0.7, 0.5, 1.8], slip: 0.03, wander: 1 },
};
type Style = (typeof styles)[keyof typeof styles];
// Lateral response: metres per second of sideways speed per metre off the aim.
const STEER_GAIN = 1.6;
type Brain = {
  name: string;
  style: Style;
  width: number;
  bias: number;
  wob: number;
  phase: number;
  lap: number;
  move?: { kind: Move; foe: Body; side: number; t: number; at: number };
  last?: Move;
  cool: number;
  guard?: { kind: Guard; t: number; wait: number; d?: number };
  lastGuard?: Guard;
  guardCool: number;
  wide: number;
  wideD: number;
  zone: boolean;
  tally: Record<string, number>;
};
export type Field = ReturnType<typeof rivals>;
const pick = (w: number[], r: number) => {
  let x = r * w.reduce((a, b) => a + b, 0);
  return x > 0 ? w.findIndex((v) => (x -= v) < 0) : -1;
};
export function rivals(
  n: number,
  rng: Rng,
  bends: ArrayLike<number>,
  speeds: number[],
  end = Infinity,
) {
  const L = speeds.length,
    top = Math.max(...speeds),
    line = new Float32Array(L),
    brake = new Float32Array(L), // metres to the next braking zone
    apex = new Float32Array(L), // metres to the next corner's slowest point
    side = new Int8Array(L); // that corner's inside (sign of d)
  for (let s = 2 * L - 1; s >= 0; s--) {
    const a = s % L,
      b = (s + 1) % L,
      slowest = speeds[b] > speeds[a] && speeds[a] <= speeds[(a + L - 1) % L];
    brake[a] = speeds[b] < speeds[a] - 1e-3 ? 0 : brake[b] + 1;
    apex[a] = slowest ? 0 : apex[b] + 1;
    side[a] = slowest ? Math.sign(bends[a]) : side[b];
  }
  // Racing line: outside at turn-in, inside at the apex (the slowest point),
  // outside on exit, eased between. Slow corners use the full width.
  const all = [...apex.keys()].filter((s) => !apex[s]),
    // One apex per corner: drop a slowest point if a slower one on the same side is within 60 m.
    apexes = all.filter(
      (a) => !all.some((b) => b !== a && side[b] === side[a] && Math.abs(raceGap(a - b, L)) < 60 && (speeds[b] < speeds[a] || (speeds[b] === speeds[a] && b < a))),
    ),
    keys: number[][] = [];
  apexes.forEach((a, k) => {
    const gap = (j: number) => ((j + L) % L) || L,
      w = side[a] * 7.8 * clamp((top - speeds[a]) / (top * 0.5), 0.3, 1);
    keys.push(
      [a - Math.min(90, 0.45 * gap(a - apexes[(k || apexes.length) - 1])), -w],
      [a, w],
      [a + Math.min(90, 0.45 * gap(apexes[(k + 1) % apexes.length] - a)), -w],
    );
  });
  if (keys.length) keys.push([keys[0][0] + L, keys[0][1]]);
  for (let k = 1; k < keys.length; k++) {
    const [s0, d0] = keys[k - 1],
      [s1, d1] = keys[k];
    for (let x = Math.ceil(s0); x < s1; x++)
      line[((x % L) + L) % L] = d0 + ((d1 - d0) * (1 - Math.cos((Math.PI * (x - s0)) / (s1 - s0)))) / 2;
  }
  // Blur so chicanes get straight-lined and no crossing is too sudden.
  for (let pass = 0; pass < 2; pass++) {
    const c = line.slice();
    for (let s = 0; s < L; s++) {
      let r = 0;
      for (let j = -20; j <= 20; j++) r += c[(s + j + L) % L];
      line[s] = r / 41;
    }
  }
  // Deal personalities like cards so each race has a balanced, shuffled mix.
  const names = Object.keys(styles) as (keyof typeof styles)[],
    deck = Array.from({ length: n }, (_, i) => names[i % names.length]);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  const brains: Brain[] = deck.map((name) => ({
    name,
    style: styles[name],
    width: 0.85 + rng() * 0.2,
    bias: (rng() - 0.5) * 1.2,
    wob: rng() * 99,
    phase: 1,
    lap: -1,
    cool: 1 + rng() * 3,
    guardCool: 0,
    wide: 0,
    wideD: 0,
    zone: false,
    tally: {},
  }));
  return { L, top, line, brake, apex, side, speeds, end, rng, brains };
}
// One frame for bot i: choose where to be (dest) and how fast (target),
// then move it kinematically. me is the player; field holds every bot.
export function drive(f: Field, i: number, b: Bot, me: Body, field: Body[], pace: number) {
  const m = f.brains[i],
    st = m.style,
    { L, speeds, rng } = f,
    at = (x: number) => ((Math.floor(x) % L) + L) % L,
    s = at(b.s),
    ahead = f.brake[s],
    count = (k: string) => (m.tally[k] = (m.tally[k] || 0) + 1);
  const lap = Math.floor(b.s / L);
  if (lap !== m.lap) {
    m.lap = lap;
    m.phase = 1 + (rng() * 2 - 1) * 0.015; // push or manage this lap
  }
  // Nearest car ahead in our path, and room left by cars alongside.
  let foe: Body | undefined,
    gap = 99,
    lo = -7.8,
    hi = 7.8;
  for (let j = -1; j < field.length; j++) {
    const c = j < 0 ? me : field[j];
    if (c === b || c.s >= f.end) continue;
    const g = raceGap(c.s - b.s, L),
      dd = c.d - b.d;
    if (g > 0 && g < gap && Math.abs(dd) < 3.4) (gap = g), (foe = c);
    if (Math.abs(g) < 6 && Math.abs(dd) > 1)
      dd > 0 ? (hi = Math.min(hi, c.d - 2.3)) : (lo = Math.max(lo, c.d + 2.3));
  }
  let dest = clamp(f.line[s] * m.width + m.bias + Math.sin(b.s * 0.011 + m.wob) * st.wander, -7.6, 7.6),
    late = st.late,
    boost = 1;
  m.cool -= dt;
  m.guardCool -= dt;
  // Attack: one pattern per attempt, weighted by personality, never the
  // same one twice running, with a cooldown before the next attempt.
  const mv = m.move;
  if (mv) {
    mv.t += dt;
    const g = raceGap(mv.foe.s - b.s, L),
      out = clamp(mv.foe.d + mv.side * 3.4, -7.8, 7.8);
    if (g < -7 || g > 20 + b.v * 0.5 || mv.t > 8 || mv.foe.s >= f.end || m.wide > 0) {
      m.last = mv.kind;
      m.move = undefined;
      m.cool = 3 + rng() * 5;
    } else if (mv.kind === "slip") {
      // Tuck into the tow, pull out late and slingshot past.
      dest = g > mv.at && mv.t < 4 ? mv.foe.d : out;
      boost = 1.04;
    } else if (mv.kind === "feint") {
      // Show one side, then go the other way.
      dest = mv.t < mv.at ? mv.foe.d - mv.side * 2.4 : out;
      boost = mv.t < mv.at ? 1.01 : 1.035;
    } else if (mv.kind === "dive") {
      // Brake late and dive up the inside of the next corner.
      dest = mv.side * 6.8;
      late += 14;
      boost = 1.02;
      if (b.s > mv.at + 30) mv.t = 9;
    } else {
      // Switchback: wide on entry, cut back underneath on the exit.
      const entry = b.s < mv.at;
      dest = mv.side * (entry ? -5.5 : 5);
      boost = entry ? 0.995 : 1.04;
      if (b.s > mv.at + 90) mv.t = 9;
    }
  } else if (foe && gap < 8 + b.v * 0.3 && m.cool <= 0 && m.wide <= 0) {
    // Tow and dummy need a straight; dive and switchback a corner before its apex.
    const fits = [ahead > 70, ahead > 40, f.apex[s] < 160 && f.apex[s] > 30, f.apex[s] < 120 && f.apex[s] > 30],
      w = moves.map((k, j) => st.moves[j] * (k === m.last ? 0.25 : 1) * +fits[j]),
      j = w.some(Boolean) ? (rng() < st.attack ? pick(w, rng()) : -2) : -1;
    if (j < 0) m.cool = j < -1 ? 1 + rng() * 2 : 0.4;
    else {
      const kind = moves[j];
      let side = j < 2 ? Math.sign(rng() - 0.5 - foe.d / 14) || 1 : f.side[s] || 1;
      if (j < 2 && Math.abs(foe.d + side * 3.4) > 7.8) side = -side;
      m.move = {
        kind,
        foe,
        side,
        t: 0,
        at: kind === "slip" ? 6 + rng() * 6 : kind === "feint" ? 0.35 + rng() * 0.5 : b.s + f.apex[s],
      };
      count(kind);
    }
  }
  // Defend against the player close behind: cover the inside, hold the
  // line, or make one move to block. React after a short random delay.
  const behind = raceGap(b.s - me.s, L),
    gd = m.guard;
  if (gd) {
    gd.t += dt;
    if (behind < -3 || behind > 30 || gd.t > 9 || me.s >= f.end || m.move) {
      m.lastGuard = gd.kind;
      m.guard = undefined;
      m.guardCool = 2 + rng() * 4;
    } else if (gd.t > gd.wait) {
      if (gd.kind === "cover" && ahead < 200) dest = f.side[s] * 5.6;
      if (gd.kind === "block" && ahead > 70) dest = gd.d ??= clamp(me.d, -6.5, 6.5);
    }
  } else if (behind > 0 && behind < 18 && m.guardCool <= 0 && !m.move && me.s < f.end) {
    const j = rng() < st.defend ? pick(guards.map((k, j) => st.guards[j] * (k === m.lastGuard ? 0.35 : 1)), rng()) : -1;
    if (j < 0) m.guardCool = 2 + rng() * 2;
    else {
      m.guard = { kind: guards[j], t: 0, wait: 0.15 + rng() * 0.45 };
      count(guards[j]);
    }
  }
  // Rare mistake on the brakes: lock up, run wide off the track, lose speed.
  const zone = ahead === 0;
  if (zone && !m.zone && rng() < st.slip) {
    m.wide = 1 + rng();
    m.wideD = -(f.side[s] || 1) * (10 + rng() * 1.6);
    count("mistake");
  }
  m.zone = zone;
  if (m.wide > 0) {
    m.wide -= dt;
    dest = m.wideD;
    boost *= 0.8;
  } else dest = clamp(lo > hi ? (lo + hi) / 2 : clamp(dest, lo, hi), -7.8, 7.8);
  const ref = zone ? speeds[at(b.s - late)] : speeds[s];
  let target = ref * (0.72 + 0.011 * i) * pace * m.phase * boost * (ref < f.top * 0.75 ? st.corner : 1);
  // Don't drive into the car ahead while still in its wheel tracks.
  if (foe && gap < 7 && Math.abs(foe.d - b.d) < 2.2) target = Math.min(target, foe.v * 0.98);
  // Steer in proportion to the error, so a car eases onto its line instead of
  // chattering across it, and can't slide sideways from a standstill.
  const rate = Math.min(3 + b.v * 0.08, b.v * 0.3),
    want = clamp((dest - b.d) * STEER_GAIN, -rate, rate);
  b.lateralSpeed = want + (b.lateralSpeed - want) * 0.99;
  b.d = clamp(b.d + dt * b.lateralSpeed, -21.84, 21.84);
  const yaw = Math.atan2(b.lateralSpeed, Math.max(b.v, 20));
  b.yaw = (b.yaw ?? 0) + (yaw - (b.yaw ?? 0)) * Math.min(1, dt * 10);
  b.braking = target < b.v - 1;
  b.v += clamp(target - b.v, -dt * 25, dt * (8 + i * 0.21));
  b.s += dt * b.v;
}
