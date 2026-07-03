/**
 * The one warm, cozy palette for the whole game (PRD §2).
 * Mossy greens, warm browns, honey wood, muted stone, soft blues.
 * Never pure #000 / #fff.
 */
export const PAL = {
  // greens
  grass: "#6da34d",
  grassLight: "#7fb35c",
  grassDark: "#578a3f",
  forest: "#4e7d3a",
  forestDark: "#41692f",
  leaf: "#63a144",
  leafLight: "#7fbd5a",
  leafDark: "#4d7f33",
  leafOutline: "#2e4a1c",

  // browns / wood
  dirt: "#8a6242",
  dirtDark: "#755136",
  trunk: "#7a5230",
  trunkDark: "#5f3f24",
  wood: "#b78b52",
  woodDark: "#96703f",
  plank: "#c99a5e",
  plankDark: "#a87e49",

  // sand
  sand: "#dbc086",
  sandDark: "#c4a970",

  // stone
  stone: "#8d8d85",
  stoneLight: "#a3a39a",
  stoneDark: "#6f6f68",
  stoneGround: "#9a988c",

  // water
  water: "#4a7fae",
  waterLight: "#5d92c0",
  waterDark: "#3c6c96",

  // ores
  iron: "#c8a984",
  coal: "#3b3630",

  // accents
  torch: "#e8963f",
  flame: "#f2b13c",
  flameLight: "#f7d06a",
  flowerRed: "#c75146",
  flowerYellow: "#e0b642",
  mushroom: "#b5533c",
  mushroomStem: "#e3d3b8",

  // characters
  skin: "#e6b789",
  skinDark: "#c99a6d",
  playerShirt: "#4d7ea8",
  playerShirtDark: "#3e6689",
  playerPants: "#5f4a36",
  hair: "#4a3220",

  // buildings
  roof: "#a8563f",
  roofDark: "#8c4634",
  roofLight: "#bd6a4f",
  wallHouse: "#d3b183",
  wallHouseDark: "#b6955f",
  door: "#6e4a29",
  floorWood: "#b3855a",
  floorWoodDark: "#9c7049",
  wallInterior: "#8a6a4a",

  // ui
  uiBg: "#2b2119",
  uiBgLight: "#3a2d21",
  uiBorder: "#c99a5e",
  uiText: "#f0e2c8",
  uiTextDim: "#c9b795",
  uiHighlight: "#e8963f",
  uiDisabled: "#5c5142",
} as const;

export function hex(c: string): number {
  return parseInt(c.slice(1), 16);
}
