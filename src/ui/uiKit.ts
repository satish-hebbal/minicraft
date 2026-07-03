/** Shared cozy UI drawing helpers (PRD §2 UI direction). */

import Phaser from "phaser";
import { hex, PAL } from "../config/palette";

export const FONT = "Consolas, Menlo, 'Courier New', monospace";

/** Shared text resolution — canvas is scaled up by Scale.FIT, so render text sharper. */
export const TEXT_RES = 3;

export function panel(
  scene: Phaser.Scene,
  x: number,
  y: number,
  w: number,
  h: number,
): Phaser.GameObjects.Graphics {
  const g = scene.add.graphics();
  g.fillStyle(hex(PAL.uiBg), 0.94);
  g.fillRoundedRect(x, y, w, h, 8);
  g.lineStyle(2, hex(PAL.uiBorder), 1);
  g.strokeRoundedRect(x, y, w, h, 8);
  g.lineStyle(1, hex(PAL.uiBgLight), 1);
  g.strokeRoundedRect(x + 3, y + 3, w - 6, h - 6, 6);
  return g;
}

export function label(
  scene: Phaser.Scene,
  x: number,
  y: number,
  text: string,
  size = 16,
  color: string = PAL.uiText,
): Phaser.GameObjects.Text {
  return scene.add.text(x, y, text, {
    fontFamily: FONT,
    fontSize: `${size}px`,
    fontStyle: "bold",
    color,
    resolution: TEXT_RES,
  });
}
