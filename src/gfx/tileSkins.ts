/**
 * Tile customization (Asset Editor). A TileSkin is a full pixel repaint of a
 * tile's texture on a 16-wide editable grid (2px cells, matching the character
 * editor's resolution). Applying a skin repaints the tile's canvas texture in
 * place, so every object sprite using that key updates automatically; ground
 * tiles are re-stamped by the ChunkManager. Skins + custom assets persist in the
 * save and are re-applied at boot.
 */

import type Phaser from "phaser";
import { registerTile, tileDef, type TileDef } from "../world/TileRegistry";
import { addGroundVariant, addVillageAsset, addWorldAsset } from "../world/villageAssets";

/** Editable grid is always 16 wide; 2px cells => a 32px-wide tile. */
export const SKIN_GW = 16;
export const SKIN_CELL = 2;

export interface TileSkin {
  /** grid width (cells) — always SKIN_GW */
  gw: number;
  /** grid height (cells) — 16 for a 32px tile, 32 for a 64px tall tile */
  gh: number;
  /** real pixels per cell — always SKIN_CELL */
  cell: number;
  /** painted cells "gx,gy" -> hex color; absent = transparent */
  pixels: Record<string, string>;
}

/** Browser groups a custom asset can belong to. */
export type AssetGroup = "Ground" | "Nature" | "Crafted" | "Buildings";

/** A brand-new asset the player created from scratch (a new tile id). */
export interface CustomAsset {
  id: string;
  name: string;
  skin: TileSkin;
  /** which browser group / behavior family it belongs to. */
  group: AssetGroup;
  /** false => walk-through (like a flower); true => solid (like a wall/well). */
  solid: boolean;
  /** scatters into villages. */
  addToVillage: boolean;
  /** scatters naturally across the world (objects) or grasslands (Ground). */
  scatter: boolean;
}

export interface SkinData {
  /** tileId -> repaint override for an existing tile. */
  skins: Record<string, TileSkin>;
  /** player-authored new tiles. */
  customAssets: CustomAsset[];
}

export function emptySkinData(): SkinData {
  return { skins: {}, customAssets: [] };
}

/** Texture keys that currently carry a custom repaint (runtime only). */
const skinnedKeys = new Set<string>();

export function isKeySkinned(key: string): boolean {
  return skinnedKeys.has(key);
}

function rgbaToHex(r: number, g: number, b: number): string {
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, "0")}`;
}

/**
 * Sample an existing texture into a TileSkin so the editor can "start from the
 * current design". Reads the centre pixel of each grid cell; cells that are
 * mostly transparent are left unpainted (stay transparent).
 */
export function seedSkinFromTexture(scene: Phaser.Scene, textureKey: string): TileSkin {
  const src = scene.textures.get(textureKey).getSourceImage() as CanvasImageSource & {
    width: number;
    height: number;
  };
  const w = src.width;
  const h = src.height;
  const cv = document.createElement("canvas");
  cv.width = w;
  cv.height = h;
  const ctx = cv.getContext("2d");
  if (!ctx) return { gw: SKIN_GW, gh: Math.round(h / SKIN_CELL), cell: SKIN_CELL, pixels: {} };
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(src, 0, 0);

  const gw = SKIN_GW;
  const gh = Math.round(h / SKIN_CELL);
  const cw = w / gw;
  const ch = h / gh;
  const pixels: Record<string, string> = {};
  for (let gy = 0; gy < gh; gy++) {
    for (let gx = 0; gx < gw; gx++) {
      const sx = Math.floor(gx * cw + cw / 2);
      const sy = Math.floor(gy * ch + ch / 2);
      const d = ctx.getImageData(sx, sy, 1, 1).data;
      if (d[3]! < 128) continue; // transparent cell
      pixels[`${gx},${gy}`] = rgbaToHex(d[0]!, d[1]!, d[2]!);
    }
  }
  return { gw, gh, cell: SKIN_CELL, pixels };
}

/** Draw a skin's painted cells onto a 2d context (transparent where unpainted). */
function paintSkin(ctx: CanvasRenderingContext2D, skin: TileSkin): void {
  ctx.clearRect(0, 0, skin.gw * skin.cell, skin.gh * skin.cell);
  ctx.imageSmoothingEnabled = false;
  for (const [key, color] of Object.entries(skin.pixels)) {
    const [gxs, gys] = key.split(",");
    const gx = Number(gxs);
    const gy = Number(gys);
    if (!Number.isInteger(gx) || !Number.isInteger(gy)) continue;
    ctx.fillStyle = color;
    ctx.fillRect(gx * skin.cell, gy * skin.cell, skin.cell, skin.cell);
  }
}

/**
 * Repaint (or create) a canvas texture from a skin. Existing sprites/images
 * using the key pick up the new pixels on refresh.
 */
export function applyTileSkin(scene: Phaser.Scene, textureKey: string, skin: TileSkin): void {
  const w = skin.gw * skin.cell;
  const h = skin.gh * skin.cell;
  let tex = scene.textures.exists(textureKey)
    ? (scene.textures.get(textureKey) as Phaser.Textures.CanvasTexture)
    : null;
  if (!tex || tex.width !== w || tex.height !== h) {
    if (tex) scene.textures.remove(textureKey);
    tex = scene.textures.createCanvas(textureKey, w, h) as Phaser.Textures.CanvasTexture;
  }
  if (!tex) return;
  const ctx = tex.getContext();
  paintSkin(ctx, skin);
  tex.refresh();
  skinnedKeys.add(textureKey);
}

/** Forget a repaint (the tile reverts to its procedural texture on rebuild). */
export function clearSkinnedKey(key: string): void {
  skinnedKeys.delete(key);
}

/** Create the flat backing texture for a custom asset (single 32px tile). */
export function makeCustomAssetTexture(scene: Phaser.Scene, asset: CustomAsset): void {
  applyTileSkin(scene, asset.id, asset.skin);
}

// ---- procedural-texture backups (for "Revert to original") ----

const backups = new Map<string, HTMLCanvasElement>();

/** Snapshot a texture's current (procedural) pixels once, before it's skinned. */
export function ensureBackup(scene: Phaser.Scene, key: string): void {
  if (backups.has(key) || !scene.textures.exists(key)) return;
  const src = scene.textures.get(key).getSourceImage() as CanvasImageSource & {
    width: number;
    height: number;
  };
  const cv = document.createElement("canvas");
  cv.width = src.width;
  cv.height = src.height;
  const ctx = cv.getContext("2d");
  if (!ctx) return;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(src, 0, 0);
  backups.set(key, cv);
}

/** Restore a texture to its backed-up procedural pixels. */
export function restoreTexture(scene: Phaser.Scene, key: string): void {
  const bak = backups.get(key);
  if (!bak || !scene.textures.exists(key)) return;
  const tex = scene.textures.get(key) as Phaser.Textures.CanvasTexture;
  const ctx = tex.getContext();
  ctx.clearRect(0, 0, tex.width, tex.height);
  ctx.drawImage(bak, 0, 0);
  tex.refresh();
  clearSkinnedKey(key);
}

/** The TileDef used for a player-authored custom asset. */
export function customAssetDef(asset: CustomAsset): TileDef {
  const isGround = asset.group === "Ground";
  return {
    id: asset.id,
    category: isGround ? "ground" : "object",
    passable: isGround ? true : !asset.solid,
    breakable: !isGround,
    breakTimeMs: 500,
    drops: [],
    textureKey: asset.id,
    tall: asset.skin.gh > SKIN_GW,
    custom: true,
    group: asset.group,
    displayName: asset.name,
  };
}

/**
 * Boot-time: register custom assets (+textures, +village flags) and re-apply
 * saved repaints on top of the freshly generated procedural textures.
 */
export function applySavedSkins(scene: Phaser.Scene, data: SkinData): void {
  for (const asset of data.customAssets) {
    // migrate assets saved before groups/scatter existed
    asset.group ??= "Nature";
    asset.scatter ??= false;
    registerTile(customAssetDef(asset));
    makeCustomAssetTexture(scene, asset);
    if (asset.addToVillage) addVillageAsset(asset.id);
    if (asset.scatter) {
      if (asset.group === "Ground") addGroundVariant(asset.id);
      else addWorldAsset(asset.id);
    }
  }
  for (const [tileId, skin] of Object.entries(data.skins)) {
    let key: string;
    try {
      key = tileDef(tileId).textureKey;
    } catch {
      continue; // unknown tile id in an old save
    }
    ensureBackup(scene, key);
    applyTileSkin(scene, key, skin);
  }
}
