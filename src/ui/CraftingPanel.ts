/** Crafting panel: lists recipes, enabled when craftable (PRD §10, M5). */

import Phaser from "phaser";
import { GAME_HEIGHT, GAME_WIDTH } from "../config/constants";
import { hex, PAL } from "../config/palette";
import { itemDef } from "../data/items";
import type { Recipe } from "../data/recipes";
import { FONT, TEXT_RES, label, panel } from "./uiKit";
import type { CraftingSystem, Station } from "../systems/CraftingSystem";

const ROW_H = 42;

export class CraftingPanel {
  private readonly container: Phaser.GameObjects.Container;
  private rows: Phaser.GameObjects.Container | null = null;
  private station: Station = "hand";
  private titleText: Phaser.GameObjects.Text;
  visible = false;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly crafting: CraftingSystem,
  ) {
    this.container = scene.add.container(0, 0).setDepth(2100).setVisible(false);
    const pw = 470;
    const ph = 500;
    const px = (GAME_WIDTH - pw) / 2;
    const py = (GAME_HEIGHT - ph) / 2;
    this.container.add(panel(scene, px, py, pw, ph));
    this.titleText = label(scene, px + 16, py + 12, "Crafting", 20, PAL.uiHighlight);
    this.container.add(this.titleText);
    this.container.add(
      label(scene, px + pw - 16, py + 14, "Esc to close", 13, PAL.uiTextDim).setOrigin(1, 0),
    );
  }

  open(station: Station): void {
    this.station = station;
    this.visible = true;
    this.titleText.setText(station === "crafting_table" ? "Crafting Table" : "Crafting (by hand)");
    this.container.setVisible(true);
    this.refresh();
  }

  close(): void {
    this.visible = false;
    this.container.setVisible(false);
  }

  refresh(): void {
    if (!this.visible) return;
    this.rows?.destroy();
    this.rows = this.scene.add.container(0, 0);
    this.container.add(this.rows);

    const pw = 470;
    const px = (GAME_WIDTH - pw) / 2;
    const py = (GAME_HEIGHT - 500) / 2;
    const recipes = this.crafting.recipesFor(this.station);

    recipes.forEach((recipe, idx) => {
      const y = py + 44 + idx * ROW_H;
      const can = this.crafting.canCraft(recipe);
      const rows = this.rows;
      if (!rows) return;

      const bg = this.scene.add
        .rectangle(px + 12, y, pw - 24, ROW_H - 4, hex(can ? PAL.uiBgLight : PAL.uiBg), can ? 0.95 : 0.6)
        .setOrigin(0, 0)
        .setStrokeStyle(1, hex(can ? PAL.uiBorder : PAL.uiDisabled), 0.8);
      if (can) {
        bg.setInteractive({ useHandCursor: true });
        bg.on("pointerdown", (pointer: Phaser.Input.Pointer) => {
          this.craftOne(recipe);
          pointer.event.stopPropagation();
        });
        bg.on("pointerover", () => bg.setFillStyle(hex(PAL.uiBorder), 0.35));
        bg.on("pointerout", () => bg.setFillStyle(hex(PAL.uiBgLight), 0.95));
      }
      rows.add(bg);

      const out = itemDef(recipe.output.itemId);
      const icon = this.scene.add.image(px + 34, y + ROW_H / 2 - 2, out.textureKey).setScale(0.72);
      if (!can) icon.setAlpha(0.4);
      rows.add(icon);

      const name = this.scene.add.text(
        px + 56,
        y + 6,
        `${out.name}${recipe.output.qty > 1 ? ` x${recipe.output.qty}` : ""}`,
        {
          fontFamily: FONT,
          fontSize: "16px", fontStyle: "bold",
          color: can ? PAL.uiText : PAL.uiDisabled,
          resolution: TEXT_RES,
        },
      );
      rows.add(name);

      const inputs = recipe.inputs
        .map((i) => `${itemDef(i.itemId).name} x${i.qty}`)
        .join("  +  ");
      const inputText = this.scene.add.text(px + 56, y + 21, inputs, {
        fontFamily: FONT,
        fontSize: "12px",
        color: can ? PAL.uiTextDim : PAL.uiDisabled,
        resolution: TEXT_RES,
      });
      rows.add(inputText);

      if (recipe.station === "crafting_table") {
        const tag = this.scene.add
          .text(px + pw - 22, y + ROW_H / 2 - 2, "table", {
            fontFamily: FONT,
            fontSize: "11px",
            color: PAL.uiTextDim,
            resolution: TEXT_RES,
          })
          .setOrigin(1, 0.5);
        rows.add(tag);
      }
    });
  }

  private craftOne(recipe: Recipe): void {
    if (this.crafting.craft(recipe)) this.refresh();
  }
}
