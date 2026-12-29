import { describe, expect, it } from "vitest";
import { buildRoom, isInterior, listBuildings } from "@/rules/world3d/edit/building";
import { applyEdits } from "@/rules/world3d/edit/document";
import { gatherHouse } from "@/rules/world3d/edit/loose-walls";
import { buildRoofOver } from "@/rules/world3d/edit/roofs";
import { buildWallChain } from "@/rules/world3d/edit/walls";
import type { FlatPoint } from "@/rules/world3d/edit/outline";
import { EMPTY_RUNTIME, type WallNode, type WorldDocument } from "@/rules/world3d/nodes";
import { buildWorldSpace } from "@/rules/world3d/space";
import { buildDocument, createIds } from "./helpers";

const ids = createIds();
const STYLE = { height: 3000, thickness: 300, material: "plaster" } as const;
/// Кожна стіна поставлена окремо, як робить майстер без «Кімнати».
const layWalls = (points: FlatPoint[], bases: number[] = []): WallNode[] =>
  points.flatMap((from, index) => buildWallChain([from, points[(index + 1) % points.length]], false, bases[index] ?? 0, STYLE, ids));
const BOX: FlatPoint[] = [[0, 0], [9000, 0], [9000, 6000], [0, 6000]];
const gather = (world: WorldDocument, wall = world.nodes[0] as WallNode) => {
  const found = gatherHouse(world, wall, "Будівля", ids);
  return found && { ...found, world: applyEdits(world, found.edits) };
};
const cover = ({ world, group }: { world: WorldDocument; group: string }) => applyEdits(world, buildRoofOver(world.nodes, group, { shape: "gable", material: "shingle", rise: 2000, overhang: 600 }, ids)!);
const isCovered = (world: WorldDocument, x: number, z: number) => buildWorldSpace(world.nodes, EMPTY_RUNTIME).listSurfaces(x, z).some(({ y }) => y > 2900);

describe("окремі стіни, складені в контур", () => {
  it("чотири стіни стають однією будівлею із зоною «всередині» й приймають дах", () => {
    const { group, world } = gather(buildDocument(layWalls(BOX)))!;
    expect(listBuildings(world.nodes)).toEqual([{ group, floorMm: 0, topMm: 3000 }]);
    const [zone, ...others] = world.nodes.filter(isInterior);
    expect(others).toEqual([]);
    expect(zone.at).toEqual([4500, -300, 3000]);
    expect(Math.abs(zone.size[0] - 9000)).toBeLessThan(400);
    const level = world.settings.levels.find(({ name }) => name === "Перший поверх")!;
    expect(world.nodes.filter(({ kind }) => kind === "wall").map((wall) => wall.level)).toEqual(Array(4).fill(level.id));
    expect(isCovered(cover({ world, group }), 4500, 3000)).toBe(true);
  });

  it("двір у куті Г-подібного контуру лишається надворі", () => {
    const { world } = gather(buildDocument(layWalls([[0, 0], [9000, 0], [9000, 4000], [4000, 4000], [4000, 9000], [0, 9000]])))!;
    const isInside = (x: number, z: number) => world.nodes.filter(isInterior).some(({ at, size }) => Math.abs(x - at[0]) < size[0] / 2 && Math.abs(z - at[2]) < size[2] / 2);
    expect([isInside(2000, 7000), isInside(7000, 2000), isInside(7000, 7000)]).toEqual([true, true, false]);
  });

  it("на нерівному місці стіни дотягуються до спільного верху, тож дах лягає на всі", () => {
    const { world, group } = gather(buildDocument(layWalls(BOX, [0, 400, 700, 200])))!;
    const tops = world.nodes.flatMap((node) => (node.kind === "wall" ? [node.at[1] + node.size[1]] : []));
    expect(new Set(tops)).toEqual(new Set([3700]));
    expect(isCovered(cover({ world, group }), 4500, 3000)).toBe(true);
  });

  it("незамкнений контур і стіна осторонь будівлею не стають", () => {
    expect(gather(buildDocument(layWalls(BOX).slice(0, 3)))).toBeNull();
    const world = gather(buildDocument([...layWalls(BOX), ...layWalls([[20_000, 0], [26_000, 0]]).slice(0, 1)]))!.world;
    expect(world.nodes.filter(({ kind, group }) => kind === "wall" && !group)).toHaveLength(1);
  });
});

describe("стіни, що вже мають групу", () => {
  it("замкнений ланцюг без зони отримує її, а група лишається своя", () => {
    const { group, edits, world } = gather(buildDocument(buildWallChain(BOX, true, 0, STYLE, ids, { group: "Хата" })))!;
    expect(group).toBe("Хата");
    expect(edits.put?.filter(isInterior)).toHaveLength(1);
    expect(world.nodes.every((node) => node.group === "Хата")).toBe(true);
  });

  it("намальована кімната й незамкнена група не міняються", () => {
    const room = applyEdits(buildDocument(), buildRoom(buildDocument(), { outline: BOX, y: 0, walls: STYLE, floor: null, name: "Дім", group: "Дім" }, ids));
    expect(gather(room)!.edits).toEqual({});
    expect(gather(buildDocument(layWalls(BOX).slice(0, 2).map((wall) => ({ ...wall, group: "Паркан" }))))).toMatchObject({ group: "Паркан", edits: {} });
  });
});
