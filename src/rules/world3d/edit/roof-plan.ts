import type { WallNode } from "../nodes";
import { rotateFlat } from "../units";
import { findNodeBox, listBoxCorners } from "./node-box";
import { findArea, type FlatPoint } from "./outline";

/// Прямокутник під одним дахом у власних осях будівлі: хребет уздовж length. open — чи виходить назовні кожен торець.
export type RoofPart = { x: number; z: number; isAlongX: boolean; length: number; span: number; open: [boolean, boolean] };
export type RoofLayout = { origin: FlatPoint; yaw: number; parts: RoofPart[]; hasEnds: boolean };
type Span = { from: number; to: number };
type Rect = { x: Span; z: Span };
type Segment = readonly [FlatPoint, FlatPoint];

const MERGE_MM = 400;
const SLANT_CELLS = 24;
/// Восьмикутник займає 0,83 свого прямокутника, круг — 0,79.
const LEAST_FILL = 0.7;

/// Чи обгороджують ці стіни хоч якусь площу.
export const isEnclosing = (walls: readonly WallNode[]) => walls.length > 2 && measurePlan(walls).covered > 0;

function measurePlan(walls: readonly WallNode[]) {
  const longest = walls.reduce((best, wall) => (wall.size[0] > best.size[0] ? wall : best));
  const yaw = longest.yaw - Math.round(longest.yaw / 90) * 90;
  const listCorners = (isThin: boolean) => walls.flatMap((wall) => listBoxCorners(findNodeBox(isThin ? { ...wall, size: [wall.size[0], wall.size[1], 20] } : wall))).map(([x, , z]): FlatPoint => [x, z]);
  const [origin] = listCorners(true);
  const toLocal = ([x, z]: FlatPoint): FlatPoint => { const flat = rotateFlat(x - origin[0], z - origin[1], -yaw); return [flat.x, flat.z]; };
  const segments = walls.map((wall): Segment => {
    const reach = wall.size[0] / 2 + wall.size[2] / 2;
    const flat = rotateFlat(reach, 0, wall.yaw);
    return [toLocal([wall.at[0] - flat.x, wall.at[2] - flat.z]), toLocal([wall.at[0] + flat.x, wall.at[2] + flat.z])];
  });
  const isSlanted = segments.some(([a, b]) => Math.min(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])) > MERGE_MM);
  const local = listCorners(isSlanted).map(toLocal);
  const whole: Rect = { x: findSpan(local.map(([x]) => x)), z: findSpan(local.map(([, z]) => z)) };
  const breaks = isSlanted ? { x: cutEvenly(whole.x), z: cutEvenly(whole.z) } : findBreaks(segments, whole);
  const found = findCoveredCells(breaks.x, breaks.z, segments);
  const cells = isSlanted ? found : widenCells(found, breaks, segments);
  const covered = cells.reduce((sum, { x, z }) => sum + measure(x) * measure(z), 0);
  return { origin, yaw, whole, isSlanted, cells, covered };
}

/// Дах повторює контур стін: головний прямокутник і крила, що впираються в його хребет. null — план заскладний.
export function planRoof(walls: readonly WallNode[]): RoofLayout | null {
  const { origin, yaw, whole, isSlanted, cells, covered } = measurePlan(walls);
  const layout = (parts: RoofPart[], hasEnds: boolean): RoofLayout => ({ origin, yaw, parts, hasEnds });
  if (!covered || covered > measure(whole.x) * measure(whole.z) * 0.999) return layout([buildMain(whole)], covered > 0);
  if (isSlanted) return covered > measure(whole.x) * measure(whole.z) * LEAST_FILL ? layout([buildMain(whole)], false) : null;
  const parts = splitIntoWings(cells, { x: listEdges(cells, "x"), z: listEdges(cells, "z") });
  return parts && layout(parts, true);
}

const measure = ({ from, to }: Span) => to - from;
const findMiddle = ({ from, to }: Span) => (from + to) / 2;
const findSpan = (values: readonly number[]): Span => ({ from: Math.min(...values), to: Math.max(...values) });
const cutEvenly = ({ from, to }: Span) => Array.from({ length: SLANT_CELLS + 1 }, (_, index) => from + ((to - from) * index) / SLANT_CELLS);

function findBreaks(segments: readonly Segment[], whole: Rect): { x: number[]; z: number[] } {
  const pick = (axis: 0 | 1, { from, to }: Span) => {
    const lines = segments.filter(([a, b]) => Math.abs(a[axis] - b[axis]) < MERGE_MM && Math.abs(a[1 - axis] - b[1 - axis]) > MERGE_MM).map(([a, b]) => (a[axis] + b[axis]) / 2).sort((a, b) => a - b);
    const inner = lines.filter((value, index) => value > from + MERGE_MM && value < to - MERGE_MM && (index === 0 || value - lines[index - 1] > MERGE_MM));
    return [from, ...inner, to];
  };
  return { x: pick(0, whole.x), z: pick(1, whole.z) };
}

const listEdges = (cells: readonly Rect[], axis: keyof Rect) => [...new Set(cells.flatMap((cell) => [cell[axis].from, cell[axis].to]))].sort((a, b) => a - b);

/// Зовнішній край міряно по лицю стіни, а внутрішній злам — по її осі. Злам, за яким знадвору порожньо, теж виходить на лице, інакше хребет крила лежав би збоку від середини фронтону.
function widenCells(cells: readonly Rect[], breaks: Record<keyof Rect, number[]>, segments: readonly Segment[]): Rect[] {
  const moveEdges = (axis: keyof Rect) => {
    const across = axis === "x" ? "z" : "x";
    const lane = axis === "x" ? 0 : 1;
    const [first, last] = [breaks[axis][0], breaks[axis].at(-1)!];
    const outer = segments.filter(([a, b]) => Math.abs(a[lane] - b[lane]) < 1).map(([a]) => Math.min(a[lane] - first, last - a[lane]));
    const half = Math.max(0, Math.min(MERGE_MM, ...outer));
    const lies = (cell: Rect, at: number, side: "from" | "to") => cell[axis][side] === at;
    return new Map(breaks[axis].slice(1, -1).map((at) => {
      const isBare = (inner: "from" | "to", beyond: "from" | "to") => cells.some((cell) => lies(cell, at, inner) && !cells.some((other) => lies(other, at, beyond) && other[across].from === cell[across].from));
      return [at, at + half * (Number(isBare("to", "from")) - Number(isBare("from", "to")))];
    }));
  };
  const [x, z] = [moveEdges("x"), moveEdges("z")];
  const move = ({ from, to }: Span, moved: Map<number, number>): Span => ({ from: moved.get(from) ?? from, to: moved.get(to) ?? to });
  return cells.map((cell) => ({ x: move(cell.x, x), z: move(cell.z, z) }));
}

/// Клітинки, до яких знадвору не дійти, не перетнувши стіни. Внутрішні перегородки не заважають.
function findCoveredCells(xs: readonly number[], zs: readonly number[], segments: readonly Segment[]): Rect[] {
  const pad = (values: readonly number[]) => [values[0] - 2000, ...values, values[values.length - 1] + 2000];
  const [wideX, wideZ] = [pad(xs), pad(zs)];
  const [columns, rows] = [wideX.length - 1, wideZ.length - 1];
  const middle = (column: number, row: number): FlatPoint => [(wideX[column] + wideX[column + 1]) / 2, (wideZ[row] + wideZ[row + 1]) / 2];
  const seen = new Set(["0 0"]);
  const queue: [number, number][] = [[0, 0]];
  for (let next = queue.pop(); next; next = queue.pop()) {
    const [column, row] = next;
    for (const [toColumn, toRow] of [[column + 1, row], [column - 1, row], [column, row + 1], [column, row - 1]]) {
      const key = `${toColumn} ${toRow}`;
      if (toColumn < 0 || toRow < 0 || toColumn >= columns || toRow >= rows || seen.has(key)) continue;
      const way: Segment = [middle(column, row), middle(toColumn, toRow)];
      if (segments.some((wall) => doCross(way, wall))) continue;
      seen.add(key);
      queue.push([toColumn, toRow]);
    }
  }
  return xs.slice(1).flatMap((toX, column) => zs.slice(1).flatMap((toZ, row) => (seen.has(`${column + 1} ${row + 1}`) ? [] : [{ x: { from: xs[column], to: toX }, z: { from: zs[row], to: toZ } }])));
}

function doCross([a, b]: Segment, [c, d]: Segment): boolean {
  const side = (p: FlatPoint, q: FlatPoint, r: FlatPoint) => Math.sign(findArea([p, q, r]));
  return side(a, b, c) !== side(a, b, d) && side(c, d, a) !== side(c, d, b);
}

function splitIntoWings(cells: readonly Rect[], { x: xs, z: zs }: { x: readonly number[]; z: readonly number[] }): RoofPart[] | null {
  const spans = (values: readonly number[]) => values.flatMap((from, index) => values.slice(index + 1).map((to): Span => ({ from, to })));
  const rects = spans(xs).flatMap((x) => spans(zs).map((z): Rect => ({ x, z })));
  const area = (rect: Rect) => measure(rect.x) * measure(rect.z);
  const isWithin = (cell: Rect, rect: Rect) => cell.x.from >= rect.x.from && cell.x.to <= rect.x.to && cell.z.from >= rect.z.from && cell.z.to <= rect.z.to;
  const isFull = (rect: Rect, free: readonly Rect[]) => Math.abs(free.filter((cell) => isWithin(cell, rect)).reduce((sum, cell) => sum + area(cell), 0) - area(rect)) < 1;
  const width = (rect: Rect) => Math.min(measure(rect.x), measure(rect.z));
  const main = rects.filter((rect) => isFull(rect, cells)).sort((a, b) => width(b) - width(a) || area(b) - area(a))[0];
  let free = cells.filter((cell) => !isWithin(cell, main));
  const parts = [buildMain(main)];
  while (free.length) {
    const wing = rects.filter((rect) => isFull(rect, free)).sort((a, b) => area(b) - area(a))[0];
    const part = attachWing(main, parts[0], wing);
    if (!part) return null;
    parts.push(part);
    free = free.filter((cell) => !isWithin(cell, wing));
  }
  return parts;
}

function buildMain(rect: Rect): RoofPart {
  const [width, depth] = [measure(rect.x), measure(rect.z)];
  const isAlongX = width >= depth;
  return { x: findMiddle(rect.x), z: findMiddle(rect.z), isAlongX, length: Math.max(width, depth), span: Math.min(width, depth), open: [true, true] };
}

/// Крило не ширше за головний дах, бо головним узято найширший прямокутник, тож його хребет ховається під головним.
function attachWing(main: Rect, { isAlongX }: RoofPart, wing: Rect): RoofPart | null {
  const touch = (one: Span, other: Span) => (one.to === other.from ? 1 : one.from === other.to ? -1 : 0);
  const isInside = (one: Span, other: Span) => one.from >= other.from && one.to <= other.to;
  const alongX = touch(wing.x, main.x);
  const alongZ = touch(wing.z, main.z);
  const isSideX = alongX !== 0 && isInside(wing.z, main.z);
  if (!isSideX && !(alongZ !== 0 && isInside(wing.x, main.x))) return null;
  const [way, along, across, mainAlong] = isSideX ? [alongX, wing.x, wing.z, main.x] : [alongZ, wing.z, wing.x, main.z];
  const isEndToEnd = isSideX === isAlongX;
  const inner = isEndToEnd ? (way > 0 ? along.to : along.from) : findMiddle(mainAlong);
  const reach = way > 0 ? { from: along.from, to: inner } : { from: inner, to: along.to };
  const [x, z] = isSideX ? [findMiddle(reach), findMiddle(across)] : [findMiddle(across), findMiddle(reach)];
  return { x, z, isAlongX: isSideX, length: measure(reach), span: measure(across), open: way > 0 ? [true, false] : [false, true] };
}
