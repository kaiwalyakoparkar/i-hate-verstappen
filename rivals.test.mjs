import { L, bends, profile, mod } from "./src/track.ts";
import { dt, clamp, resolveContact } from "./src/sim.ts";
import { rivals, drive, seeded, moves, guards } from "./src/rivals.ts";
import test from "node:test";
import assert from "node:assert/strict";
const speeds = profile(false);
// A 19-car race against a kinematic stand-in for the player, as main.ts runs it.
function race(seed, pace, start, secs) {
  const bots = Array.from({ length: 19 }, (_, i) => ({ s: (i + 1) * 8, d: i % 2 ? 2.6 : -2.6, v: 0, lateralSpeed: 0, braking: false })),
    p = { s: start, d: 2.6, v: 0, lateralSpeed: 0 },
    f = rivals(19, seeded(seed), bends, speeds, 3 * L);
  let frames = 0, off = 0, max = 0;
  for (let t = 0; t < secs; t += dt) {
    p.v += clamp(speeds[Math.floor(mod(p.s))] * pace - p.v, -dt * 25, dt * 9);
    p.s += dt * p.v;
    bots.forEach((b, i) => drive(f, i, b, p, bots, 1));
    bots.forEach((b, j) => {
      resolveContact(p, b, L);
      for (let k = 0; k < j; k++) resolveContact(b, bots[k], L);
    });
    for (const b of bots) {
      assert.ok(Number.isFinite(b.s + b.d + b.v + b.yaw), "NaN");
      frames++;
      max = Math.max(max, Math.abs(b.d));
      off += Math.abs(b.d) > 9.4;
    }
  }
  const tally = {};
  for (const m of f.brains) for (const [k, n] of Object.entries(m.tally)) tally[k] = (tally[k] || 0) + n;
  return { bots, f, off: off / frames, max, tally };
}
test("a seed replays a race exactly; another seed races differently", () => {
  const a = race(7, 0.8, 300, 40), b = race(7, 0.8, 300, 40), c = race(8, 0.8, 300, 40);
  assert.deepEqual(a.bots, b.bots);
  assert.deepEqual(a.tally, b.tally);
  assert.notDeepEqual(a.f.brains.map((m) => m.name), c.f.brains.map((m) => m.name));
  assert.notDeepEqual(a.bots.map((x) => x.d), c.bots.map((x) => x.d));
  assert.equal(new Set(a.f.brains.map((m) => m.name)).size, 5);
});
test("bots race on the track and only leave it briefly in a mistake", () => {
  for (const seed of [1, 2]) {
    const r = race(seed, 0.97, 0, 150);
    console.log({ seed, off: r.off, max: r.max });
    assert.ok(r.max < 12, "beyond the gravel");
    assert.ok(r.off < 0.01, "too long off track");
  }
  assert.ok(Math.max(...rivals(1, seeded(1), bends, speeds).line.map(Math.abs)) < 8);
});
test("attacks and defences vary instead of repeating one move", () => {
  const tally = {};
  for (const [seed, pace, start] of [[1, 0.74, 400], [2, 0.74, 400], [3, 0.97, 0]])
    for (const [k, n] of Object.entries(race(seed, pace, start, 150).tally)) tally[k] = (tally[k] || 0) + n;
  console.log(tally);
  const used = moves.map((k) => tally[k] || 0), total = used.reduce((a, b) => a + b);
  assert.ok(used.filter(Boolean).length >= 3 && total > 40);
  assert.ok(Math.max(...used) / total < 0.6, "one attack dominates");
  assert.ok(guards.filter((k) => tally[k]).length >= 2);
  assert.ok(tally.mistake > 0);
});
test("solo pace stays within a few percent of the old fixed formula", () => {
  const lap = (step) => {
    let t = 0, t1 = 0, b = { s: 0, d: 0, v: 0, lateralSpeed: 0, braking: false };
    for (; b.s < 3 * L; t += dt) {
      step(b);
      if (!t1 && b.s >= L) t1 = t;
    }
    return (t - t1) / 2;
  };
  const ratios = [];
  for (const seed of [1, 2, 3])
    for (const i of [0, 6, 12, 18]) {
      const f = rivals(19, seeded(seed), bends, speeds);
      const old = lap((b) => {
        b.v += clamp(speeds[Math.floor(mod(b.s))] * (0.72 + 0.011 * i) - b.v, -dt * 25, dt * (8 + i * 0.21));
        b.s += dt * b.v;
      });
      ratios.push(lap((b) => drive(f, i, b, b, [b], 1)) / old);
    }
  const mean = ratios.reduce((a, b) => a + b) / ratios.length;
  console.log({ mean, min: Math.min(...ratios), max: Math.max(...ratios) });
  assert.ok(Math.abs(mean - 1) < 0.03 && ratios.every((r) => Math.abs(r - 1) < 0.05));
});
