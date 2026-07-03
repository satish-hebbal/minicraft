# V2 CORRECTIONS — Tilelands

### Follow-up playtest feedback after the V1 corrections round, structured like `PRD_TopDownTilelands.md` / `V1_CORRECTIONS.md` so an agent can pick this up and work item-by-item.

**Document version:** 1.0
**Source:** Manual playtest of the V1-corrected build (screenshot: new 2×2-craft-grid inventory screen, `http://localhost:5174`, zoomed 2× camera).
**Verdict:** The V1 fixes (centered canvas, fonts, onboarding, crafting-table path, inventory rework, villages, minimap, SFX, trees) all landed and read well in the screenshot. This round is about **making the world feel less flat and the character feel more alive and more yours** — a recipe reference, more camera control, character customization, lighting depth, a believable walk cycle, and swimming. None of this is a regression fix; it's the next layer of polish on top of a working V1.

**Prime directive for whoever picks this up:** Read this whole document first. Each item has a "Definition of fixed" — treat it like a milestone acceptance criterion, the same pattern used in `V1_CORRECTIONS.md`. Re-run `npm run verify` after every batch of fixes and do not regress any existing passing checks (15/15 as of V1). Update `DECISIONS.md` with any new deviations.

---

## 0. Summary of issues (quick index)

| # | Priority | Issue | Area |
|---|---|---|---|
| 1 | P0 | No in-inventory recipe guidebook — player can't see "what can I make with what I have / what am I missing" the way Minecraft's recipe book works | Inventory UI / crafting |
| 2 | P0 | Camera is locked to a single zoom (2×) and feels too close-in; no way to zoom out for a wider view or zoom in tighter | Camera / controls |
| 3 | P0 | No character customization at all — player is stuck with one fixed look; wants a separate character-editor window with presets AND a freeform paint/pencil tool constrained to the sprite grid | Character / new system |
| 4 | P1 | World and characters read as visually flat — no shadows, no highlights, no sense of depth ("fake 3D glimpse") | Art / rendering |
| 5 | P1 | Walk animation looks static — legs don't read as actually walking/striding | Character animation |
| 6 | P1 | Can't enter water at all (hard collision) — player wants to swim, with the character shown half-submerged (upper body only) while in water | Movement / world interaction |

---

## 1. P0 — No recipe guidebook in the inventory

**What's wrong:** `CraftingPanel.ts` only shows recipes when standing at a hand-craft menu (`C`) or an actual crafting table — and even then it's a flat list, not organized as a browsable reference. There's no equivalent of Minecraft's recipe book: a way to open your inventory and see *all* recipes in the game (grouped/categorized), which ones you can currently make with what's in your inventory, and — critically — what you're *missing* for the ones you can't make yet. The screenshot shows a working 2×2 grid, but a player has no way to know what combinations are worth trying without trial and error.

**What to do:**
- Add a **Recipe Book tab/panel** reachable from the inventory screen (e.g. a book icon/button next to the 2×2 craft grid, or a second tab alongside "Inventory").
- List every recipe in `RecipeBook` (`src/data/recipes.ts`), grouped sensibly (e.g. "Materials", "Tools", "Building"), each row showing:
  - Output icon + name + quantity.
  - Required inputs, with each input **visually flagged** — green/normal if the player currently has enough, red/dimmed with the missing quantity called out if not (e.g. "Stone x3 (have 1)").
  - Which station it needs (hand vs. crafting table), matching the existing `station` field.
- Clicking/selecting a recipe row with a crafting table available and inputs satisfied should craft it directly (reuse `CraftingSystem.craft`), consistent with the existing crafting panel behavior — this book is a *superset* reference view, not a separate crafting path.
- Recipes the player has never had the inputs for yet can still be listed (unlike Minecraft's default "discover by unlocking" model) — PRD's crafting section never scoped recipe discovery/unlocking, so keep it simple: always show everything, just flag craftable vs. not.

**Definition of fixed:**
- From the inventory screen (`E`), the player can open a recipe reference showing all 10+ recipes, correctly flagging which are craftable right now given current inventory contents, and correctly identifying missing ingredients/quantities for the rest.
- Crafting from this view (when eligible) produces the same result as crafting from the existing hand/table panel — verify via a scripted check analogous to the existing "craft all recipes" test.

---

## 2. P0 — No zoom control / camera feels too close

**What's wrong:** `CAMERA_ZOOM` is a single fixed constant (`= 2` in `src/config/constants.ts`), applied identically to the world camera in `WorldScene.ts` and the interior camera in `InteriorScene.ts`. There's no way for the player to change it. At 2× zoom on a real monitor the world reads as claustrophobically close — not enough of the surroundings are visible at once (relevant to noticing NPCs, ore, or the minimap-flagged village direction before walking into them).

**What to do:**
- Add **3–4 selectable zoom levels** (e.g. 1×, 1.5×, 2× (current default), 2.5× or 3×) rather than a single fixed value.
- Expose a way to change zoom in-game — a keybind (e.g. `[` / `]` or `-` / `+`, or mouse-wheel-while-holding-a-modifier since the plain wheel is already used for hotbar selection) and/or a small control in the HUD. Document whichever scheme is chosen in the README controls table, matching the existing controls-table convention.
- Persist the chosen zoom level the same way other preferences are (localStorage via `SaveManager`/`GameState`, or a simpler dedicated key) so it survives reloads.
- Apply consistently to both `WorldScene` and `InteriorScene` cameras — interiors are small rooms and may want their own sensible default/clamp, but the same zoom keys should work in both.
- Keep `pixelArt`/`roundPixels` crispness at every zoom level — verify no blurring/shimmer artifacts at non-default zooms, since pixel-art scaling can look wrong at non-integer zoom factors (this is why 1×, 2×, 3× integer steps are safer choices than arbitrary fractional ones — consider whether 1.5×/2.5× are worth the crispness risk or whether the step set should just be 1×/2×/3×/4×).

**Definition of fixed:**
- Player can cycle through at least 3 distinct zoom levels in both the overworld and interiors, with a visibly wider field of view at the lowest zoom and a tighter, more detailed view at the highest.
- No visual artifacts (blur, tile seams, text misalignment) at any supported zoom level.
- Chosen zoom persists across a page reload.

---

## 3. P0 — No character customization (new system)

**What's wrong:** The player character is one fixed procedurally-generated look (`drawCharacterSheet` in `src/gfx/textures.ts`, called once for `"player"` with a hardcoded `CharColors` object in `BootScene.ts`). There is no way for the player to change how their character looks — no color choices, no separate customization flow at all.

**What to do — this is a new feature, not a bugfix, so scope it deliberately:**
- Add a **character customization screen**, opened as its own modal/window (e.g. from the title screen "Customize" option, and/or reachable from the inventory screen) — separate from normal gameplay, per the request.
- **Two customization modes, both offered:**
  1. **Presets** — a curated set of ready-made color combinations (shirt/pants/hair/skin tone) the player can pick from with one click, similar to how `npc0`/`npc1`/`npc2` already vary NPC coloring in `textures.ts` — reuse that same *kind* of variation, exposed as selectable options instead of hardcoded per-NPC.
  2. **Freeform paint tool** — a pixel-editor-style view of the character's sprite grid (reuse the existing 16×16-per-frame, 2px-unit grid layout already defined in `drawCharacterSheet`) where the player can pick a color and click/drag to recolor individual regions, constrained to the existing grid so it **cannot break the 4-direction/3-frame walk-cycle structure** the rest of the game depends on (`AnimationManager` keys like `player-walk-down` etc. must keep working unmodified).
- Whatever the player designs must regenerate the same `"player"` canvas texture (or a new player-specific texture key swapped into the existing Player entity) so no other system needs to change — the Player entity, animations, and inventory character-preview pane should just pick up the new look automatically.
- Persist the chosen look (preset id, or the custom pixel/color data) via `SaveManager`/`GameState` so it survives reload, same pattern as other persisted state.
- Keep it optional/skippable — a first-time player should be able to jump straight into the existing onboarding flow (V1 §3) without being forced through character creation; a sensible default look should apply if they skip it.

**Definition of fixed:**
- Player can open a character customization screen, choose a preset OR freehand-paint a custom look within the existing sprite-grid constraints, and see the change reflected immediately on their in-world sprite (all 4 directions, all walk frames) and in the inventory character-preview pane.
- The customization choice persists across reload.
- No animation or gameplay system needs to know the character was customized — it just reads whatever texture the Player entity currently points at, same as today.

---

## 4. P1 — World and characters read as flat (no depth/shadows/highlights)

**What's wrong:** Procedural textures in `src/gfx/textures.ts` are largely flat-color fills with light speckle/shading (`speckle()`, a few hardcoded highlight/shadow pixel rects per object). There's no consistent lighting model — no drop shadows under standing objects/characters, no consistent light-direction highlight/shadow logic, nothing that reads as "this thing has volume and sits above the ground" versus "this is a flat sticker on the tile." The user described this as wanting "a fake 3D glimpse."

**What to do:**
- **Drop shadows**: give every standing object (trees, rocks, boulders, ore, fences, torches, crafting table, houses) and every character (player, NPCs) a soft dark ellipse/blob shadow at their base, offset consistently as if lit from one direction (e.g. upper-left), similar to the existing `glow` radial-gradient texture technique already used for torches (`drawGlow` in `textures.ts`) — a shadow can be the same kind of generated canvas gradient, just dark and squashed instead of warm and round.
- **Consistent highlight/shadow direction**: audit the existing per-object highlight/shadow pixel placement (e.g. in `drawRock`, `drawBoulder`, `drawTree`, `drawHouseWall`, etc.) and make the light direction consistent across all objects (pick one, e.g. light from upper-left → highlight on upper-left faces, shadow on lower-right faces) rather than the current ad hoc per-shape choices, so the whole scene reads like it's lit by one implied sun instead of each object being independently shaded.
- **Ground depth cues**: consider a subtle darkening/vignette or edge-shading where ground tiles meet elevation changes (e.g. beach-to-water, grass-to-stone) so terrain doesn't read as a uniform flat color field — this can stay lightweight (a darker tile edge, not real elevation geometry).
- Keep this within the existing "art generated in code, zero external assets" principle (PRD §9) — everything above is achievable with more `Graphics`/canvas gradient calls, not new asset dependencies.

**Definition of fixed:**
- Standing objects and characters visibly "sit on" the ground via a shadow, rather than looking pasted flat onto the tile.
- Highlight/shadow shading across different object types reads as coming from one consistent light direction when several object types are visible in the same screenshot.
- No regression to the existing warm palette (PRD §2) — depth cues use darker/lighter *shades of the existing palette*, not new colors.

---

## 5. P1 — Walk animation looks static, legs don't read as striding

**What's wrong:** `drawCharacterSheet` in `src/gfx/textures.ts` generates a 3-frame walk cycle per direction (`walk-A`, `idle`, `walk-B`), with legs offset via a `walk` variable (`-1`/`0`/`1`) that shifts leg *height* slightly and changes one leg's drawn height by 1 unit (`p(5, 13 + (walk === -1 ? -1 : 0), colors.pants, 2, walk === -1 ? 3 : 2)`). This is a very subtle vertical shift, not a real forward/back leg stride — at actual gameplay scale it barely reads as walking, matching the "legs feel very much static" feedback. The `Hotbar`/`Player`/`NPC` animation frame rate (`frameRate: 8` in `registerCharacterAnims`) cycles through `[0, 1, 2, 1]`, so the motion range is limited by how different frames 0 and 2 actually look from frame 1.

**What to do:**
- Redesign the leg animation in `drawCharacterSheet` so frames 0 and 2 show a clear **forward/back stride** — one leg advanced (drawn shifted forward/down in the direction of travel or simply forward on the visible axis) and the other trailing back, swapping between frames, rather than just a height/length tweak on one leg.
- Consider adding a slight **body bob** (1px vertical oscillation on the torso/head between walk frames) synced with the leg stride, which reads strongly as "walking" even at small sprite sizes — a cheap, high-payoff addition.
- Verify the fix at actual in-game render scale (32px sprite, 2–3× camera zoom per item 2 above) since pixel-level leg shifts can read very differently at different zoom levels — check the fix at each new zoom level added in item 2, not just at the current default.
- Apply the same improved walk cycle to NPCs (`npc0`/`npc1`/`npc2` use the same `drawCharacterSheet` function), so villagers don't look static either — this should be a shared fix, not player-only.

**Definition of fixed:**
- Watching the player or an NPC walk in any of the 4 directions clearly reads as a walking stride (legs visibly alternating forward/back), not a subtle height wobble, at the default zoom and at least one other zoom level from item 2.
- Idle frame is unaffected (still a clean standing pose).

---

## 6. P1 — Can't enter water; player wants to swim (half-body visible)

**What's wrong:** `water` is defined as `passable: false` in `TileRegistry.ts` and is a hard collision boundary per PRD §6 ("Water is a hard collision boundary in the MVP (no swimming/boats — that's a stretch goal)"). The user now explicitly wants swimming, including a specific visual: the character should appear **half-submerged (upper body only)** while in water, rather than either fully blocked or fully visible standing on top of it.

**What to do:**
- Make `water` passable for the player (and decide deliberately whether NPCs should also be allowed to swim, or should continue to avoid water in their wander AI in `NPC.ts` — recommend NPCs keep avoiding water for now unless there's a reason for them to swim too, since this request is specifically about the player).
- Reduce player movement speed while in water (a common, expected swimming-feel convention) — add a water-specific speed multiplier in `Player.update`, checking the ground tile under the player each frame the same way collision is already checked in `tryMove`.
- **Visual: half-submerged rendering.** While the player's feet-tile is water, render only the upper half of the character sprite (e.g. crop/mask the lower half of the frame, or draw a semi-transparent water-colored overlay across the lower half) so the character reads as swimming rather than standing. This needs a rendering approach that doesn't require new spritesheet frames — e.g. a runtime crop rectangle on the existing sprite frame, or an overlay tinted with the water palette color (`PAL.water`) at partial alpha drawn over the lower half of the sprite each frame while submerged.
- Consider whether breaking/placing/interacting should still work while swimming (recommend: interacting still works, but placing solid blocks into water should probably remain disallowed, consistent with the existing `placeObject` check in `ChunkManager.ts` that already blocks placing on non-passable ground — revisit that check now that water becomes passable for the player specifically, without accidentally making it placeable-on).

**Definition of fixed:**
- Player can walk directly from land into water and continue moving (at a reduced speed) instead of being stopped at the shoreline.
- While standing in water, the rendered character shows only its upper body (clear visual distinction from standing on land).
- Exiting water back onto land restores normal full-body rendering and normal movement speed.
- Existing water-related behavior is preserved where it still makes sense (e.g. block placement into water remains blocked, per the current `placeObject` ground-passability check semantics — confirm this explicitly rather than accidentally changing it as a side effect of making water passable).

---

## 2. Suggested working order

Same reasoning as `V1_CORRECTIONS.md` — P0 items first as one batch (they're the most requested / most load-bearing for how the game *feels* to control and make your own), then P1 visual/feel polish:

1. **Zoom levels (§2)** — quick, isolated, and makes every subsequent screenshot/verification for the rest of this list easier to evaluate at a sensible field of view.
2. **Recipe guidebook (§1)** — self-contained UI addition on top of the already-reworked inventory screen; no dependency on the other items.
3. **Water/swimming (§6)** — self-contained movement + rendering change.
4. **Walk animation fix (§5)** — do this before character customization (item 5 below) so the customization screen previews the *final* walk cycle, not the old static one.
5. **Character customization (§3)** — the biggest new system; build it last among the "new feature" items so it sits on top of a finished, good-looking base character (correct walk cycle, and ideally after depth/shading in §4 so presets/paint tool preview against final rendering).
6. **Depth/shadows/highlights (§4)** — broad art pass across all objects and characters; do last since it touches the most files and should apply uniformly to whatever the final character look (customized or default) and zoom levels turn out to be.

After each numbered step, re-run `npm run verify` (extend it with new checks per item's "Definition of fixed" where feasible, following the pattern already established for V1 items) and do not regress the existing passing checks.
