import type { TerrainNode, WaterNode } from "../nodes";
import { findNodeBox, isPointInBox } from "./node-box";
import type { FlatPoint } from "./outline";
import { planRiver, type RiverCourse } from "./river-course";
import { findGroundHeight } from "./terrain-brush";

/// deep — глибина русла, яке доведеться прокопати, above — наскільки берег вищий за воду внизу.
export type FallDraft = { center: FlatPoint; size: FlatPoint; deep: number; above: number };

const REACH_MM = 6000;
const STEP_MM = 250;
const LEAST_DROP_MM = 1000;
const POOL_MM = 3000;
/// Берег, нижчий за воду лише на стільки, ще тримає її: струмінь через нього не піде.
const DAM_MM = 100;

type Sample = { at: number; level: number; ground: number; isWater: boolean };
type Way = { axis: 0 | 1; way: 1 | -1; source: Sample; foot: Sample; samples: Sample[] };

/// Водоспад між водою нагорі й низиною: лише завіса, коли вода вже дійшла до краю, інакше ще й русло до нього. null — нема звідки або нема куди падати.
export function planFall(tiles: readonly TerrainNode[], waters: readonly WaterNode[], draft: FallDraft): RiverCourse | null {
  const ways = ([0, 1] as const).flatMap((axis) => ([1, -1] as const).flatMap((way) => findWay(tiles, waters, draft, axis, way) ?? []));
  const nearestFirst = ways.sort((a, b) => a.foot.at - a.source.at - (b.foot.at - b.source.at));
  return nearestFirst.map((way) => (isOpen(way) ? hangCurtain(draft, way) : leadRiver(tiles, waters, draft, way))).find(isFed) ?? null;
}

const isOpen = ({ samples, source, foot }: Way) => samples.every(({ at, ground }) => at < source.at || at > foot.at || ground < source.level - DAM_MM);

/// Русло мусить починатися з води, що вже є, а струмінь — падати донизу.
const isFed = ({ reaches: [upper], falls: [fall], yaw }: RiverCourse) => !!fall && fall.height >= LEAST_DROP_MM && (!upper || !!upper.open?.includes(yaw === 0 || yaw === 90 ? -1 : 1));

function findWay(tiles: readonly TerrainNode[], waters: readonly WaterNode[], { center, size }: FallDraft, axis: 0 | 1, way: 1 | -1): Way | null {
  const most = size[axis] / 2 + REACH_MM;
  const samples = Array.from({ length: Math.floor((most * 2) / STEP_MM) + 1 }, (_, index) => index * STEP_MM - most).flatMap((at): Sample[] => {
    const [x, z] = shift(center, axis, way * at);
    const ground = findGroundHeight(tiles, x, z);
    if (ground === null) return [];
    const water = waters.find((node) => node.at[1] > ground && isPointInBox(findNodeBox(node), x, z));
    return [{ at, ground, level: water?.at[1] ?? ground, isWater: !!water }];
  });
  const source = samples.findLast(({ at, isWater }) => isWater && at <= 0);
  const foot = source && samples.find(({ at, level }) => at > source.at && at >= -size[axis] / 2 && level <= source.level - LEAST_DROP_MM);
  return foot ? { axis, way, source, foot, samples } : null;
}

function hangCurtain({ center, size }: FallDraft, { axis, way, source, foot, samples }: Way): RiverCourse {
  const beyond = samples.filter(({ at }) => at >= foot.at && at <= foot.at + POOL_MM);
  const bottom = Math.round(beyond.find(({ isWater }) => isWater)?.level ?? Math.min(...beyond.map(({ level }) => level)));
  const [x, z] = shift(center, axis, way * ((source.at + foot.at) / 2));
  return { reaches: [], falls: [{ center: [Math.round(x), Math.round(z)], width: size[1 - axis], bottom, height: Math.round(source.level) - bottom }], yaw: findYaw(axis, way), isCut: false };
}

function leadRiver(tiles: readonly TerrainNode[], waters: readonly WaterNode[], { center, size, deep, above }: FallDraft, { axis, way, source, foot }: Way): RiverCourse {
  const [from, to] = [[source.at - 1000, -1], [foot.at + POOL_MM, 1]].map(([at, side]): FlatPoint => shift(shift(center, axis, way * at), axis === 0 ? 1 : 0, (side * size[1 - axis]) / 2));
  return planRiver(tiles, waters, { from, to, y: source.level, above, deep, axis, hold: source.level });
}

const shift = ([x, z]: FlatPoint, axis: 0 | 1, by: number): FlatPoint => (axis === 0 ? [x + by, z] : [x, z + by]);
const findYaw = (axis: 0 | 1, way: 1 | -1): RiverCourse["yaw"] => (axis === 0 ? (way > 0 ? 90 : 270) : way > 0 ? 0 : 180);
