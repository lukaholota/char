import { isPointInPolygon, type SightSegment, type ViewPoint } from "./map-visibility";

/// Стіни, намальовані рукою, сходяться з малою похибкою: ближчі за це кінці — один кут.
const SAME_CORNER = 0.3;
const FULL_TURN = Math.PI * 2;

type WallGraph = { corners: ViewPoint[]; neighbours: Set<number>[] };

/// Зовнішні контури будівель: замкнені ланцюги стін без внутрішніх перегородок і без контурів усередині інших.
/// shortcut: O(n²) за відрізками, стіна впритул до краю мапи будівлю не замикає
export function findClosedOutlines(segments: SightSegment[]): ViewPoint[][] {
  const graph = buildWallGraph(segments);
  dropLooseEnds(graph);
  const outlines = findGroupStarts(graph).map((start) => walkAroundOutside(graph, start));
  return outlines.filter((outline, index) => !outlines.some((other, otherIndex) => otherIndex !== index && isPointInPolygon(outline[0], other)));
}

export const isInsideOutlines = (point: ViewPoint, outlines: ViewPoint[][]) => outlines.some((outline) => isPointInPolygon(point, outline));

function buildWallGraph(segments: SightSegment[]): WallGraph {
  const graph: WallGraph = { corners: [], neighbours: [] };
  for (const segment of segments) {
    const stops = findStops(segment, segments).map((stop) => findOrAddCorner(graph, stop));
    stops.slice(1).forEach((corner, index) => connectCorners(graph, stops[index], corner));
  }
  return graph;
}

/// Де відрізок ділиться на частини: його кінці, чужі кінці на ньому й перетини.
function findStops(segment: SightSegment, segments: SightSegment[]): ViewPoint[] {
  const { from, to } = segment;
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  if (!length) return [from];
  const findShare = (point: ViewPoint) => ((point.x - from.x) * (to.x - from.x) + (point.y - from.y) * (to.y - from.y)) / (length * length);
  const placeAt = (share: number) => ({ x: from.x + share * (to.x - from.x), y: from.y + share * (to.y - from.y) });
  const isOnSegment = (point: ViewPoint) => {
    const share = findShare(point);
    const nearest = placeAt(share);
    return share > 0 && share < 1 && Math.hypot(point.x - nearest.x, point.y - nearest.y) <= SAME_CORNER;
  };
  const touches = segments.flatMap((other) => (other === segment ? [] : [...[other.from, other.to].filter(isOnSegment), ...findCrossing(segment, other)]));
  return [from, ...touches.toSorted((left, right) => findShare(left) - findShare(right)), to];
}

function findCrossing(one: SightSegment, other: SightSegment): ViewPoint[] {
  const a = { x: one.to.x - one.from.x, y: one.to.y - one.from.y };
  const b = { x: other.to.x - other.from.x, y: other.to.y - other.from.y };
  const denominator = a.x * b.y - a.y * b.x;
  if (Math.abs(denominator) < 1e-9) return [];
  const gap = { x: other.from.x - one.from.x, y: other.from.y - one.from.y };
  const share = (gap.x * b.y - gap.y * b.x) / denominator;
  const otherShare = (gap.x * a.y - gap.y * a.x) / denominator;
  return share > 0 && share < 1 && otherShare > 0 && otherShare < 1 ? [{ x: one.from.x + share * a.x, y: one.from.y + share * a.y }] : [];
}

function findOrAddCorner(graph: WallGraph, point: ViewPoint): number {
  const found = graph.corners.findIndex((corner) => Math.hypot(corner.x - point.x, corner.y - point.y) <= SAME_CORNER);
  if (found >= 0) return found;
  graph.neighbours.push(new Set());
  return graph.corners.push(point) - 1;
}

function connectCorners({ neighbours }: WallGraph, one: number, other: number) {
  if (one === other) return;
  neighbours[one].add(other);
  neighbours[other].add(one);
}

/// Стіна, що ні до чого не доходить, нічого не замикає.
function dropLooseEnds({ neighbours }: WallGraph) {
  const loose = neighbours.flatMap((near, corner) => (near.size === 1 ? [corner] : []));
  for (let corner = loose.pop(); corner !== undefined; corner = loose.pop()) {
    for (const next of neighbours[corner]) {
      neighbours[next].delete(corner);
      if (neighbours[next].size === 1) loose.push(next);
    }
    neighbours[corner].clear();
  }
}

/// Найлівіший кут кожної групи зʼєднаних стін точно лежить на її зовнішньому контурі.
function findGroupStarts({ corners, neighbours }: WallGraph): number[] {
  const seen = new Set<number>();
  return corners.flatMap((_, corner) => {
    if (seen.has(corner) || !neighbours[corner].size) return [];
    const group = [corner];
    seen.add(corner);
    for (const member of group) {
      for (const next of neighbours[member]) {
        if (seen.has(next)) continue;
        seen.add(next);
        group.push(next);
      }
    }
    return [group.reduce((left, member) => (corners[member].x < corners[left].x ? member : left))];
  });
}

function walkAroundOutside({ corners, neighbours }: WallGraph, start: number): ViewPoint[] {
  const findAngle = (from: number, to: number) => Math.atan2(corners[to].y - corners[from].y, corners[to].x - corners[from].x);
  const findNext = (corner: number, cameFrom: number) => {
    const findTurn = (next: number) => (findAngle(corner, next) - cameFrom + FULL_TURN * 2) % FULL_TURN || FULL_TURN;
    return [...neighbours[corner]].reduce((best, next) => (findTurn(next) < findTurn(best) ? next : best));
  };
  const first = findNext(start, Math.PI);
  const outline = [corners[start]];
  let [previous, corner] = [start, first];
  const longestWalk = neighbours.reduce((total, near) => total + near.size, 0);
  while (outline.length <= longestWalk) {
    const next = findNext(corner, findAngle(corner, previous));
    if (corner === start && next === first) break;
    outline.push(corners[corner]);
    [previous, corner] = [corner, next];
  }
  return outline;
}
