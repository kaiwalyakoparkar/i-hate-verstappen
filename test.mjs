import { Car, dt } from "./src/sim.ts";
import { L, bends, profile, mod } from "./src/track.ts";
import test from "node:test";
import assert from "node:assert/strict";
const opt = {
    auto: true,
    tc: true,
    abs: true,
    wing: 5,
    steer: true,
    braking: true,
  },
  u = { gas: 1, turn: 0, brake: 0 };
for (let wet of [false, true])
  test(wet ? "wet lap" : "dry lap", () => {
    let p = new Car(),
      v = profile(wet),
      max = 0,
      t = 0;
    while (p.s < L && t < 200) {
      let i = Math.floor(mod(p.s));
      p.step(u, bends[i], v[mod(i + 10)], {
        ...opt,
        wet,
        tyre: wet ? "Rain" : "Soft",
      });
      max = Math.max(max, Math.abs(p.d));
      t += dt;
    }
    console.log({ L, t, max });
    assert.ok(max < 8 && t < 200);
  });
test("straight and brakes", () => {
  let p = new Car();
  for (let i = 0; i < 20000; i++) p.step(u, 0, 100, opt);
  console.log(p.v * 3.6);
  assert.ok(p.v > 80 && p.v < 100);
  p.v = 300 / 3.6;
  p.s = 0;
  for (let i = 0; i < 5000 && p.v > 100 / 3.6; i++)
    p.step({ ...u, gas: 0, brake: 1 }, 0, 100, opt);
  console.log(p.s);
  assert.ok(p.s > 60 && p.s < 160 && p.v <= 100 / 3.6);
});
test("constant radius lateral acceleration", () => {
  let p = new Car();
  p.v = 45;
  for (let i = 0; i < 1000; i++) p.step({ ...u, gas: 0.22 }, 0.01, 100, opt);
  assert.ok(p.side / 9.81 > 1.6 && p.side / 9.81 < 3);
  assert.ok(Math.abs(p.d) < 2);
});
test("can rejoin from a standstill on grass", () => {
  const p = new Car();
  p.d = 10;
  for (let i = 0; i < 3500; i++) p.step(u, 0, 80, opt);
  assert.ok(p.v > 5 && Math.abs(p.d) < 8);
});
import { defaults } from "./src/sim.ts";
test("default throttle only reaches runoff without automatic braking", () => {
  const p = new Car();
  for (let i = 0; i < 10000; i++) {
    p.step(u, bends[Math.floor(mod(p.s))], 10, defaults);
    assert.equal(p.brake, 0);
    assert.equal(p.wheel, 0);
    if (Math.abs(p.d) > 16) {
      assert.ok(p.s > 290);
      return;
    }
  }
  assert.fail("never reached gravel");
});
test("steering responds to both directions and braking stops the car", () => {
  for (let turn of [-1, 1]) {
    const p = new Car();
    p.v = 35;
    for (let i = 0; i < 450; i++)
      p.step({ ...u, gas: 0, turn }, 0, 0, defaults);
    assert.ok(turn * p.d > 3);
    for (let i = 0; i < 3000; i++)
      p.step({ ...u, gas: 0, brake: 1 }, 0, 0, defaults);
    assert.equal(p.v, 0);
  }
});
test("reverse out of trouble, wall contact and reset", () => {
  const p = new Car();
  for (let i = 0; i < 700; i++)
    p.step({ ...u, gas: 0, reverse: true }, 0, 0, defaults);
  assert.ok(p.s < 0);
  p.reverse = false;
  p.d = 21.8;
  p.v = 35;
  p.yaw = 1;
  p.step(u, 0, 0, defaults);
  assert.ok(p.impact > 0.7 && p.yaw < 0 && p.v < 30 && p.damage);
  p.recover();
  assert.equal(p.d, 0);
  assert.equal(p.yaw, 0);
});
