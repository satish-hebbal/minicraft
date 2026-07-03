/** Title screen + first-run how-to-play card (PRD M9). */

import Phaser from "phaser";
import { GAME_HEIGHT, GAME_WIDTH, SCENE_KEYS } from "../config/constants";
import { hex, PAL } from "../config/palette";
import { getGameState } from "../core/GameState";
import { CharacterEditor } from "../ui/CharacterEditor";
import { FONT, TEXT_RES, label, panel } from "../ui/uiKit";

export class TitleScene extends Phaser.Scene {
  private showingHelp = false;
  private editor: CharacterEditor | null = null;

  constructor() {
    super(SCENE_KEYS.title);
  }

  create(): void {
    this.showingHelp = false;
    this.cameras.main.setBackgroundColor(hex(PAL.uiBg));
    const cx = GAME_WIDTH / 2;
    const state = getGameState(this);

    // ---- header ----
    this.add
      .text(cx, 62, "TILELANDS", {
        fontFamily: FONT,
        fontSize: "52px",
        color: PAL.uiHighlight,
        fontStyle: "bold",
        resolution: TEXT_RES,
      })
      .setOrigin(0.5);
    this.add
      .text(cx, 102, "a cozy top-down crafting sandbox", {
        fontFamily: FONT,
        fontSize: "16px",
        color: PAL.uiTextDim,
        resolution: TEXT_RES,
      })
      .setOrigin(0.5);

    // ---- about the game ----
    this.add
      .text(
        cx,
        146,
        "Wander an endless, procedurally generated world. Chop, mine and gather,\n" +
          "craft tools at your own table, build with walls and fences, swim across\n" +
          "lakes, meet villagers, and keep a torch lit when night rolls in.",
        {
          fontFamily: FONT,
          fontSize: "13px",
          color: PAL.uiText,
          align: "center",
          lineSpacing: 5,
          resolution: TEXT_RES,
        },
      )
      .setOrigin(0.5, 0);

    // ---- feature strip: icon + label pairs drawn from the real game textures ----
    const features: Array<[string, string]> = [
      ["tree", "Gather & build"],
      ["crafting_table", "Craft & recipes"],
      ["torch", "Day / night"],
      ["house_door", "Villages"],
      ["water", "Swimming"],
      ["player", "Your character"],
    ];
    const fw = 130;
    const fx0 = cx - ((features.length - 1) * fw) / 2;
    features.forEach(([key, text], i) => {
      const x = fx0 + i * fw;
      const icon =
        key === "player"
          ? this.add.image(x, 262, "player", "down-1")
          : this.add.image(x, 262, key);
      icon.setScale(key === "tree" ? 0.8 : 1.1);
      if (key === "tree") icon.setOrigin(0.5, 0.62);
      this.add
        .text(x, 296, text, {
          fontFamily: FONT,
          fontSize: "12px",
          color: PAL.uiTextDim,
          resolution: TEXT_RES,
        })
        .setOrigin(0.5, 0);
    });

    // ---- buttons ----
    const playLabel = state.hasSave() ? "▶  Continue" : "▶  Play";
    const play = this.button(cx - 190, 348, 230, 46, playLabel, true, () => this.begin());
    this.tweens.add({ targets: play, alpha: 0.85, duration: 800, yoyo: true, repeat: -1, ease: "Sine.easeInOut" });
    this.button(cx + 60, 348, 130, 46, "Customize", false, () => this.editor?.open());

    this.add
      .text(cx, 408, "ENTER to play  ·  P to customize your character", {
        fontFamily: FONT,
        fontSize: "13px",
        color: PAL.uiTextDim,
        resolution: TEXT_RES,
      })
      .setOrigin(0.5);
    if (state.hasSave()) {
      this.add
        .text(cx, 430, "N for a fresh world (erases save)", {
          fontFamily: FONT,
          fontSize: "12px",
          color: PAL.uiTextDim,
          resolution: TEXT_RES,
        })
        .setOrigin(0.5);
      this.input.keyboard?.once("keydown-N", () => {
        state.saves.clear();
        window.location.reload();
      });
    }
    this.add
      .text(cx, 452, "In game: WASD move · Space interact · E inventory · Esc menu", {
        fontFamily: FONT,
        fontSize: "12px",
        color: PAL.uiTextDim,
        resolution: TEXT_RES,
      })
      .setOrigin(0.5);

    // decorative tile strip along the bottom
    const tiles = ["grass", "tree", "grass2", "torch", "grass3", "crafting_table", "grass", "fence", "grass_dark", "mushroom", "grass2", "flower_red"];
    tiles.forEach((key, i) => {
      this.add.image(cx + (i - tiles.length / 2) * 44 + 22, GAME_HEIGHT - 12, key).setScale(1.1).setOrigin(0.5, 1);
    });

    this.editor = new CharacterEditor(this, state);
    this.input.keyboard?.on("keydown-P", () => {
      if (this.showingHelp || !this.editor) return;
      if (this.editor.visible) this.editor.close();
      else this.editor.open();
    });
    this.input.keyboard?.on("keydown-ESC", () => this.editor?.close());
    this.input.keyboard?.on("keydown-ENTER", () => this.begin());
  }

  /** Simple clickable button in the home-page style. */
  private button(
    x: number,
    y: number,
    w: number,
    h: number,
    text: string,
    primary: boolean,
    onClick: () => void,
  ): Phaser.GameObjects.Container {
    const container = this.add.container(0, 0);
    const bg = this.add
      .rectangle(x, y, w, h, hex(primary ? PAL.uiHighlight : PAL.uiBgLight), primary ? 0.92 : 0.95)
      .setOrigin(0, 0)
      .setStrokeStyle(2, hex(PAL.uiBorder), 1)
      .setInteractive({ useHandCursor: true });
    bg.on("pointerdown", () => {
      if (!this.showingHelp) onClick();
    });
    container.add(bg);
    container.add(
      this.add
        .text(x + w / 2, y + h / 2, text, {
          fontFamily: FONT,
          fontSize: "17px",
          fontStyle: "bold",
          color: primary ? PAL.uiBg : PAL.uiText,
          resolution: TEXT_RES,
        })
        .setOrigin(0.5),
    );
    return container;
  }

  private begin(): void {
    if (this.showingHelp || this.editor?.visible) return;
    const state = getGameState(this);
    if (!state.seenHowToPlay) {
      this.showHelp();
      return;
    }
    this.startGame();
  }

  private showHelp(): void {
    this.showingHelp = true;
    const pw = 520;
    const ph = 400;
    const px = (GAME_WIDTH - pw) / 2;
    const py = (GAME_HEIGHT - ph) / 2;
    panel(this, px, py, pw, ph).setDepth(10);
    const lines = [
      ["How to play", ""],
      ["WASD / Arrows", "move (into water to swim)"],
      ["Space / Left-click (hold)", "break the tile you face"],
      ["Space / Right-click", "place selected item / talk / interact"],
      ["E", "inventory"],
      ["C", "craft by hand (find a table for more)"],
      ["R", "recipe book — what can I make?"],
      ["P", "customize your character"],
      ["[ / ]", "zoom out / in"],
      ["1-9 / mouse wheel", "select hotbar slot"],
      ["Walk into a door", "enter a house"],
      ["Esc", "menu (settings / exit) or close panels"],
      ["", ""],
      ["Press ENTER to start", ""],
    ];
    lines.forEach((pair, i) => {
      const [k, v] = pair;
      const y = py + 18 + i * 26;
      label(this, px + 28, y, k ?? "", i === 0 ? 17 : 13, i === 0 ? PAL.uiHighlight : PAL.uiText).setDepth(11);
      if (v) label(this, px + 268, y, v, 13, PAL.uiTextDim).setDepth(11);
    });
    this.input.keyboard?.once("keydown-ENTER", () => {
      const state = getGameState(this);
      state.seenHowToPlay = true;
      this.startGame();
    });
  }

  private startGame(): void {
    this.scene.start(SCENE_KEYS.world);
    this.scene.launch(SCENE_KEYS.ui);
  }
}
