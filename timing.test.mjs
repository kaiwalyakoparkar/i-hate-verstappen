import { test } from "node:test";
import assert from "node:assert/strict";
import { Timing, stamp } from "./src/timing.ts";
import { L } from "./src/track.ts";
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-7, a + " vs " + b);

test("timing rolls milliseconds into the following minute", () => {
  assert.equal(stamp(59.9996), "1:00.000");
  assert.equal(stamp(Infinity), "—");
});
test("invalid lap on a line crossing cannot replace a valid best", () => {
  const board = new Timing();
  board.sample(0, 0, [{ s: 8 }], true);
  board.sample(90, L, [{ s: L + 5 }], true);
  board.sample(170, 2 * L + 0.1, [{ s: 2 * L + 7 }], false);
  assert.equal(board.invalid.has(1), true);
  assert.equal(board.invalid.has(2), false);
  assert.ok(Number.isNaN(board.me.last));
  close(board.me.best, 90);
  assert.match(board.report(), /Invalid<\/td><td>1:30.000/);
  board.sample(254, 3 * L, [], true);
  close(board.me.last, 254 - board.me.splits[5]);
  close(board.me.best, board.me.last);
});
test("reversing across the line never invalidates the preceding lap", () => {
  const board = new Timing();
  board.sample(90, L + 1, [], true);
  board.sample(91, L - 2, [], false);
  board.sample(93, L + 2, [], false);
  assert.equal(board.me.completed, 1);
  assert.deepEqual([...board.invalid], [1]);
  assert.ok(Number.isFinite(board.me.best));
});
test("timing gaps interpolate without five metre quantisation or frozen stopped cars", () => {
  const b = new Timing();
  b.sample(0, 0, [{ s: 8 }], true);
  assert.equal(b.interval(b.rows[0]), "8 m");
  b.sample(1, 9, [{ s: 18 }], true);
  close(b.gap, 0.9);
  b.sample(4, 9, [{ s: 18 }], true);
  close(b.gap, 3.9);
  b.sample(5, 23, [{ s: 28 }], true);
  close(b.gap, 0.5);
  b.sample(6, 33, [{ s: 33 }], true);
  close(b.diff(b.all[1]), 0);
});
test("lapped drivers show lap counts instead of an incorrect radio gap", () => {
  const b = new Timing();
  b.sample(0, 0, [{ s: 8 }], true);
  b.sample(100, 10, [{ s: L + 15 }], true);
  assert.ok(Number.isNaN(b.gap));
  assert.equal(b.interval(b.all[1]), "1 lap");
  b.sample(200, 10, [{ s: 2 * L + 30 }], true);
  assert.equal(b.interval(b.all[1]), "2 laps");
});
test("finish order and gaps use the flag, not distance after the line", () => {
  const b = new Timing();
  b.sample(0, 0, [{ s: 8 }, { s: 16 }], true);
  b.sample(90, L, [{ s: L + 90 }, { s: L + 150 }], true);
  b.sample(180, 2 * L, [{ s: 2 * L + 100 }, { s: 2 * L + 250 }], true);
  b.sample(265, 3 * L - 155, [{ s: 3 * L - 78 }, { s: 3 * L }], true);
  b.sample(267, 3 * L - 70, [{ s: 3 * L }, { s: 3 * L }], true);
  b.sample(270, 3 * L + 0.01, [{ s: 3 * L }, { s: 3 * L }], true);
  assert.deepEqual(
    b.rows.map((r) => r.name),
    ["Varga", "Marin", "Morris"],
  );
  assert.equal(b.interval(b.rows[0]), "5.00s");
  assert.match(b.report(), /Gap to car ahead/);
});

import { botColors, teamStandings } from "./src/grid.ts";
test("all ten team totals follow current positions and car colors", () => {
  const board = new Timing();
  const cars = botColors.map((_, i) => ({ s: (i + 1) * 8 }));
  board.sample(0, 0, cars, true);
  assert.equal(botColors.length, 19);
  assert.deepEqual(
    board.all.slice(1).map((d) => d.team.color),
    botColors,
  );
  assert.equal(board.me.team.name, "McLaren");
  assert.match(board.tower(), /Morris/);
  assert.match(board.tower(), /border-left:4px solid #ff7603/);
  const standings = teamStandings(board.rows);
  assert.equal(standings.length, 10);
  assert.ok(standings.every((r) => r.drivers.length === 2));
  assert.equal(
    standings.reduce((t, r) => t + r.points, 0),
    101,
  );
  assert.equal(standings.find((r) => r.team === board.me.team).points, 12);
  board.sample(3, 200, cars, true);
  const lead = teamStandings(board.rows)[0];
  assert.equal(lead.team, board.me.team);
  assert.equal(lead.points, 35);
  assert.match(board.report(), /Team standings/);
});
test("one and five lap grids classify on their selected final lap", () => {
  for (const laps of [1, 5]) {
    const b = new Timing(laps);
    b.sample(0, 0, [{ s: 8 }], true);
    for (let j = 1; j <= laps; j++)
      b.sample(90 * j, L * j, [{ s: L * j + 20 }], true);
    assert.equal(b.rows[0].name, "Marin");
    assert.equal(b.me.completed, laps);
    assert.match(b.report(), /Race points/);
  }
});
