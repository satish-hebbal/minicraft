/** Break / place / targeting logic (PRD §7, M3). Talk/enter handled in WorldScene. */

import Phaser from "phaser";
import { TILE_SIZE, TOOL_SPEED_FACTOR } from "../config/constants";
import { EVENTS, bus } from "../core/events";
import { playSfx } from "../core/sfx";
import { hex, PAL } from "../config/palette";
import { itemDef } from "../data/items";
import { tileDef, type TileDef } from "../world/TileRegistry";
import type { ChunkManager } from "../world/ChunkManager";
import type { InventorySystem } from "./InventorySystem";
import type { Player } from "../entities/Player";

export class InteractionSystem {
  private readonly highlight: Phaser.GameObjects.Rectangle;
  private readonly progressBg: Phaser.GameObjects.Rectangle;
  private readonly progressBar: Phaser.GameObjects.Rectangle;
  private breakingKey: string | null = null;
  private breakProgress = 0; // ms accumulated
  private emitter: Phaser.GameObjects.Particles.ParticleEmitter;

  constructor(
    scene: Phaser.Scene,
    private readonly world: ChunkManager,
    private readonly inventory: InventorySystem,
    private readonly player: Player,
  ) {
    this.highlight = scene.add
      .rectangle(0, 0, TILE_SIZE, TILE_SIZE)
      .setStrokeStyle(2, hex(PAL.uiText), 0.65)
      .setFillStyle(0, 0)
      .setOrigin(0, 0)
      .setDepth(1e8);
    this.progressBg = scene.add
      .rectangle(0, 0, TILE_SIZE - 6, 5, hex(PAL.uiBg), 0.8)
      .setOrigin(0, 0.5)
      .setDepth(1e8 + 1)
      .setVisible(false);
    this.progressBar = scene.add
      .rectangle(0, 0, 0, 3, hex(PAL.uiHighlight), 1)
      .setOrigin(0, 0.5)
      .setDepth(1e8 + 2)
      .setVisible(false);
    this.emitter = scene.add.particles(0, 0, "particle", {
      speed: { min: 40, max: 110 },
      angle: { min: 200, max: 340 },
      gravityY: 260,
      lifespan: { min: 250, max: 500 },
      scale: { start: 1, end: 0.3 },
      emitting: false,
    });
    this.emitter.setDepth(1e8 + 3);
  }

  /**
   * Call each frame.
   * @param actionHeld break/interact key currently held
   * @param dtMs frame delta in ms
   * @returns true if the action key is "consumed" by an ongoing break
   */
  update(actionHeld: boolean, dtMs: number): void {
    const { gx, gy } = this.player.targetTile();
    this.highlight.setPosition(gx * TILE_SIZE, gy * TILE_SIZE);

    const objId = this.world.objectAt(gx, gy);
    const def: TileDef | null = objId ? tileDef(objId) : null;
    const key = `${gx},${gy}`;

    if (actionHeld && def?.breakable) {
      if (this.breakingKey !== key) {
        this.breakingKey = key;
        this.breakProgress = 0;
      }
      const totalTime = this.effectiveBreakTime(def);
      this.breakProgress += dtMs;
      const frac = Math.min(1, this.breakProgress / totalTime);
      this.showProgress(gx, gy, frac);
      if (this.breakProgress >= totalTime) {
        this.completeBreak(gx, gy, def);
      }
    } else {
      this.breakingKey = null;
      this.breakProgress = 0;
      this.hideProgress();
    }
  }

  /** Attempt to place the selected hotbar item at the target tile. */
  tryPlace(): boolean {
    const slot = this.inventory.selected();
    if (!slot) return false;
    const item = itemDef(slot.itemId);
    if (!item.placesTile) return false;
    const { gx, gy } = this.player.targetTile();

    // don't place on the player's own tile
    const pt = this.player.tile();
    if (pt.gx === gx && pt.gy === gy) return false;
    if (this.world.objectAt(gx, gy)) return false;
    if (!this.world.placeObject(gx, gy, item.placesTile)) return false;

    this.inventory.consumeFromSlot(this.inventory.selectedHotbar);
    this.pop(gx, gy, PAL.plank);
    playSfx("place");
    bus.emit(EVENTS.placedObject, item.placesTile);
    return true;
  }

  /** Whether the current target is a breakable object (drives cursor hints). */
  targetBreakable(): boolean {
    const { gx, gy } = this.player.targetTile();
    const objId = this.world.objectAt(gx, gy);
    return objId ? tileDef(objId).breakable : false;
  }

  private effectiveBreakTime(def: TileDef): number {
    if (!def.requiredTool) return def.breakTimeMs;
    const holding = this.inventory.selectedToolType();
    if (holding === def.requiredTool) return def.breakTimeMs * TOOL_SPEED_FACTOR;
    return def.breakTimeMs;
  }

  private completeBreak(gx: number, gy: number, def: TileDef): void {
    const removed = this.world.removeObject(gx, gy);
    this.breakingKey = null;
    this.breakProgress = 0;
    this.hideProgress();
    if (!removed) return;

    this.pop(gx, gy, this.particleColorFor(def));
    playSfx("break");
    bus.emit(EVENTS.brokeObject, removed);

    for (const drop of def.drops) {
      const qty = drop.min + Math.floor(Math.random() * (drop.max - drop.min + 1));
      if (qty > 0) {
        const leftover = this.inventory.add(drop.itemId, qty);
        if (leftover < qty) {
          bus.emit(EVENTS.toast, `+${qty - leftover} ${itemDef(drop.itemId).name}`);
          playSfx("pickup");
        }
      }
    }
  }

  private particleColorFor(def: TileDef): string {
    switch (def.requiredTool) {
      case "pickaxe":
        return PAL.stone;
      case "axe":
        return PAL.wood;
      default:
        return PAL.leaf;
    }
  }

  private pop(gx: number, gy: number, color: string): void {
    this.emitter.setParticleTint(hex(color));
    this.emitter.explode(10, gx * TILE_SIZE + TILE_SIZE / 2, gy * TILE_SIZE + TILE_SIZE / 2);
  }

  private showProgress(gx: number, gy: number, frac: number): void {
    const x = gx * TILE_SIZE + 3;
    const y = gy * TILE_SIZE - 6;
    this.progressBg.setPosition(x, y).setVisible(true);
    this.progressBar.setPosition(x + 1, y).setVisible(true);
    this.progressBar.width = (TILE_SIZE - 8) * frac;
  }

  private hideProgress(): void {
    this.progressBg.setVisible(false);
    this.progressBar.setVisible(false);
  }

  setVisible(visible: boolean): void {
    this.highlight.setVisible(visible);
    if (!visible) this.hideProgress();
  }

  destroy(): void {
    this.highlight.destroy();
    this.progressBg.destroy();
    this.progressBar.destroy();
    this.emitter.destroy();
  }
}
