import { Car, defaults, benchmark, dt } from "./src/sim.ts";
import assert from "node:assert/strict";
import test from "node:test";

test("garage benchmark is deterministic, bounded and independent of controls", () => {
  const settings = Object.freeze({ ...defaults });
  const a = benchmark(settings);
  assert.deepEqual(
    a,
    benchmark({ ...settings, auto: false, steer: true, braking: true }),
  );
  assert.ok(a.zero100 > 2 && a.zero100 < 4);
  assert.ok(a.topSpeed > 300 && a.topSpeed < 360);
  assert.ok(a.brake100 > 18 && a.brake100 < 35);
  assert.ok(a.cornerG > 2 && a.cornerG < 4);
  for (let wet of [true, false])
    for (let tyre of ["Soft", "Medium", "Hard", "Inter", "Rain"]) {
      for (let high of [true, false]) {
        const n = high ? 10 : 1;
        const run = benchmark({
          wet,
          tyre,
          wing: n,
          frontWing: n,
          pressure: high ? 28 : 21,
          bias: high ? 62 : 50,
          suspension: n,
          diff: n,
          tc: false,
          abs: false,
        });
        for (const metric of Object.values(run))
          assert.ok(metric > 0 && Number.isFinite(metric));
      }
    }
});
test("wing, tyre and drivetrain tradeoffs respond to tuning", () => {
  const base = benchmark();
  for (const key of ["wing", "frontWing"]) {
    const down = benchmark({ [key]: 10 });
    assert.ok(down.topSpeed < base.topSpeed && down.cornerG > base.cornerG);
  }
  const locked = benchmark({ diff: 10 });
  assert.ok(locked.zero100 < base.zero100 && locked.cornerG < base.cornerG);
  assert.ok(benchmark({ suspension: 10 }).cornerG > base.cornerG);
  assert.ok(benchmark({ pressure: 28 }).cornerG < base.cornerG);
  for (let bias of [50, 62])
    assert.ok(benchmark({ bias }).brake100 > base.brake100);
  assert.ok(
    benchmark({ tyre: "Medium" }).cornerG > benchmark({ tyre: "Hard" }).cornerG,
  );
  assert.ok(
    benchmark({ tyre: "Rain", wet: true }).cornerG >
      benchmark({ tyre: "Inter", wet: true }).cornerG,
  );
  assert.ok(
    benchmark({ tyre: "Inter", wet: true }).cornerG >
      benchmark({ tyre: "Soft", wet: true }).cornerG,
  );
});
test("front tyres and discs heat under braking and cool at rest", () => {
  const p = new Car();
  p.v = 75;
  const stop = { gas: 0, brake: 1, turn: 0 };
  for (let i = 0; i < 500; i++) p.step(stop, 0, 100, defaults);
  assert.ok(p.brakeTemp > 300 && p.longG < -1);
  assert.ok(p.tyreTemps[0] > p.tyreTemps[2]);
  const hot = p.brakeTemp;
  p.recover();
  assert.equal(p.longG, 0);
  for (let i = 0; i < 5 / dt; i++) p.step(stop, 0, 100, defaults);
  assert.ok(p.brakeTemp < hot);
  assert.equal(p.heat, p.tyreTemps.reduce((a, b) => a + b, 0) / 4);
});
test("outside tyres heat when turning and softer compounds wear faster", () => {
  function turn(tyre) {
    const p = new Car();
    p.v = 35;
    const options = { ...defaults, tyre };
    for (let i = 0; i < 350; i++)
      p.step({ turn: 1, gas: 0.35, brake: 0 }, 0, 100, options);
    assert.ok(
      p.tyreTemps[0] > p.tyreTemps[1] && p.tyreTemps[2] > p.tyreTemps[3],
    );
    return p.wear / p.s;
  }
  assert.ok(turn("Soft") > turn("Hard"));
});
test("steering response scales turn-in speed but not the centring return", () => {
  const wheelAfter = (steerRate, turn, ticks, from = 0) => {
    const car = new Car();
    car.v = 30;
    car.wheel = from;
    for (let i = 0; i < ticks; i++)
      car.step({ gas: 0, brake: 0, turn }, 0, 100, { ...defaults, steerRate });
    return car.wheel;
  };
  const tick = Math.round(0.1 / dt);
  assert.ok(wheelAfter(1.5, 1, tick) > wheelAfter(1, 1, tick));
  assert.ok(wheelAfter(0.6, 1, tick) < wheelAfter(1, 1, tick));
  assert.equal(wheelAfter(0.6, 0, tick, 1), wheelAfter(1.5, 0, tick, 1));
});
test("past the limit, throttle or brakes with lock step the rear out a little", () => {
  const drift = (input, v, opt = {}) => {
    const car = new Car();
    car.v = v;
    let peak = 0;
    for (let i = 0; i < 1 / dt; i++) {
      car.d = 0;
      car.step(input, 0, 100, { ...defaults, ...opt });
      peak = Math.max(peak, Math.abs(car.drift));
    }
    return peak;
  };
  const exit = { gas: 1, brake: 0, turn: 1 };
  // Coasting at full lock stays planted; power and trail-braking slides stay
  // a few degrees, stronger without traction control, never a spin.
  assert.ok(drift({ gas: 0, brake: 0, turn: 1 }, 30) < 0.01);
  assert.ok(drift(exit, 18) > 0.03 && drift(exit, 18) < 0.12);
  assert.ok(drift(exit, 18, { tc: false }) > drift(exit, 18));
  const snap = drift({ gas: 0, brake: 1, turn: 1 }, 36);
  assert.ok(snap > 0.08 && snap < 0.3);
});
