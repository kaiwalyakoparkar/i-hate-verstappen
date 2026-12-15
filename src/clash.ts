import { Car, resolveContact, wrapAngle } from "./sim.ts";

type Pose = {
  k: number;
  s: number;
  d: number;
  v: number;
  y: number;
  dd: number;
};

// One shadow per opponent. Each device only owns its driver's response.
// The drawing filter lags behind the actual pose, so use race time for physics.
export class Clash {
  private shadow = new Car();
  private hitAt = -Infinity;
  private at = 0;

  touch(local: Car, n: Pose, now: number, length: number, finish: number) {
    const age = (now - n.k) / 1000;
    if (age < -0.25 || age > 0.22 || n.s >= finish || local.s >= finish)
      return false;
    const car = this.shadow;
    const rebounding = now < this.hitAt + 160 || n.k <= this.hitAt;
    if (rebounding) {
      // Carry the rebound through the next few packets. A pre-impact pose
      // should never cause a second hit during the network round trip.
      const step = Math.max(0, now - this.at) / 1000;
      const speed = car.reverse ? -car.v : car.v;
      car.s += Math.cos(car.yaw) * speed * step;
      car.d += Math.sin(car.yaw) * speed * step;
    } else {
      car.s = n.s + Math.cos(n.y) * n.v * age;
      car.d = n.d + n.dd * age;
      car.reverse = n.v < 0;
      car.v = Math.min(99, Math.abs(n.v));
      // The wire heading includes drift. Use observed lateral travel to
      // recover the velocity direction, keeping the footprint rotated.
      car.yaw =
        car.v > 1
          ? Math.atan2(n.dd * (car.reverse ? -1 : 1), Math.cos(n.y) * car.v)
          : n.y;
      car.drift = wrapAngle(n.y - car.yaw);
    }
    this.at = now;
    if (car.s >= finish || !resolveContact(local, car, length)) return false;
    if (!rebounding) this.hitAt = now;
    return true;
  }
}
