/** Overlay scene: HUD, panels, dialogue, day/night tint, toasts (PRD §10). */

import Phaser from "phaser";
import { GAME_HEIGHT, GAME_WIDTH, HOTBAR_SIZE, SCENE_KEYS } from "../config/constants";
import { PAL } from "../config/palette";
import { EVENTS, bus, type DialogueRequest } from "../core/events";
import { expose } from "../core/debug";
import { getGameState, type GameState } from "../core/GameState";
import { Hotbar } from "../ui/Hotbar";
import { InventoryPanel } from "../ui/InventoryPanel";
import { CraftingPanel } from "../ui/CraftingPanel";
import { RecipeBookPanel } from "../ui/RecipeBookPanel";
import { CharacterEditor } from "../ui/CharacterEditor";
import { TileEditor } from "../ui/TileEditor";
import { PauseMenu } from "../ui/PauseMenu";
import { ControlsHint } from "../ui/ControlsHint";
import { setSfxEnabled } from "../core/sfx";
import { DialogueBox } from "../ui/DialogueBox";
import { Minimap } from "../ui/Minimap";
import { FONT, TEXT_RES } from "../ui/uiKit";
import { Onboarding } from "../systems/Onboarding";
import { applyAppearance, type Appearance } from "../gfx/appearance";
import type { Station } from "../systems/CraftingSystem";

export class UIScene extends Phaser.Scene {
  private state!: GameState;
  private hotbar!: Hotbar;
  private inventoryPanel!: InventoryPanel;
  private craftingPanel!: CraftingPanel;
  private recipeBook!: RecipeBookPanel;
  private characterEditor!: CharacterEditor;
  private tileEditor!: TileEditor;
  private pauseMenu!: PauseMenu;
  private controlsHint!: ControlsHint;
  private fpsText!: Phaser.GameObjects.Text;
  private fpsTimer = 0;
  private dialogue!: DialogueBox;
  private nightOverlay!: Phaser.GameObjects.Rectangle;
  private toastText!: Phaser.GameObjects.Text;
  private toastTimer = 0;
  private minimap!: Minimap;
  private onboarding!: Onboarding;
  private objectiveText!: Phaser.GameObjects.Text;

  constructor() {
    super(SCENE_KEYS.ui);
  }

  create(): void {
    this.state = getGameState(this);

    // day/night multiply tint — drawn first so UI on top stays untinted
    this.nightOverlay = this.add
      .rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, 0xffffff, 1)
      .setOrigin(0, 0)
      .setDepth(0)
      .setBlendMode(Phaser.BlendModes.MULTIPLY);

    this.hotbar = new Hotbar(this, this.state.inventory);
    this.inventoryPanel = new InventoryPanel(this, this.state.inventory);
    this.craftingPanel = new CraftingPanel(this, this.state.crafting);
    this.recipeBook = new RecipeBookPanel(this, this.state.crafting, this.state.inventory);
    this.characterEditor = new CharacterEditor(this, this.state);
    this.tileEditor = new TileEditor(this, this.state);
    this.pauseMenu = new PauseMenu(this, this.state, () => this.closeAll());
    this.controlsHint = new ControlsHint(this);
    this.dialogue = new DialogueBox(this);
    this.minimap = new Minimap(this);
    setSfxEnabled(this.state.settings.sfxOn);
    // FPS counter (pause-menu toggle), tucked under the minimap
    this.fpsText = this.add
      .text(GAME_WIDTH - 18, 188, "", {
        fontFamily: FONT,
        fontSize: "12px",
        fontStyle: "bold",
        color: PAL.uiHighlight,
        backgroundColor: "rgba(43,33,25,0.7)",
        padding: { x: 6, y: 3 },
        resolution: TEXT_RES,
      })
      .setOrigin(1, 0)
      .setDepth(950)
      .setVisible(false);
    expose("__UI", this);
    // programmatic appearance hook (also used by scripts/verify.mjs)
    this.game.registry.set("applyAppearance", (a: Appearance | null) => {
      this.state.appearance = a;
      applyAppearance(this, a);
    });

    // onboarding hints + objective line (V1 corrections §3/§4)
    this.onboarding = new Onboarding(this.state);
    this.onboarding.start();
    this.objectiveText = this.add
      .text(14, 12, "", {
        fontFamily: FONT,
        fontSize: "14px",
        fontStyle: "bold",
        color: PAL.uiHighlight,
        backgroundColor: "rgba(43,33,25,0.82)",
        padding: { x: 10, y: 6 },
        resolution: TEXT_RES,
      })
      .setDepth(950)
      .setVisible(false);

    this.toastText = this.add
      .text(GAME_WIDTH / 2, GAME_HEIGHT - 78, "", {
        fontFamily: FONT,
        fontSize: "16px", fontStyle: "bold",
        color: PAL.uiText,
        backgroundColor: "rgba(43,33,25,0.85)",
        padding: { x: 8, y: 4 },
        resolution: TEXT_RES,
      })
      .setOrigin(0.5)
      .setDepth(5000)
      .setVisible(false);

    // --- bus wiring ---
    bus.on(EVENTS.inventoryChanged, this.onInventoryChanged, this);
    bus.on(EVENTS.hotbarSelect, this.onInventoryChanged, this);
    bus.on(EVENTS.openCrafting, this.onOpenCrafting, this);
    bus.on(EVENTS.dialogueStart, this.onDialogueStart, this);
    bus.on(EVENTS.toast, this.onToast, this);
    bus.on(EVENTS.openRecipeBook, this.onOpenRecipeBook, this);
    bus.on(EVENTS.settingsChanged, this.onSettingsChanged, this);
    bus.on(EVENTS.exitToHome, this.exitToHome, this);
    bus.on(EVENTS.openTileEditor, this.onOpenTileEditor, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      bus.off(EVENTS.inventoryChanged, this.onInventoryChanged, this);
      bus.off(EVENTS.hotbarSelect, this.onInventoryChanged, this);
      bus.off(EVENTS.openCrafting, this.onOpenCrafting, this);
      bus.off(EVENTS.dialogueStart, this.onDialogueStart, this);
      bus.off(EVENTS.toast, this.onToast, this);
      bus.off(EVENTS.openRecipeBook, this.onOpenRecipeBook, this);
      bus.off(EVENTS.settingsChanged, this.onSettingsChanged, this);
      bus.off(EVENTS.exitToHome, this.exitToHome, this);
      bus.off(EVENTS.openTileEditor, this.onOpenTileEditor, this);
      this.onboarding.destroy();
    });

    // --- input ---
    const kb = this.input.keyboard;
    if (kb) {
      kb.on("keydown-E", () => {
        if (this.dialogue.visible || this.characterEditor.visible) return;
        if (this.inventoryPanel.visible) this.closeAll();
        else {
          this.craftingPanel.close();
          this.recipeBook.close();
          this.inventoryPanel.open();
          this.syncModal();
        }
      });
      kb.on("keydown-C", () => {
        if (this.dialogue.visible || this.characterEditor.visible) return;
        if (this.craftingPanel.visible) this.closeAll();
        else {
          this.inventoryPanel.close();
          this.recipeBook.close();
          this.craftingPanel.open("hand");
          this.syncModal();
        }
      });
      // recipe guidebook (V2 §1)
      kb.on("keydown-R", () => {
        if (this.dialogue.visible || this.characterEditor.visible) return;
        if (this.recipeBook.visible) this.closeAll();
        else this.onOpenRecipeBook();
      });
      // character editor (V2 §3)
      kb.on("keydown-P", () => {
        if (this.dialogue.visible) return;
        if (this.characterEditor.visible) this.closeAll();
        else {
          this.inventoryPanel.close();
          this.craftingPanel.close();
          this.recipeBook.close();
          this.characterEditor.open();
          this.syncModal();
        }
      });
      // asset (tile) editor
      kb.on("keydown-T", () => {
        if (this.dialogue.visible) return;
        if (this.tileEditor.visible) this.closeAll();
        else this.onOpenTileEditor();
      });
      // Esc: close whatever is open; with nothing open it IS the pause menu (V3)
      kb.on("keydown-ESC", () => {
        if (this.anyModal()) this.closeAll();
        else {
          this.pauseMenu.open();
          this.syncModal();
        }
      });
      // camera zoom steps (V2 §2): [ zooms out, ] zooms in; works in world + interior
      kb.on("keydown-OPEN_BRACKET", () => this.onToast(`Zoom ${this.state.cycleZoom(-1)}x`, 900));
      kb.on("keydown-CLOSED_BRACKET", () => this.onToast(`Zoom ${this.state.cycleZoom(1)}x`, 900));
      kb.on("keydown-SPACE", () => {
        if (this.dialogue.visible) this.dialogue.advance();
      });
      for (let i = 1; i <= HOTBAR_SIZE; i++) {
        kb.on(`keydown-${i === 10 ? "ZERO" : ["ONE", "TWO", "THREE", "FOUR", "FIVE", "SIX", "SEVEN", "EIGHT", "NINE"][i - 1]}`, () => {
          if (!this.anyModal()) this.state.inventory.selectHotbar(i - 1);
        });
      }
    }
    this.input.on("wheel", (_p: unknown, _dx: number, dy: number) => {
      if (this.anyModal()) return;
      const dir = dy > 0 ? 1 : -1;
      this.state.inventory.selectHotbar(this.state.inventory.selectedHotbar + dir);
    });
    this.input.on("pointerdown", () => {
      if (this.dialogue.visible) this.dialogue.advance();
    });

    bus.on(EVENTS.dialogueEnd, this.syncModal, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      bus.off(EVENTS.dialogueEnd, this.syncModal, this);
    });
  }

  private onInventoryChanged(): void {
    this.hotbar.refresh();
    if (this.inventoryPanel.visible) this.inventoryPanel.refresh();
    if (this.craftingPanel.visible) this.craftingPanel.refresh();
    if (this.recipeBook.visible) this.recipeBook.refresh();
  }

  private onOpenCrafting(station: Station): void {
    this.inventoryPanel.close();
    this.recipeBook.close();
    this.craftingPanel.open(station);
    this.syncModal();
  }

  private onOpenRecipeBook(): void {
    this.inventoryPanel.close();
    this.craftingPanel.close();
    this.recipeBook.open();
    this.syncModal();
  }

  private onOpenTileEditor(): void {
    this.inventoryPanel.close();
    this.craftingPanel.close();
    this.recipeBook.close();
    this.characterEditor.close();
    this.pauseMenu.close();
    this.tileEditor.open();
    this.syncModal();
  }

  private onDialogueStart(req: DialogueRequest): void {
    this.inventoryPanel.close();
    this.craftingPanel.close();
    this.recipeBook.close();
    this.characterEditor.close();
    this.tileEditor.close();
    this.dialogue.start(req.speaker, req.lines);
    this.syncModal();
  }

  private onToast(msg: string, durationMs = 1400): void {
    this.toastText.setText(msg).setVisible(true).setAlpha(1);
    this.toastTimer = durationMs;
  }

  private closeAll(): void {
    this.inventoryPanel.close();
    this.craftingPanel.close();
    this.recipeBook.close();
    this.characterEditor.close();
    this.tileEditor.close();
    this.pauseMenu.close();
    if (this.dialogue.visible) this.dialogue.end();
    this.syncModal();
  }

  private anyModal(): boolean {
    return (
      this.inventoryPanel.visible ||
      this.craftingPanel.visible ||
      this.recipeBook.visible ||
      this.characterEditor.visible ||
      this.tileEditor.visible ||
      this.pauseMenu.visible ||
      this.dialogue.visible
    );
  }

  private onSettingsChanged(): void {
    setSfxEnabled(this.state.settings.sfxOn);
  }

  /** Pause-menu "Exit to Home": persist, tear the game scenes down, back to title. */
  private exitToHome(): void {
    const view = this.game.registry.get("worldView") as
      | { playerPos?: () => { x: number; y: number } }
      | undefined;
    const pos = this.state.interiorReturn ?? view?.playerPos?.() ?? this.state.playerSpawn;
    if (pos) {
      this.state.persist(pos.x, pos.y);
      this.state.playerSpawn = { x: pos.x, y: pos.y };
    }
    this.closeAll();
    this.game.registry.set("modalOpen", false);
    if (this.scene.isActive(SCENE_KEYS.world) || this.scene.isSleeping(SCENE_KEYS.world)) {
      this.scene.stop(SCENE_KEYS.world);
    }
    if (this.scene.isActive(SCENE_KEYS.interior) || this.scene.isSleeping(SCENE_KEYS.interior)) {
      this.scene.stop(SCENE_KEYS.interior);
    }
    this.scene.start(SCENE_KEYS.title);
    this.scene.stop();
  }

  private syncModal(): void {
    this.game.registry.set("modalOpen", this.anyModal());
  }

  override update(_time: number, delta: number): void {
    // clock always runs; world scene reads nightFactor for torch glow
    this.state.time.update(delta);
    const outdoors = this.scene.isActive(SCENE_KEYS.world);
    this.nightOverlay.setVisible(outdoors);
    if (outdoors) this.nightOverlay.fillColor = this.state.time.tintColor();

    // minimap + objective only in the overworld and outside modals
    const settings = this.state.settings;
    const showHud = outdoors && !this.anyModal();
    this.minimap.setVisible(showHud && settings.showMinimap);
    if (showHud && settings.showMinimap) this.minimap.update(delta);
    const objective = showHud && settings.showHints ? this.onboarding.objective() : null;
    this.objectiveText.setVisible(objective !== null);
    if (objective) this.objectiveText.setText(`◆ ${objective}`);

    // key-hint overlay (V3): any scene, hidden behind modals
    this.controlsHint.setVisible(!this.anyModal() && settings.showControls);

    // FPS counter (V3)
    this.fpsText.setVisible(settings.showFps);
    if (settings.showFps) {
      this.fpsTimer -= delta;
      if (this.fpsTimer <= 0) {
        this.fpsTimer = 400;
        this.fpsText.setText(`${Math.round(this.game.loop.actualFps)} FPS`);
      }
    }

    if (this.toastTimer > 0) {
      this.toastTimer -= delta;
      if (this.toastTimer <= 400) this.toastText.setAlpha(Math.max(0, this.toastTimer / 400));
      if (this.toastTimer <= 0) this.toastText.setVisible(false);
    }
  }
}
