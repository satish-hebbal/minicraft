/**
 * Placement registries for player-authored custom assets. WorldGen and
 * BiomeTable read these at generation time; the Asset Editor adds/removes ids.
 * A single shared module keeps world generation free of a dependency on the UI.
 *
 *  - village: scatters inside generated villages
 *  - world:   scatters as objects across land biomes (like custom trees/bushes)
 *  - ground:  joins the grassland ground-variant pool (custom grass/dirt tiles)
 */

const villageIds = new Set<string>();
const worldObjectIds = new Set<string>();
const groundVariantIds = new Set<string>();

// ---- village ----
export function villageAssetIds(): string[] {
  return [...villageIds];
}
export function addVillageAsset(id: string): void {
  villageIds.add(id);
}
export function removeVillageAsset(id: string): void {
  villageIds.delete(id);
}

// ---- world object scatter ----
export function worldAssetIds(): string[] {
  return [...worldObjectIds];
}
export function addWorldAsset(id: string): void {
  worldObjectIds.add(id);
}
export function removeWorldAsset(id: string): void {
  worldObjectIds.delete(id);
}

// ---- custom ground variants ----
export function groundVariantAssetIds(): string[] {
  return [...groundVariantIds];
}
export function addGroundVariant(id: string): void {
  groundVariantIds.add(id);
}
export function removeGroundVariant(id: string): void {
  groundVariantIds.delete(id);
}

/** Remove an id from every placement registry (used when deleting an asset). */
export function clearPlacement(id: string): void {
  villageIds.delete(id);
  worldObjectIds.delete(id);
  groundVariantIds.delete(id);
}
