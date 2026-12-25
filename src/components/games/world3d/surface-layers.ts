import { WORLD_MATERIALS, type WorldMaterial } from "@/rules/world3d/nodes";

/// Шари, яких немає у виборі будівельника: ними вкриті істоти, дерева й спорядження.
/// Аркуші рослин із прозорими краями: стоять останніми, тож шейдер упізнає їх за номером.
export const CARD_LAYERS = ["cover", "flowers", "ferns", "twigs", "firs"] as const;
const BODY_LAYERS = ["quilt", "leather", "fur", "scales", "bark", "gold", "wax", "hewn", "wool", "birch", "steel", "mail", "weave", ...CARD_LAYERS] as const;
export type SurfaceLayer = WorldMaterial | (typeof BODY_LAYERS)[number];
export const SURFACE_LAYERS: readonly SurfaceLayer[] = [...WORLD_MATERIALS, ...BODY_LAYERS];
export const findLayerIndex = (layer: SurfaceLayer) => SURFACE_LAYERS.indexOf(layer);

/// Аркушам рельєф не потрібен, тож у рельєфі першого з них лежать чотири шуми для плям і переходів.
export const CLOUD_LAYER = CARD_LAYERS[0];
export const FIRST_CARD = findLayerIndex(CARD_LAYERS[0]);

export const GROUND_TILE = 3;
/// Скільки метрів займає одна плитка текстури.
const TILE_METERS: Partial<Record<SurfaceLayer, number>> = {
  fieldstone: 2.4, ashlar: 2.6, cobble: GROUND_TILE, slate: 3, brick: 2, plaster: 4, timber: 1.6, planks: 2.2, darkwood: 1.6, shingle: 2.2, thatch: 1.8,
  iron: 1.2, copper: 1.2, crystal: 1.6, glass: 1, cloth: 0.8, bone: 0.6, quilt: 0.16, leather: 0.5, fur: 0.5, scales: 0.4, hewn: 1.4, bark: 1.2, birch: 1.2, gold: 0.6, wax: 0.4, wool: 0.35, steel: 0.6, mail: 0.22, weave: 0.1, cover: 1, flowers: 1, ferns: 1, twigs: 1, firs: 1,
};
export const findTileMeters = (layer: SurfaceLayer) => TILE_METERS[layer] ?? GROUND_TILE;

export const WOODS: readonly SurfaceLayer[] = ["timber", "planks", "darkwood", "shingle"];
const METALS: readonly SurfaceLayer[] = ["iron", "copper", "gold", "steel", "mail"];
export const isMetal = (layer: SurfaceLayer) => METALS.includes(layer);
