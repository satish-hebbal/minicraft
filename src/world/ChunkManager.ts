/**
 * Loads/unloads chunks around the player (PRD §5).
 * Ground is stamped onto one static RenderTexture per chunk (fast, GC-free);
 * water shimmer uses a second RT crossfaded by alpha; objects are depth-sorted sprites.
 */

import Phaser from "phaser";
import {
  CHUNK_PX,
  CHUNK_SIZE,
  RENDER_RADIUS,
  TILE_SIZE,
  UNLOAD_RADIUS,
} from "../config/constants";
import { hash2D, mulberry32 } from "../core/rng";
import { isKeySkinned } from "../gfx/tileSkins";
import { tileDef } from "./TileRegistry";
import { applyDelta, chunkKey, groundIndex, localKey, type ChunkData } from "./Chunk";
import type { WorldGen } from "./WorldGen";
import type { SaveManager } from "../save/SaveManager";
import type { NpcSpawn } from "./Chunk";

interface LoadedChunk {
  data: ChunkData;
  groundRT: Phaser.GameObjects.RenderTexture;
  waterRT: Phaser.GameObjects.RenderTexture | null;
  sprites: Map<string, Phaser.GameObjects.Image>;
  glows: Map<string, Phaser.GameObjects.Image>;
}

const DATA_CACHE_MAX = 256;

/**
 * Standing objects that cast a base drop shadow (V2 §4), with an ellipse
 * width scale. Full-tile wall blocks and house architecture are excluded —
 * a blob under a wall reads wrong.
 */
const SHADOW_SCALE: Record<string, number> = {
  tree: 1.15,
  coconut_tree: 1.1,
  rock: 0.9,
  boulder: 1.1,
  iron_ore: 0.9,
  coal_ore: 0.9,
  fence: 0.8,
  torch: 0.5,
  crafting_table: 1,
  flower_red: 0.45,
  flower_yellow: 0.45,
  mushroom: 0.5,
};

/** Shadow offset: implied sunlight from the upper-left (V2 §4). */
const SHADOW_DX = 2;
const SHADOW_DY = -3;

export class ChunkManager {
  private readonly loaded = new Map<string, LoadedChunk>();
  /** Generated-but-unrendered chunk data cache (FIFO-capped). */
  private readonly dataCache = new Map<string, ChunkData>();
  private lastCenter = { cx: NaN, cy: NaN };
  /** Varies each "Add to Village" scatter so repeats don't reuse the same tiles. */
  private villageSalt = 0;

  /** Callbacks wired by WorldScene. */
  onNpcSpawns: ((cx: number, cy: number, spawns: NpcSpawn[]) => void) | null = null;
  onChunkUnload: ((cx: number, cy: number) => void) | null = null;
  /** Fired whenever a village chunk's data is first generated (minimap compass). */
  onVillageFound: ((cx: number, cy: number) => void) | null = null;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly worldGen: WorldGen,
    private readonly saves: SaveManager,
  ) {}

  /** Get (or generate) chunk data with player deltas applied. */
  getChunkData(cx: number, cy: number): ChunkData {
    const key = chunkKey(cx, cy);
    const rendered = this.loaded.get(key);
    if (rendered) return rendered.data;
    let data = this.dataCache.get(key);
    if (!data) {
      data = this.worldGen.generate(cx, cy);
      applyDelta(data, this.saves.getDelta(key));
      if (data.npcSpawns.length > 0 && this.onVillageFound) this.onVillageFound(cx, cy);
      this.dataCache.set(key, data);
      if (this.dataCache.size > DATA_CACHE_MAX) {
        const oldest = this.dataCache.keys().next().value;
        if (oldest !== undefined) this.dataCache.delete(oldest);
      }
    }
    return data;
  }

  /** Ensure the 5x5 window around the player's chunk is loaded; unload the rest. */
  update(playerX: number, playerY: number): void {
    const cx = Math.floor(playerX / CHUNK_PX);
    const cy = Math.floor(playerY / CHUNK_PX);
    if (cx === this.lastCenter.cx && cy === this.lastCenter.cy) return;
    this.lastCenter = { cx, cy };

    for (let dy = -RENDER_RADIUS; dy <= RENDER_RADIUS; dy++) {
      for (let dx = -RENDER_RADIUS; dx <= RENDER_RADIUS; dx++) {
        this.loadChunk(cx + dx, cy + dy);
      }
    }
    for (const [key, chunk] of this.loaded) {
      const { cx: ccx, cy: ccy } = chunk.data;
      if (Math.abs(ccx - cx) > UNLOAD_RADIUS || Math.abs(ccy - cy) > UNLOAD_RADIUS) {
        this.unloadChunk(key, chunk);
      }
    }
  }

  /** Animate water shimmer + return nothing; call each frame. */
  tick(timeMs: number, nightFactor: number): void {
    const alpha = (Math.sin(timeMs / 600) + 1) / 2;
    for (const chunk of this.loaded.values()) {
      if (chunk.waterRT) chunk.waterRT.setAlpha(alpha * 0.85);
      for (const glow of chunk.glows.values()) {
        const flicker = 0.85 + 0.15 * Math.sin(timeMs / 90 + glow.x * 0.7);
        glow.setAlpha(nightFactor * flicker);
      }
    }
  }

  private loadChunk(cx: number, cy: number): void {
    const key = chunkKey(cx, cy);
    if (this.loaded.has(key)) return;
    const data = this.getChunkData(cx, cy);
    this.dataCache.delete(key);

    const originX = cx * CHUNK_PX;
    const originY = cy * CHUNK_PX;

    // ground must sit below ALL entity depths, which are worldY (can be very negative)
    const groundRT = this.scene.add.renderTexture(originX, originY, CHUNK_PX, CHUNK_PX);
    groundRT.setOrigin(0, 0).setDepth(-1e9);

    let waterRT: Phaser.GameObjects.RenderTexture | null = null;
    if (data.hasWater) {
      waterRT = this.scene.add.renderTexture(originX, originY, CHUNK_PX, CHUNK_PX);
      waterRT.setOrigin(0, 0).setDepth(-1e9 + 1).setAlpha(0);
    }

    const chunk: LoadedChunk = {
      data,
      groundRT,
      waterRT,
      sprites: new Map(),
      glows: new Map(),
    };
    this.stampGroundLayer(chunk, true);
    for (const [lkey, tileId] of data.objects) {
      this.addObjectSprite(chunk, lkey, tileId);
    }
    this.loaded.set(key, chunk);

    if (data.npcSpawns.length > 0 && this.onNpcSpawns) {
      this.onNpcSpawns(cx, cy, data.npcSpawns);
    }
  }

  /**
   * Stamp the chunk's full ground layer: tiles, shoreline depth cues, and object
   * drop shadows (V2 §4). Shadows are baked into the opaque ground texture —
   * a separate translucent full-chunk layer measurably tanked the fill rate.
   * `includeWater` also (re)fills the shimmer crossfade RT; water never changes
   * after generation, so rebuilds (after breaking an object) skip it.
   */
  private stampGroundLayer(chunk: LoadedChunk, includeWater: boolean): void {
    const { data, groundRT, waterRT } = chunk;
    const stampCfg = { originX: 0, originY: 0 };
    groundRT.clear();
    for (let ly = 0; ly < CHUNK_SIZE; ly++) {
      for (let lx = 0; lx < CHUNK_SIZE; lx++) {
        const tileId = data.ground[groundIndex(lx, ly)];
        if (!tileId) continue;
        const def = tileDef(tileId);
        groundRT.stamp(def.textureKey, undefined, lx * TILE_SIZE, ly * TILE_SIZE, stampCfg);
        if (tileId === "water" && waterRT) {
          if (includeWater) {
            waterRT.stamp("water2", undefined, lx * TILE_SIZE, ly * TILE_SIZE, stampCfg);
          }
          // shoreline depth cue (V2 §4): darken water edges that border land,
          // on both RTs so the shimmer crossfade doesn't wash the edge out
          const gx = data.cx * CHUNK_SIZE + lx;
          const gy = data.cy * CHUNK_SIZE + ly;
          const edges: Array<[number, number, string, number, number]> = [
            [0, -1, "water_edge_h", lx * TILE_SIZE, ly * TILE_SIZE],
            [0, 1, "water_edge_h", lx * TILE_SIZE, ly * TILE_SIZE + TILE_SIZE - 4],
            [-1, 0, "water_edge_v", lx * TILE_SIZE, ly * TILE_SIZE],
            [1, 0, "water_edge_v", lx * TILE_SIZE + TILE_SIZE - 4, ly * TILE_SIZE],
          ];
          for (const [dx, dy, key, ex, ey] of edges) {
            // in-chunk neighbors come straight from this chunk's data (during
            // load it is not registered yet, so groundAt would regenerate it)
            const nlx = lx + dx;
            const nly = ly + dy;
            const neighbor =
              nlx >= 0 && nlx < CHUNK_SIZE && nly >= 0 && nly < CHUNK_SIZE
                ? data.ground[groundIndex(nlx, nly)]
                : this.groundAt(gx + dx, gy + dy);
            if (neighbor !== "water") {
              groundRT.stamp(key, undefined, ex, ey, stampCfg);
              if (includeWater) waterRT.stamp(key, undefined, ex, ey, stampCfg);
            }
          }
        }
      }
    }
    for (const [lkey, tileId] of data.objects) {
      this.stampShadow(chunk, lkey, tileId);
    }
    groundRT.render();
    if (includeWater) waterRT?.render();
  }

  /** Whether an object tile id casts a baked drop shadow (V2 §4). */
  castsShadow(tileId: string): boolean {
    return SHADOW_SCALE[tileId] !== undefined;
  }

  /** Stamp one object's drop shadow into the chunk's ground texture (no render). */
  private stampShadow(chunk: LoadedChunk, lkey: string, tileId: string): void {
    const scale = SHADOW_SCALE[tileId];
    if (scale === undefined) return;
    const [lxs, lys] = lkey.split(",");
    chunk.groundRT.stamp(
      "shadow",
      undefined,
      Number(lxs) * TILE_SIZE + TILE_SIZE / 2 + SHADOW_DX,
      Number(lys) * TILE_SIZE + TILE_SIZE + SHADOW_DY,
      { originX: 0.5, originY: 0.5, scaleX: scale, scaleY: 1 },
    );
  }

  private addObjectSprite(chunk: LoadedChunk, lkey: string, tileId: string): void {
    const [lxs, lys] = lkey.split(",");
    const lx = Number(lxs);
    const ly = Number(lys);
    const def = tileDef(tileId);
    const worldX = chunk.data.cx * CHUNK_PX + lx * TILE_SIZE + TILE_SIZE / 2;
    const worldY = chunk.data.cy * CHUNK_PX + ly * TILE_SIZE + TILE_SIZE;

    // trees pick one of 3 silhouettes deterministically per tile (render-only
    // variation) — unless the player has repainted "tree", in which case every
    // tree shows their custom design.
    let textureKey = def.textureKey;
    if (tileId === "tree" && !isKeySkinned("tree")) {
      const gx = chunk.data.cx * CHUNK_SIZE + lx;
      const gy = chunk.data.cy * CHUNK_SIZE + ly;
      const v = Math.floor(hash2D(0x7e33, gx, gy) * 3);
      textureKey = v === 1 ? "tree2" : v === 2 ? "tree3" : "tree";
    }

    const img = this.scene.add.image(worldX, worldY, textureKey);
    img.setOrigin(0.5, 1);
    // ¾ perspective read: things lower on screen render in front (PRD §5)
    img.setDepth(def.category === "object" && !def.passable ? worldY : worldY - TILE_SIZE / 2);
    // roof/upper-tier tiles sort above the walls below them so structures layer correctly
    if (def.roof) img.setDepth(worldY + TILE_SIZE * 2);
    chunk.sprites.set(lkey, img);


    if (def.emitsLight) {
      const glow = this.scene.add.image(worldX, worldY - TILE_SIZE / 2, "glow");
      glow.setDepth(worldY + TILE_SIZE * 3).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0);
      chunk.glows.set(lkey, glow);
    }
  }

  private unloadChunk(key: string, chunk: LoadedChunk): void {
    chunk.groundRT.destroy();
    chunk.waterRT?.destroy();
    for (const sprite of chunk.sprites.values()) sprite.destroy();
    for (const glow of chunk.glows.values()) glow.destroy();
    this.loaded.delete(key);
    // keep the data cached so revisits are instant
    this.dataCache.set(key, chunk.data);
    if (this.dataCache.size > DATA_CACHE_MAX) {
      const oldest = this.dataCache.keys().next().value;
      if (oldest !== undefined) this.dataCache.delete(oldest);
    }
    if (this.onChunkUnload) this.onChunkUnload(chunk.data.cx, chunk.data.cy);
  }

  // ------------------------------------------------------------ queries

  /** Object tile id at global tile coords, or null. */
  objectAt(gx: number, gy: number): string | null {
    const { data, lkey } = this.locate(gx, gy);
    return data.objects.get(lkey) ?? null;
  }

  /** Ground tile id at global tile coords. */
  groundAt(gx: number, gy: number): string {
    const { data, lx, ly } = this.locate(gx, gy);
    return data.ground[groundIndex(lx, ly)] ?? "grass";
  }

  /** Water the player may swim through (V2 §6): water ground, no solid object. */
  isSwimmable(gx: number, gy: number): boolean {
    if (this.groundAt(gx, gy) !== "water") return false;
    const objId = this.objectAt(gx, gy);
    return !objId || tileDef(objId).passable;
  }

  /** Can an entity stand on this tile? */
  isPassable(gx: number, gy: number): boolean {
    const groundId = this.groundAt(gx, gy);
    if (!tileDef(groundId).passable) return false;
    const objId = this.objectAt(gx, gy);
    if (objId && !tileDef(objId).passable) return false;
    return true;
  }

  /** Remove an object (break). Records delta. Returns the removed tile id or null. */
  removeObject(gx: number, gy: number): string | null {
    const { data, ckey, lkey } = this.locate(gx, gy);
    const tileId = data.objects.get(lkey);
    if (!tileId) return null;
    data.objects.delete(lkey);
    this.saves.recordRemoval(ckey, lkey);
    const chunk = this.loaded.get(ckey);
    if (chunk) {
      chunk.sprites.get(lkey)?.destroy();
      chunk.sprites.delete(lkey);
      chunk.glows.get(lkey)?.destroy();
      chunk.glows.delete(lkey);
      // its baked shadow must go too — rebuild the ground layer (rare event)
      if (this.castsShadow(tileId)) this.stampGroundLayer(chunk, false);
    }
    return tileId;
  }

  /** Place an object (from inventory). Records delta. */
  placeObject(gx: number, gy: number, tileId: string): boolean {
    const { data, ckey, lkey } = this.locate(gx, gy);
    if (data.objects.has(lkey)) return false;
    const groundId = this.groundAt(gx, gy);
    if (!tileDef(groundId).passable) return false; // no placing on water
    data.objects.set(lkey, tileId);
    this.saves.recordPlacement(ckey, lkey, tileId);
    const chunk = this.loaded.get(ckey);
    if (chunk) {
      this.addObjectSprite(chunk, lkey, tileId);
      if (this.castsShadow(tileId)) {
        this.stampShadow(chunk, lkey, tileId);
        chunk.groundRT.render();
      }
    }
    return true;
  }

  /**
   * Re-stamp the ground layer of every loaded chunk. Called after a ground-tile
   * skin changes, since ground is baked into per-chunk RenderTextures at load.
   */
  restampAllGround(): void {
    for (const chunk of this.loaded.values()) this.stampGroundLayer(chunk, true);
  }

  /**
   * Immediately scatter a decorative tile into every loaded village chunk, on a
   * few random clear, passable tiles. Recorded as placements so it persists.
   * Returns how many were placed (for feedback).
   */
  scatterInLoadedVillages(tileId: string, perVillage = 3): number {
    let placed = 0;
    for (const chunk of this.loaded.values()) {
      if (chunk.data.npcSpawns.length === 0) continue;
      const { cx, cy } = chunk.data;
      const rng = mulberry32(hash2D(0x5cafe ^ this.villageSalt++, cx, cy) * 4294967296);
      let tries = 0;
      let done = 0;
      while (done < perVillage && tries < 60) {
        tries++;
        const lx = 1 + Math.floor(rng() * (CHUNK_SIZE - 2));
        const ly = 1 + Math.floor(rng() * (CHUNK_SIZE - 2));
        const gx = cx * CHUNK_SIZE + lx;
        const gy = cy * CHUNK_SIZE + ly;
        if (this.objectAt(gx, gy) || !this.isPassable(gx, gy)) continue;
        if (this.placeObject(gx, gy, tileId)) {
          done++;
          placed++;
        }
      }
    }
    return placed;
  }

  /**
   * Immediately sprinkle a decorative object across every loaded chunk on clear,
   * passable land — so "Scatter in World" shows results right away near the
   * player. Recorded as placements so it persists. Returns how many were placed.
   */
  scatterInLoadedWorld(tileId: string, perChunk = 4): number {
    let placed = 0;
    for (const chunk of this.loaded.values()) {
      const { cx, cy } = chunk.data;
      const r = mulberry32(hash2D(0xa11a5 ^ this.villageSalt++, cx, cy) * 4294967296);
      let done = 0;
      let tries = 0;
      while (done < perChunk && tries < 40) {
        tries++;
        const lx = Math.floor(r() * CHUNK_SIZE);
        const ly = Math.floor(r() * CHUNK_SIZE);
        const gx = cx * CHUNK_SIZE + lx;
        const gy = cy * CHUNK_SIZE + ly;
        if (this.objectAt(gx, gy) || !this.isPassable(gx, gy)) continue;
        if (this.placeObject(gx, gy, tileId)) {
          done++;
          placed++;
        }
      }
    }
    return placed;
  }

  destroy(): void {
    for (const [key, chunk] of this.loaded) this.unloadChunk(key, chunk);
    this.dataCache.clear();
    this.lastCenter = { cx: NaN, cy: NaN };
  }

  private locate(gx: number, gy: number): { data: ChunkData; ckey: string; lkey: string; lx: number; ly: number } {
    const cx = Math.floor(gx / CHUNK_SIZE);
    const cy = Math.floor(gy / CHUNK_SIZE);
    const lx = gx - cx * CHUNK_SIZE;
    const ly = gy - cy * CHUNK_SIZE;
    return { data: this.getChunkData(cx, cy), ckey: chunkKey(cx, cy), lkey: localKey(lx, ly), lx, ly };
  }
}
