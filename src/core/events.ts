/** Shared typed event bus for world <-> UI communication. */

import Phaser from "phaser";

export interface DialogueRequest {
  speaker: string;
  lines: string[];
}

export const EVENTS = {
  inventoryChanged: "inventory-changed",
  hotbarSelect: "hotbar-select",
  openCrafting: "open-crafting", // payload: "hand" | "crafting_table"
  openInventory: "open-inventory",
  closePanels: "close-panels",
  dialogueStart: "dialogue-start", // payload: DialogueRequest
  dialogueEnd: "dialogue-end",
  uiModalChanged: "ui-modal-changed", // payload: boolean (any modal open?)
  timeChanged: "time-changed", // payload: number 0..1
  toast: "toast", // payload: string, optional duration ms
  brokeObject: "broke-object", // payload: tileId
  placedObject: "placed-object", // payload: tileId
  crafted: "crafted", // payload: recipe/output itemId
  zoomChanged: "zoom-changed", // payload: number (new zoom factor)
  openRecipeBook: "open-recipe-book",
  appearanceChanged: "appearance-changed", // player texture was repainted
  settingsChanged: "settings-changed", // payload: key, value
  exitToHome: "exit-to-home", // pause menu requested a return to the title screen
  openTileEditor: "open-tile-editor", // pause menu requested the Asset Editor
} as const;

/** One global bus instance shared by all scenes. */
export const bus = new Phaser.Events.EventEmitter();
