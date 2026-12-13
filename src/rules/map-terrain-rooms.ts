import { toViewPoint } from "./game-grid";
import type { TokenPosition } from "./game-map";
import type { TerrainItem, TerrainRoom, TerrainStroke } from "./map-terrain";
import { areOutlinesOverlapping, findItemOutline, isInsideOutline, type ViewPoint } from "./map-terrain-geometry";

/// Суцільна підлога під усією мапою — не кімната: мазки до неї не привʼязуємо.
export const isWholeMap = (item: TerrainItem) => item.kind === "room" && item.wall === null && item.points.length === 4 && item.points.every(({ x, y }) => (x === 0 || x === 1) && (y === 0 || y === 1));

export function findRoomAt(items: readonly TerrainItem[], point: TokenPosition, aspect: number): TerrainRoom | null {
  const at = toViewPoint(point, aspect);
  return items.findLast((item): item is TerrainRoom => item.kind === "room" && !isWholeMap(item) && isInsideOutline(at, findItemOutline(item, aspect))) ?? null;
}

export const listRoomStrokes = (items: readonly TerrainItem[], roomId: string) => items.filter((item): item is TerrainStroke => item.kind === "stroke" && item.roomId === roomId);

/// Мазок, який пересунули чи скопіювали, тримається кімнати, де він опинився.
export const tieStroke = (stroke: TerrainStroke, items: readonly TerrainItem[], aspect: number): TerrainStroke => ({ ...stroke, roomId: findRoomAt(items, stroke.points[0], aspect)?.id ?? null });

/// Контури, за які мазок не виходить: його кімната й усі, що злилися з нею в одну будівлю.
export type StrokeBounds = (stroke: TerrainStroke) => ViewPoint[][] | null;

export function createStrokeBounds(items: readonly TerrainItem[], aspect: number): StrokeBounds {
  const rooms = items.filter((item) => item.kind === "room");
  const areas = new Map<string, ViewPoint[][] | null>();
  return ({ roomId }) => {
    if (roomId === null) return null;
    if (!areas.has(roomId)) areas.set(roomId, findRoomArea(rooms, roomId, aspect));
    return areas.get(roomId) ?? null;
  };
}

type Outlined = { room: TerrainRoom; outline: ViewPoint[] };

function findRoomArea(rooms: readonly TerrainRoom[], roomId: string, aspect: number): ViewPoint[][] | null {
  const start = rooms.find(({ id }) => id === roomId);
  if (!start) return null;
  const [first, ...others] = [start, ...rooms.filter((room) => room !== start && canMerge(room))].map((room): Outlined => ({ room, outline: turnClockwise(findItemOutline(room, aspect)) }));
  const joined = [first];
  if (canMerge(start)) {
    let left = others;
    for (const reached of joined) {
      const isJoined = ({ outline }: Outlined) => areOutlinesOverlapping(reached.outline, outline);
      joined.push(...left.filter(isJoined));
      left = left.filter((other) => !joined.includes(other));
    }
  }
  return joined.map(({ outline }) => outline);
}

const canMerge = ({ isMerged, wall }: TerrainRoom) => isMerged && wall !== null;

/// Однаковий напрям обходу: тоді обрізка кількома контурами — це їхнє обʼєднання, а не різниця.
function turnClockwise(points: ViewPoint[]): ViewPoint[] {
  const doubledArea = points.reduce((sum, to, index) => {
    const from = points.at(index - 1)!;
    return sum + from.x * to.y - to.x * from.y;
  }, 0);
  return doubledArea < 0 ? points.toReversed() : points;
}
