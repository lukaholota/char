import { describe, expect, it } from "vitest";

import { buildOpening } from "@/rules/game-walls";
import { buildTileLook, type TerrainItem, type TerrainRoom } from "@/rules/map-terrain";
import { buildShapePoints, findOpeningsOnItem } from "@/rules/map-terrain-geometry";
import { buildTravel, isWithinReach, moveItem } from "@/rules/map-terrain-transform";

const stone = { look: buildTileLook("map-tiles/wall-stone"), thickness: 0.01 };
const room: TerrainRoom = { id: "a", z: 0, kind: "room", points: buildShapePoints("rect", { x: 0.1, y: 0.1 }, { x: 0.5, y: 0.3 }, 2), corners: [0.02, 0.02, 0.02, 0.02], floor: null, wall: stone, isMerged: true, blocksSight: true };
const stroke: TerrainItem = { id: "s", z: 1, kind: "stroke", look: null, size: 0.1, opacity: 1, tip: "hard", roomId: null, points: [{ x: 0.2, y: 0.2 }, { x: 0.4, y: 0.2 }] };

describe("оберт і розмір намальованого", () => {
  it.each([90, 37])("після оберту на %i° двері лишаються на стіні", (rotation) => {
    const travel = buildTravel(room.points, { rotation, scale: 150 }, 2);
    const door = { ...buildOpening("door", "none"), id: 1, points: [{ x: 0.2, y: 0.1 }, { x: 0.3, y: 0.1 }].map(travel.place) };
    expect(findOpeningsOnItem({ ...moveItem(room, travel), corners: [] }, [door], 2)).toEqual([door]);
  });

  it("чотири чверті повертають кімнату на місце", () => {
    const turned = [1, 2, 3, 4].reduce((item) => moveItem(item, buildTravel(item.points, { rotation: 90, scale: 100 }, 2)), room);
    turned.points.forEach((point, index) => {
      expect(point.x).toBeCloseTo(room.points[index].x);
      expect(point.y).toBeCloseTo(room.points[index].y);
    });
  });

  it("розмір множить сторони й заокруглення, а товщина стіни лишається", () => {
    const larger = moveItem(room, buildTravel(room.points, { rotation: 0, scale: 200 }, 2));
    expect(larger.points[1].x - larger.points[0].x).toBeCloseTo(0.8);
    expect(larger.corners[0]).toBeCloseTo(0.04);
    expect(larger.wall).toEqual(stone);
  });

  it("ширина й точки мазка лишаються в межах, які приймає сервер", () => {
    const huge = moveItem(stroke, { place: ({ x, y }) => ({ x: x * 10, y: -y * 10 }), scale: 10 });
    expect(huge).toMatchObject({ size: 0.5, points: [{ x: 2, y: -1 }, { x: 2, y: -1 }] });
    expect(isWithinReach(huge)).toBe(true);
  });

  it("стіна виходить за дозволене — крок не приймаємо", () => {
    const wall: TerrainItem = { id: "w", z: 2, kind: "wall", wall: stone, blocksSight: true, points: room.points.slice(0, 2) };
    expect(isWithinReach(moveItem(wall, buildTravel(wall.points, { rotation: 0, scale: 100 }, 2)))).toBe(true);
    expect(isWithinReach(moveItem(wall, buildTravel(wall.points, { rotation: 0, scale: 1000 }, 2)))).toBe(false);
  });
});
