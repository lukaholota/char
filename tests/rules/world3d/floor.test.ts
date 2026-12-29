import { describe, expect, it } from "vitest";
import { finishSteps } from "@/rules/world3d/movement/steps";
import { findFloorFrame, findFloorGrid, findFloorTile, listFloorTiles, packSeenFloor, parseFloorSide, parseFloorTile, readSeenFloor, spotFloorSteps, type FloorPlace } from "@/rules/world3d/sight/floor";

const PLACE: FloorPlace = { size: [40_000, 20_000], center: [0, 0] };
const createCells = (...seen: number[]) => Uint8Array.from({ length: 80 * 40 }, (_, cell) => (seen.includes(cell) ? 1 : 0));
const listSeen = (cells: Uint8Array) => [...cells.keys()].filter((cell) => cells[cell]);

describe("сітка побаченого", () => {
  it("клітинка пів метра, а на великій мапі грубіша, щоб сторона лишалась не більшою за 256", () => {
    expect(findFloorGrid(PLACE)).toEqual([80, 40]);
    expect(findFloorGrid({ size: [256_000, 512_000] })).toEqual([128, 256]);
  });

  it("записане читається назад, а з іншим розміром чи центром картинки забувається", () => {
    const stored = packSeenFloor(PLACE, createCells(0, 81, 3199));
    expect(listSeen(readSeenFloor(stored, PLACE))).toEqual([0, 81, 3199]);
    for (const place of [{ ...PLACE, center: [500, 0] }, { ...PLACE, size: [40_000, 30_000] }] as FloorPlace[]) expect(listSeen(readSeenFloor(stored, place))).toEqual([]);
    for (const raw of [null, undefined, {}, { ...stored, grid: [1, 1] }, { ...stored, size: 40_000 }]) expect(listSeen(readSeenFloor(raw, PLACE))).toEqual([]);
  });

  it("клітинку вирішує її середина трохи над підлогою; уже побачене вдруге не питаємо", () => {
    const asked: number[][] = [];
    const cells = createCells(0);
    const steps = spotFloorSteps({ ...PLACE, y: 3000 }, { findPointSight: (point) => (asked.push([...point]), point[0] < -19_000 ? "bright" : "hidden") }, cells);
    expect(steps.next().done).toBe(false);
    finishSteps(steps);
    expect(asked[0]).toEqual([-19_250, 3100, -9750]);
    expect(asked).toHaveLength(3199);
    expect(listSeen(cells)).toEqual(listSeen(createCells(0, ...Array.from({ length: 40 }, (_, row) => [row * 80, row * 80 + 1]).flat())));
  });
});

describe("шматки картинки", () => {
  it("рамка тримає пропорцію картинки й не буває порожньою", () => {
    expect(findFloorFrame(PLACE, 1024)).toEqual([1024, 512]);
    expect(findFloorFrame({ size: [100_000, 1] }, 2048)).toEqual([2048, 1]);
  });

  it("перелік — лише шматки, з яких щось бачено, разом зі смугою в клітинку довкола", () => {
    expect(listFloorTiles(PLACE, 1024, createCells())).toEqual([]);
    expect(listFloorTiles(PLACE, 1024, createCells(0)).map(({ id }) => id)).toEqual(["0-0"]);
    expect(listFloorTiles(PLACE, 1024, createCells(20)).map(({ id }) => id)).toEqual(["0-0", "1-0"]);
    const tile = findFloorTile(PLACE, 1024, createCells(20), [1, 0]);
    expect([tile.columns, tile.rows, tile.isSeen.filter(Boolean).length]).toEqual([[19, 41], [0, 21], 1]);
  });

  it("адреса шматка — лише в межах рамки, сторона — лише з двох", () => {
    expect(parseFloorTile("3-1", PLACE, 1024)).toEqual([3, 1]);
    for (const raw of ["4-0", "0-2", "-1-0", "0-0-0", "a-b", "10-0", ""]) expect(parseFloorTile(raw, PLACE, 1024)).toBeNull();
    expect(["1024", "2048", "512", null].map(parseFloorSide)).toEqual([1024, 2048, null, null]);
  });
});
