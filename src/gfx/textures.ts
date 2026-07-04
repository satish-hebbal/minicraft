/**
 * Procedural pixel-art generation (PRD §9). Every texture in the game is
 * drawn here at boot onto canvas textures — zero external assets.
 * Tiles are 32x32 with chunky 4px "pixels"; characters use 2px pixels.
 */

import Phaser from "phaser";
import { TILE_SIZE } from "../config/constants";
import { PAL } from "../config/palette";
import { mulberry32 } from "../core/rng";

type Ctx = CanvasRenderingContext2D;

function makeTexture(
  scene: Phaser.Scene,
  key: string,
  w: number,
  h: number,
  draw: (ctx: Ctx) => void,
): void {
  const tex = scene.textures.createCanvas(key, w, h);
  if (!tex) throw new Error(`Failed to create canvas texture ${key}`);
  const ctx = tex.getContext();
  ctx.imageSmoothingEnabled = false;
  draw(ctx);
  tex.refresh();
}

/** Chunky pixel: draws at grid coords with the given unit size. */
function px(ctx: Ctx, gx: number, gy: number, color: string, u = 4, w = 1, h = 1): void {
  ctx.fillStyle = color;
  ctx.fillRect(gx * u, gy * u, w * u, h * u);
}

function fill(ctx: Ctx, color: string, w = TILE_SIZE, h = TILE_SIZE): void {
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, w, h);
}

/** Deterministic speckles over an 8x8 chunky grid. */
function speckle(ctx: Ctx, seed: number, count: number, colors: string[]): void {
  const rng = mulberry32(seed);
  for (let i = 0; i < count; i++) {
    const gx = Math.floor(rng() * 8);
    const gy = Math.floor(rng() * 8);
    const c = colors[Math.floor(rng() * colors.length)];
    if (c) px(ctx, gx, gy, c);
  }
}

// ---------------------------------------------------------------- ground

function drawGrass(ctx: Ctx, seed: number, base: string, light: string, dark: string): void {
  fill(ctx, base);
  speckle(ctx, seed, 7, [light, dark]);
}

function drawSand(ctx: Ctx): void {
  fill(ctx, PAL.sand);
  speckle(ctx, 41, 6, [PAL.sandDark]);
}

function drawDirt(ctx: Ctx): void {
  fill(ctx, PAL.dirt);
  speckle(ctx, 42, 7, [PAL.dirtDark]);
}

function drawStoneGround(ctx: Ctx): void {
  fill(ctx, PAL.stoneGround);
  speckle(ctx, 43, 7, [PAL.stone, PAL.stoneDark]);
}

function drawWater(ctx: Ctx, frame: number): void {
  fill(ctx, PAL.water);
  const rng = mulberry32(50 + frame);
  for (let i = 0; i < 5; i++) {
    const gx = Math.floor(rng() * 7);
    const gy = Math.floor(rng() * 8);
    px(ctx, gx, gy, frame === 0 ? PAL.waterLight : PAL.waterDark, 4, 2, 1);
  }
}

function drawFloorWood(ctx: Ctx): void {
  fill(ctx, PAL.floorWood);
  ctx.fillStyle = PAL.floorWoodDark;
  for (let row = 0; row < 4; row++) ctx.fillRect(0, row * 8 + 7, TILE_SIZE, 1);
  px(ctx, 3, 1, PAL.floorWoodDark);
  px(ctx, 6, 5, PAL.floorWoodDark);
}

// ---------------------------------------------------------------- objects

/**
 * Trees: 32x64 (2 tiles tall) with 3 deterministic silhouette variants and a dark
 * outline so canopies read clearly on any grass (V1 corrections §9).
 */
type Rect = [number, number, number, number]; // gx, gy, w, h in 4px units

const TREE_CANOPIES: Rect[][] = [
  // 0: classic round
  [
    [2, 0, 4, 1],
    [1, 1, 6, 7],
    [0, 3, 8, 4],
    [2, 8, 4, 3],
  ],
  // 1: tall slim conifer-ish
  [
    [3, 0, 2, 1],
    [2, 1, 4, 3],
    [1, 4, 6, 4],
    [0, 8, 8, 2],
    [1, 10, 6, 2],
  ],
  // 2: bushy wide double-lobe
  [
    [1, 1, 4, 4],
    [3, 0, 4, 3],
    [0, 3, 8, 5],
    [1, 8, 6, 3],
  ],
];

function drawTree(ctx: Ctx, variant: 0 | 1 | 2): void {
  // trunk first (canopy overlaps its top); collision tile is the bottom 32px
  if (variant === 1) {
    px(ctx, 3, 12, PAL.trunk, 4, 2, 4);
    px(ctx, 3, 15, PAL.trunkDark, 4, 1, 1);
  } else {
    px(ctx, 3, 11, PAL.trunk, 4, 2, 5);
    px(ctx, 3, 14, PAL.trunkDark, 4, 1, 1);
  }

  const canopy = TREE_CANOPIES[variant] ?? [];
  // outline pass: canopy silhouette shifted in 4 directions, clamped to texture
  for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]] as const) {
    for (const [gx, gy, w, h] of canopy) {
      const ox = Math.max(0, gx + dx);
      const oy = Math.max(0, gy + dy);
      px(ctx, ox, oy, PAL.leafOutline, 4, w, h);
    }
  }
  // leaf fill
  for (const [gx, gy, w, h] of canopy) px(ctx, gx, gy, PAL.leaf, 4, w, h);

  // shading + highlights per variant
  if (variant === 0) {
    px(ctx, 2, 1, PAL.leafLight, 4, 3, 1);
    px(ctx, 1, 2, PAL.leafLight, 4, 2, 2);
    px(ctx, 1, 6, PAL.leafDark, 4, 6, 1);
    px(ctx, 2, 7, PAL.leafDark, 4, 4, 1);
    px(ctx, 3, 9, PAL.leafDark, 4, 2, 1);
  } else if (variant === 1) {
    px(ctx, 2, 2, PAL.leafLight, 4, 2, 1);
    px(ctx, 1, 5, PAL.leafLight, 4, 2, 2);
    px(ctx, 1, 8, PAL.leafDark, 4, 6, 1);
    px(ctx, 2, 11, PAL.leafDark, 4, 4, 1);
  } else {
    px(ctx, 1, 2, PAL.leafLight, 4, 2, 2);
    px(ctx, 4, 1, PAL.leafLight, 4, 2, 1);
    px(ctx, 1, 7, PAL.leafDark, 4, 6, 1);
    px(ctx, 2, 9, PAL.leafDark, 4, 4, 1);
  }
}

function drawRock(ctx: Ctx): void {
  px(ctx, 2, 3, PAL.stone, 4, 4, 3);
  px(ctx, 1, 4, PAL.stone, 4, 6, 2);
  px(ctx, 2, 3, PAL.stoneLight, 4, 2, 1);
  px(ctx, 2, 5, PAL.stoneDark, 4, 5, 1);
}

function drawBoulder(ctx: Ctx): void {
  px(ctx, 1, 2, PAL.stone, 4, 6, 4);
  px(ctx, 0, 3, PAL.stone, 4, 8, 3);
  px(ctx, 1, 2, PAL.stoneLight, 4, 3, 1);
  px(ctx, 0, 5, PAL.stoneDark, 4, 8, 1);
  px(ctx, 5, 3, PAL.stoneDark, 4, 1, 1);
}

function drawOre(ctx: Ctx, fleck: string): void {
  drawRock(ctx);
  px(ctx, 3, 4, fleck);
  px(ctx, 5, 5, fleck);
  px(ctx, 2, 5, fleck);
}

function drawTallGrass(ctx: Ctx): void {
  px(ctx, 2, 4, PAL.forest, 4, 1, 4);
  px(ctx, 4, 3, PAL.grassDark, 4, 1, 5);
  px(ctx, 6, 4, PAL.forest, 4, 1, 4);
  px(ctx, 3, 5, PAL.leafLight, 4, 1, 3);
  px(ctx, 5, 5, PAL.leaf, 4, 1, 3);
}

function drawFlower(ctx: Ctx, bloom: string): void {
  px(ctx, 3, 5, PAL.forest, 4, 1, 3); // stem
  px(ctx, 2, 3, bloom, 4, 3, 2);
  px(ctx, 3, 2, bloom, 4, 1, 1);
  px(ctx, 3, 3, PAL.flameLight, 4, 1, 1); // center
}

function drawMushroom(ctx: Ctx): void {
  px(ctx, 3, 5, PAL.mushroomStem, 4, 2, 3);
  px(ctx, 2, 3, PAL.mushroom, 4, 4, 2);
  px(ctx, 3, 2, PAL.mushroom, 4, 2, 1);
  px(ctx, 3, 3, PAL.mushroomStem, 4, 1, 1);
}

function drawFence(ctx: Ctx): void {
  px(ctx, 1, 2, PAL.wood, 4, 1, 6);
  px(ctx, 6, 2, PAL.wood, 4, 1, 6);
  px(ctx, 0, 3, PAL.woodDark, 4, 8, 1);
  px(ctx, 0, 5, PAL.woodDark, 4, 8, 1);
  px(ctx, 1, 2, PAL.plank, 4, 1, 1);
  px(ctx, 6, 2, PAL.plank, 4, 1, 1);
}

function drawTorch(ctx: Ctx): void {
  px(ctx, 3, 4, PAL.trunk, 4, 2, 4); // stick
  px(ctx, 3, 3, PAL.torch, 4, 2, 1); // ember base
  px(ctx, 3, 1, PAL.flame, 4, 2, 2); // flame
  px(ctx, 3, 1, PAL.flameLight, 4, 1, 1);
}

function drawCraftingTable(ctx: Ctx): void {
  px(ctx, 1, 2, PAL.plank, 4, 6, 4);
  // lit from the upper-left: light top edge, dark bottom edge (V2 §4)
  px(ctx, 1, 2, PAL.wallHouse, 4, 6, 1);
  px(ctx, 1, 5, PAL.plankDark, 4, 6, 1);
  px(ctx, 1, 6, PAL.woodDark, 4, 1, 2);
  px(ctx, 6, 6, PAL.woodDark, 4, 1, 2);
  // grid marking
  px(ctx, 3, 3, PAL.woodDark, 4, 1, 2);
  px(ctx, 2, 4, PAL.woodDark, 4, 3, 1);
  px(ctx, 5, 3, PAL.trunkDark, 4, 1, 1); // little tool
}

function drawWoodWall(ctx: Ctx): void {
  fill(ctx, PAL.plank);
  ctx.fillStyle = PAL.plankDark;
  for (let row = 0; row < 4; row++) ctx.fillRect(0, row * 8, TILE_SIZE, 2);
  px(ctx, 2, 3, PAL.plankDark);
  px(ctx, 5, 5, PAL.plankDark);
  // upper-left light: bright left edge, dark bottom+right edges (V2 §4)
  ctx.fillStyle = PAL.wallHouse;
  ctx.fillRect(0, 0, 2, TILE_SIZE);
  ctx.fillStyle = PAL.woodDark;
  ctx.fillRect(0, TILE_SIZE - 2, TILE_SIZE, 2);
  ctx.fillRect(TILE_SIZE - 2, 0, 2, TILE_SIZE);
}

function drawStoneWall(ctx: Ctx): void {
  fill(ctx, PAL.stone);
  ctx.fillStyle = PAL.stoneDark;
  ctx.fillRect(0, 10, TILE_SIZE, 2);
  ctx.fillRect(0, 22, TILE_SIZE, 2);
  ctx.fillRect(14, 0, 2, 10);
  ctx.fillRect(6, 12, 2, 10);
  ctx.fillRect(22, 12, 2, 10);
  ctx.fillRect(14, 24, 2, 8);
  px(ctx, 1, 1, PAL.stoneLight, 4, 2, 1);
  // upper-left light: bright top-left edges, dark bottom+right edges (V2 §4)
  ctx.fillStyle = PAL.stoneLight;
  ctx.fillRect(0, 0, TILE_SIZE, 1);
  ctx.fillRect(0, 0, 1, TILE_SIZE);
  ctx.fillStyle = PAL.stoneDark;
  ctx.fillRect(0, TILE_SIZE - 2, TILE_SIZE, 2);
  ctx.fillRect(TILE_SIZE - 2, 0, 2, TILE_SIZE);
}

function drawHouseWall(ctx: Ctx): void {
  fill(ctx, PAL.wallHouse);
  ctx.fillStyle = PAL.wallHouseDark;
  ctx.fillRect(0, 0, TILE_SIZE, 2);
  ctx.fillRect(0, 30, TILE_SIZE, 2);
  ctx.fillRect(0, 0, 2, TILE_SIZE);
  ctx.fillRect(30, 0, 2, TILE_SIZE);
  // timber cross
  px(ctx, 3, 2, PAL.trunk, 4, 2, 4);
}

function drawHouseRoof(ctx: Ctx, top: boolean): void {
  fill(ctx, top ? PAL.roofLight : PAL.roof);
  ctx.fillStyle = PAL.roofDark;
  for (let row = 0; row < 4; row++) ctx.fillRect(0, row * 8 + 6, TILE_SIZE, 2);
  if (top) {
    ctx.fillStyle = PAL.roofDark;
    ctx.fillRect(0, 0, TILE_SIZE, 3);
  }
}

function drawHouseDoor(ctx: Ctx): void {
  fill(ctx, PAL.wallHouse);
  px(ctx, 2, 1, PAL.door, 4, 4, 7);
  px(ctx, 2, 1, PAL.trunkDark, 4, 4, 1);
  px(ctx, 5, 4, PAL.flameLight, 4, 1, 1); // handle
}

function drawWallInterior(ctx: Ctx): void {
  fill(ctx, PAL.wallInterior);
  ctx.fillStyle = PAL.trunkDark;
  ctx.fillRect(0, 26, TILE_SIZE, 6);
  px(ctx, 2, 1, PAL.woodDark, 4, 1, 5);
  px(ctx, 5, 1, PAL.woodDark, 4, 1, 5);
}

function drawBed(ctx: Ctx): void {
  px(ctx, 1, 1, PAL.trunkDark, 4, 6, 6); // frame
  px(ctx, 1, 2, PAL.flowerRed, 4, 6, 4); // blanket
  px(ctx, 1, 1, PAL.uiText, 4, 6, 1); // pillow
}

function drawTableFurniture(ctx: Ctx): void {
  px(ctx, 1, 3, PAL.plank, 4, 6, 3);
  px(ctx, 1, 6, PAL.woodDark, 4, 1, 2);
  px(ctx, 6, 6, PAL.woodDark, 4, 1, 2);
  px(ctx, 3, 2, PAL.flameLight, 4, 1, 1); // candle
}

function drawRug(ctx: Ctx): void {
  px(ctx, 0, 1, PAL.flowerRed, 4, 8, 6);
  px(ctx, 1, 2, PAL.roofLight, 4, 6, 4);
  px(ctx, 2, 3, PAL.flowerRed, 4, 4, 2);
}

// ------------------------------------------------- south-indian theme assets

/**
 * Coconut palm: 32x64 (2 tiles tall), like trees. A slender leaning trunk with
 * a crown of arching drooping fronds and a couple of coconuts. Collision is the
 * bottom 32px (the trunk base). Grid is 8 wide x 16 tall in 4px units.
 */
// A drooping palm fan: a triangle widening downward with tips curling down the
// sides — the classic coconut silhouette. gx 0-7 x gy 0-6 in 4px units.
const PALM_FRONDS: Rect[] = [
  [4, 0, 1, 1],
  [3, 1, 2, 1],
  [2, 2, 4, 1],
  [1, 3, 6, 1],
  [0, 4, 8, 1], // widest: the long horizontal fronds
  [0, 5, 2, 1], [6, 5, 2, 1], // drooping tips at the far sides
  [0, 6, 1, 1], [7, 6, 1, 1], // outer fronds curling right down
  [2, 5, 1, 1], [5, 5, 1, 1], // inner drooping fronds framing the trunk
];

function drawCoconutTree(ctx: Ctx): void {
  // trunk: a slender leaning arc from a wide base up under the crown centre
  const trunk: Rect[] = [
    [3, 15, 2, 1], [3, 14, 2, 1], [3, 13, 1, 1],
    [4, 12, 1, 1], [4, 11, 1, 1], [4, 10, 1, 1],
    [4, 9, 1, 1], [4, 8, 1, 1], [4, 7, 1, 1], [4, 6, 1, 1],
  ];
  for (const [gx, gy, w, h] of trunk) px(ctx, gx, gy, PAL.palmTrunk, 4, w, h);
  // trunk rings / shading
  px(ctx, 3, 14, PAL.palmTrunkDark);
  px(ctx, 4, 11, PAL.palmTrunkDark);
  px(ctx, 4, 8, PAL.palmTrunkDark);

  // fronds: dark outline pass so the crown reads on any ground, then fill
  for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]] as const) {
    for (const [gx, gy, w, h] of PALM_FRONDS) {
      px(ctx, Math.max(0, gx + dx), Math.max(0, gy + dy), PAL.leafOutline, 4, w, h);
    }
  }
  for (const [gx, gy, w, h] of PALM_FRONDS) px(ctx, gx, gy, PAL.palmFrond, 4, w, h);

  // sunlit highlights up the left of the fan, shade on the drooping tips
  px(ctx, 3, 1, PAL.palmFrondLight);
  px(ctx, 2, 2, PAL.palmFrondLight);
  px(ctx, 1, 3, PAL.palmFrondLight);
  px(ctx, 0, 5, PAL.palmFrondDark);
  px(ctx, 7, 5, PAL.palmFrondDark);
  px(ctx, 1, 6, PAL.palmFrondDark);
  px(ctx, 6, 6, PAL.palmFrondDark);

  // coconuts clustered where the fronds meet the trunk (drawn on top, visible)
  px(ctx, 3, 6, PAL.coconut);
  px(ctx, 4, 6, PAL.coconut);
}

// ---- thatch hut (mud walls + golden thatched roof) ----

function drawHutWall(ctx: Ctx): void {
  fill(ctx, PAL.mudWall);
  // upper-left light, lower-right shade for a rounded plaster read (V2 §4 style)
  ctx.fillStyle = PAL.mudWallLight;
  ctx.fillRect(0, 0, TILE_SIZE, 2);
  ctx.fillRect(0, 0, 2, TILE_SIZE);
  ctx.fillStyle = PAL.mudWallDark;
  ctx.fillRect(0, TILE_SIZE - 3, TILE_SIZE, 3);
  ctx.fillRect(TILE_SIZE - 2, 0, 2, TILE_SIZE);
  // a couple of trodden mud speckles
  px(ctx, 3, 4, PAL.mudWallDark);
  px(ctx, 5, 2, PAL.mudWallDark);
}

function drawHutThatch(ctx: Ctx, top: boolean): void {
  fill(ctx, top ? PAL.thatchLight : PAL.thatch);
  // diagonal straw strokes
  ctx.fillStyle = PAL.thatchDark;
  for (let i = -2; i < 8; i++) {
    const x = i * 4;
    ctx.fillRect(x + 2, 0, 1, TILE_SIZE);
  }
  ctx.fillStyle = PAL.thatchLight;
  px(ctx, 1, 1, PAL.thatchLight);
  px(ctx, 4, 3, PAL.thatchLight);
  if (top) {
    // ridge cap along the top
    ctx.fillStyle = PAL.thatchDark;
    ctx.fillRect(0, 0, TILE_SIZE, 3);
    ctx.fillStyle = PAL.thatch;
    ctx.fillRect(0, 3, TILE_SIZE, 2);
  } else {
    // overhanging eave shadow along the bottom
    ctx.fillStyle = PAL.thatchDark;
    ctx.fillRect(0, TILE_SIZE - 3, TILE_SIZE, 3);
  }
}

function drawHutDoor(ctx: Ctx): void {
  fill(ctx, PAL.mudWall);
  // dark timber doorway with a rounded top
  px(ctx, 2, 2, PAL.door, 4, 4, 6);
  px(ctx, 3, 1, PAL.door, 4, 2, 1);
  px(ctx, 2, 2, PAL.trunkDark, 4, 4, 1);
  px(ctx, 3, 4, PAL.flameLight); // handle glint
  // mud-plaster light edge
  ctx.fillStyle = PAL.mudWallLight;
  ctx.fillRect(0, 0, 2, TILE_SIZE);
}

// ---- temple gopuram (stepped, painted sandstone tower) ----

function drawTempleWall(ctx: Ctx): void {
  fill(ctx, PAL.templeStone);
  // stacked block courses
  ctx.fillStyle = PAL.templeStoneDark;
  for (let row = 0; row < 4; row++) ctx.fillRect(0, row * 8 + 7, TILE_SIZE, 1);
  ctx.fillRect(14, 0, 1, TILE_SIZE);
  // upper-left light, lower-right shade
  ctx.fillStyle = PAL.templeStoneLight;
  ctx.fillRect(0, 0, 2, TILE_SIZE);
  ctx.fillStyle = PAL.templeShade;
  ctx.fillRect(TILE_SIZE - 2, 0, 2, TILE_SIZE);
  ctx.fillRect(0, TILE_SIZE - 2, TILE_SIZE, 2);
}

function drawTempleDoor(ctx: Ctx): void {
  fill(ctx, PAL.templeStone);
  // tall arched sanctum doorway
  px(ctx, 2, 1, PAL.templeShade, 4, 4, 7);
  px(ctx, 2, 1, PAL.trunkDark, 4, 4, 1);
  px(ctx, 3, 2, PAL.door, 4, 2, 6);
  px(ctx, 3, 3, PAL.templeGold); // lamp
  // gold lintel above the door
  ctx.fillStyle = PAL.templeGold;
  ctx.fillRect(4, 2, TILE_SIZE - 8, 2);
  ctx.fillStyle = PAL.templeStoneLight;
  ctx.fillRect(0, 0, 2, TILE_SIZE);
}

/** A gopuram tier: painted band of sandstone with terracotta + gold sculpting. */
function drawTempleTier(ctx: Ctx, tier: number): void {
  fill(ctx, PAL.templeStone);
  // horizontal painted cornice bands
  ctx.fillStyle = PAL.templeRed;
  ctx.fillRect(0, 4, TILE_SIZE, 4);
  ctx.fillStyle = PAL.templeGold;
  ctx.fillRect(0, 2, TILE_SIZE, 2);
  ctx.fillRect(0, 20, TILE_SIZE, 2);
  // little sculpted niches (deities) along the band
  ctx.fillStyle = PAL.templeShade;
  for (let i = 0; i < 4; i++) ctx.fillRect(i * 8 + 3, 10, 3, 6);
  ctx.fillStyle = PAL.templeStoneLight;
  for (let i = 0; i < 4; i++) ctx.fillRect(i * 8 + 3, 10, 3, 1);
  // step shading: darker toward the bottom edge so tiers read as stacked
  ctx.fillStyle = PAL.templeShade;
  ctx.fillRect(0, TILE_SIZE - 2, TILE_SIZE, 2);
  ctx.fillStyle = PAL.templeStoneLight;
  ctx.fillRect(0, 0, TILE_SIZE, 1 + (tier % 2));
}

/** Gopuram crown: narrowing top with kalasha finials. */
function drawTempleTop(ctx: Ctx): void {
  // barrel-vaulted roof crest
  ctx.fillStyle = PAL.templeRed;
  ctx.fillRect(4, 8, TILE_SIZE - 8, TILE_SIZE - 8);
  ctx.fillStyle = PAL.templeGold;
  ctx.fillRect(4, 8, TILE_SIZE - 8, 2);
  ctx.fillStyle = PAL.templeStoneLight;
  ctx.fillRect(5, 10, 2, TILE_SIZE - 12);
  // three kalasha finials on top
  for (const gx of [2, 3, 5] as const) {
    px(ctx, gx, 1, PAL.templeGold, 4, 1, 2);
    px(ctx, gx, 0, PAL.templeStoneLight);
  }
  // shaded base of the crest
  ctx.fillStyle = PAL.templeShade;
  ctx.fillRect(4, TILE_SIZE - 3, TILE_SIZE - 8, 3);
}

// ---------------------------------------------------------------- items

function drawItemWood(ctx: Ctx): void {
  px(ctx, 1, 2, PAL.trunk, 4, 6, 4);
  px(ctx, 1, 2, PAL.trunkDark, 4, 6, 1);
  px(ctx, 2, 3, PAL.wood, 4, 1, 2);
  px(ctx, 5, 3, PAL.wood, 4, 1, 2);
}

function drawItemPlank(ctx: Ctx): void {
  px(ctx, 1, 2, PAL.plank, 4, 6, 2);
  px(ctx, 1, 5, PAL.plankDark, 4, 6, 2);
}

function drawItemStick(ctx: Ctx): void {
  px(ctx, 2, 5, PAL.trunk, 4, 1, 1);
  px(ctx, 3, 4, PAL.trunk, 4, 1, 1);
  px(ctx, 4, 3, PAL.trunk, 4, 1, 1);
  px(ctx, 5, 2, PAL.trunk, 4, 1, 1);
}

function drawItemStone(ctx: Ctx): void {
  px(ctx, 2, 3, PAL.stone, 4, 4, 3);
  px(ctx, 3, 2, PAL.stoneLight, 4, 2, 1);
  px(ctx, 2, 5, PAL.stoneDark, 4, 4, 1);
}

function drawItemLump(ctx: Ctx, color: string, hi: string): void {
  px(ctx, 2, 3, color, 4, 4, 3);
  px(ctx, 3, 2, color, 4, 2, 1);
  px(ctx, 3, 3, hi, 4, 1, 1);
}

function drawItemFiber(ctx: Ctx): void {
  px(ctx, 2, 2, PAL.grassDark, 4, 1, 5);
  px(ctx, 4, 2, PAL.forest, 4, 1, 5);
  px(ctx, 3, 6, PAL.trunk, 4, 3, 1);
  px(ctx, 5, 3, PAL.leafLight, 4, 1, 4);
}

function drawTool(ctx: Ctx, headColor: string, headDark: string, kind: "pickaxe" | "axe"): void {
  // handle diagonal
  px(ctx, 2, 5, PAL.trunk, 4, 1, 1);
  px(ctx, 3, 4, PAL.trunk, 4, 1, 1);
  px(ctx, 4, 3, PAL.trunk, 4, 1, 1);
  if (kind === "pickaxe") {
    px(ctx, 3, 1, headColor, 4, 4, 1);
    px(ctx, 2, 2, headColor, 4, 1, 2);
    px(ctx, 6, 2, headDark, 4, 1, 2);
  } else {
    px(ctx, 4, 1, headColor, 4, 2, 3);
    px(ctx, 6, 2, headDark, 4, 1, 1);
  }
}

// ---------------------------------------------------------------- characters

export interface CharColors {
  shirt: string;
  shirtDark: string;
  pants: string;
  hair: string;
  skin: string;
  skinDark: string;
}

/**
 * Freeform paint overlay for character customization (V2 §3): "gx,gy" -> css color
 * on the 16x16 frame grid. Only rows 0..CHAR_PAINT_MAX_ROW are applied so the
 * animated leg rows can never be broken; overlay pixels bob with the body.
 */
export type CharOverlay = Record<string, string>;

export type CharDir = "down" | "left" | "right" | "up";

/** Per-direction paint overlays (V3): each of the 4 facings is painted separately. */
export type CharOverlays = Partial<Record<CharDir, CharOverlay>>;

/** Last frame-grid row the paint tool may touch (rows below are the animated legs). */
export const CHAR_PAINT_MAX_ROW = 12;

const CHAR_DIRS = ["down", "left", "right", "up"] as const;
const CHAR_FRAME = 32;

/**
 * Paint all 12 frames (3 frames x 4 directions) onto a character sheet canvas.
 * Walk frames (0/2) show a real stride — one leg planted/extended, the other lifted,
 * alternating — plus a 1px body bob (V2 corrections §5).
 */
function paintCharacterFrames(ctx: Ctx, colors: CharColors, overlays: CharOverlays | null): void {
  ctx.clearRect(0, 0, CHAR_FRAME * 3, CHAR_FRAME * 4);

  CHAR_DIRS.forEach((dir, row) => {
    for (let frame = 0; frame < 3; frame++) {
      const ox = frame * CHAR_FRAME;
      const oy = row * CHAR_FRAME;
      const u = 2;
      const p = (gx: number, gy: number, color: string, w = 1, h = 1): void => {
        ctx.fillStyle = color;
        ctx.fillRect(ox + gx * u, oy + gy * u, w * u, h * u);
      };
      const walk = frame === 1 ? 0 : frame === 0 ? -1 : 1;
      // body bob: head/torso/arms rise 1px on stride frames
      const bob = walk === 0 ? 0 : -1;

      // legs (2 wide each): planted leg extends to the frame bottom, the other lifts
      if (walk === 0) {
        p(5, 13, colors.pants, 2, 2);
        p(9, 13, colors.pants, 2, 2);
      } else if (dir === "down" || dir === "up") {
        // front view: legs alternate extended (h3) / tucked (h1)
        p(5, 13, colors.pants, 2, walk === -1 ? 3 : 1);
        p(9, 13, colors.pants, 2, walk === 1 ? 3 : 1);
      } else {
        // side view: leading leg steps toward facing, trailing leg lifts behind
        const front = dir === "left" ? 4 : 10;
        const back = dir === "left" ? 9 : 5;
        p(walk === -1 ? front : 7, 13, colors.pants, 2, 3);
        p(walk === -1 ? back : dir === "left" ? 10 : 4, 13, colors.pants, 2, 1);
      }

      // body / shirt (stretched by 1 on bob frames so no gap opens above the legs)
      p(4, 9 + bob, colors.shirt, 8, 4 - bob);
      p(4, 12, colors.shirtDark, 8, 1);
      // arms
      p(3, 9 + bob, colors.shirtDark, 1, 3);
      p(12, 9 + bob, colors.shirtDark, 1, 3);
      p(3, 12 + bob, colors.skin, 1, 1);
      p(12, 12 + bob, colors.skin, 1, 1);
      // head
      p(4, 2 + bob, colors.skin, 8, 7);
      p(4, 2 + bob, colors.hair, 8, 2);
      // face by direction
      if (dir === "down") {
        p(6, 5 + bob, PAL.hair, 1, 1);
        p(10, 5 + bob, PAL.hair, 1, 1);
        p(7, 7 + bob, colors.skinDark, 2, 1); // mouth shadow
      } else if (dir === "left") {
        p(5, 5 + bob, PAL.hair, 1, 1);
        p(4, 2 + bob, colors.hair, 8, 3);
        p(4, 4 + bob, colors.hair, 2, 2);
      } else if (dir === "right") {
        p(10, 5 + bob, PAL.hair, 1, 1);
        p(4, 2 + bob, colors.hair, 8, 3);
        p(10, 4 + bob, colors.hair, 2, 2);
      } else {
        p(4, 2 + bob, colors.hair, 8, 5); // back of head
      }

      // freeform paint overlay for THIS facing (body region only), bobbing with the body
      const overlay = overlays?.[dir];
      if (overlay) {
        for (const [key, color] of Object.entries(overlay)) {
          const [gxs, gys] = key.split(",");
          const gx = Number(gxs);
          const gy = Number(gys);
          if (!Number.isInteger(gx) || !Number.isInteger(gy)) continue;
          if (gx < 0 || gx > 15 || gy < 0 || gy > CHAR_PAINT_MAX_ROW) continue;
          p(gx, gy + bob, color);
        }
      }
    }
  });
}

/**
 * Character spritesheet: 3 frames x 4 directions (down, left, right, up).
 * Frame layout per row: [walk-A, idle, walk-B]. 32x32 frames, 2px pixels (16x16 grid).
 */
export function drawCharacterSheet(
  scene: Phaser.Scene,
  key: string,
  colors: CharColors,
  overlays: CharOverlays | null = null,
): void {
  const tex = scene.textures.createCanvas(key, CHAR_FRAME * 3, CHAR_FRAME * 4);
  if (!tex) throw new Error(`Failed to create ${key}`);
  const ctx = tex.getContext();
  ctx.imageSmoothingEnabled = false;
  paintCharacterFrames(ctx, colors, overlays);
  tex.refresh();

  // register frames: `${dir}-${i}`
  CHAR_DIRS.forEach((dir, row) => {
    for (let frame = 0; frame < 3; frame++) {
      tex.add(`${dir}-${frame}`, 0, frame * CHAR_FRAME, row * CHAR_FRAME, CHAR_FRAME, CHAR_FRAME);
    }
  });
}

/**
 * Repaint an existing character sheet in place (V2 §3). Frames/animations stay
 * registered; every sprite and UI image using the key updates automatically.
 */
export function repaintCharacterSheet(
  scene: Phaser.Scene,
  key: string,
  colors: CharColors,
  overlays: CharOverlays | null = null,
): void {
  if (!scene.textures.exists(key)) {
    drawCharacterSheet(scene, key, colors, overlays);
    return;
  }
  const tex = scene.textures.get(key) as Phaser.Textures.CanvasTexture;
  const ctx = tex.getContext();
  ctx.imageSmoothingEnabled = false;
  paintCharacterFrames(ctx, colors, overlays);
  tex.refresh();
}

// ---------------------------------------------------------------- misc

/**
 * Soft blob drop shadow (V2 §4): the same generated-gradient technique as the
 * torch glow, but dark and squashed. One texture, scaled per object.
 */
function drawShadow(ctx: Ctx): void {
  ctx.save();
  ctx.translate(16, 6);
  ctx.scale(1, 0.375); // squash a 32px round gradient into a 12px ellipse
  const g = ctx.createRadialGradient(0, 0, 2, 0, 0, 16);
  g.addColorStop(0, "rgba(30, 24, 16, 0.34)");
  g.addColorStop(0.7, "rgba(30, 24, 16, 0.2)");
  g.addColorStop(1, "rgba(30, 24, 16, 0)");
  ctx.fillStyle = g;
  ctx.fillRect(-16, -16, 32, 32);
  ctx.restore();
}

/** Dark shoreline strips stamped on water tiles that border land (V2 §4). */
function drawWaterEdge(ctx: Ctx, w: number, h: number): void {
  ctx.fillStyle = "rgba(38, 63, 88, 0.65)";
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = "rgba(38, 63, 88, 0.35)";
  if (w > h) ctx.fillRect(0, h - 2, w, 2);
  else ctx.fillRect(w - 2, 0, 2, h);
}

function drawGlow(ctx: Ctx): void {
  const g = ctx.createRadialGradient(48, 48, 4, 48, 48, 48);
  g.addColorStop(0, "rgba(242, 177, 60, 0.55)");
  g.addColorStop(0.5, "rgba(242, 177, 60, 0.22)");
  g.addColorStop(1, "rgba(242, 177, 60, 0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 96, 96);
}

// ---------------------------------------------------------------- entry

export function generateAllTextures(scene: Phaser.Scene): void {
  const T = TILE_SIZE;

  // ground
  makeTexture(scene, "grass", T, T, (c) => drawGrass(c, 11, PAL.grass, PAL.grassLight, PAL.grassDark));
  makeTexture(scene, "grass2", T, T, (c) => drawGrass(c, 12, PAL.grass, PAL.grassLight, PAL.grassDark));
  makeTexture(scene, "grass3", T, T, (c) => drawGrass(c, 13, PAL.grassLight, PAL.grass, PAL.grassDark));
  makeTexture(scene, "grass_dark", T, T, (c) => drawGrass(c, 14, PAL.forest, PAL.leaf, PAL.forestDark));
  makeTexture(scene, "sand", T, T, drawSand);
  makeTexture(scene, "dirt", T, T, drawDirt);
  makeTexture(scene, "stone_ground", T, T, drawStoneGround);
  makeTexture(scene, "water", T, T, (c) => drawWater(c, 0));
  makeTexture(scene, "water2", T, T, (c) => drawWater(c, 1));
  makeTexture(scene, "floor_wood", T, T, drawFloorWood);

  // objects
  makeTexture(scene, "tree", T, T * 2, (c) => drawTree(c, 0));
  makeTexture(scene, "tree2", T, T * 2, (c) => drawTree(c, 1));
  makeTexture(scene, "tree3", T, T * 2, (c) => drawTree(c, 2));
  makeTexture(scene, "rock", T, T, drawRock);
  makeTexture(scene, "boulder", T, T, drawBoulder);
  makeTexture(scene, "iron_ore", T, T, (c) => drawOre(c, PAL.iron));
  makeTexture(scene, "coal_ore", T, T, (c) => drawOre(c, PAL.coal));
  makeTexture(scene, "tall_grass", T, T, drawTallGrass);
  makeTexture(scene, "flower_red", T, T, (c) => drawFlower(c, PAL.flowerRed));
  makeTexture(scene, "flower_yellow", T, T, (c) => drawFlower(c, PAL.flowerYellow));
  makeTexture(scene, "mushroom", T, T, drawMushroom);
  makeTexture(scene, "fence", T, T, drawFence);
  makeTexture(scene, "torch", T, T, drawTorch);
  makeTexture(scene, "crafting_table", T, T, drawCraftingTable);
  makeTexture(scene, "wood_wall", T, T, drawWoodWall);
  makeTexture(scene, "stone_wall", T, T, drawStoneWall);
  makeTexture(scene, "house_wall", T, T, drawHouseWall);
  makeTexture(scene, "house_roof", T, T, (c) => drawHouseRoof(c, false));
  makeTexture(scene, "house_roof_top", T, T, (c) => drawHouseRoof(c, true));
  makeTexture(scene, "house_door", T, T, drawHouseDoor);
  makeTexture(scene, "wall_interior", T, T, drawWallInterior);
  makeTexture(scene, "bed", T, T, drawBed);
  makeTexture(scene, "table_furniture", T, T, drawTableFurniture);
  makeTexture(scene, "rug", T, T, drawRug);

  // south-indian theme
  makeTexture(scene, "coconut_tree", T, T * 2, drawCoconutTree);
  makeTexture(scene, "hut_wall", T, T, drawHutWall);
  makeTexture(scene, "hut_roof", T, T, (c) => drawHutThatch(c, false));
  makeTexture(scene, "hut_roof_top", T, T, (c) => drawHutThatch(c, true));
  makeTexture(scene, "hut_door", T, T, drawHutDoor);
  makeTexture(scene, "temple_wall", T, T, drawTempleWall);
  makeTexture(scene, "temple_door", T, T, drawTempleDoor);
  makeTexture(scene, "temple_tier", T, T, (c) => drawTempleTier(c, 0));
  makeTexture(scene, "temple_tier2", T, T, (c) => drawTempleTier(c, 1));
  makeTexture(scene, "temple_top", T, T, drawTempleTop);

  // items
  makeTexture(scene, "item_wood", T, T, drawItemWood);
  makeTexture(scene, "item_plank", T, T, drawItemPlank);
  makeTexture(scene, "item_stick", T, T, drawItemStick);
  makeTexture(scene, "item_stone", T, T, drawItemStone);
  makeTexture(scene, "item_iron", T, T, (c) => drawItemLump(c, PAL.iron, PAL.uiText));
  makeTexture(scene, "item_coal", T, T, (c) => drawItemLump(c, PAL.coal, PAL.stoneDark));
  makeTexture(scene, "item_fiber", T, T, drawItemFiber);
  makeTexture(scene, "item_flower", T, T, (c) => drawFlower(c, PAL.flowerRed));
  makeTexture(scene, "item_mushroom", T, T, drawMushroom);
  makeTexture(scene, "item_wooden_pickaxe", T, T, (c) => drawTool(c, PAL.plank, PAL.plankDark, "pickaxe"));
  makeTexture(scene, "item_stone_pickaxe", T, T, (c) => drawTool(c, PAL.stone, PAL.stoneDark, "pickaxe"));
  makeTexture(scene, "item_wooden_axe", T, T, (c) => drawTool(c, PAL.plank, PAL.plankDark, "axe"));

  // characters
  const baseSkin = { skin: PAL.skin, skinDark: PAL.skinDark };
  drawCharacterSheet(scene, "player", {
    shirt: PAL.playerShirt,
    shirtDark: PAL.playerShirtDark,
    pants: PAL.playerPants,
    hair: PAL.hair,
    ...baseSkin,
  });
  drawCharacterSheet(scene, "npc0", { shirt: "#a85f4a", shirtDark: "#8c4c3a", pants: "#4a4a5c", hair: "#2e2620", ...baseSkin });
  drawCharacterSheet(scene, "npc1", { shirt: "#6a8f5a", shirtDark: "#557547", pants: "#5f4a36", hair: "#6b4a2a", ...baseSkin });
  drawCharacterSheet(scene, "npc2", { shirt: "#8a6aa8", shirtDark: "#71578c", pants: "#3e3e4e", hair: "#4a3220", ...baseSkin });

  // particles + glow + depth cues (V2 §4)
  makeTexture(scene, "particle", 4, 4, (c) => {
    c.fillStyle = "#f5efe0";
    c.fillRect(0, 0, 4, 4);
  });
  makeTexture(scene, "glow", 96, 96, drawGlow);
  makeTexture(scene, "shadow", 32, 12, drawShadow);
  makeTexture(scene, "water_edge_h", T, 4, (c) => drawWaterEdge(c, T, 4));
  makeTexture(scene, "water_edge_v", 4, T, (c) => drawWaterEdge(c, 4, T));
}

/** Register walk/idle animations for a character sheet key. */
export function registerCharacterAnims(scene: Phaser.Scene, key: string): void {
  const dirs = ["down", "left", "right", "up"] as const;
  for (const dir of dirs) {
    if (!scene.anims.exists(`${key}-walk-${dir}`)) {
      scene.anims.create({
        key: `${key}-walk-${dir}`,
        frames: [
          { key, frame: `${dir}-0` },
          { key, frame: `${dir}-1` },
          { key, frame: `${dir}-2` },
          { key, frame: `${dir}-1` },
        ],
        frameRate: 8,
        repeat: -1,
      });
    }
    if (!scene.anims.exists(`${key}-idle-${dir}`)) {
      scene.anims.create({
        key: `${key}-idle-${dir}`,
        frames: [{ key, frame: `${dir}-1` }],
        frameRate: 1,
      });
    }
  }
}
