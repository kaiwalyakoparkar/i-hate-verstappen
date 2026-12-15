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
  const fast = ease(0.008),
    follow = ease(0.022),
    slow = ease(0.19),
    release = ease(0.095),
    fade = ease(0.045);
  const pole = (hz: number) => 1 - Math.exp((-tau * hz) / rate);
  const airCut = pole(1250),
    windCut = pole(215),
    rumbleCut = pole(74),
    mistCut = pole(4300),
    mouth = pole(1100);
  // A tube with a lossy reflection at its far end: an all-pole comb, so it adds
  // resonances without carving deep notches into the firing harmonics.
  function pipe(seconds: number, feedback: number, frequency: number) {
    const ring = new Float32Array(Math.max(2, Math.round(rate * seconds))),
      cut = pole(frequency);
    let head = 0,
      low = 0;
    return (x: number) => {
      const v = ring[head];
      low += (v - low) * cut;
      ring[head] = x + low * feedback;
      if (++head === ring.length) head = 0;
      return v;
    };
  }
  let seed = 782347;
  const noise = () => {
    seed = (Math.imul(1664525, seed) + 1013904223) | 0;
    return seed / 2147483648;
  };
  // Cylinder blowdown: the impulse response of three real poles (65 us decay,
  // 25 us rise, 20 us onset). The third pole rounds the onset, so the pulse
  // spectrum falls 18 dB/oct and almost nothing folds back over Nyquist.
  // Partial fractions: 1/((1+s t1)(1+s t2)(1+s t3)) has the unit-area response
  // h(t) = sum_i t_i e^(-t/t_i) / ((t_i - t_j)(t_i - t_k)); each term is kept
  // as [per-sample decay, weight], weights scaled to a 120 us area (peak ~0.9).
  const shape = [0.000065, 0.000025, 0.00002].map((t, i, all) => {
    const [u, v] = all.filter((_, j) => j !== i);
    return [Math.exp(-1 / (t * rate)), (0.00012 * t) / ((t - u) * (t - v))];
  });
  // Exhaust path: a short collector cavity lifts the top end, the tailpipe adds
  // formants every ~1.7 kHz through the rasp band. Tuned (offline linear model)
  // so no firing harmonic sits in a deep notch anywhere in the rev range.
  // Call once per sample; amp > 0 fires a pulse that started `late` samples ago
  // (0-1), so firings land between samples and the upper harmonics stay sharp.
  function voice(tail: number) {
    const collector = pipe(0.00015, 0.35, 7000),
      tailpipe = pipe(tail, 0.3, 5200),
      pulse = [0, 0, 0],
      turbine = [0, 0, 0, 0, 0, 0, 0, 0];
    let flow = 0;
    return (amp: number, late: number) => {
      if (amp)
        for (let k = 0; k < 3; k++)
          pulse[k] += amp * shape[k][1] * shape[k][0] ** late;
      let p = 0;
      for (let k = 0; k < 3; k++) {
        p += pulse[k];
        pulse[k] *= shape[k][0];
      }
      const q = tailpipe(collector(p));
      // The tailpipe mouth radiates dQ/dt below ka = 1 (~1.1 kHz for a 10 cm
      // pipe) and flat above, so the low firing harmonics come out weak: a
      // one-pole high-pass. It also blocks DC.
      flow += (q - flow) * mouth;
      // The turbine smears each pulse over ~0.2 ms: four first-order
      // all-passes (a = -0.6, [input, output] pairs) shift phase only, so the
      // harmonic levels are untouched but the crest factor drops ~3.5 dB.
      let y = q - flow;
      for (let k = 0; k < 8; k += 2) {
        const o = turbine[k] - 0.6 * (y - turbine[k + 1]);
        turbine[k] = y;
        turbine[k + 1] = o;
        y = o;
      }
      return y;
    };
  }
  // Equal-length headers into one turbine and tailpipe, as on the V6 hybrid.
  const car = voice(0.0006);
  const cylinders = [1, 0.97, 1.02, 0.98, 1.01, 0.96];
  let rpm = 3500,
    speed = 0,
    gas = 0,
    gear = 1,
    cylinder = 0,
    variation = 0,
    phase = 0,
    lope = 0;
  let turbo = 0,
    spool = 0,
    mguk = 0,
    scrub = 0,
    vibration = 0,
    cut = 0,
    blip = 0,
    lift = 0,
    crackle = 0,
    surge = 0;
  let wind = 0,
    road = 0,
    hiss = 0,
    air = 0,
    mist = 0,
    tone = 0,
    last = 0,
    before = 0,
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
  // A six cylinder four-stroke fires once every 120 crank degrees.
  function firing(load: number, rpm: number) {
    cylinder = (cylinder + 1) % 6;
    variation = noise() * (0.0004 + 0.01 * (1 - load));
    let a =
      cylinders[cylinder] *
      (0.3 + 0.7 * load) *
      (0.72 + (0.36 * rpm) / 14000) *
      (1 + noise() * (0.03 + 0.12 * (1 - load)));
    if (cut > 0) a *= 0.04;
    else a *= 1 + 0.35 * surge;
    // Limiter: one bank loses its spark every other firing, a hard rpm/40 buzz.
    if (rpm > 13950 && cylinder % 2) a *= 0.55;
    // Overrun: fuel is cut, so most strokes only pump and a few afterfire
    // (unburnt fuel popping in the hot exhaust). Idle keeps firing.
    if (load < 0.1 && rpm > 6000) {
      if (noise() > 0.55) a *= 0.25;
      if (noise() > 0.94 - 0.4 * lift) {
        a *= 2.4;
        crackle = 0.5;
      }
    }
    return a;
  }
  // Rivals run the same exhaust voice. Each keeps its pulse train as the
  // running order changes, avoiding crossovers in pitch.
  const nearby = Array.from({ length: 4 }, (_, i) => ({
    id: -1,
    hz: 240,
    target: 240,
    phase: 0,
    low: 0,
    cutoff: 0,
    filter: 0,
    gain: 0,
    level: 0,
    pan: 0,
    side: 0,
    voice: voice(0.00057 + i * 0.00002),
  }));
  function mixRivals(l: Float32Array, r: Float32Array) {
    for (const v of nearby) {
      if (v.gain === 0 && v.level < 0.0001) continue;
      for (let i = 0; i < l.length; i++) {
        v.hz += (v.target - v.hz) * follow;
        v.level += (v.gain - v.level) * fade;
        v.side += (v.pan - v.side) * follow;
        v.filter += (v.cutoff - v.filter) * follow;
        const step = v.hz / rate;
        let amp = 0;
        if ((v.phase += step) >= 1) {
          v.phase -= 1;
          amp = 1 + noise() * 0.04;
        }
        v.low += (v.voice(amp, v.phase / step) - v.low) * v.filter;
        const x = v.low * v.level * 4.8;
        l[i] += x * (1 - v.side);
        r[i] += x * (1 + v.side);
      }
    }
  }
  function set(next: State) {
    if (next.gear !== gear) {
      // Up: a seamless-shift torque cut. Down: a throttle blip that spins the
      // engine ~2100 rpm up, then a bark and a few pops as the clutch bites.
      if (next.gear > gear) cut = 0.045;
      else {
        blip = 0.08;
        lift = 0.45;
      }
      gear = next.gear;
      surge = 1;
    }
    if (next.gas < s.gas && gas - next.gas > 0.055 && rpm > 5900) lift = 0.35;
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
          v.filter = pole(a.cutoff);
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
      // Two poles, so tyre and wind noise stay out of the engine's top octaves.
      hiss += (n - hiss) * airCut;
      air += (hiss - air) * airCut;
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
      // The surge holds through a cut or blip, then decays (~95 ms) as the
      // re-attack bark.
      if (!cut && !blip) surge *= 1 - release;
      const load = cut > 0 ? 0.03 : blip > 0 ? 0.7 : Math.max(gas, 0.6 * surge);
      const target = blip
        ? Math.max(s.rpm, Math.min(13900, s.rpm + 2100))
        : s.rpm;
      rpm += (target - rpm) * (blip || cut ? fast : follow);
      const rev = rpm / 14000;
      const velocity = speed / 90;
      // Idle hunts: a slow 2.3 Hz sway in pitch and strength, gone above 6.5k.
      lope += 2.3 / rate;
      lope -= Math.floor(lope);
      const sway =
        Math.sin(tau * lope) * clip((6500 - rpm) / 2000) * (1 - load);
      const step = (rpm / (20 * rate)) * (1 + variation + 0.025 * sway);
      let amp = 0;
      if ((phase += step) >= 1) {
        phase -= 1;
        amp = firing(load, rpm) * (1 + 0.3 * sway);
      }
      const exhaust = car(amp, phase / step);
      // Kept linear: a waveshaper here flattens the pulse peaks (dulling the
      // rasp) and aliases above 10 kHz. Load sets the brightness instead: a
      // one-pole from ~2 kHz on overrun to ~13 kHz at full throttle. A [1 2 1]
      // FIR then clears the top octave, where any residual aliasing sits.
      tone += (exhaust - tone) * (0.23 + 0.6 * load);
      const engineTone = (tone + 2 * last + before) / 4;
      before = last;
      last = tone;
      spool += ((0.22 + 0.78 * load) * rev - spool) * slow;
      turbo += (2600 + spool * 3400) / rate;
      mguk += (240 + speed * 34) / rate;
      scrub += (865 + 240 * grip + 140 * air + 85 * n) / rate;
      vibration += (speed * 4.5) / rate;
      turbo -= Math.floor(turbo);
      mguk -= Math.floor(mguk);
      scrub -= Math.floor(scrub);
      vibration -= Math.floor(vibration);
      // MGU-H whistle with boost. MGU-K whine with road speed, its level set by
      // motor current: it drops in the shift cut and peaks when harvesting.
      const whine =
        Math.sin(tau * turbo) * spool * spool * 0.022 +
        Math.sin(tau * mguk) *
          velocity *
          (0.02 * (0.2 + 0.8 * load) + 0.025 * s.brake);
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
        velocity * (s.wet ? 0.185 * (mist - road) : 0.015 * (air - road)) +
        s.brake * velocity * 0.05 * air;
      const blast = impact * (road * 5.4 + mist * 0.64 + air * 0.53);
      impact *= 1 - release;
      crackle *= 1 - fast;
      const stream = velocity * velocity * (wind * 0.3 + air * 0.03);
      const centre =
        1.45 * engineTone +
        whine +
        tyres +
        blast +
        stream +
        crackle * 0.35 * air;
      const stereo = 0.15 * velocity * (wind - road);
      l[i] = centre + stereo;
      r[i] = centre - stereo;
    }
    mixRivals(l, r);
    // Master limiter: nearly transparent below 0.5, soft towards 1 above.
    for (let i = 0; i < l.length; i++) {
      l[i] /= Math.sqrt(Math.sqrt(1 + l[i] ** 4));
      r[i] /= Math.sqrt(Math.sqrt(1 + r[i] ** 4));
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
          cutoff: 1200 + 4200 / (1 + range * 0.075),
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
