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
// Modelled on a 1.6 L V6 turbo-hybrid: three firings per crank revolution,
// a clean buzzy harmonic series, turbo/MGU-H whistle and MGU-K whine.
function engine(rate: number) {
  const tau = 2 * Math.PI,
    clip = (v: number) => Math.min(1, Math.max(0, v)),
    soft = (v: number) => v / Math.sqrt(1 + v * v),
    wrap = (v: number) => v - Math.floor(v);
  const ease = (seconds: number) => 1 - Math.exp(-1 / (seconds * rate));
  const fast = ease(0.008),
    follow = ease(0.022),
    fade = ease(0.045),
    release = ease(0.095),
    spoolRate = ease(0.35),
    popRate = ease(0.006);
  const pole = (hz: number) => 1 - Math.exp((-tau * hz) / rate);
  const airCut = pole(1250),
    windCut = pole(215),
    rumbleCut = pole(74),
    mistCut = pole(4300),
    dcCut = pole(45);
  // State-variable filter: band-pass with unity gain at its centre, or
  // two-pole low-pass.
  function svf(hz: number, q: number, low = false) {
    const g = Math.tan((Math.PI * hz) / rate),
      k = 1 / q,
      a1 = 1 / (1 + g * (g + k)),
      a2 = g * a1,
      a3 = g * a2;
    let s1 = 0,
      s2 = 0;
    return (x: number) => {
      const v3 = x - s2,
        v1 = a1 * s1 + a2 * v3,
        v2 = s2 + a2 * s1 + a3 * v3;
      s1 = 2 * v1 - s1;
      s2 = 2 * v2 - s2;
      return low ? v2 : k * v1;
    };
  }
  // Exhaust blowdown pulse: 25 us rise, 100 us decay, peak 1. It is evaluated
  // at the exact sub-sample time since firing, so the harmonics stay clean
  // up to 6 kHz instead of smearing into hiss.
  const rise = 1 / (0.000025 * rate),
    decay = 1 / (0.0001 * rate),
    span = 0.0011 * rate;
  const blow = (t: number) =>
    t < span ? (Math.exp(-t * decay) - Math.exp(-t * rise)) * 2.12 : 0;
  // One exhaust, shared by the player and the rivals: DC-blocked pulses, the
  // collector and tailpipe resonances that give the car its fixed "voice",
  // then soft saturation. The saturation uses first-order antiderivative
  // anti-aliasing: soft() is averaged over each sample interval through its
  // antiderivative sqrt(1 + x^2), so the harmonics it adds above Nyquist are
  // damped instead of folding back down into the 6-10 kHz rasp.
  function exhaust() {
    const collector = svf(1150, 1.2),
      tailpipe = svf(3400, 1.8);
    let dc = 0,
      x1 = 0,
      f1 = 1;
    return (raw: number, drive: number) => {
      dc += (raw - dc) * dcCut;
      const hp = raw - dc,
        x = (0.8 * hp + 0.7 * collector(hp) + 1.1 * tailpipe(hp)) * drive,
        f = Math.sqrt(1 + x * x),
        d = x - x1;
      const y = Math.abs(d) > 1e-5 ? (f - f1) / d : soft((x + x1) / 2);
      x1 = x;
      f1 = f;
      return y;
    };
  }
  // grit band-limits the exhaust rasp to 2-6 kHz so it never hisses on top.
  // The 4-pole Butterworth at 10 kHz keeps the top octave quiet; it cannot
  // remove aliasing, which is why the shaper itself is anti-aliased.
  const car = exhaust(),
    grit = svf(3500, 1),
    topA = svf(10000, 0.54, true),
    topB = svf(10000, 1.31, true);
  let seed = 782347;
  const noise = () => {
    seed = (Math.imul(1664525, seed) + 1013904223) | 0;
    return seed / 2147483648;
  };
  // Slight cylinder-to-cylinder and bank imbalance: the V6's subtle growl.
  const cylinders = [1, 0.9, 0.97, 0.93, 1.03, 0.88];
  let rpm = 3500,
    speed = 0,
    gas = 0,
    gear = 1,
    fire = 0,
    since = 1e9,
    cylinder = 0,
    amp = 0,
    jitter = 0,
    lope = 0;
  let spool = 0,
    flow = 0,
    turbo = 0,
    mguk = 0,
    scrub = 0,
    vibration = 0,
    cut = 0,
    bark = 0,
    blip = 0,
    lift = 0,
    pop = 0,
    thump = 0;
  let wind = 0,
    road = 0,
    air = 0,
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
  // Rivals use the same blowdown pulse and exhaust, darkened by distance.
  // Each exhaust's phase stays with its driver as the order changes.
  const nearby = Array.from({ length: 4 }, (_, i) => ({
    id: -1,
    hz: 240,
    target: 240,
    phase: i * 0.19,
    since: 1e9,
    amp: 1,
    bank: 0,
    voice: exhaust(),
    tone: 0,
    cutoff: 0,
    gain: 0,
    level: 0,
    pan: 0,
    side: 0,
  }));
  function mixRivals(l: Float32Array, r: Float32Array) {
    for (const v of nearby) {
      if (v.gain === 0 && v.level < 0.0001) continue;
      for (let i = 0; i < l.length; i++) {
        v.hz += (v.target - v.hz) * follow;
        v.level += (v.gain - v.level) * fade;
        v.side += (v.pan - v.side) * follow;
        const step = v.hz / rate;
        v.since++;
        if ((v.phase += step) >= 1) {
          v.phase -= 1;
          v.since = v.phase / step;
          v.bank = (v.bank + 1) % 6;
          v.amp = 1 + (cylinders[v.bank] - 1) * 0.5 + noise() * 0.03;
        }
        v.tone += (v.voice(v.amp * blow(v.since), 1.7) - v.tone) * v.cutoff;
        const x = v.tone * v.level * 2.2;
        l[i] += x * (1 - v.side);
        r[i] += x * (1 + v.side);
      }
    }
  }
  function set(next: State) {
    if (next.gear !== gear) {
      // Seamless-shift torque cut on the way up, throttle blip on the way down.
      if (next.gear > gear) cut = 0.04;
      else blip = 0.09;
      gear = next.gear;
      thump = 0.2;
    }
    if (next.gas < s.gas && gas - next.gas > 0.055 && rpm > 5900) lift = 0.3;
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
        v.cutoff = pole(a.cutoff);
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
      speed += (s.speed - speed) * follow;
      grip += (sliding - grip) * follow;
      kerb += (atKerb - kerb) * fast;
      grass += (atGrass - grass) * fast;
      gravel += (atGravel - gravel) * fast;
      gas += (s.gas - gas) * fast;
      cut = Math.max(0, cut - 1 / rate);
      blip = Math.max(0, blip - 1 / rate);
      lift = Math.max(0, lift - 1 / rate);
      // The re-engage bark after a torque cut fades over ~45 ms.
      if (!cut) bark *= 1 - fade;
      const load = cut > 0 ? 0 : blip > 0 ? 0.85 : gas;
      rpm += (s.rpm + blip * 30000 - rpm) * (blip || cut ? fast : follow);
      const rev = rpm / 14000,
        velocity = speed / 90;
      // Idle lope: a slow 2.3 Hz sway in speed and strength below ~5.5k rpm.
      lope = wrap(lope + 2.3 / rate);
      const sway = clip((5500 - rpm) / 1500) * (1 - load) * Math.sin(tau * lope);
      // Six cylinders, four-stroke: one firing every 120 crank degrees.
      const step = (rpm / (20 * rate)) * (1 + jitter + 0.02 * sway);
      since++;
      if ((fire += step) >= 1) {
        fire -= 1;
        since = fire / step;
        cylinder = (cylinder + 1) % 6;
        // Rough combustion off-throttle only. At full load the crank phase is
        // steady: period jitter random-walks the phase and smears the top
        // harmonics into hiss.
        jitter = noise() * 0.012 * (1 - load);
        // Torque, and so each firing's strength, falls off above ~10.5k rpm.
        amp =
          (0.36 + 0.64 * load) *
          (1.3 - 0.3 * rev) *
          (1 + 0.25 * sway) *
          (1 + (cylinders[cylinder] - 1) * (1.4 - load)) *
          (1 + noise() * (0.03 + 0.1 * (1 - load)));
        if (cut > 0) {
          amp *= 0.03;
          bark = 1;
        }
        // Limiter: firing order 1-4-2-5-3-6 alternates banks, so cutting one
        // bank's sparks drops every other firing into a rough half-order buzz.
        if (rpm > 13900 && cylinder % 2) amp *= 0.35;
        if (load < 0.1 && rpm > 5500) {
          // Overrun: lean misfires, and unburnt fuel popping in the hot exhaust.
          if (noise() > 0.3 - lift) amp *= 0.25;
          if (noise() > 0.98 - 0.3 * lift) {
            pop = 1;
            amp = 1;
          }
        }
      }
      const p = amp * blow(since);
      const raw = p + grit(n) * (p * (0.15 + 0.15 * load) + pop * 0.9);
      pop *= 1 - popRate;
      const motor =
        topB(topA(car(raw, 0.65 + 1.25 * load))) * (cut ? 1 : 1 + 0.5 * bark);
      // Turbo and MGU-H whistle: pitch lags the throttle on the spool, level
      // follows exhaust flow, so it sighs away on a lift and dips in each
      // shift cut. The MGU-K whines with road speed, loudest while harvesting.
      spool += ((0.12 + 0.88 * load) * rev - spool) * spoolRate;
      flow += (load - flow) * follow;
      turbo = wrap(turbo + (2600 + 3600 * spool) / rate);
      mguk = wrap(mguk + (90 + 27 * speed) / rate);
      scrub = wrap(scrub + (865 + 240 * grip + 140 * air + 85 * n) / rate);
      vibration = wrap(vibration + (speed * 4.5) / rate);
      const hybrid =
        Math.sin(tau * turbo) * spool * spool * (0.008 + 0.022 * flow) +
        (Math.sin(tau * mguk) + 0.4 * Math.sin(2 * tau * mguk)) *
          velocity *
          (0.008 + 0.022 * s.brake + 0.008 * load);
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
        velocity * (s.wet ? 0.185 * (mist - road) : 0.03 * (air - road)) +
        s.brake * velocity * 0.07 * air;
      // Gearbox clunk is sub-bass only, so it does not fill the shift gap.
      const blast =
        impact * (road * 5.4 + mist * 0.64 + air * 0.53) + thump * road * 1.68;
      thump *= 1 - fast * 0.44;
      impact *= 1 - release;
      const stream = velocity * velocity * (wind * 0.22 + air * 0.04);
      const centre = 0.64 * motor + hybrid + tyres + blast + stream;
      // Width comes from low, decorrelated buffeting rather than white hiss.
      const stereo = 0.1 * velocity * (wind - road);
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
          cutoff: 1100 + 4200 / (1 + range * 0.08),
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
