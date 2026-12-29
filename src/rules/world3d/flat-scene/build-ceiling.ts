import type { MakeId } from "../edit/document";
import type { FlatPoint } from "../edit/outline";
import type { SlabNode, WallNode, WorldNode } from "../nodes";
import { rotateFlat } from "../units";
import type { RoomGrid } from "./find-rooms";
import type { FlatChoice, FlatPlace } from "./scene";

const CEILING_MM = 300;
const LONGEST_MM = 120_000;
const MOST_SLABS = 150;
const LEAST_TILE_MM = 1500;
const TILES_PER_SIDE = 48;
const BELOW_MM = 500;
const INSIDE_NAMES: Record<FlatPlace, string> = { dungeon: "Підземелля", cave: "Печера", building: "Будівля", outdoors: "" };

type Box = { left: number; top: number; right: number; bottom: number };
type RoomBox = Box & { room?: number };
/// rooms — номери кімнат за порядком у назвах стель.
export type Ceiling = { nodes: WorldNode[]; rooms: number[] };

/// Стеля й зона, що ховає її від камери згори. Під землею поміж кімнатами порода, тож плита одна на всю обводку; у будівлі кожна кімната має власну дощату стелю, яку легко прибрати. yards — місця, над якими світить сонце.
export function buildCeiling(walls: readonly WallNode[], rooms: RoomGrid, { place, height, material }: Pick<FlatChoice, "place" | "height" | "material">, yards: readonly FlatPoint[], makeId: MakeId): Ceiling {
  const boxes: RoomBox[] = place === "building" ? coverRooms(rooms, new Set(yards.map((yard) => rooms.room[rooms.findIndex(yard)]))) : walls.length ? splitBox(findOutline(walls)) : [];
  if (!boxes.length) return { nodes: [], rooms: [] };
  const covered = [...new Set(boxes.flatMap(({ room }) => room ?? []))].sort((a, b) => a - b);
  const slabs = boxes.map((box): SlabNode => {
    const name = box.room ? `Стеля: кімната ${covered.indexOf(box.room) + 1}` : "Стеля";
    return { id: makeId("slab"), kind: "slab", name, group: name, ...placeBox(box, height + CEILING_MM, CEILING_MM), yaw: 0, material: place === "building" ? "planks" : material, holes: [] };
  });
  const zones = splitBox(joinBoxes(boxes)).map((box): WorldNode => ({ id: makeId("zone"), kind: "zone", ...placeBox(box, -BELOW_MM, height + CEILING_MM + BELOW_MM * 2), yaw: 0, use: "interior", name: INSIDE_NAMES[place] }));
  return { nodes: [...slabs, ...zones], rooms: covered };
}

const placeBox = ({ left, top, right, bottom }: Box, y: number, height: number): Pick<SlabNode, "at" | "size"> =>
  ({ at: [Math.round((left + right) / 2), y, Math.round((top + bottom) / 2)], size: [Math.round(right - left), height, Math.round(bottom - top)] });

const joinBoxes = (boxes: readonly Box[]): Box => boxes.reduce((all, box) => ({ left: Math.min(all.left, box.left), top: Math.min(all.top, box.top), right: Math.max(all.right, box.right), bottom: Math.max(all.bottom, box.bottom) }));

/// Запас у товщину стіни: край плити ніколи не лягає врівень із гранню.
const findOutline = (walls: readonly WallNode[]): Box => joinBoxes(walls.flatMap(({ at, yaw, size: [length, , thickness] }) => [1, -1].map((side): Box => {
  const { x, z } = rotateFlat((side * length) / 2, 0, yaw);
  return { left: at[0] + x - thickness, top: at[2] + z - thickness, right: at[0] + x + thickness, bottom: at[2] + z + thickness };
})));

function splitBox({ left, top, right, bottom }: Box): Box[] {
  const [across, along] = [Math.ceil((right - left) / LONGEST_MM), Math.ceil((bottom - top) / LONGEST_MM)];
  const [width, depth] = [(right - left) / across, (bottom - top) / along];
  return Array.from({ length: across * along }, (_, index) => [index % across, Math.floor(index / across)])
    .map(([column, row]) => ({ left: left + column * width, top: top + row * depth, right: left + (column + 1) * width, bottom: top + (row + 1) * depth }));
}

/// Що дрібніша плитка, то точніший край, але більше плит: крок росте, доки їх не стане досить мало.
function coverRooms(rooms: RoomGrid, yards: ReadonlySet<number>): RoomBox[] {
  const { cell, columns, rows, findCenter } = rooms;
  const [left, top] = findCenter(0).map((side) => side - cell / 2);
  for (let step = Math.ceil(Math.max(LEAST_TILE_MM / cell, Math.max(columns, rows) / TILES_PER_SIDE)); ; step += 1) {
    const [across, side] = [Math.ceil(columns / step), step * cell];
    const boxes = pickBoxes(shareTiles(rooms, yards, step), across).flatMap((box) =>
      splitBox({ left: left + box.left * side, top: top + box.top * side, right: left + box.right * side, bottom: top + box.bottom * side }).map((part): RoomBox => ({ ...part, room: box.room })));
    if (boxes.length <= MOST_SLABS || side > LONGEST_MM / 2) return boxes;
  }
}

/// Плитка на межі належить одній кімнаті: інакше стелі сусідів лягли б одна на одну.
function shareTiles({ columns, rows, room }: RoomGrid, yards: ReadonlySet<number>, step: number): number[] {
  const across = Math.ceil(columns / step);
  const tiles = new Array<number>(across * Math.ceil(rows / step)).fill(0);
  room.forEach((id, index) => {
    const tile = Math.floor(Math.floor(index / columns) / step) * across + Math.floor((index % columns) / step);
    if (!yards.has(id)) tiles[tile] ||= id;
  });
  return tiles;
}

/// Щоразу бере найбільший прямокутник із ще відкритих плиток кімнати.
function pickBoxes(tiles: readonly number[], columns: number): (Box & { room: number })[] {
  return [...new Set(tiles)].filter(Boolean).flatMap((room) => {
    const isNeeded = tiles.map((id) => id === room);
    const boxes: (Box & { room: number })[] = [];
    while (isNeeded.some(Boolean)) {
      const box = findLargestBox(isNeeded, columns);
      for (let row = box.top; row < box.bottom; row += 1) isNeeded.fill(false, row * columns + box.left, row * columns + box.right);
      boxes.push({ ...box, room });
    }
    return boxes;
  });
}

function findLargestBox(isNeeded: readonly boolean[], columns: number): Box {
  const free = new Array<number>(columns).fill(0);
  let best = { box: { left: 0, top: 0, right: 0, bottom: 0 }, size: 0 };
  for (let row = 0; row * columns < isNeeded.length; row += 1) {
    for (let column = 0; column < columns; column += 1) free[column] = isNeeded[row * columns + column] ? free[column] + 1 : 0;
    for (let left = 0; left < columns; left += 1) {
      let tall = Infinity;
      for (let right = left; right < columns && free[right] > 0; right += 1) {
        tall = Math.min(tall, free[right]);
        const size = tall * (right + 1 - left);
        if (size > best.size) best = { box: { left, top: row + 1 - tall, right: right + 1, bottom: row + 1 }, size };
      }
    }
  }
  return best.box;
}
