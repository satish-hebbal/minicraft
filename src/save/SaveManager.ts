/** localStorage persistence (PRD M9): seed, player, inventory, deltas, time. */

import { SAVE_KEY } from "../config/constants";
import type { ChunkDelta } from "../world/Chunk";
import type { SlotArray } from "../systems/InventorySystem";
import type { Appearance } from "../gfx/appearance";

export interface SaveData {
  version: 1;
  seedString: string;
  player: { x: number; y: number };
  inventory: SlotArray;
  selectedHotbar: number;
  timeOfDay: number;
  deltas: Record<string, ChunkDelta>;
  seenHowToPlay: boolean;
  /** One-time onboarding hints already shown (V1 corrections §3). */
  hints?: string[];
  /** Selected zoom step (V2 §2). */
  zoomIndex?: number;
  /** Player character customization (V2 §3). */
  appearance?: Appearance;
}

export class SaveManager {
  /** Chunk edit overlays, keyed by "cx,cy". Owned here so saves are trivial. */
  readonly deltas = new Map<string, ChunkDelta>();

  getDelta(key: string): ChunkDelta | undefined {
    return this.deltas.get(key);
  }

  recordRemoval(chunkKeyStr: string, localKeyStr: string): void {
    const delta = this.ensure(chunkKeyStr);
    // If the player removes something they placed, drop it from `placed`
    const placedIdx = delta.placed.findIndex((p) => p.key === localKeyStr);
    if (placedIdx >= 0) {
      delta.placed.splice(placedIdx, 1);
    } else if (!delta.removed.includes(localKeyStr)) {
      delta.removed.push(localKeyStr);
    }
  }

  recordPlacement(chunkKeyStr: string, localKeyStr: string, tileId: string): void {
    const delta = this.ensure(chunkKeyStr);
    const existing = delta.placed.find((p) => p.key === localKeyStr);
    if (existing) existing.tileId = tileId;
    else delta.placed.push({ key: localKeyStr, tileId });
  }

  private ensure(key: string): ChunkDelta {
    let delta = this.deltas.get(key);
    if (!delta) {
      delta = { removed: [], placed: [] };
      this.deltas.set(key, delta);
    }
    return delta;
  }

  save(data: Omit<SaveData, "version" | "deltas">): void {
    const payload: SaveData = {
      version: 1,
      ...data,
      deltas: Object.fromEntries(this.deltas),
    };
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(payload));
    } catch {
      // storage full/unavailable — non-fatal
    }
  }

  load(): SaveData | null {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return null;
      const data = JSON.parse(raw) as SaveData;
      if (data.version !== 1) return null;
      this.deltas.clear();
      for (const [k, v] of Object.entries(data.deltas)) this.deltas.set(k, v);
      return data;
    } catch {
      return null;
    }
  }

  clear(): void {
    this.deltas.clear();
    try {
      localStorage.removeItem(SAVE_KEY);
    } catch {
      // ignore
    }
  }
}
