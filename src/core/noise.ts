import { createNoise2D, type NoiseFunction2D } from "simplex-noise";
import { mulberry32 } from "./rng";

/** Seeded multi-octave simplex noise wrapper (PRD §5). Output in [0, 1]. */
export class OctaveNoise {
  private readonly noise: NoiseFunction2D;
  private readonly octaves: number;
  private readonly baseFreq: number;
  private readonly norm: number;

  constructor(seed: number, octaves = 4, baseFreq = 1 / 64) {
    this.noise = createNoise2D(mulberry32(seed));
    this.octaves = octaves;
    this.baseFreq = baseFreq;
    let amp = 1;
    let total = 0;
    for (let o = 0; o < octaves; o++) {
      total += amp;
      amp *= 0.5;
    }
    this.norm = total;
  }

  /** Sample at tile coordinates; returns [0, 1]. */
  at(x: number, y: number): number {
    let value = 0;
    let amp = 1;
    let freq = this.baseFreq;
    for (let o = 0; o < this.octaves; o++) {
      value += this.noise(x * freq, y * freq) * amp;
      amp *= 0.5;
      freq *= 2;
    }
    // value in [-norm, norm] -> [0, 1]
    return (value / this.norm + 1) / 2;
  }
}
