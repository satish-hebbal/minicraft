# V1 CORRECTIONS — Tilelands

### Playtest feedback on the M0–M9 build, structured like `PRD_TopDownTilelands.md` so an agent can pick this up and work milestone-by-milestone.

**Document version:** 1.0
**Source:** Manual playtest of the v1 build (`npm run dev`) after the initial PRD implementation.
**Verdict:** The MVP runs and the systems described in the PRD are technically present (worldgen, break/place, inventory, crafting, NPCs, interiors, day/night, save/load — see `scripts/verify.mjs`, 12/12 automated checks pass). **But the build fails the "fun and readable in the first 10 seconds" bar from the PRD's final note.** Several pillars are technically implemented but not *discoverable* or *legible* to a real player: UI text is hard to read, there is no in-game path to actually reach a crafting table or learn the controls, villages are rare and invisible until stumbled upon, and the game window itself isn't centered. This document lists every issue found, in priority order, with acceptance criteria per item so fixes can be self-verified the same way the original milestones were.

**Prime directive for whoever picks this up:** Read this whole document first. Fix in priority order (P0 → P2). Each item has a "Definition of fixed" — treat it like a milestone acceptance criterion. Re-run `npm run verify` after every batch of fixes and do not regress any of the existing 12 passing checks. Update `DECISIONS.md` with any new deviations.

---

## 0. Summary of issues (quick index)

> **Status: ALL FIXED** — implemented and verified (15/15 automated checks in `scripts/verify.mjs`, zero console errors, production build clean). Per-item resolutions noted below.

| # | Priority | Issue | Area | Status |
|---|---|---|---|---|
| 1 | P0 | Game canvas is not centered in the browser window | Layout / `index.html` | ✅ Fixed — `position: fixed; inset: 0` flex-centered container |
| 2 | P0 | UI text is small and hard to read (fonts) | UI readability | ✅ Fixed — Consolas-first font stack, sizes up 2–6px everywhere, bold weights, `TEXT_RES = 3`, brighter `uiTextDim` |
| 3 | P0 | No in-game tutorial / new-player guidance beyond a skippable title card | Onboarding | ✅ Fixed — `Onboarding` system: contextual one-time toasts + persistent HUD objective line, flags saved |
| 4 | P0 | No reliable way to find or reach a crafting table | Crafting / progression | ✅ Fixed — onboarding teaches chop→planks→table→place→open; verified organically end-to-end with no inventory injection |
| 5 | P0 | Inventory screen doesn't read like a Minecraft-style inventory | Inventory UI | ✅ Fixed — character preview pane + working 2×2 craft grid with output slot + grid/hotbar below |
| 6 | P1 | Villages/villagers too rare and undiscoverable | World gen / NPCs | ✅ Fixed — chance 0.07→0.14, relaxed terrain constraint, 4 villagers/village, spawn placed AT a village (verified distance 0) |
| 7 | P1 | No minimap or village direction hint | HUD / navigation | ✅ Fixed — corner minimap (terrain + player + village marker) with edge compass arrow when village out of range |
| 8 | P1 | Zero sound effects | Audio | ✅ Fixed — Web Audio synthesized SFX (break/place/pickup/craft/door/dialogue), zero asset files |
| 9 | P2 | Trees short, no variation | Art | ✅ Fixed — 2-tiles-tall trees, 3 deterministic silhouettes, dark canopy outline for readability on dark grass |

---

## 1. P0 — Game window is not centered in the browser

**What's wrong:** The Phaser canvas renders at a fixed 960×540 logical resolution with `Scale.FIT`, but the surrounding page doesn't reliably keep it centered in the actual browser viewport at all window sizes — it can sit off to one side or top, especially on resize.

**Likely cause:** `index.html`'s `#game` div uses `display:flex; align-items:center; justify-content:center` with `width:100%; height:100%`, but `html, body` height depends on the viewport in a way that can be undermined by scrollbars or browser chrome. Needs to be verified against actual browser resize behavior, not just the dev-server default window.

**Definition of fixed:**
- Canvas is pixel-centered horizontally and vertically in the browser viewport at common sizes (1920×1080, 1366×768, a narrow ~1024×640 laptop window) and stays centered on window resize.
- No scrollbars appear at any of the above sizes.
- Verify visually via a screenshot at 2–3 viewport sizes, not just the default.

---

## 2. P0 — Fonts are small and hard to read

**What's wrong:** All UI text (`src/ui/uiKit.ts`, `Hotbar.ts`, `InventoryPanel.ts`, `CraftingPanel.ts`, `DialogueBox.ts`) uses a monospace system font (`'Courier New', monospace`) at sizes like 9–16px against a 960×540 logical canvas scaled up to fill the browser. At real window sizes the text reads as small and slightly blurry.

**What to do:**
- Increase base UI font sizes (hotbar slot numbers, item counts, tooltip text, dialogue text, panel titles) — aim for clearly legible at typical laptop viewing distance, not just "technically resolvable."
- Reconsider the font choice — a monospace system font was a placeholder; a chunkier pixel-style or rounded UI font (still a **web-safe / bundled** font, no external network fetch per PRD §9/§3) would match the "cozy, chunky top-down pixel art" direction from PRD §2 better than default Courier New, and will read more clearly at small sizes.
- Check `resolution` values on `Phaser.GameObjects.Text` configs are actually producing crisp text at the final canvas scale factor (canvas is 960×540 logical scaled up by `Scale.FIT`, which can be a non-integer multiplier — text resolution should account for that).
- Re-check contrast: `PAL.uiTextDim` against `PAL.uiBg`/`PAL.uiBgLight` for secondary text (tooltips, recipe costs, hotbar numbers) may be too low-contrast at readable-but-dim intensity.

**Definition of fixed:**
- All UI text (hotbar counts, inventory tooltips, crafting recipe rows, dialogue lines, title screen, how-to-play card) is comfortably readable at 100% browser zoom on a standard 1080p display without leaning in.
- Screenshot comparison before/after shows a clear legibility improvement.

---

## 3. P0 — No real new-player tutorial / onboarding

**What's wrong:** `TitleScene.ts` shows a "How to play" card listing key bindings once (`seenHowToPlay` flag, skippable with Enter, never shown again). That's a controls reference, not a tutorial — it doesn't teach the player anything about *what to do*, and it's easy to blow past without reading. There's no in-world guidance once the player is dropped into the overworld (no first objective, no pointer to a village or the crafting table, no hint that breaking trees gives wood).

**What to do:**
- Keep the existing controls card, but add a **lightweight, dismissible in-world onboarding flow** for first-time players (gated by the same `seenHowToPlay`/a new flag), for example:
  - A short sequence of contextual toast hints (reusing the existing `EVENTS.toast` mechanism already used for pickups) the first time the player: moves, breaks their first object, opens inventory, and crafts their first item — e.g. "Nice, you got some wood! Press E to see your inventory."
  - A visible **first objective** ("Find a village and its crafting table") rather than assuming the player already knows Minecraft-style crafting progression.
- This should not block or pause gameplay — it's ambient guidance, not a forced modal sequence (the existing how-to-play card already covers the modal/forced case).

**Definition of fixed:**
- A brand-new player (fresh `localStorage`) who ignores the title-screen help card still learns, within their first ~60 seconds of play, how to break a tile, open their inventory, and that crafting exists — verifiable by walking through the flow.

---

## 4. P0 — No reliable path to a crafting table

**What's wrong:** Per the current `WorldGen.ts`, a `crafting_table` object is only placed as part of a **village** cluster (`VILLAGE_CHANCE = 0.07` per chunk, and only in flat all-grass chunks with no water — see `tryPlaceVillage`). The player has **no other way** to obtain or place a crafting table early on: the `crafting_table` *recipe* exists (`plank x4 → crafting_table`, hand-craftable per `recipes.ts`), but nothing in the tutorial, HUD, or hints tells the player this recipe exists or that crafting a table is even possible. In practice a player exploring normally can wander for a long time without ever seeing a table, and doesn't know they could hand-craft one from 4 planks.

**What to do:**
- Confirm and surface the existing hand-craftable path: the `C` hand-crafting menu already lists `crafting_table` (input: 4 planks) — this is good, it should NOT require finding a village. Make sure this is actually reachable and visible in the crafting UI (verify it's not hidden below the fold or miscategorized).
- Add onboarding (see item 3) that explicitly teaches: chop a tree → get wood → hand-craft planks → hand-craft a crafting table → place it → open the full recipe list.
- Consider whether `crafting_table` needing to be *placed* before its recipes unlock is clear in the UI — right now `CraftingPanel` only shows table recipes when opened via interacting with a placed table (`bus.emit(EVENTS.openCrafting, "crafting_table")` in `WorldScene.pressAction`). Make sure a player who has a `crafting_table` item in their inventory but hasn't placed it yet gets a clear affordance ("place me!") rather than silently only seeing hand recipes.

**Definition of fixed:**
- A new player can go from "no items" to "standing at a placed, working crafting table with tool recipes available" using only in-game information (onboarding hints + the existing hand-craft menu), without needing to find a village.
- This is independently verifiable by scripting the same path in `scripts/verify.mjs`: chop wood → hand-craft planks → hand-craft table → place table → open table recipes — with no manual inventory injection.

---

## 5. P0 — Inventory screen doesn't look/feel like a Minecraft-style inventory

**What's wrong:** `InventoryPanel.ts` currently renders a bare 9×4 grid of slots with no player character preview and no distinct personal 2×2 crafting area — it reads as a flat item grid, not the familiar "character on the left, 2×2 craft grid top-right, inventory grid below" layout the user is expecting from the Minecraft reference.

**What to do:**
- Add a **character preview panel** on the inventory screen (e.g. the idle-facing-down player sprite rendered at a larger scale in a dedicated pane), matching the "diegetic, cozy" UI direction from PRD §2.
- Add a **visible personal 2×2 crafting grid** directly in the inventory panel (not just the separate hand-craft list opened via `C`) with an output slot — this is the "small crafting table 2×2" the player is expecting to see on `E`, distinct from the full crafting-table-only recipe list.
- Keep the existing hotbar + full grid below/beside it, consistent with current stacking/drag behavior.

**Definition of fixed:**
- Pressing `E` shows: the player character, a 2×2 quick-craft grid with output slot, and the inventory/hotbar grid — laid out so it's immediately recognizable as "the inventory screen," not just a slot grid.
- The 2×2 grid supports at minimum the same shapeless-input matching already used elsewhere (doesn't need real slot-position/shaped recipes — PRD §10 already scoped shaped recipes as a stretch goal — but it must *visually* read as a 2×2 grid).

---

## 6. P1 — Villages and villagers are too rare / effectively undiscoverable

**What's wrong:** `VILLAGE_CHANCE = 0.07` in `WorldGen.ts` combined with the strict placement constraints (must be an all-grass, no-water 16×16 chunk) means villages are genuinely rare in normal exploration. Combined with issue #7 (no minimap/direction hint), a player has no realistic way to find one without extremely long, aimless walking — undermining the "Converse" and (once fixed) crafting-table-discovery pillars from PRD §1.

**What to do:**
- Increase `VILLAGE_CHANCE` and/or relax placement constraints so a village is reliably reachable within a short walk of spawn (e.g., guarantee at least one village within a fixed radius of the spawn point, independent of the random per-chunk gate, then let the random gate handle further villages beyond that).
- Add more than the current 1–2 villager NPCs per village — PRD §6/§1 implies a populated, cozy village; consider 3–5 villagers per village with a bit more spread so it doesn't feel empty.

**Definition of fixed:**
- Starting a fresh world and walking in a straight line from spawn reaches a village within a bounded, reasonable distance (define and hit a concrete tile/chunk budget, e.g. within ~10 chunks).
- `scripts/verify.mjs`'s existing "village generated within search radius" check should tighten its radius assumption accordingly once this is fixed.

---

## 7. P1 — No minimap / no directional hint toward villages

**What's wrong:** There is currently no minimap or any HUD element indicating where points of interest (villages) are relative to the player. Combined with issue #6, points of interest are effectively invisible until the player physically stands on top of them.

**What to do:**
- Add a minimap (or, as a lighter-weight first step, a directional compass/ping indicator) to the HUD (`UIScene.ts`), showing at minimum:
  - The player's position/orientation.
  - A direction indicator (arrow/icon at the screen edge) pointing toward the nearest known/discovered village once it's been generated nearby, so players get a hint without the map trivializing exploration.
- Keep it in the same cozy/diegetic UI style as the rest of the HUD (PRD §2) — rounded panel, warm palette, not a jarring modern minimap overlay.
- This doesn't need full fog-of-war/explored-terrain rendering to start — a simple corner compass pointing at the nearest generated village chunk is an acceptable v1.

**Definition of fixed:**
- With a village generated somewhere in the loaded/known world, the HUD shows a persistent, readable indicator of its general direction from the player.
- The indicator updates as the player moves/turns.

---

## 8. P1 — Zero sound effects

**What's wrong:** The PRD explicitly scoped "a couple of SFX" as in-scope for the MVP (PRD §1 non-goals list only excludes "sound design **beyond** a couple of SFX," implying baseline SFX were expected), but the current build has no audio at all — breaking, placing, crafting, footsteps, door transitions, and dialogue advance are all silent.

**What to do:**
- Add a small set of simple, procedurally-generated or lightweight synthesized SFX (consistent with the "no external asset dependency" principle already used for art — e.g. generated via the Web Audio API rather than bundled audio files, to stay consistent with PRD §9's zero-asset-dependency spirit) for at minimum:
  - Break tile (completion pop)
  - Place tile
  - Pick up item / craft success
  - Door open/close (interior transition)
  - Dialogue advance / open
- Keep them short, soft, and non-repetitive-annoying — this is explicitly scoped as "a couple of SFX," not a full sound design pass (music, ambient loops, day/night shift remain out of scope per PRD §13 stretch goals).

**Definition of fixed:**
- The 5 actions above each produce an audible, appropriately-timed sound effect.
- No console errors related to audio (autoplay policy handled gracefully — e.g. sound unlocks on first user interaction, which already happens naturally via keypress/click to start the game).

---

## 9. P2 — Trees are short and lack visual variation

**What's wrong:** In `src/gfx/textures.ts`, `drawTree()` is a single fixed-size, fixed-shape procedural texture (32×48, one trunk width, one canopy shape) referenced by every `tree` object in the world (`TileRegistry.ts`). Every tree in the game is visually identical and reads as squat relative to the player sprite.

**What to do:**
- Increase the base tree canopy height/proportion so trees read as clearly taller than the player (currently the tree texture is only 1.5× tile height; consider 2–2.5× for a more substantial silhouette, consistent with PRD §2's "chunky" direction).
- Add at least 2–3 deterministic visual variants (canopy shape, size, or color-within-palette) selected the same way `grassVariants` already varies ground tiles in `BiomeTable.ts` (deterministic per-tile hash, not random per-frame) — e.g. `tree`, `tree2`, `tree3` texture keys, chosen via `hash2Db` at scatter time, mirroring the existing grass-variant pattern.
- Keep everything within the existing warm palette (PRD §2) — variation should come from shape/size, not new colors.

**Definition of fixed:**
- Trees are visibly taller relative to the player character than in the current build.
- Walking through a forest/grassland shows at least 2–3 distinguishable tree silhouettes rather than one repeated identical shape.
- No change to gameplay (still one `tree` tile behavior/drops — this is a rendering-only variation, same pattern as `grass`/`grass2`/`grass3`).

---

## 2. Suggested working order

Matches the priority column in §0 — P0 items block the "fun in the first 10 seconds" bar from the PRD's final note and should land first as one batch, P1 next, P2 last as polish:

1. Center the game window (§1) — quick, isolated, unblocks screenshotting everything else.
2. Fonts/readability (§2) — quick, isolated, improves every other UI screenshot from here on.
3. Crafting table discoverability (§4) — fix the underlying reachability issue before building onboarding on top of it.
4. Onboarding/tutorial (§3) — now safe to explain the flow from §4.
5. Inventory screen rework (§5).
6. Village frequency/population (§6), then minimap/direction hint (§7) — §7 depends on villages actually being reachable to point at.
7. Sound effects (§8).
8. Tree variation (§9).

After each numbered step, re-run `npm run verify` (extend it with new checks per item's "Definition of fixed" where feasible) and do not regress the 12 existing passing checks.
