/** Cozy house interior: furniture, a resident NPC, exit door (PRD M7). */

import Phaser from "phaser";
import { SCENE_KEYS, TILE_SIZE } from "../config/constants";
import { hex, PAL } from "../config/palette";
import { EVENTS, bus } from "../core/events";
import { playSfx } from "../core/sfx";
import { getGameState, type GameState } from "../core/GameState";
import { Player, type CollisionQuery } from "../entities/Player";
import { NPC } from "../entities/NPC";
import { tileDef } from "../world/TileRegistry";

const ROOM_W = 12;
const ROOM_H = 9;

/** Room layout: "." floor, "#" wall, "B" bed, "T" table, "R" rug, "D" exit door. */
const LAYOUT: string[] = [
  "############",
  "#..........#",
  "#.B......T.#",
  "#..........#",
  "#....RR....#",
  "#....RR....#",
  "#..........#",
  "#..........#",
  "#####D######",
];

const TILE_OF: Record<string, { ground: string; object: string | null }> = {
  ".": { ground: "floor_wood", object: null },
  "#": { ground: "floor_wood", object: "wall_interior" },
  B: { ground: "floor_wood", object: "bed" },
  T: { ground: "floor_wood", object: "table_furniture" },
  R: { ground: "floor_wood", object: "rug" },
  D: { ground: "floor_wood", object: "exit_door" },
};

class RoomCollision implements CollisionQuery {
  constructor(private readonly objects: Map<string, string>) {}

  isPassable(gx: number, gy: number): boolean {
    if (gx < 0 || gy < 0 || gx >= ROOM_W || gy >= ROOM_H) return false;
    const obj = this.objects.get(`${gx},${gy}`);
    if (obj && !tileDef(obj).passable) return false;
    return true;
  }
}

export class InteriorScene extends Phaser.Scene {
  private state!: GameState;
  private player!: Player;
  private npc: NPC | null = null;
  private objects = new Map<string, string>();
  private dialogueOpen = false;
  private talkCooldown = 0;
  private exitCooldown = 0;
  private keys!: {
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
  };

  constructor() {
    super(SCENE_KEYS.interior);
  }

  create(): void {
    this.state = getGameState(this);
    this.objects = new Map();
    this.dialogueOpen = false;
    this.exitCooldown = 500;

    this.cameras.main.setBackgroundColor(hex(PAL.uiBg));

    // build the room
    LAYOUT.forEach((row, gy) => {
      for (let gx = 0; gx < row.length; gx++) {
        const ch = row[gx] ?? ".";
        const spec = TILE_OF[ch] ?? TILE_OF["."];
        if (!spec) continue;
        const x = gx * TILE_SIZE;
        const y = gy * TILE_SIZE;
        this.add.image(x, y, tileDef(spec.ground).textureKey).setOrigin(0, 0).setDepth(-100);
        if (spec.object) {
          this.objects.set(`${gx},${gy}`, spec.object);
          const def = tileDef(spec.object);
          const img = this.add.image(x + TILE_SIZE / 2, y + TILE_SIZE, def.textureKey).setOrigin(0.5, 1);
          img.setDepth(spec.object === "rug" ? -50 : y + TILE_SIZE);
        }
      }
    });

    // a warm glow from the table candle
    const glow = this.add.image(9.5 * TILE_SIZE, 2.5 * TILE_SIZE, "glow");
    glow.setBlendMode(Phaser.BlendModes.ADD).setAlpha(0.5).setDepth(10000).setScale(1.4);
    this.tweens.add({ targets: glow, alpha: 0.35, duration: 1200, yoyo: true, repeat: -1, ease: "Sine.easeInOut" });

    const collision = new RoomCollision(this.objects);

    // player enters just above the door
    const doorX = 5 * TILE_SIZE + TILE_SIZE / 2;
    const doorY = (ROOM_H - 2) * TILE_SIZE + TILE_SIZE / 2;
    this.player = new Player(this, doorX, doorY, collision);

    // the resident
    this.npc = new NPC(this, 3.5 * TILE_SIZE, 3 * TILE_SIZE, 1, "Resident Odway", collision, this.state.seed ^ 0x9999);

    const cam = this.cameras.main;
    cam.setZoom(this.state.zoom);
    cam.centerOn((ROOM_W * TILE_SIZE) / 2, (ROOM_H * TILE_SIZE) / 2);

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

    const onActionKey = (event: KeyboardEvent): void => {
      if (event.repeat || this.modalOpen()) return;
      this.tryTalk();
    };
    kb.on("keydown-SPACE", onActionKey);
    kb.on("keydown-F", onActionKey);

    bus.on(EVENTS.dialogueEnd, this.onDialogueEnd, this);
    bus.on(EVENTS.zoomChanged, this.onZoomChanged, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      bus.off(EVENTS.dialogueEnd, this.onDialogueEnd, this);
      bus.off(EVENTS.zoomChanged, this.onZoomChanged, this);
    });
  }

  private onZoomChanged(zoom: number): void {
    this.cameras.main.setZoom(zoom);
  }

  private tryTalk(): void {
    if (
      this.dialogueOpen ||
      this.talkCooldown > 0 ||
      !this.npc ||
      Phaser.Math.Distance.Between(this.npc.x, this.npc.y, this.player.x, this.player.y) >= TILE_SIZE * 1.5
    ) {
      return;
    }
    this.dialogueOpen = true;
    this.npc.faceToward(this.player.x, this.player.y);
    bus.emit(EVENTS.dialogueStart, {
      speaker: this.npc.name,
      lines: [
        "Oh! Come in, come in.",
        "Not many knock these days. Not many doors, either.",
        "Take a rest by the candle if you like — the night can wait.",
      ],
    });
  }

  private onDialogueEnd(): void {
    this.dialogueOpen = false;
    this.talkCooldown = 300;
  }

  private modalOpen(): boolean {
    return this.game.registry.get("modalOpen") === true;
  }

  override update(_time: number, delta: number): void {
    const dt = delta / 1000;
    const modal = this.modalOpen();

    let ix = 0;
    let iy = 0;
    if (!modal) {
      if (this.keys.left.isDown || this.keys.a.isDown) ix -= 1;
      if (this.keys.right.isDown || this.keys.d.isDown) ix += 1;
      if (this.keys.up.isDown || this.keys.w.isDown) iy -= 1;
      if (this.keys.down.isDown || this.keys.s.isDown) iy += 1;
    }
    this.player.update(dt, ix, iy);
    this.npc?.update(dt, this.dialogueOpen);

    if (this.talkCooldown > 0) this.talkCooldown -= delta;

    // exit door
    if (this.exitCooldown > 0) {
      this.exitCooldown -= delta;
      return;
    }
    const { gx, gy } = this.player.tile();
    const obj = this.objects.get(`${gx},${gy}`);
    if (obj === "exit_door") {
      playSfx("door");
      this.scene.sleep(SCENE_KEYS.interior);
      this.scene.run(SCENE_KEYS.world);
    }
  }
}
