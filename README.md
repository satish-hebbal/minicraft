# Tilelands

A cozy, top-down, Minecraft-style 2D exploration & crafting sandbox for the browser.
Explore an endless procedurally generated world, break and place tiles, gather resources,
craft tools at a crafting table, talk to villagers, step inside houses, and watch the day
turn to night — all client-side, no backend, all art drawn procedurally in code.

Built with **Phaser 4 + TypeScript + Vite**.

## Run it

```bash
npm install
npm run dev        # opens on http://localhost:5173
```

Production build:

```bash
npm run build      # typechecks + bundles to dist/
npm run preview    # serve the production bundle
```

Other scripts: `npm run lint`, `npm run typecheck`, and `npm run verify`
(headless Playwright end-to-end check against the PRD acceptance criteria — needs the
dev server running).

## Controls

| Input | Action |
|---|---|
| WASD / Arrow keys | Move |
| Space / Left-click (hold) | Break the tile you're facing (progress bar fills) |
| Space / F (tap) | Talk to villager / open crafting table / place selected item |
| Right-click | Place selected item |
| E | Inventory (character + 2×2 quick-craft grid + item grid) |
| C | Craft by hand (small recipes; a crafting table unlocks tools) |
| R | Recipe book — every recipe, what you can make now, what's missing |
| P | Character editor (presets + per-facing pixel paint) |
| [ / ] | Zoom out / in (1×–4×, persists) |
| 1–9 / mouse wheel | Select hotbar slot |
| Walk into a door | Enter / exit a building |
| Walk into water | Swim (slower, half-submerged) |
| Esc | Pause menu (settings, exit to home) — or close an open panel |

A **key-hint overlay** in the bottom-right corner lists these in-game (toggleable).
The **pause menu** (Esc) has settings for sound effects, minimap, hints/objectives,
the controls overlay, an FPS counter, zoom, plus **Exit to Home** back to the title
screen. Settings persist separately from the world save.

You spawn in a village. The HUD shows a **minimap** (top-right, with a compass arrow
toward the nearest village when you wander off) and an **objective line** (top-left)
that walks new players through the core loop: chop → planks → crafting table → tools.
Contextual hints appear the first time you break, craft, and place things.

The white outline shows the tile you're targeting (the tile in front of your facing
direction). Progress is auto-saved every few seconds — reload the page and continue
where you left off. On the title screen, **N** starts a fresh world.

## What's in the world

- **5 biomes** — ocean, beach, grassland, forest, rocky highland — from seeded
  multi-octave simplex noise (elevation × moisture).
- **Villages** discovered occasionally in grassland: houses you can enter, villagers to
  talk to, a crafting table, torches and fences.
- **Breakables** — trees, rocks, boulders, iron & coal ore, tall grass, flowers,
  mushrooms — each with its own drop table. Tools (axe / pickaxe) break matching
  objects 2.5× faster.
- **10 recipes** — planks, sticks, crafting table, torch, wooden pickaxe/axe, stone
  pickaxe, fence, wood wall, stone wall — plus a **recipe book** (`R`) that lists them
  all, flags what's craftable right now, and calls out missing ingredients.
- **Swimming** — walk into water to swim: slower movement, character rendered
  half-submerged; placing blocks into water stays blocked.
- **Character customization** (`P`, also on the home screen) — pick a preset look or
  pixel-paint each of the four facings separately on the sprite grid; applies to all
  animations and persists with the save.
- **Home page + pause menu** — a title/home screen with game info and Play/Customize
  buttons; Esc in-game opens a settings menu (sound, minimap, hints, controls help,
  FPS counter, zoom) with Exit to Home.
- **Depth pass** — drop shadows under objects and characters, one implied sun
  (upper-left), and darkened shoreline edges where water meets land.
- **Day/night cycle** (12 minutes) with a warm dawn/dusk tint; torches glow at night.
- **Sound effects** — break, place, pickup, craft, door, and dialogue blips, all
  synthesized live with the Web Audio API (no audio files).
- **Minimap + village compass** and an ambient onboarding flow for first-time players.

## Architecture

```
src/
├─ main.ts               Phaser game config + boot
├─ config/               constants (tile/chunk sizes, speeds) + the one warm palette
├─ core/                 seeded RNG (mulberry32 + coord hashing), octave noise,
│                        typed event bus, cross-scene GameState
├─ world/
│  ├─ TileRegistry.ts    data-driven tile/object defs (passable, breakable, drops…)
│  ├─ BiomeTable.ts      (elevation, moisture) → biome → ground + object scatter
│  ├─ WorldGen.ts        deterministic chunk generation + village placement
│  ├─ Chunk.ts           chunk data model + delta overlay (player edits)
│  └─ ChunkManager.ts    loads a 5×5 chunk window around the player, unloads beyond;
│                        ground stamped to one static RenderTexture per chunk,
│                        objects as depth-sorted sprites, water shimmer via crossfade
├─ entities/             Player (grid-collision movement, facing) and NPC (wander AI)
├─ systems/              Inventory (stacking/slots), Crafting (shapeless recipes),
│                        Interaction (targeting, hold-to-break, place), Time (day/night)
├─ data/                 ItemRegistry and RecipeBook
├─ scenes/               Boot (procedural texture generation) → Title → World ⇄ Interior,
│                        with UI as a persistent overlay scene
├─ gfx/                  procedural textures + character sheets, appearance model
├─ ui/                   Hotbar, InventoryPanel, CraftingPanel, RecipeBookPanel,
│                        CharacterEditor, DialogueBox
└─ save/                 SaveManager: seed, player, inventory, time, chunk deltas
                         → localStorage
```

**Key design points**

- **Determinism**: world = seed. Every chunk regenerates identically from
  `hash(seed, chunkX, chunkY)`; per-tile scatter uses coordinate hashing so it's
  independent of visit order. Player edits are stored as tiny per-chunk *deltas*
  (removed/placed lists) applied on top of regeneration — saves stay small no matter
  how far you roam.
- **Performance**: only the 5×5 chunk window exists at any time; each chunk's ground
  is a single static RenderTexture (one draw call), objects are plain images sorted by
  `depth = worldY` for the ¾ perspective. Verified ~60 FPS with stable memory.
- **All art is code**: every texture (tiles, characters with 4-direction walk cycles,
  items, particles, glow) is drawn onto canvas textures at boot in
  `src/gfx/textures.ts`. Zero asset files, works offline.
- **Data-driven**: adding a tile, item, biome, or recipe means adding an entry to a
  registry array — no logic changes.

## Known limitations (stretch goals not in MVP)

- No combat/mobs, hunger/health, or farming.
- Shapeless crafting only (the 2×2 inventory grid matches ingredients, not positions);
  no shaped 3×3 grid, tool durability, or tier gating.
- No music/ambient audio (action SFX only) or mobile/touch controls.
- Biome edges are hard transitions (no auto-tiling).
- Dialogue is linear (no branching choices or quests).

See `V1_CORRECTIONS.md` and `V2_CORRECTIONS.md` for the playtest-feedback rounds and
how each item was resolved.
