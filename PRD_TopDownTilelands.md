# PRD — "Tilelands" (working title)

### A top-down, Minecraft-style 2D exploration & crafting game for the browser

**Document version:** 1.0
**Audience:** The coding agent (Claude Fable 5) executing this build in a fresh git repo with full permission to install packages.
**Prime directive:** Read this entire document first, produce a short build plan, then implement autonomously in milestone order until the Definition of Done is met. Do not stop halfway to ask for confirmation — where a decision is ambiguous, pick the option that best matches the spec and note it in a `DECISIONS.md` file.

---

## 0. How to use this document (operating instructions for the agent)

1. **Plan first.** Before writing code, restate the goal in 3–5 lines and produce an ordered task list mapped to the Milestones in §12. Save it to `PLAN.md`.
2. **Pin the stack** exactly as specified in §3. Install everything you need — you have full permission. Do not silently substitute a different engine.
3. **Build in milestone order.** Each milestone has explicit Acceptance Criteria (§12). After finishing a milestone, self-verify against those criteria before moving on.
4. **Self-verify continuously.** After each milestone run the project (`npm run dev` / build), and where feasible add lightweight checks. The game **must** run with `npm install && npm run dev` and open cleanly in Chrome with **zero console errors**.
5. **Keep it self-contained.** No paid APIs, no login, no backend server. Everything runs client-side in the browser. Persistence uses `localStorage` / `IndexedDB` only.
6. **Assets:** generate original pixel art **in code** (canvas-drawn tiles/sprites) as the primary path so the game has zero external asset dependencies and works offline. See §9. **Do not** download or reproduce Minecraft assets or the reference screenshots' sprites.
7. **Definition of Done** is §14. Do not consider the task complete until every box is checked. Write a final `README.md` (how to run, controls, architecture) and a `DECISIONS.md` (any deviations + reasoning).
8. **Performance budget** is §11 — respect it while building, not as an afterthought.

> If you genuinely cannot complete a stretch goal in the time available, ship the MVP fully working and list the unfinished stretch item in `README.md` under "Known limitations." A fully-working MVP beats a broken superset.

---

## 1. Vision & pillars

**One-liner:** A cozy, top-down pixel-art sandbox where the player explores a procedurally generated world, breaks and places tiles, gathers resources, crafts tools and items at a crafting table, talks to villagers, and steps inside buildings — all in the browser.

**Experience pillars (every one of these must be present and functional in the MVP):**

| Pillar | What it means here |
|---|---|
| **Explore** | An effectively endless, procedurally generated overworld with distinct biomes, generated in chunks as the player walks. |
| **Break & gather** | The player can break world objects/tiles (trees, rocks, grass, ore) and receive items into their inventory. |
| **Build & place** | The player can place blocks/objects from their inventory back into the world. |
| **Inventory** | A hotbar + expandable inventory grid with stacking, item icons, and selection. |
| **Craft** | A crafting table with a recipe system: combine input items into output items/tools. |
| **Converse** | NPC villagers the player can walk up to and talk to via a dialogue box (see reference screenshot 3, the "Hrmm?" box). |
| **Interiors** | Enter buildings and transition to an interior scene (Pokémon/Stardew-style), then exit back to the overworld at the door. |
| **Time** | A day/night cycle with an ambient light overlay that shifts color/opacity over time. |

**Non-goals for the MVP (explicitly out of scope, list as stretch in §13):** multiplayer, combat/mobs, hunger/health survival loop, farming/crop growth over time, deep tech trees, sound design beyond a couple of SFX, mobile-touch controls (keyboard/mouse first).

---

## 2. Aesthetic direction

Match the mood of the reference screenshots: **warm, cozy, chunky top-down pixel art** — grassy fields with dirt paths, wooden houses with thatched/plank roofs, fences, torches, small farm plots, water, and rounded friendly character sprites. Perspective is a **¾ top-down** (camera looks down and slightly forward, so roofs and object tops are visible), not a strict orthographic bird's-eye.

**Do this, per the `frontend-design` skill's spirit — make deliberate choices, not defaults:**

- **Tile size:** 32×32 px logical tiles, rendered at an integer zoom (e.g. 2×) with **nearest-neighbor / `pixelArt: true`** so pixels stay crisp. No blurring, no anti-aliasing on sprites.
- **Palette:** a cohesive warm palette — mossy greens, warm dirt browns, honey-wood tones, muted stone greys, soft water blues, torch-orange accents. Define it once as constants and reuse everywhere. Avoid pure `#000`/`#fff`.
- **UI:** diegetic, cozy, rounded panels with a soft dark-parchment background and a warm border; readable pixel/monospace font. The dialogue box should sit at the top or bottom, with the speaker's line and a small "continue" caret (see screenshot 3).
- **Juice (small touches that make it feel alive):** subtle idle sway on the player, a tiny "pop"/particle burst when a tile breaks, torches with a gentle flicker, grass that has a couple of decorative variants, water with a simple animated shimmer, and a smooth camera that follows the player with slight lerp.

> **Copyright guardrail (mandatory):** Game *mechanics* (mining, crafting, inventory, day/night) are not copyrightable and may mirror Minecraft/Stardew. But **all visual assets must be original** — either procedurally drawn in code (primary path, §9) or sourced from CC0/OGA-BY libraries (Kenney, OpenGameArt LPC/CC0) with attribution in a `CREDITS.md`. Never copy Minecraft textures, Stardew tiles, or the exact sprites in the provided reference screenshots. The screenshots are **mood references only.**

---

## 3. Technology stack (pinned — do not substitute)

| Layer | Choice | Why |
|---|---|---|
| **Engine** | **Phaser** (v4 stable "Caladan"+, which keeps the Phaser 3 API) | Batteries-included 2D framework: game loop, **scene manager**, **tilemaps**, **Arcade physics**, input, cameras, tweens, particles, audio. Highest first-attempt reliability for AI-generated 2D games and the best fit for a tile-based top-down game. |
| **Language** | **TypeScript** (strict mode) | Type safety across the many registries (tiles, items, recipes) prevents whole classes of bugs. |
| **Build tool** | **Vite** | Fast dev server + HMR + trivial production build. |
| **Noise** | `simplex-noise` (npm) | Fast, seedable multi-octave noise for terrain/biomes. |
| **PRNG** | `seedrandom` (npm) or a small custom mulberry32 | Deterministic, seedable randomness for reproducible worlds. |
| **Persistence** | `localStorage` for small state, `IndexedDB` (via `idb` if helpful) for chunk/world saves | Client-side only, no backend. |
| **Lint/format** | ESLint + Prettier | Keep the codebase clean. |

**Rules:**
- Use ES modules. Target modern evergreen browsers (Chrome/Edge/Firefox/Safari, latest).
- Enable Phaser `pixelArt: true`, `roundPixels: true`, `Phaser.Scale.FIT` with a fixed logical resolution (e.g. 960×540) so it scales responsively.
- Use **Arcade Physics** (not Matter) — it's lighter and sufficient for top-down movement + collision.
- Prefer **procedurally generated textures over image files** so the build has no external asset fetch (see §9). If you do use CC0 art, vendor it into `/public/assets` and record licenses in `CREDITS.md`.

---

## 4. Project structure

```
tilelands/
├─ index.html
├─ package.json
├─ tsconfig.json
├─ vite.config.ts
├─ README.md
├─ PLAN.md
├─ DECISIONS.md
├─ CREDITS.md
├─ public/
│  └─ assets/                # only if using external CC0 art
└─ src/
   ├─ main.ts                # Phaser game config + boot
   ├─ config/
   │  ├─ constants.ts        # TILE_SIZE, CHUNK_SIZE, palette, speeds, etc.
   │  └─ palette.ts
   ├─ core/
   │  ├─ rng.ts              # seeded PRNG + hashing helpers
   │  ├─ noise.ts            # multi-octave simplex wrapper
   │  └─ events.ts           # typed event bus (optional)
   ├─ world/
   │  ├─ TileRegistry.ts     # all tile/block definitions (data-driven)
   │  ├─ BiomeTable.ts       # biome thresholds & tile mapping
   │  ├─ Chunk.ts            # chunk data model
   │  ├─ ChunkManager.ts     # load/unload chunks around player
   │  └─ WorldGen.ts         # noise -> tiles -> objects (trees/rocks/ore)
   ├─ entities/
   │  ├─ Player.ts
   │  └─ NPC.ts
   ├─ systems/
   │  ├─ InventorySystem.ts
   │  ├─ CraftingSystem.ts
   │  ├─ InteractionSystem.ts # break/place/talk/enter
   │  └─ TimeSystem.ts        # day/night
   ├─ data/
   │  ├─ items.ts            # ItemRegistry
   │  └─ recipes.ts          # RecipeBook
   ├─ scenes/
   │  ├─ BootScene.ts        # generate textures, load config
   │  ├─ WorldScene.ts       # the overworld
   │  ├─ InteriorScene.ts    # building interiors
   │  └─ UIScene.ts          # HUD, hotbar, inventory, crafting, dialogue (overlay scene)
   ├─ ui/
   │  ├─ Hotbar.ts
   │  ├─ InventoryPanel.ts
   │  ├─ CraftingPanel.ts
   │  └─ DialogueBox.ts
   └─ save/
      └─ SaveManager.ts
```

Keep systems **data-driven**: adding a new tile, item, or recipe should mean editing a registry array, not rewriting logic.

---

## 5. World generation (detailed spec)

**Model:** chunk-based, seed-deterministic, generated on demand as the player moves. This is how large/endless top-down worlds stay memory-stable — load nearby chunks, unload distant ones.

**Parameters (put in `constants.ts`, tune later):**
- `TILE_SIZE = 32`
- `CHUNK_SIZE = 16` (tiles per side → 512×512 px per chunk)
- `RENDER_RADIUS = 2` chunks in each direction around the player's chunk (a 5×5 = 25-chunk active window). Unload chunks outside `RENDER_RADIUS + 1`.
- `WORLD_SEED` = a number derived from a string seed via `seedrandom`/hashing. Same seed ⇒ identical world.

**Generation pipeline (per chunk, deterministic from `WORLD_SEED` + chunk coords):**
1. **Base terrain** from multi-octave simplex noise (`elevation`). Combine 3–4 octaves (decreasing amplitude 1.0, 0.5, 0.25, 0.125) so large features dominate and small features add detail.
2. **Moisture** from a second, independently-seeded noise field.
3. **Biome selection** via an `elevation × moisture` threshold table (§6).
4. **Ground tile** assigned from the biome (grass, sand, dirt, water, stone).
5. **Object scatter:** using a *hashed per-tile PRNG* (so it's deterministic and doesn't depend on visit order), scatter biome-appropriate objects — trees, rocks, tall grass, flowers, ore-bearing rocks — respecting a minimum spacing and never on water.
6. **Structures (light):** occasionally place a **village cluster** (2–5 houses + fences + a few NPC spawn points + a crafting table) using a low-probability hash gate per chunk, so villages feel discovered, not everywhere.

**Chunk data:** each chunk stores a 2D array of tile IDs for the ground layer plus a list of placed/removed object deltas. **Player edits (breaks/places) are stored as a delta overlay per chunk** so that regenerating a chunk from the seed + applying deltas reproduces the player's changes exactly. This keeps saves tiny.

**Rendering:** use Phaser tilemap layers per chunk (or a dynamic tilemap) for the ground; render objects (trees/rocks/NPCs) as depth-sorted sprites so the ¾ perspective reads correctly (things lower on screen render in front).

**Acceptance:** walking in any direction reveals seamless new terrain with no gaps/flicker; returning to a previously-visited area shows the same terrain **and** the player's edits; frame rate holds (§11).

---

## 6. Biomes (MVP set)

Data-driven table mapping (elevation, moisture) → biome → ground tile + object weights. Ship at least these five:

| Biome | Ground | Signature objects |
|---|---|---|
| **Ocean / Water** | water (impassable, animated shimmer) | — |
| **Beach** | sand | rocks, shells |
| **Grassland** | grass | trees (sparse), flowers, tall grass, boulders |
| **Forest** | grass (darker) | trees (dense), mushrooms, boulders |
| **Rocky / Highland** | stone/dirt | ore-bearing rocks, boulders, sparse trees |

Water is a hard collision boundary in the MVP (no swimming/boats — that's a stretch goal). Keep transitions readable with edge/auto-tiling if time allows; simple hard edges are acceptable for MVP.

---

## 7. Tiles, objects & the break/place system

**TileRegistry** (data-driven). Each definition includes:
```ts
interface TileDef {
  id: string;                 // "grass", "tree", "rock", "iron_ore", "wood_wall"...
  category: "ground" | "object";
  passable: boolean;          // can the player walk over it?
  breakable: boolean;
  requiredTool?: ToolType;    // e.g. rock needs "pickaxe" (optional in MVP: allow hand-break slower)
  breakTimeMs: number;        // hold-to-break duration
  drops: { itemId: string; min: number; max: number }[]; // what breaking yields
  placeable?: boolean;        // can this be placed from inventory?
  textureKey: string;         // procedurally generated texture id
}
```

**Breaking:** player faces/targets an adjacent tile (mouse hover or facing direction), holds the interact key/click; a small progress indicator fills over `breakTimeMs`; on completion the object is removed (chunk delta), a particle "pop" plays, and `drops` are added to inventory. Breaking `tree → wood/sticks`, `rock → stone`, `ore rock → ore + stone`, `tall grass → fiber/seeds`.

**Placing:** with a placeable item selected in the hotbar, clicking/interacting on an empty, passable target tile consumes one item and places the corresponding object/block (chunk delta). Block placement respects collision (can't place on the player, on water unless it's a "path" type, etc.).

**Acceptance:** break at least 4 distinct object types and receive correct drops; place at least 3 placeable block types; edits persist across chunk unload/reload and across a save/reload.

---

## 8. Player, movement, camera, interaction

**Player entity:**
- 4-direction movement (WASD + arrow keys), diagonal allowed, normalized so diagonal isn't faster.
- 4-direction walk animation + idle; a subtle idle sway. Facing direction is tracked (drives targeting for break/place/talk).
- Arcade physics body for collision against impassable tiles/objects and water.

**Camera:** follows the player with a slight lerp (`startFollow` + `setLerp(0.1, 0.1)`), rounded pixels, deadzone optional. Zoom = integer (2×).

**Interaction targeting:** the tile directly in front of the player (based on facing) **or** the tile under the mouse cursor within a small radius — pick one consistent scheme and document it. Show a highlight/outline on the currently-targeted tile.

**Controls (default, list them in README):**

| Input | Action |
|---|---|
| WASD / Arrows | Move |
| Left-click / `Space` | Break / interact / place (context-dependent) |
| Right-click | Place (if using mouse scheme) |
| `E` | Toggle inventory |
| `1`–`9` | Select hotbar slot |
| Mouse wheel | Cycle hotbar |
| `F` / walk into NPC + `Space` | Talk |
| Walk into door | Enter/exit building |
| `Esc` | Close panels / pause |

---

## 9. Assets & rendering strategy

**Primary path — generate textures in code (BootScene):**
Draw every tile and sprite programmatically to Phaser textures using `Phaser.GameObjects.Graphics`/canvas at boot, then reference them by `textureKey`. Benefits: zero network dependency, fully offline, deterministic, tiny bundle, no licensing concerns. Aim for readable, charming 32×32 pixel tiles in the §2 palette (grass with a couple of speckle variants, dirt path, water, stone, a tree = trunk + rounded canopy, a rock, ore rocks with colored flecks, wooden house tiles, fence, torch with a flicker frame or two, a simple round-headed character with 4 facing directions).

- Character/NPC sprites can be simple but must have distinct **4-direction** frames and a 2–4 frame walk cycle. Procedural generation of a basic humanoid (body + head + simple shading + directional variants) is acceptable and encouraged.
- Generate small **particle** textures (a few pixels) for break effects.

**Optional upgrade path — CC0 art:** if higher fidelity is wanted, vendor CC0/OGA-BY packs (e.g. Kenney top-down/roguelike packs, OpenGameArt LPC farming/village tilesets) into `/public/assets`, load via Phaser's loader, and record every asset + license + author in `CREDITS.md`. Only use assets that are genuinely CC0 or CC-BY (attribution). **Never** vendor "all rights reserved" preview images.

**Do not** attempt to reproduce Minecraft or the reference screenshots' actual textures.

---

## 10. UI systems (run as an overlay `UIScene` on top of the world)

**HUD / Hotbar:** persistent bottom-center row of ~9 slots showing item icons + stack counts; the selected slot is highlighted. Selection via number keys / wheel.

**Inventory panel (`E`):** a grid (e.g. 9×4) that includes the hotbar row; supports:
- Stacking (max stack e.g. 99; tools stack to 1).
- Click-to-pick-up / click-to-drop / drag between slots.
- Item tooltip on hover (name + short description).

**Crafting panel & crafting table:**
- A **RecipeBook** (data-driven, §data): each recipe = list of `{itemId, qty}` inputs → `{itemId, qty}` output.
- MVP can use **shapeless recipes** (ingredient sets, not grid-position-specific) for simplicity — this is enough to feel like Minecraft crafting without the 3×3 grid complexity. (Shaped/grid recipes are a stretch goal.)
- Opening crafting: walking up to a **crafting table** object and interacting opens the crafting panel. (Optionally allow a small "personal" 2×2 craft from inventory.)
- The panel lists craftable recipes; those whose inputs the player has are enabled; clicking crafts one (or hold/shift for max), consuming inputs and adding the output.
- **Ship at least 8 recipes**, e.g.: planks (wood→planks), sticks (planks→sticks), crafting table (planks), wooden pickaxe (planks+sticks), stone pickaxe (stone+sticks), torch (stick+coal/fiber), fence (planks), wall block (planks/stone), path tile (dirt).

**Dialogue box (NPC conversations):** matches screenshot 3 — a panel with the NPC's line, optional speaker name, a blinking "continue" caret; advances on `Space`/click through a small script; supports multi-line sequences and (stretch) branching choices. While a dialogue is open, world input is paused.

**Acceptance:** open/close inventory and crafting without errors; craft every shipped recipe; hold a conversation with at least one NPC through multiple lines.

---

## 11. Performance budget

- **Target 60 FPS** on a mid-range laptop in Chrome at the default window size; never drop below ~45 FPS during normal exploration.
- Only the active chunk window (§5) is instantiated; unload off-screen chunks (destroy their tilemap layers + sprites) and free memory.
- Depth-sort only visible object sprites; avoid per-frame allocations in `update()` (pool particles/objects).
- Bundle target: keep it lean; the engine is ~0.5–1.2 MB — don't add heavy dependencies you don't need.
- No memory growth over time: walking in a big loop and returning should not steadily increase memory (verify chunk unloading works).

---

## 12. Milestones with acceptance criteria (build in this order)

**M0 — Scaffold.** Vite + TS + Phaser boot; a scene renders a colored background at fixed logical resolution, scales to the window, zero console errors.
*Accept:* `npm run dev` opens a running Phaser canvas.

**M1 — Textures & player.** BootScene generates all placeholder tile/sprite textures; a player sprite moves in 4 directions with animation; camera follows with lerp; pixel-crisp.
*Accept:* player walks smoothly, animations correct, crisp pixels.

**M2 — World gen + chunks.** Seeded multi-octave noise → biomes → ground tiles; chunk manager loads/unloads around player; objects scatter deterministically; collision on water/objects.
*Accept:* seamless infinite exploration; same seed = same world; stable FPS; chunks unload.

**M3 — Break & place.** Targeting + highlight; hold-to-break with progress + particle; drops to inventory; place from hotbar; edits stored as chunk deltas and persist across unload/reload.
*Accept:* break ≥4 object types, place ≥3, edits persist.

**M4 — Inventory & hotbar.** Full inventory grid + hotbar, stacking, drag/drop, tooltips, selection.
*Accept:* pick up drops, rearrange, select, use to place.

**M5 — Crafting.** RecipeBook + crafting panel; crafting table object opens it; ≥8 working recipes.
*Accept:* craft every recipe; inputs consumed, outputs added; UI reflects availability.

**M6 — NPCs & dialogue.** NPC entities that wander/idle; approach + interact opens the dialogue box; multi-line scripted conversation; world input paused during dialogue.
*Accept:* converse with ≥2 distinct NPCs through multi-line dialogue.

**M7 — Interiors.** Buildings have a door tile; entering transitions to an `InteriorScene` (distinct interior tileset, furniture, maybe an NPC); exiting returns to the overworld at the door.
*Accept:* enter and exit ≥1 building cleanly; state preserved.

**M8 — Day/night.** TimeSystem advances a clock; a full-screen light-color overlay lerps through dawn→day→dusk→night; torches glow at night.
*Accept:* visible smooth cycle over a configurable day length (e.g. 10–20 min); no perf regression.

**M9 — Save/load & polish.** SaveManager persists seed + player position + inventory + chunk deltas + time to localStorage/IndexedDB; reloading restores the exact state. Add juice (§2), a title/pause screen, and a first-run "how to play" card. Write README, DECISIONS, CREDITS.
*Accept:* reload the page → resume exactly where you were, edits intact; Definition of Done (§14) fully met.

---

## 13. Stretch goals (only after MVP is fully working; list unfinished ones in README)

- Shaped 3×3 crafting grid; tool tiers gating harder blocks; durability.
- Health/hunger survival loop; simple day/night mobs & combat.
- Farming: till soil, plant seeds, crops grow over game-days.
- Sound: ambient loop, footstep/break/craft SFX, day/night music shift.
- Branching dialogue with choices + a simple quest ("bring me 5 wood").
- Water traversal (bridges/boats); minimap; screenshot/GIF export.
- Mobile/touch controls (virtual joystick + action buttons).
- Auto-tiling / edge-blending for prettier biome borders.
- A South-Indian / Dravidian-flavored village theme variant as an alternate tileset + NPC names (nice-to-have flavor, optional).

---

## 14. Definition of Done (all must be true)

- [ ] `git clone … && npm install && npm run dev` starts the game; `npm run build` produces a working production bundle.
- [ ] Opens in Chrome with **zero console errors or unhandled warnings**.
- [ ] All 9 experience pillars (§1) are present and functional.
- [ ] Milestones M0–M9 acceptance criteria all pass.
- [ ] Holds ~60 FPS during normal play; memory stable over a long exploration loop.
- [ ] Same seed reproduces the same world; player edits and full state survive a page reload.
- [ ] All art is original/procedural or CC0/CC-BY with attribution in `CREDITS.md`; nothing copied from Minecraft or the reference screenshots.
- [ ] `README.md` (run steps + controls + architecture overview), `PLAN.md`, `DECISIONS.md`, `CREDITS.md` all present and accurate.
- [ ] Code is TypeScript-strict-clean, lint passes, systems are data-driven (adding a tile/item/recipe = editing a registry).

---

## 15. Quick reference — key data schemas

```ts
// items.ts
interface ItemDef {
  id: string;
  name: string;
  description: string;
  maxStack: number;          // 99 for materials, 1 for tools
  textureKey: string;
  placesTile?: string;       // tile id this item places, if placeable
  tool?: { type: "pickaxe" | "axe" | "hand"; tier: number };
}

// recipes.ts (shapeless for MVP)
interface Recipe {
  id: string;
  inputs: { itemId: string; qty: number }[];
  output: { itemId: string; qty: number };
  station: "hand" | "crafting_table";
}

// Chunk save delta
interface ChunkDelta {
  removed: string[];                       // "x,y" keys of removed objects
  placed: { key: string; tileId: string }[]; // player-placed tiles/objects
}
```

---

### Final note to the agent
Deliver a game that is genuinely **fun to walk around in within the first 10 seconds** — that's the real bar. Prioritize: it runs, it's crisp, movement feels good, the world is interesting to explore, and every pillar works. Then polish. Build the whole thing in one pass, self-verify against §12 and §14, and document as you go.
