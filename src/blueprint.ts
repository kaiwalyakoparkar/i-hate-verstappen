import * as T from "three";
import { AXLE } from "./car";
import { playerNumber } from "./grid";

// Orthographic depth raster of the actual render mesh. Discontinuities in
// depth and surface slope give the ink lines, including suspension details.
export function blueprint(
  car: T.Group,
  canvas: HTMLCanvasElement,
  compound: string,
  spokes: number,
) {
  const w = (canvas.width = 1600),
    h = (canvas.height = 1190);
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#081b30";
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < w; i += 25) {
    ctx.fillStyle = i % 100 ? "#123049" : "#193a54";
    ctx.fillRect(i, 0, 1, h);
    ctx.fillRect(0, i, w, 1);
  }
  const depth = new Float32Array(w * h).fill(-100),
    normal = new Float32Array(w * h);
  car.updateMatrixWorld(true);
  const inverse = car.matrixWorld.clone().invert(),
    pa = new T.Vector3(),
    pb = pa.clone(),
    pc = pa.clone();
  function project(top: boolean) {
    car.traverseVisible((o) => {
      if (!(o instanceof T.Mesh) || o.material.transparent || !o.visible)
        return;
      const m = inverse.clone().multiply(o.matrixWorld),
        p = o.geometry.attributes.position,
        idx = o.geometry.index;
      const vertex = (a: T.Vector3, i: number) => {
        a.fromBufferAttribute(p, idx ? idx.getX(i) : i).applyMatrix4(m);
        const { x, y, z } = a;
        a.set(
          800 - z * 243,
          top ? 370 + x * 243 : 1060 - y * 243,
          top ? y : -x,
        );
      };
      for (let i = 0; i < (idx?.count ?? p.count); i += 3) {
        vertex(pa, i);
        vertex(pb, i + 1);
        vertex(pc, i + 2);
        const x0 = Math.floor(Math.min(pa.x, pb.x, pc.x)),
          x1 = Math.ceil(Math.max(pa.x, pb.x, pc.x));
        const y0 = Math.floor(Math.min(pa.y, pb.y, pc.y)),
          y1 = Math.ceil(Math.max(pa.y, pb.y, pc.y));
        pb.sub(pa);
        pc.sub(pa);
        const det = pb.x * pc.y - pc.x * pb.y;
        if (Math.abs(det) < 0.01) continue;
        const shade =
          det /
          Math.hypot(det, pb.y * pc.z - pc.y * pb.z, pb.x * pc.z - pc.x * pb.z);
        for (let y = y0; y <= y1; y++)
          for (let x = x0; x <= x1; x++) {
            const u = ((x - pa.x) * pc.y - (y - pa.y) * pc.x) / det,
              v = (pb.x * (y - pa.y) - pb.y * (x - pa.x)) / det;
            if (u < 0 || v < 0 || u + v > 1) continue;
            const k = y * w + x,
              z = pa.z + pb.z * u + pc.z * v;
            if (z > depth[k]) {
              depth[k] = z;
              normal[k] = Math.abs(shade);
            }
          }
      }
    });
  }
  project(true);
  project(false);
  const img = ctx.getImageData(0, 0, w, h);
  for (let i = 0; i < depth.length; i++) {
    if (depth[i] < -10) continue;
    const z = depth[i],
      n = normal[i];
    let edge = 0;
    for (const j of [i + 1, i - 1, i + w, i - w])
      edge = Math.max(
        edge,
        Math.abs(z - depth[j]) * 26,
        Math.abs(n - normal[j]) * 3,
      );
    const light = Math.min(1, edge + 0.07 + n * 0.17);
    img.data[i * 4] = 9 + light * 201;
    img.data[i * 4 + 1] = 40 + light * 201;
    img.data[i * 4 + 2] = 65 + light * 190;
  }
  ctx.putImageData(img, 0, 0);
  const type = (
    s: string,
    x: number,
    y: number,
    color = "#bde1fc",
    size = 23,
  ) => {
    ctx.font = "600 " + size + "px monospace";
    ctx.fillStyle = color;
    ctx.fillText(s, x, y);
  };
  const line = (
    a: number,
    b: number,
    x: number,
    y: number,
    color = "#73aace",
  ) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(a, b);
    ctx.lineTo(x, y);
    ctx.stroke();
  };
  ctx.setLineDash([12, 12]);
  const [front, rear] = [800 - AXLE * 243, 800 + AXLE * 243];
  for (let x of [front, rear]) line(x, 96, x, 1083, "#83b5d591");
  line(81, 370, 1519, 370, "#67b9d3a8");
  ctx.setLineDash([]);
  line(front, 678, rear, 678);
  for (let x of [front, rear]) line(x - 8, 691, x + 8, 665);
  ctx.fillStyle = "#081b30";
  ctx.fillRect(630, 648, 340, 56);
  type(`WHEELBASE   ${(AXLE * 2000).toLocaleString("en")} mm`, 661, 686, "#ff9a4f", 24);
  type("SAN GP   /   " + playerNumber + "    MORRIS", 54, 64, "#ff9130", 31);
  type("CHASSIS     •     PLAN  /  PROFILE", 1068, 62);
  type("FRONT", 41, 378);
  type("REAR", 1468, 378);
  line(42, 1099, 1558, 1099);
  type(
    "Ø 712 mm    /    " +
      compound.toUpperCase() +
      "    /    " +
      spokes +
      " SPOKES",
    52,
    1154,
  );
  type("SIMULATION MODEL   •   01", 1190, 1154);
}
