/** Shapeless recipe book (PRD §10, §15). 10 recipes shipped. */

export interface RecipeIO {
  itemId: string;
  qty: number;
}

export interface Recipe {
  id: string;
  inputs: RecipeIO[];
  output: RecipeIO;
  station: "hand" | "crafting_table";
}

export const RecipeBook: readonly Recipe[] = [
  { id: "planks", inputs: [{ itemId: "wood", qty: 1 }], output: { itemId: "plank", qty: 4 }, station: "hand" },
  { id: "sticks", inputs: [{ itemId: "plank", qty: 2 }], output: { itemId: "stick", qty: 4 }, station: "hand" },
  { id: "crafting_table", inputs: [{ itemId: "plank", qty: 4 }], output: { itemId: "crafting_table", qty: 1 }, station: "hand" },
  { id: "torch", inputs: [{ itemId: "stick", qty: 1 }, { itemId: "coal", qty: 1 }], output: { itemId: "torch", qty: 2 }, station: "hand" },
  {
    id: "wooden_pickaxe",
    inputs: [{ itemId: "plank", qty: 3 }, { itemId: "stick", qty: 2 }],
    output: { itemId: "wooden_pickaxe", qty: 1 },
    station: "crafting_table",
  },
  {
    id: "wooden_axe",
    inputs: [{ itemId: "plank", qty: 3 }, { itemId: "stick", qty: 2 }, { itemId: "fiber", qty: 1 }],
    output: { itemId: "wooden_axe", qty: 1 },
    station: "crafting_table",
  },
  {
    id: "stone_pickaxe",
    inputs: [{ itemId: "stone", qty: 3 }, { itemId: "stick", qty: 2 }],
    output: { itemId: "stone_pickaxe", qty: 1 },
    station: "crafting_table",
  },
  { id: "fence", inputs: [{ itemId: "plank", qty: 3 }], output: { itemId: "fence", qty: 2 }, station: "crafting_table" },
  { id: "wood_wall", inputs: [{ itemId: "plank", qty: 4 }], output: { itemId: "wood_wall", qty: 1 }, station: "crafting_table" },
  { id: "stone_wall", inputs: [{ itemId: "stone", qty: 4 }], output: { itemId: "stone_wall", qty: 1 }, station: "crafting_table" },
];
