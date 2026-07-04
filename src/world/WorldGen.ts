/** Deterministic chunk generation: noise -> biome -> ground -> scatter -> villages (PRD §5). */

import { CHUNK_SIZE } from "../config/constants";
import { OctaveNoise } from "../core/noise";
import { hash2D, hash2Db, mulberry32 } from "../core/rng";
import { pickBiome, rollScatter, type BiomeDef } from "./BiomeTable";
import { groundIndex, localKey, type ChunkData } from "./Chunk";
import { villageAssetIds, worldAssetIds } from "./villageAssets";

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
        if (tileId === "tree" || tileId === "coconut_tree" || tileId === "boulder") {
          if (objects.has(localKey(lx - 1, ly)) || objects.has(localKey(lx, ly - 1))) continue;
        }
        objects.set(localKey(lx, ly), tileId);
      }
    }

    // 5b: player-authored "scatter in world" assets, sprinkled on clear land
    const worldExtras = worldAssetIds();
    if (worldExtras.length > 0) {
      for (let ly = 0; ly < CHUNK_SIZE; ly++) {
        for (let lx = 0; lx < CHUNK_SIZE; lx++) {
          if (objects.has(localKey(lx, ly))) continue;
          if (ground[groundIndex(lx, ly)] === "water") continue;
          const gx = cx * CHUNK_SIZE + lx;
          const gy = cy * CHUNK_SIZE + ly;
          const roll = hash2D(this.seed ^ 0x9b1e5a, gx, gy);
          if (roll >= 0.02 * worldExtras.length) continue;
          const pick = Math.floor(hash2Db(this.seed ^ 0x9b1e5a, gx, gy) * worldExtras.length);
          const id = worldExtras[pick];
          if (id) objects.set(localKey(lx, ly), id);
        }
      }
    }

    // 6: village cluster via low-probability chunk hash gate
    if (hash2D(this.seed ^ 0x77a9e11, cx, cy) < VILLAGE_CHANCE) {
      this.tryPlaceVillage(data);
    }

    return data;
  }

  /**
   * South-Indian village: a gopuram temple at the head, thatch huts around a
   * plaza, coconut palms, dirt paths, crafting table + torches, and villagers.
   */
  private tryPlaceVillage(data: ChunkData): void {
    const { cx, cy, ground } = data;
    // V1 §6: relaxed constraint — only the actual build area must be dry
    // (temple rows 1-4, hut rows 7-13, plaza rows 10-14), not the whole chunk.
    for (let ly = 1; ly < CHUNK_SIZE - 1; ly++) {
      for (let lx = 1; lx < CHUNK_SIZE - 1; lx++) {
        const t = ground[groundIndex(lx, ly)];
        if (t === "water") return;
      }
    }
    const center = ground[groundIndex(8, 8)];
    if (!center || !(center.startsWith("grass") || center === "dirt")) return;

    const rng = mulberry32(hash2D(this.seed ^ 0x1eaf5, cx, cy) * 4294967296);

    // clear scatter in the village area
    for (let ly = 0; ly < CHUNK_SIZE; ly++) {
      for (let lx = 0; lx < CHUNK_SIZE; lx++) {
        data.objects.delete(localKey(lx, ly));
      }
    }

    // the temple gopuram crowns the village (5 wide, top-centre)
    this.placeTemple(data, 5, 1);

    // thatch huts around the plaza — always two flanking, sometimes a third
    const hutSpots: Array<[number, number]> = [[2, 7], [11, 7]];
    if (rng() < 0.6) hutSpots.push([2, 12]);
    for (const [hx, hy] of hutSpots) this.placeHut(data, hx, hy);

    // plaza: crafting table + torches + a lamp-lit gathering spot
    data.objects.set(localKey(8, 12), "crafting_table");
    data.objects.set(localKey(6, 12), "torch");
    data.objects.set(localKey(10, 12), "torch");
    data.objects.set(localKey(7, 14), "torch");

    // coconut palms dotted around the edges for shade
    for (const [lx, ly] of [[13, 3], [1, 4], [14, 11], [12, 14]] as const) {
      if (ground[groundIndex(lx, ly)] !== "water") data.objects.set(localKey(lx, ly), "coconut_tree");
    }

    // dirt path: temple door down through the plaza, plus a cross-street
    for (let ly = 5; ly <= 14; ly++) {
      const idx = groundIndex(8, ly);
      if (ground[idx] !== "water") ground[idx] = "dirt";
    }
    for (let lx = 4; lx <= 12; lx++) {
      const idx = groundIndex(lx, 11);
      if (ground[idx] !== "water") ground[idx] = "dirt";
    }

    // NPC spawns near the plaza — V1 §6: 4 villagers so the village feels lived-in
    const spots2: Array<[number, number]> = [
      [7, 11],
      [10, 10],
      [5, 13],
      [11, 13],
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

    // player-authored assets flagged "Add to Village": scatter on clear ground
    const extras = villageAssetIds();
    for (const id of extras) {
      let done = 0;
      let tries = 0;
      while (done < 2 && tries < 40) {
        tries++;
        const lx = 1 + Math.floor(rng() * (CHUNK_SIZE - 2));
        const ly = 1 + Math.floor(rng() * (CHUNK_SIZE - 2));
        if (data.objects.has(localKey(lx, ly))) continue;
        if (ground[groundIndex(lx, ly)] === "water") continue;
        data.objects.set(localKey(lx, ly), id);
        done++;
      }
    }
  }

  /** 3x3 thatch hut: thatched roof over a low mud wall. Door at bottom-centre. */
  private placeHut(data: ChunkData, hx: number, hy: number): void {
    const W = 3;
    for (let dy = 0; dy < 3; dy++) {
      for (let dx = 0; dx < W; dx++) {
        const lx = hx + dx;
        const ly = hy + dy;
        let tile: string;
        if (dy === 0) tile = "hut_roof_top";
        else if (dy === 1) tile = "hut_roof";
        else if (dx === Math.floor(W / 2)) tile = "hut_door";
        else tile = "hut_wall";
        data.objects.set(localKey(lx, ly), tile);
      }
    }
  }

  /**
   * 5-wide stepped gopuram temple: wide wall+door base, a wide painted tier, a
   * stepped-in tier, and a crowning finial. Empty corner tiles form the taper.
   */
  private placeTemple(data: ChunkData, hx: number, hy: number): void {
    const set = (dx: number, dy: number, tile: string): void => {
      data.objects.set(localKey(hx + dx, hy + dy), tile);
    };
    // base row (dy=3): walls with the sanctum door at centre
    for (let dx = 0; dx < 5; dx++) set(dx, 3, dx === 2 ? "temple_door" : "temple_wall");
    // wide painted tier
    for (let dx = 0; dx < 5; dx++) set(dx, 2, "temple_tier");
    // stepped-in tier
    for (let dx = 1; dx <= 3; dx++) set(dx, 1, "temple_tier2");
    // crowning finial
    set(2, 0, "temple_top");
  }
}
