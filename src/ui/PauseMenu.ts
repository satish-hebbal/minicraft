/**
 * Pause / settings menu (V3 corrections), opened with Esc during play.
 * Classic top-down-RPG style: resume, game settings (sound, minimap, hints,
 * controls help, FPS counter), zoom control, and Exit to Home.
 */

import Phaser from "phaser";
import { GAME_HEIGHT, GAME_WIDTH, ZOOM_LEVELS } from "../config/constants";
import { hex, PAL } from "../config/palette";
import { EVENTS, bus } from "../core/events";
import type { GameState } from "../core/GameState";
import type { Settings } from "../core/settings";
import { label, panel } from "./uiKit";

const PANEL_W = 400;
const PANEL_H = 430;
const PX = (GAME_WIDTH - PANEL_W) / 2;
const PY = (GAME_HEIGHT - PANEL_H) / 2;
const ROW_H = 40;

const TOGGLES: Array<{ key: keyof Settings; name: string }> = [
  { key: "sfxOn", name: "Sound effects" },
  { key: "showMinimap", name: "Minimap & compass" },
  { key: "showHints", name: "Hints & objectives" },
  { key: "showControls", name: "Controls help" },
  { key: "showFps", name: "FPS counter" },
];

export class PauseMenu {
  private readonly container: Phaser.GameObjects.Container;
  private rows: Phaser.GameObjects.Container | null = null;
  visible = false;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly state: GameState,
    private readonly onResume: () => void,
  ) {
    this.container = scene.add.container(0, 0).setDepth(2600).setVisible(false);
    // dim the world behind the menu
    this.container.add(
      scene.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, hex(PAL.uiBg), 0.45).setOrigin(0, 0),
    );
    this.container.add(panel(scene, PX, PY, PANEL_W, PANEL_H));
    this.container.add(label(scene, PX + PANEL_W / 2, PY + 14, "Menu", 22, PAL.uiHighlight).setOrigin(0.5, 0));
    this.container.add(
      label(scene, PX + PANEL_W / 2, PY + 40, "Esc to resume", 12, PAL.uiTextDim).setOrigin(0.5, 0),
    );
  }

  refresh(): void {
    if (!this.visible) return;
    this.rows?.destroy();
    this.rows = this.scene.add.container(0, 0);
    this.container.add(this.rows);
    const rows = this.rows;
    const scene = this.scene;

    // ---- settings toggles ----
    TOGGLES.forEach((toggle, i) => {
      const y = PY + 68 + i * ROW_H;
      const on = this.state.settings[toggle.key];
      rows.add(label(scene, PX + 28, y + 6, toggle.name, 14, PAL.uiText));
      const btn = scene.add
        .rectangle(PX + PANEL_W - 100, y, 72, 28, hex(on ? PAL.uiHighlight : PAL.uiBgLight), on ? 0.9 : 0.95)
        .setOrigin(0, 0)
        .setStrokeStyle(2, hex(PAL.uiBorder), 0.9)
        .setInteractive({ useHandCursor: true });
      btn.on("pointerdown", (pointer: Phaser.Input.Pointer) => {
        this.state.updateSetting(toggle.key, !this.state.settings[toggle.key]);
        this.refresh();
        pointer.event.stopPropagation();
      });
      rows.add(btn);
      rows.add(
        label(scene, PX + PANEL_W - 64, y + 7, on ? "On" : "Off", 12, on ? PAL.uiBg : PAL.uiTextDim)
          .setOrigin(0.5, 0),
      );
    });

    // ---- zoom stepper ----
    const zy = PY + 68 + TOGGLES.length * ROW_H;
    rows.add(label(scene, PX + 28, zy + 6, "Zoom", 14, PAL.uiText));
    rows.add(
      label(scene, PX + PANEL_W - 86, zy + 6, `${this.state.zoom}x`, 14, PAL.uiHighlight).setOrigin(0.5, 0),
    );
    ([["-", -1, PX + PANEL_W - 140], ["+", 1, PX + PANEL_W - 60]] as const).forEach(([sign, dir, bx]) => {
      const canStep = dir < 0 ? this.state.zoomIndex > 0 : this.state.zoomIndex < ZOOM_LEVELS.length - 1;
      const btn = scene.add
        .rectangle(bx, zy, 28, 28, hex(PAL.uiBgLight), canStep ? 0.95 : 0.5)
        .setOrigin(0, 0)
        .setStrokeStyle(2, hex(canStep ? PAL.uiBorder : PAL.uiDisabled), 0.9);
      if (canStep) {
        btn.setInteractive({ useHandCursor: true });
        btn.on("pointerdown", (pointer: Phaser.Input.Pointer) => {
          this.state.cycleZoom(dir);
          this.refresh();
          pointer.event.stopPropagation();
        });
      }
      rows.add(btn);
      rows.add(label(scene, bx + 14, zy + 5, sign, 15, canStep ? PAL.uiText : PAL.uiDisabled).setOrigin(0.5, 0));
    });

    // ---- resume / exit ----
    const by = PY + PANEL_H - 56;
    const buttons: Array<[string, string, () => void]> = [
      ["Resume", PAL.uiHighlight, () => this.onResume()],
      ["Exit to Home", PAL.uiBgLight, () => bus.emit(EVENTS.exitToHome)],
    ];
    buttons.forEach(([text, color, onClick], i) => {
      const bx = PX + 28 + i * 180;
      const primary = i === 0;
      const btn = scene.add
        .rectangle(bx, by, 164, 34, hex(color), primary ? 0.9 : 0.95)
        .setOrigin(0, 0)
        .setStrokeStyle(2, hex(PAL.uiBorder), 0.9)
        .setInteractive({ useHandCursor: true });
      btn.on("pointerdown", (pointer: Phaser.Input.Pointer) => {
        onClick();
        pointer.event.stopPropagation();
      });
      rows.add(btn);
      rows.add(
        label(scene, bx + 82, by + 9, text, 14, primary ? PAL.uiBg : PAL.uiText).setOrigin(0.5, 0),
      );
    });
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
