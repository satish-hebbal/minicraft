// Headless end-to-end verification of Tilelands against the PRD acceptance criteria.
// Usage: node scripts/verify.mjs   (dev server must be running on :5173)
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";

const OUT = process.env.OUT_DIR ?? "scripts/shots";
mkdirSync(OUT, { recursive: true });

// Use the real GPU (ANGLE/D3D11) instead of SwiftShader software rendering, so
// the perf check measures what a player actually gets (SwiftShader caps ~45fps
// on this hardware regardless of scene content).
const browser = await chromium.launch({
  args: ["--enable-gpu", "--use-gl=angle", "--use-angle=d3d11", "--ignore-gpu-blocklist"],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });

const errors = [];
page.on("console", (msg) => {
  const t = msg.text();
  if (msg.type() === "error" && !t.includes("GL Driver Message")) errors.push(`[error] ${t}`);
});
page.on("pageerror", (err) => errors.push(`[pageerror] ${err.message}`));

const results = [];
const check = (name, ok, extra = "") => {
  results.push(`${ok ? "PASS" : "FAIL"}  ${name}${extra ? ` — ${extra}` : ""}`);
};

const BASE_URL = process.env.BASE_URL ?? "http://localhost:5173/";
await page.goto(BASE_URL, { waitUntil: "networkidle" });
await page.waitForTimeout(2000);

// fresh world every run
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: "networkidle" });
await page.waitForTimeout(2000);
await page.keyboard.press("Enter"); // title
await page.waitForTimeout(600);
await page.keyboard.press("Enter"); // help card
await page.waitForTimeout(1500);

const booted = await page.evaluate(() => !!window.__WORLD?.player);
check("world scene boots with player", booted);

// --- M2: determinism ---
const det = await page.evaluate(() => {
  const w = window.__WORLD;
  const a = w.chunks.getChunkData(3, 5);
  const b = window.__STATE.worldGen.generate(3, 5);
  return a.ground.join("|") === b.ground.join("|");
});
check("M2 seeded worldgen deterministic", det);

// --- M3: break 4 object types, receive drops ---
const breakTest = await page.evaluate(() => {
  const w = window.__WORLD;
  const inv = window.__STATE.inventory;
  const TILE = 32;
  const wanted = ["tree", "rock", "tall_grass", "coal_ore", "iron_ore", "boulder", "flower_red", "flower_yellow", "mushroom"];
  const broken = [];
  const pgx = Math.floor(w.player.x / TILE);
  const pgy = Math.floor(w.player.y / TILE);
  const found = new Map();
  for (let r = 0; r < 120 && found.size < 4; r++) {
    for (let gy = pgy - r; gy <= pgy + r && found.size < 4; gy++) {
      for (let gx = pgx - r; gx <= pgx + r && found.size < 4; gx++) {
        const obj = w.chunks.objectAt(gx, gy);
        if (obj && wanted.includes(obj) && !found.has(obj) && w.chunks.isPassable(gx, gy - 1)) {
          found.set(obj, { gx, gy });
        }
      }
    }
  }
  for (const [obj, pos] of found) {
    const before = JSON.stringify(inv.slots);
    w.player.setPosition(pos.gx * TILE + 16, (pos.gy - 1) * TILE + 6);
    w.player.facing = "down";
    for (let i = 0; i < 80; i++) {
      w.interaction.update(true, 100);
      if (!w.chunks.objectAt(pos.gx, pos.gy)) break;
    }
    const removed = !w.chunks.objectAt(pos.gx, pos.gy);
    const gained = JSON.stringify(inv.slots) !== before;
    if (removed && gained) broken.push(obj);
  }
  return broken;
});
check("M3 break >=4 object types with drops", breakTest.length >= 4, breakTest.join(", "));

// --- V1 §4: organic path to a working crafting table (no inventory injection) ---
const tablePath = await page.evaluate(() => {
  const w = window.__WORLD;
  const state = window.__STATE;
  const inv = state.inventory;
  const TILE = 32;
  if (inv.count("wood") < 1) return { ok: false, why: "no wood from chopping" };
  const recipes = state.crafting.recipesFor("hand");
  const planks = recipes.find((r) => r.id === "planks");
  const table = recipes.find((r) => r.id === "crafting_table");
  if (!planks || !table) return { ok: false, why: "recipes missing" };
  if (!state.crafting.craft(planks)) return { ok: false, why: "plank craft failed" };
  if (!state.crafting.craft(table)) return { ok: false, why: "table craft failed" };
  // select the crafting_table stack in the hotbar
  const slotIdx = inv.slots.findIndex((s) => s?.itemId === "crafting_table");
  if (slotIdx < 0 || slotIdx > 8) return { ok: false, why: "table not in hotbar" };
  inv.selectHotbar(slotIdx);
  // find a clear tile next to the player, face it, place
  const pt = w.player.tile();
  const dirs = [["down", 0, 1], ["up", 0, -1], ["left", -1, 0], ["right", 1, 0]];
  for (const [facing, dx, dy] of dirs) {
    const gx = pt.gx + dx;
    const gy = pt.gy + dy;
    if (w.chunks.isPassable(gx, gy) && !w.chunks.objectAt(gx, gy)) {
      w.player.facing = facing;
      if (!w.interaction.tryPlace()) return { ok: false, why: "tryPlace failed" };
      if (w.chunks.objectAt(gx, gy) !== "crafting_table") return { ok: false, why: "not placed" };
      // interact with the placed table -> should open the crafting panel
      w.pressAction();
      const modal = w.game.registry.get("modalOpen") === true;
      return { ok: modal, why: modal ? "table placed + panel opened" : "panel did not open" };
    }
  }
  return { ok: false, why: "no clear adjacent tile" };
});
check("V1 §4 chop→craft→place→open crafting table (organic)", tablePath.ok, tablePath.why);
await page.keyboard.press("Escape");
await page.waitForTimeout(300);

// --- M3: place 3 types ---
const placeTest = await page.evaluate(() => {
  const w = window.__WORLD;
  const inv = window.__STATE.inventory;
  const TILE = 32;
  inv.slots[0] = { itemId: "torch", qty: 5 };
  inv.slots[1] = { itemId: "fence", qty: 5 };
  inv.slots[2] = { itemId: "wood_wall", qty: 5 };
  const pgx = Math.floor(w.player.x / TILE);
  const pgy = Math.floor(w.player.y / TILE);
  const spots = [];
  for (let r = 1; r < 30 && spots.length < 3; r++) {
    for (let gy = pgy - r; gy <= pgy + r && spots.length < 3; gy++) {
      for (let gx = pgx - r; gx <= pgx + r && spots.length < 3; gx++) {
        if ((gx !== pgx || gy !== pgy) && w.chunks.isPassable(gx, gy) && !w.chunks.objectAt(gx, gy)) {
          spots.push({ gx, gy });
        }
      }
    }
  }
  const ids = ["torch", "fence", "wood_wall"];
  const placed = [];
  spots.forEach((s, i) => {
    if (w.chunks.placeObject(s.gx, s.gy, ids[i])) placed.push({ ...s, id: ids[i] });
  });
  return { placed, ok: placed.length === 3 };
});
check("M3 place 3 block types", placeTest.ok);

// --- M3: persistence across unload/reload ---
const persistTest = await page.evaluate((spots) => {
  const w = window.__WORLD;
  const home = { x: w.player.x, y: w.player.y };
  w.player.setPosition(home.x + 5000, home.y);
  w.chunks.update(w.player.x, w.player.y);
  w.player.setPosition(home.x, home.y);
  w.chunks.update(w.player.x, w.player.y);
  return spots.every((s) => w.chunks.objectAt(s.gx, s.gy) === s.id);
}, placeTest.placed);
check("M3 edits persist across chunk unload/reload", persistTest);

// --- M5: craft every recipe ---
const craftTest = await page.evaluate(() => {
  const state = window.__STATE;
  const inv = state.inventory;
  const recipes = state.crafting.recipesFor("crafting_table");
  const failed = [];
  for (const r of recipes) {
    for (const i of r.inputs) inv.add(i.itemId, i.qty);
    const before = inv.count(r.output.itemId);
    if (!state.crafting.craft(r)) failed.push(r.id);
    else if (inv.count(r.output.itemId) < before + r.output.qty) failed.push(r.id + "(qty)");
  }
  return { total: recipes.length, failed };
});
check(`M5 craft all ${craftTest.total} recipes`, craftTest.failed.length === 0, craftTest.failed.join(","));

// --- M6: village + dialogue ---
const villagePos = await page.evaluate(() => {
  const w = window.__WORLD;
  for (let cy = -40; cy < 40; cy++) {
    for (let cx = -40; cx < 40; cx++) {
      const d = w.chunks.getChunkData(cx, cy);
      if (d.npcSpawns.length > 0) {
        const s = d.npcSpawns[0];
        return { cx, cy, lx: s.lx, ly: s.ly };
      }
    }
  }
  return null;
});
check("M6 village generated within search radius", !!villagePos, villagePos ? `chunk ${villagePos.cx},${villagePos.cy}` : "none");

// --- V1 §6: a village must exist near spawn (spawn is placed at one) ---
const nearSpawn = await page.evaluate(() => {
  const w = window.__WORLD;
  const pcx = Math.floor(w.player.x / 512);
  const pcy = Math.floor(w.player.y / 512);
  for (let r = 0; r <= 10; r++) {
    for (let cy = pcy - r; cy <= pcy + r; cy++) {
      for (let cx = pcx - r; cx <= pcx + r; cx++) {
        if (w.chunks.getChunkData(cx, cy).npcSpawns.length > 0) return r;
      }
    }
  }
  return -1;
});
check("V1 §6 village within 10 chunks of spawn", nearSpawn >= 0, `distance ${nearSpawn} chunks`);

// --- V1 §7: minimap compass has a village to point at ---
const compass = await page.evaluate(() => {
  const view = window.__WORLD.game.registry.get("worldView");
  return !!view && view.nearestVillage() !== null;
});
check("V1 §7 worldView provider + nearest village for compass", compass);

if (villagePos) {
  await page.evaluate((v) => {
    const w = window.__WORLD;
    w.player.setPosition(v.cx * 512 + v.lx * 32 + 16, v.cy * 512 + (v.ly + 1) * 32 + 16);
  }, villagePos);
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${OUT}/10-village.png` });

  const talked = await page.evaluate(() => {
    const w = window.__WORLD;
    let target = null;
    for (const npcs of w.npcsByChunk.values()) for (const n of npcs) target = target ?? n;
    if (!target) return { ok: false, why: "no npc spawned" };
    w.player.setPosition(target.x, target.y + 30);
    w.player.facing = "up";
    return { ok: true, name: target.name };
  });
  await page.waitForTimeout(200);
  await page.keyboard.press("f");
  await page.waitForTimeout(400);
  const dialogueOpen = await page.evaluate(() => window.__WORLD.game.registry.get("modalOpen") === true);
  await page.screenshot({ path: `${OUT}/11-dialogue.png` });
  // advance through exactly the number of remaining lines
  const lineCount = await page.evaluate(() => {
    let n = null;
    for (const npcs of window.__WORLD.npcsByChunk.values()) for (const x of npcs) n = n ?? x;
    return n ? n.lines.length : 3;
  });
  for (let i = 0; i < lineCount; i++) {
    await page.keyboard.press(" ");
    await page.waitForTimeout(250);
  }
  const dialogueClosed = await page.evaluate(() => window.__WORLD.game.registry.get("modalOpen") !== true);
  // make sure nothing modal lingers before the interior test (NOT via Escape —
  // with nothing open, Esc opens the pause menu as of V3)
  await page.evaluate(() => window.__UI.closeAll());
  await page.waitForTimeout(300);
  check("M6 NPC dialogue opens and completes", talked.ok && dialogueOpen && dialogueClosed, talked.name ?? talked.why);

  // --- M7: interior ---
  const door = await page.evaluate((v) => {
    const w = window.__WORLD;
    const d = w.chunks.getChunkData(v.cx, v.cy);
    const doorIds = ["house_door", "hut_door", "temple_door"];
    for (const [k, id] of d.objects) {
      if (doorIds.includes(id)) {
        const [lx, ly] = k.split(",").map(Number);
        return { gx: v.cx * 16 + lx, gy: v.cy * 16 + ly };
      }
    }
    return null;
  }, villagePos);
  if (door) {
    await page.evaluate((d) => {
      window.__WORLD.player.setPosition(d.gx * 32 + 16, d.gy * 32 + 10);
    }, door);
    await page.waitForTimeout(1500);
    const inInterior = await page.evaluate(() => {
      const w = window.__WORLD;
      return w.scene.isSleeping("World") && w.scene.isActive("Interior");
    });
    await page.screenshot({ path: `${OUT}/12-interior.png` });
    await page.keyboard.down("s");
    await page.waitForTimeout(2500);
    await page.keyboard.up("s");
    await page.waitForTimeout(1000);
    const backOutside = await page.evaluate(() => window.__WORLD.scene.isActive("World"));
    await page.screenshot({ path: `${OUT}/13-back-outside.png` });
    check("M7 enter and exit interior", inInterior && backOutside, `in=${inInterior} out=${backOutside}`);
  } else {
    check("M7 door found in village", false);
  }
}

// --- M8: day/night ---
await page.evaluate(() => { window.__STATE.time.t = 0.75; });
await page.waitForTimeout(600);
await page.screenshot({ path: `${OUT}/14-night.png` });
const nightOk = await page.evaluate(() => window.__STATE.time.nightFactor() === 1);
check("M8 night tint + factor", nightOk);
await page.evaluate(() => { window.__STATE.time.t = 0.25; });

// --- V2 §2: zoom levels apply to the camera ---
const zoomLevels = await page.evaluate(() => {
  const w = window.__WORLD;
  const state = window.__STATE;
  const seen = new Set();
  for (let i = 0; i < 5; i++) state.cycleZoom(-1);
  seen.add(w.cameras.main.zoom);
  for (let i = 0; i < 5; i++) {
    state.cycleZoom(1);
    seen.add(w.cameras.main.zoom);
  }
  return [...seen];
});
check("V2 §2 >=3 distinct zoom levels apply to camera", zoomLevels.length >= 3, zoomLevels.join(", "));
await page.screenshot({ path: `${OUT}/15-zoom-max.png` });
// keyboard step down from max (4x -> 3x); this 3x value is also the persistence probe
await page.keyboard.press("[");
await page.waitForTimeout(200);
const zoomKey = await page.evaluate(() => ({ cam: window.__WORLD.cameras.main.zoom, idx: window.__STATE.zoomIndex }));
check("V2 §2 zoom keybind steps the camera", zoomKey.cam === 3, `cam=${zoomKey.cam}`);

// --- V2 §3 + V3: apply a custom appearance with per-direction paint ---
// (persistence is checked after the M9 reload)
const CUSTOM = {
  colors: { shirt: "#c75146", pants: "#4a4a5c", hair: "#2e2620", skin: "#8d5f3f" },
  overlay: { down: { "7,0": "#f0e2c8" }, left: { "2,6": "#c75146" } },
};
const samplePlayerPixels = () => page.evaluate(() => {
  const src = window.__WORLD.game.textures.get("player").getSourceImage();
  const cv = document.createElement("canvas");
  cv.width = src.width;
  cv.height = src.height;
  const ctx = cv.getContext("2d");
  ctx.drawImage(src, 0, 0);
  const px = (x, y) => [...ctx.getImageData(x, y, 1, 1).data.slice(0, 3)];
  return {
    // idle-down frame spans x 32..64 / y 0..32: shirt center, down paint "7,0"
    shirt: px(48, 20),
    downPaint: px(47, 1),
    // idle-left frame spans x 32..64 / y 32..64: left paint "2,6" at (36..38, 44..46)
    leftPaint: px(37, 45),
    // the down-facing paint pixel must NOT leak onto the left frame
    leftAtDownSpot: px(47, 33),
  };
});
await page.evaluate((a) => window.__WORLD.game.registry.get("applyAppearance")(a), CUSTOM);
const applied = await samplePlayerPixels();
const isRgb = (got, hex) =>
  got[0] === parseInt(hex.slice(1, 3), 16) && got[1] === parseInt(hex.slice(3, 5), 16) && got[2] === parseInt(hex.slice(5, 7), 16);
const paintOk = (s) =>
  isRgb(s.shirt, CUSTOM.colors.shirt) &&
  isRgb(s.downPaint, "#f0e2c8") &&
  isRgb(s.leftPaint, "#c75146") &&
  !isRgb(s.leftAtDownSpot, "#f0e2c8");
check(
  "V2 §3/V3 custom appearance repaints player texture (colors + per-facing paint)",
  paintOk(applied),
  JSON.stringify(applied),
);

// --- M9: save + reload ---
const beforeSave = await page.evaluate(() => {
  const w = window.__WORLD;
  const state = window.__STATE;
  state.persist(w.player.x, w.player.y);
  return { x: Math.round(w.player.x), y: Math.round(w.player.y), plank: state.inventory.count("plank") };
});
await page.reload({ waitUntil: "networkidle" });
await page.waitForTimeout(2000);
await page.keyboard.press("Enter");
await page.waitForTimeout(2000);
const afterSave = await page.evaluate(() => {
  const w = window.__WORLD;
  const state = window.__STATE;
  return { x: Math.round(w.player.x), y: Math.round(w.player.y), plank: state.inventory.count("plank") };
});
check(
  "M9 reload restores position + inventory",
  Math.abs(beforeSave.x - afterSave.x) <= 40 && Math.abs(beforeSave.y - afterSave.y) <= 40 && beforeSave.plank === afterSave.plank,
  `before=${JSON.stringify(beforeSave)} after=${JSON.stringify(afterSave)}`,
);

// --- V2 §2: zoom persisted across the reload (was stepped to 3x above) ---
const zoomPersist = await page.evaluate(() => ({
  idx: window.__STATE.zoomIndex,
  cam: window.__WORLD.cameras.main.zoom,
}));
check("V2 §2 zoom persists across reload", zoomPersist.cam === 3, `cam=${zoomPersist.cam} idx=${zoomPersist.idx}`);

// --- V2 §3: appearance persisted + reapplied at boot ---
const persistedLook = await samplePlayerPixels();
check("V2 §3 custom appearance persists across reload", paintOk(persistedLook), JSON.stringify(persistedLook));

// --- V2 §5: walk frames show a real stride (legs differ) + body bob ---
const stride = await page.evaluate(() => {
  const src = window.__WORLD.game.textures.get("player").getSourceImage();
  const cv = document.createElement("canvas");
  cv.width = src.width;
  cv.height = src.height;
  const ctx = cv.getContext("2d");
  ctx.drawImage(src, 0, 0);
  const region = (frame, y, h) => ctx.getImageData(frame * 32, y, 32, h).data;
  const diff = (a, b) => {
    let n = 0;
    for (let i = 0; i < a.length; i += 4) {
      if (a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2] || a[i + 3] !== b[i + 3]) n++;
    }
    return n;
  };
  return {
    legsWalkVsIdle: diff(region(0, 26, 6), region(1, 26, 6)),
    legsWalkVsWalk: diff(region(0, 26, 6), region(2, 26, 6)),
    bodyBob: diff(region(0, 2, 22), region(1, 2, 22)),
  };
});
check(
  "V2 §5 walk cycle: legs alternate between frames + body bob",
  stride.legsWalkVsIdle >= 16 && stride.legsWalkVsWalk >= 16 && stride.bodyBob >= 16,
  JSON.stringify(stride),
);

// --- V2 §6: swimming — enter water, half-submerged crop, exit restores ---
const swim = await page.evaluate(() => {
  const w = window.__WORLD;
  const TILE = 32;
  const home = { x: w.player.x, y: w.player.y };
  const pt = w.player.tile();
  let shore = null;
  for (let r = 1; r < 200 && !shore; r++) {
    for (let gy = pt.gy - r; gy <= pt.gy + r && !shore; gy++) {
      for (let gx = pt.gx - r; gx <= pt.gx + r && !shore; gx++) {
        if (
          w.chunks.isSwimmable(gx, gy) &&
          w.chunks.isSwimmable(gx + 1, gy) &&
          w.chunks.isPassable(gx - 1, gy)
        ) {
          shore = { gx, gy };
        }
      }
    }
  }
  if (!shore) return { ok: false, why: "no shoreline within 200 tiles" };
  // water stays blocked for placement even though the player can swim
  const placeBlocked = !w.chunks.placeObject(shore.gx, shore.gy, "torch");
  w.player.setPosition((shore.gx - 1) * TILE + 16, shore.gy * TILE + 6);
  w.chunks.update(w.player.x, w.player.y);
  let entered = false;
  for (let i = 0; i < 150 && !entered; i++) {
    w.player.update(0.03, 1, 0);
    if (w.player.swimming) entered = true;
  }
  const cropped = w.player.sprite.isCropped === true;
  let exited = false;
  for (let i = 0; i < 250 && !exited; i++) {
    w.player.update(0.03, -1, 0);
    if (!w.player.swimming) exited = true;
  }
  const restored = w.player.sprite.isCropped === false;
  w.player.setPosition(home.x, home.y);
  w.chunks.update(home.x, home.y);
  return {
    ok: entered && cropped && exited && restored && placeBlocked,
    why: `entered=${entered} cropped=${cropped} exited=${exited} restored=${restored} placeBlocked=${placeBlocked}`,
  };
});
check("V2 §6 swim: enter water, half-submerged, exit restores, no placing on water", swim.ok, swim.why);

// --- V2 §1: recipe book — R opens it, flags correctness, crafting parity ---
await page.keyboard.press("r");
await page.waitForTimeout(300);
const bookOpen = await page.evaluate(
  () => window.__WORLD.game.registry.get("modalOpen") === true && window.__UI.recipeBook.visible === true,
);
await page.screenshot({ path: `${OUT}/16-recipe-book.png` });
const book = await page.evaluate(() => {
  const ui = window.__UI;
  const inv = window.__STATE.inventory;
  const get = (id) => ui.recipeBook.entries().find((e) => e.id === id);
  const woodCount = inv.count("wood");
  if (woodCount > 0) inv.remove("wood", woodCount);
  const missingEntry = get("planks");
  const flaggedMissing =
    !!missingEntry && !missingEntry.haveInputs && missingEntry.missing.length === 1 && missingEntry.missing[0].have === 0;
  inv.add("wood", 1);
  const craftableEntry = get("planks");
  const flaggedCraftable = !!craftableEntry && craftableEntry.haveInputs && craftableEntry.stationOk;
  const before = inv.count("plank");
  const crafted = ui.recipeBook.craftEntry("planks");
  const gained = inv.count("plank") === before + 4;
  // a table recipe must refuse to craft from the book when no table is nearby
  inv.add("stone", 3);
  inv.add("stick", 2);
  const tableEntry = get("stone_pickaxe");
  const refusedWithoutTable = tableEntry.stationOk ? true : ui.recipeBook.craftEntry("stone_pickaxe") === false;
  return {
    total: ui.recipeBook.entries().length,
    flaggedMissing,
    flaggedCraftable,
    crafted,
    gained,
    refusedWithoutTable,
  };
});
check(
  `V2 §1 recipe book lists all ${book.total} recipes with correct have/missing flags`,
  bookOpen && book.total >= 10 && book.flaggedMissing && book.flaggedCraftable,
  JSON.stringify(book),
);
check("V2 §1 crafting from the book matches CraftingSystem", book.crafted && book.gained && book.refusedWithoutTable);
await page.keyboard.press("Escape");
await page.waitForTimeout(300);

// --- V2 §4: depth cues — shadow textures + object/character shadows exist ---
const depth = await page.evaluate(() => {
  const w = window.__WORLD;
  const texOk =
    w.game.textures.exists("shadow") && w.game.textures.exists("water_edge_h") && w.game.textures.exists("water_edge_v");
  let objShadows = 0;
  for (const chunk of w.chunks.loaded.values()) {
    for (const id of chunk.data.objects.values()) if (w.chunks.castsShadow(id)) objShadows++;
  }
  return { texOk, objShadows, playerShadow: w.player.shadow?.visible === true };
});
check(
  "V2 §4 depth: shadow textures + object and player shadows present",
  depth.texOk && depth.objShadows > 0 && depth.playerShadow,
  `shadow-casting objects in loaded chunks: ${depth.objShadows}`,
);

// --- V3: controls key-hint overlay shown by default in the HUD ---
const hintShown = await page.evaluate(() => window.__UI.controlsHint.visible === true);
check("V3 controls key-hint overlay visible in HUD", hintShown);

// --- V3: Esc opens the pause menu; settings toggles work ---
await page.keyboard.press("Escape");
await page.waitForTimeout(300);
const pauseOpen = await page.evaluate(
  () => window.__UI.pauseMenu.visible === true && window.__WORLD.game.registry.get("modalOpen") === true,
);
await page.screenshot({ path: `${OUT}/17-pause-menu.png` });
const settingsTest = await page.evaluate(async () => {
  const ui = window.__UI;
  const state = window.__STATE;
  // FPS counter toggle
  state.updateSetting("showFps", true);
  await new Promise((r) => setTimeout(r, 600));
  const fpsOn = ui.fpsText.visible === true && /FPS/.test(ui.fpsText.text);
  state.updateSetting("showFps", false);
  // controls overlay toggle (hidden while the pause modal is up regardless)
  state.updateSetting("showControls", false);
  const controlsSettingOff = state.settings.showControls === false;
  state.updateSetting("showControls", true);
  // sound toggle persists to its own storage key
  state.updateSetting("sfxOn", false);
  const stored = JSON.parse(localStorage.getItem("tilelands-settings-v1") ?? "{}");
  state.updateSetting("sfxOn", true);
  return { fpsOn, controlsSettingOff, sfxStored: stored.sfxOn === false };
});
check(
  "V3 pause menu opens on Esc; FPS/controls/sound settings toggle + persist",
  pauseOpen && settingsTest.fpsOn && settingsTest.controlsSettingOff && settingsTest.sfxStored,
  JSON.stringify(settingsTest),
);
await page.keyboard.press("Escape"); // resume
await page.waitForTimeout(300);
const resumed = await page.evaluate(() => window.__WORLD.game.registry.get("modalOpen") !== true);
check("V3 Esc closes the pause menu (resume)", resumed);

// --- V3: Exit to Home -> title screen -> Play re-enters the world ---
await page.evaluate(() => window.__UI.exitToHome());
await page.waitForTimeout(1200);
const atHome = await page.evaluate(() => {
  const game = window.__WORLD.game;
  return {
    title: game.scene.isActive("Title"),
    world: game.scene.isActive("World"),
    ui: game.scene.isActive("UI"),
  };
});
await page.screenshot({ path: `${OUT}/18-home.png` });
check("V3 Exit to Home returns to the title screen", atHome.title && !atHome.world && !atHome.ui, JSON.stringify(atHome));
await page.keyboard.press("Enter");
await page.waitForTimeout(2000);
const backInGame = await page.evaluate(() => {
  const game = window.__WORLD.game;
  return game.scene.isActive("World") && game.scene.isActive("UI") && !!window.__WORLD.player;
});
check("V3 Play from home re-enters the world", backInGame);

// --- perf (let the page settle after the reload first; measure at the default zoom) ---
await page.evaluate(() => {
  const state = window.__STATE;
  while (state.zoomIndex > 1) state.cycleZoom(-1);
  while (state.zoomIndex < 1) state.cycleZoom(1);
});
await page.waitForTimeout(3000);
const fps = await page.evaluate(async () => {
  const frames = [];
  let last = performance.now();
  await new Promise((resolve) => {
    let n = 0;
    const loop = () => {
      const now = performance.now();
      frames.push(now - last);
      last = now;
      if (++n < 120) requestAnimationFrame(loop);
      else resolve();
    };
    requestAnimationFrame(loop);
  });
  const avg = frames.reduce((a, b) => a + b, 0) / frames.length;
  return Math.round(1000 / avg);
});
check("Perf: >=45 FPS", fps >= 45, `${fps} fps`);

console.log("\n=== RESULTS ===");
for (const r of results) console.log(r);
console.log("\nCONSOLE ERRORS:", errors.length ? JSON.stringify(errors, null, 2) : "none");
await browser.close();
process.exit(results.some((r) => r.startsWith("FAIL")) || errors.length > 0 ? 1 : 0);
