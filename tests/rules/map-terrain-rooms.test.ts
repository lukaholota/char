import { describe, expect, it } from "vitest";

import { buildTileLook, type TerrainItem, type TerrainRoom, type TerrainStroke, type WallStyle } from "@/rules/map-terrain";
import { buildShapePoints } from "@/rules/map-terrain-geometry";
import { createStrokeBounds, findRoomAt, isWholeMap, listRoomStrokes, tieStroke } from "@/rules/map-terrain-rooms";

const stone: WallStyle = { look: buildTileLook("map-tiles/wall-stone"), thickness: 0.02 };
const grass = buildTileLook("map-tiles/grass");

function buildRoom(id: string, z: number, [left, top, right, bottom]: number[], over: Partial<TerrainRoom> = {}): TerrainRoom {
  return { id, z, kind: "room", points: buildShapePoints("rect", { x: left, y: top }, { x: right, y: bottom }, 1), corners: [], floor: grass, wall: stone, isMerged: true, blocksSight: true, ...over };
}

const dirt: TerrainStroke = { id: "dirt", z: 9, kind: "stroke", look: grass, size: 0.1, opacity: 1, tip: "soft", roomId: "a", points: [{ x: 0.2, y: 0.2 }, { x: 0.9, y: 0.9 }] };
const hall = buildRoom("a", 0, [0.1, 0.1, 0.4, 0.4]);
const countBounds = (items: TerrainItem[], stroke = dirt) => createStrokeBounds(items, 1)(stroke)?.length ?? null;

describe("кімната, за яку мазок не виходить", () => {
  it("вільний мазок і мазок зниклої кімнати меж не мають", () => {
    expect(countBounds([hall], { ...dirt, roomId: null })).toBeNull();
    expect(countBounds([], dirt)).toBeNull();
  });

  it("злиті кімнати — одна ділянка, навіть через третю", () => {
    const passage = buildRoom("b", 1, [0.3, 0.2, 0.6, 0.3]);
    const tower = buildRoom("c", 2, [0.5, 0.1, 0.8, 0.4]);
    expect(countBounds([hall, passage, tower])).toBe(3);
    expect(countBounds([hall, tower])).toBe(1);
  });

  it("за спільну стіну, у незлиту кімнату й у кімнату без стін фарба не тече", () => {
    expect(countBounds([hall, buildRoom("b", 1, [0.4, 0.1, 0.7, 0.4])])).toBe(1);
    expect(countBounds([hall, buildRoom("b", 1, [0.3, 0.1, 0.7, 0.4], { isMerged: false })])).toBe(1);
    expect(countBounds([hall, buildRoom("b", 1, [0.3, 0.1, 0.7, 0.4], { wall: null })])).toBe(1);
    expect(countBounds([{ ...hall, isMerged: false }, buildRoom("b", 1, [0.3, 0.1, 0.7, 0.4])])).toBe(1);
  });

  it("контури обходяться в один бік, як би їх не намалювали", () => {
    const backwards = buildRoom("b", 1, [0.6, 0.2, 0.3, 0.3]);
    const areas = createStrokeBounds([hall, backwards], 1)(dirt)!.map((points) => points.reduce((sum, to, index) => sum + points.at(index - 1)!.x * to.y - to.x * points.at(index - 1)!.y, 0));
    expect(areas.map(Math.sign)).toEqual([1, 1]);
  });

  it("привʼязує до верхньої кімнати під початком мазка, а не до заливки всієї мапи", () => {
    const ground = buildRoom("ground", -1, [0, 0, 1, 1], { wall: null, isMerged: false });
    const closet = buildRoom("closet", 3, [0.15, 0.15, 0.25, 0.25]);
    expect(isWholeMap(ground)).toBe(true);
    expect(isWholeMap(hall)).toBe(false);
    expect(findRoomAt([ground, hall, closet], { x: 0.2, y: 0.2 }, 1)?.id).toBe("closet");
    expect(findRoomAt([ground, hall], { x: 0.9, y: 0.9 }, 1)).toBeNull();
    expect(tieStroke(dirt, [hall, closet], 1).roomId).toBe("closet");
    expect(tieStroke(dirt, [ground], 1).roomId).toBeNull();
    expect(listRoomStrokes([hall, dirt, { ...dirt, id: "free", roomId: null }], "a")).toEqual([dirt]);
  });
});
