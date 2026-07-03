/** Shapeless crafting against the RecipeBook (PRD §10). */

import { EVENTS, bus } from "../core/events";
import { playSfx } from "../core/sfx";
import { RecipeBook, type Recipe } from "../data/recipes";
import type { InventorySystem } from "./InventorySystem";

export type Station = "hand" | "crafting_table";

export class CraftingSystem {
  constructor(private readonly inventory: InventorySystem) {}

  /** Recipes visible at a station (a table also shows hand recipes). */
  recipesFor(station: Station): Recipe[] {
    return RecipeBook.filter((r) => r.station === "hand" || station === "crafting_table");
  }

  canCraft(recipe: Recipe): boolean {
    return recipe.inputs.every((input) => this.inventory.count(input.itemId) >= input.qty);
  }

  craft(recipe: Recipe): boolean {
    if (!this.canCraft(recipe)) return false;
    for (const input of recipe.inputs) this.inventory.remove(input.itemId, input.qty);
    this.inventory.add(recipe.output.itemId, recipe.output.qty);
    playSfx("craft");
    bus.emit(EVENTS.crafted, recipe.output.itemId);
    return true;
  }
}
