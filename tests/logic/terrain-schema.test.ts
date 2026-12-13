import { describe, expect, it } from "vitest";
import { BLANK_MAP_CELLS, buildBlankMapLayout, parseBlankMapSize } from "@/components/games/blank-map";
import { parseTerrainEdit, readStoredTerrain } from "@/lib/zod/schemas/terrainSchema";
import { buildTileLook, TERRAIN_LIMITS, type TerrainItem } from "@/rules/map-terrain";

const points = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }];
const look = buildTileLook("map-tiles/grass");
const room: TerrainItem = { id: "room01", z: 0, kind: "room", points, corners: [0, 1], floor: look, wall: { look: null, thickness: 0.01 }, isMerged: true, blocksSight: true };
const parsePut = (item: object) => parseTerrainEdit({ removedIds: [], put: [item] });

describe("перевірка місцевості", () => {
  it("пропускає кімнату без змін і округлює координати", () => {
    expect(parsePut(room)).toEqual({ removedIds: [], put: [room] });
    expect(parsePut({ ...room, points: [{ x: 0.123456, y: 0 }, ...points.slice(1)] })?.put[0].points[0].x).toBe(0.1235);
  });

  it.each([
    ["порожня правка", { removedIds: [], put: [] }],
    ["не правка", "room"],
    ["чужий вид елемента", { removedIds: [], put: [{ ...room, kind: "portal" }] }],
    ["дві точки замість кімнати", { removedIds: [], put: [{ ...room, points: points.slice(0, 2) }] }],
    ["забагато кутів", { removedIds: [], put: [{ ...room, points: Array.from({ length: TERRAIN_LIMITS.shapePoints + 1 }, () => points[0]) }] }],
    ["точка далеко за мапою", { removedIds: [], put: [{ ...room, points: [{ x: 5, y: 0 }, ...points] }] }],
    ["шлях угору в назві плитки", { removedIds: [], put: [{ ...room, floor: { ...look, tile: "map-tiles/../secret" } }] }],
    ["плитка з іншого сайту", { removedIds: [], put: [{ ...room, floor: { ...look, tile: "https://evil.test/a" } }] }],
    ["задовгий опис", { removedIds: [], put: [{ ...room, floor: { ...look, note: "а".repeat(TERRAIN_LIMITS.note + 1) } }] }],
  ])("відхиляє: %s", (_label, raw) => {
    expect(parseTerrainEdit(raw)).toBeNull();
  });

  it("мазок без кімнати читається як вільний", () => {
    const stroke = { id: "stroke1", z: 1, kind: "stroke", points: points.slice(0, 2), look, size: 0.1, opacity: 1, tip: "soft" };
    expect(readStoredTerrain([stroke])).toEqual([{ ...stroke, roomId: null }]);
    expect(parsePut({ ...stroke, roomId: "../../x" })).toBeNull();
  });

  it("зіпсований запис у базі не ховає решту сцени", () => {
    expect(readStoredTerrain([{ ...room, id: "room02", z: 5 }, { kind: "portal" }, room]).map(({ id }) => id)).toEqual(["room01", "room02"]);
    expect(readStoredTerrain(null)).toEqual([]);
  });
});

describe("порожня мапа", () => {
  it("приймає лише цілі розміри в межах", () => {
    expect(parseBlankMapSize({ columns: "30", rows: "20" })).toEqual({ columns: 30, rows: 20 });
    for (const columns of ["", "4", "30.5", "абв", String(BLANK_MAP_CELLS.max + 1)]) expect(parseBlankMapSize({ columns, rows: "20" })).toBeNull();
  });

  it("сітка збігається з кількістю клітинок", () => {
    expect(buildBlankMapLayout({ columns: 40, rows: 25 })).toMatchObject({ grid: { columns: 40, offsetX: 0, offsetY: 0 }, lighting: "off", walls: [], lights: [] });
  });
});
