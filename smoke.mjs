import { chromium } from "playwright";
import {readFile} from "node:fs/promises";
import assert from "node:assert/strict";

async function drive(browser, mobile) {
  const page = await browser.newPage({
    viewport: mobile
      ? { width: 390, height: 844 }
      : { width: 1280, height: 720 },
    isMobile: mobile,
    hasTouch: mobile,
  });
  // The race countdown is tied to simulation time. Software WebGL can run
  // substantially slower than real time on a shared CI worker.
  page.setDefaultTimeout(300_000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (msg) => {
    if (/THREE.WebGLProgram: Shader Error|WebGL context lost/i.test(msg.text()))
      errors.push(msg.text());
  });
  const press = (selector) =>
    mobile ? page.tap(selector) : page.click(selector);
  const check = async (selector, pattern) =>
    assert.match(await page.locator(selector).innerText(), pattern);
  const moving = () =>
    page.waitForFunction(() =>
      /\b[1-9]\d+\s*KM\/H/.test(document.querySelector("#dash").innerText),
    );
  try {
    await page.goto(new URL("./San GP.html",import.meta.url).href);
    await check("#venue", /Westfield/i);
    await check("#mode", /Race/i);
    await press("#venue");
    for (const id of ["britain", "italy", "bahrain", "japan"]) {
      await page.waitForSelector("#gp-" + id, {
        state: "attached",
      });
    }
    const destination = mobile ? "japan" : "italy";
    await press("#gp-" + destination);
    await page.waitForSelector("#cp-preview .cp-track");
    await press("#confirmCourse");
    await page
      .locator("#venue")
      .filter({ hasText: mobile ? /Asahi Hills/i : /Bosco Reale/i })
      .waitFor();
    assert.equal(new URL(page.url()).hash, "#" + destination);
    const choose = async (selector) => {
      await press(selector);
      assert.equal(await page.getAttribute(selector, "aria-checked"), "true");
    };
    await choose("#sky [data-v=Sunset]");
    if (mobile) {
      await choose("#sky [data-v=Night]");
      await choose("#rain [data-v=Rain]");
    } else {
      await press("#solo");
      assert.equal(await page.getAttribute("#solo", "aria-pressed"), "true");
    }
    await press("#garage");
    assert.equal(
      await page.locator("#tyre").inputValue(),
      mobile ? "Rain" : "Soft",
    );
    await page.locator("#plan").evaluate(img => img.decode())
    assert.equal(await page.locator("#plan").evaluate(img=>img.naturalWidth),1600)
    assert.equal(await page.locator("#estimates > div").count(),4)
    await page.selectOption("#spokes","8")
    const pending=page.waitForEvent("download")
    await press("#printCar")
    const file=await pending
    const png=await readFile(await file.path())
    assert.equal(png.toString("hex",0,8),"89504e470d0a1a0a")
    assert.equal(png.readUInt32BE(16),1600)
    assert.equal(png.readUInt32BE(20),1190)
    await press("#applySetup");
    await press("#settings");
    for (const id of ["steer", "braking"])
      assert.equal(await page.isChecked("#" + id), false);
    await press("#done");
    await press("#go");
    await page.waitForSelector("#timing b");
    if (mobile) {
      await check("#timing", /P20\s*\/\s*20\s+LAP 1\s*\/\s*3/i);
      await page.waitForSelector("#lamps .lit");
      await page.waitForSelector("#tower .own");
      await page.waitForSelector("#lamps div", { state: "detached" });
      assert.equal(await page.locator("#lamps div").count(), 0);
      // A tap releases the pedal before the next animation frame. Keep a real
      // emulated touch pressed until the simulated car builds up speed.
      const client = await page.context().newCDPSession(page);
      const gas = await page.locator("#gas").boundingBox();
      assert.ok(gas);
      await client.send("Input.dispatchTouchEvent", {
        type: "touchStart",
        touchPoints: [{ x: gas.x + gas.width / 2, y: gas.y + gas.height / 2 }],
      });
      await moving();
      await client.send("Input.dispatchTouchEvent", {
        type: "touchEnd",
        touchPoints: [],
      });
      await client.detach();
      await page.setViewportSize({ width: 844, height: 390 });
      // Each reset is an excursion: two warnings, then a time penalty.
      for (const alert of ["WARNING 1/2", "WARNING 2/2", "+3s PENALTY"]) {
        await press("#recover");
        await page.locator("#timing").filter({ hasText: alert }).waitFor();
      }
      await page.locator("#timing").filter({ hasText: "PEN +3s" }).waitFor();
    } else {
      await page.keyboard.down("w");
      await moving();
      await page.keyboard.up("w");
      await page.keyboard.down("s");
      await page.waitForFunction(
        () =>
          Number(
            document.querySelector("#pedals").style.getPropertyValue("--brake"),
          ) > 0,
      );
      await page.keyboard.up("s");
    }
    await press("#view");
    if (mobile) await press("#times");
    else await page.keyboard.press("t");
    await check("#sheet", /Your splits/i);
    if (mobile) {
      await check("#sheet", /Classification/i);
      await check("#sheet", /Morris · PEN \+3s/);
      await check("#sheet", /\(\+3s\)/);
      assert.equal(
        await page.locator("#sheet table").nth(1).locator("tr:has(td)").count(),
        20,
      );
      assert.ok(await page.locator("#sheet polyline").getAttribute("points"));
    }
    await press("#back");
    await press("#resume");
    await press("#pause");
    await press("#home");
    await page.waitForSelector("#menu");
    if (!mobile) {
      await press("#versus");
      await press("#go");
      await page.waitForSelector("#lamps .lit");
      await page.keyboard.down("ArrowUp");
      await page.waitForFunction(() =>
        /HALE.*[1-9]\d+ KM/.test(document.querySelector("#second").textContent),
      );
      await page.keyboard.up("ArrowUp");
      await check("#dash", /\b0\s*KM/);
      await page.keyboard.down("w");
      await moving();
      await page.keyboard.up("w");
      await press("#pause");
      await press("#home");
    }
    assert.deepEqual(errors, []);
    console.log(mobile ? "Touch race passed" : "Desktop time trial passed");
  } finally {
    await page.close();
  }
}
  const browser = await chromium.launch({
    args: ["--enable-unsafe-swiftshader"],
  });
  try {
    await drive(browser, false);
    await drive(browser, true);
  } finally {
    await browser.close();
  }

