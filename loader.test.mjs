// The boot screen in index.html draws each circuit before the bundle loads, so it
// carries its own copy of the outlines. This test keeps that copy in step with
// src/courses.ts. After changing a course, refresh it with:
//   node --experimental-strip-types loader.test.mjs --write
import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import { CatmullRomCurve3, Vector3 } from "three";
import { courses } from "./src/courses.ts";
import { projectTrack } from "./src/projection.ts";

// Same projection as the circuit picker (src/picker.ts), fewer points.
function circuit(course) {
  const curve = new CatmullRomCurve3(
    course.points.map(([x, z]) => new Vector3(x, 0, z)),
    true,
  );
  curve.arcLengthDivisions = 5000;
  const points = curve.getSpacedPoints(160);
  const axis = (v) => {
    const min = Math.min(...v), max = Math.max(...v);
    return { mid: (min + max) / 2, size: max - min };
  };
  const h = axis(points.map((p) => p.x)), v = axis(points.map((p) => p.z));
  const k = Math.min(510 / h.size, 334 / v.size);
  const xy = points.map((p) => projectTrack(p.x, p.z, h.mid, v.mid, k, 576, 396));
  const xs = xy.map((p) => p[0]), ys = xy.map((p) => p[1]), pad = 20;
  const x0 = Math.min(...xs) - pad, y0 = Math.min(...ys) - pad;
  const box = [x0, y0, Math.max(...xs) + pad - x0, Math.max(...ys) + pad - y0];
  return [
    course.name,
    course.gp,
    box.map((n) => Math.round(n)).join(" "),
    "M" + xy.map((p) => p.map((n) => n.toFixed(1)).join(",")).join("L") + "Z",
  ];
}

const expected = Object.fromEntries(courses.map((c) => [c.id, circuit(c)]));
const pattern = /const C = (\{.*\});/;
const html = fs.readFileSync("index.html", "utf8");

if (process.argv.includes("--write")) {
  fs.writeFileSync(
    "index.html",
    html.replace(pattern, () => `const C = ${JSON.stringify(expected)};`),
  );
} else {
  test("boot screen circuits match src/courses.ts", () => {
    assert.deepEqual(JSON.parse(html.match(pattern)[1]), expected);
    // First entry is the default circuit, as in src/courses.ts `venue`.
    assert.equal(Object.keys(expected)[0], courses[0].id);
  });
}
