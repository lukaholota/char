import { describe, expect, it } from "vitest";

import { buildTileLook, type TerrainItem, type TerrainRoom, type WallStyle } from "@/rules/map-terrain";
import { buildShapePoints } from "@/rules/map-terrain-geometry";
import { countDifficultCells, findLookAt, findTerrainItemAt, findTileAt } from "@/rules/map-terrain-lookup";

const stone: WallStyle = { look: buildTileLook("map-tiles/wall-stone"), thickness: 0.02 };
const grass = buildTileLook("map-tiles/grass");
const water = buildTileLook("map-tiles/water", { isWater: true });

function buildRoom(id: string, z: number, [left, top, right, bottom]: number[], over: Partial<TerrainRoom> = {}): TerrainRoom {
  return { id, z, kind: "room", points: buildShapePoints("rect", { x: left, y: top }, { x: right, y: bottom }, 1), corners: [], floor: grass, wall: stone, isMerged: true, blocksSight: true, ...over };
}

describe("плитка під ногами", () => {
  const frame = { aspect: 1, grid: { columns: 10, offsetX: 0, offsetY: 0, feetPerCell: 5 } } as unknown as Parameters<typeof countDifficultCells>[3];
  const room = buildRoom("a", 0, [0, 0, 1, 1]);
  const river: TerrainItem = { id: "s", z: 1, kind: "stroke", look: water, size: 0.2, opacity: 1, tip: "hard", roomId: null, points: [{ x: 0.5, y: 0 }, { x: 0.5, y: 1 }] };

  it("мазок лежить на підлозі, гумка пензля його знімає", () => {
    expect(findTileAt([room, river], { x: 0.55, y: 0.5 }, 1)).toBe(water);
    expect(findTileAt([room, river], { x: 0.65, y: 0.5 }, 1)).toBe(grass);
    expect(findTileAt([room, { ...river, tip: "soft" }], { x: 0.59, y: 0.5 }, 1)).toBe(grass);
    expect(findTileAt([room, river, { ...river, id: "x", z: 2, look: null }], { x: 0.5, y: 0.5 }, 1)).toBe(grass);
  });

  it("стерта підлога й кімната без підлоги плитки не мають", () => {
    const eraser: TerrainItem = { id: "e", z: 3, kind: "erase", target: "floor", points: room.points };
    expect(findTileAt([room, river, eraser], { x: 0.5, y: 0.5 }, 1)).toBeNull();
    expect(findTileAt([{ ...room, floor: null }], { x: 0.5, y: 0.5 }, 1)).toBeNull();
  });

  it("рахує клітинки важкої місцевості на шляху", () => {
    expect(countDifficultCells([], { x: 0.05, y: 0.55 }, { x: 0.95, y: 0.55 }, frame)).toBe(0);
    expect(countDifficultCells([room, river], { x: 0.05, y: 0.55 }, { x: 0.95, y: 0.55 }, frame)).toBe(2);
    expect(countDifficultCells([{ ...room, floor: { ...grass, isDifficult: true } }], { x: 0.05, y: 0.55 }, { x: 0.35, y: 0.55 }, frame)).toBe(3);
  });

  it("дотик вибирає верхній елемент", () => {
    const wallsOnly = buildRoom("w", 2, [0.2, 0.2, 0.4, 0.4], { floor: null });
    const wall: TerrainItem = { id: "l", z: 4, kind: "wall", wall: stone, blocksSight: true, points: [{ x: 0.7, y: 0.1 }, { x: 0.9, y: 0.1 }, { x: 0.9, y: 0.9 }] };
    const eraser: TerrainItem = { id: "e", z: 5, kind: "erase", target: "both", points: buildShapePoints("rect", { x: 0.8, y: 0.8 }, { x: 0.85, y: 0.85 }, 1) };
    const items = [room, river, wallsOnly, wall, eraser];
    const findId = (x: number, y: number) => findTerrainItemAt(items, { x, y }, 1)?.id;
    expect(findId(0.5, 0.5)).toBe("s");
    expect(findId(0.3, 0.3)).toBe("a");
    expect(findId(0.2, 0.3)).toBe("w");
    expect(findId(0.8, 0.1)).toBe("l");
    expect(findId(0.8, 0.5)).toBe("a");
    expect(findId(0.82, 0.82)).toBe("e");
    expect(findTerrainItemAt(items, { x: 1.2, y: 1.2 }, 1)).toBeNull();
  });

  it("мазок, привʼязаний до кімнати, за її стіною не знайти", () => {
    const small = buildRoom("small", 2, [0.4, 0.4, 0.6, 0.6], { isMerged: false });
    const tied: TerrainItem = { ...river, z: 3, roomId: "small" };
    const items = [room, small, tied];
    expect(findTileAt(items, { x: 0.5, y: 0.5 }, 1)).toBe(water);
    expect(findTileAt(items, { x: 0.5, y: 0.8 }, 1)).toBe(grass);
    expect(findTerrainItemAt(items, { x: 0.5, y: 0.8 }, 1)?.id).toBe("a");
  });

  it("піпетка бере стіну, а поруч із нею — підлогу", () => {
    const hidden: TerrainItem = { id: "h", z: 4, kind: "wall", wall: { look: null, thickness: 0.02 }, blocksSight: true, points: [{ x: 0.7, y: 0.2 }, { x: 0.7, y: 0.8 }] };
    expect(findLookAt([room, hidden], [], { x: 0.3, y: 0.005 }, 1)).toBe(stone.look);
    expect(findLookAt([room, hidden], [], { x: 0.3, y: 0.05 }, 1)).toBe(grass);
    expect(findLookAt([room, hidden], [], { x: 0.7, y: 0.5 }, 1)).toBe(grass);
    expect(findLookAt([], [], { x: 0.7, y: 0.5 }, 1)).toBeNull();
  });
});
