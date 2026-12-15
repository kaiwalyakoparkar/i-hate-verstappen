import { test } from "node:test";
import assert from "node:assert/strict";
import { lights, armLights } from "./src/start.ts";
test("both starts show the grid, 3,2,1, GO and clear for driving", () => {
  const launch = { classList: { toggle() {} } },
    lamps = {};
  globalThis.document = {
    getElementById: (id) => (id === "launch" ? launch : lamps),
  };
  for (let i = 0; i < 2; i++) {
    armLights(false);
    for (let [t, word, red] of [
      [-6, "ON THE GRID", 0],
      [-3.2, "ON THE GRID", 0],
      [-3, "3", 1],
      [-1.97, "2", 3],
      [-0.98, "1", 5],
      [0.01, "GO", 0],
      [0.9, "", 0],
    ]) {
      lights(t, false);
      assert.equal(launch.textContent, word);
      assert.equal((lamps.innerHTML.match(/"lit"/g) || []).length, red);
    }
  }
  delete globalThis.document;
});
