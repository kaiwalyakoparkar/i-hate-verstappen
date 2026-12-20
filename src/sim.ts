export const dt = 0.002,
  clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
export const defaults = {
  steer: false,
  // Turn-in speed multiplier for the virtual wheel (Settings → Steering).
  steerRate: 1,
  // Settings → Handling: 1 Demanding (the terms below), 0 Responsive (classic).
  handling: 1,
  braking: false,
  auto: true,
  abs: true,
  tc: true,
  wing: 5,
  frontWing: 5,
  pressure: 24,
  bias: 56,
  suspension: 5,
  diff: 5,
  tyre: "Soft",
};

// Game calibration. Slicks trade peak dry adhesion for life; grooved tyres
// move water but overheat and wear rapidly when the road dries.
export const compounds = {
  Soft: { dry: 1.62, wet: 0.79, wear: 1, target: 95, rolling: 0 },
  Medium: { dry: 1.56, wet: 0.76, wear: 0.73, target: 99, rolling: -0.018 },
  Hard: { dry: 1.49, wet: 0.73, wear: 0.51, target: 104, rolling: -0.032 },
  Inter: { dry: 1.36, wet: 0.98, wear: 1.17, target: 82, rolling: 0.09 },
  Rain: { dry: 1.18, wet: 1.06, wear: 1, target: 95, rolling: 0.16 },
};
const compound = (tyre: keyof typeof compounds) =>
  compounds[tyre] ?? compounds.Soft;
const speeds = [0, 29, 39, 49, 59, 69, 78, 88, 100];
const aeroDrag = (straight: boolean, rear: number, front: number) =>
  straight
    ? 0.57 + 0.015 * rear + 0.009 * front
    : 1.15 + 0.04 * rear + 0.019 * front;
const rolling = (psi: number, tyre: keyof typeof compounds) =>
  0.4 - 0.024 * psi + compound(tyre).rolling;
const downforce = (straight: boolean, rear: number, front: number) =>
  straight
    ? 1.45 + 0.045 * rear + 0.037 * front
    : 2.85 + 0.1 * rear + 0.081 * front;
function friction(
  tyre: keyof typeof compounds,
  wet: boolean,
  psi: number,
  heat: number,
  wear: number,
) {
  const c = compound(tyre);
  const temp = Math.abs(heat - c.target);
  // Under-inflation adds carcass heat and squirm, over-inflation shrinks the footprint.
  return (
    (wet ? c.wet : c.dry) *
    (1 - 0.0037 * psi * psi) *
    (1 - wear * 0.24) *
    (1 - Math.min(0.32, temp * 0.0016))
  );
}
function cornerBalance(
  front: number,
  rear: number,
  spring: number,
  lock: number,
  gas: number,
) {
  return (
    (1 - 0.005 * Math.abs(front - rear)) *
    (1 + 0.003 * spring) *
    (1 - 0.006 * lock * gas)
  );
}
// Handling that asks a little more of the driver (see Car.step):
// - LOCK_FADE: the steering wheel gives a little less lock as speed rises
//   (about 7% less at racing speed, almost unchanged at walking pace).
// - FRONT_SCRUB: winding on lock scrubs the front tyres, costing a few % of
//   cornering grip, so smooth partial lock grips better than full lock.
// - SLIDE_GRIP: a car that is sideways loses cornering grip and slides wide,
//   so a slide costs time instead of turning the car for free.
// - Past the limit, braking with lock lightens the rear (TRAIL_LOOSE),
//   throttle with lock at low and medium speed lets it step out (POWER_LOOSE;
//   traction control catches some, TC_CATCH), kerbs unsettle it (KERB_LOOSE),
//   and a slide scrubs speed (SLIDE_SCRUB).
// The steering assist steers the line itself and never winds on the wheel,
// so it keeps the original grip and lock.
const LOCK_FADE = 0.08,
  FRONT_SCRUB = 0.04,
  SLIDE_GRIP = 1.2,
  TRAIL_LOOSE = 0.4,
  POWER_LOOSE = 2,
  TC_CATCH = 0.4,
  KERB_LOOSE = 0.8,
  SLIDE_SCRUB = 1;
export const wrapAngle = (x: number) => Math.atan2(Math.sin(x), Math.cos(x));
export class Car {
  brakeTemp = 220;
  tyreTemps = [70, 70, 70, 70];
  longG = 0;
  impact = 0;
  spin = 0;
  drift = 0;
  reverse = false;
  recover() {
    this.longG = 0;
    this.d =
      this.v =
      this.side =
      this.yaw =
      this.spin =
      this.drift =
      this.impact =
      this.wheel =
      this.gas =
      this.brake =
        0;
    this.reverse = false;
    this.gear = 1;
  }
  s = 0;
  d = 0;
  v = 0;
  yaw = 0;
  side = 0;
  gas = 0;
  brake = 0;
  wheel = 0;
  gear = 1;
  rpm = 3500;
  energy = 1;
  wear = 0;
  heat = 70;
  damage = 0;
  fuel = 14;
  slip = 0;
  straight = false;
  step(input: any, k: number, target: number, opt: any, draft = 0) {
    const { v, d } = this,
      hard = opt.handling ?? 1,
      wet = opt.wet,
      offset = Math.abs(d),
      kerb = offset > 8 && offset <= 9.4,
      off = offset > 9.4,
      gravel = offset > 16;
    this.impact = Math.max(0, this.impact - 3 * dt);
    if (v < 0.15) this.reverse = !!input.reverse;
    const direction = this.reverse ? -1 : 1;
    const pedal = this.reverse ? +!!input.reverse : input.gas;
    const ramp = (a: number, b: number, r: number) =>
      a + clamp(b - a, -r * dt, r * dt);
    this.gas = ramp(this.gas, pedal, pedal > this.gas ? 5 : 12);
    this.brake = ramp(
      this.brake,
      Math.max(
        input.brake,
        this.reverse ? input.gas : +!!input.reverse,
        opt.braking && v > target ? 1 : 0,
      ),
      8,
    );
    this.wheel = ramp(
      this.wheel,
      input.turn,
      input.turn === 0 ? 6 : 3.2 * (opt.steerRate ?? 1),
    );
    let straight = Math.abs(k) < 0.001 && Math.abs(this.wheel) < 0.12;
    this.straight = straight;
    const front = (opt.frontWing ?? 5) - 5,
      rear = (opt.wing ?? 5) - 5,
      lockSetting = (opt.diff ?? 5) - 5,
      spring = (opt.suspension ?? 5) - 5,
      psi = (opt.pressure ?? 24) - 24,
      balance = ((opt.bias ?? 56) - 56) * 0.01,
      tyre = opt.tyre ?? "Soft",
      compoundData = compound(tyre);
    const mass = 768 + this.fuel,
      down =
        v *
        v *
        downforce(straight, rear, front) *
        (1 - this.damage) *
        (1 - draft * 0.18);
    const mu = off
      ? (gravel ? 0.37 : wet ? 0.31 : 0.53) *
        (1 - this.wear * 0.24) *
        (1 - Math.abs(this.heat - 95) * 0.0016)
      : kerb
        ? (wet ? 0.62 : 1.21) *
          (1 - spring * 0.036) *
          (1 - this.wear * 0.24) *
          (1 - Math.abs(this.heat - 95) * 0.0016)
        : friction(tyre, wet, psi, this.heat, this.wear);
    const grip = mu * (9.81 + down / mass);
    if (this.reverse) this.gear = 1;
    else if (opt.auto) {
      if (this.gear < 8 && v > speeds[this.gear]) this.gear++;
      else if (this.gear > 1 && v < speeds[this.gear - 1] * 0.89) this.gear--;
    }
    this.rpm = clamp(
      (v / speeds[this.gear]) * 12800,
      3500 + this.gas * 1700,
      14000,
    );
    const boost = this.energy > 0 && this.gas > 0.8 && !this.brake && v > 16;
    this.energy = clamp(
      this.energy +
        dt * (this.brake * 0.14 - (boost ? (input.boost ? 0.115 : 0.038) : 0)),
      0,
      1,
    );
    let drive =
      this.rpm >= 13990
        ? 0
        : this.gas *
          Math.min(
            19 / Math.sqrt(this.gear),
            (400000 + (boost ? (input.boost ? 350000 : 224000) : 0)) /
              mass /
              Math.max(1, v),
          );
    drive *= 1 - this.brake;
    // A locked differential shares traction on launch but resists rotation on power.
    const limit = grip * 0.72 * (1 + 0.014 * lockSetting);
    const wheelspin = opt.tc ? 0 : clamp(drive / limit - 1, 0, 1);
    if (this.reverse) drive *= 0.45;
    this.rpm = Math.min(14000, this.rpm + wheelspin * 4100);
    if (drive > limit) drive = limit * (opt.tc ? 1 : 0.7);
    // Whichever axle runs out of grip first limits useful brake torque.
    const biasEfficiency = Math.min(
      0.56 / (0.56 + balance),
      0.44 / (0.44 - balance),
    );
    const fade = 1 - clamp((this.brakeTemp - 980) / 1200, 0, 0.32);
    const stopping =
      fade *
      biasEfficiency *
      this.brake *
      (opt.braking && !input.brake
        ? clamp((v - target) * 0.23, 0.12, 0.88)
        : 1) *
      (opt.abs ? grip * 0.96 : this.brake > 0.9 ? grip * 0.74 : grip);
    const drag =
      (aeroDrag(straight, rear, front) * (1 - draft * 0.32) * v * v) / mass;
    this.v = clamp(
      v +
        dt *
          (drive -
            stopping -
            drag -
            hard * SLIDE_SCRUB * Math.abs(this.side * Math.sin(this.drift)) -
            (off
              ? 0.55 + Math.min(gravel ? 13 : 6, v * (gravel ? 0.57 : 0.19))
              : rolling(psi, tyre) + (1 - this.gas) * 1.4 + (kerb ? 0.7 : 0))),
      0,
      this.reverse ? 11 : 99,
    );
    let steer = this.wheel * Math.min(0.48, 78 / (v * v * (1 + hard * LOCK_FADE) + 180));
    if (opt.steer && !this.reverse)
      steer +=
        3.4 * k - (this.yaw * 2 + d * 0.058) * Math.min(0.36, 5 / (v + 1));
    const turnIn =
      1 +
      (front - rear) * 0.018 * clamp(v / 48, 0, 1) +
      psi * 0.011 -
      lockSetting * 0.019 * this.gas -
      balance * this.brake * 2;
    const demand = (v * v * Math.tan(steer) * turnIn) / 3.4;
    const available =
      (1 - hard * FRONT_SCRUB * Math.abs(this.wheel)) *
      cornerBalance(front, rear, spring, lockSetting, this.gas) *
      Math.sqrt(Math.max(0.01, grip ** 2 - (drive - stopping) ** 2));
    const ratio = demand / available;
    const lateral =
      available *
      Math.sin(1.45 * Math.atan(ratio * (0.76 + 0.53 * Math.abs(ratio)))) *
      (1 - Math.min(0.5, hard * SLIDE_GRIP * Math.abs(this.drift)));
    this.slip = Math.max(Math.abs(ratio), wheelspin * 2);
    // Locked fronts have little steering authority. Rear slip rotates the
    // chassis independently from the direction of travel.
    const lock = !opt.abs && this.brake > 0.9;
    const lost = clamp((Math.abs(ratio) - 0.92) * 0.7, 0, 1);
    const loose =
      wheelspin * 1.8 +
      (off ? 0.95 : 0) +
      (wet ? 0.34 : 0.06) +
      (!opt.tc ? 0.35 : 0) +
      Math.max(0, front - rear) * 0.075 +
      Math.max(0, -balance) * this.brake * 10 +
      Math.max(0, lockSetting) * wheelspin * 0.13 +
      hard *
        (this.brake * TRAIL_LOOSE +
          this.gas * clamp(1.5 - v / 36, 0, 1) * POWER_LOOSE * (opt.tc ? TC_CATCH : 1) +
          (kerb ? KERB_LOOSE : 0));
    const rotation = this.wheel * lost * loose * clamp(v / 16, 0, 1);
    this.spin += dt * (rotation * 6 - this.spin * (off ? 2.7 : 4));
    this.drift = wrapAngle(
      this.drift +
        dt * (this.spin - this.drift * (v < 3 ? 9 : off ? 1.25 : 3.5)),
    );

    this.side +=
      (lateral * (lock ? 0.12 : 1) - this.side) * dt * (14 + spring * 1.3);
    // Track coordinates are only a reference frame. Subtract exactly
    // the heading change of the travelled arc, even when going backwards.
    const ds = (direction * v * Math.cos(this.yaw)) / Math.max(0.32, 1 - k * d);
    this.yaw = wrapAngle(
      this.yaw +
        dt *
          ((direction * this.side) / Math.max(v, 2) -
            k * ds +
            this.drift * 1.65),
    );
    this.d += dt * direction * v * Math.sin(this.yaw);
    this.s += dt * ds;
    if (Math.abs(this.d) > 21.85) {
      const normal = Math.sign(this.d);
      this.d = normal * 21.84;
      const transverse = Math.sin(this.yaw);
      if (direction * transverse * normal > 0) {
        this.impact = clamp((v * Math.abs(transverse)) / 22, 0, 1);
        this.yaw = Math.atan2(-transverse * 0.2, Math.cos(this.yaw));
        this.v *=
          0.91 * Math.hypot(Math.cos(Math.asin(transverse)), transverse * 0.2);
        this.drift = this.spin = this.side = 0;
        if (this.impact > 0.32) this.damage = 0.18;
      }
    }
    this.longG = ((this.v - v) * direction) / (dt * 9.81);
    // Brake heat uses dissipated mechanical power (less the recovered share).
    // Cooling rises with speed, while lateral load transfers to the outside pair.
    const cooling = (0.047 + 0.0018 * v) * (wet ? 1.3 : 1);
    this.brakeTemp +=
      dt *
      ((mass * stopping * v * 0.83) / 4200 - (this.brakeTemp - 28) * cooling);
    const grooved = tyre === "Inter" || tyre === "Rain";
    const scrub = Math.min(this.slip, 2);
    const equilibrium =
      (wet ? 56 : 70) +
      scrub * 32 +
      this.brake * 35 +
      this.gas * 16 +
      ((!wet && grooved ? 27 : 0) - psi * 1.65) * Math.min(1, v / 22);
    const transfer = clamp(this.side * 0.55, -19, 19);
    const axle =
      (this.brake * (12 + balance * 80) - this.gas * 6 - wheelspin * 17) *
      Math.min(1, v / 8);
    for (let i = 0; i < 4; i++) {
      const target =
        equilibrium + (i < 2 ? axle : -axle) + (i % 2 ? -transfer : transfer);
      this.tyreTemps[i] += dt * (target - this.tyreTemps[i]) * 0.19;
    }
    this.heat =
      (this.tyreTemps[0] +
        this.tyreTemps[1] +
        this.tyreTemps[2] +
        this.tyreTemps[3]) *
      0.25;
    const wearRate =
      compoundData.wear *
      (grooved && !wet ? 2 : 1) *
      (1 + psi * psi * 0.014 + Math.max(0, this.heat - 120) * 0.018);
    this.wear = Math.min(
      1,
      this.wear + (dt * v * (1 + scrub) * wearRate) / 140000,
    );
    this.fuel = Math.max(0, this.fuel - dt * this.gas * 0.018);
  }
}

// Bench tests isolate the setup from steering aids, track geometry and draft.
// The launch and brake run use the live 500 Hz physics; top speed and skidpad
// use the steady force balance so the garage needn't simulate a whole lap.
export function benchmark(
  options: Partial<typeof defaults> & { wet?: boolean } = {},
) {
  const opt = {
    ...defaults,
    ...options,
    auto: true,
    steer: false,
    braking: false,
  };
  const car = new Car();
  const accel = { gas: 1, brake: 0, turn: 0 },
    brake = { gas: 0, brake: 1, turn: 0 };
  const target = 100 / 3.6;
  let ticks = 0,
    prev = 0;
  while (car.v < target && ticks < 6000) {
    prev = car.v;
    car.step(accel, 0, 100, opt);
    ticks++;
  }
  const zero100 =
    (ticks - 1 + (target - prev) / Math.max(car.v - prev, 0.0001)) * dt;
  car.v = target;
  car.s = 0;
  car.gas = 0;
  for (let i = 0; car.v > 0 && i < 6000; i++) car.step(brake, 0, 100, opt);
  const brake100 = car.s;
  const mass = 782,
    front = opt.frontWing - 5,
    rear = opt.wing - 5,
    psi = opt.pressure - 24;
  const tyre = opt.tyre as keyof typeof compounds;
  const rollingLoss = rolling(psi, tyre);
  const air = aeroDrag(true, rear, front) / mass;
  let lo = 0,
    hi = 99;
  for (let i = 0; i < 22; i++) {
    const v = (lo + hi) * 0.5;
    const available = Math.min(19 / Math.sqrt(8), 624000 / (mass * v));
    if (available > air * v * v + rollingLoss) lo = v;
    else hi = v;
  }
  const speed = 180 / 3.6;
  const load = 9.81 + (speed * speed * downforce(false, rear, front)) / mass;
  const tyreLimit = friction(tyre, !!opt.wet, psi, 95, 0) * load;
  const drag =
    (speed * speed * aeroDrag(false, rear, front)) / mass + rollingLoss;
  // Throttle needed to hold 180 km/h in fourth gear including engine braking.
  const throttle = clamp(
    (drag + 1.4) / (Math.min(19 / 2, 400000 / (mass * speed)) + 1.4),
    0,
    1,
  );
  const sideLimit =
    cornerBalance(front, rear, opt.suspension - 5, opt.diff - 5, throttle) *
    Math.sqrt(Math.max(0, tyreLimit ** 2 - (drag + 1.4 * (1 - throttle)) ** 2));
  return { topSpeed: lo * 3.6, zero100, brake100, cornerG: sideLimit / 9.81 };
}

// Positions remain unwrapped for timing. Contacts use the shortest physical
// distance around the lap, including when one car is a lap ahead.
export function raceGap(delta: number, length: number) {
  return delta - length * Math.round(delta / length);
}

type Opponent = { s: number; d: number; v: number; lateralSpeed?: number };
type Body = Car | Opponent;
function rebound(
  body: Body,
  x: number,
  y: number,
  nx: number,
  ny: number,
  closing: number,
) {
  if (!(body instanceof Car)) {
    body.v = clamp(x, 0, 99);
    body.lateralSpeed = clamp(y, -10, 10);
    return;
  }
  const direction = body.reverse ? -1 : 1;
  const heading = body.yaw + body.drift;
  const nose = nx * Math.cos(heading) + ny * Math.sin(heading);
  const side = ny * Math.cos(heading) - nx * Math.sin(heading);
  body.impact = Math.max(body.impact, clamp(closing / 16, 0, 1));
  if (closing > 7 && nose > 0.56) body.damage = Math.max(body.damage, 0.18);
  const before = body.v;
  body.v = Math.min(99, Math.hypot(x, y));
  // Do not rotate a stopped vehicle to face the impact direction.
  if (body.v > 0.2) {
    const change = wrapAngle(
      Math.atan2(direction * y, direction * x) - body.yaw,
    );
    body.yaw = wrapAngle(body.yaw + clamp(change, -0.48, 0.48));
    body.drift = clamp(body.drift - 0.46 * clamp(change, -0.6, 0.6), -1.4, 1.4);
  }
  body.spin -= clamp(side * closing * 0.055, -1.3, 1.3);
  body.longG = clamp(((body.v - before) * direction) / (9.81 * 0.08), -15, 15);
}

// Separating axes of two oriented vehicle footprints in the local road frame.
// Equal masses, low restitution. Separate existing overlap even if moving apart.
export function resolveContact(a: Body, b: Body, length: number) {
  const ds = raceGap(b.s - a.s, length),
    dd = b.d - a.d;
  if (ds * ds + dd * dd > 31) return false;
  const ca = a instanceof Car,
    cb = b instanceof Car;
  const ha = ca ? a.yaw + a.drift : 0,
    hb = cb ? b.yaw + b.drift : 0;
  const ax = Math.cos(ha),
    ay = Math.sin(ha),
    bx = Math.cos(hb),
    by = Math.sin(hb);
  const half = 2.6,
    width = 0.96;
  const cosine = Math.abs(ax * bx + ay * by),
    sine = Math.abs(ay * bx - ax * by);
  const end = half * (1 + cosine) + width * sine,
    side = width * (1 + cosine) + half * sine;
  let depth = Infinity,
    nx = 0,
    ny = 0;
  for (let i = 0; i < (ha === hb ? 2 : 4); i++) {
    const c = i < 2 ? ax : bx,
      s = i < 2 ? ay : by;
    const x = i % 2 ? -s : c,
      y = i % 2 ? c : s;
    const projection = ds * x + dd * y;
    const overlap = (i % 2 ? side : end) - Math.abs(projection);
    if (overlap <= 0) return false;
    if (overlap < depth) {
      const sign = projection < 0 ? -1 : 1;
      nx = sign * x;
      ny = sign * y;
      depth = overlap;
    }
  }
  const separation = (depth + 0.001) * 0.5;
  a.s -= nx * separation;
  b.s += nx * separation;
  a.d = clamp(a.d - ny * separation, -21.84, 21.84);
  b.d = clamp(b.d + ny * separation, -21.84, 21.84);
  const av = ca && a.reverse ? -a.v : a.v,
    bv = cb && b.reverse ? -b.v : b.v;
  const as = ca ? Math.cos(a.yaw) * av : av,
    ad = ca ? Math.sin(a.yaw) * av : a.lateralSpeed || 0;
  const bs = cb ? Math.cos(b.yaw) * bv : bv,
    bd = cb ? Math.sin(b.yaw) * bv : b.lateralSpeed || 0;
  const closing = (as - bs) * nx + (ad - bd) * ny;
  if (closing > 0) {
    const impulse = 0.56 * closing;
    rebound(a, as - impulse * nx, ad - impulse * ny, nx, ny, closing);
    rebound(b, bs + impulse * nx, bd + impulse * ny, -nx, -ny, closing);
  }
  return true;
}
