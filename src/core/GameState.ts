/** Cross-scene shared state, created once at boot and stored in the registry. */

import Phaser from "phaser";
import { DEFAULT_SEED, DEFAULT_ZOOM_INDEX, ZOOM_LEVELS } from "../config/constants";
import { EVENTS, bus } from "./events";
import { hashString } from "./rng";
import { loadSettings, saveSettings, type Settings } from "./settings";
import { normalizeOverlay, type Appearance } from "../gfx/appearance";
import { emptySkinData, type SkinData } from "../gfx/tileSkins";
import { InventorySystem } from "../systems/InventorySystem";
import { CraftingSystem } from "../systems/CraftingSystem";
import { TimeSystem } from "../systems/TimeSystem";
import { SaveManager } from "../save/SaveManager";
import { WorldGen } from "../world/WorldGen";

export class GameState {
  readonly seedString: string;
  readonly seed: number;
  readonly inventory: InventorySystem;
  readonly crafting: CraftingSystem;
  readonly time: TimeSystem;
  readonly saves: SaveManager;
  readonly worldGen: WorldGen;

  playerSpawn: { x: number; y: number } | null = null;
  seenHowToPlay = false;
  /** One-time onboarding hints already shown. */
  readonly hints = new Set<string>();
  /** Overworld position to restore when leaving an interior. */
  interiorReturn: { x: number; y: number } | null = null;
  /** Selected camera zoom step (V2 §2), index into ZOOM_LEVELS. */
  zoomIndex = DEFAULT_ZOOM_INDEX;
  /** Player character customization (V2 §3); null = default look. */
  appearance: Appearance | null = null;
  /** Tile repaints + player-authored assets (Asset Editor). */
  skins: SkinData = emptySkinData();
  /** Pause-menu settings (V3); persisted under their own storage key. */
  readonly settings: Settings;

  constructor() {
    this.settings = loadSettings();
    this.saves = new SaveManager();
    const data = this.saves.load();

    this.seedString = data?.seedString ?? DEFAULT_SEED;
    this.seed = hashString(this.seedString);
    this.worldGen = new WorldGen(this.seed);
    this.inventory = new InventorySystem(data?.inventory ?? undefined);
    if (data) this.inventory.selectedHotbar = data.selectedHotbar;
    this.crafting = new CraftingSystem(this.inventory);
    this.time = new TimeSystem(data?.timeOfDay ?? 0.15);
    if (data) {
      this.playerSpawn = { x: data.player.x, y: data.player.y };
      this.seenHowToPlay = data.seenHowToPlay;
      for (const h of data.hints ?? []) this.hints.add(h);
      if (typeof data.zoomIndex === "number" && ZOOM_LEVELS[data.zoomIndex] !== undefined) {
        this.zoomIndex = data.zoomIndex;
      }
      if (data.appearance) {
        // migrate V2 single-overlay saves to per-direction overlays (V3)
        this.appearance = {
          ...data.appearance,
          overlay: normalizeOverlay(data.appearance.overlay),
        };
      }
      if (data.skins) {
        this.skins = {
          skins: data.skins.skins ?? {},
          customAssets: data.skins.customAssets ?? [],
        };
      }
    }
  }

  /** Change one pause-menu setting; persists and announces it on the bus. */
  updateSetting<K extends keyof Settings>(key: K, value: Settings[K]): void {
    this.settings[key] = value;
    saveSettings(this.settings);
    bus.emit(EVENTS.settingsChanged, key, value);
  }

  /** Current camera zoom factor. */
  get zoom(): number {
    return ZOOM_LEVELS[this.zoomIndex] ?? ZOOM_LEVELS[DEFAULT_ZOOM_INDEX] ?? 2;
  }

  /** Step zoom in (+1) or out (-1), clamped; announces the new factor on the bus. */
  cycleZoom(dir: 1 | -1): number {
    this.zoomIndex = Phaser.Math.Clamp(this.zoomIndex + dir, 0, ZOOM_LEVELS.length - 1);
    bus.emit(EVENTS.zoomChanged, this.zoom);
    return this.zoom;
  }

  hasSave(): boolean {
    return this.playerSpawn !== null;
  }

  persist(playerX: number, playerY: number): void {
    this.saves.save({
      seedString: this.seedString,
      player: { x: playerX, y: playerY },
      inventory: this.inventory.serialize(),
      selectedHotbar: this.inventory.selectedHotbar,
      timeOfDay: this.time.t,
      seenHowToPlay: this.seenHowToPlay,
      hints: [...this.hints],
      zoomIndex: this.zoomIndex,
      appearance: this.appearance ?? undefined,
      skins: this.skins,
    });
  }
}

const KEY = "game-state";

export function putGameState(game: Phaser.Game, state: GameState): void {
  game.registry.set(KEY, state);
}

export function getGameState(scene: Phaser.Scene): GameState {
  const state = scene.registry.get(KEY) as GameState | undefined;
  if (!state) throw new Error("GameState missing from registry");
  return state;
}
