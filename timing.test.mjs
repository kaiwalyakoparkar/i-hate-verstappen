import { test } from "node:test";
import assert from "node:assert/strict";
import { Timing, stamp } from "./src/timing.ts";
import { L } from "./src/track.ts";
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-7, a + " vs " + b);

test("timing rolls milliseconds into the following minute", () => {
  assert.equal(stamp(59.9996), "1:00.000");
  assert.equal(stamp(Infinity), "—");
});
test("track limits warn twice, then each excursion adds three seconds to its lap", () => {
  const board = new Timing();
  board.sample(0, 0, [{ s: 8 }]);
  assert.equal(board.limits(), "TRACK LIMITS · WARNING 1/2");
  assert.equal(board.limits(), "TRACK LIMITS · WARNING 2/2");
  board.sample(90, L, [{ s: L + 5 }]);
  close(board.me.last, 90);
  assert.equal(board.limits(), "+3s PENALTY");
  board.sample(170, 2 * L, [{ s: 2 * L + 7 }]);
  close(board.me.last, 83);
  close(board.me.best, 83);
  assert.equal(board.me.penalty, 3);
  assert.match(board.report(), /1:23.000 \(\+3s\)/);
  assert.match(board.report(), /Morris · PEN \+3s/);
  assert.match(board.tower(), /PEN \+3s/);
  assert.doesNotMatch(board.report(), /Invalid/);
});
test("a penalty on the step that crosses the line belongs to the lap it ends", () => {
  const board = new Timing();
  board.limits();
  board.limits();
  board.sample(80, L - 1, []);
  board.limits();
  board.sample(81, L + 1, []);
  close(board.me.last, 83.5);
  board.sample(82, L - 2, []);
  board.limits();
  board.sample(84, L + 2, []);
  assert.equal(board.me.completed, 1);
  assert.deepEqual(board.me.pens, [3, 3]);
  close(board.me.last, 83.5);
});
test("a penalised finisher drops behind cars that trail by less than the penalty", () => {
  const b = new Timing(1);
  b.sample(0, 0, [{ s: 8 }, { s: 16 }]);
  for (let k = 0; k < 3; k++) b.limits();
  b.sample(85, L - 50, [{ s: L - 80 }, { s: L - 140 }]);
  b.sample(88, L - 20, [{ s: L - 40 }, { s: L - 90 }]);
  b.sample(90, L, [{ s: L - 20 }, { s: L - 50 }]);
  assert.deepEqual(b.rows.map((r) => r.name), ["Marin", "Morris", "Varga"]);
  assert.equal(b.interval(b.rows[0]), "1.00s");
  assert.equal(b.interval(b.rows[2]), "2.00s");
  // The same rule settles a versus duel when the rival car is penalised.
  const duel = new Timing(1);
  duel.sample(0, 0, [{ s: 0 }]);
  for (let k = 0; k < 3; k++) duel.limits(duel.all[1]);
  duel.sample(88, L - 20, [{ s: L - 10 }]);
  duel.sample(90, L - 5, [{ s: L }]);
  assert.deepEqual(duel.rows.map((r) => r.name), ["Morris", "Marin"]);
});
test("timing gaps interpolate without five metre quantisation or frozen stopped cars", () => {
  const b = new Timing();
  b.sample(0, 0, [{ s: 8 }]);
  assert.equal(b.interval(b.rows[0]), "8 m");
  b.sample(1, 9, [{ s: 18 }]);
  close(b.gap, 0.9);
  b.sample(4, 9, [{ s: 18 }]);
  close(b.gap, 3.9);
  b.sample(5, 23, [{ s: 28 }]);
  close(b.gap, 0.5);
  b.sample(6, 33, [{ s: 33 }]);
  close(b.diff(b.all[1]), 0);
});
test("lapped drivers show lap counts instead of an incorrect radio gap", () => {
  const b = new Timing();
  b.sample(0, 0, [{ s: 8 }]);
  b.sample(100, 10, [{ s: L + 15 }]);
  assert.ok(Number.isNaN(b.gap));
  assert.equal(b.interval(b.all[1]), "1 lap");
  b.sample(200, 10, [{ s: 2 * L + 30 }]);
  assert.equal(b.interval(b.all[1]), "2 laps");
});
test("finish order and gaps use the flag, not distance after the line", () => {
  const b = new Timing();
  b.sample(0, 0, [{ s: 8 }, { s: 16 }]);
  b.sample(90, L, [{ s: L + 90 }, { s: L + 150 }]);
  b.sample(180, 2 * L, [{ s: 2 * L + 100 }, { s: 2 * L + 250 }]);
  b.sample(265, 3 * L - 155, [{ s: 3 * L - 78 }, { s: 3 * L }]);
  b.sample(267, 3 * L - 70, [{ s: 3 * L }, { s: 3 * L }]);
  b.sample(270, 3 * L + 0.01, [{ s: 3 * L }, { s: 3 * L }]);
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
  board.sample(0, 0, cars);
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
  board.sample(3, 200, cars);
  const lead = teamStandings(board.rows)[0];
  assert.equal(lead.team, board.me.team);
  assert.equal(lead.points, 35);
  assert.match(board.report(), /Team standings/);
});
test("one and five lap grids classify on their selected final lap", () => {
  for (const laps of [1, 5]) {
    const b = new Timing(laps);
    b.sample(0, 0, [{ s: 8 }]);
    for (let j = 1; j <= laps; j++)
      b.sample(90 * j, L * j, [{ s: L * j + 20 }]);
    assert.equal(b.rows[0].name, "Marin");
    assert.equal(b.me.completed, laps);
    assert.match(b.report(), /Race points/);
  }
});
