/** Generates all textures + animations, builds shared state, then goes to Title. */

import Phaser from "phaser";
import { SCENE_KEYS } from "../config/constants";
import { GameState, putGameState } from "../core/GameState";
import { applyAppearance } from "../gfx/appearance";
import { generateAllTextures, registerCharacterAnims } from "../gfx/textures";
import { applySavedSkins } from "../gfx/tileSkins";

export class BootScene extends Phaser.Scene {
  constructor() {
    super(SCENE_KEYS.boot);
  }

  create(): void {
    generateAllTextures(this);
    for (const key of ["player", "npc0", "npc1", "npc2"]) {
      registerCharacterAnims(this, key);
    }
    const state = new GameState();
    putGameState(this.game, state);
    // restore a saved custom look (V2 §3) before anything renders the player
    if (state.appearance) applyAppearance(this, state.appearance);
    // restore custom tile art + player-authored assets before the world renders
    applySavedSkins(this, state.skins);
    this.scene.start(SCENE_KEYS.title);
  }
}
