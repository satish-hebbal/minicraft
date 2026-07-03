/**
 * Character customization window (V2 corrections §3).
 * Two modes, both live-previewed on a separate "player-edit" sheet:
 *  - Presets: one-click curated looks (same variation style as the NPC variants).
 *  - Freeform paint: pixel-edit the 16x16 sprite grid (body rows only — the
 *    animated leg rows are locked so the walk cycle can never be broken).
 * Saving repaints the shared "player" texture in place; nothing else changes.
 */

import Phaser from "phaser";
import { GAME_HEIGHT, GAME_WIDTH } from "../config/constants";
import { hex, PAL } from "../config/palette";
import { EVENTS, bus } from "../core/events";
import type { GameState } from "../core/GameState";
import {
  applyAppearance,
  toCharColors,
  DEFAULT_COLORS,
  PRESETS,
  type AppearanceColors,
} from "../gfx/appearance";
import {
  CHAR_PAINT_MAX_ROW,
  drawCharacterSheet,
  repaintCharacterSheet,
  type CharDir,
  type CharOverlays,
} from "../gfx/textures";
import { FONT, TEXT_RES, label, panel } from "./uiKit";

const PANEL_W = 760;
const PANEL_H = 500;
const PX = (GAME_WIDTH - PANEL_W) / 2;
const PY = (GAME_HEIGHT - PANEL_H) / 2;

const CELL = 17; // px per sprite-grid unit in the paint view
const GRID = 16; // sprite frame is a 16x16 grid
const GRID_X = PX + 24;
const GRID_Y = PY + 64;

const PREVIEW_KEY = "player-edit";

/** Cyclable color choices per part (all shades of the warm palette). */
const PART_CHOICES: Record<keyof AppearanceColors, string[]> = {
  shirt: [PAL.playerShirt, "#a85f4a", "#6a8f5a", "#8a6aa8", "#e0b642", "#c75146", "#3c6c96", "#e3d3b8", "#5c5142"],
  pants: [PAL.playerPants, "#4a4a5c", "#3e3e4e", "#755136", "#2f4858", "#8c4634", "#96703f", "#557547"],
  hair: [PAL.hair, "#2e2620", "#6b4a2a", "#c75146", "#e3d3b8", "#e0b642", "#8d8d85", "#71578c"],
  skin: [PAL.skin, "#f0cfa0", "#c99a6d", "#8d5f3f", "#6f4a30", "#5a3c28"],
};

const PART_LABELS: Record<keyof AppearanceColors, string> = {
  shirt: "Shirt",
  pants: "Pants",
  hair: "Hair",
  skin: "Skin",
};

/** Brush swatches for the paint tool (palette shades only, per PRD §2). */
const BRUSH_COLORS = [
  PAL.uiText, PAL.flowerRed, PAL.flowerYellow, PAL.leaf, PAL.water, PAL.playerShirt,
  PAL.plank, PAL.trunk, PAL.stone, PAL.coal, PAL.mushroomStem, PAL.torch,
];

export class CharacterEditor {
  private readonly container: Phaser.GameObjects.Container;
  /** Rebuilt on every change (chips, swatch highlights, locked-row shade). */
  private dynamic: Phaser.GameObjects.Container | null = null;
  private colors: AppearanceColors = { ...DEFAULT_COLORS };
  /** Painted pixels per facing (V3): each of the 4 views is edited separately. */
  private overlays: CharOverlays = {};
  private paintDir: CharDir = "down";
  private frameImg!: Phaser.GameObjects.Image;
  private presetId: string | undefined;
  private brush: string | null = PAL.uiText; // null = eraser
  visible = false;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly state: GameState,
  ) {
    scene.input.mouse?.disableContextMenu();
    if (!scene.textures.exists(PREVIEW_KEY)) {
      drawCharacterSheet(scene, PREVIEW_KEY, toCharColors(DEFAULT_COLORS));
    }

    this.container = scene.add.container(0, 0).setDepth(2500).setVisible(false);
    // dim backdrop that also swallows clicks aimed at UI beneath the editor
    this.container.add(
      scene.add
        .rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, hex(PAL.uiBg), 0.45)
        .setOrigin(0, 0)
        .setInteractive(),
    );
    this.container.add(panel(scene, PX, PY, PANEL_W, PANEL_H));
    this.container.add(label(scene, PX + 16, PY + 10, "Customize Character", 20, PAL.uiHighlight));
    this.container.add(
      label(scene, PX + PANEL_W - 16, PY + 12, "Esc to close", 13, PAL.uiTextDim).setOrigin(1, 0),
    );
    this.container.add(
      label(scene, GRID_X, GRID_Y - 22, "Paint (click/drag, right-click erases)", 12, PAL.uiTextDim),
    );

    // ---- paint grid: character frame as reference, painted pixels on top ----
    this.frameImg = scene.add
      .image(GRID_X, GRID_Y, PREVIEW_KEY, "down-1")
      .setOrigin(0, 0)
      .setDisplaySize(GRID * CELL, GRID * CELL);
    this.container.add(this.frameImg);

    const zone = scene.add
      .rectangle(GRID_X, GRID_Y, GRID * CELL, GRID * CELL, 0, 0)
      .setOrigin(0, 0)
      .setInteractive({ useHandCursor: true });
    const paintAt = (pointer: Phaser.Input.Pointer): void => {
      const gx = Math.floor((pointer.x - GRID_X) / CELL);
      const gy = Math.floor((pointer.y - GRID_Y) / CELL);
      if (gx < 0 || gx >= GRID || gy < 0 || gy > CHAR_PAINT_MAX_ROW) return;
      const key = `${gx},${gy}`;
      const overlay = (this.overlays[this.paintDir] ??= {});
      if (this.brush === null || pointer.rightButtonDown()) delete overlay[key];
      else overlay[key] = this.brush;
      this.onEdited();
    };
    zone.on("pointerdown", (pointer: Phaser.Input.Pointer) => {
      paintAt(pointer);
      pointer.event.stopPropagation();
    });
    zone.on("pointermove", (pointer: Phaser.Input.Pointer) => {
      if (pointer.isDown) paintAt(pointer);
    });
    this.container.add(zone);

    // grid lines
    const lines = scene.add.graphics();
    lines.lineStyle(1, hex(PAL.uiBorder), 0.22);
    for (let i = 0; i <= GRID; i++) {
      lines.lineBetween(GRID_X + i * CELL, GRID_Y, GRID_X + i * CELL, GRID_Y + GRID * CELL);
      lines.lineBetween(GRID_X, GRID_Y + i * CELL, GRID_X + GRID * CELL, GRID_Y + i * CELL);
    }
    this.container.add(lines);

    // legs are animation-owned: shade + label the locked rows
    const lockY = GRID_Y + (CHAR_PAINT_MAX_ROW + 1) * CELL;
    const lockH = (GRID - CHAR_PAINT_MAX_ROW - 1) * CELL;
    this.container.add(
      scene.add.rectangle(GRID_X, lockY, GRID * CELL, lockH, hex(PAL.uiBg), 0.55).setOrigin(0, 0),
    );
    this.container.add(
      label(scene, GRID_X + (GRID * CELL) / 2, lockY + lockH / 2 - 7, "legs follow Pants color", 11, PAL.uiTextDim)
        .setOrigin(0.5, 0),
    );

    this.buildStaticRight();
  }

  // ------------------------------------------------------------ right column

  private buildStaticRight(): void {
    const scene = this.scene;
    const rx = GRID_X + GRID * CELL + 36;

    // live preview: all four directions from the preview sheet
    this.container.add(label(scene, rx, GRID_Y - 22, "Preview", 12, PAL.uiTextDim));
    (["down", "left", "right", "up"] as const).forEach((dir, i) => {
      this.container.add(
        scene.add.image(rx + 22 + i * 52, GRID_Y + 30, PREVIEW_KEY, `${dir}-1`).setScale(2.4),
      );
    });

    // buttons
    const buttons: Array<[string, () => void]> = [
      ["Save look", () => this.save()],
      ["Clear paint", () => { this.overlays = {}; this.onEdited(); }],
      ["Reset all", () => { this.colors = { ...DEFAULT_COLORS }; this.overlays = {}; this.presetId = undefined; this.onEdited(); }],
    ];
    buttons.forEach(([text, onClick], i) => {
      const bx = rx + i * 118;
      const by = PY + PANEL_H - 46;
      const bg = scene.add
        .rectangle(bx, by, 108, 28, hex(i === 0 ? PAL.uiHighlight : PAL.uiBgLight), i === 0 ? 0.9 : 0.95)
        .setOrigin(0, 0)
        .setStrokeStyle(2, hex(PAL.uiBorder), 0.9)
        .setInteractive({ useHandCursor: true });
      bg.on("pointerdown", (pointer: Phaser.Input.Pointer) => {
        onClick();
        pointer.event.stopPropagation();
      });
      this.container.add(bg);
      this.container.add(
        label(scene, bx + 54, by + 7, text, 12, i === 0 ? PAL.uiBg : PAL.uiText).setOrigin(0.5, 0),
      );
    });
  }

  /** Rebuild everything that reflects the current colors/brush/preset choice. */
  private rebuildDynamic(): void {
    const scene = this.scene;
    this.dynamic?.destroy();
    this.dynamic = scene.add.container(0, 0);
    this.container.add(this.dynamic);
    const dyn = this.dynamic;
    const rx = GRID_X + GRID * CELL + 36;

    // ---- facing tabs: paint each of the 4 views separately (V3) ----
    const tabsY = GRID_Y + GRID * CELL + 12;
    dyn.add(label(scene, GRID_X, tabsY + 5, "Facing:", 12, PAL.uiTextDim));
    (["down", "left", "right", "up"] as const).forEach((dir, i) => {
      const bx = GRID_X + 62 + i * 54;
      const active = this.paintDir === dir;
      const painted = Object.keys(this.overlays[dir] ?? {}).length > 0;
      const bg = scene.add
        .rectangle(bx, tabsY, 50, 24, hex(active ? PAL.uiHighlight : PAL.uiBgLight), active ? 0.9 : 0.95)
        .setOrigin(0, 0)
        .setStrokeStyle(2, hex(active ? PAL.uiHighlight : PAL.uiBorder), active ? 1 : 0.6)
        .setInteractive({ useHandCursor: true });
      bg.on("pointerdown", (pointer: Phaser.Input.Pointer) => {
        this.paintDir = dir;
        this.onEdited();
        pointer.event.stopPropagation();
      });
      dyn.add(bg);
      dyn.add(
        label(scene, bx + 25, tabsY + 5, dir + (painted ? "*" : ""), 11, active ? PAL.uiBg : PAL.uiText)
          .setOrigin(0.5, 0),
      );
    });

    // ---- presets ----
    dyn.add(label(scene, rx, GRID_Y + 66, "Presets", 12, PAL.uiTextDim));
    PRESETS.forEach((preset, i) => {
      const bx = rx + (i % 3) * 110;
      const by = GRID_Y + 84 + Math.floor(i / 3) * 32;
      const active = this.presetId === preset.id;
      const bg = scene.add
        .rectangle(bx, by, 102, 26, hex(PAL.uiBgLight), 0.95)
        .setOrigin(0, 0)
        .setStrokeStyle(2, hex(active ? PAL.uiHighlight : PAL.uiBorder), active ? 1 : 0.6)
        .setInteractive({ useHandCursor: true });
      bg.on("pointerdown", (pointer: Phaser.Input.Pointer) => {
        this.colors = { ...preset.colors };
        this.presetId = preset.id;
        this.onEdited();
        pointer.event.stopPropagation();
      });
      dyn.add(bg);
      dyn.add(scene.add.rectangle(bx + 6, by + 7, 12, 12, hex(preset.colors.shirt), 1).setOrigin(0, 0));
      dyn.add(
        scene.add.text(bx + 24, by + 6, preset.name, {
          fontFamily: FONT,
          fontSize: "12px",
          color: active ? PAL.uiHighlight : PAL.uiText,
          resolution: TEXT_RES,
        }),
      );
    });

    // ---- part colors (click a chip to cycle its choices) ----
    const partsY = GRID_Y + 160;
    dyn.add(label(scene, rx, partsY, "Colors (click to cycle)", 12, PAL.uiTextDim));
    (Object.keys(PART_CHOICES) as Array<keyof AppearanceColors>).forEach((part, i) => {
      const bx = rx + (i % 2) * 150;
      const by = partsY + 20 + Math.floor(i / 2) * 34;
      dyn.add(label(scene, bx, by + 6, PART_LABELS[part], 13, PAL.uiText));
      const chip = scene.add
        .rectangle(bx + 62, by, 56, 26, hex(this.colors[part]), 1)
        .setOrigin(0, 0)
        .setStrokeStyle(2, hex(PAL.uiBorder), 0.9)
        .setInteractive({ useHandCursor: true });
      chip.on("pointerdown", (pointer: Phaser.Input.Pointer) => {
        const choices = PART_CHOICES[part];
        const idx = choices.indexOf(this.colors[part]);
        this.colors[part] = choices[(idx + 1) % choices.length] ?? choices[0] ?? this.colors[part];
        this.presetId = undefined;
        this.onEdited();
        pointer.event.stopPropagation();
      });
      dyn.add(chip);
    });

    // ---- brush swatches ----
    const brushY = partsY + 100;
    dyn.add(label(scene, rx, brushY, "Brush", 12, PAL.uiTextDim));
    BRUSH_COLORS.forEach((color, i) => {
      const bx = rx + (i % 7) * 32;
      const by = brushY + 20 + Math.floor(i / 7) * 32;
      const active = this.brush === color;
      const sw = scene.add
        .rectangle(bx, by, 24, 24, hex(color), 1)
        .setOrigin(0, 0)
        .setStrokeStyle(2, hex(active ? PAL.uiHighlight : PAL.uiBorder), active ? 1 : 0.5)
        .setInteractive({ useHandCursor: true });
      sw.on("pointerdown", (pointer: Phaser.Input.Pointer) => {
        this.brush = color;
        this.rebuildDynamic();
        pointer.event.stopPropagation();
      });
      dyn.add(sw);
    });
    // eraser
    const ex = rx + 5 * 32;
    const ey = brushY + 52;
    const eraser = scene.add
      .rectangle(ex, ey, 70, 24, hex(PAL.uiBg), 1)
      .setOrigin(0, 0)
      .setStrokeStyle(2, hex(this.brush === null ? PAL.uiHighlight : PAL.uiBorder), 1)
      .setInteractive({ useHandCursor: true });
    eraser.on("pointerdown", (pointer: Phaser.Input.Pointer) => {
      this.brush = null;
      this.rebuildDynamic();
      pointer.event.stopPropagation();
    });
    dyn.add(eraser);
    dyn.add(label(scene, ex + 35, ey + 5, "Eraser", 11, this.brush === null ? PAL.uiHighlight : PAL.uiTextDim).setOrigin(0.5, 0));
  }

  // ------------------------------------------------------------ state

  /** The working overlays with empty facings dropped; undefined when no paint at all. */
  private paintedOverlays(): CharOverlays | undefined {
    const out: CharOverlays = {};
    let any = false;
    for (const dir of ["down", "left", "right", "up"] as const) {
      const overlay = this.overlays[dir];
      if (overlay && Object.keys(overlay).length > 0) {
        out[dir] = { ...overlay };
        any = true;
      }
    }
    return any ? out : undefined;
  }

  private onEdited(): void {
    repaintCharacterSheet(this.scene, PREVIEW_KEY, toCharColors(this.colors), this.paintedOverlays() ?? null);
    this.frameImg.setFrame(`${this.paintDir}-1`);
    this.rebuildDynamic();
  }

  private save(): void {
    this.state.appearance = {
      colors: { ...this.colors },
      overlay: this.paintedOverlays(),
      presetId: this.presetId,
    };
    applyAppearance(this.scene, this.state.appearance);
    bus.emit(EVENTS.appearanceChanged);
    // persist immediately when a world position exists (otherwise the first
    // autosave after starting the world picks it up)
    if (this.state.playerSpawn) {
      this.state.persist(this.state.playerSpawn.x, this.state.playerSpawn.y);
    }
    bus.emit(EVENTS.toast, "Look saved");
    this.close();
  }

  open(): void {
    // start from the currently saved appearance (deep-copy the paint layers)
    this.colors = { ...(this.state.appearance?.colors ?? DEFAULT_COLORS) };
    this.overlays = {};
    const saved = this.state.appearance?.overlay;
    if (saved) {
      for (const dir of ["down", "left", "right", "up"] as const) {
        if (saved[dir]) this.overlays[dir] = { ...saved[dir] };
      }
    }
    this.presetId = this.state.appearance?.presetId;
    this.paintDir = "down";
    this.visible = true;
    this.container.setVisible(true);
    this.onEdited();
  }

  close(): void {
    this.visible = false;
    this.container.setVisible(false);
  }
}
