/** Inventory + hotbar model (PRD §10). Slot 0-8 = hotbar row. */

import { EVENTS, bus } from "../core/events";
import { HOTBAR_SIZE, INVENTORY_SIZE } from "../config/constants";
import { itemDef } from "../data/items";
import type { ToolType } from "../world/TileRegistry";

export interface Slot {
  itemId: string;
  qty: number;
}

export type SlotArray = (Slot | null)[];

export class InventorySystem {
  slots: SlotArray;
  selectedHotbar = 0;

  constructor(slots?: SlotArray) {
    this.slots = slots ?? new Array<Slot | null>(INVENTORY_SIZE).fill(null);
  }

  private emit(): void {
    bus.emit(EVENTS.inventoryChanged);
  }

  /** Add items, stacking first, then filling empty slots. Returns leftover qty. */
  add(itemId: string, qty: number): number {
    const def = itemDef(itemId);
    let remaining = qty;
    // stack into existing
    for (let i = 0; i < this.slots.length && remaining > 0; i++) {
      const slot = this.slots[i];
      if (slot && slot.itemId === itemId && slot.qty < def.maxStack) {
        const take = Math.min(def.maxStack - slot.qty, remaining);
        slot.qty += take;
        remaining -= take;
      }
    }
    // fill empty slots (hotbar first)
    for (let i = 0; i < this.slots.length && remaining > 0; i++) {
      if (!this.slots[i]) {
        const take = Math.min(def.maxStack, remaining);
        this.slots[i] = { itemId, qty: take };
        remaining -= take;
      }
    }
    this.emit();
    return remaining;
  }

  count(itemId: string): number {
    let total = 0;
    for (const slot of this.slots) {
      if (slot?.itemId === itemId) total += slot.qty;
    }
    return total;
  }

  /** Remove up to qty of item; returns true if fully removed. */
  remove(itemId: string, qty: number): boolean {
    if (this.count(itemId) < qty) return false;
    let remaining = qty;
    for (let i = 0; i < this.slots.length && remaining > 0; i++) {
      const slot = this.slots[i];
      if (slot?.itemId === itemId) {
        const take = Math.min(slot.qty, remaining);
        slot.qty -= take;
        remaining -= take;
        if (slot.qty <= 0) this.slots[i] = null;
      }
    }
    this.emit();
    return true;
  }

  /** Consume one item from a specific slot (used when placing from hotbar). */
  consumeFromSlot(index: number): void {
    const slot = this.slots[index];
    if (!slot) return;
    slot.qty -= 1;
    if (slot.qty <= 0) this.slots[index] = null;
    this.emit();
  }

  selected(): Slot | null {
    return this.slots[this.selectedHotbar] ?? null;
  }

  selectHotbar(index: number): void {
    this.selectedHotbar = ((index % HOTBAR_SIZE) + HOTBAR_SIZE) % HOTBAR_SIZE;
    bus.emit(EVENTS.hotbarSelect, this.selectedHotbar);
  }

  /** Best tool of the given type currently in the hotbar-selected slot or anywhere. */
  bestToolTier(type: ToolType): number {
    let best = 0;
    for (const slot of this.slots) {
      if (!slot) continue;
      const def = itemDef(slot.itemId);
      if (def.tool?.type === type) best = Math.max(best, def.tool.tier);
    }
    return best;
  }

  /** Whether the currently selected item is a tool of the given type. */
  selectedToolType(): ToolType | null {
    const slot = this.selected();
    if (!slot) return null;
    return itemDef(slot.itemId).tool?.type ?? null;
  }

  /** Swap/merge between two slots (drag & drop). */
  moveSlot(from: number, to: number): void {
    if (from === to) return;
    const a = this.slots[from] ?? null;
    const b = this.slots[to] ?? null;
    if (a && b && a.itemId === b.itemId) {
      const def = itemDef(a.itemId);
      const take = Math.min(def.maxStack - b.qty, a.qty);
      b.qty += take;
      a.qty -= take;
      this.slots[from] = a.qty > 0 ? a : null;
    } else {
      this.slots[from] = b;
      this.slots[to] = a;
    }
    this.emit();
  }

  serialize(): SlotArray {
    return this.slots.map((s) => (s ? { ...s } : null));
  }
}
