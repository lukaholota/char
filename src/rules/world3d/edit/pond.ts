import type { PropNode, TerrainNode, TerrainPaint, WaterNode } from "../nodes";
import { findNoise, smooth } from "../templates/terrain";
import { findFlatDistanceMm } from "../units";
import type { MakeId } from "./document";
import type { FlatPoint } from "./outline";
import { createDice } from "./scatter";
import { changeHeights, findGroundHeight, levelTerrain, measureOutline } from "./terrain-brush";
import { dressCells, SOFT_PAINTS } from "./trim";

/// Прямокутник, який обвів майстер; y — рівень землі, above — наскільки берег вищий за воду.
export type PondPlan = { center: FlatPoint; size: FlatPoint; y: number; above: number; deep: number; style: Exclude<WaterNode["style"], "river" | "fall">; isInCave?: boolean };

const BANK_MM = 1500;
const SHOAL_MM = 3000;
const WHOLE_SHOAL_MM = 1500;
/// Земля сходить у воду полого: інакше на сітці в метр берег рветься зубцями.
const [BEACH_MM, BEACH_SHARE, BEACH_SLOPE] = [1200, 0.36, { sand: 0.2, bank: 0.35 }];
/// Наскільки земля вища за воду на самій межі й на краю берегової смуги.
const [LIP_MM, LAWN_MM, LAWN_RUN_MM] = [50, 120, 1400];
/// Ближче до межі дно ще визирає з води, тож лишається трава.
const UNDER_MM = 200;
/// Далі дно падає так круто, як треба для обраної глибини; на зламі двох схилів 0,75 дає вже 46°.
const BED_SLOPE = { least: 0.45, most: 0.75 };
/// Найглибше місце ширше за пів клітинки, інакше сітка в метр його не зачепить.
const BOTTOM_MM = 500;
/// Між двома мисами лежить затока: менший ставок мілин би від них до дна.
const TWO_CAPES_MM = 8000;
const THREE_CAPES_MM = 14_000;
const CAPES = [{ at: 0, deep: 0.3, wide: 0.42 }, { at: 1.55, deep: 0.24, wide: 0.34 }, { at: 3.3, deep: 0.27, wide: 0.38 }] as const;
const RIM_POINTS = 72;
const LEVEL_SPOTS = 9;
const DEPTH_SPOTS = 24;
/// Обвести той самий ставок удруге точно до міліметра рукою не вийде.
const SAME_SHORE_MM = 1000;
const HEARTS = [-0.25, -0.125, 0, 0.125, 0.25];
/// Найкрутіше місце високого берега — 0,6.
const SHORE_RUN = 1.5 / 0.6;
/// Стіну печери вода підмиває стрімко, а не розсуває пологим схилом до самої стелі.
const [CAVE_WALL_MM, WALL_RUN_MM] = [1200, 900];
/// Валуни стоять купами на третині берега, біля самої води; мілина лишається вільною, бо нею заходять.
const [ROCK_STEP, ROCK_SHARE] = [Math.PI / 60, 1 / 3];
const ROCKS = [{ scale: 0.95, every: 5 }, { scale: 0.5, every: 3 }, { scale: 0.25, every: 2 }] as const;
const [ROCK_HIGH_MM, ROCK_SPREAD_MM] = [1300, 1700];
/// Де біля берега вже лежить валун, нової купи не треба: ставок копають удруге.
const HAS_ROCKS_MM = 2000;
const BEDS: Record<PondPlan["style"], { shoal: TerrainPaint; bed: TerrainPaint }> = {
  still: { shoal: "sand", bed: "gravel" },
  marsh: { shoal: "mud", bed: "mud" },
  lava: { shoal: "ash", bed: "rock" },
  acid: { shoal: "ash", bed: "rock" },
};

const findTurn = (from: number, to: number) => Math.abs(Math.atan2(Math.sin(to - from), Math.cos(to - from)));

type PondSpot = { inside: number; shoal: number };
/// heart — скільки до берега від найдальшого від нього місця.
export type PondShape = { plan: PondPlan; heart: number; measure: (x: number, z: number) => PondSpot };

/// inside — скільки від точки до берега (відʼємне — на суші), shoal — ширина мілини з цього боку. Форма залежить лише від місця у світі.
export function shapePond(plan: PondPlan): PondShape {
  const { center, size } = plan;
  const side = Math.min(...size);
  const vary = (salt: number) => findNoise(center[0] + salt * 7919, center[1] - salt * 3571, 1700);
  const first = vary(1) * Math.PI * 2;
  const capes = CAPES.slice(0, side < TWO_CAPES_MM ? 0 : side < THREE_CAPES_MM ? 2 : 3).map((cape, index) => ({ ...cape, at: first + cape.at + vary(index + 4) * 0.25 }));
  const findRim = (angle: number) => {
    const waves = 0.05 * (1 + Math.sin(2 * angle + vary(2) * 6)) + 0.025 * (1 + Math.sin(5 * angle + vary(3) * 6));
    return capes.reduce((left, { at, deep, wide }) => left - deep * Math.exp(-((findTurn(at, angle) / wide) ** 2)), 1 - waves);
  };
  const rims = Array.from({ length: RIM_POINTS }, (_, index) => (index / RIM_POINTS) * Math.PI * 2).map((angle): FlatPoint => [Math.cos(angle) * findRim(angle), Math.sin(angle) * findRim(angle)]);
  /// Вода сягає всіх чотирьох боків обведеного, хоч би де лягли миси.
  const reaches = [0, 1].map((axis) => [Math.min(...rims.map((rim) => rim[axis])), Math.max(...rims.map((rim) => rim[axis]))]);
  const outline = rims.map((rim) => [0, 1].map((axis) => center[axis] + ((rim[axis] - reaches[axis][0]) / (reaches[axis][1] - reaches[axis][0]) - 0.5) * size[axis])).map(([x, z]): FlatPoint => [x, z]);
  const findInside = (x: number, z: number) => {
    const { isInside, away } = measureOutline(outline, x, z);
    return isInside ? away : -away;
  };
  return {
    plan,
    heart: Math.max(...HEARTS.flatMap((across) => HEARTS.map((along) => findInside(center[0] + across * size[0], center[1] + along * size[1])))),
    measure: (x, z) => {
      const [u, v] = [x, z].map((at, axis) => reaches[axis][0] + ((at - center[axis]) / size[axis] + 0.5) * (reaches[axis][1] - reaches[axis][0]));
      return { inside: findInside(x, z), shoal: Math.min(SHOAL_MM, side * 0.2) * smooth(1.15, 0.45, findTurn(first - 1.45, Math.atan2(v, u))) };
    },
  };
}

/// Берегова смуга полога, далі дно рівно йде вглиб; у меншого ставка смуга вужча, щоб посередині лишалось глибоко.
export function findPondDepth({ plan: { deep }, heart, measure }: PondShape, x: number, z: number): number {
  const { inside, shoal } = measure(x, z);
  if (inside <= 0) return 0;
  const near = Math.min(BEACH_MM, heart * BEACH_SHARE);
  const room = near / BEACH_MM;
  const beach = Math.max(near, Math.min(shoal, heart * 0.45) * room);
  const shelf = near * (BEACH_SLOPE.bank + (BEACH_SLOPE.sand - BEACH_SLOPE.bank) * Math.min(1, shoal / WHOLE_SHOAL_MM) * room);
  const slope = Math.min(BED_SLOPE.most, Math.max(BED_SLOPE.least, (deep - shelf) / Math.max(1, heart - beach - BOTTOM_MM)));
  return Math.min(deep, inside < beach ? shelf * Math.min(1, inside / near) : shelf + (inside - beach) * slope);
}

type PondArea = Pick<PondPlan, "center" | "size">;

/// Майстер міг почати з каменя чи підніжжя стіни: берег лягає на рівень більшості землі, а не підсипається до першого кута.
/// Копають ставок ще раз — вода лишається, де була: її берег уже зрізано, і рівень опускався б щоразу.
export function findShoreLevel(tiles: readonly TerrainNode[], waters: readonly WaterNode[], { center: [x, z], size: [width, depth], y, above }: Pick<PondPlan, "center" | "size" | "y" | "above">): number {
  const old = waters.find((water) => isSamePond(water, { center: [x, z], size: [width, depth] }));
  if (old) return old.at[1] + above;
  const spread = Array.from({ length: LEVEL_SPOTS }, (_, index) => (index + 0.5) / LEVEL_SPOTS - 0.5);
  const heights = spread.flatMap((across) => spread.map((along) => findGroundHeight(tiles, x + across * width, z + along * depth))).filter((height) => height !== null).sort((a, b) => a - b);
  return Math.round(Math.min(y, heights[Math.floor(heights.length / 2)] ?? y));
}

const isWithin = ([x, z]: FlatPoint, center: FlatPoint, [width, depth]: FlatPoint) => Math.abs(x - center[0]) <= width / 2 && Math.abs(z - center[1]) <= depth / 2;

function isSamePond({ at, size, style }: WaterNode, area: PondArea): boolean {
  if (style === "river" || style === "fall") return false;
  return isWithin([at[0], at[2]], area.center, area.size) || isWithin(area.center, [at[0], at[2]], [size[0], size[2]]);
}

/// Нова вода вкрила стару цілком: дві поверхні на одному рівні мерехтіли б.
export function listCoveredPonds(waters: readonly WaterNode[], area: PondArea): string[] {
  const roomy: FlatPoint = [area.size[0] + SAME_SHORE_MM, area.size[1] + SAME_SHORE_MM];
  return waters.filter((water) => !water.isLocked && water.yaw % 180 === 0 && isSamePond(water, area) && [-1, 1].every((side) => isWithin([water.at[0] + (side * water.size[0]) / 2, water.at[2] + (side * water.size[2]) / 2], area.center, roomy))).map(({ id }) => id);
}

/// Каміння лягає вже на викопаний берег, тож земля й валун торкаються.
export function strewPondRocks(dug: readonly TerrainNode[], standing: readonly PropNode[], plan: PondPlan, makeId: MakeId): PropNode[] {
  const { center: [x, z], size: [width, depth] } = plan;
  const shape = shapePond(plan);
  const roll = createDice(Math.abs(x * 31 + z * 17 + width) + 1);
  const findBank = (angle: number, inside: number) => {
    let [near, far] = [0, 1];
    for (let turn = 0; turn < 16; turn += 1) {
      const middle = (near + far) / 2;
      if (shape.measure(x + Math.cos(angle) * width * middle, z + Math.sin(angle) * depth * middle).inside > inside) near = middle; else far = middle;
    }
    return [x + Math.cos(angle) * width * near, z + Math.sin(angle) * depth * near] as const;
  };
  const banks = Array.from({ length: Math.round((Math.PI * 2) / ROCK_STEP) }, (_, step) => {
    const [bx, bz] = findBank(step * ROCK_STEP, 0);
    return { step, rough: shape.measure(bx, bz).shoal > 0 ? -1 : findNoise(bx, bz, 2600), hasRocks: standing.some(({ at }) => findFlatDistanceMm(at, [bx, 0, bz]) < HAS_ROCKS_MM) };
  }).sort((a, b) => b.rough - a.rough);
  const rocks: PropNode[] = [];
  for (const { step } of banks.slice(0, Math.round(banks.length * ROCK_SHARE)).filter(({ rough, hasRocks }) => rough > -1 && !hasRocks).sort((a, b) => a.step - b.step)) {
    for (const { scale: size, every } of ROCKS) {
      const [scale, inside, yaw] = [Math.round(size * (0.85 + roll() * 0.35) * 100) / 100, (roll() - 0.45) * ROCK_SPREAD_MM, Math.floor(roll() * 360)];
      const [rx, rz] = findBank((step + roll() * 3 - 1.5) * ROCK_STEP, inside);
      const ground = findGroundHeight(dug, rx, rz);
      if (step % every || ground === null) continue;
      const at: PropNode["at"] = [Math.round(rx), Math.round(ground - scale * ROCK_HIGH_MM * 0.32), Math.round(rz)];
      if (rocks.every((other) => findFlatDistanceMm(other.at, at) > (other.scale + scale) * 520)) rocks.push({ id: makeId("prop"), kind: "prop", model: "boulder", at, yaw, scale, group: "Берег озера" });
    }
  }
  return rocks;
}

/// Вода прямокутна, а ставок ні: роги ховає берег, тож нижчу землю під ними підсипаємо, а вищу лишаємо.
export function digPond(tiles: readonly TerrainNode[], plan: PondPlan): TerrainNode[] {
  const { center: [x, z], size: [width, depth], y, above, style, isInCave } = plan;
  const [left, right, near, far] = [x - width / 2, x + width / 2, z - depth / 2, z + depth / 2];
  const surface = y - above;
  const shape = shapePond(plan);
  const bankRun = LAWN_RUN_MM + above * SHORE_RUN;
  const raised = raiseBanks(tiles, [[left, near], [right, near], [right, far], [left, far]], y, Math.min(width / 3, depth / 3, BANK_MM));
  const dug = changeHeights(raised, [x, surface, z], Math.hypot(width, depth) / 2 + bankRun, (height, px, pz) => {
    const { inside } = shape.measure(px, pz);
    if (inside > 0) return Math.min(height, surface + LIP_MM * Math.max(0, 1 - inside / 1000) - findPondDepth(shape, px, pz));
    const rise = Math.max(0, height - surface - LAWN_MM);
    const lawn = LIP_MM + (LAWN_MM - LIP_MM) * Math.min(1, -inside / LAWN_RUN_MM);
    if (isInCave && rise > CAVE_WALL_MM) return Math.min(height, surface + lawn + rise * smooth(0, WALL_RUN_MM, -inside));
    return Math.min(height, surface + lawn + rise * smooth(0, Math.max(300, rise * SHORE_RUN), -inside - LAWN_RUN_MM));
  });
  const shaped = raised.map((tile) => dug.find(({ id }) => id === tile.id) ?? tile);
  const { shoal, bed } = BEDS[style];
  return dressCells(shaped, { from: [left, near], to: [right, far] }, (cell) => {
    if (!SOFT_PAINTS.includes(cell.paint)) return null;
    const spot = shape.measure(cell.x, cell.z);
    const isBeach = spot.inside > -1500 && spot.inside < spot.shoal && spot.shoal > 0 && (spot.inside > 0 || findNoise(cell.x, cell.z, 1100) > -0.1);
    if (isBeach) return { paint: shoal };
    const isUnder = [-0.5, 0.5].every((dx) => [-0.5, 0.5].every((dz) => shape.measure(cell.x + dx * cell.cell, cell.z + dz * cell.cell).inside > UNDER_MM));
    return isUnder ? { paint: bed } : null;
  }).filter((tile, index) => tile !== tiles[index]);
}

/// Справжня найбільша глибина викопаного: малому ставку на пологий берег бракує ширини.
export function measureDeepest(tiles: readonly TerrainNode[], { center: [x, z], size: [width, depth], y, above }: PondPlan): number {
  const spread = Array.from({ length: DEPTH_SPOTS + 1 }, (_, index) => index / DEPTH_SPOTS - 0.5);
  return y - above - Math.min(...spread.flatMap((across) => spread.map((along) => findGroundHeight(tiles, x + across * width, z + along * depth) ?? Infinity)));
}

function raiseBanks(tiles: readonly TerrainNode[], outline: readonly FlatPoint[], y: number, fade: number): TerrainNode[] {
  const level = levelTerrain(tiles, outline, y, 0, fade);
  return tiles.map((tile) => {
    const flat = level.find(({ id }) => id === tile.id);
    return flat?.heights.some((height, index) => height > tile.heights[index]) ? { ...tile, heights: tile.heights.map((height, index) => Math.max(height, flat.heights[index])) } : tile;
  });
}
