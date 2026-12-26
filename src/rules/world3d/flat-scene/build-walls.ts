import { WORLD_LIMITS, type WallNode, type WallOpening } from "../nodes";
import type { MakeId } from "../edit/document";
import { findWallPlace, fitOpening, OPENING_PRESETS } from "../edit/openings";
import type { FlatPoint } from "../edit/outline";
import { buildWallChain, type WallStyle } from "../edit/walls";
import type { FlatPlace } from "./scene";
import { findNearestOnEdge, isSamePlace, measure, type Gap, type WallPath } from "./wall-paths";

const LONGEST_MM = 120_000;
/// Середній герой завширшки 800 мм; вужчі двері й арки стають такими, якщо стіна дозволяє.
const NARROWEST_MM = 850;
const WIDE_MM = 2000;
const LINTEL_MM = 300;
/// Стовпчик між сусідніми отворами й біля краю стіни; два міліметри — на округлення.
const POST_MM = 152;
const PASSAGE_MM = 900;
const LEAST_WINDOW_MM = 400;
const WIDEST_MM = 20_000;
/// Дрібне тремтіння руки зникає; у печері зникає й дрібний злам, бо кожен відрізок — окрема стіна.
const WOBBLE_MM: Record<FlatPlace, number> = { dungeon: 80, building: 80, outdoors: 80, cave: 120 };

type Refused = { narrow: number; crowded: number };

export function buildPathWalls(paths: readonly WallPath[], place: FlatPlace, style: WallStyle, makeId: MakeId): { walls: WallNode[] } & Refused {
  const isShared = findSharedPoints(paths);
  const built = paths.map((path, index) => {
    const gaps = path.gaps.flatMap(splitWideGap);
    const corners = splitLongSpans(simplify(path, WOBBLE_MM[place]), path.isClosed, gaps);
    const isJoint = (point: FlatPoint) => isShared(point, index) || corners.some((corner) => isSamePlace(corner, point));
    return cutGaps(buildWallChain(corners, path.isClosed, 0, style, makeId), corners, gaps, isJoint, makeId);
  });
  return { walls: built.flatMap(({ walls }) => walls), narrow: built.reduce((sum, { narrow }) => sum + narrow, 0), crowded: built.reduce((sum, { crowded }) => sum + crowded, 0) };
}

/// Чи проходить через точку ще якась лінія стін.
function findSharedPoints(paths: readonly WallPath[]): (point: FlatPoint, path: number) => boolean {
  const owners = new Map<string, Set<number>>();
  paths.forEach(({ points }, index) => points.forEach((point) => owners.set(point.join(), (owners.get(point.join()) ?? new Set()).add(index))));
  return (point, path) => [...(owners.get(point.join()) ?? [])].some((owner) => owner !== path);
}

/// Ширшого отвору світ не приймає: брама на пів мапи стає рядом брам зі стовпами.
function splitWideGap({ line, from, to }: Gap): Gap[] {
  const parts = Math.ceil(measure(from, to) / WIDEST_MM);
  const place = (share: number): FlatPoint => [Math.round(from[0] + (to[0] - from[0]) * share), Math.round(from[1] + (to[1] - from[1]) * share)];
  return Array.from({ length: parts }, (_, index) => ({ line, from: place(index / parts), to: place((index + 1) / parts) }));
}

/// Лишає кути, а не всі намальовані точки: пряма стіна з дверима — одна стіна.
function simplify({ points, isClosed }: WallPath, wobble: number): FlatPoint[] {
  if (!isClosed) return dropWobble(points, wobble);
  const start = points.reduce((best, _, index) => (findBend(points, index) > findBend(points, best) ? index : best), 0);
  const ring = [...points.slice(start), ...points.slice(0, start)];
  const far = ring.reduce((best, point, index) => (measure(ring[0], point) > measure(ring[0], ring[best]) ? index : best), 0);
  const corners = [...dropWobble(ring.slice(0, far + 1), wobble), ...dropWobble([...ring.slice(far), ring[0]], wobble).slice(1, -1)];
  return corners.length > 2 ? corners : ring;
}

function findBend(points: readonly FlatPoint[], index: number): number {
  const [before, at, after] = [points[(index - 1 + points.length) % points.length], points[index], points[(index + 1) % points.length]];
  const turn = Math.atan2(at[1] - before[1], at[0] - before[0]) - Math.atan2(after[1] - at[1], after[0] - at[0]);
  return Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn)));
}

function dropWobble(points: readonly FlatPoint[], wobble: number): FlatPoint[] {
  const [first, last] = [points[0], points[points.length - 1]];
  const strays = points.map((point) => measure(point, findNearestOnEdge(point, first, last)));
  const farthest = strays.indexOf(Math.max(...strays));
  if (strays[farthest] <= wobble) return [first, last];
  return [...dropWobble(points.slice(0, farthest + 1), wobble), ...dropWobble(points.slice(farthest), wobble).slice(1)];
}

/// Стіна має межу довжини й отворів; ділимо навпіл поза отворами, а суцільний їх ряд — на межі двох.
function splitLongSpans(corners: FlatPoint[], isClosed: boolean, gaps: readonly Gap[]): FlatPoint[] {
  const count = isClosed ? corners.length : corners.length - 1;
  const split = (from: FlatPoint, to: FlatPoint): FlatPoint[] => {
    const own = gaps.filter((gap) => isOnSpan(gap, from, to));
    if (measure(from, to) <= LONGEST_MM && own.length <= WORLD_LIMITS.openings) return [from];
    const middle = findFreeMiddle(from, to, own);
    return middle ? [...split(from, middle), ...split(middle, to)] : [from];
  };
  const starts = Array.from({ length: count }, (_, index) => split(corners[index], corners[(index + 1) % corners.length])).flat();
  return isClosed ? starts : [...starts, corners[corners.length - 1]];
}

function findFreeMiddle(from: FlatPoint, to: FlatPoint, gaps: readonly Gap[]): FlatPoint | null {
  const length = measure(from, to);
  const spans = gaps.map((gap) => [measure(from, gap.from), measure(from, gap.to)].sort((a, b) => a - b));
  const isFree = (at: number, apart: number) => at > NARROWEST_MM && at < length - NARROWEST_MM && spans.every(([start, end]) => at <= start - apart || at >= end + apart);
  const shifts = Array.from({ length: Math.ceil(length / 2 / LINTEL_MM) }, (_, step) => step * LINTEL_MM);
  const byMiddle = (a: number, b: number) => Math.abs(a - length / 2) - Math.abs(b - length / 2);
  const at = shifts.flatMap((shift) => [length / 2 + shift, length / 2 - shift]).find((place) => isFree(place, LINTEL_MM)) ?? spans.flat().sort(byMiddle).find((place) => isFree(place, -1));
  return at === undefined ? null : [Math.round(from[0] + ((to[0] - from[0]) * at) / length), Math.round(from[1] + ((to[1] - from[1]) * at) / length)];
}

const findStray = (point: FlatPoint, from: FlatPoint, to: FlatPoint) => measure(point, findNearestOnEdge(point, from, to));
const findGapStray = (gap: Gap, from: FlatPoint, to: FlatPoint) => findStray(gap.from, from, to) + findStray(gap.to, from, to);
const isOnSpan = (gap: Gap, from: FlatPoint, to: FlatPoint) => findGapStray(gap, from, to) < WOBBLE_MM.cave * 2;

function cutGaps(walls: readonly WallNode[], corners: readonly FlatPoint[], gaps: readonly Gap[], isJoint: (point: FlatPoint) => boolean, makeId: MakeId): { walls: WallNode[] } & Refused {
  const hosted = walls.map((): Gap[] => []);
  for (const gap of gaps) {
    const strays = walls.map((_, index) => findGapStray(gap, corners[index], corners[(index + 1) % corners.length]));
    hosted[strays.indexOf(Math.min(...strays))].push(gap);
  }
  const spans = walls.map((wall, index) => hosted[index].map((gap) => findSpan(wall, gap, isJoint)));
  const wide = spans.map((list) => list.filter(({ gap, start, end }) => end - start >= (gap.line.kind === "window" ? LEAST_WINDOW_MM : NARROWEST_MM)));
  const placed = walls.map((wall, index) => partSpans(wide[index]).reduce((cut, span) => addSpan(cut, span, makeId), wall));
  const count = (lists: readonly { length: number }[]) => lists.reduce((sum, { length }) => sum + length, 0);
  return { walls: placed, narrow: gaps.length - count(wide), crowded: count(wide) - count(placed.map(({ openings }) => openings)) };
}

type Span = { gap: Gap; start: number; end: number };

/// Отвір займає всю прогалину, а біля рогу чи чужої стіни відступає на її товщину. Двері, яким бракує проходу, заходять у свою стіну далі від рогу.
function findSpan(wall: WallNode, gap: Gap, isJoint: (point: FlatPoint) => boolean): Span {
  const edges = [gap.from, gap.to].map((point) => ({ at: findWallPlace(wall, [point[0], 0, point[1]]), pull: isJoint(point) ? Math.ceil(wall.size[2] / 2) : 0 }));
  const [near, far] = edges.sort((a, b) => a.at - b.at);
  const reach = Math.floor(wall.size[0] / 2) - POST_MM;
  const [start, end] = [Math.max(-reach, near.at + near.pull), Math.min(reach, far.at - far.pull)];
  const passage = Math.max(NARROWEST_MM, Math.min(PASSAGE_MM, far.at - near.at));
  if (gap.line.kind === "window" || end - start >= passage || (near.pull && far.pull)) return { gap, start, end };
  if (near.pull) return { gap, start, end: Math.min(reach, start + passage) };
  if (far.pull) return { gap, start: Math.max(-reach, end - passage), end };
  const from = Math.max(-reach, Math.min(reach - passage, Math.round((start + end - passage) / 2)));
  return { gap, start: from, end: Math.min(reach, from + passage) };
}

/// Отвори впритул стискаються, щоб між ними став стовпчик; прохід дверей лишається. Де місця справді немає, вікно поступається дверям.
function partSpans(spans: readonly Span[]): Span[] {
  const kept: Span[] = [];
  for (const span of [...spans].sort((a, b) => a.start + a.end - b.start - b.end)) {
    let next: Span | null = span;
    while (next && kept.length) {
      const before = kept[kept.length - 1];
      const pair = squeezePair(before, next);
      if (pair) [kept[kept.length - 1], next] = pair;
      if (pair) break;
      if (before.gap.line.kind === "window" && next.gap.line.kind === "door") kept.pop();
      else next = null;
    }
    if (next) kept.push(next);
  }
  return kept;
}

function squeezePair(before: Span, after: Span): [Span, Span] | null {
  const lack = Math.max(0, before.end + POST_MM - after.start);
  const [left, right] = [before, after].map(findSpare);
  if (left + right < lack) return null;
  const taken = Math.min(left, Math.max(Math.ceil(lack / 2), lack - right));
  return [{ ...before, end: before.end - taken }, { ...after, start: after.start + lack - taken }];
}

const findSpare = ({ gap, start, end }: Span) => Math.max(0, end - start - (gap.line.kind === "window" ? LEAST_WINDOW_MM : PASSAGE_MM));

function addSpan(wall: WallNode, { gap, start, end }: Span, makeId: MakeId): WallNode {
  if (wall.openings.length >= WORLD_LIMITS.openings) return wall;
  const opening = fitOpening(wall, { id: makeId("opening"), ...findOpeningLook(gap, end - start, wall.size[1]), at: Math.round((start + end) / 2), width: end - start });
  return opening ? { ...wall, openings: [...wall.openings, opening] } : wall;
}

function findOpeningLook({ line }: Gap, width: number, wallHeight: number): Omit<WallOpening, "id" | "at" | "width"> {
  const { door, gate, window } = OPENING_PRESETS;
  const isOpen = line.isOpen && line.lock === "none" && { isOpen: true as const };
  if (line.kind === "window") return { kind: "window", height: window.height, sill: window.sill, ...isOpen, ...(line.isCurtained && { hasCurtain: true, isCurtained: true }) };
  const height = Math.min(wallHeight - LINTEL_MM, width > WIDE_MM ? gate.height : door.height);
  return { kind: "door", height, sill: 0, ...isOpen, ...(line.lock === "locked" && { isBarred: true }), ...(line.lock === "secret" && { isSecret: true }) };
}
