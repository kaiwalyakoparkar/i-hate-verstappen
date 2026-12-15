import { overrunSample } from "./exhaust.ts";
import { monza } from "./monza.ts";
import type { Car } from "./sim";

import { engineSample } from "./engine-sample.ts";
import { L } from "./track.ts";
type Rival = {
  id: number;
  hz: number;
  pan: number;
  gain: number;
  cutoff: number;
};
type Loop = { pcm: Float32Array; seconds: number };
type Sample = { hz: number; motor: Loop; idle: Loop; track?: Loop; overrun?: Loop };
type State = {
  pack?: Rival[];
  pattern?: number;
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
// The engine voice is a real F1 recording (engine-sample.ts): a full-throttle
// loop whose firing frequency was flattened offline to `hz`, so resampling by
// rpm / 20 / hz sets the pitch, and the grid idle for low rpm.
function engine(rate: number) {
  const tau = 2 * Math.PI,
    clip = (v: number) => Math.min(1, Math.max(0, v));
  const ease = (seconds: number) => 1 - Math.exp(-1 / (seconds * rate));
  const fast = ease(0.008),
    follow = ease(0.022),
    snap = ease(0.0015),
    release = ease(0.095);
  const pole = (hz: number) => 1 - Math.exp((-tau * hz) / rate);
  const airCut = pole(1250),
    windCut = pole(215),
    rumbleCut = pole(74),
    mistCut = pole(4300),
    darkCut = pole(900),
    dcCut = pole(45);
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
  const reflectionL = pipe(0.0127, 0.26, 3200),
    reflectionR = pipe(0.0173, 0.25, 3500);
  // A loop buffer is periodic end to end, so any read position below `end`
  // is valid audio. Silent until load().
  const loop = ({ pcm, seconds }: Loop) => {
    const span = seconds * rate;
    return { pcm, span, end: (pcm.length + span) / 2 };
  };
  let motor = loop({ pcm: new Float32Array(64), seconds: 32 / rate }),
    idle = motor,
    hz = 500;
  const read = (b: typeof motor, p: number) => {
    const i = Math.floor(p);
    return b.pcm[i] + (b.pcm[i + 1] - b.pcm[i]) * (p - i);
  };
  const advance = (b: typeof motor, p: number, step: number) =>
    p + step >= b.end ? p + step - b.span : p + step;
  let seed = 782347;
  const noise = () => {
    seed = (Math.imul(1664525, seed) + 1013904223) | 0;
    return seed / 2147483648;
  };
  let rpm = 3500,
    speed = 0,
    gas = 0,
    gear = 1,
    fire = 0,
    pos = 16,
    idlePos = 16,
    dark = 0,
    level = 0,
    chop = 1,
    gate = 1;
  let gears = 0,
    scrub = 0,
    vibration = 0,
    cut = 0,
    blip = 0,
    lift = 0,
    cooldown = 0,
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
  // Rivals replay the same recording at their own pitch, each from its own
  // point in the loop so they never phase against the player or each other.
  const nearby = Array.from({ length: 4 }, (_, i) => ({
    id: -1,
    hz: 240,
    target: 240,
    pos: 16,
    offset: 0.23 + i * 0.19,
    low: 0,
    dc: 0,
    cutoff: 0,
    filter: 0,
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
        v.filter += (v.cutoff - v.filter) * follow;
        v.pos = advance(motor, v.pos, v.hz / hz);
        v.low += (read(motor, v.pos) - v.low) * v.filter;
        v.dc += (v.low - v.dc) * dcCut;
        const x = (v.low - v.dc) * v.level;
        l[i] += x * (1 - v.side);
        r[i] += x * (1 + v.side);
      }
    }
  }
  // Body and upper harmonics share the motor's pitch curve. The separate
  // off-throttle recording adds turbulent flow, never a triggered impact.
  let flow = motor, flowPos = 16, lowPos = 16, midPos = 16;
  let pressure = 0, flutter = 1, target = 1, cycles = 0;
  let bass = 0, throat = 0, texture = 0, breath = 0;
  const lowCut = pole(300), midCut = pole(850), textureCut = pole(540);
  const swell = ease(0.035), decay = ease(0.11), soften = ease(0.012);
  const chamber = pipe(0.0067, 0.47, 750);
  const tunnelL = pipe(0.162, 0.32, 1550);
  const tunnelR = pipe(0.207, 0.31, 1700);
  // Low octave, upper octave, flow, uneven firing, distant reflections.
  const tones = [
    [0, 0, 0, 0, 0],
    [0.72, 0.24, 0.23, 0.21, 0.14],
    [0.22, 0.64, 0.22, 0.15, 0.19],
    [0.63, 0.39, 1.02, 0.74, 0.27],
    [0.60, 0.40, 0.43, 0.34, 0.39],
  ];
  let tone = tones[3];
  // Uneven groups of firing cycles give the exhaust a rolling growl.
  // A downshift adds one rounded pulse through the same chamber and echoes.
  let rough = true, roll = 0, pulseTime = 1, pulseGain = 0, pulseHz = 0;
  const pulseCut = pole(650);
  let pulseAir = 0;
  function softPop() {
    if (pulseTime >= 0.115) return 0;
    const t = pulseTime;
    pulseTime += 1 / rate;
    if (t < 0) return 0;
    const envelope = (1 - Math.exp(-t * 520)) * Math.exp(-t * 50);
    const phase = tau * (pulseHz * t + 1.65 * (1 - Math.exp(-t * 93)));
    return pulseGain * (1 - gas) * envelope *
      (Math.sin(phase) + 0.29 * Math.sin(phase * 2) + 1.4 * pulseAir + texture);
  }
  // Keep tails alive across quick shifts without allocating in the render loop.
  let track = new Float32Array(0);
  // Keep the low note in the mix until the loaded engine takes over.
  const pickup = ease(0.16);
  let drive = 0;
  const shots = Array.from({ length: 6 }, () => ({
    p: 0, end: 0, step: 1, gain: 0, attack: 0,
  }));
  function accent(start: number, duration: number, gain: number) {
    const v = shots.find(v => v.p >= v.end);
    if (!track.length || !v) return;
    v.p = start * rate;
    v.end = Math.min(track.length - 2, v.p + duration * rate);
    v.step = 0.84 + rpm / 74000 + noise() * 0.045;
    v.gain = gain;
    v.attack = 0;
  }
  const wallL = pipe(0.084, 0.28, 2800);
  const wallR = pipe(0.119, 0.32, 2400);
  function trackside() {
    let sum = 0;
    for (let j = 0; j < shots.length; j++) {
      const v = shots[j];
      if (v.p >= v.end) continue;
      const k = Math.floor(v.p);
      const x = track[k] + (track[k + 1] - track[k]) * (v.p - k);
      v.attack = Math.min(1, v.attack + 2.6 / rate);
      const xfade = Math.min(v.attack, (v.end - v.p) * 4 / rate);
      const fade = xfade * xfade * (3 - 2 * xfade);
      sum += x * fade * v.gain * (drive * chop);
      v.p += v.step;
    }
    return sum;
  }
  function load(sample: Sample) {
    if (sample.overrun) {
      flow = loop(sample.overrun);
      flowPos = flow.end - flow.span;
    }
    if (sample.track) track = sample.track.pcm;
    hz = sample.hz;
    motor = loop(sample.motor);
    idle = loop(sample.idle);
    pos = motor.end - motor.span;
    idlePos = idle.end - idle.span;
    lowPos = midPos = pos;
    for (const v of nearby) v.pos = pos + v.offset * motor.span;
  }
  function set(next: State) {
    tone = tones[next.pattern ?? 3] ?? tones[3];
    rough = tone === tones[3];
    if (next.gas >= 0.6 && s.gas < 0.6 && cooldown <= 0) {
      if (!shots.some(v => v.p < v.end)) accent(0.06, 2.03, 0.29);
      cooldown = 0.85;
    }
    if (next.gear !== gear) {
      if (next.gear > gear) cut = 0.052;
      else {
        blip = 0.135;
        if (rough && next.speed > 9 && next.gas < 0.38 && pulseTime >= 0.115) {
          pulseTime = -0.102;
          pulseGain = 0.39 + 0.11 * clip(next.brake) + 0.06 * noise();
          pulseHz = 84 + rpm / 425 + 6 * noise();
        }
      }
      thump = next.gear > gear ? 0.6 : 0.085;
      gear = next.gear;
    }
    if (s.gas >= 0.48 && next.gas < 0.48 && rpm > 5900) {
      lift = 0.32;
    }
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
      drive += (gas - drive) * (gas > drive ? pickup : fast);
      cut = Math.max(0, cut - 1 / rate);
      blip = Math.max(0, blip - 1 / rate);
      cooldown -= 1 / rate;
      lift = Math.max(0, lift - 1 / rate);
      // A rounded throttle blip avoids a square-edged attack on the gear change.
      const match = blip > 0 ? Math.sin(Math.PI * blip / 0.135) ** 2 : 0;
      const load = cut > 0 ? 0.03 : drive + (1 - drive) * match * 0.65;
      rpm += (s.rpm + match * 755 - rpm) * (cut ? fast : follow);
      const rev = rpm / 14000,
        velocity = speed / 90;
      // Per-firing events the recording can't know about: limiter, shift
      // cut and uneven combustion on overrun.
      fire += rpm / (20 * rate);
      if (fire >= 1) {
        fire -= 1;
        gate = cut > 0.01 ? 0.4 : rpm > 13950 && noise() > 0.05 ? 0.08 : 1;
        if (--cycles <= 0) {
          cycles = 12 + Math.floor(9 * (noise() + 1));
          target = 1 + tone[3] * noise();
        }
      }
      chop += (gate - chop) * snap;
      const ratio = rpm / 20 / hz;
      pos = advance(motor, pos, ratio);
      idlePos = advance(idle, idlePos, rpm / 3500);
      const raw = read(motor, pos),
        idling = clip((6000 - rpm) / 1800);
      dark += (raw - dark) * darkCut;
      // Sustain the idle loop while rolling through a hairpin. Leave parked
      // idle and the high-RPM braking mix at their original levels.
      const rolling = clip((speed - 1) / 5);
      const floor = 0.3 + 0.2 * rolling * idling;
      level += ((floor + (1 - floor) * load) * (0.55 + 0.45 * rev) - level) * fast;
      // Played faster than recorded, darken above ~900 Hz by ratio^1.35: the
      // resampling drags the exhaust's resonances up with it, and the
      // recording itself loses ~3 dB up there from 480 to 540 Hz firing and
      // ~5 dB by 585 Hz (the scream gets purer with rpm).
      const bright = (0.35 + 0.65 * load) / Math.max(1, ratio) ** 1.35;
      const voice =
        (dark + (raw - dark) * bright) * chop * Math.sqrt(1 - idling) +
        read(idle, idlePos) * Math.sqrt(idling);
      gears += (rpm * 0.143 + 125 * wind) / rate;
      scrub += (865 + 240 * grip + 140 * air + 85 * n) / rate;
      vibration += (speed * 4.5) / rate;
      gears -= Math.floor(gears);
      scrub -= Math.floor(scrub);
      vibration -= Math.floor(vibration);
      const whine = Math.sin(tau * gears) * velocity * (0.052 - 0.027 * load);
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
      // Build exhaust pressure over a lift, then let the pipe ring out.
      // Increased brake pressure and lower revs favour the low register.
      const tail = Math.max(0.43 * rolling, clip((speed - 3) / 12) * clip((rpm - 3450) / 3400));
      const wanted = (1 - drive) * tail;
      pressure += (wanted - pressure) * (wanted > pressure ? swell : decay);
      flutter += (target - flutter) * soften;
      breath += (s.brake - breath) * swell;
      lowPos = advance(motor, lowPos, ratio * 0.25);
      midPos = advance(motor, midPos, ratio * 0.5);
      flowPos = advance(flow, flowPos, 0.52 + rev * 0.54);
      bass += (read(motor, lowPos) - bass) * lowCut;
      throat += (read(motor, midPos) - throat) * midCut;
      texture += (read(flow, flowPos) - texture) * textureCut;
      // Slightly irregular 15–30 Hz modulation follows the crank, with
      // more depth as the throttle closes. Avoid hard gating the sample.
      roll += (rpm / 480 + flutter * 1.6) / rate;
      roll -= Math.floor(roll);
      const growl = rough ? 1 + 0.32 * Math.sin(tau * roll) + 0.22 * (flutter - 1) : 1;
      pulseAir += (n - pulseAir) * pulseCut;
      const note = bass * tone[0] * (1.12 - 0.38 * rev + 0.19 * breath)
        + throat * tone[1] * (0.45 + rev * 0.68)
        + texture * tone[2] * flutter;
      const core = Math.tanh(note * (rough ? 1.83 : 1.55)) * pressure *
        (0.49 + 0.18 * match + lift * 0.34) * growl + softPop();
      const exhaust = trackside() + core + 0.36 * chamber(core);
      const stream = velocity * velocity * (wind * 0.59 + air * 0.135);
      const centre =
        voice * level +
        exhaust +
        whine +
        tyres +
        blast +
        stream +
        lift * 0.12 * (mist - air);
      const stereo = 0.042 * velocity * (n - m);
      const echo = exhaust + voice * level * velocity;
      l[i] = tunnelL(echo) * tone[4] + wallL(echo) * 0.23 + centre + stereo + reflectionL(centre) * 0.19;
      r[i] = tunnelR(echo) * tone[4] + wallR(echo) * 0.21 + centre - stereo + reflectionR(centre) * 0.21;
    }
    mixRivals(l, r);
    for (let i = 0; i < l.length; i++) {
      l[i] /= Math.sqrt(1 + l[i] * l[i]);
      r[i] /= Math.sqrt(1 + r[i] * r[i]);
    }
  }
  return { set, process, load };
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
       constructor(){super();this.dsp=(${engine.toString()})(sampleRate);this.port.onmessage=e=>e.data.motor?this.dsp.load(e.data):this.dsp.set(e.data)}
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
    const decode = async ({ seconds, mp3 }: { seconds: number; mp3: string }) => {
      const bytes = Uint8Array.from(atob(mp3), (c) => c.charCodeAt(0));
      const pcm = (await ctx.decodeAudioData(bytes.buffer)).getChannelData(0);
      return { pcm, seconds };
    };
    const sample: Sample = {
      hz: engineSample.hz,
      motor: await decode(engineSample.motor),
      idle: await decode(engineSample.idle),
      track: await decode(monza).catch(() => undefined),
      overrun: await decode(overrunSample).catch(() => undefined),
    };
    this.processor?.port.postMessage(sample);
    this.local?.load(sample);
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
  update(p: Car, wet: boolean, pattern = 3) {
    if (!this.active) return;
    const state = (this.state = {
      pack: this.rivals,
      pattern,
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
