import type { RectHole } from "../nodes";
import { rotateFlat, type Vec3Mm } from "../units";

export type FlatPoint = readonly [x: number, z: number];
export const toFlat = ([x, , z]: Vec3Mm): FlatPoint => [x, z];

const LEAST_EDGE_MM = 300;
const LEAST_AREA_MM2 = 1_000_000;

export function findArea(points: readonly FlatPoint[]): number {
  return points.reduce((sum, [x, z], index) => {
    const [nextX, nextZ] = points[(index + 1) % points.length];
    return sum + x * nextZ - nextX * z;
  }, 0) / 2;
}

/// Пояснення словами й номер відрізка, який треба підсвітити.
export type OutlineProblem = { text: string; edge: number };

export function findOutlineProblem(points: readonly FlatPoint[], isClosed: boolean): OutlineProblem | null {
  const edges = listEdges(points, isClosed);
  const short = edges.findIndex(([from, to]) => Math.hypot(to[0] - from[0], to[1] - from[1]) < LEAST_EDGE_MM);
  if (short >= 0) return { text: "Відрізок коротший за фут: відсуньте точку далі.", edge: short };
  for (let first = 0; first < edges.length; first += 1) {
    for (let second = first + 1; second < edges.length; second += 1) {
      const isNeighbour = second === first + 1 || (isClosed && first === 0 && second === edges.length - 1);
      if (!isNeighbour && doEdgesCross(edges[first], edges[second])) return { text: "Контур перетинає сам себе: змініть точку або замкніть раніше.", edge: second };
    }
  }
  if (isClosed && Math.abs(findArea(points)) < LEAST_AREA_MM2) return { text: "Контур не має площі: додайте точку збоку.", edge: edges.length - 1 };
  return null;
}

type Edge = readonly [FlatPoint, FlatPoint];
const listEdges = (points: readonly FlatPoint[], isClosed: boolean): Edge[] =>
  points.slice(0, isClosed ? undefined : -1).map((point, index) => [point, points[(index + 1) % points.length]] as const);

function doEdgesCross([a, b]: Edge, [c, d]: Edge): boolean {
  const side = (p: FlatPoint, q: FlatPoint, r: FlatPoint) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
  const [abc, abd, cda, cdb] = [side(a, b, c), side(a, b, d), side(c, d, a), side(c, d, b)];
  if (abc !== abd && cda !== cdb) return true;
  const isOn = (p: FlatPoint, q: FlatPoint, r: FlatPoint) => Math.min(p[0], q[0]) <= r[0] && r[0] <= Math.max(p[0], q[0]) && Math.min(p[1], q[1]) <= r[1] && r[1] <= Math.max(p[1], q[1]);
  return (abc === 0 && isOn(a, b, c)) || (abd === 0 && isOn(a, b, d)) || (cda === 0 && isOn(c, d, a));
}

/// Контур у власних осях: перша сторона лягає вздовж X, тож повернута хата лишається прямокутною.
export type OutlineFrame = { center: FlatPoint; yaw: number; width: number; depth: number; points: FlatPoint[] };

export function findOutlineFrame(points: readonly FlatPoint[]): OutlineFrame {
  const [from, to] = findLongestEdge(points);
  const slant = (Math.atan2(-(to[1] - from[1]), to[0] - from[0]) * 180) / Math.PI;
  const yaw = slant - Math.round(slant / 90) * 90;
  const local = points.map(([x, z]) => rotateFlat(x - points[0][0], z - points[0][1], -yaw));
  const [minX, maxX] = [Math.min(...local.map(({ x }) => x)), Math.max(...local.map(({ x }) => x))];
  const [minZ, maxZ] = [Math.min(...local.map(({ z }) => z)), Math.max(...local.map(({ z }) => z))];
  const [midX, midZ] = [(minX + maxX) / 2, (minZ + maxZ) / 2];
  const shift = rotateFlat(midX, midZ, yaw);
  return {
    center: [Math.round(points[0][0] + shift.x), Math.round(points[0][1] + shift.z)], yaw: Math.round(yaw * 100) / 100 + 0,
    width: Math.round(maxX - minX), depth: Math.round(maxZ - minZ), points: local.map(({ x, z }) => [Math.round(x - midX), Math.round(z - midZ)]),
  };
}

function findLongestEdge(points: readonly FlatPoint[]): Edge {
  const length = ([from, to]: Edge) => Math.hypot(to[0] - from[0], to[1] - from[1]);
  return listEdges(points, true).reduce((longest, edge) => (length(edge) > length(longest) + 1 ? edge : longest));
}

const STRIP_MM = 600;
const TOUCH_MM = 60;

export const isSlanted = ({ points }: OutlineFrame) => listEdges(points, true).some(([from, to]) => Math.abs(from[0] - to[0]) > TOUCH_MM && Math.abs(from[1] - to[1]) > TOUCH_MM);

/// Підлога довільної форми складається з прямокутників.
/// shortcut: косий край іде сходинками по 600 мм, перейти на полігональну плиту, коли вона зʼявиться у вузлах.
export function splitOutline(frame: OutlineFrame): RectHole[] {
  const { points, depth } = frame;
  const edges = listEdges(points, true);
  const hasSlant = isSlanted(frame);
  const breaks = [...new Set(points.map(([, z]) => z))].sort((a, b) => a - b).filter((z, index, all) => index === 0 || z - all[index - 1] > TOUCH_MM);
  const steps = hasSlant ? Math.max(2, Math.ceil(depth / STRIP_MM)) : 0;
  /// Крок біля самого кута лишив би смужку в кілька міліметрів: такої плити світ не приймає, і відмовляв усій кімнаті.
  const between = Array.from({ length: Math.max(0, steps - 1) }, (_, index) => Math.round(-depth / 2 + (depth * (index + 1)) / steps)).filter((step) => breaks.every((z) => Math.abs(step - z) > TOUCH_MM));
  const rows = [...breaks, ...between].sort((a, b) => a - b);
  const strips = rows.slice(1).flatMap((to, index) => {
    const z = (rows[index] + to) / 2;
    const cuts = edges
      .filter(([a, b]) => Math.min(a[1], b[1]) <= z && Math.max(a[1], b[1]) > z)
      .map(([a, b]) => Math.round(a[0] + ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1])))
      .sort((a, b) => a - b);
    return Array.from({ length: Math.floor(cuts.length / 2) }, (_, pair): RectHole => ({ x: (cuts[pair * 2] + cuts[pair * 2 + 1]) / 2, z, w: cuts[pair * 2 + 1] - cuts[pair * 2], d: to - rows[index] })).filter(({ w }) => w > TOUCH_MM);
  });
  return joinStrips(strips);
}

function joinStrips(strips: readonly RectHole[]): RectHole[] {
  const joined: RectHole[] = [];
  for (const strip of strips) {
    const above = joined.findIndex((known) => known.x === strip.x && known.w === strip.w && Math.abs(known.z + known.d / 2 - (strip.z - strip.d / 2)) < 1);
    if (above < 0) joined.push(strip);
    else joined[above] = { ...strip, z: (joined[above].z - joined[above].d / 2 + strip.z + strip.d / 2) / 2, d: joined[above].d + strip.d };
  }
  return joined;
}

/// Дуга від точки до точки; bulge — наскільки середина відходить убік.
export function buildArc(from: FlatPoint, to: FlatPoint, bulge: number, segments = 8): FlatPoint[] {
  const [dx, dz] = [to[0] - from[0], to[1] - from[1]];
  const chord = Math.hypot(dx, dz);
  if (Math.abs(bulge) < 50 || chord < 1) return [from, to];
  const radius = (chord ** 2 / 4 + bulge ** 2) / (2 * bulge);
  const [normalX, normalZ] = [-dz / chord, dx / chord];
  const center = [(from[0] + to[0]) / 2 + normalX * (bulge - radius), (from[1] + to[1]) / 2 + normalZ * (bulge - radius)];
  const start = Math.atan2(from[1] - center[1], from[0] - center[0]);
  const top = Math.atan2((from[1] + to[1]) / 2 + normalZ * bulge - center[1], (from[0] + to[0]) / 2 + normalX * bulge - center[0]);
  const lean = Math.atan2(Math.sin(top - start), Math.cos(top - start));
  return Array.from({ length: segments + 1 }, (_, index): FlatPoint => {
    if (index === 0) return from;
    if (index === segments) return to;
    const angle = start + (2 * lean * index) / segments;
    return [Math.round(center[0] + Math.cos(angle) * Math.abs(radius)), Math.round(center[1] + Math.sin(angle) * Math.abs(radius))];
  });
}
