/** Day/night clock (PRD M8). t in [0,1): 0 = dawn start. */

import { DAY_LENGTH_MS } from "../config/constants";

interface LightStop {
  t: number;
  color: { r: number; g: number; b: number };
}

// Multiply-blend tint keyframes: white = day (no tint).
const STOPS: LightStop[] = [
  { t: 0.0, color: { r: 255, g: 190, b: 150 } }, // dawn
  { t: 0.08, color: { r: 255, g: 255, b: 255 } }, // day
  { t: 0.5, color: { r: 255, g: 255, b: 255 } }, // day
  { t: 0.58, color: { r: 255, g: 176, b: 128 } }, // dusk
  { t: 0.66, color: { r: 70, g: 82, b: 130 } }, // night
  { t: 0.92, color: { r: 70, g: 82, b: 130 } }, // night
  { t: 1.0, color: { r: 255, g: 190, b: 150 } }, // wraps to dawn
];

export class TimeSystem {
  /** Normalized time of day, [0, 1). */
  t: number;

  constructor(t = 0.15) {
    this.t = t;
  }

  update(deltaMs: number): void {
    this.t = (this.t + deltaMs / DAY_LENGTH_MS) % 1;
  }

  /** Current multiply-tint color as 0xRRGGBB. */
  tintColor(): number {
    const t = this.t;
    let a = STOPS[0];
    let b = STOPS[STOPS.length - 1];
    for (let i = 0; i < STOPS.length - 1; i++) {
      const s0 = STOPS[i];
      const s1 = STOPS[i + 1];
      if (s0 && s1 && t >= s0.t && t <= s1.t) {
        a = s0;
        b = s1;
        break;
      }
    }
    if (!a || !b) return 0xffffff;
    const span = b.t - a.t || 1;
    const f = (t - a.t) / span;
    const lerp = (x: number, y: number): number => Math.round(x + (y - x) * f);
    return (lerp(a.color.r, b.color.r) << 16) | (lerp(a.color.g, b.color.g) << 8) | lerp(a.color.b, b.color.b);
  }

  /** 0 in daytime -> 1 at deep night; drives torch glow. */
  nightFactor(): number {
    const t = this.t;
    if (t >= 0.66 && t <= 0.92) return 1;
    if (t > 0.58 && t < 0.66) return (t - 0.58) / 0.08;
    if (t > 0.92) return 1 - (t - 0.92) / 0.08;
    if (t < 0.08) return Math.max(0, 1 - t / 0.08) * 0.4;
    return 0;
  }
}
