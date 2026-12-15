import type { Car } from "./sim";

import { L } from "./track.ts";
type Rival = {
  id: number;
  hz: number;
  pan: number;
  gain: number;
  cutoff: number;
};
type State = {
  pack?: Rival[];
  rpm: number;
  gear: number;
  speed: number;
  gas: number;
  slip: number;
  edge: number;
  wet: boolean;
  impact: number;
  brake: number;
};

// Keep the DSP self-contained. The audio thread and Safari's legacy callback
// run identical sample code, including when opened from a local HTML file.
function engine(rate: number) {
  const tau = 2 * Math.PI,
    clip = (v: number) => Math.min(1, Math.max(0, v));
  const ease = (seconds: number) => 1 - Math.exp(-1 / (seconds * rate));
  const snap = ease(0.0007),
    hush = ease(0.002),
    fast = ease(0.008),
    follow = ease(0.022),
    settle = ease(0.05),
    slow = ease(0.19),
    release = ease(0.095);
  const pole = (hz: number) => 1 - Math.exp((-tau * hz) / rate);
  const airCut = pole(1250),
    raspCut = pole(6500),
    windCut = pole(215),
    rumbleCut = pole(74),
    mistCut = pole(4300);
  let seed = 782347;
  const noise = () => {
    seed = (Math.imul(1664525, seed) + 1013904223) | 0;
    return seed / 2147483648;
  };
  // The engine is a phase-locked bank of firing harmonics (rpm/20 Hz, a V6's
  // three firings per turn). Even harmonics take over as revs and load rise, so
  // the pitch climbs an octave into a V10-style shriek; fixed exhaust
  // resonances make the harmonics sing as they sweep through them.
  const tilt = Float64Array.from({ length: 48 }, (_, k) => (k ? k ** -0.25 : 0));
  const voice = () => ({ phase: 0, n: 1, amp: new Float64Array(48) });
  type Voice = ReturnType<typeof voice>;
  function shape(v: Voice, f0: number, decay: number, scream: number) {
    const odd = 0.62 - 0.32 * scream,
      body = 0.85 - 0.4 * scream;
    let total = 1e-9,
      k = 1;
    for (; k < 48 && k * f0 < 8500; k++) {
      const f = k * f0;
      const a =
        tilt[k] *
        Math.exp(-f / decay) *
        (f / (f + 150)) *
        Math.min(1, (8500 - f) / 1500) *
        (1 +
          0.9 / (1 + ((f - 1400) / 350) ** 2) +
          0.7 / (1 + ((f - 3000) / 550) ** 2) +
          0.6 / (1 + ((f - 4700) / 800) ** 2)) *
        (k === 1 ? body : k % 2 ? odd : 1);
      v.amp[k] = a;
      total += a * a;
    }
    v.n = k;
    const norm = 1 / Math.sqrt(total);
    for (let j = 1; j < k; j++) v.amp[j] *= norm;
  }
  // sin(k*theta) by the Chebyshev recurrence: two trig calls per sample.
  function tone(v: Voice) {
    const th = tau * v.phase,
      c = 2 * Math.cos(th);
    let prev = 0,
      cur = Math.sin(th),
      sum = 0;
    for (let k = 1; k < v.n; k++) {
      sum += v.amp[k] * cur;
      const next = c * cur - prev;
      prev = cur;
      cur = next;
    }
    return sum;
  }
  const car = voice();
  let rpm = 3500,
    speed = 0,
    gas = 0,
    weight = 0,
    gear = 1,
    gate = 1,
    kick = 1,
    burst = 0,
    bank = 1,
    side = 0,
    jitter = 0,
    lope = 0;
  let turbo = 0,
    spool = 0,
    mguk = 0,
    scrub = 0,
    vibration = 0,
    cut = 0,
    duck = 1,
    bark = 0,
    blip = 0,
    lift = 0,
    crackle = 0,
    thump = 0;
  let wind = 0,
    road = 0,
    air = 0,
    rasp = 0,
    mist = 0,
    impact = 0,
    prevHit = 0,
    grip = 0,
    grass = 0,
    gravel = 0,
    kerb = 0;
  let s: State = {
    rpm: 3500,
    gear: 1,
    speed: 0,
    gas: 0,
    brake: 0,
    slip: 0,
    edge: 0,
    wet: false,
    impact: 0,
  };
  // Rivals use the same harmonic voice; each keeps its own phase so pitches
  // never cross over when the pack reorders.
  const nearby = Array.from({ length: 4 }, () => ({
    ...voice(),
    id: -1,
    hz: 240,
    target: 240,
    cutoff: 2000,
    gain: 0,
    level: 0,
    pan: 0,
    side: 0,
  }));
  const fade = ease(0.045);
  function mixRivals(l: Float32Array, r: Float32Array) {
    for (const v of nearby) {
      if (v.gain === 0 && v.level < 0.0001) continue;
      for (let i = 0; i < l.length; i++) {
        v.hz += (v.target - v.hz) * follow;
        v.level += (v.gain - v.level) * fade;
        v.side += (v.pan - v.side) * follow;
        if ((i & 63) === 0) shape(v, v.hz, v.cutoff, clip(v.hz / 650));
        v.phase += v.hz / rate;
        if (v.phase >= 1) v.phase -= 1;
        const x = tone(v) * v.level * 0.8;
        l[i] += x * (1 - v.side);
        r[i] += x * (1 + v.side);
      }
    }
  }
  function set(next: State) {
    if (next.gear !== gear) {
      if (next.gear > gear) cut = 0.04;
      else blip = 0.09;
      gear = next.gear;
      thump = 0.6;
    }
    if (next.gas < s.gas && gas - next.gas > 0.055 && rpm > 5900) lift = 0.29;
    if (next.impact > prevHit + 0.03) impact = Math.max(impact, next.impact);
    prevHit = next.impact;
    for (const v of nearby) v.gain = 0;
    if (next.pack)
      for (const a of next.pack) {
        const v =
          nearby.find((v) => v.id === a.id) ??
          nearby.find((v) => v.level < 0.0001 && !v.gain);
        if (!v) continue;
        if (v.id !== a.id) {
          v.id = a.id;
          v.hz = a.hz;
          v.side = a.pan;
        }
        v.pan = a.pan;
        v.gain = a.gain;
        v.target = a.hz;
        v.cutoff = a.cutoff;
      }
    s = next;
  }
  function process(l: Float32Array, r: Float32Array) {
    const atGrass = +(s.edge > 9.4 && s.edge < 16),
      atGravel = +(s.edge >= 16),
      atKerb = +(s.edge >= 7.65 && s.edge <= 9.4);
    const sliding = clip((s.slip - 0.72) * 0.87) * clip(s.speed / 12);
    for (let i = 0; i < l.length; i++) {
      const n = noise(),
        m = noise();
      wind += (n - wind) * windCut;
      road += (m - road) * rumbleCut;
      air += (n - air) * airCut;
      mist += (m - mist) * mistCut;
      rasp += (n - rasp) * raspCut;
      speed += (s.speed - speed) * follow;
      grip += (sliding - grip) * follow;
      kerb += (atKerb - kerb) * fast;
      grass += (atGrass - grass) * fast;
      gravel += (atGravel - gravel) * fast;
      gas += (s.gas - gas) * fast;
      // Upshifts cut the sparks for 40 ms (engine gated to -29 dB), then the
      // engine barks back in; downshifts blip the throttle ~2000 rpm.
      if (cut > 0 && (cut -= 1 / rate) <= 0) {
        cut = 0;
        bark = 1;
      }
      blip = Math.max(0, blip - 1 / rate);
      lift = Math.max(0, lift - 1 / rate);
      const load = cut > 0 ? 0.04 : blip > 0 ? 0.95 : gas;
      weight += (load - weight) * fast;
      duck += ((cut > 0 ? 0.035 : 1) - duck) * hush;
      bark *= 1 - settle;
      rpm +=
        (s.rpm + 2100 * Math.sin((Math.PI * blip) / 0.09) - rpm) *
        (blip || cut ? fast : follow);
      const rev = rpm / 14000,
        velocity = speed / 90;
      if ((i & 63) === 0)
        shape(
          car,
          rpm / 20,
          1200 + 5000 * weight * (0.4 + 0.6 * rev),
          clip((rpm - 5000) / 8000) * (0.4 + 0.6 * weight),
        );
      // Idle lopes: a slow 2.3 Hz sway in pitch and level below 6000 rpm.
      const idle = clip((6000 - rpm) / 2000) * (1 - weight);
      lope += 2.3 / rate;
      lope -= Math.floor(lope);
      const sway = idle * Math.sin(tau * lope);
      car.phase += (rpm * (1 + jitter + 0.025 * sway)) / (20 * rate);
      if (car.phase >= 1) {
        car.phase -= 1;
        burst = 0.6 + 0.4 * noise();
        bank = -bank;
        // Banks never match and no two combustions are alike: a half-order
        // growl plus cycle-to-cycle spread, so the bank never reads as an organ.
        kick = 1 + 0.08 * bank + noise() * (0.07 + 0.15 * (1 - weight));
        jitter = noise() * (0.001 + 0.008 * (1 - weight));
        // Off throttle the engine misfires into a thin burble and crackles.
        if (weight < 0.12 && noise() > 0.3) kick *= 0.35;
        // Limiter: one bank's sparks are trimmed, a hard rhythmic edge.
        if (rpm > 13950 && bank > 0) kick *= 0.6;
        if (weight < 0.15 && rpm > 6500 && noise() > 0.985 - 0.1 * lift)
          crackle = 1;
      }
      gate += (kick - gate) * snap;
      side += (bank - side) * snap;
      burst *= 1 - snap * 1.75;
      // Combustion blowdown: a 1.2-6.5 kHz noise burst on every firing adds
      // rasp, mostly under load and in the bark after a shift.
      const motor =
        (tone(car) * 0.3 +
          (rasp - air) * burst * (0.03 + 0.12 * weight + 0.2 * bark)) *
        gate *
        duck *
        (1 + 0.35 * bark) *
        (0.36 + 0.64 * weight) *
        (0.7 + 0.4 * rev) *
        (1 - idle * (0.45 + 0.2 * sway));
      // Hybrid layer: MGU-H/turbo whistle lags the throttle and sags on every
      // shift; MGU-K whine follows road speed, loudest when harvesting.
      const boost = (0.2 + 0.8 * weight) * rev;
      spool += (boost - spool) * (boost < spool ? release : slow);
      turbo += (2400 + spool * 3600) / rate;
      mguk += (speed * 38) / rate;
      scrub += (865 + 240 * grip + 140 * air + 85 * n) / rate;
      vibration += (speed * 4.5) / rate;
      turbo -= Math.floor(turbo);
      mguk -= Math.floor(mguk);
      scrub -= Math.floor(scrub);
      vibration -= Math.floor(vibration);
      const whine =
        Math.sin(tau * turbo) * spool * spool * (0.007 + 0.021 * duck) +
        Math.sin(tau * mguk) * velocity * (0.016 + 0.024 * s.brake);
      const squeal =
        grip * (0.095 * Math.sin(tau * scrub) * (0.73 + wind) + 0.15 * air);
      const motion = clip(speed / 8);
      const surface =
        motion *
        (kerb * (0.18 * Math.sin(tau * vibration) + 0.51 * road) +
          grass * (0.7 * road + 0.22 * air) +
          gravel * (0.9 * road + 0.4 * mist));
      const tyres =
        squeal +
        surface +
        velocity * (s.wet ? 0.185 : 0.043) * (mist - road) +
        s.brake * velocity * 0.16 * air;
      const blast =
        impact * (road * 5.4 + mist * 0.64 + air * 0.53) +
        thump * (road * 1.68 + 0.22 * mist);
      thump *= 1 - fast * 0.44;
      impact *= 1 - release;
      crackle *= 1 - fast;
      const stream = velocity * velocity * (wind * 0.26 + air * 0.06);
      const centre =
        motor + crackle * (air + 0.25 * n) + whine + tyres + blast + stream;
      // Each exhaust bank leans to its own side, so the engine has width
      // while the mono sum stays clean; the air rush is band-limited, not hiss.
      const stereo = 0.03 * velocity * (air - mist) + 0.25 * side * motor;
      l[i] = centre + stereo;
      r[i] = centre - stereo;
    }
    mixRivals(l, r);
    for (let i = 0; i < l.length; i++) {
      l[i] /= Math.sqrt(1 + l[i] * l[i]);
      r[i] /= Math.sqrt(1 + r[i] * r[i]);
    }
  }
  return { set, process };
}


export class RaceAudio {
  private ctx?: AudioContext;
  private processor?: AudioWorkletNode;
  private local?: ReturnType<typeof engine>;
  private master?: GainNode;
  private active = false;
  private state?: State;
  private async attach(ctx: AudioContext, out: GainNode) {
    try {
      if (!ctx.audioWorklet) throw Error();
      const module = `class Motor extends AudioWorkletProcessor{
       constructor(){super();this.dsp=(${engine.toString()})(sampleRate);this.port.onmessage=e=>this.dsp.set(e.data)}
       process(_,outputs){this.dsp.process(outputs[0][0],outputs[0][1]);return true}
     }
     registerProcessor("race-motor",Motor)`;
      const url = URL.createObjectURL(
        new Blob([module], { type: "application/javascript" }),
      );
      try {
        await ctx.audioWorklet.addModule(url);
      } finally {
        URL.revokeObjectURL(url);
      }
      this.processor = new AudioWorkletNode(ctx, "race-motor", {
        numberOfInputs: 0,
        numberOfOutputs: 1,
        outputChannelCount: [2],
      });
      this.processor.connect(out);
      if (this.state) this.processor.port.postMessage(this.state);
    } catch {
      const local = (this.local = engine(ctx.sampleRate));
      const node = ctx.createScriptProcessor(2048, 0, 2);
      node.onaudioprocess = ({ outputBuffer: b }) =>
        local.process(b.getChannelData(0), b.getChannelData(1));
      node.connect(out);
      if (this.state) local.set(this.state);
    }
  }
  start() {
    this.active = true;
    try {
      if (!this.ctx) {
        const ctx = (this.ctx = new AudioContext());
        const out = (this.master = ctx.createGain());
        out.gain.value = 0;
        out.connect(ctx.destination);
        void this.attach(ctx, out).catch(() => {});
      }
      void this.ctx.resume().catch(() => {});
      this.master!.gain.setTargetAtTime(0.86, this.ctx.currentTime, 0.018);
    } catch {
      /* Driving remains available without audio hardware. */
    }
  }
  pause() {
    this.rivals = [];
    this.active = false;
    const ctx = this.ctx;
    if (!ctx) return;
    this.master!.gain.setTargetAtTime(0, ctx.currentTime, 0.009);
    setTimeout(() => {
      if (!this.active) void ctx.suspend().catch(() => {});
    }, 80);
  }
  private rivals: Rival[] = [];
  pack(p: Car, bots: { s: number; d: number; v: number }[], elapsed: number) {
    const rivals: Rival[] = (this.rivals = []);
    if (!this.active || !bots.length) return;
    const ratios = [29, 39, 49, 59, 69, 78, 88, 100];
    const heading = p.yaw || 0,
      forward = Math.cos(heading),
      side = Math.sin(heading);
    for (let id = 0; id < bots.length; id++) {
      const b = bots[id];
      let dz = b.s - p.s;
      dz -= Math.round(dz / L) * L;
      if (Math.abs(dz) > 62) continue;
      const dx = b.d - p.d,
        range = Math.hypot(dz, dx, 1.8);
      const radial = ((b.v - p.v * forward) * dz - p.v * side * dx) / range;
      const doppler = 343 / (343 + Math.max(-90, Math.min(90, radial)));
      const ratio = ratios.find((v) => v > b.v) ?? 100;
      const grid = elapsed < 1.3;
      const blip = Math.sin(elapsed * (7.4 + id * 0.08) + id * 4.73);
      const rpm = Math.max(
        grid ? 6400 + 1650 * blip : 3900,
        (b.v / ratio) * 12800,
      );
      const pan = (0.76 * (dx * forward - dz * side)) / range;
      const gain =
        ((grid ? 0.205 : 0.32) * Math.max(0, 1 - range / 62)) /
        (1 + range * 0.115);
      if (gain > 0.002)
        rivals.push({
          id,
          hz: (rpm * doppler * (1 + 0.009 * Math.sin(id * 17))) / 20,
          pan,
          gain,
          cutoff: 900 + 2400 / (1 + range * 0.075),
        });
    }
    rivals.sort((a, b) => b.gain - a.gain);
    if (rivals.length > 3) rivals.length = 3;
  }
  update(p: Car, wet: boolean) {
    if (!this.active) return;
    const state = (this.state = {
      pack: this.rivals,
      rpm: p.rpm,
      gas: p.gas,
      brake: p.brake,
      gear: p.gear,
      speed: Math.abs(p.v),
      slip: Math.abs(p.slip),
      edge: Math.abs(p.d),
      impact: p.impact || 0,
      wet,
    });
    this.processor?.port.postMessage(state);
    this.local?.set(state);
  }
}
