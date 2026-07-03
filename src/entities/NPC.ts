/** Villager NPC: idles and wanders near home; has a dialogue script (PRD M6). */

import Phaser from "phaser";
import { NPC_SPEED, TILE_SIZE } from "../config/constants";
import { mulberry32 } from "../core/rng";
import type { CollisionQuery, Facing } from "./Player";

const DIALOGUE_POOL: string[][] = [
  [
    "Hrmm?",
    "Oh! A traveler. We don't see many of those.",
    "Feel free to use the crafting table in the square.",
  ],
  [
    "Lovely day, isn't it?",
    "The forest to the east has the best wood.",
    "Just watch out — it gets dark out there at night.",
  ],
  [
    "You look like you could use a pickaxe.",
    "Planks and sticks, that's all it takes.",
    "The rocky hills are full of coal and iron.",
  ],
  [
    "My grandmother built this village.",
    "Back then it was just grass and one stubborn boulder.",
    "Now look at it! Two whole houses.",
  ],
  [
    "Torches keep the night friendly.",
    "A stick and a lump of coal is all you need.",
    "Plant them along your favorite paths.",
  ],
];

export class NPC {
  readonly sprite: Phaser.GameObjects.Sprite;
  private readonly shadow: Phaser.GameObjects.Image;
  readonly name: string;
  readonly lines: string[];
  private facing: Facing = "down";
  private moveDir: { x: number; y: number } | null = null;
  private timer = 0;
  private readonly rng: () => number;
  private readonly home: { x: number; y: number };
  private readonly textureKey: string;

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    variant: number,
    name: string,
    private readonly world: CollisionQuery,
    rngSeed: number,
  ) {
    this.textureKey = `npc${variant % 3}`;
    this.shadow = scene.add.image(x + 1, y + 12, "shadow").setScale(0.75, 0.8);
    this.sprite = scene.add.sprite(x, y, this.textureKey, "down-1");
    this.sprite.setOrigin(0.5, 0.75);
    this.name = name;
    this.rng = mulberry32(rngSeed);
    this.home = { x, y };
    const script = DIALOGUE_POOL[Math.floor(this.rng() * DIALOGUE_POOL.length)];
    this.lines = script ?? ["Hrmm?"];
    this.timer = 1000 + this.rng() * 2000;
  }

  get x(): number {
    return this.sprite.x;
  }

  get y(): number {
    return this.sprite.y;
  }

  /** Face toward a point (used when talking to the player). */
  faceToward(x: number, y: number): void {
    const dx = x - this.sprite.x;
    const dy = y - this.sprite.y;
    if (Math.abs(dx) > Math.abs(dy)) this.facing = dx < 0 ? "left" : "right";
    else this.facing = dy < 0 ? "up" : "down";
    this.moveDir = null;
    this.playAnim(false);
  }

  update(dt: number, frozen: boolean): void {
    if (frozen) {
      this.playAnim(false);
      this.sprite.setDepth(this.sprite.y + 10);
      this.syncShadow();
      return;
    }
    this.timer -= dt * 1000;
    if (this.timer <= 0) {
      if (this.moveDir) {
        this.moveDir = null;
        this.timer = 1200 + this.rng() * 2500;
      } else {
        // wander, biased back toward home when far away
        const dirs: Array<[number, number, Facing]> = [
          [1, 0, "right"],
          [-1, 0, "left"],
          [0, 1, "down"],
          [0, -1, "up"],
        ];
        let pick = dirs[Math.floor(this.rng() * dirs.length)];
        const awayX = this.sprite.x - this.home.x;
        const awayY = this.sprite.y - this.home.y;
        if (Math.hypot(awayX, awayY) > TILE_SIZE * 4) {
          pick = Math.abs(awayX) > Math.abs(awayY)
            ? (awayX > 0 ? dirs[1] : dirs[0])
            : (awayY > 0 ? dirs[3] : dirs[2]);
        }
        if (pick) {
          this.moveDir = { x: pick[0], y: pick[1] };
          this.facing = pick[2];
        }
        this.timer = 500 + this.rng() * 900;
      }
    }

    if (this.moveDir) {
      const dx = this.moveDir.x * NPC_SPEED * dt;
      const dy = this.moveDir.y * NPC_SPEED * dt;
      const nx = this.sprite.x + dx;
      const ny = this.sprite.y + dy + 10;
      if (this.world.isPassable(Math.floor(nx / TILE_SIZE), Math.floor(ny / TILE_SIZE))) {
        this.sprite.x = nx;
        this.sprite.y += dy;
      } else {
        this.moveDir = null;
        this.timer = 800 + this.rng() * 1500;
      }
    }

    this.playAnim(this.moveDir !== null);
    this.sprite.setDepth(this.sprite.y + 10);
    this.syncShadow();
  }

  private syncShadow(): void {
    this.shadow.setPosition(this.sprite.x + 1, this.sprite.y + 12);
    this.shadow.setDepth(this.sprite.depth - 1);
  }

  private playAnim(moving: boolean): void {
    const key = moving
      ? `${this.textureKey}-walk-${this.facing}`
      : `${this.textureKey}-idle-${this.facing}`;
    if (this.sprite.anims.currentAnim?.key !== key) this.sprite.play(key);
  }

  destroy(): void {
    this.shadow.destroy();
    this.sprite.destroy();
  }
}
