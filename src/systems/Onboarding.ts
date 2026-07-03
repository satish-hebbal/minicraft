/**
 * Ambient first-time-player guidance (V1 corrections §3 + §4).
 * Contextual one-time toasts that teach the core loop —
 * chop → planks → crafting table → place → tools — plus a persistent
 * objective line. Never blocks gameplay; flags persist in the save.
 */

import { EVENTS, bus } from "../core/events";
import type { GameState } from "../core/GameState";
import type { Station } from "./CraftingSystem";

const HINT_MS = 6500;

export class Onboarding {
  constructor(private readonly state: GameState) {}

  /** Wire bus listeners. Call `destroy()` on scene shutdown. */
  start(): void {
    bus.on(EVENTS.brokeObject, this.onBroke, this);
    bus.on(EVENTS.crafted, this.onCrafted, this);
    bus.on(EVENTS.placedObject, this.onPlaced, this);
    bus.on(EVENTS.openCrafting, this.onOpenCrafting, this);
    bus.on(EVENTS.dialogueStart, this.onDialogue, this);

    this.hint(
      "welcome",
      "Welcome to Tilelands! Move with WASD. Face a tree and HOLD SPACE to chop it.",
    );
  }

  destroy(): void {
    bus.off(EVENTS.brokeObject, this.onBroke, this);
    bus.off(EVENTS.crafted, this.onCrafted, this);
    bus.off(EVENTS.placedObject, this.onPlaced, this);
    bus.off(EVENTS.openCrafting, this.onOpenCrafting, this);
    bus.off(EVENTS.dialogueStart, this.onDialogue, this);
  }

  /** Current objective line for the HUD, or null when onboarding is complete. */
  objective(): string | null {
    const h = this.state.hints;
    if (!h.has("crafted-table")) return "Chop trees, then press C: planks → Crafting Table";
    if (!h.has("placed-table")) return "Select the Crafting Table (1-9) and RIGHT-CLICK to place it";
    if (!h.has("opened-table")) return "Press SPACE at your Crafting Table to craft tools";
    if (!h.has("talked")) return "Find the village (see minimap) and talk to someone (SPACE)";
    return null;
  }

  private hint(id: string, msg: string): void {
    if (this.state.hints.has(id)) return;
    this.state.hints.add(id);
    bus.emit(EVENTS.toast, msg, HINT_MS);
  }

  private mark(id: string): void {
    this.state.hints.add(id);
  }

  private onBroke(): void {
    this.hint("first-break", "You gathered materials! Press E for your inventory, C to craft by hand.");
  }

  private onCrafted(itemId: string): void {
    if (itemId === "plank") {
      this.hint("crafted-plank", "Planks! Now craft Sticks and a Crafting Table (press C).");
    } else if (itemId === "crafting_table") {
      this.mark("crafted-table");
      this.hint("crafted-table-hint", "Crafting Table made! Select it in the hotbar and RIGHT-CLICK the ground to place it.");
    } else {
      this.mark("crafted-anything");
    }
  }

  private onPlaced(tileId: string): void {
    if (tileId === "crafting_table") {
      this.mark("placed-table");
      this.hint("placed-table-hint", "Nice! Walk up to the table and press SPACE to open the full recipe list.");
    }
  }

  private onOpenCrafting(station: Station): void {
    if (station === "crafting_table") {
      this.mark("opened-table");
      this.hint("opened-table-hint", "Tools unlocked! An axe chops faster, a pickaxe mines rock and ore.");
    }
  }

  private onDialogue(): void {
    this.mark("talked");
  }
}
