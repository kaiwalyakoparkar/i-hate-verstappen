// Two-device online race against a running relay and game server.
//   cd server && npx wrangler dev --port 8790     (relay)
//   npx vite --port 5173                          (game)
//   node online.e2e.mjs [game-url] [relay-url]
import { chromium } from "playwright";
import assert from "node:assert/strict";

const game = process.argv[2] || "http://localhost:5173/";
const relay = process.argv[3];
const url = (q = "", hash = "britain") => {
  const u = new URL(game);
  if (relay) u.searchParams.set("relay", relay);
  for (const [k, v] of new URLSearchParams(q)) u.searchParams.set(k, v);
  u.hash = hash;
  return u.href;
};
const shots = process.env.SHOTS || "";
const browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader"] });
const device = async (name) => {
  // Chromium's offline emulation leaves WebSockets of service-worker pages
  // open, so the drop test would not drop anything on the built site.
  const ctx = await browser.newContext({ serviceWorkers: "block", viewport: { width: 1100, height: 680 } });
  await ctx.addInitScript(
    (n) => (localStorage.sanDriver = JSON.stringify({ name: n, team: "papaya" })),
    name,
  );
  const page = await ctx.newPage();
  page.setDefaultTimeout(60000);
  const goto = page.goto.bind(page);
  page.goto = (u) => goto(u, { waitUntil: "domcontentloaded" }).then(() => page.waitForSelector("#menu"));
  page.on("pageerror", (e) => console.error(name, "pageerror", e.message));
  return { ctx, page };
};
const text = (page, sel) => page.locator(sel).innerText();
const snap = (page, file) => shots && page.screenshot({ path: shots + "/" + file });

const a = await device("Kai"),
  b = await device("Ana");
try {
  // Host creates a room from the menu.
  await a.page.goto(url());
  await a.page.click("#online");
  await a.page.click("#go");
  await a.page.waitForFunction(() => /^[A-Z2-9]{4}$/.test(document.querySelector("#olCode")?.textContent ?? ""));
  const code = await text(a.page, "#olCode");
  console.log("room", code);

  // A wrong code is refused with a message, then the shared link joins.
  await b.page.goto(url());
  await b.page.click("#online");
  await b.page.fill("#roomCode", "ZZZZ");
  await b.page.click("#join");
  await b.page.waitForFunction(() => /No room/.test(document.querySelector("#netMsg")?.textContent ?? ""));
  await b.page.goto(url("room=" + code));
  await b.page.waitForFunction(() => document.querySelectorAll("#olPlayers .ol-row").length === 2);
  await a.page.waitForFunction(() => document.querySelectorAll("#olPlayers .ol-row").length === 2);
  const teamsTaken = await b.page.$$eval("#olTeams button", (bs) => bs.filter((x) => x.disabled).map((x) => x.dataset.team));
  assert.deepEqual(teamsTaken, ["papaya"], "host's team is locked for the guest");
  assert.equal(await b.page.isHidden("#olStart"), true, "only the host can start");
  await snap(a.page, "lobby-host.png");

  // Host switches circuit: both devices reload onto it and keep their seats.
  await a.page.click('#olRace [data-cfg="circuit"]');
  await a.page.waitForURL(/#italy/);
  await b.page.waitForURL(/#italy/);
  for (const d of [a, b])
    await d.page.waitForFunction(() => document.querySelectorAll("#olPlayers .ol-row").length === 2 && /Bosco/.test(document.querySelector("#olRace")?.textContent ?? ""));
  assert.equal(await text(a.page, "#olCode"), code);

  // Race: both devices leave the lobby together and see 2 cars.
  await a.page.click("#olStart");
  for (const d of [a, b]) await d.page.waitForSelector("#hud:not([hidden])", { timeout: 10000 });
  const t0 = Date.now();
  for (const d of [a, b]) await d.page.keyboard.down("KeyW");
  await a.page.waitForTimeout(6000);
  for (const d of [a, b]) {
    const timing = await text(d.page, "#timing");
    assert.match(timing, /\/ 2/, "two cars in the race");
  }
  const tower = await text(a.page, "#tower");
  assert.match(tower, /Ana/, "guest shows in host's tower: " + tower);
  console.log("racing for", Date.now() - t0, "ms; host tower:", tower.replace(/\s+/g, " "));
  await snap(a.page, "race-host.png");
  await snap(b.page, "race-guest.png");

  // Guest drops off the network: it reconnects into the same race.
  await b.ctx.setOffline(true);
  await b.page.waitForTimeout(9000);
  assert.match(await text(b.page, "#olStatus"), /reconnecting/, "guest notices the drop");
  await b.ctx.setOffline(false);
  await b.page.waitForFunction(() => !/reconnecting/.test(document.querySelector("#olStatus").textContent), null, { timeout: 15000 });
  await b.page.waitForTimeout(2000);
  assert.match(await text(a.page, "#tower"), /Ana/, "guest still racing after reconnect");

  // Host pauses, goes to the lobby and ends the race for everyone.
  for (const d of [a, b]) await d.page.keyboard.up("KeyW");
  await a.page.keyboard.press("Escape");
  await a.page.click("#home");
  await a.page.waitForSelector("#lobby[open]");
  await a.page.click("#olStart");
  await b.page.waitForSelector("#lobby[open]", { timeout: 10000 });
  assert.equal(await b.page.isHidden("#hud"), true, "guest is back at the grid");

  // Guest leaves; the host sees one driver.
  await b.page.click("#olLeave");
  await a.page.waitForFunction(() => document.querySelectorAll("#olPlayers .ol-row").length === 1);
  console.log("online e2e: ok");
} catch (e) {
  for (const [n, d] of [["host", a], ["guest", b]])
    console.error(n, d.page.url(), await d.page.evaluate(() => ({
      status: document.querySelector("#olStatus")?.textContent,
      msg: document.querySelector("#netMsg")?.textContent,
      rows: document.querySelectorAll("#olPlayers .ol-row").length,
      race: document.querySelector("#olRace")?.textContent,
      lobby: document.querySelector("#lobby")?.open,
    })).catch((x) => x.message));
  throw e;
} finally {
  await browser.close();
}
