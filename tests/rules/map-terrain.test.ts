import { describe, expect, it } from "vitest";

import { applyTerrainEdit, buildTileLook, createTerrainId, findNextLevel, findReverseEdit, hideTileNotes, isTerrainTooBig, listTileKeys, TERRAIN_LIMITS, type TerrainItem } from "@/rules/map-terrain";

const grass = buildTileLook("map-tiles/grass");
const wall = { look: buildTileLook("map-tiles/wall"), thickness: 0.01 };
const points = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }];
const room: TerrainItem = { id: "room01", z: 0, kind: "room", points, corners: [], floor: grass, wall, isMerged: true, blocksSight: true };
const stroke: TerrainItem = { id: "stroke", z: 1, kind: "stroke", points, look: grass, size: 0.1, opacity: 1, tip: "soft", roomId: null };
const eraser: TerrainItem = { id: "eraser", z: 2, kind: "erase", points, target: "both" };

describe("правки місцевості", () => {
  it("додає, замінює й прибирає, а порядок тримає за рівнем", () => {
    expect(applyTerrainEdit([], { removedIds: [], put: [eraser, room] })).toEqual([room, eraser]);
    const moved = { ...room, z: 5 };
    expect(applyTerrainEdit([room, stroke, eraser], { removedIds: ["eraser"], put: [moved] })).toEqual([stroke, moved]);
  });

  it("зворотна правка повертає все, як було", () => {
    const before = [room, stroke];
    const edit = { removedIds: ["stroke"], put: [{ ...room, floor: null }, eraser] };
    const reverse = findReverseEdit(before, edit);
    expect(applyTerrainEdit(applyTerrainEdit(before, edit), reverse)).toEqual(before);
  });

  it("новий елемент лягає зверху", () => {
    expect(findNextLevel([])).toBe(0);
    expect(findNextLevel([room, eraser])).toBe(3);
    expect(createTerrainId()).toMatch(/^[a-z0-9]{6,12}$/);
  });

  it("обмежує кількість елементів і точок", () => {
    expect(isTerrainTooBig([room])).toBe(false);
    expect(isTerrainTooBig(Array.from({ length: TERRAIN_LIMITS.items + 1 }, () => room))).toBe(true);
    expect(isTerrainTooBig([{ ...stroke, points: Array.from({ length: TERRAIN_LIMITS.points + 1 }, () => points[0]) }])).toBe(true);
  });

  it("гравцям нотатки майстра не віддає, а решту лишає як є", () => {
    const secret = { ...grass, note: "Пастка під плитою" };
    const items: TerrainItem[] = [
      { ...room, floor: secret, wall: { ...wall, look: secret } },
      { ...room, id: "room02", floor: null, wall: null } as TerrainItem,
      { id: "wall01", z: 3, kind: "wall", points, wall: { look: secret, thickness: 0.01 }, blocksSight: true },
      { id: "wall02", z: 4, kind: "wall", points, wall: { look: null, thickness: 0.01 }, blocksSight: true },
      { ...stroke, look: secret } as TerrainItem,
      eraser,
    ];
    const shown = hideTileNotes(items);
    expect(JSON.stringify(shown)).not.toContain("Пастка");
    expect(shown).toEqual(JSON.parse(JSON.stringify(items).replaceAll("Пастка під плитою", "")));
  });

  it("знає всі плитки сцени", () => {
    const items = [room, stroke, eraser, { ...stroke, id: "erased", look: null }, { id: "wall01", z: 4, kind: "wall", points, wall, blocksSight: true } satisfies TerrainItem];
    expect([...listTileKeys(items)].toSorted()).toEqual(["map-tiles/grass", "map-tiles/wall"]);
  });
});
