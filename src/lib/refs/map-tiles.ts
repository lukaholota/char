import { buildMediaImageUrl, buildMediaObjectKey, type MediaImageSize } from "@/lib/media-url";
import { TILE_LIBRARY } from "@/lib/refs/map-tiles-catalog";
import { buildTileLook, WATER_FLOW, type TileLook } from "@/rules/map-terrain";

export type TileCategory = "grass" | "ground" | "stone" | "masonry" | "wood" | "water" | "snow" | "roof" | "wall";
export type LibraryTile = { slug: string; name: string; category: TileCategory; widthCells: number };
export type MapTile = { key: string; category: TileCategory; widthCells: number; name: string; look?: Partial<TileLook> };

export const TILE_CATEGORIES: ReadonlyArray<{ id: TileCategory; label: string }> = [
  { id: "grass", label: "Трава й листя" },
  { id: "ground", label: "Земля й пісок" },
  { id: "stone", label: "Камінь" },
  { id: "masonry", label: "Цегла й плити" },
  { id: "wood", label: "Дерево" },
  { id: "water", label: "Вода й лава" },
  { id: "snow", label: "Сніг і лід" },
  { id: "roof", label: "Дахи" },
  { id: "wall", label: "Стіни" },
];

const OWN_PREFIX = "map-tiles/";
export const LIBRARY_TILE_PREFIX = "library/tiles/";
const OWN_TILE_CELLS = 4;
/// Сюди сервер переспрямовує файли сховища: без CORS картинку з іншого домену полотно не віддає для перефарбування.
const SAME_ORIGIN_MEDIA = "/map-media";
/// Швів між однаковими плитками не видно, коли їх можна повертати; дошки й кладка тоді зламаються.
const NATURAL: ReadonlySet<TileCategory> = new Set(["grass", "ground", "snow"]);

const OWN_TILES: Record<TileCategory, Record<string, string>> = {
  grass: { grass: "Трава", "grass-lush": "Густа трава", "grass-dry": "Суха трава", moss: "Мох" },
  ground: { dirt: "Земля", mud: "Багно", sand: "Пісок", gravel: "Гравій" },
  stone: { rock: "Скеля", cobble: "Бруківка", "cave-floor": "Дно печери" },
  masonry: { flagstone: "Камʼяні плити", "dungeon-slabs": "Плити підземелля", marble: "Мармур", "brick-floor": "Цегляна підлога" },
  wood: { planks: "Дошки", "planks-dark": "Темні дошки", "planks-grey": "Сірі дошки" },
  water: { water: "Вода", "water-deep": "Глибока вода", swamp: "Болото", lava: "Лава" },
  snow: { snow: "Сніг", ice: "Лід" },
  roof: { "roof-clay": "Черепиця", "roof-slate": "Сланцевий дах", "roof-thatch": "Соломʼяний дах" },
  wall: { "wall-stone": "Камʼяна стіна", "wall-dungeon": "Стіна підземелля", "wall-brick": "Цегляна стіна", "wall-wood": "Деревʼяна стіна", "wall-rock": "Скельна стіна" },
};
const OWN_LOOKS: Record<string, Partial<TileLook>> = {
  water: { isWater: true, flow: WATER_FLOW },
  "water-deep": { isWater: true, flow: WATER_FLOW },
  swamp: { isWater: true, flow: { ...WATER_FLOW, driftX: 0.03, waveSpeed: 0.15 } },
  lava: { isDifficult: true, flow: { ...WATER_FLOW, driftX: 0.04, waveSpeed: 0.12 } },
};

export const MAP_TILES: readonly MapTile[] = TILE_CATEGORIES.flatMap(({ id }) => [
  ...Object.entries(OWN_TILES[id]).map(([slug, name]) => ({ key: OWN_PREFIX + slug, category: id, widthCells: OWN_TILE_CELLS, name, look: OWN_LOOKS[slug] })),
  ...TILE_LIBRARY.filter((tile) => tile.category === id).map((tile) => ({ key: LIBRARY_TILE_PREFIX + tile.slug, category: id, widthCells: tile.widthCells, name: tile.name })),
]);
const TILE_BY_KEY = new Map(MAP_TILES.map((tile) => [tile.key, tile]));

export const findMapTile = (key: string) => TILE_BY_KEY.get(key) ?? null;
export const findTileWidthCells = (key: string) => findMapTile(key)?.widthCells ?? OWN_TILE_CELLS;

export const isNaturalTile = (key: string) => NATURAL.has(findMapTile(key)?.category ?? "grass");
export const buildDefaultLook = (key: string): TileLook => buildTileLook(key, { isShuffled: isNaturalTile(key), ...findMapTile(key)?.look });

export const buildTileTextureUrl = (key: string) => `${key.startsWith(OWN_PREFIX) ? "" : SAME_ORIGIN_MEDIA}/${buildMediaObjectKey(key, "full")}`;
export const buildTilePreviewUrl = (key: string, size: MediaImageSize = "thumbnail") => (key.startsWith(OWN_PREFIX) ? `/${buildMediaObjectKey(key, size)}` : buildMediaImageUrl(key, size));

export const nameTile = (key: string) => findMapTile(key)?.name ?? "Своя плитка";
