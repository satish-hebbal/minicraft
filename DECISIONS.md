# DECISIONS — deviations & judgment calls

Choices made where the PRD was ambiguous or where the pinned stack behaved differently
than described, with reasoning.

1. **Ground rendering: RenderTexture-per-chunk instead of Phaser Tilemap layers.**
   PRD §5 allowed "tilemap layers per chunk (or a dynamic tilemap)". A single static
   512×512 RenderTexture per chunk (tiles stamped once at load) gives one draw call per
   chunk, trivially correct unloading (destroy the RT), and avoided the Phaser 4 tilemap
   API differences. Objects remain individual depth-sorted sprites as specified.

2. **Phaser 4's RenderTexture API differs from Phaser 3.** `beginDraw/batchDraw/endDraw`
   no longer exist; drawing uses buffered `stamp()` calls followed by `render()`. Same
   outcome, different calls.

3. **Custom grid collision instead of Arcade physics bodies.** PRD §3 pins Arcade
   physics (it is enabled in the game config), but giving every solid world object a
   static body across a 25-chunk window means constantly creating/destroying ~1000
   bodies. Since the world is a uniform grid, the player/NPCs use a small feet-box
   checked against tile passability per axis — cheaper, deterministic, and produces the
   same sliding behavior. Arcade remains available for stretch features (mobs,
   projectiles).

4. **Targeting scheme: facing-based (PRD §8 offered facing OR mouse-radius).** The tile
   directly in front of the player's facing direction is targeted and highlighted.
   One consistent scheme, works identically for keyboard-only play.

5. **Action key presses are event-driven, not polled.** `JustDown` polling missed fast
   key taps (down+up between frames), so Space/F use `keydown` events with an
   `event.repeat` guard. Hold-to-break still polls `isDown` (correct for holds).
   A 150 ms guard prevents the keypress that opens a dialogue from also advancing it,
   and a 300 ms cooldown prevents the press that closes it from re-opening.

6. **Sprite depth = worldY, ground at depth −1e9.** Y-sorting gives the ¾ read
   ("lower on screen renders in front"). Ground must sit below *any* worldY, including
   very negative coordinates far north — a fixed −10000 was a real bug found in
   verification (entities vanished around y < −10000 tiles) and was replaced by −1e9.

7. **Water shimmer via a second RenderTexture crossfade.** Chunks containing water get
   one extra RT holding only the alternate water frame; its alpha oscillates. Cheap
   (skipped entirely for waterless chunks) versus animating thousands of water sprites.

8. **Day/night tint lives in the UI overlay scene** using a MULTIPLY-blend rectangle
   drawn beneath UI elements: the world is tinted, the UI is not, and interiors are
   automatically excluded (the overlay only shows while the World scene is active).
   The clock keeps running indoors.

9. **Houses are not breakable in the MVP** (walls/roof/door have `breakable: false`)
   so players cannot strand village NPCs or delete the interior entrance. Everything
   the player *can* place is breakable and returns its item.

10. **Personal crafting is a key (`C`) rather than a 2×2 grid** — the PRD marked the
    personal craft as optional; hand recipes (planks/sticks/table/torch) are always
    available, the crafting table unlocks the rest.

11. **PRNG: custom mulberry32 + FNV-1a/avalanche coordinate hashing** instead of the
    `seedrandom` package (PRD offered either). Zero dependency, and coordinate hashing
    makes scatter independent of chunk visit order.

12. **`scripts/verify.mjs` (Playwright, dev-only)** drives the real game headlessly and
    asserts the PRD acceptance criteria: determinism, break ≥4 / place 3 / delta
    persistence, all 10 recipes, village + dialogue, interior enter/exit, night factor,
    save/reload restoration, FPS, and zero console errors. `src/core/debug.ts` exposes
    two window handles for it; harmless in production.

## V1 corrections round (see `V1_CORRECTIONS.md`)

13. **Spawn is placed AT a village** rather than merely guaranteeing one nearby: the
    spawn search spirals through chunk data for the first village (radius 10 chunks)
    and drops the player on its plaza. Strongest possible fix for discoverability —
    the Converse pillar is reachable in the first ten seconds.

14. **SFX are Web Audio synthesis, not audio files**, mirroring the all-procedural art
    principle. The AudioContext is created lazily on first play (always after a user
    gesture), so autoplay policies never produce console errors.

15. **The 2×2 inventory craft grid is shapeless** — it matches grid *contents* against
    hand recipes (exact ingredient-type set, sufficient quantities), not slot
    positions. Visually it reads as Minecraft's 2×2; shaped matching stays a stretch
    goal per PRD §10.

16. **Tree variation is render-only.** One `tree` tile id (same drops/collision);
    `ChunkManager` picks one of 3 canopy textures by per-tile hash — the same pattern
    the ground already used for grass variants. Canopies got a dark outline after a
    playtest screenshot showed them dissolving into dark forest grass.

17. **Minimap samples live chunk data** (~1.4k tiles every 350 ms via a registry
    provider) instead of keeping a separate explored-map state; the compass arrow uses
    villages discovered as a side effect of chunk generation. No fog-of-war state to
    save.

## V2 corrections round (see `V2_CORRECTIONS.md`)

18. **Zoom steps are integers only (1×/2×/3×/4×).** V2 §2 floated 1.5×/2.5×; fractional
    camera zoom on chunky pixel art shimmer-crawls when the camera lerps, so the step
    set is integer-only. The index persists in the save (`zoomIndex`), `[`/`]` cycle
    it, and both `WorldScene` and `InteriorScene` listen to one `zoomChanged` bus event.

19. **Recipe book shows every recipe, always** (no discover/unlock model — PRD never
    scoped one). Table recipes are craftable from the book only when a crafting table
    is within the 3×3 tiles around the player (same reach spirit as opening the table);
    otherwise the row is flagged "needs table" but still fully readable, with missing
    ingredients called out as "Stone x4 (have 1)".

20. **Character customization repaints the one shared `"player"` canvas texture in
    place** rather than creating per-look texture keys. Frames and animations are
    registered once and never touched again; every consumer (world sprite, inventory
    preview) updates automatically. The freeform paint overlay is restricted to sprite
    rows 0–12 — the animated leg rows are locked out so no painted design can break the
    stride frames — and painted pixels bob with the body. One overlay applies to all
    four directions (a per-direction editor was judged not worth 4× the UI for 16×16
    art). Brush swatches are palette shades only, keeping PRD §2's warm look.

21. **Walk cycle redesign: planted-vs-lifted legs + 1px body bob.** Stride frames draw
    one leg extended to the frame bottom (h3) and the other lifted (h1), alternating —
    front views alternate the two legs, side views also step the leading leg toward the
    facing direction. The torso/head/arms rise 1px on stride frames (the shirt is drawn
    1px taller so no gap opens at the waist). Idle frame is unchanged.

22. **Swimming is player-only, via a separate `isSwimmable` query** — `water` stays
    `passable: false` in the registry, so NPC wander AI, `placeObject`'s
    ground-passability check ("no placing into water"), and every other passability
    consumer behave exactly as before. The half-submerged look is a render-only crop of
    the sprite's top 24px plus a display-origin shift that parks the cut edge at the
    waterline — no extra spritesheet frames.

23. **Object drop shadows are baked into each chunk's ground RenderTexture**, not drawn
    as separate objects. A first attempt (539 shadow images, then one translucent
    512×512 shadow RT per chunk) measured ~12 FPS slower under headless SwiftShader —
    full-screen alpha-blended layers are fill-rate poison. Baking into the already-drawn
    opaque ground layer is free per frame; breaking a shadow-casting object (rare)
    re-stamps that chunk's ground layer. Player/NPC shadows stay as images (they move);
    `scripts/fps-probe.mjs` is the A/B diagnostic that found this.

24. **`verify.mjs` launches Chromium with GPU (ANGLE/D3D11) instead of SwiftShader.**
    Software rendering capped ~45 FPS on the dev machine regardless of scene content,
    which made the ≥45 FPS criterion measure the rasterizer, not the game. With the
    real GPU the game holds 60 FPS at every zoom level, shadows on or off.

## V3 corrections round (playtest feedback on the V2 build)

25. **Esc is the pause menu.** With any panel open, Esc still closes it (unchanged);
    with nothing open it opens a settings menu (sound, minimap, hints/objectives,
    controls overlay, FPS counter, zoom stepper, Exit to Home). Settings live under
    their own localStorage key (`tilelands-settings-v1`) so they survive "N — fresh
    world" resets; the sound toggle is a module-level gate in `sfx.ts`.

26. **Paint overlays are per-facing (down/left/right/up).** The V2 editor applied one
    pixel map to all four views; the editor now has facing tabs and stores
    `overlay: { down?, left?, right?, up? }`. V2 saves migrate on load by copying the
    flat map to all four facings — exactly what V2 rendered, so no saved look changes.

27. **The title screen doubles as the home page** (blurb, feature strip drawn from the
    real game textures, Play/Continue + Customize buttons) rather than adding a sixth
    scene. "Exit to Home" persists the player position via the `worldView` registry
    provider, stops World/Interior/UI, and restarts Title; re-entering rebuilds
    everything through the normal scene lifecycle, which the verify script exercises
    as a full exit→home→play round trip.

28. **The key-hint overlay is part of the HUD, not the world** (bottom-right, above
    modals' dim layers, hidden while any modal is open) so it never competes with
    panel UI; it and the FPS counter are plain toggles read every frame from settings.
