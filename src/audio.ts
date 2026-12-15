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
    release = ease(0.095);
  const pole = (hz: number) => 1 - Math.exp((-tau * hz) / rate);
  const airCut = pole(1250),
    windCut = pole(215),
    rumbleCut = pole(74),
    mistCut = pole(4300),
    dcCut = pole(45),
    toneCut = pole(650),
    hissCut = pole(3500),
    bodyTune = 2 * Math.sin((Math.PI * 430) / rate);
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
  const left = pipe(0.00267, -0.55, 4600),
    right = pipe(0.00296, -0.54, 4450),
    collector = pipe(0.0018, 0.42, 5400);
  const airbox = pipe(0.0037, 0.52, 2900),
    reflectionL = pipe(0.0127, 0.26, 3200),
    reflectionR = pipe(0.0173, 0.25, 3500);
  // Rapid cylinder blowdown followed by a longer rarefaction tail.
  const impulse = new Float32Array(Math.ceil(0.002 * rate));
  for (let i = 0; i < impulse.length; i++) {
    const t = (i / rate) * 1000;
    impulse[i] =
      (1 - Math.exp(-t * 52)) *
      (2.3 * Math.exp(-t * 8.8) - 0.61 * Math.exp(-t * 2.55));
  }
  let seed = 782347;
  const noise = () => {
    seed = (Math.imul(1664525, seed) + 1013904223) | 0;
    return seed / 2147483648;
  };
  // Each blowdown is turbulent: the pulse carries its own burst of noise,
  // and combustion timing scatters by up to 0.2 ms, smearing the top end.
  const blowdown = (i: number, grit: number) =>
    i >= 0 && i < impulse.length ? impulse[i] * (1 + grit) : 0;
  const scatter = () => -Math.round((noise() + 1) * rate * 0.0001);
  const cylinders = [1, 0.8, 0.96, 0.86, 1.02, 0.73];
  let rpm = 3500,
    speed = 0,
    gas = 0,
    gear = 1,
    fire = 0,
    cylinder = 0,
    amp = 0,
    index = 0,
    variation = 0;
  let turbo = 0,
    spool = 0,
    gears = 0,
    scrub = 0,
    vibration = 0,
    cut = 0,
    blip = 0,
    lift = 0,
    crackle = 0,
    thump = 0;
  let wind = 0,
    road = 0,
    air = 0,
    mist = 0,
    dc = 0,
    tone = 0,
    hiss = 0,
    body = 0,
    bodyLow = 0,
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
  // A small pool of independent combustion pulse trains. Each exhaust's phase
  // stays with its driver as the order changes, avoiding crossovers in pitch.
  const nearby = Array.from({ length: 4 }, (_, i) => ({
    id: -1,
    hz: 240,
    target: 240,
    phase: i * 0.19,
    amp: 0,
    idx: impulse.length,
    low: 0,
    dc: 0,
    cutoff: 0,
    filter: 0,
    tone: 0,
    variation: 0,
    bank: 0,
    gain: 0,
    level: 0,
    pan: 0,
    side: 0,
    pipe: pipe(0.0029 + i * 0.00015, -0.5, 2900),
  }));
  const fade = ease(0.045);
  function mixRivals(l: Float32Array, r: Float32Array) {
    for (const v of nearby) {
      if (v.gain === 0 && v.level < 0.0001) continue;
      for (let i = 0; i < l.length; i++) {
        v.hz += (v.target - v.hz) * follow;
        v.level += (v.gain - v.level) * fade;
        v.side += (v.pan - v.side) * follow;
        v.filter += (v.cutoff - v.filter) * follow;
        v.phase += (v.hz * (1 + v.variation)) / rate;
        if (v.phase >= 1) {
          v.phase -= 1;
          v.bank = (v.bank + 1) % 6;
          v.amp = cylinders[v.bank] * (0.9 + noise() * 0.23);
          v.variation = noise() * 0.021;
          v.idx = scatter();
        }
        const pulse = blowdown(v.idx++, noise()) * v.amp + noise() * 0.05;
        v.low += (pulse + 0.66 * v.pipe(pulse) - v.low) * v.filter;
        v.tone += (v.low - v.tone) * toneCut;
        const voice = v.tone + 0.3 * (v.low - v.tone);
        v.dc += (voice - v.dc) * dcCut;
        const x = (voice - v.dc) * v.level;
        l[i] += x * (1 - v.side);
        r[i] += x * (1 + v.side);
      }
    }
  }
  function set(next: State) {
    if (next.gear !== gear) {
      if (next.gear > gear) cut = 0.052;
      else blip = 0.077;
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
      const load = cut > 0 ? 0.03 : blip > 0 ? 0.91 : gas;
      rpm += (s.rpm + blip * 9300 - rpm) * (blip || cut ? fast : follow);
      const rev = rpm / 14000,
        velocity = speed / 90;
      // A six cylinder four-stroke fires once every 120 crank degrees.
      fire += (rpm / (20 * rate)) * (1 + variation + 0.016 * wind);
      if (fire >= 1) {
        fire -= 1;
        index = scatter();
        cylinder = (cylinder + 1) % 6;
        variation = noise() * (0.005 + 0.024 * (1 - load));
        amp =
          cylinders[cylinder] *
          (0.33 + 0.79 * load) *
          (0.71 + 0.33 * rev) *
          (1 + noise() * (0.08 + 0.21 * (1 - load)));
        if (cut > 0.01 || (rpm > 13950 && noise() > 0.05)) amp *= 0.08;
        if (lift > 0 && noise() > 1 - 0.38 * lift) crackle = 0.67;
        if (load < 0.09 && noise() > 0.55) amp *= 0.23;
      }
      const pressure = blowdown(index++, 1.2 * m) * amp;
      const a = left(cylinder % 2 ? pressure : 0),
        b = right(cylinder % 2 ? 0 : pressure);
      const turbulence =
        (air * 0.19 + (n - air) * 0.025) * (0.16 + 0.87 * load) * (0.37 + rev);
      const exhaust =
        pressure + 0.63 * (a + b) + turbulence + crackle * (air + 0.27 * n);
      const throat = collector(exhaust);
      const induction = airbox(pressure + 0.33 * air * load);
      // Tailpipe body resonance, a broad peak under the firing frequency.
      bodyLow += body * bodyTune;
      body += (exhaust - bodyLow - 0.6 * body) * bodyTune;
      const motor = exhaust + 0.58 * throat + 0.45 * induction + 1.1 * body;
      dc += (motor - dc) * dcCut;
      const hot = (motor - dc) * 1.85;
      const engineTone = hot / Math.sqrt(1 + hot * hot);
      // Exhaust tilt: about -6 dB/octave above the firing frequency, opening
      // up a little with throttle, then rolling off again over the top.
      tone += (engineTone - tone) * toneCut;
      hiss += (engineTone - hiss) * hissCut;
      const voice = tone + (0.12 + 0.1 * load) * (hiss - tone);
      spool += ((0.22 + 0.78 * load) * rev - spool) * slow;
      turbo += (1100 + spool * 2770 + 60 * air) / rate;
      gears += (rpm * 0.143 + 125 * wind) / rate;
      scrub += (865 + 240 * grip + 140 * air + 85 * n) / rate;
      vibration += (speed * 4.5) / rate;
      turbo -= Math.floor(turbo);
      gears -= Math.floor(gears);
      scrub -= Math.floor(scrub);
      vibration -= Math.floor(vibration);
      const whine =
        Math.sin(tau * turbo) * spool * 0.012 +
        Math.sin(tau * gears) * velocity * (0.052 - 0.027 * load);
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
      const stream = velocity * velocity * (wind * 0.59 + air * 0.135);
      const centre =
        0.72 * voice +
        whine +
        tyres +
        blast +
        stream +
        lift * 0.54 * (mist - air);
      const stereo = 0.05 * (a - b) + 0.025 * velocity * (n - m);
      const x = centre + stereo + reflectionL(centre) * 0.19,
        y = centre - stereo + reflectionR(centre) * 0.21;
      l[i] = x;
      r[i] = y;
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
