let context: AudioContext | undefined,
  last = -9;
export function armLights(sound: boolean) {
  last = -9;
  if (sound)
    try {
      context ??= new AudioContext();
      void context.resume().catch(() => {});
    } catch {}
}
export function lights(t: number, sound: boolean) {
  // Online races sit on the grid with dark lamps before the countdown.
  const phase = t >= 0.85 ? 4 : t >= 0 ? 3 : t < -3 ? -1 : Math.floor(t + 3);
  if (phase === last) return;
  last = phase;
  const el = document.getElementById("launch")!;
  el.textContent =
    phase === 4 ? "" : phase === 3 ? "GO" : phase < 0 ? "ON THE GRID" : String(3 - phase);
  el.classList.toggle("green", phase === 3);
  el.classList.toggle("grid", phase < 0);
  document.getElementById("lamps")!.innerHTML =
    phase >= 3
      ? ""
      : Array.from(
          { length: 5 },
          (_, i) =>
            '<div class="' + (i <= [-1, 0, 2, 4][phase + 1] ? "lit" : "") + '"></div>',
        ).join("");
  if (sound && context && phase >= 0 && phase < 4) {
    const now = context.currentTime,
      osc = context.createOscillator(),
      gain = context.createGain();
    osc.frequency.value = phase === 3 ? 1046 : 523;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.13, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(
      0.0001,
      now + (phase === 3 ? 0.56 : 0.23),
    );
    osc.connect(gain).connect(context.destination);
    osc.start(now);
    osc.stop(now + 0.6);
  }
}
