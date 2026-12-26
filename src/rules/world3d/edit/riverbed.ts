import type { TerrainNode } from "../nodes";
import { findTerrainHeight } from "../solids";
import { smooth } from "../templates/terrain";
import { changeHeights } from "./terrain-brush";
import { dressCells, findArea, SOFT_PAINTS } from "./trim";

/// Прямокутник, у який вписане русло; surface — рівень води, deep — глибина стрижня, axis — уздовж чого тече (коли не вздовж довшого боку), open — кінці, де далі теж вода й дно не міліє.
export type RiverPlan = { center: readonly [number, number]; size: readonly [number, number]; surface: number; deep: number; axis?: 0 | 1; open?: readonly (1 | -1)[] };

const LEAST_WIDTH_MM = 2200;
const LIP_DROP_MM = 600;
const LIP_REACH_MM = 1000;
const BANK_SLOPE = 0.9;
const FULL = Math.PI * 2;
const wave = (along: number, length: number, phase: number) => Math.sin((along / length) * FULL + phase);

/// 0 — тече вздовж x, 1 — вздовж z.
export const findFlowAxis = ({ size, axis }: Pick<RiverPlan, "size" | "axis">) => axis ?? (size[0] > size[1] ? 0 : 1);

/// Відстані від точки до обох берегів. Форма залежить лише від світових координат і самого прямокутника.
function measureBanks({ center, size, axis, open }: RiverPlan, x: number, z: number) {
  const turned = findFlowAxis({ size, axis }) === 0;
  const [along, aside] = turned ? [x, z - center[1]] : [z, x - center[0]];
  const [length, side] = turned ? size : [size[1], size[0]];
  const isInside = Math.abs(aside) <= side / 2;
  const ahead = along - center[turned ? 0 : 1];
  const end = length / 2 - Math.abs(ahead);
  const shelf = end > 0 && open?.some((side) => ahead * side > 0) ? Infinity : end;
  const phase = (turned ? center[1] : center[0]) / 3700;
  const free = side - 2 * Math.min(1000, side * 0.12);
  const bend = wave(along, Math.max(14_000, free * 5), phase + 0.5 * wave(along, 23_000, phase * 1.7));
  const width = Math.max(Math.min(free, LEAST_WIDTH_MM), free * (0.8 + 0.2 * wave(along, 17_000, phase * 2.3)));
  const middle = (bend * (free - width)) / 2;
  /// Лише всередину: край, обрізаний прямокутником, інакше йшов би рівною лінією.
  const findNotch = (shift: number) => Math.min(900, width * 0.11) * (1 + wave(along, 6300, phase + shift)) * 0.5 + Math.min(300, width * 0.04) * (1 + wave(along, 1900, phase * 1.3 + shift * 2)) * 0.5;
  const left = aside - (middle - width / 2 + findNotch(0));
  const right = middle + width / 2 - findNotch(2.1) - aside;
  const outerShoal = Math.min(1000, width * 0.12) * smooth(0.1, 0.8, wave(along, 9100, phase * 0.7 + 1));
  return { left, right, bend, width, end, shelf, length, outerShoal, isInside };
}

/// Де лежать обидва береги (світові міліметри впоперек течії) на відмітці along.
export function findRiverBanks(plan: RiverPlan, along: number): [number, number] {
  const turned = findFlowAxis(plan) === 0;
  const middle = plan.center[turned ? 1 : 0];
  const { left, right } = turned ? measureBanks(plan, along, middle) : measureBanks(plan, middle, along);
  return [middle - left, middle + right];
}

/// Глибина русла в точці або null на суші.
export function findRiverDepth(plan: RiverPlan, x: number, z: number): { depth: number; isShoal: boolean } | null {
  const { left, right, bend, width, end, shelf, length, outerShoal } = measureBanks(plan, x, z);
  if (left <= 0 || right <= 0 || end <= 0) return null;
  const { deep } = plan;
  const bank = Math.min(1000, width * 0.3);
  const innerShoal = Math.min(3000, width * 0.33) * smooth(0.15, 0.7, Math.abs(bend));
  const [fromInner, fromOuter] = bend > 0 ? [left, right] : [right, left];
  const isShoal = fromInner < innerShoal || fromOuter < outerShoal;
  const findSlope = (away: number, shoal: number) => (away < shoal ? 100 + 300 * (away / shoal) : deep * smooth(-bank * 0.2, bank * 0.7, away - shoal));
  return { depth: Math.min(deep, findSlope(fromInner, innerShoal), findSlope(fromOuter, outerShoal), deep * smooth(0, Math.min(1500, length / 4), shelf)), isShoal };
}

/// Берег над водою сходить схилом, яким можна вийти, — лише всередині прямокутника.
function findBankRise(plan: RiverPlan, x: number, z: number): number {
  const { left, right, end, isInside } = measureBanks(plan, x, z);
  return end <= 0 || !isInside ? Infinity : -Math.min(left, right, 0) * BANK_SLOPE;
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
