/**
 * Asset Editor (tile customization). Browse every tile in the game — terrain,
 * nature, and every house/temple/hut piece — pick one, and repaint it on a
 * 16-wide pixel grid seeded from its current art. Saving repaints the real
 * texture everywhere and re-stamps loaded ground. You can also create brand-new
 * assets from scratch and flag them to scatter into villages.
 */

import Phaser from "phaser";
import { GAME_HEIGHT, GAME_WIDTH } from "../config/constants";
import { hex, PAL } from "../config/palette";
import { EVENTS, bus } from "../core/events";
import type { GameState } from "../core/GameState";
import {
  editableTiles,
  registerTile,
  tileDef,
  tileGroup,
  tileLabel,
  type TileDef,
} from "../world/TileRegistry";
import {
  addGroundVariant,
  addVillageAsset,
  addWorldAsset,
  clearPlacement,
  removeGroundVariant,
  removeVillageAsset,
  removeWorldAsset,
} from "../world/villageAssets";
import {
  applyTileSkin,
  customAssetDef,
  ensureBackup,
  restoreTexture,
  seedSkinFromTexture,
  SKIN_CELL,
  SKIN_GW,
  type AssetGroup,
  type CustomAsset,
  type TileSkin,
} from "../gfx/tileSkins";
import { FONT, TEXT_RES, label, panel } from "./uiKit";

const PANEL_W = 904;
const PANEL_H = 516;
const PX = (GAME_WIDTH - PANEL_W) / 2;
const PY = (GAME_HEIGHT - PANEL_H) / 2;

const LIST_X = PX + 16;
const LIST_Y = PY + 54;
const LIST_W = 208;
const LIST_H = PANEL_H - 72;
const THUMB = 42;
const COL_W = 50;
const COLS = 4;

const CANVAS_CX = PX + 424;
const CANVAS_TOP = PY + 76;
const CANVAS_MAX_W = 320;
const CANVAS_MAX_H = 344;

const RX = PX + 636;
const PREVIEW_KEY = "tileedit-preview";

/** Brush palette — the full game palette across greens, woods, stone and accents. */
const BRUSH_COLORS = [
  // greens
  PAL.grass, PAL.grassLight, PAL.grassDark, PAL.forest, PAL.forestDark, PAL.leaf,
  PAL.leafLight, PAL.leafDark, PAL.palmFrond, PAL.palmFrondLight, PAL.palmFrondDark, PAL.leafOutline,
  // browns / wood
  PAL.dirt, PAL.dirtDark, PAL.trunk, PAL.trunkDark, PAL.wood, PAL.woodDark,
  PAL.plank, PAL.plankDark, PAL.mudWall, PAL.mudWallDark, PAL.door, PAL.coconut,
  // sand / thatch / roof / temple
  PAL.sand, PAL.sandDark, PAL.thatch, PAL.thatchDark, PAL.thatchLight, PAL.templeStone,
  PAL.templeStoneDark, PAL.templeRed, PAL.templeGold, PAL.roof, PAL.roofLight, PAL.roofDark,
  // stone / water / accents / skin
  PAL.stoneLight, PAL.stone, PAL.stoneDark, PAL.coal, PAL.water, PAL.waterLight,
  PAL.waterDark, PAL.torch, PAL.flame, PAL.flowerRed, PAL.flowerYellow, PAL.skin,
];
const BRUSH_COLS = 6;
const SWATCH = 23;

/**
 * "New Asset" templates: each sets the right canvas size, group and default
 * solidity, and (optionally) seeds the canvas from an existing tile so you edit
 * a matching example instead of a blank grid. Trees/palms are tall (16x32).
 */
interface AssetTemplate {
  base: string;
  group: AssetGroup;
  solid: boolean;
  /** tile id whose art seeds the new canvas (also sets the grid height). */
  seed: string | null;
  /** grid height when there is no seed (16 = normal tile, 32 = tall). */
  gh: number;
}
const TEMPLATES: AssetTemplate[] = [
  { base: "Tree", group: "Nature", solid: true, seed: "tree", gh: 32 },
  { base: "Palm", group: "Nature", solid: true, seed: "coconut_tree", gh: 32 },
  { base: "Bush", group: "Nature", solid: true, seed: "tall_grass", gh: 16 },
  { base: "Flower", group: "Nature", solid: false, seed: "flower_red", gh: 16 },
  { base: "Mushroom", group: "Nature", solid: false, seed: "mushroom", gh: 16 },
  { base: "Stone", group: "Nature", solid: true, seed: "rock", gh: 16 },
  { base: "Grass patch", group: "Ground", solid: false, seed: "grass", gh: 16 },
  { base: "Blank tile", group: "Nature", solid: true, seed: null, gh: 16 },
  { base: "Blank tall", group: "Nature", solid: true, seed: null, gh: 32 },
];

export class TileEditor {
  private readonly container: Phaser.GameObjects.Container;
  private browser!: Phaser.GameObjects.Container;
  private browserMask!: Phaser.Display.Masks.GeometryMask;
  private maskGraphics: Phaser.GameObjects.Graphics | null = null;
  private selectHighlight!: Phaser.GameObjects.Rectangle;
  private readonly thumbY = new Map<string, number>();
  private dynamic: Phaser.GameObjects.Container | null = null;
  private buttonsRow: Phaser.GameObjects.Container | null = null;
  private previewImg: Phaser.GameObjects.Image | null = null;
  private nameLabel!: Phaser.GameObjects.Text;
  private browserScroll = 0;
  private browserMaxScroll = 0;
  private browserContentH = 0;
  private scrollbar: Phaser.GameObjects.Container | null = null;
  private scrollThumb: Phaser.GameObjects.Rectangle | null = null;
  private draggingScroll = false;

  private currentId = "grass";
  private working: TileSkin = { gw: SKIN_GW, gh: SKIN_GW, cell: SKIN_CELL, pixels: {} };
  private cellPx = 18;
  private brush: string | null = PAL.grass;
  visible = false;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly state: GameState,
  ) {
    scene.input.mouse?.disableContextMenu();

    this.container = scene.add.container(0, 0).setDepth(2550).setVisible(false);
    this.container.add(
      scene.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, hex(PAL.uiBg), 0.5).setOrigin(0, 0).setInteractive(),
    );
    this.container.add(panel(scene, PX, PY, PANEL_W, PANEL_H));
    this.container.add(label(scene, PX + 16, PY + 12, "Asset Editor", 20, PAL.uiHighlight));
    this.container.add(label(scene, PX + PANEL_W - 16, PY + 14, "Esc to close", 13, PAL.uiTextDim).setOrigin(1, 0));
    this.container.add(label(scene, LIST_X, PY + 34, "Pick a tile:", 12, PAL.uiTextDim));

    this.buildBrowser();
    this.buildCanvasArea();
    this.buildBrushes();

    // scroll the tile browser with the wheel while hovering it
    scene.input.on("wheel", (pointer: Phaser.Input.Pointer, _dx: number, dy: number) => {
      if (!this.visible) return;
      if (pointer.x < LIST_X || pointer.x > LIST_X + LIST_W || pointer.y < LIST_Y || pointer.y > LIST_Y + LIST_H) return;
      this.browserScroll = Phaser.Math.Clamp(this.browserScroll + (dy > 0 ? 40 : -40), 0, this.browserMaxScroll);
      this.browser.y = LIST_Y - this.browserScroll;
      this.updateScrollThumb();
      this.updateHighlight();
    });
    // drag the scrollbar thumb
    scene.input.on("pointermove", (pointer: Phaser.Input.Pointer) => {
      if (this.visible && this.draggingScroll) this.setScrollFromPointerY(pointer.y);
    });
    scene.input.on("pointerup", () => {
      this.draggingScroll = false;
    });
  }

  // ------------------------------------------------------------ tile browser

  private buildBrowser(): void {
    const scene = this.scene;
    this.browser?.destroy();
    this.selectHighlight?.destroy();
    this.maskGraphics?.destroy();
    this.thumbY.clear();
    this.thumbColX.clear();
    this.browser = scene.add.container(LIST_X, LIST_Y);
    this.container.add(this.browser);

    let y = 0;
    let lastGroup = "";
    let col = 0;
    editableTiles().forEach((def) => {
      const group = tileGroup(def);
      if (group !== lastGroup) {
        if (col !== 0) y += THUMB + 8;
        col = 0;
        this.browser.add(
          scene.add.text(2, y, group, { fontFamily: FONT, fontSize: "12px", fontStyle: "bold", color: PAL.uiHighlight, resolution: TEXT_RES }),
        );
        y += 20;
        lastGroup = group;
      }
      const tx = 4 + col * COL_W;
      const ty = y;
      this.thumbY.set(def.id, ty);
      this.thumbColX.set(def.id, tx);
      const cell = scene.add
        .rectangle(tx, ty, THUMB, THUMB, hex(PAL.uiBgLight), 0.6)
        .setOrigin(0, 0)
        .setStrokeStyle(1, hex(PAL.uiBorder), 0.5)
        .setInteractive({ useHandCursor: true });
      cell.on("pointerdown", (pointer: Phaser.Input.Pointer) => {
        if (pointer.y < LIST_Y || pointer.y > LIST_Y + LIST_H) return; // scrolled out of view
        this.selectTile(def.id);
        pointer.event.stopPropagation();
      });
      this.browser.add(cell);
      this.browser.add(this.makeThumb(def, tx, ty));
      col++;
      if (col >= COLS) {
        col = 0;
        y += THUMB + 8;
      }
    });
    if (col !== 0) y += THUMB + 8;

    this.browserContentH = y;
    this.browserMaxScroll = Math.max(0, y - LIST_H);
    this.browserScroll = Math.min(this.browserScroll, this.browserMaxScroll);
    this.browser.y = LIST_Y - this.browserScroll;

    // mask so thumbnails clip to the list area
    this.maskGraphics = scene.make.graphics({});
    this.maskGraphics.fillStyle(0xffffff);
    this.maskGraphics.fillRect(LIST_X, LIST_Y, LIST_W, LIST_H);
    this.browserMask = this.maskGraphics.createGeometryMask();
    this.browser.setMask(this.browserMask);

    // selection highlight (positioned in updateHighlight)
    this.selectHighlight = scene.add
      .rectangle(0, 0, THUMB + 4, THUMB + 4, 0, 0)
      .setOrigin(0, 0)
      .setStrokeStyle(2, hex(PAL.uiHighlight), 1)
      .setVisible(false);
    this.container.add(this.selectHighlight);
    this.selectHighlight.setMask(this.browserMask);

    this.buildScrollbar();
  }

  /** Visible, draggable scrollbar on the right edge of the tile list. */
  private buildScrollbar(): void {
    this.scrollbar?.destroy();
    this.scrollThumb = null;
    if (this.browserMaxScroll <= 0) return;
    const scene = this.scene;
    const bar = scene.add.container(0, 0);
    this.container.add(bar);
    this.scrollbar = bar;
    const bx = LIST_X + LIST_W - 6;
    bar.add(scene.add.rectangle(bx, LIST_Y, 5, LIST_H, hex(PAL.uiBg), 0.6).setOrigin(0, 0));
    const thumbH = Math.max(30, LIST_H * (LIST_H / this.browserContentH));
    this.scrollThumb = scene.add
      .rectangle(bx, LIST_Y, 5, thumbH, hex(PAL.uiHighlight), 0.85)
      .setOrigin(0, 0)
      .setInteractive({ useHandCursor: true });
    this.scrollThumb.on("pointerdown", (pointer: Phaser.Input.Pointer) => {
      this.draggingScroll = true;
      pointer.event.stopPropagation();
    });
    bar.add(this.scrollThumb);
    this.updateScrollThumb();
  }

  private updateScrollThumb(): void {
    if (!this.scrollThumb) return;
    const thumbH = this.scrollThumb.height;
    const frac = this.browserMaxScroll > 0 ? this.browserScroll / this.browserMaxScroll : 0;
    this.scrollThumb.y = LIST_Y + frac * (LIST_H - thumbH);
  }

  private setScrollFromPointerY(py: number): void {
    const thumbH = this.scrollThumb?.height ?? 30;
    const frac = Phaser.Math.Clamp((py - LIST_Y - thumbH / 2) / (LIST_H - thumbH), 0, 1);
    this.browserScroll = frac * this.browserMaxScroll;
    this.browser.y = LIST_Y - this.browserScroll;
    this.updateScrollThumb();
    this.updateHighlight();
  }

  /** A tile texture fitted into a THUMB box, preserving aspect. */
  private makeThumb(def: TileDef, tx: number, ty: number): Phaser.GameObjects.Image {
    const img = this.scene.add.image(tx + THUMB / 2, ty + THUMB / 2, def.textureKey).setOrigin(0.5);
    const src = this.scene.textures.get(def.textureKey).getSourceImage() as { width: number; height: number };
    const scale = (THUMB - 6) / Math.max(src.width, src.height || 1);
    img.setScale(scale);
    return img;
  }

  private updateHighlight(): void {
    const ty = this.thumbY.get(this.currentId);
    if (ty === undefined) {
      this.selectHighlight.setVisible(false);
      return;
    }
    // column: recompute from stored order is awkward; find via list layout is not
    // stored, so derive x by matching in editableTiles order within its group row.
    const tx = this.thumbColX.get(this.currentId) ?? 4;
    this.selectHighlight
      .setPosition(LIST_X + tx - 2, LIST_Y - this.browserScroll + ty - 2)
      .setVisible(true);
  }

  private readonly thumbColX = new Map<string, number>();

  // ------------------------------------------------------------ canvas area

  private buildCanvasArea(): void {
    const scene = this.scene;
    this.nameLabel = label(scene, CANVAS_CX, PY + 44, "", 15, PAL.uiText).setOrigin(0.5, 0);
    this.container.add(this.nameLabel);
    this.container.add(
      label(scene, CANVAS_CX, PY + PANEL_H - 26, "Paint: drag to draw · right-click erases", 11, PAL.uiTextDim).setOrigin(0.5, 0),
    );
  }

  /** Rebuild the checker background, preview image, grid lines and paint zone. */
  private rebuildCanvas(): void {
    this.dynamic?.destroy();
    const scene = this.scene;
    this.dynamic = scene.add.container(0, 0);
    this.container.add(this.dynamic);
    const dyn = this.dynamic;

    const gw = this.working.gw;
    const gh = this.working.gh;
    this.cellPx = Math.floor(Math.min(CANVAS_MAX_W / gw, CANVAS_MAX_H / gh));
    const w = gw * this.cellPx;
    const h = gh * this.cellPx;
    const x0 = CANVAS_CX - w / 2;
    const y0 = CANVAS_TOP;

    // transparent checker background
    const checker = scene.add.graphics();
    const cs = this.cellPx;
    for (let gy = 0; gy < gh; gy++) {
      for (let gx = 0; gx < gw; gx++) {
        const light = (gx + gy) % 2 === 0;
        checker.fillStyle(hex(light ? PAL.uiBgLight : PAL.uiBg), 1);
        checker.fillRect(x0 + gx * cs, y0 + gy * cs, cs, cs);
      }
    }
    dyn.add(checker);

    // preview image (repainted each stroke)
    applyTileSkin(scene, PREVIEW_KEY, this.working);
    this.previewImg = scene.add.image(x0, y0, PREVIEW_KEY).setOrigin(0, 0).setDisplaySize(w, h);
    dyn.add(this.previewImg);

    // grid lines
    const lines = scene.add.graphics();
    lines.lineStyle(1, hex(PAL.uiBorder), 0.18);
    for (let i = 0; i <= gw; i++) lines.lineBetween(x0 + i * cs, y0, x0 + i * cs, y0 + h);
    for (let i = 0; i <= gh; i++) lines.lineBetween(x0, y0 + i * cs, x0 + w, y0 + i * cs);
    lines.lineStyle(2, hex(PAL.uiBorder), 0.8);
    lines.strokeRect(x0, y0, w, h);
    dyn.add(lines);

    // paint zone
    const zone = scene.add
      .rectangle(x0, y0, w, h, 0, 0)
      .setOrigin(0, 0)
      .setInteractive({ useHandCursor: true });
    const paintAt = (pointer: Phaser.Input.Pointer): void => {
      const gx = Math.floor((pointer.x - x0) / cs);
      const gy = Math.floor((pointer.y - y0) / cs);
      if (gx < 0 || gx >= gw || gy < 0 || gy >= gh) return;
      const key = `${gx},${gy}`;
      if (this.brush === null || pointer.rightButtonDown()) delete this.working.pixels[key];
      else this.working.pixels[key] = this.brush;
      applyTileSkin(scene, PREVIEW_KEY, this.working);
    };
    zone.on("pointerdown", (pointer: Phaser.Input.Pointer) => {
      paintAt(pointer);
      pointer.event.stopPropagation();
    });
    zone.on("pointermove", (pointer: Phaser.Input.Pointer) => {
      if (pointer.isDown) paintAt(pointer);
    });
    dyn.add(zone);
  }

  // ------------------------------------------------------------ right column

  private brushRow: Phaser.GameObjects.Container | null = null;

  private buildBrushes(): void {
    this.container.add(label(this.scene, RX, PY + 44, "Brush", 12, PAL.uiTextDim));
    this.rebuildBrushes();
  }

  /** A small labelled button; returns nothing (adds to the given container). */
  private button(
    parent: Phaser.GameObjects.Container,
    x: number,
    y: number,
    w: number,
    h: number,
    text: string,
    fill: string,
    onClick: () => void,
    textColor: string = PAL.uiText,
    fontSize = 12,
  ): void {
    const scene = this.scene;
    const btn = scene.add
      .rectangle(x, y, w, h, hex(fill), 0.95)
      .setOrigin(0, 0)
      .setStrokeStyle(2, hex(PAL.uiBorder), 0.9)
      .setInteractive({ useHandCursor: true });
    btn.on("pointerdown", (pointer: Phaser.Input.Pointer) => {
      onClick();
      pointer.event.stopPropagation();
    });
    parent.add(btn);
    parent.add(label(scene, x + w / 2, y + (h - fontSize) / 2, text, fontSize, textColor).setOrigin(0.5, 0));
  }

  /** Swatch grid + eraser; rebuilt when the active brush changes. */
  private rebuildBrushes(): void {
    this.brushRow?.destroy();
    const scene = this.scene;
    this.brushRow = scene.add.container(0, 0);
    this.container.add(this.brushRow);
    const row = this.brushRow;
    const top = PY + 58;
    BRUSH_COLORS.forEach((color, i) => {
      const bx = RX + (i % BRUSH_COLS) * (SWATCH + 2);
      const by = top + Math.floor(i / BRUSH_COLS) * (SWATCH + 2);
      const active = this.brush === color;
      const sw = scene.add
        .rectangle(bx, by, SWATCH, SWATCH, hex(color), 1)
        .setOrigin(0, 0)
        .setStrokeStyle(2, hex(active ? PAL.uiHighlight : PAL.uiBorder), active ? 1 : 0.4)
        .setInteractive({ useHandCursor: true });
      sw.on("pointerdown", (pointer: Phaser.Input.Pointer) => {
        this.brush = color;
        this.rebuildBrushes();
        pointer.event.stopPropagation();
      });
      row.add(sw);
    });
    const rows = Math.ceil(BRUSH_COLORS.length / BRUSH_COLS);
    const ey = top + rows * (SWATCH + 2) + 2;
    this.button(row, RX, ey, BRUSH_COLS * (SWATCH + 2) - 2, 22, "Eraser (transparent)", PAL.uiBg,
      () => { this.brush = null; this.rebuildBrushes(); },
      this.brush === null ? PAL.uiHighlight : PAL.uiTextDim, 11);

    this.rebuildControls(ey + 32);
  }

  /** Group picker + placement toggles + action buttons. Rebuilt on selection. */
  private rebuildControls(startY: number): void {
    this.buttonsRow?.destroy();
    const scene = this.scene;
    this.buttonsRow = scene.add.container(0, 0);
    this.container.add(this.buttonsRow);
    const row = this.buttonsRow;
    const W = 208; // control column can be wider than the swatch grid
    const half = (W - 4) / 2;

    const def = this.tryDef(this.currentId);
    const isCustom = def?.custom === true;
    const asset = isCustom ? this.findAsset(this.currentId) : undefined;
    let y = startY;

    if (asset) {
      // group picker (2x2)
      row.add(label(scene, RX, y, "Group:", 11, PAL.uiTextDim));
      y += 16;
      const groups: AssetGroup[] = ["Ground", "Nature", "Crafted", "Buildings"];
      groups.forEach((g, i) => {
        const gx = RX + (i % 2) * (half + 4);
        const gy = y + Math.floor(i / 2) * 26;
        const on = asset.group === g;
        this.button(row, gx, gy, half, 22, g, on ? PAL.uiHighlight : PAL.uiBgLight,
          () => this.setGroup(g), on ? PAL.uiBg : PAL.uiText, 11);
      });
      y += 56;

      // placement toggles
      const third = (W - 6) / 3;
      const toggles: Array<[string, boolean, () => void]> = [
        [asset.solid ? "Solid ✓" : "Walkable", asset.solid, () => this.toggleSolid()],
        [asset.scatter ? "World ✓" : "+ World", asset.scatter, () => this.toggleWorld()],
        [asset.addToVillage ? "Village ✓" : "+ Village", asset.addToVillage, () => this.toggleVillage()],
      ];
      toggles.forEach(([text, on, fn], i) => {
        this.button(row, RX + i * (third + 3), y, third, 24, text, on ? PAL.leaf : PAL.uiBgLight, fn, on ? PAL.uiBg : PAL.uiText, 11);
      });
      y += 30;
    }

    // actions
    this.button(row, RX, y, W, 30, "Save", PAL.uiHighlight, () => this.save(), PAL.uiBg, 13);
    y += 34;
    if (isCustom) {
      this.button(row, RX, y, half, 28, "Delete", PAL.uiBgLight, () => this.deleteAsset());
      this.button(row, RX + half + 4, y, half, 28, "+ New Asset", PAL.uiBgLight, () => this.newAsset());
    } else {
      this.button(row, RX, y, half, 28, "Revert tile", PAL.uiBgLight, () => this.revertTile());
      this.button(row, RX + half + 4, y, half, 28, "+ New Asset", PAL.uiBgLight, () => this.newAsset());
    }
  }

  // ------------------------------------------------------------ actions

  private tryDef(id: string): TileDef | null {
    try {
      return tileDef(id);
    } catch {
      return null;
    }
  }

  private findAsset(id: string): CustomAsset | undefined {
    return this.state.skins.customAssets.find((a) => a.id === id);
  }

  private selectTile(id: string): void {
    const def = this.tryDef(id);
    if (!def) return;
    this.currentId = id;
    // load the saved skin if any, else seed from the current texture
    const saved = def.custom ? this.findAsset(id)?.skin : this.state.skins.skins[id];
    this.working = saved
      ? { gw: saved.gw, gh: saved.gh, cell: saved.cell, pixels: { ...saved.pixels } }
      : seedSkinFromTexture(this.scene, def.textureKey);
    this.nameLabel.setText(tileLabel(def));
    this.rebuildCanvas();
    this.rebuildBrushes(); // refresh buttons for custom/base
    this.updateHighlight();
  }

  private worldView():
    | {
        restampGround?: () => void;
        addAssetToVillages?: (id: string) => number;
        addAssetToWorld?: (id: string) => number;
        playerPos?: () => { x: number; y: number };
      }
    | undefined {
    return this.scene.game.registry.get("worldView");
  }

  private persist(): void {
    const pos = this.worldView()?.playerPos?.() ?? this.state.playerSpawn;
    if (pos) this.state.persist(pos.x, pos.y);
  }

  private save(): void {
    const def = this.tryDef(this.currentId);
    if (!def) return;
    const skin: TileSkin = { gw: this.working.gw, gh: this.working.gh, cell: this.working.cell, pixels: { ...this.working.pixels } };
    if (def.custom) {
      const asset = this.findAsset(this.currentId);
      if (asset) asset.skin = skin;
      applyTileSkin(this.scene, def.textureKey, skin);
    } else {
      ensureBackup(this.scene, def.textureKey);
      this.state.skins.skins[this.currentId] = skin;
      applyTileSkin(this.scene, def.textureKey, skin);
      if (def.category === "ground") this.worldView()?.restampGround?.();
    }
    this.refreshThumb();
    this.persist();
    bus.emit(EVENTS.toast, `${tileLabel(def)} saved`);
  }

  private revertTile(): void {
    const def = this.tryDef(this.currentId);
    if (!def) return;
    delete this.state.skins.skins[this.currentId];
    restoreTexture(this.scene, def.textureKey);
    if (def.category === "ground") this.worldView()?.restampGround?.();
    this.refreshThumb();
    this.persist();
    this.selectTile(this.currentId); // reseed the canvas from the restored art
    bus.emit(EVENTS.toast, `${tileLabel(def)} reverted`);
  }

  /** "+ New Asset" opens a template chooser (correct size + seeded example). */
  private newAsset(): void {
    this.showNewAssetMenu();
  }

  private newMenu: Phaser.GameObjects.Container | null = null;

  private showNewAssetMenu(): void {
    this.newMenu?.destroy();
    const scene = this.scene;
    const menu = scene.add.container(0, 0).setDepth(10);
    this.newMenu = menu;
    this.container.add(menu);
    const mw = 300;
    const mh = 360;
    const mx = CANVAS_CX - mw / 2;
    const my = CANVAS_TOP + 6;
    menu.add(scene.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, hex(PAL.uiBg), 0.35).setOrigin(0, 0).setInteractive());
    menu.add(panel(scene, mx, my, mw, mh));
    menu.add(label(scene, mx + mw / 2, my + 12, "New asset — pick a type", 14, PAL.uiHighlight).setOrigin(0.5, 0));
    TEMPLATES.forEach((tpl, i) => {
      const bx = mx + 20 + (i % 2) * ((mw - 40) / 2 + 4);
      const by = my + 44 + Math.floor(i / 2) * 34;
      const tall = (tpl.seed ? this.seedHeight(tpl.seed) : tpl.gh) > SKIN_GW;
      this.button(menu, bx, by, (mw - 44) / 2, 28, `${tpl.base}${tall ? " ⇕" : ""}`, PAL.uiBgLight,
        () => this.createFromTemplate(tpl));
    });
    this.button(menu, mx + 20, my + mh - 40, mw - 40, 28, "Cancel", PAL.uiBg, () => this.newMenu?.destroy(), PAL.uiTextDim);
  }

  private seedHeight(tileId: string): number {
    const def = this.tryDef(tileId);
    if (!def) return SKIN_GW;
    const src = this.scene.textures.get(def.textureKey).getSourceImage() as { height: number };
    return Math.round(src.height / SKIN_CELL);
  }

  private createFromTemplate(tpl: AssetTemplate): void {
    this.newMenu?.destroy();
    const n = this.state.skins.customAssets.filter((a) => a.name.startsWith(tpl.base)).length + 1;
    const seedDef = tpl.seed ? this.tryDef(tpl.seed) : null;
    const skin: TileSkin = seedDef
      ? seedSkinFromTexture(this.scene, seedDef.textureKey)
      : { gw: SKIN_GW, gh: tpl.gh, cell: SKIN_CELL, pixels: {} };
    const asset: CustomAsset = {
      id: `custom_${Date.now().toString(36)}`,
      name: `${tpl.base} ${n}`,
      skin,
      group: tpl.group,
      solid: tpl.solid,
      addToVillage: false,
      scatter: false,
    };
    this.state.skins.customAssets.push(asset);
    registerTile(customAssetDef(asset));
    applyTileSkin(this.scene, asset.id, asset.skin);
    this.buildBrowser();
    this.persist();
    this.selectTile(asset.id);
    bus.emit(EVENTS.toast, `Created ${asset.name} — edit it, then Save`);
  }

  /** Change a custom asset's group (also its ground/object behavior). */
  private setGroup(group: AssetGroup): void {
    const asset = this.findAsset(this.currentId);
    if (!asset) return;
    const wasGround = asset.group === "Ground";
    asset.group = group;
    registerTile(customAssetDef(asset)); // category may flip ground<->object
    // keep placement registries consistent with the new group
    if (asset.scatter) {
      removeWorldAsset(asset.id);
      removeGroundVariant(asset.id);
      if (group === "Ground") addGroundVariant(asset.id);
      else addWorldAsset(asset.id);
    }
    if (wasGround !== (group === "Ground")) applyTileSkin(this.scene, asset.id, asset.skin);
    this.persist();
    this.buildBrowser(); // asset moves to its new group in the list
    this.selectTile(asset.id);
  }

  private toggleSolid(): void {
    const asset = this.findAsset(this.currentId);
    if (!asset) return;
    asset.solid = !asset.solid;
    registerTile(customAssetDef(asset));
    this.persist();
    this.rebuildBrushes();
  }

  private toggleWorld(): void {
    const asset = this.findAsset(this.currentId);
    if (!asset) return;
    asset.scatter = !asset.scatter;
    if (asset.scatter) {
      if (asset.group === "Ground") {
        addGroundVariant(asset.id);
        bus.emit(EVENTS.toast, "Added to grasslands — explore to see it");
      } else {
        addWorldAsset(asset.id);
        const n = this.worldView()?.addAssetToWorld?.(asset.id) ?? 0;
        bus.emit(EVENTS.toast, n > 0 ? `Scattered ${n} nearby (+ as you explore)` : "Will scatter as you explore");
      }
    } else {
      removeWorldAsset(asset.id);
      removeGroundVariant(asset.id);
      bus.emit(EVENTS.toast, "Removed from world scatter");
    }
    this.persist();
    this.rebuildBrushes();
  }

  private toggleVillage(): void {
    const asset = this.findAsset(this.currentId);
    if (!asset) return;
    asset.addToVillage = !asset.addToVillage;
    if (asset.addToVillage) {
      addVillageAsset(asset.id);
      const n = this.worldView()?.addAssetToVillages?.(asset.id) ?? 0;
      bus.emit(EVENTS.toast, n > 0 ? `Added to ${n} village spots` : "Added to villages — find one to see it");
    } else {
      removeVillageAsset(asset.id);
      bus.emit(EVENTS.toast, "Removed from villages");
    }
    this.persist();
    this.rebuildBrushes();
  }

  private deleteAsset(): void {
    const idx = this.state.skins.customAssets.findIndex((a) => a.id === this.currentId);
    if (idx < 0) return;
    clearPlacement(this.currentId);
    this.state.skins.customAssets.splice(idx, 1);
    this.buildBrowser();
    this.persist();
    this.selectTile("grass");
    bus.emit(EVENTS.toast, "Asset deleted");
  }

  /** Rebuild the browser so thumbnails reflect a texture that just changed. */
  private refreshThumb(): void {
    this.buildBrowser();
    this.updateHighlight();
  }

  open(): void {
    this.visible = true;
    this.container.setVisible(true);
    this.selectTile(this.currentId);
  }

  close(): void {
    this.newMenu?.destroy();
    this.newMenu = null;
    this.visible = false;
    this.container.setVisible(false);
  }
}
