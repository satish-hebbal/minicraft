/**
 * Procedurally synthesized sound effects via the Web Audio API
 * (V1 corrections §8) — consistent with the zero-asset-file principle used for art.
 * The AudioContext is created lazily on first play, which always happens after a
 * user gesture (key press / click), satisfying browser autoplay policies.
 */

type SfxName = "break" | "place" | "pickup" | "craft" | "door" | "talk";

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
const lastPlayed = new Map<SfxName, number>();

function audio(): { ctx: AudioContext; master: GainNode } | null {
  try {
    if (!ctx) {
      ctx = new AudioContext();
      master = ctx.createGain();
      master.gain.value = 0.35; // soft overall
      master.connect(ctx.destination);
    }
    if (ctx.state === "suspended") void ctx.resume();
    if (!master) return null;
    return { ctx, master };
  } catch {
    return null; // no audio available — never break the game over sound
  }
}

/** Short tone with pitch glide + fast decay. */
function tone(
  a: { ctx: AudioContext; master: GainNode },
  type: OscillatorType,
  freqFrom: number,
  freqTo: number,
  durationS: number,
  volume: number,
  delayS = 0,
): void {
  const t0 = a.ctx.currentTime + delayS;
  const osc = a.ctx.createOscillator();
  const gain = a.ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freqFrom, t0);
  osc.frequency.exponentialRampToValueAtTime(Math.max(1, freqTo), t0 + durationS);
  gain.gain.setValueAtTime(volume, t0);
  gain.gain.exponentialRampToValueAtTime(0.001, t0 + durationS);
  osc.connect(gain).connect(a.master);
  osc.start(t0);
  osc.stop(t0 + durationS + 0.02);
}

/** Filtered noise burst (for breaks/thuds). */
function noise(
  a: { ctx: AudioContext; master: GainNode },
  durationS: number,
  volume: number,
  filterHz: number,
): void {
  const t0 = a.ctx.currentTime;
  const frames = Math.max(1, Math.floor(a.ctx.sampleRate * durationS));
  const buffer = a.ctx.createBuffer(1, frames, a.ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < frames; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / frames);
  const src = a.ctx.createBufferSource();
  src.buffer = buffer;
  const filter = a.ctx.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = filterHz;
  const gain = a.ctx.createGain();
  gain.gain.setValueAtTime(volume, t0);
  gain.gain.exponentialRampToValueAtTime(0.001, t0 + durationS);
  src.connect(filter).connect(gain).connect(a.master);
  src.start(t0);
}

let sfxEnabled = true;

/** Master sound toggle (pause-menu setting). */
export function setSfxEnabled(enabled: boolean): void {
  sfxEnabled = enabled;
}

export function playSfx(name: SfxName): void {
  if (!sfxEnabled) return;
  const a = audio();
  if (!a) return;

  // throttle rapid repeats (e.g. picking up multi-item drops)
  const now = performance.now();
  const last = lastPlayed.get(name) ?? 0;
  const minGap = name === "pickup" ? 90 : 40;
  if (now - last < minGap) return;
  lastPlayed.set(name, now);

  switch (name) {
    case "break":
      noise(a, 0.16, 0.7, 900);
      tone(a, "triangle", 180, 70, 0.14, 0.5);
      break;
    case "place":
      tone(a, "square", 220, 160, 0.07, 0.35);
      noise(a, 0.05, 0.25, 1800);
      break;
    case "pickup":
      tone(a, "sine", 520, 780, 0.09, 0.4);
      tone(a, "sine", 780, 1040, 0.08, 0.3, 0.07);
      break;
    case "craft":
      tone(a, "triangle", 330, 440, 0.09, 0.4);
      tone(a, "triangle", 440, 660, 0.1, 0.4, 0.09);
      tone(a, "sine", 880, 880, 0.12, 0.25, 0.18);
      break;
    case "door":
      tone(a, "sine", 300, 150, 0.18, 0.35);
      noise(a, 0.12, 0.2, 600);
      break;
    case "talk":
      tone(a, "square", 440, 470, 0.05, 0.18);
      break;
  }
}
