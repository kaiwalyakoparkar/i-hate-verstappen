import { test } from "node:test";
import assert from "node:assert/strict";
import { Room, GRACE_MS, START_DELAY_MS, cleanName } from "./server/room.ts";

const seat = (room, key, extra = {}) =>
  room.hello({ t: "hello", v: 1, key: key.padEnd(8, "x"), ...extra });

test("create, join, unique teams and host-only start", () => {
  const room = new Room();
  assert.equal(seat(room, "a", { mode: "join" }), "notfound");
  const host = seat(room, "a", {
    mode: "create",
    name: "Kai",
    team: "falco",
    config: { circuit: "japan", laps: 5, wet: true, time: "Night" },
  });
  assert.equal(room.host, host.id);
  assert.deepEqual(room.config, { circuit: "japan", time: "Night", wet: true, laps: 5 });
  assert.equal(seat(room, "b", { mode: "create" }), "taken");
  const guest = seat(room, "b", { mode: "join", name: "Ana", team: "falco" });
  assert.notEqual(guest.team, "falco", "taken team is not handed out twice");
  assert.deepEqual(room.message(guest.id, { t: "start" }, 0), []);
  const [out] = room.message(host.id, { t: "start" }, 1000);
  assert.equal(out.data.status, "race");
  assert.equal(out.data.go, 1000 + START_DELAY_MS);
  assert.ok(out.data.players.every((p) => p.racing && !("key" in p)));
});

test("poses relay only sanitised numbers, finish is recorded once", () => {
  const room = new Room();
  const a = seat(room, "a", { mode: "create" });
  const b = seat(room, "b", { mode: "join" });
  assert.deepEqual(room.message(a.id, { t: "p", s: 1, d: 0, v: 1, y: 0, k: 5 }, 0), []);
  room.message(a.id, { t: "start" }, 0);
  const [pose] = room.message(a.id, { t: "p", s: 10, d: 1, v: 50, y: 0.1, b: true, k: 5, evil: "<x>" }, 0);
  assert.deepEqual(pose, { to: "others", data: { t: "p", id: a.id, s: 10, d: 1, v: 50, y: 0.1, b: 1, k: 5 } });
  assert.deepEqual(room.message(a.id, { t: "p", s: NaN, d: 0, v: 0, y: 0, k: 1 }, 0), []);
  room.message(b.id, { t: "fin", time: 81.5 }, 0);
  room.message(b.id, { t: "fin", time: 70 }, 0);
  assert.equal(room.players.find((p) => p.id === b.id).finish, 81.5);
  room.message(a.id, { t: "lobby" }, 0);
  assert.equal(room.status, "lobby");
  assert.ok(room.players.every((p) => !p.racing && p.finish === null));
});

test("dropped players keep their seat during grace, then the host passes on", () => {
  const room = new Room();
  const a = seat(room, "a", { mode: "create" });
  const b = seat(room, "b", { mode: "join" });
  room.drop(a.id, 1000);
  room.drop(b.id, 1100);
  assert.equal(seat(room, "b", { mode: "join" }).id, b.id);
  assert.equal(room.host, a.id, "a reload does not cost the host the room");
  assert.equal(room.purge(1000 + GRACE_MS - 1), false);
  assert.equal(seat(room, "a", { mode: "join" }).id, a.id, "same key resumes the seat");
  room.drop(a.id, 2000);
  assert.equal(room.purge(2000 + GRACE_MS), true);
  assert.deepEqual(room.players.map((p) => p.id), [b.id]);
  assert.equal(room.host, b.id);
});

test("an outdated page is told to update", () => {
  assert.equal(new Room().hello({ t: "hello", v: 0, key: "abcdefgh", mode: "create" }), "update");
});

test("names are reduced to HTML-safe characters", () => {
  assert.equal(cleanName('<img src=x onerror="1">Zoë'), "img srcx onerr");
  assert.equal(cleanName("   "), "Driver");
  assert.equal(cleanName("Kai_K.-1"), "Kai_K.-1");
});
