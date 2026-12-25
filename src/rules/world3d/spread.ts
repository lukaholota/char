import type { Ruleset } from "@/rules/types";
import { findPointAlong } from "./movement/line";
import { BLOCKS_EFFECT } from "./solids";
import type { WorldSpace } from "./space";
import { findDistanceMm, type Vec3Mm } from "./units";

export type SpreadSpace = Pick<WorldSpace, "isRayClear" | "findLowestFloor">;
type Spot = { at: Vec3Mm; passed: number; from: Spot | null };

/// Огинають кути за описом. Редакція 2024 року цих слів у «Книзі гравця» більше не має: там зона спиняється на перешкоді.
const SPREADING_2014: ReadonlySet<string> = new Set("fog-cloud darkness insect-plague cloudkill incendiary-cloud stinking-cloud fireball delayed-blast-fireball meteor-swarm".split(" "));
const SPREADING: ReadonlySet<string> = new Set("sickening-radiance maddening-darkness conjure-the-deep-haze nerve-gas delerium-meteor-swarm".split(" "));

export const isSpreading = (ruleset: Ruleset, spell: string) => SPREADING.has(spell) || (ruleset === "RULES_2014" && SPREADING_2014.has(spell));

const CELL_MM = 500;
/// Місця сітки лежать обабіч справжньої дороги, тож шукаємо з запасом, а відповідь дає натягнута дорога.
const DETOUR_MM = 1000;
/// Натягнута дорога лишається довшою за найкоротшу на кілька сантиметрів.
const SLACK_MM = 50;
/// shortcut: далі за стільки місць дороги не шукаємо, і ціль лишається поза зоною; підняти, коли хмара на пів табору не зазирне за справжній ріг.
const SPOTS_LIMIT = 4000;
/// Натягнута дорога тулиться до стін: без проміжку вона пройшла б між стіною й підлогою, на якій та стоїть.
const GAP_MM = 1;
const STEPS: readonly Vec3Mm[] = [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, 1, 0], [0, -1, 0]];

/// Чи дотягується зона від origin хоч до однієї з точок вільним простором не далі, ніж на reachMm. Шукаємо від точок: замкнена кімната мала, і відповідь «ні» дешева.
/// За краєм світу дороги немає: стіна до самого краю не має бічного обходу.
/// Дорогу від попереднього місця перевіряємо, лише коли до місця дійшла черга: промінь — найдорожче, що тут є.
export function isReachedAround(space: SpreadSpace, origin: Vec3Mm, targets: readonly Vec3Mm[], reachMm: number): boolean {
  const queue: { spot: Spot; total: number }[] = [];
  const planned = new Map<string, number>();
  const reached = new Map<string, Spot>();
  const toKey = (at: Vec3Mm) => at.map((value, axis) => Math.round((value - targets[0][axis]) / CELL_MM)).join();
  const isEnd = (at: Vec3Mm) => at === origin || targets.includes(at);
  const isClear = (from: Vec3Mm, to: Vec3Mm) => space.isRayClear(from, to, BLOCKS_EFFECT, isEnd(from) || isEnd(to) ? undefined : -GAP_MM);
  const findTotal = ({ at, passed }: Spot) => passed + findDistanceMm(at, origin);
  const confirmWay = (spot: Spot): Spot | null => {
    if (!spot.from || isClear(spot.from.at, spot.at)) return spot;
    const near = listNear(spot.at).flatMap((at) => reached.get(toKey(at)) ?? []).filter(({ at }) => isClear(at, spot.at));
    const from = near.map((each) => leadTo(spot.at, each)).reduce<Spot | null>((best, next) => (best && best.passed <= next.passed ? best : next), null);
    return from && tighten(from, isClear);
  };
  const plan = (spot: Spot) => {
    const key = toKey(spot.at);
    if (reached.has(key) || spot.passed >= (planned.get(key) ?? Infinity) || findTotal(spot) > reachMm + DETOUR_MM) return;
    planned.set(key, spot.passed);
    pushByTotal(queue, { spot, total: findTotal(spot) });
  };
  const isReaching = (spot: Spot) => findTotal(spot) <= reachMm + DETOUR_MM && isClear(spot.at, origin) && tighten(leadTo(origin, spot), isClear).passed <= reachMm + SLACK_MM;
  const snapAxis = (value: number, base: number) => base + Math.round((value - base) / CELL_MM) * CELL_MM;
  const snap = ([x, y, z]: Vec3Mm): Vec3Mm => [snapAxis(x, targets[0][0]), snapAxis(y, targets[0][1]), snapAxis(z, targets[0][2])];
  for (const at of targets) plan(leadTo(snap(at), { at, passed: 0, from: null }));
  for (let count = 0; count < SPOTS_LIMIT; count += 1) {
    const next = queue.pop()?.spot;
    if (!next) return false;
    const key = toKey(next.at);
    if (reached.has(key)) continue;
    const spot = confirmWay(next);
    if (!spot || findTotal(spot) > reachMm + DETOUR_MM) {
      planned.delete(key);
      continue;
    }
    if (spot !== next && isReaching(spot.from!)) return true;
    if (findDistanceMm(spot.at, origin) <= 2 * CELL_MM && isReaching(spot)) return true;
    reached.set(key, spot);
    for (const at of listNear(spot.at)) if (space.findLowestFloor(at[0], at[2]) < Infinity) plan(leadTo(at, spot.from ?? spot));
  }
  return false;
}

const listNear = ([x, y, z]: Vec3Mm) => STEPS.map(([dx, dy, dz]): Vec3Mm => [x + dx * CELL_MM, y + dy * CELL_MM, z + dz * CELL_MM]);
const leadTo = (at: Vec3Mm, from: Spot): Spot => ({ at, from, passed: from.passed + findDistanceMm(from.at, at) });

const PULLS = 5;
const CUTS = 6;
/// Натягує дорогу, як нитку: кожен злам зрізаємо, доки хорда ще вільна. Обидва її кінці лежать на вже перевірених відрізках, тож кожна спроба — один промінь.
function tighten(end: Spot, isClear: (from: Vec3Mm, to: Vec3Mm) => boolean): Spot {
  let way: Vec3Mm[] = [];
  for (let spot: Spot | null = end; spot; spot = spot.from) way.unshift(spot.at);
  for (let pull = 0; pull < PULLS && way.length > 2; pull += 1) way = cutTurns(way, isClear);
  return way.slice(1).reduce<Spot>((from, at) => leadTo(at, from), { at: way[0], passed: 0, from: null });
}

function cutTurns(way: readonly Vec3Mm[], isClear: (from: Vec3Mm, to: Vec3Mm) => boolean): Vec3Mm[] {
  const cut: Vec3Mm[] = [way[0]];
  for (let index = 1; index < way.length - 1; index += 1) {
    const [before, turn, after] = [cut[cut.length - 1], way[index], way[index + 1]];
    if (isClear(before, after)) continue;
    let [share, tooFar] = [0, 1];
    for (let step = 0; step < CUTS; step += 1) {
      const middle = (share + tooFar) / 2;
      if (isClear(findPointAlong(turn, before, middle), findPointAlong(turn, after, middle))) share = middle;
      else tooFar = middle;
    }
    cut.push(...(share ? [findPointAlong(turn, before, share), findPointAlong(turn, after, share)] : [turn]));
  }
  return [...cut, way[way.length - 1]];
}


/// Черга впорядкована від найдовшого шляху до найкоротшого, тож наступний знімається з кінця.
function pushByTotal<Item extends { total: number }>(queue: Item[], item: Item) {
  let [low, high] = [0, queue.length];
  while (low < high) {
    const middle = (low + high) >> 1;
    if (queue[middle].total > item.total) low = middle + 1;
    else high = middle;
  }
  queue.splice(low, 0, item);
}
