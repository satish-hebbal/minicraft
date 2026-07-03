/**
 * Always-visible key reference in the bottom-right corner of the HUD (V3):
 * tells players which keys open which feature. Toggleable in the pause menu.
 */

import Phaser from "phaser";
import { GAME_HEIGHT, GAME_WIDTH } from "../config/constants";
import { PAL } from "../config/palette";
import { FONT, TEXT_RES } from "./uiKit";

const LINES = [
  "[E] Inventory   [R] Recipes",
  "[C] Craft       [P] Character",
  "[ [ / ] ] Zoom  [Esc] Menu",
  "[Space/F] Interact / hold to break",
];

export class ControlsHint {
  private readonly text: Phaser.GameObjects.Text;

  constructor(scene: Phaser.Scene) {
    this.text = scene.add
      .text(GAME_WIDTH - 10, GAME_HEIGHT - 8, LINES.join("\n"), {
        fontFamily: FONT,
        fontSize: "11px",
        color: PAL.uiTextDim,
        align: "right",
        backgroundColor: "rgba(43,33,25,0.7)",
        padding: { x: 8, y: 5 },
        resolution: TEXT_RES,
      })
      .setOrigin(1, 1)
      .setDepth(950);
  }

  setVisible(visible: boolean): void {
    this.text.setVisible(visible);
  }

  get visible(): boolean {
    return this.text.visible;
  }
}
