/**
 * Game settings (V3 corrections): toggles surfaced in the pause menu.
 * Stored under their own localStorage key so they survive "new world" resets.
 */

export interface Settings {
  /** Master toggle for all synthesized sound effects. */
  sfxOn: boolean;
  /** Key-hint overlay in the bottom-right corner of the HUD. */
  showControls: boolean;
  /** FPS counter under the minimap. */
  showFps: boolean;
  /** Corner minimap + village compass. */
  showMinimap: boolean;
  /** Onboarding objective line + first-time hint toasts. */
  showHints: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  sfxOn: true,
  showControls: true,
  showFps: false,
  showMinimap: true,
  showHints: true,
};

const KEY = "tilelands-settings-v1";

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const data = JSON.parse(raw) as Partial<Settings>;
    return { ...DEFAULT_SETTINGS, ...data };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: Settings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    // storage unavailable — settings just won't persist
  }
}
