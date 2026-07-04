/** Data-driven biome selection: (elevation, moisture) -> biome -> tiles + scatter (PRD §6). */

import { hash2D, hash2Db } from "../core/rng";
import { groundVariantAssetIds } from "./villageAssets";

export type BiomeId = "ocean" | "beach" | "grassland" | "forest" | "rocky";

export interface ScatterEntry {
  tileId: string;
  /** Probability per tile, evaluated against a deterministic per-tile hash. */
  chance: number;
}

export interface BiomeDef {
  id: BiomeId;
  /** Picks a ground tile deterministically per tile coordinate. */
  groundTile: (seed: number, x: number, y: number) => string;
  scatter: ScatterEntry[];
}

const grassVariants = ["grass", "grass", "grass", "grass2", "grass3"];

export const Biomes: Record<BiomeId, BiomeDef> = {
  ocean: {
    id: "ocean",
    groundTile: () => "water",
    scatter: [],
  },
  beach: {
    id: "beach",
    groundTile: () => "sand",
    scatter: [
      { tileId: "coconut_tree", chance: 0.05 },
      { tileId: "rock", chance: 0.008 },
    ],
  },
  grassland: {
    id: "grassland",
    groundTile: (seed, x, y) => {
      // custom "Ground" assets join the pool, each weighted a little.
      const customs = groundVariantAssetIds();
      const pool = customs.length ? [...grassVariants, ...customs, ...customs] : grassVariants;
      const idx = Math.floor(hash2Db(seed, x, y) * pool.length);
      return pool[idx] ?? "grass";
    },
    scatter: [
      { tileId: "tree", chance: 0.02 },
      { tileId: "coconut_tree", chance: 0.012 },
      { tileId: "tall_grass", chance: 0.05 },
      { tileId: "flower_red", chance: 0.008 },
      { tileId: "flower_yellow", chance: 0.008 },
      { tileId: "boulder", chance: 0.004 },
    ],
  },
  forest: {
    id: "forest",
    groundTile: () => "grass_dark",
    scatter: [
      { tileId: "tree", chance: 0.14 },
      { tileId: "mushroom", chance: 0.012 },
      { tileId: "tall_grass", chance: 0.04 },
      { tileId: "boulder", chance: 0.005 },
    ],
  },
  rocky: {
    id: "rocky",
    groundTile: (seed, x, y) => (hash2Db(seed, x, y) < 0.75 ? "stone_ground" : "dirt"),
    scatter: [
      { tileId: "rock", chance: 0.06 },
      { tileId: "coal_ore", chance: 0.02 },
      { tileId: "iron_ore", chance: 0.015 },
      { tileId: "boulder", chance: 0.02 },
      { tileId: "tree", chance: 0.005 },
    ],
  },
};

/** Threshold table (PRD §5 step 3). */
export function pickBiome(elevation: number, moisture: number): BiomeDef {
  if (elevation < 0.34) return Biomes.ocean;
  if (elevation < 0.4) return Biomes.beach;
  if (elevation > 0.72) return Biomes.rocky;
  if (moisture > 0.56) return Biomes.forest;
  return Biomes.grassland;
}

/** Deterministic scatter roll for a tile; returns a tile id or null. */
export function rollScatter(biome: BiomeDef, seed: number, x: number, y: number): string | null {
  const roll = hash2D(seed ^ 0x5ca77e12, x, y);
  let acc = 0;
  for (const entry of biome.scatter) {
    acc += entry.chance;
    if (roll < acc) return entry.tileId;
  }
  return null;
}
