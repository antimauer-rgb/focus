/**
 * Futuristic UI sound engine — all sounds are synthesized live with the Web Audio API.
 */
export type SoundName = "click" | "hover" | "toggle" | "online" | "chime" | "error" | "whoosh";

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let enabled = true;
let volume = 0.5;
let lastHover = 0;

function audio() {
  if (!ctx) {
    ctx = new AudioContext();
    master = ctx.createGain();
    master.gain.value = volume;
    master.connect(ctx.destination);
  }
  if (ctx.state === "suspended") void ctx.resume();
  return { ctx: ctx!, out: master! };
}

export function configureSound(opts: { enabled?: boolean; volume?: number }) {
  if (opts.enabled !== undefined) enabled = opts.enabled;
  if (opts.volume !== undefined) {
    volume = opts.volume;
    if (master) master.gain.value = volume;
  }
}

function tone(freq: number, dur: number, opts: { type?: OscillatorType; gain?: number; delay?: number; glideTo?: number; attack?: number } = {}) {
  const { ctx, out } = audio();
  const t0 = ctx.currentTime + (opts.delay ?? 0);
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = opts.type ?? "sine";
  osc.frequency.setValueAtTime(freq, t0);
  if (opts.glideTo) osc.frequency.exponentialRampToValueAtTime(opts.glideTo, t0 + dur);
  const peak = opts.gain ?? 0.2;
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(peak, t0 + (opts.attack ?? 0.004));
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g).connect(out);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

function noise(dur: number, gain: number, freq: number) {
  const { ctx, out } = audio();
  const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * dur), ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.value = freq;
  filter.Q.value = 1.4;
  const g = ctx.createGain();
  g.gain.value = gain;
  src.connect(filter).connect(g).connect(out);
  src.start();
}

export function play(name: SoundName) {
  if (!enabled || volume <= 0) return;
  try {
    switch (name) {
      case "hover": {
        const now = performance.now();
        if (now - lastHover < 60) return;
        lastHover = now;
        tone(2400, 0.035, { type: "sine", gain: 0.035 });
        break;
      }
      case "click":
        tone(1300, 0.06, { type: "triangle", gain: 0.12, glideTo: 900 });
        tone(3200, 0.03, { type: "sine", gain: 0.04 });
        break;
      case "toggle":
        tone(620, 0.07, { type: "square", gain: 0.05, glideTo: 980 });
        tone(1500, 0.05, { type: "sine", gain: 0.06, delay: 0.03 });
        break;
      case "whoosh":
        noise(0.22, 0.12, 1800);
        break;
      case "online":
        [261.63, 329.63, 392.0, 523.25].forEach((f, i) => tone(f, 0.9 - i * 0.1, { type: "sawtooth", gain: 0.035, delay: i * 0.07, attack: 0.03 }));
        tone(1046.5, 0.6, { type: "sine", gain: 0.06, delay: 0.3 });
        break;
      case "chime":
        tone(1318.5, 0.35, { type: "sine", gain: 0.1 });
        tone(1975.5, 0.5, { type: "sine", gain: 0.08, delay: 0.09 });
        break;
      case "error":
        tone(220, 0.18, { type: "square", gain: 0.06 });
        tone(174.6, 0.25, { type: "square", gain: 0.06, delay: 0.12 });
        break;
    }
  } catch {
    /* audio unavailable */
  }
}

export function useSound() {
  return play;
}
