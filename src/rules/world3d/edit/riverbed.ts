import type { TerrainNode } from "../nodes";
import { findTerrainHeight } from "../solids";
import { smooth } from "../templates/terrain";
import { changeHeights } from "./terrain-brush";
import { dressCells, findArea, SOFT_PAINTS } from "./trim";

/// Прямокутник, у який вписане русло; surface — рівень води, deep — глибина стрижня, axis — уздовж чого тече (коли не вздовж довшого боку), open — кінці, де далі теж вода або край світу й дно не міліє, swing — на скільки русло відходить убік понад власну ширину (size уже з цим запасом), isUneven — ширина помітно міняється вздовж течії.
export type RiverPlan = { center: readonly [number, number]; size: readonly [number, number]; surface: number; deep: number; axis?: 0 | 1; open?: readonly (1 | -1)[]; swing?: number; isUneven?: boolean };

const LEAST_WIDTH_MM = 2200;
const LEAST_UNEVEN_MM = 1400;
const LIP_DROP_MM = 600;
const LIP_REACH_MM = 1000;
const BANK_SLOPE = 0.9;
/// Замкнений кінець: русло звужується на TAPER, а останній TIP — уже берег.
const TAPER_MM = 5000;
const SHELF_MM = 1500;
const TIP_MM = 1200;
const LEAST_BEND_MM = 14_000;
/// Довжина вигину в розмахах: коротший був би крутішим за 45°.
const BEND_SWINGS = 8;
const TRACE_STEP_MM = 1000;
const FULL = Math.PI * 2;
const wave = (along: number, length: number, phase: number) => Math.sin((along / length) * FULL + phase);

/// 0 — тече вздовж x, 1 — вздовж z.
export const findFlowAxis = ({ size, axis }: Pick<RiverPlan, "size" | "axis">) => axis ?? (size[0] > size[1] ? 0 : 1);

/// Вузькі місця вдвічі вужчі за широкі, а смуги русло не переростає: міст на всю смугу дістає до обох берегів.
function findUnevenWidth(free: number, along: number, phase: number) {
  const swell = 0.65 * wave(along, Math.max(17_000, free * 2.5), phase * 2.3) + 0.35 * wave(along, Math.max(7300, free * 1.2), phase * 1.1 + 2);
  const least = Math.max(Math.min(free, LEAST_UNEVEN_MM), free * 0.36);
  return least + (free - least) * (0.5 + 0.5 * swell);
}

/// Де починається вода замкненого кінця; null — кінець відкритий.
export function findClosedTip(plan: RiverPlan, side: 1 | -1): number | null {
  const axis = findFlowAxis(plan);
  const length = plan.size[axis];
  return plan.open?.includes(side) ? null : plan.center[axis] + side * (length / 2 - findTip(length));
}

const findTip = (length: number) => Math.min(TIP_MM, length / 10);

/// Відстані від точки до обох берегів. Форма залежить лише від світових координат і самого прямокутника.
function measureBanks({ center, size, axis, open, swing = 0, isUneven }: RiverPlan, x: number, z: number) {
  const turned = findFlowAxis({ size, axis }) === 0;
  const [along, aside] = turned ? [x, z - center[1]] : [z, x - center[0]];
  const [length, side] = turned ? size : [size[1], size[0]];
  const isInside = Math.abs(aside) <= side / 2;
  const ahead = along - center[turned ? 0 : 1];
  const end = length / 2 - Math.abs(ahead);
  const isOpen = open?.some((side) => ahead * side > 0) ?? false;
  const phase = (turned ? center[1] : center[0]) / 3700;
  const own = side - 2 * swing;
  const free = own - 2 * Math.min(1000, own * 0.12);
  const findBend = (at: number) => wave(at, Math.max(LEAST_BEND_MM, free * (isUneven ? 3.8 : 5), swing * BEND_SWINGS), phase + 0.5 * wave(at, 23_000, phase * 1.7));
  const bend = findBend(along);
  const full = isUneven ? findUnevenWidth(free, along, phase) : Math.max(Math.min(free, LEAST_WIDTH_MM), free * (0.8 + 0.2 * wave(along, 17_000, phase * 2.3)));
  const middle = (bend * (free - full)) / 2 + bend * swing;
  /// Навскіс русло впоперек ширше, інакше на вигинах воно тоншало б.
  const slant = Math.hypot(1, (swing * (findBend(along + 250) - findBend(along - 250))) / 500);
  const tip = isOpen ? 0 : findTip(length);
  const taper = Math.min(TAPER_MM, length / 4);
  const narrow = tip ? 1 - (1 - Math.min(1, Math.max(0, end - tip) / taper)) ** 2 : 1;
  const shelf = isOpen ? 1 : isUneven ? smooth(tip, tip + taper, end) : smooth(0, Math.min(SHELF_MM, length / 4), end);
  const width = full * slant * narrow;
  /// Лише всередину: край, обрізаний прямокутником, інакше йшов би рівною лінією.
  const findNotch = (shift: number) => Math.min(900, width * 0.11) * (1 + wave(along, 6300, phase + shift)) * 0.5 + Math.min(300, width * 0.04) * (1 + wave(along, 1900, phase * 1.3 + shift * 2)) * 0.5;
  const left = aside - (middle - width / 2 + findNotch(0));
  const right = middle + width / 2 - findNotch(2.1) - aside;
  const outerShoal = Math.min(1000, width * 0.12) * smooth(0.1, 0.8, wave(along, 9100, phase * 0.7 + 1));
  return { left, right, bend, width, end, shelf, outerShoal, isInside, past: tip - end };
}

/// Де лежать обидва береги (світові міліметри впоперек течії) на відмітці along.
export function findRiverBanks(plan: RiverPlan, along: number): [number, number] {
  const turned = findFlowAxis(plan) === 0;
  const middle = plan.center[turned ? 1 : 0];
  const { left, right } = turned ? measureBanks(plan, along, middle) : measureBanks(plan, middle, along);
  return [middle - left, middle + right];
}

/// Обидва береги лініями вздовж течії, як їх видно згори: до місця, де замкнений кінець сходиться.
export function traceRiverBanks(plan: RiverPlan): [number, number][][] {
  const axis = findFlowAxis(plan);
  const [start, length] = [plan.center[axis] - plan.size[axis] / 2, plan.size[axis]];
  const steps = Math.max(1, Math.ceil(length / TRACE_STEP_MM));
  const marks = Array.from({ length: steps + 1 }, (_, index) => start + (length * index) / steps).map((along) => ({ along, banks: findRiverBanks(plan, along) })).filter(({ banks: [left, right] }) => right > left);
  return ([0, 1] as const).map((side) => marks.map(({ along, banks }): [number, number] => (axis === 0 ? [along, banks[side]] : [banks[side], along])));
}

/// Глибина русла в точці або null на суші.
export function findRiverDepth(plan: RiverPlan, x: number, z: number): { depth: number; isShoal: boolean } | null {
  const { left, right, bend, width, end, shelf, outerShoal } = measureBanks(plan, x, z);
  if (left <= 0 || right <= 0 || end <= 0) return null;
  const { deep } = plan;
  const bank = Math.min(1000, width * 0.3);
  const innerShoal = Math.min(3000, width * 0.33) * smooth(0.15, 0.7, Math.abs(bend));
  const [fromInner, fromOuter] = bend > 0 ? [left, right] : [right, left];
  const isShoal = fromInner < innerShoal || fromOuter < outerShoal;
  const findSlope = (away: number, shoal: number) => (away < shoal ? 100 + 300 * (away / shoal) : deep * smooth(-bank * 0.2, bank * 0.7, away - shoal));
  return { depth: Math.min(deep, findSlope(fromInner, innerShoal), findSlope(fromOuter, outerShoal), deep * shelf), isShoal };
}

/// Берег над водою сходить схилом, яким можна вийти, — лише всередині прямокутника.
function findBankRise(plan: RiverPlan, x: number, z: number): number {
  const { left, right, end, isInside, past } = measureBanks(plan, x, z);
  return end <= 0 || !isInside ? Infinity : Math.max(-Math.min(left, right, 0), past) * BANK_SLOPE;
}

/// Губа порога нерівна: рівна дала б суцільну завісу води.
const findLipDepth = (across: number) => 350 + 100 * wave(across, 1700, 0.4) + 50 * wave(across, 4300, 1.1);

function isLip(tiles: readonly TerrainNode[], plan: RiverPlan, x: number, z: number): boolean {
  const { surface } = plan;
  return [-LIP_REACH_MM, LIP_REACH_MM].some((step) => {
    const [px, pz] = findFlowAxis(plan) === 0 ? [x + step, z] : [x, z + step];
    return tiles.some((tile) => (findTerrainHeight(tile, px, pz) ?? surface) < surface - LIP_DROP_MM);
  });
}

/// Глибше дно, викопане раніше, лишається: річка впадає в ставок, а не засипає його.
export function digRiver(tiles: readonly TerrainNode[], plan: RiverPlan): TerrainNode[] {
  const { center, size, surface } = plan;
  const dug = changeHeights(tiles, [center[0], surface, center[1]], Math.hypot(...size) / 2, (height, x, z) => {
    const bed = findRiverDepth(plan, x, z);
    if (!bed) return Math.min(height, surface + findBankRise(plan, x, z));
    const hasLip = height > surface - LIP_DROP_MM && isLip(tiles, plan, x, z);
    return Math.min(height, surface - (hasLip ? findLipDepth(findFlowAxis(plan) === 0 ? z : x) : bed.depth));
  });
  const next = tiles.map((tile) => dug.find(({ id }) => id === tile.id) ?? tile);
  return dressCells(next, findArea([[center[0] - size[0] / 2, center[1] - size[1] / 2], [center[0] + size[0] / 2, center[1] + size[1] / 2]], 0), ({ x, z, paint }) => {
    const bed = SOFT_PAINTS.includes(paint) ? findRiverDepth(plan, x, z) : null;
    return bed && { paint: bed.isShoal ? "sand" : "gravel" };
  }).filter((tile, index) => tile !== tiles[index]);
}
