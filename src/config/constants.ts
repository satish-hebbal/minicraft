export const TILE_SIZE = 32;
export const CHUNK_SIZE = 16; // tiles per side
export const CHUNK_PX = TILE_SIZE * CHUNK_SIZE; // 512
export const RENDER_RADIUS = 2; // 5x5 active chunk window
export const UNLOAD_RADIUS = RENDER_RADIUS + 1;

export const GAME_WIDTH = 960;
export const GAME_HEIGHT = 540;
/** Selectable camera zoom steps (V2 §2). Integer steps keep pixel art crisp. */
export const ZOOM_LEVELS = [1, 2, 3, 4] as const;
export const DEFAULT_ZOOM_INDEX = 1; // 2x, the original CAMERA_ZOOM
export const CAMERA_LERP = 0.1;

export const PLAYER_SPEED = 150; // px/s
export const NPC_SPEED = 45;

export const HOTBAR_SIZE = 9;
export const INVENTORY_ROWS = 4; // includes hotbar row
export const INVENTORY_COLS = 9;
export const INVENTORY_SIZE = INVENTORY_ROWS * INVENTORY_COLS;
export const DEFAULT_MAX_STACK = 99;

export const DAY_LENGTH_MS = 12 * 60 * 1000; // 12 minute full cycle

export const SAVE_KEY = "tilelands-save-v1";
export const SAVE_INTERVAL_MS = 5000;

export const DEFAULT_SEED = "tilelands";

/** Multiplier applied to break time when holding the correct tool. */
export const TOOL_SPEED_FACTOR = 0.4;

export const SCENE_KEYS = {
  boot: "Boot",
  title: "Title",
  world: "World",
  interior: "Interior",
  ui: "UI",
} as const;
