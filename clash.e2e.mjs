import { chromium } from "playwright";
import { Room } from "./server/room.ts";
import assert from "node:assert/strict";

// A stationary opponent on the host's line. Use the real room protocol
// without depending on a deployed Worker or another driver's inputs.
const browser = await chromium.launch({
  args: ["--enable-unsafe-swiftshader"],
});
const room = new Room();
let interval;
try {
  const page = await browser.newPage({ viewport: { width: 600, height: 420 } });
  const errors = [],
    speeds = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.routeWebSocket("**/room/*", (ws) => {
    const send = (data) => ws.send(JSON.stringify(data));
    let host, rival;
    ws.onMessage((raw) => {
      const m = JSON.parse(raw);
      if (m.t === "hello") {
        host = room.hello(m);
        rival = room.hello({
          ...m,
          mode: "join",
          name: "Rival",
          key: "test-rival",
        });
        send({ t: "welcome", id: host.id });
        send(room.view());
        return;
      }
      if (m.t === "p") speeds.push(m.v);
      for (const out of room.message(host.id, m, Date.now()))
        if (out.to !== "others") send(out.data);
      if (m.t === "start") {
        interval = setInterval(() => {
          const at = Date.now();
          const pose = { t: "p", s: 18, d: -1.2, v: 0, y: 0, k: at, b: 1 };
          for (const out of room.message(rival.id, pose, at)) send(out.data);
        }, 50);
      }
    });
  });
  await page.goto(process.argv[2] || "http://localhost:5173/#britain", {
    waitUntil: "domcontentloaded",
  });
  await page.click("#online");
  await page.click("#go");
  await page.click("#olStart");
  await page.waitForSelector("#hud:not([hidden])");
  await page.keyboard.down("KeyW");
  await page.waitForFunction(
    () => document.querySelector("#notice").textContent === "CONTACT",
    null,
    { timeout: 45000 },
  );
  await page.waitForTimeout(500);
  assert.ok(
    speeds.some((v, i) => i && speeds[i - 1] - v > 4),
    "impact should reduce transmitted speed",
  );
  assert.deepEqual(errors, []);
  console.log(
    "Online contact reached HUD and outgoing poses",
    speeds.slice(-10),
  );
} finally {
  clearInterval(interval);
  await browser.close();
}
