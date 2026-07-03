# CREDITS

## Art

**All visual assets in Tilelands are original and generated procedurally in code**
(`src/gfx/textures.ts`) — every tile, character sprite, item icon, particle, and glow
is drawn onto canvas textures at boot. No external image files are loaded and nothing
is copied from Minecraft, Stardew Valley, or any reference material.

## Open-source libraries

| Library | License | Use |
|---|---|---|
| [Phaser](https://phaser.io) 4 | MIT | Game engine (scenes, rendering, input, tweens, particles) |
| [simplex-noise](https://github.com/jwagner/simplex-noise.js) | MIT | Terrain/biome noise fields |
| TypeScript, Vite, ESLint, Prettier, Playwright | MIT / Apache-2.0 | Build, lint, and verification tooling (dev-only) |

## Font

UI text uses the player's local `Courier New` / monospace system font — no font files
are bundled.
