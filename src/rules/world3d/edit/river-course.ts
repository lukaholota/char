import type { TerrainNode, WaterNode } from "../nodes";
import { findNodeBox, isPointInBox } from "./node-box";
import { smooth } from "../templates/terrain";
import { digRiver, findFlowAxis, findRiverBanks, type RiverPlan } from "./riverbed";
import { changeHeights, findGroundHeight } from "./terrain-brush";

/// Річка як її провели: від першої точки до останньої; above — наскільки берег вищий за воду, axis — уздовж чого тече (коли не вздовж довшого боку), hold — рівень води, з якої вона витікає: присілий берег його не знижує, swing — на скільки русло звивається понад проведену ширину, isUneven — чи міняється ширина вздовж течії.
export type RiverDraft = { from: readonly [number, number]; to: readonly [number, number]; y: number; above: number; deep: number; axis?: 0 | 1; hold?: number; swing?: number; isUneven?: boolean };
export type RiverFall = { center: readonly [number, number]; width: number; bottom: number; height: number };
/// Плеса йдуть за течією, falls[i] — між i та i + 1. Повороти такі, щоб місцева вісь +z дивилась за течією. isCut — частина мазка лишилась без води, бо там довелося б текти вгору.
export type RiverCourse = { reaches: RiverPlan[]; falls: RiverFall[]; yaw: 0 | 90 | 180 | 270; isCut: boolean };

const STEP_MM = 500;
const LEAST_REACH_MM = 2000;
/// Кінець, що не дійшов до краю світу на стільки, дотягуємо: інакше там лишилася б стінка землі.
const EDGE_REACH_MM = 2000;
const EDGE_STEP_MM = 50;
const POOL_MM = 4000;
/// Річку часто доводять рівно до краю урвища: чаша під ним уже за кінцем мазка.
const LOOK_BEYOND_MM = 6000;
/// Завіса відривається від порога, а не від кінця плеса.
const FALL_BEYOND_MM = 1400;
const SEAM_BEYOND_MM = 1100;
/// На стільки річка заходить у ставок: далі там уже його вода, а дві поверхні на одному рівні мерехтять.
const JOIN_MM = 500;
/// Глибше річка в берег не врізається: каньйон майстер копає сам.
const MOST_CUT_MM = 1000;
const LEAST_FALL_MM = 500;
const STEEP = 0.8;
const CLIFF_REACH_MM = 3000;
const BOWL_REACH_MM = 3000;

/// top — найвищий рівень води, що не виходить із берегів; level — те саме з огляду на все вище за течією; water — вода, що вже тут є.
type Sample = { at: number; top: number; level: number; water: number | null };
type Reach = { from: number; to: number; surface: number };

/// Річка сходить за землею плесами; де землі бракує, між ними стає водоспад.
export function planRiver(tiles: readonly TerrainNode[], waters: readonly WaterNode[], draft: RiverDraft): RiverCourse {
  const { from, to, y, above, deep, hold = Infinity, swing = 0, isUneven } = draft;
  const center: [number, number] = [Math.round((from[0] + to[0]) / 2), Math.round((from[1] + to[1]) / 2)];
  const size: [number, number] = [Math.abs(to[0] - from[0]), Math.abs(to[1] - from[1])];
  const axis = findFlowAxis({ size, axis: draft.axis });
  const length = size[axis];
  size[1 - axis] += 2 * swing;
  const drawnWay = to[axis] >= from[axis] ? 1 : -1;
  const [drawn, turned] = ([drawnWay, -drawnWay] as (1 | -1)[]).map((way) => {
    const profile = measureProfile(tiles, waters, axis, { above, hold }, center, size, way);
    return { way, ...findStretch(profile, length) };
  });
  const { way, stretch, near, far } = turned.far - turned.near > drawn.far - drawn.near + LOOK_BEYOND_MM / 2 ? turned : drawn;
  const yaw = (axis === 0 ? (way > 0 ? 90 : 270) : way > 0 ? 0 : 180) as RiverCourse["yaw"];
  const start = center[axis] - (way * length) / 2;
  const { samples, isFromWater, isIntoWater, isCut } = stretch;
  const steps = samples.length ? layReaches(samples, near, far, isIntoWater) : [{ from: near, to: far, surface: y - above }];
  const findGap = (at: number, side: 1 | -1) => findEdgeGap(tiles, axis, center, start + way * at, (side * way) as 1 | -1);
  const [head, tail] = [isFromWater ? null : findGap(steps[0].from, -1), isIntoWater ? null : findGap(steps[steps.length - 1].to, 1)];
  steps[0].from -= head ?? 0;
  steps[steps.length - 1].to += tail ?? 0;
  const reaches = steps.map((step, index): RiverPlan => {
    const [middle, long] = [Math.round(start + (way * (step.from + step.to)) / 2), Math.round(step.to - step.from)];
    const open = [...(index > 0 || isFromWater || head !== null ? [-1] : []), ...(index < steps.length - 1 || isIntoWater || tail !== null ? [1] : [])];
    return { center: axis === 0 ? [middle, center[1]] : [center[0], middle], size: axis === 0 ? [long, size[1]] : [size[0], long], surface: Math.round(step.surface), deep, axis, open: open.map((side) => (side * way) as 1 | -1), ...(swing && { swing }), ...(isUneven && { isUneven }) };
  });
  const falls = reaches.slice(1).map((lower, index): RiverFall => {
    const lip = steps[index].to;
    const [along, [left, right]] = [Math.round(start + way * (lip + FALL_BEYOND_MM)), findRiverBanks(reaches[index], start + way * lip)];
    const aside = Math.round((left + right) / 2);
    return { center: axis === 0 ? [along, aside] : [aside, along], width: Math.round(right - left), bottom: lower.surface, height: reaches[index].surface - lower.surface };
  });
  return { reaches, falls, yaw, isCut };
}

/// Скільки від кінця русла до краю світу; null — далі ще земля.
function findEdgeGap(tiles: readonly TerrainNode[], axis: 0 | 1, center: readonly [number, number], at: number, side: 1 | -1): number | null {
  const isLand = (away: number) => findGroundHeight(tiles, axis === 0 ? at + side * away : center[0], axis === 0 ? center[1] : at + side * away) !== null;
  if (!tiles.length || isLand(EDGE_REACH_MM)) return null;
  let gap = EDGE_STEP_MM;
  while (isLand(gap)) gap += EDGE_STEP_MM;
  return gap;
}

/// Нижні плеса копаємо першими: тоді верхнє знає, де його поріг.
export function digCourse(tiles: readonly TerrainNode[], { reaches, falls }: RiverCourse): TerrainNode[] {
  const dug = reaches.reduceRight((land: readonly TerrainNode[], plan, index) => {
    const isBowled = index > 0 && falls[index - 1].height >= LEAST_FALL_MM;
    const deeper = isBowled ? digBowl(land, plan, falls[index - 1]) : land;
    return replaceTiles(deeper, digRiver(deeper, index < falls.length ? stretchToSeam(plan, falls[index]) : plan));
  }, tiles);
  return dug.filter((tile, index) => tile !== tiles[index]);
}

const replaceTiles = (tiles: readonly TerrainNode[], changed: readonly TerrainNode[]) => tiles.map((tile) => changed.find(({ id }) => id === tile.id) ?? tile);

/// Струмінь вибиває під собою чашу, глибшу за русло. Вище за течією землі не чіпаємо: там поріг.
function digBowl(tiles: readonly TerrainNode[], { center, size, surface, deep, axis = 1 }: RiverPlan, fall: RiverFall): TerrainNode[] {
  const way = Math.sign(center[axis] - fall.center[axis]) || 1;
  const head = center[axis] - (way * size[axis]) / 2;
  const [reach, half] = [Math.min(BOWL_REACH_MM, size[axis]), Math.min(size[1 - axis] / 2, fall.width / 2 + 500)];
  const bowl = deep + Math.min(1000, fall.height * 0.25);
  return replaceTiles(tiles, changeHeights(tiles, [fall.center[0], surface, fall.center[1]], Math.max(reach, half) + FALL_BEYOND_MM, (height, x, z) => {
    const [along, aside] = axis === 0 ? [x, z] : [z, x];
    const ahead = (along - head) * way;
    const share = Math.hypot(ahead / reach, (aside - fall.center[1 - axis]) / half);
    return ahead < 0 || share >= 1 ? height : Math.min(height, surface - bowl * smooth(0, 0.55, 1 - share));
  }));
}

/// Русло тягнеться трохи далі за плесо, інакше смужка нерушеної землі стала б греблею перед водоспадом.
function stretchToSeam(plan: RiverPlan, fall: RiverFall): RiverPlan {
  const axis = findFlowAxis(plan);
  const way = Math.sign(fall.center[axis] - plan.center[axis]);
  const [center, size] = [[...plan.center] as [number, number], [...plan.size] as [number, number]];
  center[axis] += (way * SEAM_BEYOND_MM) / 2;
  size[axis] += SEAM_BEYOND_MM;
  return { ...plan, center, size };
}

/// Найнижче впоперек: край урвища буває навскіс, а плесо не має висіти кутом над схилом.
function measureProfile(tiles: readonly TerrainNode[], waters: readonly WaterNode[], axis: 0 | 1, { above, hold }: { above: number; hold: number }, center: readonly [number, number], size: readonly [number, number], way: 1 | -1): Sample[] {
  const readWater = (x: number, z: number, ground: number) => waters.find((water) => water.at[1] > ground && isPointInBox(findNodeBox(water), x, z))?.at[1] ?? null;
  const [length, side] = [size[axis], size[1 - axis]];
  return Array.from({ length: Math.floor((length + LOOK_BEYOND_MM) / STEP_MM) + 1 }, (_, index) => index * STEP_MM).flatMap((at) => {
    const along = center[axis] + way * (at - length / 2);
    const across = [0, -0.5, -0.25, 0.25, 0.5].flatMap((share) => {
      const aside = center[1 - axis] + share * side;
      const [x, z] = axis === 0 ? [along, aside] : [aside, along];
      const ground = findGroundHeight(tiles, x, z);
      if (ground === null) return [];
      const water = readWater(x, z, ground);
      return [{ water, top: water ?? (ground >= hold ? hold : ground - above) }];
    });
    const top = Math.min(...across.map((point) => point.top));
    return across.length ? [{ at, top, level: top, water: across[0].water }] : [];
  });
}

/// Найдовша частина мазка, де вода сходить донизу, не врізаючись у пагорб.
function findStretch(profile: readonly Sample[], length: number) {
  const parts: Sample[][] = [];
  for (const sample of profile) {
    const part = parts.at(-1);
    const level = Math.min(sample.top, part?.at(-1)?.level ?? Infinity);
    if (part && sample.top - level <= MOST_CUT_MM) part.push({ ...sample, level });
    else if (sample.at <= length) parts.push([sample]);
    else break;
  }
  const findEnd = (part: readonly Sample[]) => Math.min(length, part.at(-1)?.at ?? 0);
  const samples = parts.reduce((best, part) => (findEnd(part) - part[0].at > findEnd(best) - best[0].at ? part : best), parts[0] ?? []);
  if (!samples.length) return { near: 0, far: length, stretch: { samples, isFromWater: false, isIntoWater: false, isCut: false } };
  const joins = findJoins(samples, length);
  const [head, tail] = [samples[0].at, findEnd(samples)];
  /// Уступ, з якого річка починається, лишаємо цілим.
  const near = joins.near ?? (head > 0 && tail - head > LEAST_REACH_MM + 1000 ? head + 1000 : head);
  const far = Math.max(joins.far ?? tail, near + LEAST_REACH_MM);
  return { near, far, stretch: { samples, isFromWater: joins.near !== null, isIntoWater: joins.far !== null, isCut: head > LEAST_REACH_MM || length - tail > LEAST_REACH_MM } };
}

/// Де річка виходить із води й де в неї впадає.
function findJoins(samples: readonly Sample[], length: number): { near: number | null; far: number | null } {
  const inside = samples.filter(({ at }) => at <= length);
  const [first, last] = [inside.findIndex(({ water }) => water === null), inside.findLastIndex(({ water }) => water === null)];
  const near = first > 0 ? inside[first].at - JOIN_MM : null;
  const far = last >= 0 && last < inside.length - 1 ? inside[last].at + JOIN_MM : null;
  return (far ?? length) - (near ?? 0) < LEAST_REACH_MM ? { near: null, far: null } : { near, far };
}

/// Плеса рівні, тож пологий схил — це сходинки. Коли остання виходить замалою для водоспаду, ділимо схил дрібніше.
function layReaches(samples: readonly Sample[], near: number, far: number, isIntoWater: boolean): Reach[] {
  const plans = [1, 0.85, 0.7, 0.55].map((share) => layWithDrop(samples, near, far, isIntoWater, MOST_CUT_MM * share));
  return plans.find((reaches) => reaches.every(({ surface }, index) => index === 0 || reaches[index - 1].surface - surface >= LEAST_FALL_MM)) ?? plans[0];
}

function layWithDrop(samples: readonly Sample[], near: number, far: number, isIntoWater: boolean, mostDrop: number): Reach[] {
  const find = (at: number) => samples.findIndex((sample) => sample.at >= at);
  const findDrop = (from: number, to: number) => (from < 0 || to < 0 ? 0 : samples[from].level - samples[to].level);
  const reaches: Reach[] = [];
  let from = findQuietStart(samples, near, (at) => findDrop(find(at), find(at + LEAST_REACH_MM)));
  if (far - from < LEAST_REACH_MM) from = near;
  let lip: number | null = null;
  for (;;) {
    let foot = find(from + LEAST_REACH_MM);
    if (foot < 0) break;
    if (lip !== null) {
      while (samples[foot + 1] && isSteep(samples, foot + 1) && samples[foot + 1].at - lip <= CLIFF_REACH_MM + findDrop(find(lip), foot + 1)) foot += 1;
      if (from + LEAST_REACH_MM > far && findDrop(find(lip), foot) <= MOST_CUT_MM) break;
    }
    const most = lip === null ? far : Math.max(far, samples[foot].at, from + (isIntoWater ? LEAST_REACH_MM : POOL_MM));
    const isUnderCliff = lip !== null && findDrop(find(lip), foot) > MOST_CUT_MM * 2;
    const end = findReachEnd(samples, isUnderCliff ? foot : find(from), foot, most, mostDrop);
    const isWhole = !samples[end + 1] || samples[end + 1].at > most;
    const to = isWhole ? most : samples[end].at;
    reaches.push({ from, to, surface: samples[end].level });
    if (isWhole && (to > far || isIntoWater || findDrop(end, find(to + LEAST_REACH_MM)) <= MOST_CUT_MM)) break;
    [lip, from] = [to, to + SEAM_BEYOND_MM];
  }
  return reaches.length ? reaches : [{ from: near, to: far, surface: Math.min(...samples.map(({ level }) => level)) }];
}

const isSteep = (samples: readonly Sample[], index: number) => samples[index - 1].level - samples[index].level > STEP_MM * STEEP;

/// Почата над самим урвищем річка починається під ним: для плеса нагорі немає місця.
const findQuietStart = (samples: readonly Sample[], near: number, findDropAfter: (at: number) => number) =>
  samples.find(({ at }) => at >= near && at <= near + LOOK_BEYOND_MM && findDropAfter(at) <= MOST_CUT_MM)?.at ?? near;

/// Останнє місце, де плесо ще не врізалося в берег глибше за mostDrop; з краю урвища відступаємо на рівне.
function findReachEnd(samples: readonly Sample[], head: number, foot: number, most: number, mostDrop: number): number {
  let [end, top] = [foot, Math.max(samples[head].top, samples[foot].top)];
  while (samples[end + 1] && samples[end + 1].at <= most) {
    const next = samples[end + 1];
    top = Math.max(top, next.top);
    if (top - next.level > mostDrop) {
      while (end > foot && isSteep(samples, end)) end -= 1;
      break;
    }
    end += 1;
  }
  return end;
}
