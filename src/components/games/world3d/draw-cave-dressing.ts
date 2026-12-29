import { Euler, Matrix4, Quaternion, Vector3 } from "three";
import type { RoofNode, StairsNode, TerrainPaint, WallNode, WaterNode, WorldNode } from "@/rules/world3d/nodes";
import { findPropSize } from "@/rules/world3d/prop-size";
import { buildStairParts, findBridgeHeight } from "@/rules/world3d/solids";
import { isSpiral } from "@/rules/world3d/spiral";
import { findNoise } from "@/rules/world3d/templates/terrain";
import { placeLocal, rotateFlat } from "@/rules/world3d/units";
import type { PackedModel } from "./assets/model-pack";
import { findGroundNormal, type Ground } from "./build-terrain";
import { isRockArch } from "./draw-rock-arch";
import { CAVE_LIFE, findCaveLife, type CaveLife } from "./grow-cave-life";
import { LINING_MARK } from "./rock-cut";
import { createDice, hashText, mixTint, MOSSLESS, type Dice, type PlacedModel } from "./mesh-writer";

const M = 0.001;
const STEPS = { light: 1.6, high: 0.95 } as const;
/// Слабкому пристрою лишаються купи: уламок дрібніший за долоню коштує стільки ж трикутників, а здалеку не видний.
const CRUMB = 0.2;
const [STEEP, EDGE, LEVEL] = [0.8, 0.88, 0.93];
const FOOT_REACH = 0.95;
const FLOOR_REACH = 1.5;
/// Де правила дозволяють стати, лежить лише те, що не ховає стопи; вище — впритул до скелі, на яку не ступити.
export const [LOOSE_HEIGHT, WALL_REACH] = [0.04, 0.35];
const [WALK_SLOPE, SLOPE_REACH] = [1.2, 0.2];
const BESIDE_BUILT = 0.6;
const BESIDE_PROP = 0.3;
/// Найширша купа сягає метра від своєї середини, а настил тонкий: стіну вона підпирає, а його пробиває.
const BESIDE_DECK = 1.1;
const DEEP_WATER = 0.35;
const [LOW_GLOW, GLOW_REACH] = [0.9, 6];
/// Навіть дрібний уламок упритул до полумʼя кидає чорний клин через пів зали.
const LAMP_ROOM = 1.2;
const BUILT: readonly WorldNode["kind"][] = ["wall", "slab", "stairs", "block", "ladder", "bridge"];
/// Нижче під мостом каміння лишається; ближче воно пробило б настил.
const UNDER_DECK = 1.2;
const NAMES = ["rockHeap", "stalagmite"] as const;
/// На живому ґрунті печера обростає: мох на камінні, гриби й корені під стіною.
const LIVING: ReadonlySet<TerrainPaint | null> = new Set<TerrainPaint | null>(["grass", "meadow", "earth", "mud", "moss", "autumn"]);
const MOSS = 0.8;
type Piece = (typeof NAMES)[number] | CaveLife;
type Spot = { x: number; z: number; outX: number; outZ: number };

/// Низ печерної стіни не буває голим: осип, уламки й сталагміти лягають самі, хоч би хто прорізав печеру.
export function dressCaves(nodes: readonly WorldNode[], ground: Ground, isLight: boolean, findModel: (name: string) => PackedModel | null): PlacedModel[] {
  const vaults = nodes.filter((node): node is RoofNode => node.kind === "roof" && node.shape === "vault");
  if (!vaults.length) return [];
  const models = { ...Object.fromEntries(NAMES.map((name) => [name, findModel(name)])), ...Object.fromEntries(CAVE_LIFE.map((name) => [name, findCaveLife(name)])) } as Record<Piece, PackedModel | null>;
  const isTaken = listTaken(nodes);
  const isShore = findShores(nodes, ground);
  const isUnderGlow = findLowGlows(nodes, ground);
  const isAtLamp = findLampRooms(nodes);
  const isByRock = findRockSides(ground);
  const step = isLight ? STEPS.light : STEPS.high;
  const loose = listSpots(vaults, ground, step).flatMap(({ x, y, z, dice }) => {
    if (isTaken(x, z, y)) return [];
    if (isShore(x, z, y)) return pileShore(ground, x, z, dice);
    const foot = findFoot(ground, x, z);
    return foot ? pileFoot(ground, foot, dice) : strewFloor(ground, x, z, dice);
  }).flatMap((piece) => settlePiece(ground, isByRock, models[piece.name], piece)).filter(({ name, place }) => !isOnWall(ground, place) && !isAtLamp(place, models[name]!) && !isTaken(place.elements[12], place.elements[14], place.elements[13]) && !(isLight && name === "rockHeap" && place.getMaxScaleOnAxis() < CRUMB));
  const fallen = nodes.flatMap((node) => (node.kind === "wall" && isRockArch(node) ? pileAtArch(ground, node, step) : node.kind === "stairs" && !isSpiral(node) && isInCave(vaults, node) ? pileAtStairs(ground, node, step) : []));
  return [...loose, ...fallen].flatMap(({ name, place, tone, isLining, moss = MOSSLESS }) => { const model = models[name]; return model ? [{ model, place, part: 0, tint: model.dye && mixTint(model.dye, tone), moss, dry: isLining ? LINING_MARK : 0, isFlush: isUnderGlow(place) }] : []; });
}

/// Кристал світить від самої підлоги: кожен камінчик біля нього кидав би на стіну чорний язик, вищий за людину.
function findLowGlows(nodes: readonly WorldNode[], ground: Ground): (place: Matrix4) => boolean {
  const glows = nodes.filter(({ kind, at }) => kind === "light" && at[1] * M - (ground.findHeight(at[0] * M, at[2] * M) ?? at[1] * M) < LOW_GLOW).map(({ at }) => new Vector3(at[0] * M, at[1] * M, at[2] * M));
  const spot = new Vector3();
  return (place) => { spot.setFromMatrixPosition(place); return glows.some((glow) => glow.distanceTo(spot) < GLOW_REACH); };
}

function findLampRooms(nodes: readonly WorldNode[]): (place: Matrix4, model: PackedModel) => boolean {
  const lamps = nodes.flatMap(({ kind, at }) => (kind === "light" ? [new Vector3(at[0] * M, at[1] * M, at[2] * M)] : []));
  const spot = new Vector3();
  return (place, { size }) => {
    if (spot.setFromMatrixColumn(place, 1).length() * size.y < LOOSE_HEIGHT) return false;
    spot.setFromMatrixPosition(place);
    return lamps.some((lamp) => Math.abs(lamp.y - spot.y) < GLOW_REACH && Math.hypot(lamp.x - spot.x, lamp.z - spot.z) < LAMP_ROOM);
  };
}

const CLIMB = 0.7;
/// Камінь лежить біля підлоги: вище на схилі він висів би в повітрі.
function isOnWall(ground: Ground, place: Matrix4): boolean {
  const [x, y, z] = new Vector3().setFromMatrixPosition(place).toArray();
  const [nx, ny, nz] = findGroundNormal(ground, x, z);
  if (ny > STEEP) return false;
  const reach = FOOT_REACH / Math.hypot(nx, nz);
  const below = ground.findHeight(x + nx * reach, z + nz * reach);
  return below !== null && y - below > CLIMB;
}

const PEAKS = new WeakMap<PackedModel, Vector3[]>();
/// Найвища точка над кожним клаптем основи: для питання «чи накриє стопу» решта моделі зайва.
function listPeaks(model: PackedModel): Vector3[] {
  const known = PEAKS.get(model);
  if (known) return known;
  const spots = (model.levels[1] ?? model.levels[2])!.getAttribute("position");
  const [peaks, cell] = [new Map<string, Vector3>(), Math.max(model.size.x, model.size.z) / 24];
  for (let index = 0; index < spots.count; index += 1) {
    const spot = new Vector3().fromBufferAttribute(spots, index);
    const key = `${Math.round(spot.x / cell)}:${Math.round(spot.z / cell)}`;
    if (spot.y > (peaks.get(key)?.y ?? -Infinity)) peaks.set(key, spot);
  }
  PEAKS.set(model, [...peaks.values()]);
  return PEAKS.get(model)!;
}

const CELL = 0.1;
const AROUND = Array.from({ length: 49 }, (_, index) => [(index % 7) - 3, Math.floor(index / 7) - 3]).filter(([dx, dz]) => Math.hypot(dx, dz) * CELL < WALL_REACH - CELL).sort((one, two) => Math.hypot(...one) - Math.hypot(...two));
/// Скеля — там, де правила не дають стати через крутість; відповідь спільна для клаптя у 10 см.
function findRockSides(ground: Ground): (x: number, z: number) => boolean {
  const recall = (find: (column: number, row: number) => boolean) => {
    const known = new Map<number, boolean>();
    return (column: number, row: number) => {
      const key = column * 1e6 + row;
      const answer = known.get(key) ?? find(column, row);
      known.set(key, answer);
      return answer;
    };
  };
  const isTooSteep = recall((column, row) => {
    const [x, z] = [column * CELL, row * CELL];
    const here = ground.findHeight(x, z);
    if (here === null) return false;
    const rise = (dx: number, dz: number) => Math.max(Math.abs((ground.findHeight(x + dx, z + dz) ?? here) - here), Math.abs((ground.findHeight(x - dx, z - dz) ?? here) - here));
    return Math.hypot(rise(SLOPE_REACH, 0), rise(0, SLOPE_REACH)) / SLOPE_REACH > WALK_SLOPE;
  });
  const isNearSteep = recall((column, row) => AROUND.some(([dx, dz]) => isTooSteep(column + dx, row + dz)));
  return (x, z) => isNearSteep(Math.round(x / CELL), Math.round(z / CELL));
}

/// Купа, притулена надто глибоко, показувала б зі стіни самі пласкі кінчики.
const isBuried = (ground: Ground, x: number, z: number, [outX, outZ]: readonly [number, number], reach: number) => findGroundNormal(ground, x + outX * reach, z + outZ * reach)[1] <= STEEP;

const SHIFTS = [0, 0.15, 0.3, 0.45, 0.6, 0.75, 0.9];
/// Купу, що виступає на прохід, тулить до стіни; якщо не влізла — лишає пласкими уламками, а гриб чи сталагміт прибирає.
function settlePiece(ground: Ground, isByRock: (x: number, z: number) => boolean, model: PackedModel | null, piece: Placed): Placed[] {
  if (!model) return [];
  const peaks = listPeaks(model);
  const spot = new Vector3();
  const isClear = (place: Matrix4) => peaks.every((peak) => { spot.copy(peak).applyMatrix4(place); return spot.y - (ground.findHeight(spot.x, spot.z) ?? spot.y) <= LOOSE_HEIGHT || isByRock(spot.x, spot.z); });
  const [x, y, z] = [piece.place.elements[12], piece.place.elements[13], piece.place.elements[14]];
  const { out } = piece;
  for (const shift of out ? SHIFTS : [0]) {
    const [atX, atZ] = out ? [x - out[0] * shift, z - out[1] * shift] : [x, z];
    const rise = (ground.findHeight(atX, atZ) ?? 0) - (ground.findHeight(x, z) ?? 0);
    const place = piece.place.clone().setPosition(atX, y + (piece.name === "stalagmite" ? rise : Math.min(0, rise)), atZ);
    if (isClear(place)) return out && piece.name === "rockHeap" && isBuried(ground, atX, atZ, out, (model.size.z / 2) * place.getMaxScaleOnAxis()) ? [] : [{ ...piece, place }];
  }
  if (piece.name !== "rockHeap") return [];
  const tall = Math.max(...peaks.map((peak) => spot.copy(peak).applyMatrix4(piece.place).y)) - y;
  const place = piece.place.clone().multiply(new Matrix4().makeScale(1, Math.min(1, LOOSE_HEIGHT / tall), 1));
  return isClear(place) ? [{ ...piece, place }] : [];
}

export const isCaveDressing = ({ kind }: WorldNode) => kind === "roof" || kind === "prop" || kind === "terrain" || kind === "cut" || kind === "water" || kind === "light" || BUILT.includes(kind);

/// Сітка спільна для всіх склепінь: там, де два заходять одне за одне, осип не подвоюється.
function listSpots(vaults: readonly RoofNode[], ground: Ground, step: number): { x: number; y: number; z: number; dice: Dice }[] {
  const spots = new Map<string, { x: number; y: number; z: number; dice: Dice }>();
  for (const { at, yaw, size } of vaults) {
    const reach = (Math.hypot(size[0], size[2]) / 2) * M;
    const [middleX, middleZ] = [at[0] * M, at[2] * M];
    for (let row = Math.floor((middleZ - reach) / step); row <= (middleZ + reach) / step; row += 1)
      for (let column = Math.floor((middleX - reach) / step); column <= (middleX + reach) / step; column += 1) {
        const key = `${column}:${row}`;
        if (spots.has(key)) continue;
        const dice = createDice(hashText(key));
        const [x, z] = [(column + dice.between(0.1, 0.9)) * step, (row + dice.between(0.1, 0.9)) * step];
        const local = rotateFlat(x / M - at[0], z / M - at[2], -yaw);
        const height = ground.findHeight(x, z);
        if (Math.abs(local.x) < size[0] / 2 && Math.abs(local.z) < size[2] / 2 && height !== null && height < at[1] * M - 1.5) spots.set(key, { x, y: height, z, dice });
      }
  }
  return [...spots.values()];
}

function listTaken(nodes: readonly WorldNode[]): (x: number, z: number, y: number) => boolean {
  const waters = nodes.filter((node): node is WaterNode => node.kind === "water");
  const built = nodes.flatMap((node) => {
    if (node.kind === "prop") { const [width, , depth] = findPropSize(node); return [{ at: node.at, yaw: node.yaw, wide: (width * M) / 2 + BESIDE_PROP, deep: (depth * M) / 2 + BESIDE_PROP }]; }
    if (!BUILT.includes(node.kind) || !("size" in node)) return [];
    const beside = node.kind === "bridge" ? BESIDE_DECK : BESIDE_BUILT;
    return [{ at: node.at, yaw: node.yaw, wide: (node.size[0] * M) / 2 + beside, deep: (node.size[2] * M) / 2 + beside, ...(node.kind === "bridge" && { findDeck: (z: number) => (node.at[1] + findBridgeHeight(node, z / M)) * M }) }];
  });
  return (x, z, y) => waters.some(({ at, size }) => y < at[1] * M - DEEP_WATER && Math.abs(x - at[0] * M) < (size[0] * M) / 2 && Math.abs(z - at[2] * M) < (size[2] * M) / 2) || built.some(({ at, yaw, wide, deep, findDeck }) => {
    const [dx, dz] = [x - at[0] * M, z - at[2] * M];
    if (Math.abs(dx) + Math.abs(dz) > (wide + deep) * 1.5) return false;
    const local = rotateFlat(dx, dz, -yaw);
    return Math.abs(local.x) < wide && Math.abs(local.z) < deep && (!findDeck || findDeck(local.z) - y < UNDER_DECK);
  });
}

/// Підніжжя — крутий схил, за крок від якого вже рівна підлога.
function findFoot(ground: Ground, x: number, z: number): Spot | null {
  const [nx, ny, nz] = findGroundNormal(ground, x, z);
  if (ny > STEEP) return null;
  const flat = Math.hypot(nx, nz);
  const [outX, outZ] = [nx / flat, nz / flat];
  return findGroundNormal(ground, x + outX * FOOT_REACH, z + outZ * FOOT_REACH)[1] > LEVEL ? { x, z, outX, outZ } : null;
}

/// Крапає на підлогу, тож сталагміт стоїть там, де схил стіни вже скінчився, а не стирчить із нього.
function findFloorEdge(ground: Ground, { x, z, outX, outZ }: Spot): number {
  const steps = [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.75, FOOT_REACH];
  return steps.find((out) => findGroundNormal(ground, x + outX * out, z + outZ * out)[1] > EDGE) ?? FOOT_REACH;
}

type Placed = { name: Piece; place: Matrix4; tone: number; isLining?: true; moss?: number; out?: readonly [number, number] };
const findClump = (x: number, z: number, scale: number) => findNoise(x / M, z / M, scale);

/// Завали лежать купами, між ними стіна входить у підлогу з кількома уламками, а де капає — стоять сталагміти.
function pileFoot(ground: Ground, { x, z, outX, outZ }: Spot, dice: Dice): Placed[] {
  const clump = findClump(x, z, 4200) + dice.between(-0.25, 0.25);
  const isLiving = LIVING.has(ground.findPaint(x + outX * FOOT_REACH, z + outZ * FOOT_REACH));
  const edge = findFloorEdge(ground, { x, z, outX, outZ });
  /// Завал стоїть на підлозі: зі схилу він висів би в товщі стіни, а крізь неї стирчали б самі кути.
  const floor = ground.findHeight(x + outX * edge, z + outZ * edge) ?? Infinity;
  const lay = (name: Piece, out: number, side: number, scale: number, sink: number, tilt: number, height = 1): Placed => {
    const [atX, atZ] = [x + outX * out + outZ * side, z + outZ * out - outX * side];
    return { name, isLining: true, out: [outX, outZ], place: placeStone(ground, atX, atZ, scale, sink, Math.atan2(outX, outZ) + dice.between(-0.7, 0.7), dice.between(-tilt, tilt), height, name === "rockHeap" ? floor : Infinity), tone: dice.between(0.7, 1.15), ...(isLiving && { moss: MOSS }) };
  };
  if (isLiving) return [...(dice.roll() < 0.26 ? [lay("roots", 0.35, dice.between(-0.5, 0.5), dice.between(0.6, 1.35), 0, 0)] : []), ...(dice.roll() < 0.55 ? [lay("mushrooms", dice.between(0.45, 1), dice.between(-0.6, 0.6), dice.between(0.6, 1), 0, 0)] : []), lay("rockHeap", 0.05, dice.between(-0.4, 0.4), dice.between(0.4, 0.9), 0.14, 0.12)];
  if (clump > 0.12) return [lay("rockHeap", 0, 0, dice.between(0.95, 1.5), 0.2, 0.1, 1.2), lay("rockHeap", 0.35, dice.between(-1, 1), dice.between(0.4, 0.7), 0.1, 0.12), ...strewFloor(ground, x + outX * 1.1, z + outZ * 1.1, dice, 0.8)];
  if (clump < -0.42) return Array.from({ length: 2 + Math.floor(dice.roll() * 3) }, (_, index) => lay("stalagmite", edge + dice.between(-0.05, 0.08), dice.between(-0.35, 0.35), index ? dice.between(0.16, 0.36) : dice.between(0.4, 0.58), 0.05, 0.08));
  if (findClump(z, x, 1500) < -0.3) return [];
  return [lay("rockHeap", 0.1, 0, dice.between(0.35, 0.75), 0.1, 0.15), ...(dice.roll() < 0.55 ? strewFloor(ground, x + outX, z + outZ, dice, 0.5) : [])];
}

/// Камінь, що відпав від арки, спирається на неї: центр купи на грані, тож далі, ніж на пів кроку від скелі, він не виступає.
function pileAtArch(ground: Ground, { id, at, yaw, size: [length, , depth], openings: [opening] }: WallNode, step: number): Placed[] {
  return [1, -1].flatMap((side) => Array.from({ length: Math.floor((length * M) / step) }, (_, index) => {
    const dice = createDice(hashText(`${id}:${side}:${index}`));
    const [along, scale] = [(index + dice.between(0.2, 0.8)) * step - (length * M) / 2, dice.between(0.22, WALL_REACH)];
    const isPassage = Math.abs(along - opening.at * M) < (opening.width * M) / 2 + scale;
    const { x, z } = rotateFlat(along / M, (side * depth) / 2, yaw);
    if (isPassage || dice.roll() < 0.25) return [];
    return [{ name: "rockHeap" as const, place: placeStone(ground, (at[0] + x) * M, (at[2] + z) * M, scale, 0.05, (yaw * Math.PI) / 180 + dice.between(-0.5, 0.5), dice.between(-0.12, 0.12)), tone: dice.between(0.75, 1.1) }];
  }).flat());
}

const isInCave = (vaults: readonly RoofNode[], { at }: WorldNode) => vaults.some((vault) => { const { x, z } = rotateFlat(at[0] - vault.at[0], at[2] - vault.at[2], -vault.yaw); return Math.abs(x) < vault.size[0] / 2 && Math.abs(z) < vault.size[2] / 2 && at[1] < vault.at[1]; });

/// Біля нижчих сходинок ще ступають, тож камінню там не місце.
const TREADABLE = 0.55;
/// Уздовж боків маршу лежить те, що з нього відкололося: інакше сходи врізані в підлогу, як під лінійку.
function pileAtStairs(ground: Ground, node: StairsNode, step: number): Placed[] {
  return buildStairParts(node).flights.flatMap((flight, turn) => [1, -1].flatMap((side) => Array.from({ length: Math.floor((flight.run * M) / step) }, (_, index): Placed[] => {
    const dice = createDice(hashText(`${node.id}:${turn}:${side}:${index}`));
    const along = (index + dice.between(0.2, 0.9)) * step;
    const [x, y, z] = placeLocal(node.at, node.yaw, placeLocal(flight.from, flight.yaw, [(side * flight.width) / 2, (along / (flight.run * M)) * flight.rise, along / M])).map((value) => value * M);
    const tread = y - (ground.findHeight(x, z) ?? y);
    /// Купа нижча за сходинку, до якої прихилена: крізь прохід вона не проступає.
    const scale = Math.min(dice.between(0.22, WALL_REACH), tread * 0.8);
    return tread < TREADABLE || dice.roll() < 0.35 ? [] : [{ name: "rockHeap", place: placeStone(ground, x, z, scale, 0.04, dice.between(0, 6.28), dice.between(-0.1, 0.1)), tone: dice.between(0.75, 1.1) }];
  }).flat()));
}

const [SHORE_REACH, SHORE_LIFT] = [1.1, 0.7];
/// Берег — суха земля, від якої за крок уже вода.
function findShores(nodes: readonly WorldNode[], ground: Ground): (x: number, z: number, y: number) => boolean {
  const waters = nodes.filter((node): node is WaterNode => node.kind === "water");
  return (x, z, y) => waters.some(({ at, size }) => {
    const top = at[1] * M;
    return y > top - 0.1 && y < top + SHORE_LIFT && Math.abs(x - at[0] * M) < (size[0] * M) / 2 && Math.abs(z - at[2] * M) < (size[2] * M) / 2 &&
      [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dz]) => (ground.findHeight(x + dx * SHORE_REACH, z + dz * SHORE_REACH) ?? y) < top - 0.05);
  });
}

/// Край води ламають низькі брили й уламки: вони збираються з одного боку, а з іншого берег голий.
function pileShore(ground: Ground, x: number, z: number, dice: Dice): Placed[] {
  const clump = findClump(x, z, 5200) + dice.between(-0.2, 0.2);
  if (clump < -0.12) return [];
  const lay = (name: Piece, reach: number, scale: number, height: number, sink: number): Placed =>
    ({ name, place: placeStone(ground, x + dice.between(-reach, reach), z + dice.between(-reach, reach), scale, sink, dice.between(0, 6.28), dice.between(-0.06, 0.06), height), tone: dice.between(0.65, 1.05) });
  const crumbs = Array.from({ length: 1 + Math.floor(dice.roll() * 2) }, () => lay("rockHeap", 0.6, dice.between(0.13, 0.3), 1, 0.03));
  return clump > 0.08 ? [lay("rockHeap", 0.2, dice.between(0.4, 0.7), 0.6, 0.1), ...crumbs] : crumbs;
}

/// Дрібнота відкочується від стіни на крок-два і тим рідша, чим далі.
function strewFloor(ground: Ground, x: number, z: number, dice: Dice, chance = 0): Placed[] {
  if (findGroundNormal(ground, x, z)[1] < LEVEL) return [];
  const isByWall = chance > 0 || [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dz]) => findGroundNormal(ground, x + dx * FLOOR_REACH, z + dz * FLOOR_REACH)[1] < STEEP);
  /// Уламки лежать купками з проміжками: поодинці через рівний крок вони читалися б пунктиром уздовж стіни.
  const share = isByWall ? (findClump(z, x, 1900) > 0.05 ? Math.max(chance, 0.85) : 0.05) : findClump(x, z, 2600) * 0.5 - 0.22;
  if (dice.roll() > share) return [];
  const isLiving = LIVING.has(ground.findPaint(x, z));
  if (isLiving && dice.roll() < 0.4) return [{ name: "mushrooms", place: placeStone(ground, x, z, dice.between(0.45, 0.8), 0, dice.between(0, 6.28), 0), tone: 1 }];
  const drop = (away: number, scale: number): Placed => { const turn = dice.between(0, 6.28); return { name: "rockHeap", place: placeStone(ground, x + Math.sin(turn) * away, z + Math.cos(turn) * away, scale, 0.02, dice.between(0, 6.28), 0), tone: dice.between(0.7, 1.15), ...(isLiving && { moss: MOSS }) }; };
  return [drop(0, dice.between(0.24, 0.38)), ...Array.from({ length: isByWall ? Math.floor(dice.roll() * 4) : 1 }, () => drop(dice.between(0.25, 0.6), dice.between(0.08, 0.17)))];
}

function placeStone(ground: Ground, x: number, z: number, scale: number, sink: number, yaw: number, tilt: number, height = 1, floor = Infinity): Matrix4 {
  return new Matrix4().compose(new Vector3(x, Math.min(floor, ground.findHeight(x, z) ?? 0) - sink, z), new Quaternion().setFromEuler(new Euler(tilt, yaw, tilt * 0.6, "YXZ")), new Vector3(scale, scale * height, scale));
}
