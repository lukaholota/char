import { describe, expect, it } from "vitest";

import { buildOpening, type SceneWallView } from "@/rules/game-walls";
import { buildTileLook, type TerrainItem, type TerrainRoom, type WallStyle } from "@/rules/map-terrain";
import { buildShapePoints, buildTerrainWallLines, buildTerrainWalls, findItemOutline, findOpeningsOnItem, roundCorners, snapOpeningToWalls, type WallChain } from "@/rules/map-terrain-geometry";

const stone: WallStyle = { look: buildTileLook("map-tiles/wall-stone"), thickness: 0.01 };
const grass = buildTileLook("map-tiles/grass");

function buildRoom(id: string, z: number, [left, top, right, bottom]: number[], over: Partial<TerrainRoom> = {}): TerrainRoom {
  return { id, z, kind: "room", points: buildShapePoints("rect", { x: left, y: top }, { x: right, y: bottom }, 1), corners: [], floor: grass, wall: stone, isMerged: true, blocksSight: true, ...over };
}

const buildDoor = (from: number[], to: number[]): SceneWallView => ({ ...buildOpening("door", "none"), id: 1, points: [{ x: from[0], y: from[1] }, { x: to[0], y: to[1] }] });
const measureChain = ({ points, isClosed }: WallChain) => (isClosed ? [...points, points[0]] : points).slice(1).reduce((sum, point, index) => sum + Math.hypot(point.x - points[index].x, point.y - points[index].y), 0);
const measureWalls = (items: TerrainItem[], doors: SceneWallView[] = []) => buildTerrainWalls(items, doors, 1).chains.reduce((sum, chain) => sum + measureChain(chain), 0);

describe("форми кімнат", () => {
  it("коло на широкій мапі лишається колом", () => {
    const points = buildShapePoints("circle", { x: 0, y: 0 }, { x: 0.2, y: 0.4 }, 2);
    const outline = findItemOutline({ ...buildRoom("a", 0, [0, 0, 1, 1]), points }, 2);
    outline.forEach((point) => expect(Math.hypot(point.x - 10, point.y - 10)).toBeCloseTo(10));
  });

  it.each([["rect", 4], ["octagon", 8], ["cross", 12], ["circle", 48]] as const)("%s має %i кутів і не виходить за рамку", (shape, corners) => {
    const points = buildShapePoints(shape, { x: 0.6, y: 0.7 }, { x: 0.2, y: 0.1 }, 1);
    expect(points).toHaveLength(corners);
    points.forEach(({ x, y }) => expect(x >= 0.199 && x <= 0.601 && y >= 0.099 && y <= 0.701).toBe(true));
  });

  it("арка заокруглена з боку, куди тягнули", () => {
    const tall = buildShapePoints("arch", { x: 0.2, y: 0.8 }, { x: 0.4, y: 0.2 }, 1);
    expect(tall.filter((point) => point.y < 0.31).length).toBeGreaterThan(10);
    const wide = buildShapePoints("arch", { x: 0.2, y: 0.2 }, { x: 0.8, y: 0.4 }, 1);
    expect(Math.max(...wide.map((point) => point.x))).toBeCloseTo(0.8);
    expect(wide.filter((point) => point.x > 0.69).length).toBeGreaterThan(10);
  });

  it("заокруглення не заходить за половину сторони й не чіпає інших кутів", () => {
    const square = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }];
    const rounded = roundCorners(square, [5, 0, 0, 0]);
    expect(rounded).toHaveLength(10);
    expect(rounded[0]).toEqual({ x: 0, y: 5 });
    expect(rounded[6]).toEqual({ x: 5, y: 0 });
    expect(rounded.slice(7)).toEqual(square.slice(1));
  });
});

describe("стіни кімнат", () => {
  it("одна кімната має одну замкнену стіну", () => {
    const { chains } = buildTerrainWalls([buildRoom("a", 0, [0.1, 0.1, 0.3, 0.3])], [], 1);
    expect(chains).toHaveLength(1);
    expect(chains[0]).toMatchObject({ isClosed: true, itemId: "a" });
    expect(measureChain(chains[0])).toBeCloseTo(80);
  });

  it("перетнуті кімнати стають однією будівлею, окремі — ні", () => {
    const rooms = [buildRoom("a", 0, [0.1, 0.1, 0.3, 0.3]), buildRoom("b", 1, [0.2, 0.2, 0.4, 0.4])];
    expect(measureWalls(rooms)).toBeCloseTo(120);
    expect(measureWalls([rooms[0], { ...rooms[1], isMerged: false }])).toBeCloseTo(160);
  });

  it("спільна стіна сусідніх кімнат лишається одна", () => {
    expect(measureWalls([buildRoom("a", 0, [0.1, 0.1, 0.3, 0.3]), buildRoom("b", 1, [0.3, 0.1, 0.5, 0.3])])).toBeCloseTo(140);
    expect(measureWalls([buildRoom("a", 0, [0.1, 0.1, 0.3, 0.3]), buildRoom("b", 1, [0.3, 0.15, 0.5, 0.25])])).toBeCloseTo(130);
  });

  it("дві однакові кімнати й кімната в кімнаті не подвоюють стін", () => {
    expect(measureWalls([buildRoom("a", 0, [0.1, 0.1, 0.3, 0.3]), buildRoom("b", 1, [0.1, 0.1, 0.3, 0.3])])).toBeCloseTo(80);
    expect(measureWalls([buildRoom("a", 0, [0.1, 0.1, 0.5, 0.5]), buildRoom("b", 1, [0.2, 0.2, 0.3, 0.3])])).toBeCloseTo(160);
  });

  it("підлога без стін нічого не розрізає", () => {
    expect(measureWalls([buildRoom("a", 0, [0.1, 0.1, 0.3, 0.3]), buildRoom("b", 1, [0.2, 0.2, 0.4, 0.4], { wall: null })])).toBeCloseTo(80);
  });

  it("гумка прибирає лише те, що намальовано до неї", () => {
    const room = buildRoom("a", 0, [0.1, 0.1, 0.3, 0.3]);
    const eraser = (z: number, target: "both" | "floor" | "walls"): TerrainItem => ({ id: "e", z, kind: "erase", target, points: buildShapePoints("rect", { x: 0.15, y: 0.05 }, { x: 0.2, y: 0.2 }, 1) });
    expect(measureWalls([room, eraser(1, "walls")])).toBeCloseTo(75);
    expect(buildTerrainWalls([room, eraser(1, "both")], [], 1).chains[0]).toMatchObject({ isClosed: false, hasFlatStart: true, hasFlatEnd: true });
    expect(measureWalls([room, eraser(1, "floor")])).toBeCloseTo(80);
    expect(measureWalls([eraser(0, "walls"), { ...room, z: 1 }])).toBeCloseTo(80);
  });

  it("окрема стіна лишається незамкненою й ріжеться гумкою", () => {
    const wall: TerrainItem = { id: "w", z: 0, kind: "wall", wall: stone, blocksSight: true, points: [{ x: 0, y: 0.5 }, { x: 0.5, y: 0.5 }, { x: 0.5, y: 0.9 }] };
    expect(buildTerrainWalls([wall], [], 1).chains).toMatchObject([{ isClosed: false, points: [{ x: 0, y: 50 }, { x: 50, y: 50 }, { x: 50, y: 90 }] }]);
    const eraser: TerrainItem = { id: "e", z: 1, kind: "erase", target: "walls", points: buildShapePoints("rect", { x: 0.1, y: 0.4 }, { x: 0.2, y: 0.6 }, 1) };
    expect(buildTerrainWalls([wall, eraser], [], 1).chains.map(measureChain)).toEqual([expect.closeTo(10), expect.closeTo(70)]);
  });

  it("у світло йдуть лише стіни, що закривають огляд", () => {
    const rooms = [buildRoom("a", 0, [0.1, 0.1, 0.3, 0.3]), buildRoom("b", 1, [0.6, 0.6, 0.8, 0.8], { blocksSight: false })];
    const lines = buildTerrainWallLines(buildTerrainWalls(rooms, [], 2).chains, 2);
    expect(lines).toHaveLength(1);
    expect(lines[0].kind).toBe("wall");
    expect(lines[0].points).toHaveLength(5);
    expect(lines[0].points[2].y).toBeCloseTo(0.3);
  });
});

describe("двері в намальованій стіні", () => {
  const room = buildRoom("a", 0, [0.1, 0.1, 0.3, 0.3]);

  it("вирізають отвір посеред стіни", () => {
    const { chains, gaps } = buildTerrainWalls([room], [buildDoor([0.15, 0.1], [0.2, 0.1])], 1);
    expect(gaps).toHaveLength(1);
    expect(chains.map(measureChain)).toEqual([expect.closeTo(75)]);
    expect(chains[0].isClosed).toBe(false);
  });

  it("вирізають отвір там, де контур починається", () => {
    const { chains } = buildTerrainWalls([room], [buildDoor([0.1, 0.1], [0.15, 0.1])], 1);
    expect(chains.map(measureChain)).toEqual([expect.closeTo(75)]);
    const acrossStart = buildTerrainWalls([room], [buildDoor([0.1, 0.14], [0.14, 0.1])], 1);
    expect(acrossStart.chains.map(measureChain)).toEqual([expect.closeTo(72)]);
  });

  it("двоє дверей ділять стіну на частини", () => {
    const { chains, gaps } = buildTerrainWalls([room], [buildDoor([0.15, 0.1], [0.2, 0.1]), buildDoor([0.15, 0.3], [0.2, 0.3])], 1);
    expect(gaps).toHaveLength(2);
    expect(chains).toHaveLength(2);
    expect(chains.reduce((sum, chain) => sum + measureChain(chain), 0)).toBeCloseTo(70);
  });

  it("двері поверх інших дверей лише розширюють проріз", () => {
    const doors = [buildDoor([0.2, 0.1], [0.25, 0.1]), buildDoor([0.18, 0.1], [0.25, 0.1])];
    for (const order of [doors, doors.toReversed()]) {
      const { chains } = buildTerrainWalls([room], order, 1);
      expect(chains).toHaveLength(1);
      expect(measureChain(chains[0])).toBeCloseTo(73);
    }
  });

  it("двері осторонь стіни й завдовжки в нуль її не чіпають", () => {
    expect(buildTerrainWalls([room], [buildDoor([0.6, 0.6], [0.7, 0.6]), buildDoor([0.2, 0.1], [0.2, 0.1])], 1).chains[0].isClosed).toBe(true);
  });

  it("нові двері стають рівно на стіну", () => {
    const { chains } = buildTerrainWalls([room], [], 1);
    const [from, to] = snapOpeningToWalls(chains, { x: 0.15, y: 0.108 }, { x: 0.2, y: 0.095 }, 1);
    expect([from.y, to.y]).toEqual([expect.closeTo(0.1), expect.closeTo(0.1)]);
    expect(snapOpeningToWalls(chains, { x: 0.6, y: 0.6 }, { x: 0.7, y: 0.6 }, 1)[0]).toEqual({ x: 0.6, y: 0.6 });
  });
});

describe("двері їдуть разом із кімнатою", () => {
  const room = buildRoom("a", 0, [0.1, 0.1, 0.5, 0.3]);
  const onWall = buildDoor([0.2, 0.1], [0.3, 0.1]);

  it("бере лише двері й вікна на її стінах", () => {
    const apart = buildDoor([0.2, 0.2], [0.3, 0.2]);
    const halfOnWall = buildDoor([0.2, 0.1], [0.2, 0.2]);
    expect(findOpeningsOnItem(room, [apart, onWall, halfOnWall, { ...onWall, kind: "wall" }], 1)).toEqual([onWall]);
    expect(findOpeningsOnItem({ ...room, kind: "erase", target: "both" }, [onWall], 1)).toEqual([]);
  });
});
