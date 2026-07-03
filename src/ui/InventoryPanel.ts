/**
 * Minecraft-style inventory screen (V1 corrections §5):
 * character preview on the left, 2x2 personal crafting grid + output top-right,
 * hotbar + inventory grid below. Cursor-stack drag between all slots, tooltips.
 */

import Phaser from "phaser";
import { GAME_HEIGHT, GAME_WIDTH, INVENTORY_COLS, INVENTORY_ROWS } from "../config/constants";
import { hex, PAL } from "../config/palette";
import { EVENTS, bus } from "../core/events";
import { playSfx } from "../core/sfx";
import { itemDef } from "../data/items";
import { RecipeBook, type Recipe } from "../data/recipes";
import { FONT, TEXT_RES, label, panel } from "./uiKit";
import { SLOT } from "./Hotbar";
import type { InventorySystem, Slot } from "../systems/InventorySystem";

const PAD = 4;
const CRAFT_SLOTS = 4; // 2x2

// panel geometry
const GRID_W = INVENTORY_COLS * (SLOT + PAD) - PAD; // 428
const PANEL_W = GRID_W + 32; // 460
const TOP_H = 128; // character + craft grid section
const PANEL_H = 44 + TOP_H + INVENTORY_ROWS * (SLOT + PAD) + 18;
const PX = (GAME_WIDTH - PANEL_W) / 2;
const PY = (GAME_HEIGHT - PANEL_H) / 2;

type SlotList = "inv" | "craft";

export class InventoryPanel {
  private readonly container: Phaser.GameObjects.Container;
  private readonly iconLayer: Phaser.GameObjects.Container;
  private readonly craftSlots: (Slot | null)[] = new Array<Slot | null>(CRAFT_SLOTS).fill(null);
  private cursorStack: Slot | null = null;
  private cursorIcon: Phaser.GameObjects.Image | null = null;
  private cursorText: Phaser.GameObjects.Text | null = null;
  private readonly tooltip: Phaser.GameObjects.Container;
  private readonly tooltipName: Phaser.GameObjects.Text;
  private readonly tooltipDesc: Phaser.GameObjects.Text;
  private readonly tooltipBg: Phaser.GameObjects.Rectangle;
  private readonly outputBg: Phaser.GameObjects.Rectangle;
  visible = false;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly inventory: InventorySystem,
  ) {
    this.container = scene.add.container(0, 0).setDepth(2000).setVisible(false);
    this.container.add(panel(scene, PX, PY, PANEL_W, PANEL_H));
    this.container.add(label(scene, PX + 16, PY + 12, "Inventory", 20, PAL.uiHighlight));
    this.container.add(
      label(scene, PX + PANEL_W - 16, PY + 14, "E to close", 13, PAL.uiTextDim).setOrigin(1, 0),
    );

    // ---- character pane (left) ----
    const charW = 118;
    const charH = TOP_H - 16;
    const charX = PX + 16;
    const charY = PY + 44;
    const charBg = scene.add
      .rectangle(charX, charY, charW, charH, hex(PAL.uiBgLight), 0.9)
      .setOrigin(0, 0)
      .setStrokeStyle(2, hex(PAL.uiBorder), 0.8);
    this.container.add(charBg);
    const playerImg = scene.add
      .image(charX + charW / 2, charY + charH / 2 + 8, "player", "down-1")
      .setScale(2.6);
    this.container.add(playerImg);
    this.container.add(
      label(scene, charX + charW / 2, charY + 6, "You", 12, PAL.uiTextDim).setOrigin(0.5, 0),
    );

    // ---- 2x2 personal crafting grid (right of character) ----
    const craftX = charX + charW + 56;
    const craftY = charY + 14;
    this.container.add(
      label(scene, craftX, craftY - 12, "Craft", 12, PAL.uiTextDim).setOrigin(0, 0.5),
    );
    for (let i = 0; i < CRAFT_SLOTS; i++) {
      const pos = this.craftSlotPos(i);
      this.makeSlotBg(pos.x, pos.y, "craft", i);
    }
    // arrow
    this.container.add(
      label(scene, craftX + 2 * (SLOT + PAD) + 16, craftY + SLOT - 14, "→", 26, PAL.uiTextDim),
    );
    // output slot
    const out = this.outputPos();
    this.outputBg = scene.add
      .rectangle(out.x - 3, out.y - 3, SLOT + 6, SLOT + 6, hex(PAL.uiBg), 0.95)
      .setOrigin(0, 0)
      .setStrokeStyle(2, hex(PAL.uiDisabled), 0.5)
      .setInteractive({ useHandCursor: true });
    this.outputBg.on("pointerdown", (pointer: Phaser.Input.Pointer) => {
      this.craftFromGrid();
      pointer.event.stopPropagation();
    });
    this.container.add(this.outputBg);

    // ---- recipe book button (V2 §1) ----
    const bookX = PX + PANEL_W - 110;
    const bookY = charY + charH - 30;
    const bookBg = scene.add
      .rectangle(bookX, bookY, 94, 26, hex(PAL.uiBgLight), 0.95)
      .setOrigin(0, 0)
      .setStrokeStyle(2, hex(PAL.uiBorder), 0.9)
      .setInteractive({ useHandCursor: true });
    bookBg.on("pointerdown", (pointer: Phaser.Input.Pointer) => {
      bus.emit(EVENTS.openRecipeBook);
      pointer.event.stopPropagation();
    });
    bookBg.on("pointerover", () => bookBg.setFillStyle(hex(PAL.uiBorder), 0.4));
    bookBg.on("pointerout", () => bookBg.setFillStyle(hex(PAL.uiBgLight), 0.95));
    this.container.add(bookBg);
    this.container.add(
      label(scene, bookX + 47, bookY + 6, "Recipes (R)", 12, PAL.uiText).setOrigin(0.5, 0),
    );

    // ---- inventory grid ----
    for (let i = 0; i < INVENTORY_ROWS * INVENTORY_COLS; i++) {
      const { x, y } = this.slotDisplayPos(i);
      this.makeSlotBg(x, y, "inv", i);
    }

    this.iconLayer = scene.add.container(0, 0);
    this.container.add(this.iconLayer);

    // ---- tooltip ----
    this.tooltip = scene.add.container(0, 0).setDepth(3000).setVisible(false);
    this.tooltipBg = scene.add
      .rectangle(0, 0, 10, 10, hex(PAL.uiBg), 0.97)
      .setStrokeStyle(1, hex(PAL.uiBorder), 1)
      .setOrigin(0, 0);
    this.tooltipName = scene.add.text(0, 0, "", {
      fontFamily: FONT,
      fontSize: "16px",
      fontStyle: "bold",
      color: PAL.uiHighlight,
      resolution: TEXT_RES,
    });
    this.tooltipDesc = scene.add.text(0, 0, "", {
      fontFamily: FONT,
      fontSize: "13px",
      color: PAL.uiTextDim,
      resolution: TEXT_RES,
      wordWrap: { width: 240 },
    });
    this.tooltip.add([this.tooltipBg, this.tooltipName, this.tooltipDesc]);
    this.container.add(this.tooltip);

    scene.events.on(Phaser.Scenes.Events.UPDATE, this.trackCursor, this);
  }

  // ------------------------------------------------------------ layout

  private makeSlotBg(x: number, y: number, list: SlotList, index: number): void {
    const bg = this.scene.add
      .rectangle(x, y, SLOT, SLOT, hex(PAL.uiBgLight), 0.95)
      .setOrigin(0, 0)
      .setStrokeStyle(1, hex(PAL.uiBorder), 0.7)
      .setInteractive({ useHandCursor: true });
    bg.on("pointerdown", (pointer: Phaser.Input.Pointer) => {
      this.onSlotClick(list, index);
      pointer.event.stopPropagation();
    });
    bg.on("pointerover", () => this.showTooltip(list, index, x, y));
    bg.on("pointerout", () => this.tooltip.setVisible(false));
    this.container.add(bg);
  }

  private slotDisplayPos(i: number): { x: number; y: number } {
    const col = i % INVENTORY_COLS;
    const row = Math.floor(i / INVENTORY_COLS);
    // hotbar row (indices 0-8) renders at the BOTTOM with a small gap
    const displayRow = row === 0 ? INVENTORY_ROWS - 1 : row - 1;
    return {
      x: PX + 16 + col * (SLOT + PAD),
      y: PY + 44 + TOP_H + displayRow * (SLOT + PAD) + (displayRow === INVENTORY_ROWS - 1 ? 8 : 0),
    };
  }

  private craftSlotPos(i: number): { x: number; y: number } {
    const craftX = PX + 16 + 118 + 56;
    const craftY = PY + 44 + 14;
    return {
      x: craftX + (i % 2) * (SLOT + PAD),
      y: craftY + Math.floor(i / 2) * (SLOT + PAD),
    };
  }

  private outputPos(): { x: number; y: number } {
    const craftX = PX + 16 + 118 + 56;
    return { x: craftX + 2 * (SLOT + PAD) + 58, y: PY + 44 + 14 + (SLOT + PAD) / 2 };
  }

  // ------------------------------------------------------------ interaction

  private slotsOf(list: SlotList): (Slot | null)[] {
    return list === "inv" ? this.inventory.slots : this.craftSlots;
  }

  private onSlotClick(list: SlotList, i: number): void {
    const slots = this.slotsOf(list);
    const slot = slots[i] ?? null;
    if (this.cursorStack === null) {
      if (slot) {
        this.cursorStack = slot;
        slots[i] = null;
      }
    } else {
      if (slot && slot.itemId === this.cursorStack.itemId) {
        const max = itemDef(slot.itemId).maxStack;
        const take = Math.min(max - slot.qty, this.cursorStack.qty);
        slot.qty += take;
        this.cursorStack.qty -= take;
        if (this.cursorStack.qty <= 0) this.cursorStack = null;
      } else {
        slots[i] = this.cursorStack;
        this.cursorStack = slot;
      }
    }
    if (list === "inv") bus.emit(EVENTS.inventoryChanged);
    this.refresh();
  }

  /** Recipe currently matched by the 2x2 grid contents (hand recipes, shapeless). */
  private matchedRecipe(): Recipe | null {
    const counts = new Map<string, number>();
    for (const slot of this.craftSlots) {
      if (slot) counts.set(slot.itemId, (counts.get(slot.itemId) ?? 0) + slot.qty);
    }
    if (counts.size === 0) return null;
    for (const recipe of RecipeBook) {
      if (recipe.station !== "hand") continue;
      if (recipe.inputs.length !== counts.size) continue;
      const ok = recipe.inputs.every((input) => (counts.get(input.itemId) ?? 0) >= input.qty);
      if (ok) return recipe;
    }
    return null;
  }

  /** Craft one unit from the 2x2 grid: consume inputs from the grid, output to inventory. */
  private craftFromGrid(): void {
    const recipe = this.matchedRecipe();
    if (!recipe) return;
    for (const input of recipe.inputs) {
      let remaining = input.qty;
      for (let i = 0; i < this.craftSlots.length && remaining > 0; i++) {
        const slot = this.craftSlots[i];
        if (slot?.itemId === input.itemId) {
          const take = Math.min(slot.qty, remaining);
          slot.qty -= take;
          remaining -= take;
          if (slot.qty <= 0) this.craftSlots[i] = null;
        }
      }
    }
    this.inventory.add(recipe.output.itemId, recipe.output.qty);
    playSfx("craft");
    bus.emit(EVENTS.crafted, recipe.output.itemId);
    this.refresh();
  }

  private showTooltip(list: SlotList, i: number, sx: number, sy: number): void {
    const slot = this.slotsOf(list)[i];
    if (!slot || this.cursorStack) {
      this.tooltip.setVisible(false);
      return;
    }
    const def = itemDef(slot.itemId);
    this.tooltipName.setText(def.name);
    this.tooltipDesc.setText(def.description);
    const w = Math.max(this.tooltipName.width, this.tooltipDesc.width) + 16;
    const h = this.tooltipName.height + this.tooltipDesc.height + 14;
    this.tooltipBg.setSize(w, h);
    let tx = sx + SLOT + 6;
    if (tx + w > GAME_WIDTH - 8) tx = sx - w - 6;
    const ty = Math.min(sy, GAME_HEIGHT - h - 8);
    this.tooltip.setPosition(tx, ty);
    this.tooltipName.setPosition(8, 6);
    this.tooltipDesc.setPosition(8, 8 + this.tooltipName.height);
    this.tooltip.setVisible(true);
    this.container.bringToTop(this.tooltip);
  }

  private trackCursor(): void {
    if (!this.visible || !this.cursorIcon) return;
    const p = this.scene.input.activePointer;
    this.cursorIcon.setPosition(p.x, p.y);
    this.cursorText?.setPosition(p.x + 14, p.y + 14);
  }

  // ------------------------------------------------------------ rendering

  private drawStack(x: number, y: number, slot: Slot, ghost = false): void {
    const icon = this.scene.add
      .image(x + SLOT / 2, y + SLOT / 2, itemDef(slot.itemId).textureKey)
      .setScale(0.9);
    if (ghost) icon.setAlpha(0.75);
    this.iconLayer.add(icon);
    if (slot.qty > 1) {
      const t = this.scene.add
        .text(x + SLOT - 4, y + SLOT - 4, `${slot.qty}`, {
          fontFamily: FONT,
          fontSize: "14px",
          fontStyle: "bold",
          color: PAL.uiText,
          resolution: TEXT_RES,
        })
        .setOrigin(1, 1);
      if (ghost) t.setAlpha(0.75);
      this.iconLayer.add(t);
    }
  }

  refresh(): void {
    this.iconLayer.removeAll(true);

    for (let i = 0; i < this.inventory.slots.length; i++) {
      const slot = this.inventory.slots[i];
      if (!slot) continue;
      const { x, y } = this.slotDisplayPos(i);
      this.drawStack(x, y, slot);
    }
    for (let i = 0; i < this.craftSlots.length; i++) {
      const slot = this.craftSlots[i];
      if (!slot) continue;
      const { x, y } = this.craftSlotPos(i);
      this.drawStack(x, y, slot);
    }

    // craft output preview
    const recipe = this.matchedRecipe();
    const out = this.outputPos();
    this.outputBg.setStrokeStyle(2, hex(recipe ? PAL.uiHighlight : PAL.uiDisabled), recipe ? 1 : 0.5);
    if (recipe) {
      this.drawStack(out.x, out.y, { itemId: recipe.output.itemId, qty: recipe.output.qty }, true);
    }

    // cursor stack visual
    this.cursorIcon?.destroy();
    this.cursorText?.destroy();
    this.cursorIcon = null;
    this.cursorText = null;
    if (this.cursorStack) {
      const p = this.scene.input.activePointer;
      this.cursorIcon = this.scene.add
        .image(p.x, p.y, itemDef(this.cursorStack.itemId).textureKey)
        .setDepth(4000)
        .setScale(0.9);
      if (this.cursorStack.qty > 1) {
        this.cursorText = this.scene.add
          .text(p.x + 14, p.y + 14, `${this.cursorStack.qty}`, {
            fontFamily: FONT,
            fontSize: "14px",
            fontStyle: "bold",
            color: PAL.uiText,
            resolution: TEXT_RES,
          })
          .setDepth(4001);
      }
    }
  }

  open(): void {
    this.visible = true;
    this.container.setVisible(true);
    this.refresh();
  }

  close(): void {
    // return held cursor stack + craft grid contents to inventory
    if (this.cursorStack) {
      this.inventory.add(this.cursorStack.itemId, this.cursorStack.qty);
      this.cursorStack = null;
    }
    for (let i = 0; i < this.craftSlots.length; i++) {
      const slot = this.craftSlots[i];
      if (slot) {
        this.inventory.add(slot.itemId, slot.qty);
        this.craftSlots[i] = null;
      }
    }
    this.visible = false;
    this.container.setVisible(false);
    this.tooltip.setVisible(false);
    this.refresh();
  }
}
