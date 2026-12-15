import test from "node:test";
import assert from "node:assert/strict";
import { Car } from "./src/sim.ts";
import { Clash } from "./src/clash.ts";

const driver = (s, d, v, yaw = 0) => Object.assign(new Car(), { s, d, v, yaw });
const pose = (s, d, v, y = 0, k = 1000) =>
  Object.freeze({ s, d, v, y, k, dd: v * Math.sin(y) });
const hit = (local, remote, time = 1000, pair = new Clash()) =>
  pair.touch(local, remote, time, 5000, 15000);

test("two devices predict the same rear impact from 80 ms old packets", () => {
  const chaser = driver(100, 0, 70),
    leader = driver(104.9, 0, 50);
  assert.ok(hit(chaser, pose(100.9, 0, 50), 1080));
  assert.ok(hit(leader, pose(94.4, 0, 70), 1080));
  assert.ok(chaser.damage && !leader.damage);
  assert.ok(leader.impact && chaser.impact);
  assert.ok(chaser.v < leader.v);
  assert.ok(Math.abs(chaser.v + leader.v - 120) < 1e-6);
  assert.ok(leader.s - chaser.s >= 4.96);
});

test("a delayed packet cannot repeat a rear impact", () => {
  const pair = new Clash(),
    a = driver(100, 0, 70);
  hit(a, pose(104.9, 0, 50), 1000, pair);
  const speed = a.v;
  for (let now = 1002; now <= 1220; now += 2) {
    a.s += a.v * 0.002;
    hit(a, pose(104.9, 0, 50), now, pair);
  }
  assert.equal(a.v, speed);
});

test("wheel contact pushes both drivers apart and away from the other lane", () => {
  const a = driver(0, 0, 40, 0.12),
    b = driver(0, 1.9, 40);
  assert.ok(hit(a, pose(0, 1.9, 40)));
  assert.ok(hit(b, pose(0, 0, 40, 0.12)));
  assert.ok(a.d < 0 && b.d > 1.9);
  assert.ok(a.yaw < 0.12 && b.yaw > 0);
  assert.ok(a.impact && b.impact);
});

test("stale, future, finished and non-overlapping rivals cannot hit you", () => {
  const a = driver(0, 0, 40);
  for (const p of [
    pose(4, 0, 0, 0, 779),
    pose(4, 0, 0, 0, 1300),
    pose(15000, 0, 0),
    pose(0, 2.4, 0),
  ])
    assert.equal(hit(a, p), false);
  assert.equal(a.v, 40);
  assert.equal(a.impact, 0);
});

test("reverse and rotated opponents block across the lap seam", () => {
  const a = driver(4998, 0, 35);
  assert.ok(hit(a, pose(3.9, 0, -10), 1100));
  assert.ok(a.v < 15 && a.damage);
  assert.ok(hit(driver(0, 0, 20), pose(0, 2.7, 0, Math.PI / 2)));
});
