import { MAP_VIEW_WIDTH, toViewPoint } from "./game-grid";
import type { TokenPosition } from "./game-map";
import { buildWall, WALL_LIMITS, type SceneWallView, type WallLine } from "./game-walls";
import type { EraseTarget, TerrainEraser, TerrainItem, TerrainRoom, TerrainWall, WallStyle } from "./map-terrain";

/// Уся геометрія — в одиницях шару 100 × 100/aspect, де коло лишається колом.
export type ViewPoint = { x: number; y: number };
export type WallChain = { itemId: string; points: ViewPoint[]; isClosed: boolean; wall: WallStyle; blocksSight: boolean; hasFlatStart: boolean; hasFlatEnd: boolean };
export type WallGap = { opening: SceneWallView; from: ViewPoint; to: ViewPoint; wall: WallStyle };

const EPSILON = 0.02;
const ROUNDED_CORNER_STEPS = 6;
const CIRCLE_POINTS = 48;
const ARCH_POINTS = 16;
const OCTAGON_CUT = 1 - Math.SQRT1_2;

const measure = (from: ViewPoint, to: ViewPoint) => Math.hypot(to.x - from.x, to.y - from.y);
export const mix = (from: ViewPoint, to: ViewPoint, share: number): ViewPoint => ({ x: from.x + (to.x - from.x) * share, y: from.y + (to.y - from.y) * share });
const isSpot = (left: ViewPoint, right: ViewPoint) => measure(left, right) <= EPSILON;
export const toShare = (point: ViewPoint, aspect: number): TokenPosition => ({ x: point.x / MAP_VIEW_WIDTH, y: (point.y * aspect) / MAP_VIEW_WIDTH });

export const ROOM_SHAPES = ["rect", "circle", "octagon", "arch", "cross"] as const;
export type RoomShape = (typeof ROOM_SHAPES)[number];

/// Рамка від місця натискання до місця, де відпустили; арка заокруглена з боку, куди тягнули.
export function buildShapePoints(shape: RoomShape, from: TokenPosition, to: TokenPosition, aspect: number): TokenPosition[] {
  const [start, end] = [toViewPoint(from, aspect), toViewPoint(to, aspect)];
  const [width, height] = [end.x - start.x, end.y - start.y];
  const place = (pairs: Array<[number, number]>) => pairs.map(([x, y]) => toShare({ x: start.x + x * width, y: start.y + y * height }, aspect));
  const [cutX, cutY] = findEqualCut(width, height);
  if (shape === "circle") return place(buildArc(0, Math.PI * 2, CIRCLE_POINTS).slice(0, -1));
  if (shape === "octagon") return place([[cutX, 0], [1 - cutX, 0], [1, cutY], [1, 1 - cutY], [1 - cutX, 1], [cutX, 1], [0, 1 - cutY], [0, cutY]]);
  if (shape === "cross") return place([[1 / 3, 0], [2 / 3, 0], [2 / 3, 1 / 3], [1, 1 / 3], [1, 2 / 3], [2 / 3, 2 / 3], [2 / 3, 1], [1 / 3, 1], [1 / 3, 2 / 3], [0, 2 / 3], [0, 1 / 3], [1 / 3, 1 / 3]]);
  if (shape === "arch") return place(buildArch(Math.abs(width), Math.abs(height)));
  return place([[0, 0], [1, 0], [1, 1], [0, 1]]);
}

function findEqualCut(width: number, height: number): [number, number] {
  const cut = Math.min(Math.abs(width), Math.abs(height)) * OCTAGON_CUT;
  return [cut / (Math.abs(width) || 1), cut / (Math.abs(height) || 1)];
}

function buildArc(from: number, to: number, steps: number): Array<[number, number]> {
  return Array.from({ length: steps + 1 }, (_, index) => {
    const angle = from + ((to - from) * index) / steps;
    return [0.5 + Math.cos(angle) / 2, 0.5 + Math.sin(angle) / 2];
  });
}

function buildArch(width: number, height: number): Array<[number, number]> {
  const isTall = height >= width;
  const round = Math.min(1, Math.min(width, height) / 2 / (Math.max(width, height) || 1));
  const outline: Array<[number, number]> = [[0, 0], ...buildArc(Math.PI, 0, ARCH_POINTS).map(([across, along]): [number, number] => [across, 1 - round + (along - 0.5) * 2 * round]), [1, 0]];
  return isTall ? outline : outline.map(([across, along]) => [along, across]);
}

/// Кут зрізаємо плавною дугою не далі за половину сусідньої сторони, щоб дуги двох кутів не перехрестилися.
export function roundCorners(points: ViewPoint[], radii: readonly number[]): ViewPoint[] {
  return points.flatMap((corner, index) => {
    const [before, after] = [points.at(index - 1)!, points[(index + 1) % points.length]];
    const [toBefore, toAfter] = [measure(corner, before), measure(corner, after)];
    const cut = Math.min((radii[index] ?? 0) * MAP_VIEW_WIDTH, toBefore / 2, toAfter / 2);
    if (cut <= EPSILON) return [corner];
    const [from, to] = [mix(corner, before, cut / toBefore), mix(corner, after, cut / toAfter)];
    return Array.from({ length: ROUNDED_CORNER_STEPS + 1 }, (_, step) => {
      const share = step / ROUNDED_CORNER_STEPS;
      return mix(mix(from, corner, share), mix(corner, to, share), share);
    });
  });
}

export function findItemOutline(item: TerrainItem, aspect: number): ViewPoint[] {
  const points = item.points.map((point) => toViewPoint(point, aspect));
  return item.kind === "room" && item.corners.some((radius) => radius > 0) ? roundCorners(points, item.corners) : points;
}

type Edge = { from: ViewPoint; to: ViewPoint };
export type Box = { left: number; top: number; right: number; bottom: number };
type Ring = { points: ViewPoint[]; edges: Edge[]; box: Box };

const buildRing = (points: ViewPoint[]): Ring => ({ points, edges: points.map((from, index) => ({ from, to: points[(index + 1) % points.length] })), box: findBox(points) });

export function findBox(points: readonly ViewPoint[]): Box {
  const [xs, ys] = [points.map((point) => point.x), points.map((point) => point.y)];
  return { left: Math.min(...xs), top: Math.min(...ys), right: Math.max(...xs), bottom: Math.max(...ys) };
}

const areBoxesApart = (a: Box, b: Box) => a.right < b.left - EPSILON || b.right < a.left - EPSILON || a.bottom < b.top - EPSILON || b.bottom < a.top - EPSILON;

export function findEdgeDistance(at: ViewPoint, { from, to }: Edge): number {
  return measure(at, mix(from, to, findShareOnEdge(at, { from, to })));
}

function findShareOnEdge(at: ViewPoint, { from, to }: Edge): number {
  const [dx, dy] = [to.x - from.x, to.y - from.y];
  const lengthSquared = dx * dx + dy * dy;
  return lengthSquared ? Math.min(1, Math.max(0, ((at.x - from.x) * dx + (at.y - from.y) * dy) / lengthSquared)) : 0;
}

export function isInsideOutline(at: ViewPoint, points: readonly ViewPoint[]): boolean {
  let isInside = false;
  points.forEach((to, index) => {
    const from = points.at(index - 1)!;
    if (from.y > at.y !== to.y > at.y && at.x < ((to.x - from.x) * (at.y - from.y)) / (to.y - from.y) + from.x) isInside = !isInside;
  });
  return isInside;
}

const findSideOfRing = (at: ViewPoint, ring: Ring): "inside" | "border" | "outside" => {
  if (ring.edges.some((edge) => findEdgeDistance(at, edge) <= EPSILON)) return "border";
  return isInsideOutline(at, ring.points) ? "inside" : "outside";
};

/// Місця на відрізку, де його перетинає чи торкається контур: між сусідніми місцями сторона щодо контуру не міняється.
function findCrossings(edge: Edge, ring: Ring): number[] {
  const [ax, ay] = [edge.to.x - edge.from.x, edge.to.y - edge.from.y];
  return ring.edges.flatMap((other) => {
    const touches = isNearEdge(other.from, edge) ? [findShareOnEdge(other.from, edge)] : [];
    const [bx, by] = [other.to.x - other.from.x, other.to.y - other.from.y];
    const cross = ax * by - ay * bx;
    if (Math.abs(cross) < 1e-9) return touches;
    const [cx, cy] = [other.from.x - edge.from.x, other.from.y - edge.from.y];
    const [along, across] = [(cx * by - cy * bx) / cross, (cx * ay - cy * ax) / cross];
    return along > 0 && along < 1 && across >= 0 && across <= 1 ? [...touches, along] : touches;
  });
}

const isNearEdge = (at: ViewPoint, edge: Edge) => findEdgeDistance(at, edge) <= EPSILON;

/// Спільна стіна ще не робить дві кімнати однією: контури мають зайти один в одного.
export function areOutlinesOverlapping(left: ViewPoint[], right: ViewPoint[]): boolean {
  const [first, second] = [buildRing(left), buildRing(right)];
  return !areBoxesApart(first.box, second.box) && (isRingEntering(first, second) || isRingEntering(second, first));
}

const isRingEntering = ({ edges }: Ring, ring: Ring) =>
  edges.some((edge) => splitEdge(edge, [{ ring, dropsBorder: false, isEraser: false }]).some(({ from, to }) => findSideOfRing(mix(from, to, 0.5), ring) === "inside"));

type Cutter = { ring: Ring; dropsBorder: boolean; isEraser: boolean };
type WalledItem = { item: TerrainRoom | TerrainWall; wall: WallStyle; points: ViewPoint[]; isClosed: boolean };

/// Стіни сцени: перетнуті кімнати зливаються в один контур, гумка й отвори дверей їх розрізають.
export function buildTerrainWalls(items: readonly TerrainItem[], openings: readonly SceneWallView[], aspect: number): { chains: WallChain[]; gaps: WallGap[] } {
  const chains = listWalledItems(items, aspect).flatMap((walled, index, all) => cutWalls(walled, [...findRoomCutters(walled, index, all), ...findEraserCutters(items, walled.item.z, aspect)]));
  return cutOpenings(chains, openings.filter((wall) => wall.kind !== "wall" || wall.isOpen), aspect);
}

function listWalledItems(items: readonly TerrainItem[], aspect: number): WalledItem[] {
  return items.flatMap((item) => ((item.kind === "room" || item.kind === "wall") && item.wall ? [{ item, wall: item.wall, points: findItemOutline(item, aspect), isClosed: item.kind === "room" }] : []));
}

const isMergedRoom = ({ item }: WalledItem) => item.kind === "room" && item.isMerged;

/// Спільна стіна двох сусідніх кімнат лишається одна — у нижчої за порядком.
function findRoomCutters(walled: WalledItem, index: number, all: WalledItem[]): Cutter[] {
  if (!isMergedRoom(walled)) return [];
  return all.flatMap((other, otherIndex) => (otherIndex !== index && isMergedRoom(other) ? [{ ring: buildRing(other.points), dropsBorder: otherIndex < index, isEraser: false }] : []));
}

function findEraserCutters(items: readonly TerrainItem[], level: number, aspect: number): Cutter[] {
  return items.flatMap((item) => (isErasing(item, "walls") && item.z > level ? [{ ring: buildRing(findItemOutline(item, aspect)), dropsBorder: true, isEraser: true }] : []));
}

export const isErasing = (item: TerrainItem, what: Exclude<EraseTarget, "both">): item is TerrainEraser => item.kind === "erase" && (item.target === "both" || item.target === what);

function cutWalls({ item, wall, points, isClosed }: WalledItem, allCutters: Cutter[]): WallChain[] {
  const box = findBox(points);
  const cutters = allCutters.filter((cutter) => !areBoxesApart(cutter.ring.box, box));
  const edges = buildRing(points).edges.slice(0, isClosed ? undefined : -1);
  const chains: WallChain[] = [];
  let open: WallChain | null = null;
  let isAfterEraser = false;
  let hasGaps = false;
  for (const edge of edges) {
    for (const piece of splitEdge(edge, cutters)) {
      const cutter = findCutter(piece, cutters);
      if (cutter) {
        if (open) open.hasFlatEnd = cutter.isEraser;
        open = null;
        hasGaps = true;
        isAfterEraser = cutter.isEraser;
      } else if (open) {
        open.points.push(piece.to);
      } else {
        open = { itemId: item.id, points: [piece.from, piece.to], isClosed: false, wall, blocksSight: item.blocksSight, hasFlatStart: isAfterEraser, hasFlatEnd: false };
        chains.push(open);
      }
    }
  }
  if (!isClosed || !open) return chains;
  if (!hasGaps) return [{ ...open, points: open.points.slice(0, -1), isClosed: true }];
  return isSpot(chains[0].points[0], open.points.at(-1)!) && chains.length > 1 ? [...chains.slice(1, -1), joinChains(open, chains[0])] : chains;
}

const joinChains = (first: WallChain, second: WallChain): WallChain => ({ ...first, points: [...first.points, ...second.points.slice(1)], hasFlatEnd: second.hasFlatEnd });

function splitEdge(edge: Edge, cutters: Cutter[]): Edge[] {
  const length = measure(edge.from, edge.to);
  if (length <= EPSILON / 10) return [];
  const edgeBox = findBox([edge.from, edge.to]);
  const shares = cutters.filter((cutter) => !areBoxesApart(cutter.ring.box, edgeBox)).flatMap((cutter) => findCrossings(edge, cutter.ring));
  const stops = [0, ...shares.filter((share) => share * length > EPSILON && (1 - share) * length > EPSILON).toSorted((left, right) => left - right), 1];
  const spread = stops.filter((share, index) => index === 0 || index === stops.length - 1 || (share - stops[index - 1]) * length > EPSILON);
  return spread.slice(1).map((share, index) => ({ from: mix(edge.from, edge.to, spread[index]), to: mix(edge.from, edge.to, share) }));
}

function findCutter(piece: Edge, cutters: Cutter[]): Cutter | null {
  const middle = mix(piece.from, piece.to, 0.5);
  const hits = cutters.filter((cutter) => {
    const side = findSideOfRing(middle, cutter.ring);
    return side === "inside" || (side === "border" && cutter.dropsBorder);
  });
  return hits.find((cutter) => cutter.isEraser) ?? hits[0] ?? null;
}

function cutOpenings(chains: WallChain[], openings: readonly SceneWallView[], aspect: number): { chains: WallChain[]; gaps: WallGap[] } {
  let left = chains;
  const gaps: WallGap[] = [];
  for (const opening of openings) {
    const [from, to] = [opening.points[0], opening.points.at(-1)!].map((point) => toViewPoint(point, aspect));
    const host = findHostChain(left, from, to);
    if (!host) continue;
    const [start, end] = [findPlaceOnChain(from, host), findPlaceOnChain(to, host)].toSorted((a, b) => a.at - b.at);
    if (end.at - start.at <= EPSILON) continue;
    gaps.push({ opening, from: start.point, to: end.point, wall: host.wall });
    left = left.flatMap((chain) => (chain === host ? cutChain(host, start.at, end.at, measure(start.point, end.point)) : [chain]));
  }
  return { chains: left, gaps };
}

const OPENING_REACH = WALL_LIMITS.reach * MAP_VIEW_WIDTH;
const findHostChain = (chains: WallChain[], from: ViewPoint, to: ViewPoint) => chains.findLast((chain) => findPlaceOnChain(from, chain).distance <= OPENING_REACH && findPlaceOnChain(to, chain).distance <= OPENING_REACH) ?? null;
export const listChainEdges = ({ points, isClosed }: Pick<WallChain, "points" | "isClosed">) => buildRing(points).edges.slice(0, isClosed ? undefined : -1);

export function findPlaceOnChain(at: ViewPoint, chain: Pick<WallChain, "points" | "isClosed">) {
  let passed = 0;
  const places = listChainEdges(chain).map((edge) => {
    const share = findShareOnEdge(at, edge);
    const point = mix(edge.from, edge.to, share);
    const place = { at: passed + share * measure(edge.from, edge.to), point, distance: measure(at, point) };
    passed += measure(edge.from, edge.to);
    return place;
  });
  return places.reduce((best, place) => (place.distance < best.distance ? place : best));
}

/// Замкнений контур розкривається отвором: лишається довша дуга.
/// Отвір поверх уже наявного прорізу спирається на обидва кінці стіни: вкорочуємо лише їх.
function cutChain(chain: WallChain, start: number, end: number, width: number): WallChain[] {
  const line = chain.isClosed ? [...chain.points, chain.points[0]] : chain.points;
  const total = line.slice(1).reduce((sum, point, index) => sum + measure(line[index], point), 0);
  const build = (points: ViewPoint[], hasFlatStart: boolean, hasFlatEnd: boolean): WallChain[] => (points.length >= 2 ? [{ ...chain, points, isClosed: false, hasFlatStart, hasFlatEnd }] : []);
  const isOverGap = !chain.isClosed && end - start > width * 2;
  if (isOverGap) return build(slicePath(line, start <= width ? start : 0, total - end <= width ? end : total), true, true);
  if (!chain.isClosed) return [...build(slicePath(line, 0, start), chain.hasFlatStart, true), ...build(slicePath(line, end, total), true, chain.hasFlatEnd)];
  if (end - start > total / 2) return build(slicePath(line, start, end), true, true);
  return build([...slicePath(line, end, total), ...slicePath(line, 0, start).slice(end >= total - EPSILON ? 0 : 1)], true, true);
}

function slicePath(line: ViewPoint[], from: number, to: number): ViewPoint[] {
  if (to - from <= EPSILON) return [];
  let passed = 0;
  const points: ViewPoint[] = [];
  line.slice(1).forEach((end, index) => {
    const start = line[index];
    const length = measure(start, end);
    const [first, last] = [Math.max(from, passed), Math.min(to, passed + length)];
    if (last > first && length > 0) {
      if (!points.length) points.push(mix(start, end, (first - passed) / length));
      points.push(mix(start, end, (last - passed) / length));
    }
    passed += length;
  });
  return points;
}

/// Двері на намальованій стіні стають рівно на неї, як і на звичайній.
export function snapOpeningToWalls(chains: WallChain[], from: TokenPosition, to: TokenPosition, aspect: number): [TokenPosition, TokenPosition] {
  const [start, end] = [toViewPoint(from, aspect), toViewPoint(to, aspect)];
  const host = findHostChain(chains, start, end);
  return host ? [toShare(findPlaceOnChain(start, host).point, aspect), toShare(findPlaceOnChain(end, host).point, aspect)] : [from, to];
}

const ON_WALL_REACH = 0.1;

/// Двері й вікна, що стоять на стінах кімнати: вони їдуть і повертаються разом із нею.
export function findOpeningsOnItem(item: TerrainItem, openings: readonly SceneWallView[], aspect: number): SceneWallView[] {
  if (item.kind !== "room" && item.kind !== "wall") return [];
  const walls = { points: findItemOutline(item, aspect), isClosed: item.kind === "room" };
  return openings.filter(({ kind, points }) => kind !== "wall" && points.every((point) => findPlaceOnChain(toViewPoint(point, aspect), walls).distance <= ON_WALL_REACH));
}

/// Ці лінії не зберігаємо: вони завжди збігаються з намальованими стінами.
export function buildTerrainWallLines(chains: readonly WallChain[], aspect: number): WallLine[] {
  return chains.filter((chain) => chain.blocksSight).map((chain) => buildWall((chain.isClosed ? [...chain.points, chain.points[0]] : chain.points).map((point) => toShare(point, aspect))));
}
