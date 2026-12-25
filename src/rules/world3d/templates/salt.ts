import { applyEdits, joinEdits, type MakeId } from "../edit/document";
import { buildBridge } from "../edit/bridge";
import { CEILING_MM, findCaveHeight, findHallAway, findPassageSpot, placeVaultZone, sizeHallVault, type CaveHall, type CavePassage } from "../edit/cave";
import { createDice, scatterProps } from "../edit/scatter";
import { buildStairs, findRun } from "../edit/stairs";
import { findGroundHeight, sculptTerrain } from "../edit/terrain-brush";
import { buildWall } from "../edit/walls";
import { findPaintCode, type LightNode, PropNode, RoofNode, TerrainNode, TerrainPaint, WorldDocument, WorldNode, ZoneNode } from "../nodes";
import { buildPropLight } from "../prop-lights";
import type { PropModel } from "../props";
import type { Vec3Mm } from "../units";
import { buildTerrainTiles, findNoise } from "./terrain";

export const SALT_UPPER_MM = 2600;
const CHASM_MM = -7000;
const LAKE: Vec3Mm = [-7000, 0, 3000];
const WATER_MM = -260;
const STAIRS_FOOT: Vec3Mm = [10_750, 0, 1000];

type Hall = CaveHall & { floor: number };
type Passage = CavePassage & { floor: number };
const HALLS: readonly Hall[] = [
  { x: 0, z: 25_000, rx: 5500, rz: 4500, floor: 0 },
  { x: 0, z: 2000, rx: 14_500, rz: 9500, floor: 0 },
  { x: 21_000, z: 1000, rx: 6000, rz: 6500, floor: SALT_UPPER_MM },
  { x: 0, z: -22_000, rx: 10_000, rz: 6500, floor: SALT_UPPER_MM },
  { x: -20_000, z: -22_000, rx: 4200, rz: 4000, floor: SALT_UPPER_MM },
];
const [ENTRANCE_HALL, LAKE_HALL, CAMP_HALL, ALTAR_HALL, WEST_HALL] = HALLS;
const PASSAGES: readonly Passage[] = [
  { from: [0, 25_000], to: [1500, 8000], reach: 2100, floor: 0 },
  { from: [0, 0], to: [0, -9500], reach: 3200, floor: 0 },
  { from: [0, -15_500], to: [0, -20_000], reach: 3200, floor: SALT_UPPER_MM },
  { from: [-8000, -22_000], to: [-18_000, -22_000], reach: 1500, floor: SALT_UPPER_MM },
];
const CHASM = { north: -15_600, south: -9400, halfLength: 13_000 };

const listFloors = (x: number, z: number) => [
  ...HALLS.map((hall) => ({ floor: hall.floor, away: findHallAway(hall, x, z) })),
  ...PASSAGES.map((passage) => ({ floor: passage.floor, away: findPassageSpot(passage, x, z).away })),
];
const findNearestFloor = (x: number, z: number) => listFloors(x, z).reduce((best, next) => (next.away < best.away ? next : best));
/// Скеля підходить під верхню сходинку й сходить від неї уступом: урвище по краю клітинок читалося б драбинкою.
/// Північний край іде навскоси, уздовж діагоналі клітинок, а південний — рівно до стіни: навскоси він ламався б сходинками.
const SHOULDER_FALL = 1.2;
const findShoulder = (x: number, z: number) => {
  const deep = x - STAIRS_FOOT[0] - findRun(SALT_UPPER_MM, "none");
  const beside = STAIRS_FOOT[2] - z - 1000 - Math.max(0, deep);
  return SALT_UPPER_MM - Math.hypot(Math.max(0, -deep, deep - 2000), Math.max(0, beside)) * SHOULDER_FALL;
};
const isChasm = (x: number, z: number) => z > CHASM.north && z < CHASM.south && Math.abs(x) < CHASM.halfLength;

function findSaltGround(x: number, z: number): number {
  if (isChasm(x, z)) return CHASM_MM + Math.round(findNoise(x, z, 2600) * 300);
  const { floor, away } = findNearestFloor(x, z);
  return Math.max(findShoulder(x, z), findCaveHeight(x, z, floor, away));
}

function findSaltPaint(x: number, z: number, height: number, slope: number): TerrainPaint {
  if (height < -2000) return "rock";
  if (slope > 0.3 && height < findNearestFloor(x, z).floor + 1500) return slope > 0.6 ? "rock" : "gravel";
  if (slope > 0.7) return findNoise(x, z, 2600) > -0.15 ? "salt" : "rock";
  if (height > CEILING_MM - 2000) return "rock";
  const isWallFoot = findNearestFloor(x, z).away > -500 + findNoise(x, z, 1700) * 700;
  return isWallFoot ? "gravel" : "salt";
}

const createNumbers = (): MakeId => {
  const next = new Map<string, number>();
  return (kind) => {
    next.set(kind, (next.get(kind) ?? 0) + 1);
    return `salt-${kind}-${next.get(kind)}`;
  };
};
const prop = (id: string, model: PropModel, at: Vec3Mm, yaw = 0, scale = 1, extra: Partial<PropNode> = {}): PropNode => ({ id: `salt-${id}`, kind: "prop", model, at, yaw, scale, ...extra });
const light = (id: string, style: LightNode["style"], at: Vec3Mm, color: number, power: number, reach: number, name: string): LightNode => ({ id: `salt-light-${id}`, kind: "light", style, at, yaw: 0, color, power, reach, name });
const zone = (id: string, use: ZoneNode["use"], at: Vec3Mm, size: Vec3Mm, name: string, isSecret = false): ZoneNode => ({ id: `salt-zone-${id}`, kind: "zone", use, at, yaw: 0, size, name, ...(isSecret && { isSecret }) });

/// Друга сцена зібрана тими самими операціями, що й руками в редакторі: пензлі, міст, сходи, стіна з дверима й насадження.
export function buildSaltWorld(): WorldDocument {
  const makeId = createNumbers();
  const ground = wetGround(levelUnderPlates(digLake(buildTerrainTiles({ corner: [-32_000, 0, -32_000], tiles: [2, 2], side: 32, cell: 1000, findHeight: findSaltGround, findPaint: findSaltPaint }))));
  const empty: WorldDocument = {
    settings: {
      hour: 12, weather: "clear", windPercent: 0, isUnderground: true, ground: "rock",
      levels: [{ id: "salt-lower", name: "Нижня зала", fromMm: -1500, toMm: SALT_UPPER_MM - 300 }, { id: "salt-upper", name: "Верхні зали", fromMm: SALT_UPPER_MM - 300, toMm: CEILING_MM }],
    },
    nodes: ground,
  };
  const furniture = furnish(ground);
  const built = applyEdits(empty, joinEdits({ put: [...buildCrossings(), buildRockArch()] }, { put: buildSecretWall(makeId) }, { put: [...furniture, ...crustShore(ground, furniture)] }, { put: [...raiseVaults(), ...lineWalls("lake", LAKE_HALL, ground)] }));
  const grown = applyEdits(built, { put: growSalt(built.nodes, ground, makeId) });
  return applyEdits(grown, { put: [...PLATES, ...strewRubble(ground, grown.nodes)] });
}

/// Берег: чаша, дві затоки й рукав, а поміж них скеля заходить у воду мисом. Схили пологіші за скельні, інакше берег стає гранчастим урвищем.
const SHORE: readonly { center: Vec3Mm; radius: number; hardness: number }[] = [
  { center: [-8300, -1500, 2700], radius: 5000, hardness: 0.42 },
  { center: [-9700, -1200, 5900], radius: 2900, hardness: 0.3 },
  { center: [-4600, -1200, -400], radius: 3200, hardness: 0.3 },
  { center: [-4500, -1200, 5700], radius: 3300, hardness: 0.3 },
  { center: [-3400, 50, 2500], radius: 3100, hardness: 0.05 },
  /// Вир посередині глибший за зріст: тут пливуть, а довкола лишається брід.
  { center: [-8700, -1960, 2700], radius: 2500, hardness: 0.5 },
];

function digLake(tiles: TerrainNode[]): TerrainNode[] {
  return SHORE.reduce((ground, { center, radius, hardness }) => {
    const shaped = sculptTerrain(ground, "flatten", { center, radius, hardness, strength: 1000 });
    return ground.map((tile) => shaped.find(({ id }) => id === tile.id) ?? tile);
  }, tiles);
}

const FLOOR_WAVE_MM = 120;
/// Хвилі підлоги сховали б уступ заввишки 3–5 см. Підніжжя стін лишається як було: воно вирішує, де ходять.
function levelUnderPlates(tiles: TerrainNode[]): TerrainNode[] {
  return tiles.map((tile) => ({
    ...tile,
    heights: tile.heights.map((height, index) => {
      const [x, z] = [tile.at[0] + (index % (tile.columns + 1)) * tile.cell, tile.at[2] + Math.floor(index / (tile.columns + 1)) * tile.cell];
      const isUnder = PLATES.some(({ at, scale }) => Math.hypot(at[0] - x, at[2] - z) < 2600 * scale);
      return isUnder && Math.abs(tile.at[1] + height) < FLOOR_WAVE_MM ? 0 - tile.at[1] : height;
    }),
  }));
}

/// Під натіками крапає, тож ґрунт там багнистий. Берег — камінь: мокрим його робить шейдер води, а на темному багні не видно ніг героя.
const DRIPS: readonly { at: [number, number]; reach: number }[] = [{ at: [-9000, -4000], reach: 1700 }, { at: [9500, -3800], reach: 1500 }];

/// Ходять завжди тим самим: від входу до мосту й відгалуженням сходами до табору. Там тріщини затерто пилом.
const TRAILS: readonly Pick<CavePassage, "from" | "to">[] = [
  { from: [900, 19_000], to: [1700, 8000] }, { from: [1700, 8000], to: [1900, 1200] }, { from: [1900, 1200], to: [0, -9000] }, { from: [1900, 1200], to: [11_500, 1000] }, { from: [13_500, 1000], to: [21_600, 1000] },
];
const findNearestTrail = (x: number, z: number) => Math.min(...TRAILS.map((trail) => findPassageSpot({ ...trail, reach: 0 }, x, z).away));
/// Стежку протоптано, а не прокладено за лінійкою.
const bendTrail = (x: number, z: number) => [x + findNoise(z, 0, 3000) * 2200, z + findNoise(x, 0, 3700) * 1400] as const;

function wetGround(tiles: TerrainNode[]): TerrainNode[] {
  return tiles.map((tile) => ({
    ...tile,
    paint: [...tile.paint].map((code, index) => {
      const [x, z] = [tile.at[0] + ((index % tile.columns) + 0.5) * tile.cell, tile.at[2] + (Math.floor(index / tile.columns) + 0.5) * tile.cell];
      const height = findGroundHeight(tiles, x, z)!;
      const isTrodden = Math.abs(height - findNearestFloor(x, z).floor) < 200 && findNearestTrail(...bendTrail(x, z)) < 760 + findNoise(x, z, 2100) * 180;
      const isShore = Math.hypot(x - LAKE[0], z - LAKE[2]) < 9000 && height > WATER_MM - 500 && height < WATER_MM + 190 + findNoise(x, z, 3000) * 60;
      if (DRIPS.some(({ at, reach }) => Math.hypot(x - at[0], z - at[1]) < reach)) return findPaintCode("mud");
      if (isShore) return findPaintCode("rock");
      return isTrodden ? findPaintCode("sand") : code;
    }).join(""),
  }));
}

function buildCrossings(): WorldNode[] {
  const bridge = buildBridge({ from: [0, 40, CHASM.south + 600], to: [0, SALT_UPPER_MM + 60, CHASM.north - 500], width: 1700, style: "rope", rise: 0 }, "salt-bridge")!;
  return [
    { ...bridge, name: "Підвісний міст" },
    { ...buildStairs({ at: STAIRS_FOOT, yaw: 90, width: 2200, rise: SALT_UPPER_MM, turn: "none", material: "salt", hasRail: false }, "salt-stairs"), isSolid: true, name: "Витесані сходи" },
    { id: "salt-ladder", kind: "ladder", at: [5200, CHASM_MM, CHASM.south - 400], yaw: 0, size: [620, -CHASM_MM, 160], material: "timber", name: "Драбина з провалля" },
    { id: "salt-lake", kind: "water", at: [LAKE[0], WATER_MM, LAKE[2]], yaw: 0, size: [12_400, 1800, 12_400], style: "still", name: "Соляне озеро" },
  ];
}

/// Головна дорога до мосту йде крізь скелю. Кінці стоять у схилах, а середина — в зоні провалля: із зали арку видно на повну висоту. Проріз вищий за великого героя, бо одразу за ним міст іде вгору.
const ARCH_Z = -7600;
function buildRockArch(): WorldNode {
  const wall = buildWall("salt-arch", -500, [-6600, ARCH_Z], [6600, ARCH_Z], { height: 6200, thickness: 2200, material: "rock" }, { name: "Скельна арка" });
  return { ...wall, openings: [{ id: "salt-arch-gap", kind: "arch", at: 0, width: 3800, height: 3900, sill: 0 }] };
}

/// Прохід до схованки замуровано: двері в ньому гравець бачить суцільною стіною.
function buildSecretWall(makeId: MakeId): WorldNode[] {
  const wall = buildWall("salt-secret-wall", SALT_UPPER_MM - 200, [-12_000, -25_000], [-12_000, -19_000], { height: 5200, thickness: 600, material: "salt" }, { name: "Глуха стіна" });
  return [{ ...wall, openings: [{ id: makeId("opening"), kind: "door", at: 0, width: 1100, height: 2100, sill: 200, isSecret: true }] }];
}

/// Склепіння заходять одне за одне, тому неба між залами не видно. Верхні зали йдуть першими: спільне місце над сходами належить їм, а не озерній залі під ними.
const raiseVaults = (): WorldNode[] => [
  /// Край табору — за майданчиком сходів: сходи відкриваються згори разом з озерною залою, а не ховаються під чужою стелею.
  ...raiseVault("camp", [23_300, SALT_UPPER_MM + 3400, CAMP_HALL.z], [13_200, 2200, 19_300], SALT_UPPER_MM - 2300, "Склепіння над табором"),
  ...coverHall("west", WEST_HALL, 2700, 1400, "Західне склепіння"),
  ...coverHall("altar", ALTAR_HALL, 3800, 2200, "Склепіння над вівтарем"),
  ...raiseVault("chasm", [0, 6000, (CHASM.north + CHASM.south) / 2], [32_000, 1700, 9200], CHASM_MM, "Склепіння над проваллям"),
  ...coverHall("entrance", ENTRANCE_HALL, 4300, 1700, "Склепіння вхідної зали"),
  /// Хід живе в зоні озерної зали: окремо його склепіння лишалося б чорною брилою перед відкритою залою. Край на рівні стелі зали, інакше над ним зяє щілина.
  buildVault("tunnel", [500, 5200, 17_400], [10_000, 800, 6000], "Склепіння ходу"),
  ...coverHall("lake", LAKE_HALL, 5200, 3600, "Склепіння озерної зали", 5600),
];

function coverHall(id: string, hall: Hall, foot: number, rise: number, name: string, southward = 0): WorldNode[] {
  const [{ x, z, floor }, [width, depth]] = [hall, sizeHallVault(hall)];
  return raiseVault(id, [x, floor + foot, z], [width, rise, depth], floor - 2300, name, southward);
}

const buildVault = (id: string, at: Vec3Mm, size: Vec3Mm, name: string): RoofNode => ({ id: `salt-vault-${id}`, kind: "roof", shape: "vault", at, yaw: 0, size, material: "rock", name });

/// southward — на скільки зона склепіння заходить у хід.
function raiseVault(id: string, at: Vec3Mm, size: Vec3Mm, bottom: number, name: string, southward = 0): WorldNode[] {
  const { at: [x, y, z], size: [width, height, depth] } = placeVaultZone(at, size, bottom);
  return [buildVault(id, at, size, name), zone(`vault-${id}`, "interior", [x, y, z + southward / 2], [width, height, depth + southward], name)];
}

const STRATA_SPACING_MM = 6200;

/// Пласти й осип не мають тіла, тому стоять у схилі за краєм ходьби; де поруч хід, сходи чи провалля, стіна лишається відкритою.
function lineWalls(id: string, hall: Hall, ground: readonly TerrainNode[]): PropNode[] {
  const roll = createDice(hall.rx + hall.z);
  const between = (from: number, to: number) => from + roll() * (to - from);
  const least = Math.min(hall.rx, hall.rz);
  const count = Math.round((2 * Math.PI * Math.hypot(hall.rx, hall.rz)) / Math.SQRT2 / STRATA_SPACING_MM);
  const findRim = (angle: number, away: number) => ({ x: Math.round(hall.x + Math.sin(angle) * hall.rx * (1 + away / least)), z: Math.round(hall.z + Math.cos(angle) * hall.rz * (1 + away / least)) });
  const isRock = (angle: number, away: number) => { const { x, z } = findRim(angle, away); return !isChasm(x, z) && findNearestFloor(x, z).away > away * 0.8; };
  const stand = (name: string, model: PropModel, angle: number, away: number, reach: number, scale: number, y: number): PropNode[] => {
    if (![-reach, 0, reach].every((side) => isRock(angle + side / hall.rx, away))) return [];
    const { x, z } = findRim(angle, away);
    const facing = (Math.atan2(Math.sin(angle) / hall.rx, Math.cos(angle) / hall.rz) * 180) / Math.PI + between(-9, 9);
    return [prop(`${id}-${name}`, model, [x, y, z], Math.round(facing + 360) % 360, Math.round(scale * 100) / 100, { group: "Стіни печери" })];
  };
  /// Висота — за переднім краєм купи: по центру схил уже вищий за неї, і вона висіла б над підлогою.
  const dropHeap = (name: string, angle: number, away: number, scale: number) => {
    const toe = findRim(angle, away - 500 * scale);
    return stand(name, "rockHeap", angle, away, 700, scale, Math.round(findGroundHeight(ground, toe.x, toe.z) ?? hall.floor) - 60);
  };
  const lining = Array.from({ length: count }, (_, index) => {
    const angle = ((index + between(-0.12, 0.12)) / count) * Math.PI * 2;
    const beside = angle + ((0.5 + between(-0.08, 0.08)) / count) * Math.PI * 2;
    return [
      ...stand(`strata-${index}`, "rockStrata", angle, between(850, 1050), 2300, between(1.45, 1.8), hall.floor - Math.round(between(0, 500))),
      ...stand(`ledge-${index}`, "rockLedge", beside, between(900, 1150), 1200, between(1, 1.5), hall.floor + 200),
      ...stand(`brow-${index}`, "rockLedge", beside + between(-0.1, 0.1), between(1600, 1900), 1200, between(1.3, 1.7), hall.floor + Math.round(between(2900, 3500))),
      ...dropHeap(`heap-${index}`, angle + between(0.1, 0.35) / count * Math.PI * 2, between(700, 900), between(0.8, 1.35)),
    ];
  }).flat();
  const scree = Array.from({ length: count * 2 }, (_, index) => dropHeap(`scree-${index}`, ((index + between(-0.3, 0.3)) / count) * Math.PI, between(700, 850), between(1, 1.6))).flat();
  return [...lining, ...scree];
}

/// x, z, поворот, розмір: брили на кінчику мису й на косі між затоками.
const LAKE_STONES = [[-5100, 3250, 20, 0.9], [-4700, 1700, 140, 0.6], [-7100, 7300, 250, 0.75]] as const;
/// Дрібне каміння на межах гравію й солі.
const PEBBLES = [[600, 1900, 40, 0.45], [4300, -900, 200, 0.55], [3900, 9800, 110, 0.6], [6200, 10_300, 320, 0.4], [-5600, -5700, 75, 0.5]] as const;

function furnish(ground: readonly TerrainNode[]): WorldNode[] {
  const place = (x: number, z: number, above = 0): Vec3Mm => [x, Math.round(findGroundHeight(ground, x, z) ?? 0) + above, z];
  const altar = prop("altar", "altar", place(0, -25_500), 180, 1.1);
  return [
    zone("entrance", "entrance", [0, -400, 25_500], [6000, 3000, 5000], "Вхід до печер"),
    zone("chasm", "danger", [0, CHASM_MM - 300, -12_500], [24_000, 6500, 6200], "Провалля"),
    zone("lake", "difficult", [LAKE[0], -2350, LAKE[2]], [11_000, 2200, 11_000], "Густа ропа"),
    zone("cache", "note", [-20_000, SALT_UPPER_MM - 300, -22_000], [7000, 3000, 7000], "Схованка солеварів: двері відчиняє важіль за вівтарем", true),
    altar, { ...buildPropLight(altar, "salt-light-altar-candles")!, name: "Свічки на вівтарі" }, prop("statue", "statue", place(0, -27_000), 0, 1.1),
    /// Жаровні стоять попереду вівтаря: врівень із ним вогонь лише ковзав би по передній грані, і вона лишалася б чорною.
    prop("brazier-west", "brazier", place(-3200, -23_700)), prop("brazier-east", "brazier", place(3200, -23_700)),
    prop("column-1", "column", place(-6000, -19_500), 20), prop("column-2", "column", place(6000, -19_200), 70, 1.2), prop("bones", "bones", place(4200, -21_500), 40),
    prop("tent", "tent", place(24_300, -1900), 235), prop("campfire", "campfire", place(22_300, 900)), prop("bedroll", "bedroll", place(24_000, 1900), 70),
    prop("sacks", "sackPile", place(20_300, 5700), 10), prop("barrel", "barrel", place(21_500, 5900)), prop("crate", "crate", place(22_400, 5400), 25), prop("barrow", "wheelbarrow", place(18_100, -3100), 65),
    prop("cart", "cart", place(-2900, 24_800), 160), prop("sign", "signpost", place(2300, 21_800), 180),
    /// На розвилці: стовп між рукавами, вогонь у підніжжі сходів, смолоскип в арці перед мостом.
    prop("fork-sign", "signpost", place(3300, -700), 20), prop("brazier-stairs", "brazier", place(10_400, -900)),
    light("stairs", "hearth", place(10_400, -900, 1250), 0xff8a3c, 25, 6000, "Жаровня біля сходів"),
    prop("chest", "chest", place(-21_600, -22_000), 90, 1, { isSecret: true }), prop("hoard", "sackPile", place(-20_200, -24_000), 0, 0.9, { isSecret: true }),
    prop("skeleton", "bones", place(3800, -13_000), 80),
    ...LAKE_STONES.map(([x, z, yaw, scale], index) => prop(`shore-${index + 1}`, "boulder", place(x, z, -Math.round(scale * 350)), yaw, scale, { group: "Берег озера" })),
    ...PEBBLES.map(([x, z, yaw, scale], index) => prop(`pebbles-${index + 1}`, "stones", place(x, z, -20), yaw, scale)),
    light("entrance", "torch", place(-3400, 21_600, 2000), 0xffa35c, 90, 12_000, "Смолоскип біля входу"),
    light("camp", "hearth", place(22_300, 900, 500), 0xff9142, 160, 15_000, "Вогонь табору"),
    light("altar-west", "hearth", place(-3200, -23_700, 1250), 0xff8a3c, 65, 13_000, "Жаровня ліворуч"), light("altar-east", "hearth", place(3200, -23_700, 1250), 0xff8a3c, 65, 13_000, "Жаровня праворуч"),
    /// Світло друз висить осторонь від них і від стіни: знизу впритул виступи кидають чорну тінь на край склепіння.
    light("lake", "bare", [-10_800, 3300, 5000], 0x7fd8e6, 130, 15_000, "Кристали над озером"), light("hall", "bare", [5600, 4600, 4400], 0xffb08e, 120, 16_000, "Рожева сіль"),
    { ...light("bridge", "torch", place(2000, -6920, 1950), 0xffa35c, 110, 14_000, "Смолоскип біля мосту"), yaw: 135 }, light("chasm", "bare", [-4300, CHASM_MM + 3600, -12_300], 0x62b7d8, 90, 12_000, "Сяйво на дні"),
    prop("crystals-lake", "crystalCluster", place(-12_300, 5600), 30, 1.3), prop("crystals-hall", "crystalCluster", place(8900, 8300), 200, 1.2, { tint: 0xe8a890 }), prop("crystals-chasm", "crystalCluster", [-6900, CHASM_MM, -12_900], 60, 1.4),
  ];
}

/// Модуль завдовжки 1,9 м: сусідні заходять один в одного довгими кінцями, тож вал суцільний.
const CRUST_STRIDE_MM = 950;
const CRUST_ABOVE_MM = 60;
const MAX_CRUST_STEPS = 160;
const SALT_LUMP = 0xe6d8c8;
/// Типова барва соляних моделей розрахована на сонце, під ліхтарями сіль має бути світлішою.
const SALT_IN_LAMPLIGHT = 0xffffff;

/// Вал облямовує берег суцільно: де шум сильніший, там він ширший, де слабший — тонкий і втоплений. Брили сидять у ньому лише де-не-де, трьох розмірів.
function crustShore(ground: readonly TerrainNode[], standing: readonly WorldNode[]): PropNode[] {
  const roll = createDice(73);
  const crust: PropNode[] = [];
  const read = (x: number, z: number) => findGroundHeight(ground, x, z) ?? 0;
  const findUphill = (x: number, z: number) => {
    const [upX, upZ] = [(read(x + 250, z) - read(x - 250, z)) / 500, (read(x, z + 250) - read(x, z - 250)) / 500];
    const steep = Math.max(0.05, Math.hypot(upX, upZ));
    return { x: upX / steep, z: upZ / steep, steep };
  };
  const stepToEdge = (x: number, z: number): [number, number] => {
    const uphill = findUphill(x, z);
    const away = Math.max(-300, Math.min(300, (WATER_MM + CRUST_ABOVE_MM - read(x, z)) / uphill.steep));
    return [x + uphill.x * away, z + uphill.z * away];
  };
  const findEdge = (x: number, z: number) => Array.from({ length: 12 }).reduce<[number, number]>((spot) => stepToEdge(...spot), [x, z]);
  const lay = (name: string, model: PropModel, [x, z]: [number, number], sink: number, yaw: number, scale: number, extra: Partial<PropNode> = {}) => {
    const isFree = standing.every((node) => node.kind !== "prop" || Math.hypot(node.at[0] - x, node.at[2] - z) > scale * 200 + 450 * node.scale);
    if (isFree) crust.push(prop(`${name}-${crust.length + 1}`, model, [Math.round(x), Math.round(read(x, z) - sink), Math.round(z)], yaw, Math.round(scale * 100) / 100, { group: "Берег озера", ...extra }));
  };
  const start = findEdge(LAKE[0] + 1500, LAKE[2] + 3500);
  let [x, z] = start;
  for (let step = 0; step < MAX_CRUST_STEPS && (step < 5 || Math.hypot(x - start[0], z - start[1]) > 500); step += 1) {
    const uphill = findUphill(x, z);
    const thick = findNoise(x, z, 2300) + findNoise(z, x, 900) * 0.35;
    const scale = Math.min(1.35, Math.max(0.72, 0.85 + thick * 0.8)) * (0.82 + roll() * 0.4);
    /// Модуль один: різними зубці роблять розмір, поворот і те, як далеко він заходить на суходіл.
    const inland = roll() * 140 * scale;
    const yaw = Math.round((Math.atan2(-uphill.x, -uphill.z) * 180) / Math.PI + (roll() - 0.5) * 26 + 360) % 360;
    lay("crust", "saltGrowth", [x + uphill.x * inland, z + uphill.z * inland], 20 + Math.min(15, Math.max(0, -thick * 70)), yaw, scale, { tint: SALT_IN_LAMPLIGHT });
    if (thick > 0 && step % 3 === 0) lay("lump", "stones", [x + uphill.x * 150, z + uphill.z * 150], 60, Math.round(roll() * 360), [0.55, 0.3, 0.42][(step / 3) % 3], { tint: SALT_LUMP });
    [x, z] = findEdge(x + uphill.z * CRUST_STRIDE_MM * scale, z - uphill.x * CRUST_STRIDE_MM * scale);
  }
  return crust;
}

/// Лінії злому підлоги: уздовж кожної плити лежать внапуск, високим краєм до розвилки стежок, тож читається один уступ заввишки 3–5 см.
const FAULTS: readonly (readonly (readonly [number, number])[])[] = [
  [[3300, 8600], [4500, 6500], [6700, 5300], [9200, 5500]],
  [[6300, 9100], [8300, 7300]],
  [[2700, -5900], [3900, -4000], [6300, -2700], [8700, -2500]],
  [[-4600, -6000], [-2600, -5000], [-1500, -3600]],
];
const TRAIL_FORK = [1900, 1200] as const;
const SALT_TINT = 0xcdbba8;
const PLATES = layPlates();

function layPlates(): PropNode[] {
  const roll = createDice(19);
  return FAULTS.flatMap((fault) => fault.slice(1).flatMap(([toX, toZ], index) => {
    const [fromX, fromZ] = fault[index];
    const long = Math.hypot(toX - fromX, toZ - fromZ);
    const side = Math.sign((TRAIL_FORK[0] - fromX) * (toZ - fromZ) - (TRAIL_FORK[1] - fromZ) * (toX - fromX));
    const [faceX, faceZ] = [((toZ - fromZ) / long) * side, ((fromX - toX) / long) * side];
    const count = Math.max(1, Math.round(long / 1650));
    return Array.from({ length: count }, (_, part) => {
      const along = (part + 0.5 + (roll() - 0.5) * 0.2) / count;
      const scale = 0.8 + roll() * 0.24;
      return { x: fromX + (toX - fromX) * along - faceX * 1100 * scale, z: fromZ + (toZ - fromZ) * along - faceZ * 1100 * scale, yaw: (Math.atan2(-faceX, -faceZ) * 180) / Math.PI + (roll() - 0.5) * 26, scale };
    });
  })).map(({ x, z, yaw, scale }, index) =>
    prop(`plate-${index + 1}`, "saltPlate", [Math.round(x), 0, Math.round(z)], Math.round(yaw + 360) % 360, Math.round(scale * 100) / 100, { tint: SALT_IN_LAMPLIGHT, group: "Підлога зали" }));
}

const RUBBLE_SPOTS = 26;

/// Осип лежить там, куди він падає: під стіною та навколо сталагмітів.
function strewRubble(ground: readonly TerrainNode[], standing: readonly WorldNode[]): PropNode[] {
  const roll = createDice(57);
  const { x: hallX, z: hallZ, rx, rz } = LAKE_HALL;
  const foot = Array.from({ length: RUBBLE_SPOTS }, (_, index) => {
    const angle = ((index + (roll() - 0.5) * 0.7) / RUBBLE_SPOTS) * Math.PI * 2;
    const yaw = (Math.atan2(Math.sin(angle) / rx, Math.cos(angle) / rz) * 180) / Math.PI;
    return { x: hallX + Math.sin(angle) * rx, z: hallZ + Math.cos(angle) * rz, yaw, scale: 0.35 + roll() ** 2 * 0.4 };
  });
  const drips = standing.filter((node) => node.kind === "prop" && node.model === "stalagmite" && Math.hypot((node.at[0] - hallX) / rx, (node.at[2] - hallZ) / rz) < 1)
    .map(({ at }) => { const angle = roll() * Math.PI * 2; return { x: at[0] + Math.sin(angle) * 700, z: at[2] + Math.cos(angle) * 700, yaw: roll() * 359, scale: 0.22 + roll() * 0.16 }; });
  return [...foot, ...drips].flatMap((spot, index) => {
    const [x, z, scale] = [Math.round(spot.x), Math.round(spot.z), Math.round(spot.scale * 100) / 100];
    const height = findGroundHeight(ground, x, z) ?? 0;
    if (height < WATER_MM || height > 900 || findNearestTrail(x, z) < 1300) return [];
    return [prop(`rubble-${index + 1}`, "rockHeap", [x, Math.round(height - 60 * scale), z], Math.round(spot.yaw + 360) % 360, scale, { tint: SALT_TINT, group: "Підлога зали" })];
  });
}

const GROWTHS: readonly { center: [number, number]; radius: number; density: number }[] = [
  { center: [-9000, -4000], radius: 3600, density: 14 }, { center: [9500, -3800], radius: 3200, density: 12 }, { center: [8500, 7500], radius: 3000, density: 14 },
  { center: [-6800, -24_000], radius: 2400, density: 14 }, { center: [7400, -23_500], radius: 2400, density: 14 }, { center: [-3500, 27_000], radius: 1700, density: 20 },
];

/// Дві друзи різних барв одна в одній читаються як вада.
const isBesideCrystals = (node: WorldNode, standing: readonly WorldNode[]) =>
  node.kind === "prop" && node.model === "crystalCluster" && standing.some((other) => other.kind === "prop" && other.model === "crystalCluster" && Math.hypot(other.at[0] - node.at[0], other.at[2] - node.at[2]) < 4000);

function growSalt(standing: readonly WorldNode[], ground: readonly TerrainNode[], makeId: MakeId): WorldNode[] {
  return GROWTHS.flatMap(({ center: [x, z], radius, density }, index) =>
    scatterProps({ center: [x, 0, z], radius, density, models: ["stalagmite", "stalagmite", "stones", "crystalCluster"], seed: 41 + index, group: "Соляні нарости", findGround: (gx, gz) => findGroundHeight(ground, gx, gz), standing }, makeId)).filter((node) => !isBesideCrystals(node, standing));
}
