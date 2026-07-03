/**
 * Player character customization model (V2 corrections §3).
 * An Appearance is either a preset id or custom part colors, plus an optional
 * freeform paint overlay on the sprite grid. Applying it repaints the shared
 * "player" canvas texture in place, so every system (Player sprite, animations,
 * inventory preview) picks the new look up automatically.
 */

import type Phaser from "phaser";
import { PAL } from "../config/palette";
import {
  repaintCharacterSheet,
  type CharColors,
  type CharOverlay,
  type CharOverlays,
} from "./textures";

export interface AppearanceColors {
  shirt: string;
  pants: string;
  hair: string;
  skin: string;
}

export interface Appearance {
  colors: AppearanceColors;
  /** Freeform paint pixels ("gx,gy" -> color) per facing, on the 16x16 frame grid. */
  overlay?: CharOverlays;
  /** Set when the colors came from a preset (purely informational). */
  presetId?: string;
}

/**
 * Migrate a saved overlay to the per-direction format (V3). V2 saves stored one
 * flat pixel map applied to every facing; replay that shape as all four facings.
 */
export function normalizeOverlay(
  overlay: CharOverlays | CharOverlay | undefined,
): CharOverlays | undefined {
  if (!overlay) return undefined;
  const values = Object.values(overlay);
  if (values.length === 0) return undefined;
  if (typeof values[0] === "string") {
    const flat = overlay as CharOverlay;
    return { down: { ...flat }, left: { ...flat }, right: { ...flat }, up: { ...flat } };
  }
  return overlay as CharOverlays;
}

export interface AppearancePreset {
  id: string;
  name: string;
  colors: AppearanceColors;
}

export const DEFAULT_COLORS: AppearanceColors = {
  shirt: PAL.playerShirt,
  pants: PAL.playerPants,
  hair: PAL.hair,
  skin: PAL.skin,
};

/** Curated ready-made looks — same kind of variation the NPC variants use. */
export const PRESETS: readonly AppearancePreset[] = [
  { id: "wanderer", name: "Wanderer", colors: DEFAULT_COLORS },
  { id: "forester", name: "Forester", colors: { shirt: "#6a8f5a", pants: "#5f4a36", hair: "#6b4a2a", skin: PAL.skin } },
  { id: "ember", name: "Ember", colors: { shirt: "#a85f4a", pants: "#4a4a5c", hair: "#2e2620", skin: "#c99a6d" } },
  { id: "dusk", name: "Dusk", colors: { shirt: "#8a6aa8", pants: "#3e3e4e", hair: "#4a3220", skin: "#8d5f3f" } },
  { id: "honey", name: "Honey", colors: { shirt: "#e0b642", pants: "#755136", hair: "#c75146", skin: "#f0cfa0" } },
  { id: "tide", name: "Tide", colors: { shirt: "#3c6c96", pants: "#2f4858", hair: "#e3d3b8", skin: "#6f4a30" } },
];

/** Multiply a hex color's channels by f (used to derive shaded variants). */
export function darken(hexColor: string, f = 0.8): string {
  const n = parseInt(hexColor.slice(1), 16);
  const r = Math.round(((n >> 16) & 0xff) * f);
  const g = Math.round(((n >> 8) & 0xff) * f);
  const b = Math.round((n & 0xff) * f);
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, "0")}`;
}

/** Expand the four picked colors into the full sheet palette (derives shading). */
export function toCharColors(colors: AppearanceColors): CharColors {
  return {
    shirt: colors.shirt,
    shirtDark: darken(colors.shirt),
    pants: colors.pants,
    hair: colors.hair,
    skin: colors.skin,
    skinDark: darken(colors.skin, 0.87),
  };
}

/** Repaint a character sheet texture with the given appearance (null = default). */
export function applyAppearance(
  scene: Phaser.Scene,
  appearance: Appearance | null,
  textureKey = "player",
): void {
  const colors = appearance?.colors ?? DEFAULT_COLORS;
  repaintCharacterSheet(scene, textureKey, toCharColors(colors), appearance?.overlay ?? null);
}
