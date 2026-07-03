/**
 * Corner minimap + village compass (V1 corrections §7).
 * Samples ground/object colors around the player from the world-view provider;
 * an arrow on the map edge points toward the nearest known village when it's
 * outside minimap range, a dot marks it when inside.
 */

import Phaser from "phaser";
import { GAME_WIDTH, TILE_SIZE } from "../config/constants";
import { hex, PAL } from "../config/palette";
import { label } from "./uiKit";

export interface WorldView {
  groundAt(gx: number, gy: number): string;
  objectAt(gx: number, gy: number): string | null;
  playerTile(): { gx: number; gy: number };
  nearestVillage(): { x: number; y: number } | null;
}

const VIEW_TILES = 37; // odd, player centered
const CELL = 4; // px per tile
const SIZE = VIEW_TILES * CELL; // 148

const GROUND_COLORS: Record<string, string> = {
  grass: PAL.grass,
  grass2: PAL.grass,
  grass3: PAL.grassLight,
  grass_dark: PAL.forest,
  sand: PAL.sand,
  dirt: PAL.dirt,
  stone_ground: PAL.stoneGround,
  water: PAL.water,
};

const OBJECT_COLORS: Record<string, string> = {
  tree: PAL.leafDark,
  boulder: PAL.stoneDark,
  rock: PAL.stoneDark,
  iron_ore: PAL.iron,
  coal_ore: PAL.coal,
  house_wall: PAL.roof,
  house_roof: PAL.roof,
  house_roof_top: PAL.roofLight,
  house_door: PAL.door,
  crafting_table: PAL.plank,
  torch: PAL.flame,
  fence: PAL.wood,
  wood_wall: PAL.plank,
  stone_wall: PAL.stone,
};

export class Minimap {
  private readonly container: Phaser.GameObjects.Container;
  private readonly gfx: Phaser.GameObjects.Graphics;
  private readonly arrow: Phaser.GameObjects.Triangle;
  private readonly hint: Phaser.GameObjects.Text;
  private redrawTimer = 0;
  private readonly x0: number;
  private readonly y0: number;

  constructor(private readonly scene: Phaser.Scene) {
    this.x0 = GAME_WIDTH - SIZE - 14;
    this.y0 = 14;

    this.container = scene.add.container(0, 0).setDepth(900);

    const frame = scene.add
      .rectangle(this.x0 - 4, this.y0 - 4, SIZE + 8, SIZE + 8, hex(PAL.uiBg), 0.9)
      .setOrigin(0, 0)
      .setStrokeStyle(2, hex(PAL.uiBorder), 1);
    this.container.add(frame);

    this.gfx = scene.add.graphics();
    this.container.add(this.gfx);

    this.arrow = scene.add
      .triangle(0, 0, 0, 10, 6, 0, 12, 10, hex(PAL.uiHighlight), 1)
      .setStrokeStyle(1, hex(PAL.uiBg), 0.9)
      .setVisible(false);
    this.container.add(this.arrow);

    this.hint = label(scene, this.x0 + SIZE / 2, this.y0 + SIZE + 8, "village →", 11, PAL.uiTextDim)
      .setOrigin(0.5, 0)
      .setVisible(false);
    this.container.add(this.hint);
  }

  setVisible(visible: boolean): void {
    this.container.setVisible(visible);
  }

  update(delta: number): void {
    this.redrawTimer -= delta;
    if (this.redrawTimer > 0) return;
    this.redrawTimer = 350;

    const view = this.scene.game.registry.get("worldView") as WorldView | undefined;
    if (!view) return;

    const { gx: pgx, gy: pgy } = view.playerTile();
    const half = Math.floor(VIEW_TILES / 2);

    const g = this.gfx;
    g.clear();
    for (let ty = 0; ty < VIEW_TILES; ty++) {
      for (let tx = 0; tx < VIEW_TILES; tx++) {
        const gxx = pgx - half + tx;
        const gyy = pgy - half + ty;
        const obj = view.objectAt(gxx, gyy);
        const color =
          (obj ? OBJECT_COLORS[obj] : undefined) ?? GROUND_COLORS[view.groundAt(gxx, gyy)] ?? PAL.grass;
        g.fillStyle(hex(color), 1);
        g.fillRect(this.x0 + tx * CELL, this.y0 + ty * CELL, CELL, CELL);
      }
    }
    // player dot
    g.fillStyle(hex(PAL.uiText), 1);
    g.fillRect(this.x0 + half * CELL - 1, this.y0 + half * CELL - 1, CELL + 2, CELL + 2);
    g.fillStyle(hex(PAL.playerShirt), 1);
    g.fillRect(this.x0 + half * CELL, this.y0 + half * CELL, CELL, CELL);

    // village marker / compass arrow
    const village = view.nearestVillage();
    if (!village) {
      this.arrow.setVisible(false);
      this.hint.setVisible(false);
      return;
    }
    const dxTiles = village.x / TILE_SIZE - pgx;
    const dyTiles = village.y / TILE_SIZE - pgy;

    if (Math.abs(dxTiles) <= half && Math.abs(dyTiles) <= half) {
      // in range: draw a marker dot on the map
      g.fillStyle(hex(PAL.uiHighlight), 1);
      const mx = this.x0 + (half + dxTiles) * CELL;
      const my = this.y0 + (half + dyTiles) * CELL;
      g.fillRect(mx - 2, my - 2, 6, 6);
      this.arrow.setVisible(false);
      this.hint.setVisible(false);
    } else {
      // out of range: arrow on the map edge pointing toward it
      const angle = Math.atan2(dyTiles, dxTiles);
      const cx = this.x0 + SIZE / 2;
      const cy = this.y0 + SIZE / 2;
      const rr = SIZE / 2 - 10;
      this.arrow
        .setPosition(cx + Math.cos(angle) * rr - 6, cy + Math.sin(angle) * rr - 5)
        .setRotation(angle + Math.PI / 2)
        .setVisible(true);
      this.hint.setText("↑ village this way").setVisible(true);
    }
  }
}
