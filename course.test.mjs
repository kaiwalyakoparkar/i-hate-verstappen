import {projectTrack} from "./src/projection.ts";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { Car, defaults, dt } from "./src/sim.ts";

// Each circuit is selected at module initialization. Start a clean module graph
// per hash, just as reloading the game does.
const id = process.argv[2];
if (!id) {
  const { courses } = await import("./src/courses.ts");
  assert.deepEqual(courses.map((c) => c.id).sort(), [
    "bahrain",
    "britain",
    "italy",
    "japan",
  ]);
  for (const { id } of courses)
    test(id, () => {
      const stdout = execFileSync(
        process.execPath,
        ["--experimental-strip-types", fileURLToPath(import.meta.url), id],
        { encoding: "utf8", timeout: 15000 },
      );
      console.log(stdout.trim());
    });
} else {
  globalThis.location = { hash: "#" + id };
  const { venue } = await import("./src/courses.ts");
  const { L, bends, mod, at, profile } = await import("./src/track.ts");
  assert.equal(venue.id, id);
  assert.ok(L > 3000);
  const path = Array.from({ length: L }, (_, i) => at(i));
  const project = p => projectTrack(p.x,p.z,0,0,1,240,300)
  for(let s=0;s<L;s+=10){
    const [x,y]=project(at(s)),[fx,fy]=project(at(s+1)),[rx,ry]=project(at(s,1))
    assert.ok((fx-x)*(ry-y)-(fy-y)*(rx-x)>0,"right shoulder must be on driver right")
  }
  const first = path[0];
  assert.ok(path.at(-1).distanceTo(first) < 1.04, "finish line gap");
  const incoming = first.clone().sub(path.at(-1)),
    outgoing = path[1].clone().sub(first);
  assert.ok(incoming.angleTo(outgoing) < 0.04, "finish line heading jump");
  const radius = 1 / Math.max(...bends.map(Math.abs));
  assert.ok(radius > 22, "wall exceeds minimum corner radius");
  for (let s = 0; s < L; s += 2) {
    for (const side of [-22, 22]) {
      const wall = at(s, side);
      for (const pt of path)
        if (pt.distanceToSquared(wall) < 21.99 ** 2)
          assert.fail("wall intersects track corridor near " + s + "m");
    }
  }
  const input = { gas: 1, brake: 0, turn: 0 };
  const manual = new Car();
  const dry = profile(false);
  for (let n = 0; n < 30 / dt && Math.abs(manual.d) <= 16; n++) {
    const i = Math.floor(mod(manual.s));
    manual.step(input, bends[i], dry[mod(i + 10)], defaults);
    assert.equal(manual.brake, 0);
    assert.equal(manual.wheel, 0);
  }
  assert.ok(Math.abs(manual.d) > 16, "throttle alone should reach gravel");
  console.log(
    id,
    L + "m",
    "min radius",
    radius.toFixed(1),
    "throttle-only runoff at",
    manual.s.toFixed(1),
  );
  for (const wet of [false, true]) {
    const car = new Car(),
      v = profile(wet);
    const options = {
      ...defaults,
      steer: true,
      braking: true,
      wet,
      tyre: wet ? "Rain" : "Soft",
    };
    let t = 0,
      max = 0;
    while (t < 200 && car.s < L) {
      const i = Math.floor(mod(car.s));
      car.step(input, bends[i], v[mod(i + 10)], options);
      max = Math.max(max, Math.abs(car.d));
      t += dt;
    }
    console.log(
      id,
      wet ? "wet" : "dry",
      t.toFixed(3) + "s",
      "max offset",
      max.toFixed(2),
    );
    assert.ok(
      car.s >= L && max < 8,
      id +
        " " +
        (wet ? "wet" : "dry") +
        " lap reached " +
        car.s +
        " m, max offset " +
        max,
    );
  }
}
