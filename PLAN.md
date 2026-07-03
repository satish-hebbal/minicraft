# PLAN — Tilelands

**Goal restated:** Build a cozy top-down 2D sandbox game in the browser (Phaser 4 + TypeScript + Vite):
endless seeded chunk-based world with 5 biomes, break/place tiles with persistent deltas, hotbar +
inventory with stacking/drag, shapeless crafting at a crafting table (≥8 recipes), wandering NPCs with
multi-line dialogue, enterable building interiors, a day/night light cycle, and full save/load to
localStorage. All art procedurally drawn in code at boot. 60 FPS target, zero console errors.

## Ordered tasks (mapped to PRD §12 milestones)

- [x] **M0 — Scaffold:** Vite + TS(strict) + Phaser project; fixed 960×540 logical res, `Scale.FIT`,
  `pixelArt: true`; boots to a rendered scene with zero console errors.
- [x] **M1 — Textures & player:** BootScene procedurally generates every tile/sprite/particle texture
  (32×32, warm palette in `palette.ts`); player with 4-direction walk anims + idle; lerped camera at 2× zoom.
- [x] **M2 — World gen + chunks:** mulberry32 seeded PRNG + per-tile hash; multi-octave simplex
  elevation/moisture → biome table → ground tiles; deterministic object scatter (trees/rocks/ore/grass/flowers);
  village clusters via chunk hash gate; ChunkManager loads a 5×5 window and unloads beyond radius+1;
  collision on water & solid objects.
- [x] **M3 — Break & place:** facing-based tile targeting with highlight; hold-to-break progress + particle
  pop; drops → inventory; place from hotbar; edits stored as per-chunk delta overlays that survive
  unload/reload.
- [x] **M4 — Inventory & hotbar:** 9-slot hotbar + 9×4 grid panel (`E`), stacking (99 / tools 1),
  click-pick-up/drop-swap, hover tooltips, number-key + wheel selection.
- [x] **M5 — Crafting:** data-driven shapeless RecipeBook (10 recipes); interact with crafting table opens
  panel; craftable recipes enabled, inputs consumed, outputs added.
- [x] **M6 — NPCs & dialogue:** villagers idle/wander in villages; interact opens dialogue box with
  blinking caret, multi-line advance on Space/click; world input paused during dialogue.
- [x] **M7 — Interiors:** house door tile → InteriorScene (distinct interior tiles, furniture, an NPC);
  exit door returns to overworld at the house door; state preserved.
- [x] **M8 — Day/night:** TimeSystem clock (12-min day) driving a full-screen tint overlay through
  dawn→day→dusk→night; torches glow at night.
- [x] **M9 — Save/load & polish:** SaveManager persists seed, player pos, inventory, chunk deltas, time;
  reload resumes exactly; title screen + how-to-play card; juice (break particles, torch flicker, water
  shimmer, camera lerp); write README / DECISIONS / CREDITS; lint + build clean.

## Verification per milestone
Run `npm run dev`, exercise the acceptance criteria from PRD §12, keep the console clean, and
`npm run build` at the end.
