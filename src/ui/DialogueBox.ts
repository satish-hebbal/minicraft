/** Bottom dialogue box with speaker name and blinking continue caret (PRD §10, M6). */

import Phaser from "phaser";
import { GAME_HEIGHT, GAME_WIDTH } from "../config/constants";
import { PAL } from "../config/palette";
import { EVENTS, bus } from "../core/events";
import { playSfx } from "../core/sfx";
import { FONT, TEXT_RES, label, panel } from "./uiKit";

export class DialogueBox {
  private readonly container: Phaser.GameObjects.Container;
  private readonly speakerText: Phaser.GameObjects.Text;
  private readonly lineText: Phaser.GameObjects.Text;
  private readonly caret: Phaser.GameObjects.Text;
  private lines: string[] = [];
  private index = 0;
  private openedAt = 0;
  visible = false;

  constructor(scene: Phaser.Scene) {
    const pw = 640;
    const ph = 118;
    const px = (GAME_WIDTH - pw) / 2;
    const py = GAME_HEIGHT - ph - 70;

    this.container = scene.add.container(0, 0).setDepth(2500).setVisible(false);
    this.container.add(panel(scene, px, py, pw, ph));
    this.speakerText = label(scene, px + 18, py + 10, "", 16, PAL.uiHighlight);
    this.lineText = scene.add.text(px + 18, py + 34, "", {
      fontFamily: FONT,
      fontSize: "19px",
      color: PAL.uiText,
      resolution: TEXT_RES,
      wordWrap: { width: pw - 48 },
    });
    this.caret = label(scene, px + pw - 26, py + ph - 26, "▼", 15, PAL.uiHighlight);
    this.container.add([this.speakerText, this.lineText, this.caret]);

    scene.tweens.add({
      targets: this.caret,
      alpha: 0.15,
      duration: 450,
      yoyo: true,
      repeat: -1,
      ease: "Sine.easeInOut",
    });
  }

  start(speaker: string, lines: string[]): void {
    this.lines = lines.length > 0 ? lines : ["..."];
    this.index = 0;
    this.openedAt = performance.now();
    this.visible = true;
    playSfx("talk");
    this.speakerText.setText(speaker);
    this.lineText.setText(this.lines[0] ?? "");
    this.container.setVisible(true);
  }

  /** Advance to next line; ends the dialogue after the last one. */
  advance(): void {
    // the key/click that OPENED the dialogue also reaches this handler — ignore it
    if (performance.now() - this.openedAt < 150) return;
    playSfx("talk");
    this.index += 1;
    if (this.index >= this.lines.length) {
      this.end();
      return;
    }
    this.lineText.setText(this.lines[this.index] ?? "");
  }

  end(): void {
    this.visible = false;
    this.container.setVisible(false);
    bus.emit(EVENTS.dialogueEnd);
  }
}
