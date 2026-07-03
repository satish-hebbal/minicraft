/** Player: 4-direction movement with tile-grid collision, facing, idle sway (PRD §8). */

import Phaser from "phaser";
import { PLAYER_SPEED, TILE_SIZE } from "../config/constants";

export type Facing = "down" | "left" | "right" | "up";

export interface CollisionQuery {
  isPassable(gx: number, gy: number): boolean;
  /** Tiles the player may swim through (V2 §6). Omit where nothing is swimmable. */
  isSwimmable?(gx: number, gy: number): boolean;
}

/** Feet-box half extents (collision uses a small box at the feet). */
const HALF_W = 9;
const HALF_H = 6;
/** Vertical offset from sprite center to feet-box center. */
const FEET_Y = 10;

/** Movement slowdown while swimming (V2 §6). */
const SWIM_SPEED_FACTOR = 0.55;
/** Visible sprite height (px of the 32px frame) while half-submerged. */
const SWIM_CROP_H = 24;

export class Player {
  readonly sprite: Phaser.GameObjects.Sprite;
  facing: Facing = "down";
  private moving = false;
  private swayTween: Phaser.Tweens.Tween | null = null;
  private _swimming = false;

  private readonly shadow: Phaser.GameObjects.Image;

  constructor(
    private readonly scene: Phaser.Scene,
    x: number,
    y: number,
    private readonly world: CollisionQuery,
    private readonly textureKey = "player",
  ) {
    this.shadow = scene.add.image(x + 1, y + FEET_Y + 2, "shadow").setScale(0.75, 0.8);
    this.sprite = scene.add.sprite(x, y, textureKey, "down-1");
    this.sprite.setOrigin(0.5, 0.75);
  }

  get x(): number {
    return this.sprite.x;
  }

  get y(): number {
    return this.sprite.y;
  }

  /** True while the player's feet-tile is water (V2 §6). */
  get swimming(): boolean {
    return this._swimming;
  }

  /** Global tile coords of the tile under the player's feet. */
  tile(): { gx: number; gy: number } {
    return {
      gx: Math.floor(this.sprite.x / TILE_SIZE),
      gy: Math.floor((this.sprite.y + FEET_Y) / TILE_SIZE),
    };
  }

  /** The tile the player is facing (targeting for break/place/talk). */
  targetTile(): { gx: number; gy: number } {
    const { gx, gy } = this.tile();
    switch (this.facing) {
      case "down":
        return { gx, gy: gy + 1 };
      case "up":
        return { gx, gy: gy - 1 };
      case "left":
        return { gx: gx - 1, gy };
      case "right":
        return { gx: gx + 1, gy };
    }
  }

  /** Move with input vector; normalized diagonals; per-axis tile collision. */
  update(dt: number, ix: number, iy: number): void {
    const len = Math.hypot(ix, iy);
    const wasMoving = this.moving;
    this.moving = len > 0;

    // swimming state from the feet-tile; slower in water, half-submerged render
    const feet = this.tile();
    const inWater = this.world.isSwimmable?.(feet.gx, feet.gy) ?? false;
    if (inWater !== this._swimming) {
      this._swimming = inWater;
      this.applySwimVisual(inWater);
    }
    const speed = PLAYER_SPEED * (inWater ? SWIM_SPEED_FACTOR : 1);

    if (len > 0) {
      const nx = ix / len;
      const ny = iy / len;
      const dx = nx * speed * dt;
      const dy = ny * speed * dt;
      this.tryMove(dx, 0);
      this.tryMove(0, dy);

      // facing: dominant axis
      if (Math.abs(ix) >= Math.abs(iy)) this.facing = ix < 0 ? "left" : "right";
      else this.facing = iy < 0 ? "up" : "down";
    }

    // animation state
    const animKey = this.moving
      ? `${this.textureKey}-walk-${this.facing}`
      : `${this.textureKey}-idle-${this.facing}`;
    if (this.sprite.anims.currentAnim?.key !== animKey) this.sprite.play(animKey);

    // subtle idle sway (juice, PRD §2)
    if (!this.moving && wasMoving !== this.moving) this.startSway();
    else if (this.moving && this.swayTween) this.stopSway();

    this.sprite.setDepth(this.sprite.y + FEET_Y);
    // ground shadow follows the feet; water carries the body, so no shadow there
    this.shadow.setVisible(!inWater);
    this.shadow.setPosition(this.sprite.x + 1, this.sprite.y + FEET_Y + 2);
    this.shadow.setDepth(this.sprite.depth - 1);
  }

  /**
   * Half-submerged look (V2 §6): crop the frame to the upper body and shift the
   * visible part down so its cut edge sits at the waterline (the feet-box).
   * No extra frames needed; crop + display-origin are render-only.
   */
  private applySwimVisual(swimming: boolean): void {
    if (swimming) {
      this.sprite.setCrop(0, 0, 32, SWIM_CROP_H);
      this.sprite.setDisplayOrigin(16, SWIM_CROP_H - FEET_Y);
    } else {
      this.sprite.setCrop();
      this.sprite.isCropped = false;
      this.sprite.setOrigin(0.5, 0.75);
    }
  }

  private startSway(): void {
    this.stopSway();
    this.swayTween = this.scene.tweens.add({
      targets: this.sprite,
      scaleY: 0.985,
      scaleX: 1.015,
      duration: 900,
      yoyo: true,
      repeat: -1,
      ease: "Sine.easeInOut",
    });
  }

  private stopSway(): void {
    this.swayTween?.destroy();
    this.swayTween = null;
    this.sprite.setScale(1, 1);
  }

  private tryMove(dx: number, dy: number): void {
    if (dx === 0 && dy === 0) return;
    const newX = this.sprite.x + dx;
    const newY = this.sprite.y + dy;
    const feetX = newX;
    const feetY = newY + FEET_Y;
    const corners: Array<[number, number]> = [
      [feetX - HALF_W, feetY - HALF_H],
      [feetX + HALF_W, feetY - HALF_H],
      [feetX - HALF_W, feetY + HALF_H],
      [feetX + HALF_W, feetY + HALF_H],
    ];
    for (const [px, py] of corners) {
      const gx = Math.floor(px / TILE_SIZE);
      const gy = Math.floor(py / TILE_SIZE);
      // the player (unlike NPCs) may enter swimmable tiles (V2 §6)
      if (!this.world.isPassable(gx, gy) && !(this.world.isSwimmable?.(gx, gy) ?? false)) return;
    }
    this.sprite.x = newX;
    this.sprite.y = newY;
  }

  setPosition(x: number, y: number): void {
    this.sprite.setPosition(x, y);
  }

  destroy(): void {
    this.stopSway();
    this.shadow.destroy();
    this.sprite.destroy();
  }
}
