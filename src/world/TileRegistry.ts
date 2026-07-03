/** Data-driven tile/object registry (PRD §7). Adding a tile = adding an entry. */

export type ToolType = "pickaxe" | "axe" | "hand";

export interface TileDrop {
  itemId: string;
  min: number;
  max: number;
}

export interface TileDef {
  id: string;
  category: "ground" | "object";
  passable: boolean;
  breakable: boolean;
  /** Preferred tool: breaking is faster with it (hand always allowed, slower). */
  requiredTool?: ToolType;
  breakTimeMs: number;
  drops: TileDrop[];
  placeable?: boolean;
  textureKey: string;
  /** Sprite origin-y offset for tall objects (e.g. trees render above their tile). */
  tall?: boolean;
  /** Door tiles trigger interior transitions. */
  isDoor?: boolean;
  /** Emits light at night (torches). */
  emitsLight?: boolean;
}

const defs: TileDef[] = [
  // ---- ground ----
  { id: "grass", category: "ground", passable: true, breakable: false, breakTimeMs: 0, drops: [], textureKey: "grass" },
  { id: "grass2", category: "ground", passable: true, breakable: false, breakTimeMs: 0, drops: [], textureKey: "grass2" },
  { id: "grass3", category: "ground", passable: true, breakable: false, breakTimeMs: 0, drops: [], textureKey: "grass3" },
  { id: "grass_dark", category: "ground", passable: true, breakable: false, breakTimeMs: 0, drops: [], textureKey: "grass_dark" },
  { id: "sand", category: "ground", passable: true, breakable: false, breakTimeMs: 0, drops: [], textureKey: "sand" },
  { id: "dirt", category: "ground", passable: true, breakable: false, breakTimeMs: 0, drops: [], textureKey: "dirt" },
  { id: "stone_ground", category: "ground", passable: true, breakable: false, breakTimeMs: 0, drops: [], textureKey: "stone_ground" },
  { id: "water", category: "ground", passable: false, breakable: false, breakTimeMs: 0, drops: [], textureKey: "water" },
  { id: "floor_wood", category: "ground", passable: true, breakable: false, breakTimeMs: 0, drops: [], textureKey: "floor_wood" },

  // ---- world objects ----
  {
    id: "tree", category: "object", passable: false, breakable: true, requiredTool: "axe",
    breakTimeMs: 2000, tall: true, textureKey: "tree",
    drops: [
      { itemId: "wood", min: 2, max: 4 },
      { itemId: "stick", min: 0, max: 2 },
    ],
  },
  {
    id: "rock", category: "object", passable: false, breakable: true, requiredTool: "pickaxe",
    breakTimeMs: 1800, textureKey: "rock",
    drops: [{ itemId: "stone", min: 1, max: 2 }],
  },
  {
    id: "boulder", category: "object", passable: false, breakable: true, requiredTool: "pickaxe",
    breakTimeMs: 2600, textureKey: "boulder",
    drops: [{ itemId: "stone", min: 2, max: 3 }],
  },
  {
    id: "iron_ore", category: "object", passable: false, breakable: true, requiredTool: "pickaxe",
    breakTimeMs: 3000, textureKey: "iron_ore",
    drops: [
      { itemId: "iron", min: 1, max: 2 },
      { itemId: "stone", min: 1, max: 1 },
    ],
  },
  {
    id: "coal_ore", category: "object", passable: false, breakable: true, requiredTool: "pickaxe",
    breakTimeMs: 2400, textureKey: "coal_ore",
    drops: [
      { itemId: "coal", min: 1, max: 2 },
      { itemId: "stone", min: 1, max: 1 },
    ],
  },
  {
    id: "tall_grass", category: "object", passable: true, breakable: true,
    breakTimeMs: 350, textureKey: "tall_grass",
    drops: [{ itemId: "fiber", min: 1, max: 1 }],
  },
  {
    id: "flower_red", category: "object", passable: true, breakable: true,
    breakTimeMs: 300, textureKey: "flower_red",
    drops: [{ itemId: "flower", min: 1, max: 1 }],
  },
  {
    id: "flower_yellow", category: "object", passable: true, breakable: true,
    breakTimeMs: 300, textureKey: "flower_yellow",
    drops: [{ itemId: "flower", min: 1, max: 1 }],
  },
  {
    id: "mushroom", category: "object", passable: true, breakable: true,
    breakTimeMs: 300, textureKey: "mushroom",
    drops: [{ itemId: "mushroom", min: 1, max: 1 }],
  },

  // ---- placeable / crafted objects ----
  {
    id: "fence", category: "object", passable: false, breakable: true, requiredTool: "axe",
    breakTimeMs: 900, placeable: true, textureKey: "fence",
    drops: [{ itemId: "fence", min: 1, max: 1 }],
  },
  {
    id: "torch", category: "object", passable: true, breakable: true,
    breakTimeMs: 300, placeable: true, textureKey: "torch", emitsLight: true,
    drops: [{ itemId: "torch", min: 1, max: 1 }],
  },
  {
    id: "crafting_table", category: "object", passable: false, breakable: true, requiredTool: "axe",
    breakTimeMs: 1200, placeable: true, textureKey: "crafting_table",
    drops: [{ itemId: "crafting_table", min: 1, max: 1 }],
  },
  {
    id: "wood_wall", category: "object", passable: false, breakable: true, requiredTool: "axe",
    breakTimeMs: 1500, placeable: true, textureKey: "wood_wall",
    drops: [{ itemId: "wood_wall", min: 1, max: 1 }],
  },
  {
    id: "stone_wall", category: "object", passable: false, breakable: true, requiredTool: "pickaxe",
    breakTimeMs: 2000, placeable: true, textureKey: "stone_wall",
    drops: [{ itemId: "stone_wall", min: 1, max: 1 }],
  },

  // ---- village structures (not breakable in MVP: houses stay intact) ----
  { id: "house_wall", category: "object", passable: false, breakable: false, breakTimeMs: 0, drops: [], textureKey: "house_wall" },
  { id: "house_roof", category: "object", passable: false, breakable: false, breakTimeMs: 0, drops: [], textureKey: "house_roof" },
  { id: "house_roof_top", category: "object", passable: false, breakable: false, breakTimeMs: 0, drops: [], textureKey: "house_roof_top" },
  { id: "house_door", category: "object", passable: true, breakable: false, breakTimeMs: 0, drops: [], textureKey: "house_door", isDoor: true },

  // ---- interior furniture ----
  { id: "wall_interior", category: "object", passable: false, breakable: false, breakTimeMs: 0, drops: [], textureKey: "wall_interior" },
  { id: "bed", category: "object", passable: false, breakable: false, breakTimeMs: 0, drops: [], textureKey: "bed" },
  { id: "table_furniture", category: "object", passable: false, breakable: false, breakTimeMs: 0, drops: [], textureKey: "table_furniture" },
  { id: "rug", category: "object", passable: true, breakable: false, breakTimeMs: 0, drops: [], textureKey: "rug" },
  { id: "exit_door", category: "object", passable: true, breakable: false, breakTimeMs: 0, drops: [], textureKey: "house_door", isDoor: true },
];

export const TileRegistry: ReadonlyMap<string, TileDef> = new Map(defs.map((d) => [d.id, d]));

export function tileDef(id: string): TileDef {
  const def = TileRegistry.get(id);
  if (!def) throw new Error(`Unknown tile id: ${id}`);
  return def;
}
