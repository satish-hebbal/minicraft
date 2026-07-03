/** Persistent bottom-center hotbar (PRD §10). */

import Phaser from "phaser";
import { GAME_HEIGHT, GAME_WIDTH, HOTBAR_SIZE } from "../config/constants";
import { hex, PAL } from "../config/palette";
import { itemDef } from "../data/items";
import { FONT, TEXT_RES } from "./uiKit";
import type { InventorySystem } from "../systems/InventorySystem";

export const SLOT = 44;
const PAD = 4;

export class Hotbar {
  private readonly container: Phaser.GameObjects.Container;
  private readonly slotBgs: Phaser.GameObjects.Rectangle[] = [];
  private readonly icons: (Phaser.GameObjects.Image | null)[] = [];
  private readonly counts: Phaser.GameObjects.Text[] = [];

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly inventory: InventorySystem,
  ) {
    const totalW = HOTBAR_SIZE * (SLOT + PAD) - PAD;
    const x0 = (GAME_WIDTH - totalW) / 2;
    const y = GAME_HEIGHT - SLOT - 10;
    this.container = scene.add.container(0, 0).setDepth(1000);

    for (let i = 0; i < HOTBAR_SIZE; i++) {
      const sx = x0 + i * (SLOT + PAD);
      const bg = scene.add
        .rectangle(sx, y, SLOT, SLOT, hex(PAL.uiBg), 0.88)
        .setOrigin(0, 0)
        .setStrokeStyle(2, hex(PAL.uiBorder), 0.9)
        .setInteractive({ useHandCursor: true });
      bg.on("pointerdown", () => this.inventory.selectHotbar(i));
      this.slotBgs.push(bg);
      this.container.add(bg);

      const num = scene.add.text(sx + 3, y + 2, `${i + 1}`, {
        fontFamily: FONT,
        fontSize: "11px",
        color: PAL.uiTextDim,
        resolution: TEXT_RES,
      });
      this.container.add(num);

      this.icons.push(null);
      const count = scene.add
        .text(sx + SLOT - 4, y + SLOT - 4, "", {
          fontFamily: FONT,
          fontSize: "14px", fontStyle: "bold",
          color: PAL.uiText,
          resolution: TEXT_RES,
        })
        .setOrigin(1, 1);
      this.counts.push(count);
      this.container.add(count);
    }
    this.refresh();
  }

  refresh(): void {
    const totalW = HOTBAR_SIZE * (SLOT + PAD) - PAD;
    const x0 = (GAME_WIDTH - totalW) / 2;
    const y = GAME_HEIGHT - SLOT - 10;
    for (let i = 0; i < HOTBAR_SIZE; i++) {
      const slot = this.inventory.slots[i] ?? null;
      const selected = this.inventory.selectedHotbar === i;
      const bg = this.slotBgs[i];
      if (bg) {
        bg.setStrokeStyle(selected ? 3 : 2, hex(selected ? PAL.uiHighlight : PAL.uiBorder), 1);
        bg.setFillStyle(hex(selected ? PAL.uiBgLight : PAL.uiBg), 0.88);
      }
      this.icons[i]?.destroy();
      this.icons[i] = null;
      const count = this.counts[i];
      if (slot) {
        const icon = this.scene.add
          .image(x0 + i * (SLOT + PAD) + SLOT / 2, y + SLOT / 2, itemDef(slot.itemId).textureKey)
          .setScale(0.9);
        this.container.add(icon);
        // keep counts above icons
        if (count) this.container.bringToTop(count);
        this.icons[i] = icon;
        count?.setText(slot.qty > 1 ? `${slot.qty}` : "");
      } else {
        count?.setText("");
      }
    }
  }

  setVisible(visible: boolean): void {
    this.container.setVisible(visible);
  }
}
