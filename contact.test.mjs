import { Car, resolveContact, raceGap } from "./src/sim.ts";
import test from "node:test";
import assert from "node:assert/strict";
const car = (s, d, v, yaw = 0) => Object.assign(new Car(), { s, d, v, yaw });
test("rear contact transfers speed and damages only the chasing nose", () => {
  const a = car(0, 0, 73),
    b = car(4.9, 0, 48);
  assert.equal(resolveContact(a, b, 5000), true);
  assert.ok(a.v < 73 && b.v > 48 && b.v > a.v);
  assert.ok(Math.abs(a.v + b.v - 121) < 1e-6);
  assert.ok(a.damage > 0 && !b.damage && b.impact > 0);
  assert.equal(resolveContact(a, b, 5000), false);
});
test("side contact separates both split-screen players, conserving forward speed", () => {
  const a = car(0, 0, 44, 0.1),
    b = car(0, 1.85, 44);
  assert.ok(resolveContact(a, b, 5000));
  assert.ok(a.d < 0 && b.d > 1.85);
  assert.ok(a.impact > 0 && b.impact > 0 && a.yaw < 0.1 && b.yaw > 0);
  assert.ok(
    Math.abs(
      Math.cos(a.yaw) * a.v + Math.cos(b.yaw) * b.v - 44 * (1 + Math.cos(0.1)),
    ) < 1e-6,
  );
});
test("lapped AI crosses the seam with correct physical spacing and unwrapped timing", () => {
  const a = { s: 4998, d: 0.5, v: 70 },
    b = car(10002.9, 0.5, 35);
  assert.ok(resolveContact(a, b, 5000));
  assert.ok(a.s < 4998 && b.s > 10002.9 && a.v < b.v && b.impact > 0);
  assert.ok(raceGap(b.s - a.s, 5000) >= 4.96);
});
test("separating cars avoid a second impulse, and a spun car blocks sideways", () => {
  const a = car(20, 0, 40),
    b = car(24.6, 0, 55);
  assert.ok(resolveContact(a, b, 5000));
  assert.equal(a.impact + b.impact, 0);
  const c = car(0, 0, 20),
    d = car(0, 2.7, 15);
  assert.equal(resolveContact(c, d, 5000), false);
  d.yaw = Math.PI / 2;
  assert.ok(resolveContact(c, d, 5000));
});
