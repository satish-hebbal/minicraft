/** Chunk data model (PRD §5): base terrain + object map + npc spawns. */

import { CHUNK_SIZE } from "../config/constants";

export interface NpcSpawn {
  /** local tile coords within chunk */
  lx: number;
  ly: number;
  variant: number;
  name: string;
}

export interface ChunkData {
  cx: number;
  cy: number;
  /** Ground tile ids, row-major, CHUNK_SIZE * CHUNK_SIZE. */
  ground: string[];
  /** Objects keyed by "lx,ly" (local coords). */
  objects: Map<string, string>;
  npcSpawns: NpcSpawn[];
  hasWater: boolean;
}

/** Player edit overlay, persisted in saves (PRD §5, §15). */
export interface ChunkDelta {
  /** "lx,ly" keys of removed base objects. */
  removed: string[];
  /** Player-placed objects. */
  placed: { key: string; tileId: string }[];
}

export function chunkKey(cx: number, cy: number): string {
  return `${cx},${cy}`;
}

export function localKey(lx: number, ly: number): string {
  return `${lx},${ly}`;
}

export function groundIndex(lx: number, ly: number): number {
  return ly * CHUNK_SIZE + lx;
}

/** Apply a saved delta on top of freshly generated chunk data. */
export function applyDelta(data: ChunkData, delta: ChunkDelta | undefined): void {
  if (!delta) return;
  for (const key of delta.removed) data.objects.delete(key);
  for (const p of delta.placed) data.objects.set(p.key, p.tileId);
}
