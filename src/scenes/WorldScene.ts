/** The overworld: chunk streaming, player, NPCs, interaction, doors, saving. */

import Phaser from "phaser";
import {
  CAMERA_LERP,
  CHUNK_PX,
  GAME_HEIGHT,
  SAVE_INTERVAL_MS,
  SCENE_KEYS,
  TILE_SIZE,
} from "../config/constants";
import { EVENTS, bus } from "../core/events";
import { playSfx } from "../core/sfx";
import { expose } from "../core/debug";
import { getGameState, type GameState } from "../core/GameState";
import { hash2D } from "../core/rng";
import { Player } from "../entities/Player";
import { NPC } from "../entities/NPC";
import { ChunkManager } from "../world/ChunkManager";
import { chunkKey, type NpcSpawn } from "../world/Chunk";
import { tileDef } from "../world/TileRegistry";
import { InteractionSystem } from "../systems/InteractionSystem";

interface Keys {
  up: Phaser.Input.Keyboard.Key;
  down: Phaser.Input.Keyboard.Key;
  left: Phaser.Input.Keyboard.Key;
  right: Phaser.Input.Keyboard.Key;
  w: Phaser.Input.Keyboard.Key;
  a: Phaser.Input.Keyboard.Key;
  s: Phaser.Input.Keyboard.Key;
  d: Phaser.Input.Keyboard.Key;
  space: Phaser.Input.Keyboard.Key;
  f: Phaser.Input.Keyboard.Key;
}

export class WorldScene extends Phaser.Scene {
  private state!: GameState;
  private chunks!: ChunkManager;
  private player!: Player;
  private interaction!: InteractionSystem;
  private keys!: Keys;
  private readonly npcsByChunk = new Map<string, NPC[]>();
  /** Discovered village chunk centers (world px), for the compass/minimap. */
  private readonly villages = new Map<string, { x: number; y: number }>();
  private dialogueOpen = false;
  private talkCooldown = 0;
  private saveTimer = 0;
  private doorCooldown = 0;
  private readonly beforeUnload = (): void => this.persist();

  constructor() {
    super(SCENE_KEYS.world);
  }

  create(): void {
    this.state = getGameState(this);
    this.npcsByChunk.clear();
    this.villages.clear();
    this.dialogueOpen = false;

    this.chunks = new ChunkManager(this, this.state.worldGen, this.state.saves);
    this.chunks.onNpcSpawns = (cx, cy, spawns) => this.spawnNpcs(cx, cy, spawns);
    this.chunks.onChunkUnload = (cx, cy) => this.despawnNpcs(cx, cy);
    this.chunks.onVillageFound = (cx, cy) => {
      this.villages.set(chunkKey(cx, cy), {
        x: cx * CHUNK_PX + CHUNK_PX / 2,
        y: cy * CHUNK_PX + CHUNK_PX / 2,
      });
    };

    const spawn = this.state.playerSpawn ?? this.findSpawn();
    this.player = new Player(this, spawn.x, spawn.y, this.chunks);
    this.chunks.update(this.player.x, this.player.y);
    this.prescanVillages();

    // world-view provider for the minimap/compass (UIScene reads this)
    this.game.registry.set("worldView", {
      groundAt: (gx: number, gy: number) => this.chunks.groundAt(gx, gy),
      objectAt: (gx: number, gy: number) => this.chunks.objectAt(gx, gy),
      playerTile: () => this.player.tile(),
      playerPos: () => ({ x: this.player.x, y: this.player.y }),
      nearestVillage: () => this.nearestVillage(),
      // Asset Editor hooks: re-stamp ground after a skin change; scatter a custom
      // asset into loaded villages immediately (persisted as placements).
      restampGround: () => this.chunks.restampAllGround(),
      addAssetToVillages: (id: string) => this.chunks.scatterInLoadedVillages(id),
      addAssetToWorld: (id: string) => this.chunks.scatterInLoadedWorld(id),
    });

    const cam = this.cameras.main;
    cam.setZoom(this.state.zoom);
    cam.startFollow(this.player.sprite, true, CAMERA_LERP, CAMERA_LERP);
    cam.setRoundPixels(true);

    this.interaction = new InteractionSystem(this, this.chunks, this.state.inventory, this.player);
    expose("__WORLD", this);
    expose("__STATE", this.state);

    const kb = this.input.keyboard;
    if (!kb) throw new Error("Keyboard input unavailable");
    this.keys = {
      up: kb.addKey(Phaser.Input.Keyboard.KeyCodes.UP),
      down: kb.addKey(Phaser.Input.Keyboard.KeyCodes.DOWN),
      left: kb.addKey(Phaser.Input.Keyboard.KeyCodes.LEFT),
      right: kb.addKey(Phaser.Input.Keyboard.KeyCodes.RIGHT),
      w: kb.addKey(Phaser.Input.Keyboard.KeyCodes.W),
      a: kb.addKey(Phaser.Input.Keyboard.KeyCodes.A),
      s: kb.addKey(Phaser.Input.Keyboard.KeyCodes.S),
      d: kb.addKey(Phaser.Input.Keyboard.KeyCodes.D),
      space: kb.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE),
      f: kb.addKey(Phaser.Input.Keyboard.KeyCodes.F),
    };

    // action press: keydown events (not polling) so fast taps register; ignore key auto-repeat
    const onActionKey = (event: KeyboardEvent): void => {
      if (event.repeat || this.modalOpen()) return;
      this.pressAction();
    };
    kb.on("keydown-SPACE", onActionKey);
    kb.on("keydown-F", onActionKey);

    // right-click places
    this.input.mouse?.disableContextMenu();
    this.input.on("pointerdown", (pointer: Phaser.Input.Pointer) => {
      if (this.modalOpen() || this.pointerOverHud(pointer)) return;
      if (pointer.rightButtonDown()) this.interaction.tryPlace();
      else this.pressAction();
    });

    bus.on(EVENTS.dialogueEnd, this.onDialogueEnd, this);
    bus.on(EVENTS.zoomChanged, this.onZoomChanged, this);
    window.addEventListener("beforeunload", this.beforeUnload);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      bus.off(EVENTS.dialogueEnd, this.onDialogueEnd, this);
      bus.off(EVENTS.zoomChanged, this.onZoomChanged, this);
      window.removeEventListener("beforeunload", this.beforeUnload);
      this.chunks.destroy();
    });
    this.events.on(Phaser.Scenes.Events.SLEEP, () => this.persist());
    this.events.on(Phaser.Scenes.Events.WAKE, () => {
      this.doorCooldown = 600;
      if (this.state.interiorReturn) {
        this.player.setPosition(this.state.interiorReturn.x, this.state.interiorReturn.y);
        this.state.interiorReturn = null;
      }
    });
  }

  private onZoomChanged(zoom: number): void {
    this.cameras.main.setZoom(zoom);
  }

  private onDialogueEnd(): void {
    this.dialogueOpen = false;
    // the key press that closed the dialogue must not immediately reopen it
    this.talkCooldown = 300;
  }

  private modalOpen(): boolean {
    return this.game.registry.get("modalOpen") === true;
  }

  private pointerOverHud(pointer: Phaser.Input.Pointer): boolean {
    return pointer.y > GAME_HEIGHT - 64;
  }

  /**
   * V1 corrections §6: guarantee a village near spawn.
   * Spiral chunk scan from origin for the first village chunk; spawn on its plaza.
   * Falls back to any passable grass tile if none found in range.
   */
  private findSpawn(): { x: number; y: number } {
    for (let r = 0; r <= 10; r++) {
      for (let cy = -r; cy <= r; cy++) {
        for (let cx = -r; cx <= r; cx++) {
          if (Math.max(Math.abs(cx), Math.abs(cy)) !== r) continue;
          const data = this.chunks.getChunkData(cx, cy);
          if (data.npcSpawns.length > 0) {
            // plaza path tile (8, 10) of the village chunk; nudge until passable
            for (const [lx, ly] of [[8, 10], [8, 13], [7, 12], [9, 12], [8, 15]] as const) {
              const gx = cx * 16 + lx;
              const gy = cy * 16 + ly;
              if (this.chunks.isPassable(gx, gy)) {
                return { x: gx * TILE_SIZE + TILE_SIZE / 2, y: gy * TILE_SIZE + TILE_SIZE / 2 };
              }
            }
          }
        }
      }
    }
    // fallback: nearest passable grass tile
    for (let r = 0; r < 64; r++) {
      for (let gy = -r; gy <= r; gy++) {
        for (let gx = -r; gx <= r; gx++) {
          if (Math.max(Math.abs(gx), Math.abs(gy)) !== r) continue;
          const ground = this.chunks.groundAt(gx, gy);
          if (ground.startsWith("grass") && this.chunks.isPassable(gx, gy)) {
            return { x: gx * TILE_SIZE + TILE_SIZE / 2, y: gy * TILE_SIZE + TILE_SIZE / 2 };
          }
        }
      }
    }
    return { x: TILE_SIZE / 2, y: TILE_SIZE / 2 };
  }

  /** Pre-generate a ring of chunk data around spawn so the compass knows early villages. */
  private prescanVillages(): void {
    const pcx = Math.floor(this.player.x / CHUNK_PX);
    const pcy = Math.floor(this.player.y / CHUNK_PX);
    for (let dy = -6; dy <= 6; dy++) {
      for (let dx = -6; dx <= 6; dx++) {
        this.chunks.getChunkData(pcx + dx, pcy + dy);
      }
    }
  }

  private nearestVillage(): { x: number; y: number } | null {
    let best: { x: number; y: number } | null = null;
    let bestDist = Infinity;
    for (const v of this.villages.values()) {
      const d = Phaser.Math.Distance.Between(v.x, v.y, this.player.x, this.player.y);
      if (d < bestDist) {
        bestDist = d;
        best = v;
      }
    }
    return best;
  }

  private spawnNpcs(cx: number, cy: number, spawns: NpcSpawn[]): void {
    const key = chunkKey(cx, cy);
    if (this.npcsByChunk.has(key)) return;
    const npcs = spawns.map((s, i) => {
      const x = cx * CHUNK_PX + s.lx * TILE_SIZE + TILE_SIZE / 2;
      const y = cy * CHUNK_PX + s.ly * TILE_SIZE + TILE_SIZE / 2;
      return new NPC(this, x, y, s.variant, s.name, this.chunks, hash2D(this.state.seed, cx * 31 + i, cy * 17) * 4294967296);
    });
    this.npcsByChunk.set(key, npcs);
  }

  private despawnNpcs(cx: number, cy: number): void {
    const key = chunkKey(cx, cy);
    const npcs = this.npcsByChunk.get(key);
    if (!npcs) return;
    for (const npc of npcs) npc.destroy();
    this.npcsByChunk.delete(key);
  }

  /** Space / left-click press: talk > interact with table > place. */
  private pressAction(): void {
    if (this.dialogueOpen) return;

    const npc = this.talkCooldown <= 0 ? this.findTalkableNpc() : null;
    if (npc) {
      this.dialogueOpen = true;
      npc.faceToward(this.player.x, this.player.y);
      bus.emit(EVENTS.dialogueStart, { speaker: npc.name, lines: npc.lines });
      return;
    }

    const { gx, gy } = this.player.targetTile();
    const objId = this.chunks.objectAt(gx, gy);
    if (objId === "crafting_table") {
      bus.emit(EVENTS.openCrafting, "crafting_table");
      return;
    }
    // if target isn't breakable, try placing
    if (!objId || !tileDef(objId).breakable) this.interaction.tryPlace();
  }

  private findTalkableNpc(): NPC | null {
    const { gx, gy } = this.player.targetTile();
    const cx = gx * TILE_SIZE + TILE_SIZE / 2;
    const cy = gy * TILE_SIZE + TILE_SIZE / 2;
    for (const npcs of this.npcsByChunk.values()) {
      for (const npc of npcs) {
        if (Phaser.Math.Distance.Between(npc.x, npc.y, cx, cy) < TILE_SIZE * 0.9) return npc;
        if (Phaser.Math.Distance.Between(npc.x, npc.y, this.player.x, this.player.y) < TILE_SIZE * 1.5) return npc;
      }
    }
    return null;
  }

  override update(time: number, delta: number): void {
    const dt = delta / 1000;
    const modal = this.modalOpen();

    // movement input
    let ix = 0;
    let iy = 0;
    if (!modal) {
      if (this.keys.left.isDown || this.keys.a.isDown) ix -= 1;
      if (this.keys.right.isDown || this.keys.d.isDown) ix += 1;
      if (this.keys.up.isDown || this.keys.w.isDown) iy -= 1;
      if (this.keys.down.isDown || this.keys.s.isDown) iy += 1;
    }
    this.player.update(dt, ix, iy);

    // hold-to-break
    const pointer = this.input.activePointer;
    const pointerBreak = pointer.isDown && pointer.leftButtonDown() && !this.pointerOverHud(pointer);
    const actionHeld = !modal && (this.keys.space.isDown || pointerBreak);
    this.interaction.update(actionHeld, delta);
    this.interaction.setVisible(!modal);

    // chunk streaming + water/torch animation
    this.chunks.update(this.player.x, this.player.y);
    this.chunks.tick(time, this.state.time.nightFactor());

    // NPCs
    for (const npcs of this.npcsByChunk.values()) {
      for (const npc of npcs) npc.update(dt, this.dialogueOpen);
    }

    if (this.talkCooldown > 0) this.talkCooldown -= delta;

    // door -> interior
    if (this.doorCooldown > 0) this.doorCooldown -= delta;
    else this.checkDoor();

    // autosave
    this.saveTimer += delta;
    if (this.saveTimer >= SAVE_INTERVAL_MS) {
      this.saveTimer = 0;
      this.persist();
    }
  }

  private checkDoor(): void {
    const { gx, gy } = this.player.tile();
    const objId = this.chunks.objectAt(gx, gy);
    if (!objId) return;
    if (tileDef(objId).isDoor) {
      // return just below the door so we don't instantly re-enter
      this.state.interiorReturn = {
        x: gx * TILE_SIZE + TILE_SIZE / 2,
        y: (gy + 1) * TILE_SIZE + TILE_SIZE / 2,
      };
      this.persist();
      playSfx("door");
      this.scene.sleep(SCENE_KEYS.world);
      this.scene.run(SCENE_KEYS.interior);
    }
  }

  private persist(): void {
    const pos = this.state.interiorReturn ?? { x: this.player.x, y: this.player.y };
    this.state.persist(pos.x, pos.y);
    this.state.playerSpawn = { x: pos.x, y: pos.y };
  }
}
