/** Deterministic chunk generation: noise -> biome -> ground -> scatter -> villages (PRD §5). */

import { CHUNK_SIZE } from "../config/constants";
import { OctaveNoise } from "../core/noise";
import { hash2D, mulberry32 } from "../core/rng";
import { pickBiome, rollScatter, type BiomeDef } from "./BiomeTable";
import { groundIndex, localKey, type ChunkData } from "./Chunk";

// V1 corrections §6: villages were too rare/undiscoverable.
const VILLAGE_CHANCE = 0.14;

const NPC_NAMES = [
  "Mira", "Odo", "Pella", "Bram", "Sana", "Tobin", "Lila", "Garet",
  "Nima", "Fenn", "Ruta", "Cass", "Devi", "Hal", "Ila", "Joss",
];

export class WorldGen {
  private readonly elevationNoise: OctaveNoise;
  private readonly moistureNoise: OctaveNoise;

  constructor(private readonly seed: number) {
    this.elevationNoise = new OctaveNoise(seed, 4, 1 / 72);
    this.moistureNoise = new OctaveNoise(seed ^ 0x51f2ab8c, 3, 1 / 96);
  }

  biomeAt(gx: number, gy: number): BiomeDef {
    return pickBiome(this.elevationNoise.at(gx, gy), this.moistureNoise.at(gx, gy));
  }

  generate(cx: number, cy: number): ChunkData {
    const ground: string[] = new Array<string>(CHUNK_SIZE * CHUNK_SIZE);
    const objects = new Map<string, string>();
    const data: ChunkData = { cx, cy, ground, objects, npcSpawns: [], hasWater: false };

    // 1-4: terrain, moisture, biome, ground tile
    const biomes: BiomeDef[] = new Array<BiomeDef>(CHUNK_SIZE * CHUNK_SIZE);
    for (let ly = 0; ly < CHUNK_SIZE; ly++) {
      for (let lx = 0; lx < CHUNK_SIZE; lx++) {
        const gx = cx * CHUNK_SIZE + lx;
        const gy = cy * CHUNK_SIZE + ly;
        const biome = this.biomeAt(gx, gy);
        biomes[groundIndex(lx, ly)] = biome;
        const tile = biome.groundTile(this.seed, gx, gy);
        ground[groundIndex(lx, ly)] = tile;
        if (tile === "water") data.hasWater = true;
      }
    }

    // 5: deterministic object scatter with min spacing (no adjacent solid objects)
    for (let ly = 0; ly < CHUNK_SIZE; ly++) {
      for (let lx = 0; lx < CHUNK_SIZE; lx++) {
        const gx = cx * CHUNK_SIZE + lx;
        const gy = cy * CHUNK_SIZE + ly;
        const biome = biomes[groundIndex(lx, ly)];
        if (!biome || ground[groundIndex(lx, ly)] === "water") continue;
        const tileId = rollScatter(biome, this.seed, gx, gy);
        if (!tileId) continue;
        // spacing: skip solid objects if left/up neighbor (this chunk) already has one
        if (tileId === "tree" || tileId === "boulder") {
          if (objects.has(localKey(lx - 1, ly)) || objects.has(localKey(lx, ly - 1))) continue;
        }
        objects.set(localKey(lx, ly), tileId);
      }
    }

    // 6: village cluster via low-probability chunk hash gate
    if (hash2D(this.seed ^ 0x77a9e11, cx, cy) < VILLAGE_CHANCE) {
      this.tryPlaceVillage(data);
    }

    return data;
  }

  /** Places 1-2 houses + crafting table + torches + fences + NPC spawns if terrain allows. */
  private tryPlaceVillage(data: ChunkData): void {
    const { cx, cy, ground } = data;
    // V1 §6: relaxed constraint — only the actual build area must be dry
    // (house footprints rows 2-9, plaza rows 10-14), not the whole chunk.
    for (let ly = 2; ly < CHUNK_SIZE - 1; ly++) {
      for (let lx = 2; lx < CHUNK_SIZE - 2; lx++) {
        const t = ground[groundIndex(lx, ly)];
        if (t === "water") return;
      }
    }
    const center = ground[groundIndex(8, 8)];
    if (!center || !(center.startsWith("grass") || center === "dirt")) return;

    const rng = mulberry32(hash2D(this.seed ^ 0x1eaf5, cx, cy) * 4294967296);

    // clear scatter in the village area
    for (let ly = 1; ly < CHUNK_SIZE - 1; ly++) {
      for (let lx = 1; lx < CHUNK_SIZE - 1; lx++) {
        data.objects.delete(localKey(lx, ly));
      }
    }

    const houseCount = rng() < 0.5 ? 1 : 2;
    const spots: Array<[number, number]> = houseCount === 2 ? [[2, 2], [9, 6]] : [[5, 3]];
    for (const [hx, hy] of spots) this.placeHouse(data, hx, hy);

    // crafting table + torches on the "plaza"
    data.objects.set(localKey(8, 12), "crafting_table");
    data.objects.set(localKey(6, 12), "torch");
    data.objects.set(localKey(10, 12), "torch");

    // a short fence row for coziness
    for (let lx = 3; lx <= 6; lx++) data.objects.set(localKey(lx, 14), "fence");

    // dirt path strip
    for (let ly = 7; ly <= 13; ly++) {
      const idx = groundIndex(8, ly);
      if (ground[idx] !== "water") ground[idx] = "dirt";
    }

    // NPC spawns near the plaza — V1 §6: 4 villagers so the village feels lived-in
    const spots2: Array<[number, number]> = [
      [7, 11],
      [10, 10],
      [5, 12],
      [12, 13],
    ];
    const nameOffset = Math.floor(rng() * NPC_NAMES.length);
    spots2.forEach(([lx, ly], i) => {
      data.npcSpawns.push({
        lx,
        ly,
        variant: Math.floor(rng() * 3),
        name: NPC_NAMES[(nameOffset + i * 3) % NPC_NAMES.length] ?? "Villager",
      });
    });
  }

  /** 5x4 house: roof ridge, roof, wall row, wall+door row. Door at bottom-center. */
  private placeHouse(data: ChunkData, hx: number, hy: number): void {
    const W = 5;
    const H = 4;
    for (let dy = 0; dy < H; dy++) {
      for (let dx = 0; dx < W; dx++) {
        const lx = hx + dx;
        const ly = hy + dy;
        let tile: string;
        if (dy === 0) tile = "house_roof_top";
        else if (dy === 1) tile = "house_roof";
        else if (dy === H - 1 && dx === Math.floor(W / 2)) tile = "house_door";
        else tile = "house_wall";
        data.objects.set(localKey(lx, ly), tile);
      }
    }
  }
}
