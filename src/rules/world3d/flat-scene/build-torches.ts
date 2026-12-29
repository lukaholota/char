import type { MakeId } from "../edit/document";
import type { FlatPoint } from "../edit/outline";
import type { LightNode } from "../nodes";
import type { RoomGrid } from "./find-rooms";
import { measure } from "./wall-paths";
import { TORCH_COLOR, TORCH_Y, type WallSpot } from "./wall-spots";

const TORCH = { style: "torch", color: TORCH_COLOR, power: 60, reach: 9000 } as const;
const GAP_MM = 8500;
/// Без смуги попід стінами: стільки лишається від кімнати дві на дві клітинки по 5 футів.
const LEAST_EMPTY_M2 = 4;

/// dark і empty — ключі кімнат.
export type Torches = { nodes: LightNode[]; dark: number[]; empty: number[] };

/// Кімната без лампи була б у 3D чорною: смолоскипи стають уздовж стін, крім кімнат, де лампу ввімкнув майстер (lit), щонайменше по одному на кімнату, з того боку, де вільніше. dark — кімнати без лампи й без смолоскипа. Порожнина, де нікого й нічого немає, — порода; відкриту назовні так судимо лише на мапі з дверима, бо печеру часто малюють зовсім без позначок. empty — такі порожнини завбільшки з кімнату: чи це порода, бачить лише майстер.
export function buildTorches(places: readonly WallSpot[], rooms: RoomGrid, lit: readonly FlatPoint[], limit: number, makeId: MakeId): Torches {
  const lampRooms = new Set(lit.map((spot) => rooms.key[rooms.findIndex(spot)]));
  const spots = places.filter(({ room, isEmpty }) => !isEmpty && !lampRooms.has(room));
  let chosen = spreadSpots(spots, GAP_MM);
  for (let gap = GAP_MM * 1.25; chosen.length > limit && chosen.length > listRooms(chosen).length; gap *= 1.25) chosen = spreadSpots(spots, gap);
  const hung = chosen.slice(0, limit);
  const hungRooms = listRooms(hung);
  return {
    nodes: hung.map(({ at, yaw }) => ({ id: makeId("light"), kind: "light", at: [at[0], TORCH_Y, at[1]], yaw, ...TORCH })),
    dark: listRooms(chosen).filter((room) => !hungRooms.includes(room)),
    empty: listRooms(places.filter(({ isEmpty }) => isEmpty)).filter((room) => measureArea(rooms, room) >= LEAST_EMPTY_M2),
  };
}

const listRooms = (spots: readonly WallSpot[]) => [...new Set(spots.map(({ room }) => room))];
const measureArea = ({ key, isRoom, cell }: RoomGrid, room: number) => key.filter((id, index) => id === room && isRoom[index]).length * (cell / 1000) ** 2;

const spreadSpots = (spots: readonly WallSpot[], gap: number) =>
  spots.reduce<WallSpot[]>((kept, spot) => (kept.every(({ at, room }) => room !== spot.room || measure(at, spot.at) >= gap) ? [...kept, spot] : kept), []);
