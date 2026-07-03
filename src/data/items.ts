/** Data-driven item registry (PRD §15). */

import type { ToolType } from "../world/TileRegistry";

export interface ItemDef {
  id: string;
  name: string;
  description: string;
  maxStack: number;
  textureKey: string;
  /** Tile id this item places, if placeable. */
  placesTile?: string;
  tool?: { type: ToolType; tier: number };
}

const defs: ItemDef[] = [
  { id: "wood", name: "Wood", description: "A sturdy log. Craft into planks.", maxStack: 99, textureKey: "item_wood" },
  { id: "plank", name: "Plank", description: "Processed wood, ready to build with.", maxStack: 99, textureKey: "item_plank" },
  { id: "stick", name: "Stick", description: "Handy for tools and torches.", maxStack: 99, textureKey: "item_stick" },
  { id: "stone", name: "Stone", description: "A chunk of rock.", maxStack: 99, textureKey: "item_stone" },
  { id: "iron", name: "Iron Ore", description: "Heavy and promising.", maxStack: 99, textureKey: "item_iron" },
  { id: "coal", name: "Coal", description: "Burns bright. Good for torches.", maxStack: 99, textureKey: "item_coal" },
  { id: "fiber", name: "Fiber", description: "Plucked from tall grass.", maxStack: 99, textureKey: "item_fiber" },
  { id: "flower", name: "Flower", description: "A cheerful little bloom.", maxStack: 99, textureKey: "item_flower" },
  { id: "mushroom", name: "Mushroom", description: "Found on the forest floor.", maxStack: 99, textureKey: "item_mushroom" },
  {
    id: "wooden_pickaxe", name: "Wooden Pickaxe", description: "Breaks rock and ore faster.",
    maxStack: 1, textureKey: "item_wooden_pickaxe", tool: { type: "pickaxe", tier: 1 },
  },
  {
    id: "stone_pickaxe", name: "Stone Pickaxe", description: "A tougher pick for tougher rock.",
    maxStack: 1, textureKey: "item_stone_pickaxe", tool: { type: "pickaxe", tier: 2 },
  },
  {
    id: "wooden_axe", name: "Wooden Axe", description: "Fells trees faster.",
    maxStack: 1, textureKey: "item_wooden_axe", tool: { type: "axe", tier: 1 },
  },
  { id: "torch", name: "Torch", description: "Lights the night with a warm flicker.", maxStack: 99, textureKey: "torch", placesTile: "torch" },
  { id: "fence", name: "Fence", description: "Keeps things in. Or out.", maxStack: 99, textureKey: "fence", placesTile: "fence" },
  { id: "wood_wall", name: "Wood Wall", description: "A solid plank wall block.", maxStack: 99, textureKey: "wood_wall", placesTile: "wood_wall" },
  { id: "stone_wall", name: "Stone Wall", description: "A solid stone wall block.", maxStack: 99, textureKey: "stone_wall", placesTile: "stone_wall" },
  { id: "crafting_table", name: "Crafting Table", description: "Opens up bigger recipes.", maxStack: 99, textureKey: "crafting_table", placesTile: "crafting_table" },
];

export const ItemRegistry: ReadonlyMap<string, ItemDef> = new Map(defs.map((d) => [d.id, d]));

export function itemDef(id: string): ItemDef {
  const def = ItemRegistry.get(id);
  if (!def) throw new Error(`Unknown item id: ${id}`);
  return def;
}
