import type { FlatPoint } from "../edit/outline";
import type { WallNode } from "../nodes";
import { rotateFlat } from "../units";
import type { RoomGrid } from "./find-rooms";
import { measure } from "./wall-paths";

/// На якій висоті висить смолоскип.
export const TORCH_Y = 1800;
export const TORCH_COLOR = 0xffa35c;
const STEP_MM = 500;
const FROM_EDGE_MM = 700;
/// У круглій кімнаті стіна складена з коротких: смолоскип стає посередині такої.
const LEAST_WALL_MM = 800;
const FROM_OPENING_MM = 1000;
const BEFORE_WALL_MM = 700;
/// Від полумʼя до каменю навпроти. Вужче — проміжок між стіною й породою, а не місце, де ходять.
const LEAST_FREE_MM = 1200;
/// На розі такого проміжку полумʼя бачить його весь уздовж, тож міряємо й обабіч.
const BESIDE_MM = 1000;
/// Держак торкається стіни, а полумʼя стоїть перед нею: зсередини каменю світло падало б лише клином.
const OFF_WALL_MM = 150;

/// yaw — смолоскипа, локальна +z якого дивиться у стіну; room — ключ кімнати; isEmpty — там, найімовірніше, порода.
export type WallSpot = { at: FlatPoint; yaw: number; room: number; isEmpty: boolean };
export type Doorway = { at: FlatPoint; width: number };

/// Де на стінах є місце для смолоскипа: з боку, де ходять, і осторонь дверей.
export function listWallSpots(walls: readonly WallNode[], rooms: RoomGrid): WallSpot[] {
  const hasLife = rooms.isLived.some(Boolean);
  const doorways = listDoorways(walls);
  return walls.flatMap((wall) => listSpots(wall, rooms, doorways, hasLife));
}

export const listDoorways = (walls: readonly WallNode[]) => walls.flatMap((wall) => wall.openings.map(({ at, width }): Doorway => ({ at: placeOnWall(wall, at, 0), width })));

/// Точка стіни в плані: along — від її середини, away — від осі.
const placeOnWall = ({ at, yaw }: WallNode, along: number, away: number): FlatPoint => {
  const { x, z } = rotateFlat(along, away, yaw);
  return [Math.round(at[0] + x), Math.round(at[2] + z)];
};

function listSpots(wall: WallNode, rooms: RoomGrid, doorways: readonly Doorway[], hasLife: boolean): WallSpot[] {
  const { key, isRoom, isLived, findIndex, measureFree } = rooms;
  const { yaw, size } = wall;
  const face = size[2] / 2;
  const half = size[0] < LEAST_WALL_MM ? -1 : Math.max(0, size[0] / 2 - FROM_EDGE_MM);
  const places = Array.from({ length: Math.floor((half * 2) / STEP_MM) + 1 }, (_, step) => step * STEP_MM - half)
    .filter((place) => doorways.every((doorway) => measure(placeOnWall(wall, place, 0), doorway.at) > doorway.width / 2 + FROM_OPENING_MM));
  const measureSpace = (place: number, side: number) => measureFree(placeOnWall(wall, place, side * (face + OFF_WALL_MM)), placeOnWall(wall, place, side * (face + BEFORE_WALL_MM))) - face;
  const isTight = (place: number, side: number) => {
    const space = Math.abs(place) < size[0] / 2 ? measureSpace(place, side) : 0;
    return space > 0 && space < LEAST_FREE_MM;
  };
  return places.flatMap((place) => {
    const [front, back] = [1, -1].map((side) => {
      const index = findIndex(placeOnWall(wall, place, side * (face + BEFORE_WALL_MM)));
      return { side, index, free: isRoom[index] && ![-BESIDE_MM, BESIDE_MM].some((beside) => isTight(place + beside, side)) ? measureSpace(place, side) : 0 };
    });
    return [[front, back], [back, front]].flatMap(([{ side, index, free }, other]): WallSpot[] => {
      const isEmpty = !isLived[index] && (key[index] > 0 ? hasLife : doorways.length > 0);
      return free >= LEAST_FREE_MM && (isLived[index] || isEmpty || free > other.free) ? [{ at: placeOnWall(wall, place, side * (face + OFF_WALL_MM)), yaw: Math.round(side > 0 ? yaw + 180 : yaw) % 360, room: key[index], isEmpty }] : [];
    });
  });
}
