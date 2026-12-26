import type { WallLine } from "@/rules/game-walls";
import type { FlatPoint } from "../edit/outline";

export type Gap = { line: WallLine; from: FlatPoint; to: FlatPoint };
/// Суцільна лінія стін разом із дверима й вікнами в ній: двері стають отвором, а не окремою стіною впритул.
export type WallPath = { points: FlatPoint[]; isClosed: boolean; gaps: Gap[] };
type Piece = { line: WallLine; points: FlatPoint[] };

const SNAP_MM = 200;
const SAME_MM = 40;
/// Дві стіни під гострішим кутом лежать майже одна на одній: спільної лінії з них не буде.
const SHARPEST_FOLD = Math.cos(Math.PI / 6);

export const measure = (a: FlatPoint, b: FlatPoint) => Math.hypot(b[0] - a[0], b[1] - a[1]);
export const isSamePlace = (a: FlatPoint, b: FlatPoint) => a[0] === b[0] && a[1] === b[1];

export function buildWallPaths(lines: readonly { line: WallLine; points: readonly FlatPoint[] }[]): { paths: WallPath[]; tooShort: Record<"walls" | "openings", number> } {
  const drawn = lines.map(({ line, points }) => ({ line, points: dropRepeats(points) }));
  const pieces = snapEnds(drawn.filter(({ points }) => points.length > 1)).map((piece) => ({ ...piece, points: dropRepeats(piece.points) })).filter(({ points }) => points.length > 1);
  const countLost = (isWall: boolean) => [lines, pieces].map((list) => list.filter(({ line }) => (line.kind === "wall") === isWall).length).reduce((all, kept) => all - kept);
  return { paths: joinPieces([...pieces].sort((a, b) => Number(a.line.kind === "wall") - Number(b.line.kind === "wall")).flatMap(dropTwinEdges(new Set()))), tooShort: { walls: countLost(true), openings: countLost(false) } };
}

/// Обвід, намальований двічі, — одна стіна. Двері й вікна йдуть перші: стіна на тому самому місці їх не закладе.
const dropTwinEdges = (known: Set<string>) => ({ line, points }: Piece): Piece[] => {
  const runs: FlatPoint[][] = [[points[0]]];
  points.slice(1).forEach((to, index) => {
    const edge = [points[index].join(), to.join()].sort().join(" ");
    if (known.has(edge)) runs.push([to]);
    else runs[runs.length - 1].push(to);
    known.add(edge);
  });
  return runs.filter((run) => run.length > 1).map((run) => ({ line, points: run }));
};

const dropRepeats = (points: readonly FlatPoint[]) => points.reduce<FlatPoint[]>((kept, point) => (kept.length && measure(kept[kept.length - 1], point) < SAME_MM ? kept : [...kept, point]), []);

/// Намальовані рукою кінці розходяться на долоню. Двері кажуть, де стик: стіни тягнуться до них, а не навпаки.
function snapEnds(pieces: Piece[]): Piece[] {
  const byDoorsFirst = [...pieces].sort((a, b) => Number(a.line.kind === "wall") - Number(b.line.kind === "wall"));
  const joints: FlatPoint[] = byDoorsFirst.flatMap(({ points }) => points.slice(1, -1));
  const findJoint = (end: FlatPoint, taken?: FlatPoint) => {
    const near = joints.filter((joint) => joint !== taken && measure(joint, end) <= SNAP_MM);
    const [nearest] = near.sort((a, b) => measure(a, end) - measure(b, end));
    if (!nearest) joints.push(end);
    return nearest ?? end;
  };
  const snapped = byDoorsFirst.map((piece) => {
    const from = findJoint(piece.points[0]);
    const to = findJoint(piece.points[piece.points.length - 1], piece.points.length === 2 ? from : undefined);
    return { ...piece, points: [from, ...piece.points.slice(1, -1), to] };
  });
  return snapped.map((piece) => {
    const others = snapped.filter((other) => other !== piece);
    const settle = (end: FlatPoint) => (others.some(({ points }) => points.some((point) => isSamePlace(point, end))) ? end : pullToWall(end, others));
    return { ...piece, points: [settle(piece.points[0]), ...piece.points.slice(1, -1), settle(piece.points[piece.points.length - 1])] };
  });
}

/// Кінець, що трохи не дістав до чужої стіни, упирається в неї.
function pullToWall(end: FlatPoint, others: readonly Piece[]): FlatPoint {
  const [nearest] = others
    .flatMap(({ points }) => points.slice(1).map((to, index) => findNearestOnEdge(end, points[index], to)))
    .filter((point) => measure(point, end) <= SNAP_MM)
    .sort((a, b) => measure(a, end) - measure(b, end));
  return nearest ?? end;
}

export function findNearestOnEdge(point: FlatPoint, from: FlatPoint, to: FlatPoint): FlatPoint {
  const [dx, dz] = [to[0] - from[0], to[1] - from[1]];
  const share = Math.max(0, Math.min(1, ((point[0] - from[0]) * dx + (point[1] - from[1]) * dz) / (dx * dx + dz * dz || 1)));
  return [Math.round(from[0] + dx * share), Math.round(from[1] + dz * share)];
}

type End = { piece: number; side: 0 | 1 };
const keyOfEnd = ({ piece, side }: End) => piece * 2 + side;

function joinPieces(pieces: Piece[]): WallPath[] {
  const links = linkEnds(pieces);
  const isUsed = pieces.map(() => false);
  const walk = (start: End): WallPath => {
    const points: FlatPoint[] = [];
    const gaps: Gap[] = [];
    let end: End | undefined = start;
    while (end && !isUsed[end.piece]) {
      isUsed[end.piece] = true;
      const { line, points: own } = pieces[end.piece];
      const ordered = end.side === 0 ? own : [...own].reverse();
      points.push(...ordered.slice(points.length ? 1 : 0));
      if (line.kind !== "wall") gaps.push({ line, from: ordered[0], to: ordered[ordered.length - 1] });
      end = links.get(keyOfEnd({ piece: end.piece, side: end.side === 0 ? 1 : 0 }));
    }
    const isClosed = points.length > 3 && end !== undefined && isSamePlace(points[0], points[points.length - 1]);
    return { points: isClosed ? points.slice(0, -1) : points, isClosed, gaps };
  };
  const ends = pieces.flatMap((_, piece): End[] => [{ piece, side: 0 }, { piece, side: 1 }]);
  const loose = ends.filter((end) => !links.has(keyOfEnd(end)));
  return [...loose, ...ends].flatMap((end) => (isUsed[end.piece] ? [] : [walk(end)]));
}

/// На розвилці продовжуються дві найпряміші стіни, решта впирається в них збоку.
function linkEnds(pieces: Piece[]): Map<number, End> {
  const joints = new Map<string, { end: End; heading: FlatPoint }[]>();
  pieces.forEach(({ points }, piece) => {
    for (const side of [0, 1] as const) {
      const [at, next] = side === 0 ? [points[0], points[1]] : [points[points.length - 1], points[points.length - 2]];
      const length = measure(at, next);
      const key = at.join();
      joints.set(key, [...(joints.get(key) ?? []), { end: { piece, side }, heading: [(next[0] - at[0]) / length, (next[1] - at[1]) / length] }]);
    }
  });
  const links = new Map<number, End>();
  for (const ends of joints.values()) {
    const pairs = ends.flatMap((first, index) => ends.slice(index + 1).map((second) => ({ first: first.end, second: second.end, turn: first.heading[0] * second.heading[0] + first.heading[1] * second.heading[1] })));
    for (const { first, second, turn } of pairs.sort((a, b) => a.turn - b.turn)) {
      if (turn > SHARPEST_FOLD || links.has(keyOfEnd(first)) || links.has(keyOfEnd(second))) continue;
      links.set(keyOfEnd(first), second);
      links.set(keyOfEnd(second), first);
    }
  }
  return links;
}
