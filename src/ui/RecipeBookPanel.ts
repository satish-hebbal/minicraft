/**
 * Recipe guidebook (V2 corrections §1): a browsable reference of EVERY recipe,
 * grouped by category, flagging which are craftable right now and what's missing
 * for the rest. Reached from the inventory screen (book button) or the R key.
 * Clicking an eligible row crafts it directly via CraftingSystem.craft.
 */

import Phaser from "phaser";
import { GAME_HEIGHT, GAME_WIDTH } from "../config/constants";
import { hex, PAL } from "../config/palette";
import { EVENTS, bus } from "../core/events";
import { itemDef } from "../data/items";
import { RecipeBook, type Recipe } from "../data/recipes";
import { FONT, TEXT_RES, label, panel } from "./uiKit";
import type { CraftingSystem } from "../systems/CraftingSystem";
import type { InventorySystem } from "../systems/InventorySystem";

const PANEL_W = 520;
const PANEL_H = 524;
const PX = (GAME_WIDTH - PANEL_W) / 2;
const PY = (GAME_HEIGHT - PANEL_H) / 2;
const ROW_H = 36;
const HEADER_H = 24;

/** Craft-eligibility snapshot for one recipe (also consumed by scripts/verify.mjs). */
export interface RecipeEntry {
  id: string;
  /** All inputs currently in inventory. */
  haveInputs: boolean;
  /** Recipe's station requirement is satisfied (hand, or a table nearby). */
  stationOk: boolean;
  missing: { itemId: string; need: number; have: number }[];
}

interface WorldView {
  objectAt(gx: number, gy: number): string | null;
  playerTile(): { gx: number; gy: number };
}

/** Group recipes by what they make: raw materials, tools, placeable building blocks. */
function groupOf(recipe: Recipe): string {
  const out = itemDef(recipe.output.itemId);
  if (out.tool) return "Tools";
  if (out.placesTile) return "Building";
  return "Materials";
}

const GROUP_ORDER = ["Materials", "Building", "Tools"];

export class RecipeBookPanel {
  private readonly container: Phaser.GameObjects.Container;
  private rows: Phaser.GameObjects.Container | null = null;
  visible = false;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly crafting: CraftingSystem,
    private readonly inventory: InventorySystem,
  ) {
    this.container = scene.add.container(0, 0).setDepth(2200).setVisible(false);
    this.container.add(panel(scene, PX, PY, PANEL_W, PANEL_H));
    this.container.add(label(scene, PX + 16, PY + 10, "Recipe Book", 20, PAL.uiHighlight));
    this.container.add(
      label(scene, PX + PANEL_W - 16, PY + 12, "R / Esc to close", 13, PAL.uiTextDim).setOrigin(1, 0),
    );
  }

  /** Is a crafting table within reach of the player (3x3 around their tile)? */
  private tableNearby(): boolean {
    const view = this.scene.game.registry.get("worldView") as WorldView | undefined;
    if (!view) return false;
    const { gx, gy } = view.playerTile();
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (view.objectAt(gx + dx, gy + dy) === "crafting_table") return true;
      }
    }
    return false;
  }

  /** Eligibility snapshot for every recipe in the book. */
  entries(): RecipeEntry[] {
    const table = this.tableNearby();
    return RecipeBook.map((recipe) => {
      const missing = recipe.inputs
        .map((i) => ({ itemId: i.itemId, need: i.qty, have: this.inventory.count(i.itemId) }))
        .filter((m) => m.have < m.need);
      return {
        id: recipe.id,
        haveInputs: missing.length === 0,
        stationOk: recipe.station === "hand" || table,
        missing,
      };
    });
  }

  /** Craft a recipe by id if inputs + station allow; same path as the crafting panel. */
  craftEntry(id: string): boolean {
    const recipe = RecipeBook.find((r) => r.id === id);
    if (!recipe) return false;
    if (recipe.station === "crafting_table" && !this.tableNearby()) return false;
    if (!this.crafting.craft(recipe)) return false;
    this.refresh();
    return true;
  }

  refresh(): void {
    if (!this.visible) return;
    this.rows?.destroy();
    this.rows = this.scene.add.container(0, 0);
    this.container.add(this.rows);
    const rows = this.rows;

    const byId = new Map(this.entries().map((e) => [e.id, e]));
    let y = PY + 38;

    for (const group of GROUP_ORDER) {
      const recipes = RecipeBook.filter((r) => groupOf(r) === group);
      if (recipes.length === 0) continue;

      rows.add(label(this.scene, PX + 16, y + 4, group.toUpperCase(), 12, PAL.uiTextDim));
      y += HEADER_H;

      for (const recipe of recipes) {
        const entry = byId.get(recipe.id);
        if (!entry) continue;
        this.addRow(rows, recipe, entry, y);
        y += ROW_H;
      }
    }
  }

  private addRow(
    rows: Phaser.GameObjects.Container,
    recipe: Recipe,
    entry: RecipeEntry,
    y: number,
  ): void {
    const can = entry.haveInputs && entry.stationOk;

    const bg = this.scene.add
      .rectangle(PX + 12, y, PANEL_W - 24, ROW_H - 3, hex(can ? PAL.uiBgLight : PAL.uiBg), can ? 0.95 : 0.55)
      .setOrigin(0, 0)
      .setStrokeStyle(1, hex(can ? PAL.uiBorder : PAL.uiDisabled), 0.8);
    if (can) {
      bg.setInteractive({ useHandCursor: true });
      bg.on("pointerdown", (pointer: Phaser.Input.Pointer) => {
        if (this.craftEntry(recipe.id)) {
          bus.emit(EVENTS.toast, `Crafted ${itemDef(recipe.output.itemId).name}`);
        }
        pointer.event.stopPropagation();
      });
      bg.on("pointerover", () => bg.setFillStyle(hex(PAL.uiBorder), 0.35));
      bg.on("pointerout", () => bg.setFillStyle(hex(PAL.uiBgLight), 0.95));
    }
    rows.add(bg);

    const out = itemDef(recipe.output.itemId);
    const icon = this.scene.add.image(PX + 32, y + ROW_H / 2 - 1, out.textureKey).setScale(0.62);
    if (!can) icon.setAlpha(0.45);
    rows.add(icon);

    rows.add(
      this.scene.add.text(
        PX + 52,
        y + 3,
        `${out.name}${recipe.output.qty > 1 ? ` x${recipe.output.qty}` : ""}`,
        {
          fontFamily: FONT,
          fontSize: "14px",
          fontStyle: "bold",
          color: can ? PAL.uiText : PAL.uiTextDim,
          resolution: TEXT_RES,
        },
      ),
    );

    // inputs, colored per-ingredient: normal when in stock, flagged red with the
    // shortfall called out ("Stone x3 (have 1)") when not
    let ix = PX + 52;
    recipe.inputs.forEach((input, i) => {
      const have = this.inventory.count(input.itemId);
      const ok = have >= input.qty;
      const text =
        `${i > 0 ? "+ " : ""}${itemDef(input.itemId).name} x${input.qty}` +
        (ok ? "" : ` (have ${have})`);
      const t = this.scene.add.text(ix, y + 20, `${text}  `, {
        fontFamily: FONT,
        fontSize: "11px",
        color: ok ? PAL.uiTextDim : PAL.flowerRed,
        resolution: TEXT_RES,
      });
      rows.add(t);
      ix += t.width;
    });

    // station tag
    if (recipe.station === "crafting_table") {
      rows.add(
        this.scene.add
          .text(PX + PANEL_W - 22, y + ROW_H / 2 - 1, entry.stationOk ? "table" : "needs table", {
            fontFamily: FONT,
            fontSize: "11px",
            color: entry.stationOk ? PAL.uiTextDim : PAL.uiHighlight,
            resolution: TEXT_RES,
          })
          .setOrigin(1, 0.5),
      );
    }
  }

  open(): void {
    this.visible = true;
    this.container.setVisible(true);
    this.refresh();
  }

  close(): void {
    this.visible = false;
    this.container.setVisible(false);
  }
}
