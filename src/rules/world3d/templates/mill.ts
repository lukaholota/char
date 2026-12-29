import type { PropModel } from "../props";
import type { PropNode, RectHole, TerrainPaint, WallNode, WallOpening, WorldDocument, WorldNode } from "../nodes";
import type { Vec3Mm } from "../units";
import { VIGNETTES } from "../edit/vignette-sets";
import { buildVignette } from "../edit/vignettes";
import { buildTerrainTiles, findNoise, smooth } from "./terrain";

/// Рівень галереї — рівно 15 футів над залом.
export const MILL_GALLERY_MM = 4572;
const CELLAR_MM = -3000;
const ATTIC_MM = MILL_GALLERY_MM + 2900;
/// Звис нижчий за верх стіни, і схил лягає просто на неї: ті самі числа дає «Накрити дахом».
const [MILL_ROOF_DROP, MILL_GABLE, STORE_ROOF_DROP, STORE_GABLE] = [336, 4042, 244, 2882];
const WEST = -11_600;
const EAST = -400;
const NORTH = -11_600;
const SOUTH = 1600;
const MID_X = (WEST + EAST) / 2;
const MID_Z = (NORTH + SOUTH) / 2;
const EAST_BANK = 1400;
const TOWER: [number, number] = [26_000, -17_000];
const TOWER_BASE = 3200;

const findRiverCenter = (z: number) => 4600 + 1100 * Math.sin(z / 8300);

function findMillGround(x: number, z: number): number {
  const ravine = smooth(4000, 9000, z);
  const river = Math.abs(x - findRiverCenter(z));
  const bed = -2300 - ravine * 8400;
  const west = -70 + smooth(-19_000, -38_000, x) * 3800 + smooth(-18_000, -38_000, z) * 2600 * smooth(4000, -14_000, x) + findNoise(x, z, 5200) * 260 * smooth(-14_000, -24_000, x);
  const towerRise = smooth(17_000, 6000, Math.hypot(x - TOWER[0], z - TOWER[1])) * (TOWER_BASE - EAST_BANK);
  const east = EAST_BANK + towerRise + findNoise(x, z, 6100) * 420 * smooth(14_000, 20_000, x) * smooth(4000, 9000, Math.hypot(x - TOWER[0], z - TOWER[1]));
  const bank = x < findRiverCenter(z) ? west : east;
  /// Берег ламаний і з мілиною; біля колеса й мосту він лишається рівним — там стоять опори.
  const isEast = x > findRiverCenter(z);
  const wild = isEast ? smooth(1900, 6500, Math.abs(z - 15_000)) : smooth(4000, 8000, Math.abs(z + 5000)) * smooth(2200, 7500, Math.abs(z - 15_000));
  /// Під двором мілини немає: там колесо й глибина.
  const slope = isEast ? wild : wild * smooth(9000, 14_000, Math.abs(z + 2000));
  const ragged = (findNoise(z, isEast ? 9000 : -9000, 3900) * 700 * (0.3 + slope * (0.7 + ravine * 2)) + findNoise(z, isEast ? 4000 : -4000, 1900) * 260 * (0.3 + slope * 0.4)) * wild;
  const edge = 3500 + ravine * 1300 - ragged;
  const shelf = 1300 + Math.max(0, findNoise(z, isEast ? 0 : 5000, 5200)) * 1500 * slope + ravine * 1400 * slope;
  /// Мілина піднімається полого, а сам берег лишається кручею: пішки з річки не вийти ніде.
  const shoal = 0.28 * slope;
  return bed + (bank - bed) * (shoal * smooth(Math.max(700, edge - shelf), edge, river) + (1 - shoal) * smooth(edge - 1300 + slope * 800 - ravine * 1700, edge + 900 - ravine * 700, river));
}

const isNear = (x: number, z: number, points: readonly [number, number][], reach: number) =>
  points.slice(1).some(([toX, toZ], index) => {
    const [fromX, fromZ] = points[index];
    const share = Math.min(1, Math.max(0, ((x - fromX) * (toX - fromX) + (z - fromZ) * (toZ - fromZ)) / ((toX - fromX) ** 2 + (toZ - fromZ) ** 2)));
    return Math.hypot(x - fromX - (toX - fromX) * share, z - fromZ - (toZ - fromZ) * share) < reach;
  });

const ROAD: readonly [number, number][] = [[-40_000, 7000], [-26_000, 5600], [-15_000, 4900], [-2500, 5000], [-2400, 14_000], [-1500, 15_000]];
const EAST_ROAD: readonly [number, number][] = [[12_000, 15_000], [18_000, 9000], [21_000, -6000], [24_500, -12_500]];

const YARD_PATH: readonly [number, number][] = [[-19_400, 7200], [-17_600, 4600], [-13_800, 5000]];
const LITTER: Partial<Record<PropModel, { paint: TerrainPaint; reach: number }>> = { oak: { paint: "autumn", reach: 6200 }, birch: { paint: "autumn", reach: 4800 }, pine: { paint: "earth", reach: 2000 } };

/// Звідки вітер ще доносить листя.
const DRIFT = 16_000;

/// Під листяними лежить листя, під соснами — гола земля з хвоєю, а далі вітер лишає латки, що рідшають із відстанню.
function findLitter(x: number, z: number): TerrainPaint | null {
  let nearest = DRIFT;
  for (const [model, treeX, treeZ, scale] of TREES) {
    const litter = LITTER[model];
    if (!litter) continue;
    const away = Math.hypot(x - treeX * 1000, z - treeZ * 1000);
    if (away < litter.reach * scale * (1 + findNoise(x, z, 1700) * 0.55)) return litter.paint;
    if (litter.paint === "autumn") nearest = Math.min(nearest, away);
  }
  return findNoise(x, z, 2600) > 0.16 + (nearest / DRIFT) * 0.5 ? "autumn" : null;
}

/// Віз розвантажують праворуч від дверей; колії лишаються там, де бруківку збили колеса.
const WORK_SPOT: [number, number] = [-2500, 4050];
/// Де сценка ставить їх сама, віз і стос мішків забирають розбіг для стрибка через річку.
const YARD_SPOTS: Readonly<Record<string, { x: number; z: number; yaw?: number }>> = { "yard-work-1": { x: -5200, z: 7150, yaw: 180 }, "yard-work-9": { x: -200, z: 6000 } };
const CART_TRACK: readonly [number, number][] = [[-15_000, 4900], [-9000, 5900], [-3000, 5500]];
/// Мішки зважують при дверях: борошно висипається на бруківку коло ваг.
const FLOUR_SPOT: readonly [number, number] = [-2900, 4500];

function findYardPaint(x: number, z: number): TerrainPaint {
  const ragged = findNoise(x, z, 1300);
  if (Math.hypot(x - FLOUR_SPOT[0], z - FLOUR_SPOT[1]) < 1250 + ragged * 300) return "salt";
  if (isNear(x, z, CART_TRACK, 1050 + ragged * 200)) return "earth";
  const isByDoor = Math.abs(x + 5400) < 1500;
  return z < 2700 + ragged * 700 && !isByDoor ? "moss" : "cobble";
}

/// Крутіше за 40° гравій не втримується: лишається материнська скеля.
const STEEP = 0.84;

function findMillPaint(x: number, z: number, height: number, slope: number): TerrainPaint {
  if (height < -850 + findNoise(x, z, 1900) * 350) return z > 5000 || slope > STEEP ? "rock" : "gravel";
  if (slope > 0.95) return "rock";
  if (x > WEST - 800 && x < 0 && z > 1400 && z < 8800) return findYardPaint(x, z);
  const ragged = findNoise(x, z, 1500) * 550;
  if (isNear(x, z, ROAD, 1500 + ragged) || isNear(x, z, EAST_ROAD, 1500 + ragged) || isNear(x, z, YARD_PATH, 900 + ragged * 0.5)) return "earth";
  if (Math.abs(x - findRiverCenter(z)) < 4900 + findNoise(x, z, 2700) * 900) return "moss";
  const litter = findLitter(x, z);
  return litter ? litter : findNoise(z, x, 4600) > 0.25 ? "meadow" : "grass";
}

const meters = (x: number, y: number, z: number): Vec3Mm => [Math.round(x * 1000), Math.round(y * 1000), Math.round(z * 1000)];
const opening = (id: string, kind: WallOpening["kind"], at: number, width: number, height: number, sill = 0, extra: Partial<WallOpening> = {}): WallOpening => ({ id, kind, at, width, height, sill, ...extra });
const wall = (id: string, at: Vec3Mm, yaw: number, size: Vec3Mm, group: string, openings: WallOpening[] = [], extra: Partial<WallNode> = {}): WallNode =>
  ({ id, kind: "wall", at, yaw, size, material: "fieldstone", openings, trim: "stone", group, ...extra });
const prop = (id: string, model: PropModel, x: number, y: number, z: number, yaw = 0, scale = 1, extra: Partial<PropNode> = {}): PropNode => ({ id, kind: "prop", model, at: meters(x, y, z), yaw, scale, ...extra });
const rail = (id: string, x: number, z: number, length: number, yaw: number, group: string, y = MILL_GALLERY_MM / 1000): WallNode =>
  ({ id, kind: "wall", at: meters(x, y, z), yaw, size: [length * 1000, 1000, 100], material: "timber", openings: [], top: "rail", trim: "none", group });

const MILL = "Млин";
const STORE = "Комора";
const TOWER_GROUP = "Вежа";
const UPPER = { material: "plaster" as const, trim: "timber" as const };

/// Комин надворі, спиною до вогнища, як у «Таверні»: усередині він забрав би прохід галереєю. Верх теж із брил: готовий димар тягне в перше відкриття ще 75 КіБ.
const stack = (id: string, x: number, y: number, size: Vec3Mm, material: "fieldstone" | "ashlar", z = -2400): WorldNode => ({ id: `mill-stack-${id}`, kind: "block", at: [x, y, z], yaw: 0, size, material, shape: "box", group: MILL });

const HATCH_HOLE: RectHole = { x: -2400 - MID_X, z: -9400 - MID_Z, w: 1300, d: 1300 };
const STAIR_HOLE: RectHole = { x: -8550 - MID_X, z: -10_500 - MID_Z, w: 3300, d: 1500 };
const HALL_HOLE: RectHole = { x: -5900 - MID_X, z: -5200 - MID_Z, w: 4800, d: 5600 };

function buildMill(): WorldNode[] {
  const [width, depth] = [EAST - WEST, SOUTH - NORTH];
  const inner = 400;
  return [
    { id: "mill-cut", kind: "cut", at: [-4200, CELLAR_MM - 200, -8000], yaw: 0, size: [7360, -CELLAR_MM + 900, 6960], group: MILL },
    { id: "mill-hall", kind: "slab", at: [MID_X, 0, MID_Z], yaw: 0, size: [width - 100, 260, depth - 100], material: "slate", holes: [HATCH_HOLE], name: "Підлога залу", group: MILL, level: "ground" },
    { id: "mill-gallery", kind: "slab", at: [MID_X, MILL_GALLERY_MM, MID_Z], yaw: 0, size: [width - inner, 240, depth - inner], material: "planks", holes: [STAIR_HOLE, HALL_HOLE], name: "Галерея", group: MILL, level: "upper" },
    wall("mill-west", [WEST, 0, MID_Z], 90, [depth, MILL_GALLERY_MM, 500], MILL, [opening("w1", "window", -5200, 900, 1300, 1300), opening("w2", "window", 3000, 900, 1300, 1300)]),
    wall("mill-east", [EAST, 0, MID_Z], 90, [depth, MILL_GALLERY_MM, 500], MILL, [opening("w1", "window", -4400, 800, 1100, 1500)]),
    wall("mill-north", [MID_X, 0, NORTH], 0, [width, MILL_GALLERY_MM, 500], MILL, [opening("w1", "window", 2600, 900, 1300, 1300)]),
    wall("mill-south", [MID_X, 0, SOUTH], 0, [width, MILL_GALLERY_MM, 500], MILL, [
      opening("main", "door", 400, 1600, 2500, 0, { isOpen: true }), opening("w1", "window", -3400, 900, 1300, 1300), opening("w2", "window", 3700, 900, 1300, 1300),
    ]),
    wall("mill-upper-west", [WEST, MILL_GALLERY_MM, MID_Z], 90, [depth, 2900, 260], MILL, [opening("w1", "window", -4200, 1000, 1200, 950), opening("w2", "window", 0, 1000, 1200, 950), opening("w3", "window", 4200, 1000, 1200, 950)], UPPER),
    wall("mill-upper-east", [EAST, MILL_GALLERY_MM, MID_Z], 90, [depth, 2900, 260], MILL, [opening("w1", "window", 3800, 1000, 1200, 950)], UPPER),
    wall("mill-upper-north", [MID_X, MILL_GALLERY_MM, NORTH], 0, [width, 2900, 260], MILL, [opening("w1", "window", 2600, 1000, 1200, 950)], { ...UPPER, gable: MILL_GABLE }),
    wall("mill-upper-south", [MID_X, MILL_GALLERY_MM, SOUTH], 0, [width, 2900, 260], MILL, [opening("bridge", "door", -1600, 1200, 2150), opening("w1", "window", 2600, 1000, 1200, 950)], { ...UPPER, gable: MILL_GABLE }),
    { id: "mill-roof", kind: "roof", at: [MID_X, ATTIC_MM - MILL_ROOF_DROP, MID_Z], yaw: 90, size: [depth + 1560, 4500, width + 1560], material: "shingle", shape: "gable", name: "Дах млина", group: MILL },
    { id: "mill-stairs", kind: "stairs", at: meters(-10.65, 0, -6.75), yaw: 180, size: [1200, MILL_GALLERY_MM, 3150], material: "timber", turn: "right", rail: true, name: "Сходи на галерею", group: MILL },
    { id: "mill-hatch", kind: "hatch", at: meters(-2.4, 0, -9.4), yaw: 0, size: [1300, 90, 1300], material: "darkwood", isOpen: true, name: "Люк до погреба", group: MILL },
    { id: "cellar-ladder", kind: "ladder", at: [-2400, CELLAR_MM, -9850], yaw: 180, size: [620, -CELLAR_MM, 160], material: "timber", name: "Драбина в погріб", group: MILL },
    { id: "cellar-floor", kind: "slab", at: meters(-4.2, CELLAR_MM / 1000, -8), yaw: 0, size: [6800, 200, 6600], material: "cobble", holes: [], name: "Погріб", group: MILL, level: "cellar" },
    wall("cellar-west", meters(-7.7, CELLAR_MM / 1000, -8), 90, [6600, 2740, 400], MILL),
    wall("cellar-east", meters(-0.7, CELLAR_MM / 1000, -8), 90, [6600, 2740, 400], MILL),
    wall("cellar-north", meters(-4.2, CELLAR_MM / 1000, -11.3), 0, [7400, 2740, 400], MILL),
    wall("cellar-south", meters(-4.2, CELLAR_MM / 1000, -4.7), 0, [7400, 2740, 400], MILL),
    rail("rail-west", -8.35, -5.2, 5.7, 90, MILL), rail("rail-east", -3.45, -5.2, 5.7, 90, MILL),
    rail("rail-north", -5.9, -8.05, 4.9, 0, MILL), rail("rail-south", -5.9, -2.35, 4.9, 0, MILL), rail("rail-stairs", -8.5, -9.7, 3.1, 0, MILL),
    { id: "post-1", kind: "block", at: meters(-8.45, 0, -2.3), yaw: 0, size: [280, 4330, 280], material: "darkwood", shape: "box", group: MILL },
    { id: "post-2", kind: "block", at: meters(-3.35, 0, -2.3), yaw: 0, size: [280, 4330, 280], material: "darkwood", shape: "box", group: MILL },
    { id: "post-3", kind: "block", at: meters(-3.35, 0, -8.1), yaw: 0, size: [280, 4330, 280], material: "darkwood", shape: "box", group: MILL },
    prop("mill-wheel", "millWheel", 1, -1.75, -5, 0), prop("mill-gear", "gearShaft", -1.5, 0, -5, 0), prop("mill-stone", "millstone", -3.6, 0, -4.6), prop("mill-hopper", "hopper", -1.5, MILL_GALLERY_MM / 1000, -6.4),
    stack("base", -12_300, -400, [1000, 3800, 1800], "fieldstone"), stack("shoulder", -12_250, 3340, [900, 240, 1420], "ashlar"), stack("shaft", -12_110, 3580, [760, 5600, 1000], "fieldstone"),
    stack("cap", -12_110, 9180, [940, 150, 1180], "ashlar"), stack("foot-north", -12_110, 9330, [560, 330, 200], "fieldstone", -2700),
    stack("foot-south", -12_110, 9330, [560, 330, 200], "fieldstone", -2100), stack("lid", -12_110, 9660, [700, 110, 940], "ashlar"),
    prop("mill-hearth", "hearth", -10.75, 0, -2.4, 270), prop("mill-table", "table", -9, 0, 0, 0), prop("mill-bench", "bench", -9, 0, 0.75), prop("mill-chair", "chair", -9.2, 0, -0.75, 180),
    prop("mill-sacks-1", "sackPile", -1.55, 0, 0.6, 90), prop("mill-sacks-2", "sackPile", -3.5, 0, -10.5), prop("mill-sack-3", "sack", -4.7, 0, -10.6, 35), prop("mill-basket", "basket", -2.9, 0, 0.9, 20),
    prop("gallery-bed", "bed", -10.6, MILL_GALLERY_MM / 1000, 0.1, 180), prop("gallery-chest", "chest", -9.2, MILL_GALLERY_MM / 1000, 0.9, 180), prop("gallery-rug", "rug", -5.8, MILL_GALLERY_MM / 1000, -0.4),
    prop("gallery-crate-1", "crate", -1.2, MILL_GALLERY_MM / 1000, -10.6, 12), prop("gallery-crate-2", "crate", -2.15, MILL_GALLERY_MM / 1000, -10.7, -8, 0.85), prop("gallery-sack", "sack", -1.1, MILL_GALLERY_MM / 1000, -9.5, 50),
    prop("cellar-barrel-1", "barrel", -6.9, CELLAR_MM / 1000, -10.4), prop("cellar-barrel-2", "barrel", -6.9, CELLAR_MM / 1000, -9.5, 20), prop("cellar-barrel-3", "barrel", -6.1, CELLAR_MM / 1000, -10.5, 60),
    prop("cellar-shelf", "shelf", -4.4, CELLAR_MM / 1000, -5.15, 180), prop("cellar-jug", "jug", -5.8, CELLAR_MM / 1000, -5.3), prop("cellar-chest", "chest", -6.8, CELLAR_MM / 1000, -5.6, 90),
    { id: "light-hearth", kind: "light", at: meters(-10.2, 0.7, -2.4), yaw: 0, style: "hearth", color: 0xff8a3c, power: 130, reach: 12_000, name: "Вогнище", group: MILL },
    { id: "light-gallery", kind: "light", at: meters(-10.4, 6.2, -5), yaw: 0, style: "lantern", color: 0xffb765, power: 95, reach: 10_000, name: "Ліхтар на галереї", group: MILL },
    { id: "light-hall", kind: "light", at: meters(-3.1, 2.9, -2.6), yaw: 0, style: "lantern", color: 0xffa95a, power: 60, reach: 9000, name: "Ліхтар у залі", group: MILL },
    { id: "light-cellar", kind: "light", at: meters(-5.6, -1.9, -5.4), yaw: 0, style: "candle", color: 0xffa04e, power: 26, reach: 7000, name: "Свічка в погребі", group: MILL },
    { id: "zone-mill", kind: "zone", at: [MID_X, -3200, MID_Z], yaw: 0, size: [width, 14_000, depth], use: "interior", name: "Млин", group: MILL },
  ];
}

function buildStore(): WorldNode[] {
  const [x, z, w, d] = [-9, 13.2, 7.6, 8.4];
  const upper = MILL_GALLERY_MM / 1000;
  const [west, east, north, south] = [x - w / 2, x + w / 2, z - d / 2, z + d / 2];
  return [
    { id: "store-floor", kind: "slab", at: meters(x, 0, z), yaw: 0, size: [w * 1000 - 100, 260, d * 1000 - 100], material: "planks", holes: [], name: "Підлога комори", group: STORE, level: "ground" },
    { id: "store-loft", kind: "slab", at: meters(x, upper, z), yaw: 0, size: [w * 1000 - 300, 220, d * 1000 - 300], material: "planks", holes: [{ x: 2600, z: 2600, w: 1300, d: 1300 }], name: "Горище комори", group: STORE, level: "upper" },
    wall("store-west", meters(west, 0, z), 90, [d * 1000, MILL_GALLERY_MM, 400], STORE, [opening("w1", "window", 0, 800, 900, 1600)], { material: "brick" }),
    wall("store-east", meters(east, 0, z), 90, [d * 1000, MILL_GALLERY_MM, 400], STORE, [opening("gate", "door", 0, 2200, 2700)], { material: "brick" }),
    wall("store-north", meters(x, 0, north), 0, [w * 1000, MILL_GALLERY_MM, 400], STORE, [opening("door", "door", -1700, 1300, 2300)], { material: "brick" }),
    wall("store-south", meters(x, 0, south), 0, [w * 1000, MILL_GALLERY_MM, 400], STORE, [], { material: "brick" }),
    wall("store-upper-north", meters(x, upper, north), 0, [w * 1000, 2300, 240], STORE, [opening("bridge", "arch", 1400, 1200, 2100)], { material: "darkwood", trim: "timber", gable: STORE_GABLE }),
    wall("store-upper-south", meters(x, upper, south), 0, [w * 1000, 2300, 240], STORE, [opening("w1", "window", 0, 900, 1000, 900)], { material: "darkwood", trim: "timber", gable: STORE_GABLE }),
    wall("store-upper-west", meters(west, upper, z), 90, [d * 1000, 2300, 240], STORE, [], { material: "darkwood", trim: "timber" }),
    wall("store-upper-east", meters(east, upper, z), 90, [d * 1000, 2300, 240], STORE, [opening("w1", "window", 0, 900, 1000, 900)], { material: "darkwood", trim: "timber" }),
    { id: "store-roof", kind: "roof", at: meters(x, upper + 2.3 - STORE_ROOF_DROP / 1000, z), yaw: 90, size: [d * 1000 + 1240, 3250, w * 1000 + 1240], material: "thatch", shape: "gable", name: "Дах комори", group: STORE },
    { id: "store-ladder", kind: "ladder", at: meters(x + 2.6, 0, z + 2.2), yaw: 180, size: [620, MILL_GALLERY_MM, 160], material: "timber", name: "Драбина комори", group: STORE },
    { id: "foot-bridge", kind: "bridge", at: meters(-7.6, upper, (SOUTH / 1000 + north) / 2), yaw: 0, size: [1300, 140, north * 1000 - SOUTH + 500], style: "rope", rise: -180, name: "Навісний місток" },
    prop("store-crate-1", "crate", west + 0.8, 0, south - 0.9), prop("store-crate-2", "crate", west + 1.75, 0, south - 0.85, 14), prop("store-crate-3", "crate", west + 0.95, 0.8, south - 0.9, 24, 0.8), prop("store-cart", "cart", x - 0.3, 0, z + 1.6, 78),
    prop("store-hay", "sackPile", x - 2.3, upper, z + 2.8, 10), prop("store-barrel", "barrel", x + 0.6, upper, z + 3.3),
    { id: "light-store", kind: "light", at: meters(x + 0.4, 3.1, z - 1.2), yaw: 0, style: "lantern", color: 0xffb060, power: 45, reach: 8000, name: "Ліхтар комори", group: STORE },
    { id: "zone-store", kind: "zone", at: meters(x, -0.3, z), yaw: 0, size: [w * 1000, 10_500, d * 1000], use: "interior", name: "Комора", group: STORE },
  ];
}

function buildTower(): WorldNode[] {
  const [x, z] = [TOWER[0] / 1000, TOWER[1] / 1000];
  const base = TOWER_BASE / 1000;
  const floor = (id: string, y: number, holes: RectHole[]): WorldNode => ({ id, kind: "slab", at: meters(x, y, z), yaw: 0, size: [5600, 260, 5600], material: "planks", holes, name: "Ярус вежі", group: TOWER_GROUP });
  const side = (id: string, dx: number, dz: number, yaw: number, openings: WallOpening[]) =>
    wall(id, meters(x + dx, base, z + dz), yaw, [6000, 9400, 600], TOWER_GROUP, openings, { material: "ashlar", top: "crenels" });
  return [
    { id: "tower-floor", kind: "slab", at: meters(x, base + 0.05, z), yaw: 0, size: [5900, 500, 5900], material: "cobble", holes: [], name: "Низ вежі", group: TOWER_GROUP },
    floor("tower-mid", base + 4.2, [{ x: 1900, z: 1900, w: 1300, d: 1300 }]), floor("tower-top", base + 8.4, [{ x: -1900, z: -1900, w: 1300, d: 1300 }]),
    side("tower-south", 0, 3, 0, [opening("door", "arch", 0, 1300, 2400), opening("slit", "arch", 1700, 350, 1200, 5400)]), side("tower-north", 0, -3, 0, [opening("slit", "arch", 0, 350, 1200, 5400)]),
    side("tower-west", -3, 0, 90, [opening("slit", "arch", 0, 350, 1200, 5400)]), side("tower-east", 3, 0, 90, []),
    { id: "tower-ladder-1", kind: "ladder", at: meters(x + 1.9, base + 0.05, z + 1.45), yaw: 180, size: [620, 4150, 160], material: "timber", group: TOWER_GROUP },
    { id: "tower-ladder-2", kind: "ladder", at: meters(x - 1.9, base + 4.2, z - 1.45), yaw: 0, size: [620, 4200, 160], material: "timber", group: TOWER_GROUP },
    prop("tower-brazier", "brazier", x + 1.2, base + 8.4, z + 1.2), prop("tower-bones", "bones", x - 1.4, base + 0.05, z + 1.1, 40), prop("tower-column", "column", x - 5, base - 0.15, z + 4.4, 20),
    { id: "light-tower", kind: "light", at: meters(x + 1.2, base + 9.7, z + 1.2), yaw: 0, style: "bare", color: 0xff9550, power: 110, reach: 14_000, name: "Жаровня вежі", group: TOWER_GROUP },
    { id: "zone-tower", kind: "zone", at: meters(x, base, z), yaw: 0, size: [6000, 8600, 6000], use: "interior", name: "Вежа", group: TOWER_GROUP },
  ];
}

/// Дерева стоять гуртами: сосни на північному схилі, дубняк із березами при дорозі, вільні галявини між ними.
const TREES: readonly [PropModel, number, number, number][] = [
  ["pine", -30, -14, 1.1], ["pine", -27.4, -17.2, 0.9], ["pine", -33, -18.6, 1.2], ["pine", -29.6, -21.8, 1], ["pine", -25.2, -24, 1.15], ["pine", -33.6, -25.4, 1.05], ["oak", -21.4, -14.6, 1.05], ["birch", -23.8, -10.6, 0.9],
  ["oak", -26.6, 15.6, 1.1], ["birch", -22.6, 17.8, 1], ["birch", -21.2, 20.2, 0.85], ["birch", -24.4, 21.4, 1.05], ["oak", -31, 20.4, 1], ["birch", -29.4, 11.8, 0.9], ["oak", -16.6, 30.4, 0.95], ["birch", -13, 28.4, 1.05], ["birch", -11.4, 31.2, 0.85],
  ["deadTree", -5, 27, 1], ["oak", 17, 25, 1.05], ["birch", 14.2, 28.4, 0.95], ["pine", 26, 21.6, 1.1], ["pine", 28.8, 25, 1.2], ["pine", 31.4, 20.6, 0.9], ["birch", 29, 3, 0.9], ["oak", 33.4, -1.6, 1], ["pine", 33, -28, 1.15], ["pine", 29.8, -31, 0.95], ["deadTree", 19, -24, 1.1], ["birch", 15, -20, 0.9],
  ["oak", -17.4, -9, 0.95], ["birch", -17.6, 17, 0.9],
];

function buildSurroundings(): WorldNode[] {
  const ground = (x: number, z: number) => Math.round(findMillGround(x * 1000, z * 1000)) / 1000;
  const onGround = (id: string, model: PropModel, x: number, z: number, yaw = 0, scale = 1) => prop(id, model, x, ground(x, z), z, yaw, scale);
  const bushes: [PropModel, number, number][] = [["bush", -16, -6], ["bush", -14.2, 10.5], ["fern", -15.2, -12], ["bush", -22, 12], ["fern", -21, -7], ["bush", 15, 20], ["bush", 21, 13], ["fern", 13.5, -9], ["bush", 17, -13], ["fern", 24, 24], ["mushrooms", -19, -10], ["stones", -14, 24], ["stones", 16, 2], ["bush", -28, 21], ["fern", -25, -17], ["bush", 30, -6], ["fern", -28.6, -15.4], ["fern", -31, -19.8], ["bush", -23, -18.4], ["fern", -27.4, -21], ["bush", -24.6, 14.2], ["fern", -23.4, 19.6], ["bush", -28.6, 18.2], ["bush", -14.6, 31.8], ["bush", 18.6, 27.6], ["fern", 28.4, 22.4], ["bush", 31.2, 0.6]];
  return [
    { id: "river-upper", kind: "water", at: meters(4.6, -1, -17.6), yaw: 0, size: [10_600, 1500, 44_800], style: "river", name: "Річка" },
    { id: "river-fall", kind: "water", at: meters(5.1, -8.7, 6.2), yaw: 0, size: [8200, 7750, 500], style: "fall", name: "Водоспад" },
    { id: "river-ravine", kind: "water", at: meters(4.4, -8.7, 23), yaw: 0, size: [13_000, 2000, 34_000], style: "river", name: "Урвище" },
    { id: "stone-bridge", kind: "bridge", at: meters(5.3, -0.02, 15), yaw: 90, size: [3000, 700, 13_800], style: "stone", rise: 900, drop: EAST_BANK, name: "Кам’яний міст" },
    ...TREES.map(([model, x, z, scale], index) => onGround(`tree-${index + 1}`, model, x, z, (index * 73) % 360, scale)),
    ...bushes.map(([model, x, z], index) => onGround(`bush-${index + 1}`, model, x, z, (index * 47) % 360, 0.85 + (index % 4) * 0.12)),
    ...[[-0.2, -16], [0.1, -20], [8.6, -9], [9, -14], [-0.4, -26], [0.45, -13], [0.35, -10.4]].map(([x, z], index) => prop(`reeds-${index + 1}`, "reeds", x, Math.max(-1.3, ground(x, z)), z, index * 40)),
    ...[[11.2, 7.5], [-1.4, 21], [12.4, 19.5], [10.6, -3], [-15.8, 2.2], [9.5, 27]].map(([x, z], index) => onGround(`boulder-${index + 1}`, "boulder", x, z, index * 58, 0.75 + (index % 3) * 0.3)),
    onGround("yard-well", "well", -13.8, 6.2), onGround("yard-firewood", "firewood", -9.6, 2.35, 0), onGround("yard-trough", "trough", -3.3, 7.9, 8), onGround("yard-cart", "cart", -17.5, 2.6, 64), onGround("yard-barrel-1", "barrel", -11, 2.5), onGround("yard-barrel-2", "barrel", -2, 2.4, 30), onGround("yard-sign", "signpost", -19.4, 7.6, 100), onGround("yard-stump", "stump", -15.6, 9.2),
    /// Робота млина, як її видно з дороги: стерті жорна й помел чекають під стінами, дрова рубають біля стосу. Стежка до дверей і середина двору вільні.
    prop("yard-old-stone", "millstone", -9.1, ground(-9.1, 8.6) + 0.7, 8.58, 0, 0.85, { tilt: { pitch: -76, roll: 0 } }),
    prop("yard-worn-stone", "millstone", -13.22, ground(-13.6, 9.75) + 0.7, 9.75, 90, 0.85, { tilt: { pitch: -76, roll: 0 } }),
    onGround("yard-sacks", "sackPile", -7.55, 8.2, 4), onGround("yard-sack", "sack", -6.45, 8.3, 20),
    onGround("yard-load", "sackPile", -13, 2.1, 12), onGround("yard-load-2", "sack", -14.15, 2.55, 50), onGround("yard-load-3", "sack", -13.2, 3, 200),
    onGround("yard-block", "stump", -10.2, 3.4, 40, 0.8),
    ...[[-17, 11.4], [-19, 11.6], [-21, 12], [-16.9, -1.2], [-19, -1.6]].map(([x, z], index) => onGround(`fence-${index + 1}`, "fence", x, z, index % 2 ? 6 : -4)),
    { id: "light-yard", kind: "light", at: meters(-5.4, 2.7, 2.15), yaw: 0, style: "lantern", color: 0xffb35c, power: 85, reach: 11_000, name: "Ліхтар над дверима" },
    { id: "bridge-post", kind: "block", at: meters(-1.9, ground(-1.9, 13) - 0.3, 13), yaw: 12, size: [150, Math.round((2.35 - ground(-1.9, 13)) * 1000), 150], material: "timber", shape: "box", name: "Стовп смолоскипа" },
    { id: "light-bridge", kind: "light", at: meters(-1.9, 2.3, 13), yaw: 0, style: "torch", color: 0xffa862, power: 80, reach: 10_000, name: "Смолоскип біля мосту" },
    { id: "zone-entrance", kind: "zone", at: meters(-20, -0.5, 5.4), yaw: 90, size: [5000, 3000, 6000], use: "entrance", name: "Дорога до млина" },
  ];
}

/// Мірошник переносить мішки: та сама сценка, що її ставить редактор.
function buildYardWork(nodes: readonly WorldNode[]): WorldNode[] {
  let count = 0;
  const [x, z] = WORK_SPOT;
  return buildVignette({ vignette: VIGNETTES.millYard, seed: 1, at: [x, findMillGround(x, z), z], yaw: 0, nodes, marks: {} }, () => `yard-work-${++count}`)
    .map((node) => {
      const spot = YARD_SPOTS[node.id];
      return spot ? { ...node, at: [spot.x, Math.round(findMillGround(spot.x, spot.z)), spot.z], yaw: spot.yaw ?? node.yaw } : node;
    });
}

/// Контрольна сцена O58: ті самі вузли, що їх створює редактор, без окремого формату чи коду відтворення.
export function buildMillWorld(): WorldDocument {
  const terrain = buildTerrainTiles({ corner: [-40_000, 0, -40_000], tiles: [2, 2], side: 40, cell: 1000, findHeight: findMillGround, findPaint: findMillPaint });
  const nodes = [...terrain, ...buildMill(), ...buildStore(), ...buildTower(), ...buildSurroundings()];
  return {
    settings: {
      hour: 18.4, weather: "rain", windPercent: 35, isUnderground: false, ground: "grass",
      levels: [{ id: "cellar", name: "Погріб", fromMm: CELLAR_MM - 300, toMm: -300 }, { id: "ground", name: "Двір і зал", fromMm: -300, toMm: MILL_GALLERY_MM - 300 }, { id: "upper", name: "Галерея", fromMm: MILL_GALLERY_MM - 300, toMm: ATTIC_MM }],
    },
    nodes: [...nodes, ...buildYardWork(nodes)],
  };
}
