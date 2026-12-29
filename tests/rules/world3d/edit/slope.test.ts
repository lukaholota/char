import { describe, expect, it } from "vitest";
import { dropToSurface } from "@/rules/world3d/edit/dependents";
import { followLights } from "@/rules/world3d/edit/lights";
import { findSurfaceNormal, floatOnWater, layOnSlope, standOnSurface, tiltOnFloor, turnAroundAxis, turnShift } from "@/rules/world3d/edit/slope";
import { turnNodes } from "@/rules/world3d/edit/transform";
import { findPaintCode, type PropNode, type WorldNode } from "@/rules/world3d/nodes";
import { buildPropLight, findOwnLights } from "@/rules/world3d/prop-lights";
import { findPropSpec } from "@/rules/world3d/props";
import { buildWorldSpace } from "@/rules/world3d/space";
import { listTiltedCorners, tiltPoint } from "@/rules/world3d/tilt";
import { placeLocal, type Vec3Mm } from "@/rules/world3d/units";
import { buildDocument, buildTestSlab, buildTestWall } from "./helpers";

const buildProp = (model: string, patch: Partial<PropNode> = {}): PropNode => ({ id: model, kind: "prop", model, at: [0, 0, 0], yaw: 0, scale: 1, ...patch });
/// Схил 16 × 16 м, що росте на схід; у точці 0,0 висота 0.
const buildHill = (incline: number): WorldNode => ({ id: "hill", kind: "terrain", at: [-8000, 0, -8000], yaw: 0, cell: 1000, columns: 16, rows: 16, heights: Array.from({ length: 17 * 17 }, (_, index) => ((index % 17) - 8) * 1000 * incline), paint: findPaintCode("grass").repeat(256) });
const floor = buildTestSlab("floor");

/// Скільки мм до схилу лишилося найближчому куту: відʼємне — кут у землі.
function findClearance({ model, at, yaw, tilt }: PropNode, incline: number): number {
  const corners = listTiltedCorners(findPropSpec(model)?.size ?? [0, 0, 0], tilt ?? { pitch: 0, roll: 0 });
  return Math.min(...corners.map((corner) => placeLocal(at, yaw, corner)).map(([x, y]) => y - x * incline));
}

describe("предмет за нахилом поверхні", () => {
  it.each([0, 35, 90, 200])("верх валуна дивиться від схилу, хоч би як його повернули: %s°", (yaw) => {
    const laid = layOnSlope(buildWorldSpace([buildHill(0.5)]), buildProp("boulder", { yaw }));
    const [x, y, z] = placeLocal([0, 0, 0], yaw, tiltPoint(laid.tilt, [0, 1000, 0]));
    const length = Math.hypot(0.5, 1);
    for (const [value, wanted] of [[x, -500 / length], [y, 1000 / length], [z, 0]]) expect(Math.abs(value - wanted)).toBeLessThan(3);
    expect(Math.abs(findClearance(laid, 0.5))).toBeLessThan(3);
  });

  it("на рівному стоїть рівно, а старий нахил знімається", () => {
    const space = buildWorldSpace([floor]);
    expect(layOnSlope(space, buildProp("log"))).toEqual(buildProp("log"));
    expect(layOnSlope(space, tiltOnFloor(buildProp("log"), { pitch: 0, roll: 40 }))).toEqual(buildProp("log"));
    expect(findSurfaceNormal(buildWorldSpace([]), buildProp("log")).map(Math.abs)).toEqual([0, 1, 0]);
  });

  it("другий раз кладе так само", () => {
    const space = buildWorldSpace([buildHill(0.4)]);
    const once = layOnSlope(space, buildProp("log", { yaw: 60 }));
    expect(layOnSlope(space, once)).toEqual(once);
  });

  it("край підлоги, стіна чи сходинка поруч нахилом не вважаються", () => {
    const ledge = buildWorldSpace([buildTestSlab("upper", { at: [0, 1200, 0], size: [2000, 1200, 6000] }), buildTestSlab("lower", { size: [12000, 240, 12000] })]);
    expect(layOnSlope(ledge, buildProp("log", { at: [600, 1200, 0], yaw: 90 })).tilt).toBeUndefined();
    const island = buildWorldSpace([buildTestSlab("island", { size: [1000, 240, 6000] })]);
    expect(layOnSlope(island, buildProp("log", { at: [300, 0, 0], yaw: 90 })).tilt).toBeUndefined();
    const pillar = buildWorldSpace([buildTestSlab("pillar", { at: [0, 3000, 0], size: [400, 3000, 400] }), floor]);
    expect(layOnSlope(pillar, buildProp("log", { at: [0, 3000, 0], yaw: 90 })).tilt).toBeUndefined();
  });

  it("свій нахил лишається, а найнижчий кут торкається схилу", () => {
    const space = buildWorldSpace([buildHill(0.3)]);
    const placed = standOnSurface(space, buildProp("log", { yaw: 40, tilt: { pitch: 50, roll: 20 } }));
    expect(placed.tilt).toEqual({ pitch: 50, roll: 20 });
    expect(Math.abs(findClearance(placed, 0.3))).toBeLessThan(3);
    expect(standOnSurface(space, buildProp("log"))).toEqual(buildProp("log"));
  });

  it("«На поверхню» ставить нахилене на кут, а не топить у підлозі", () => {
    const flying = buildProp("table", { at: [0, 3000, 0], tilt: { pitch: 0, roll: 90 } });
    const [dropped] = dropToSurface(buildDocument([floor, flying]), [flying]);
    expect(dropped.at).toEqual([0, 900, 0]);
    expect(dropToSurface(buildDocument([floor, dropped]), [dropped])).toEqual([]);
  });
});

describe("поворот навколо осі", () => {
  it("найнижча точка лишається на підлозі", () => {
    const fallen = tiltOnFloor(buildProp("table", { at: [0, 100, 0] }), { pitch: 0, roll: -90 });
    expect(fallen).toMatchObject({ at: [0, 1000, 0], tilt: { pitch: 0, roll: -90 } });
    expect(tiltOnFloor(fallen, { pitch: 0, roll: 0 })).toEqual(buildProp("table", { at: [0, 100, 0] }));
  });

  it("X і Z додають до наявного нахилу, далі прямого кута не йдуть, стін не чіпають", () => {
    const nodes = [buildProp("log", { tilt: { pitch: 10, roll: 80 } }), buildTestWall("wall")];
    expect(turnAroundAxis(nodes, [0, 0, 0], "x", 15)).toMatchObject([{ id: "log", tilt: { pitch: 25, roll: 80 } }]);
    expect(turnAroundAxis(nodes, [0, 0, 0], "z", 15)).toMatchObject([{ id: "log", tilt: { pitch: 10, roll: 90 } }]);
    expect(turnAroundAxis([buildProp("log")], [0, 0, 0], "z", 15)).toMatchObject([{ tilt: { pitch: 0, roll: 15 } }]);
    expect(turnAroundAxis(nodes, [500, 0, 0], "y", 30)).toEqual(turnNodes(nodes, [500, 0, 0], 30));
  });

  it("зсув за своїми осями йде туди, куди повернуто предмет", () => {
    expect(turnShift([0, 5, 1000], 90).map(Math.round)).toEqual([1000, 5, 0]);
  });

  it("світло поваленого й повернутого свічника їде за полумʼям", () => {
    const before = buildProp("candlestick", { at: [2000, 0, 1000], yaw: 30 });
    const light = buildPropLight(before, "light");
    if (!light) throw new Error("свічник без світла");
    const after = tiltOnFloor({ ...before, yaw: 75, scale: 2, at: [500, 0, 0] }, { pitch: 90, roll: 0 });
    const moved = followLights([before, light], { put: [after] }).put?.filter((node) => node.kind === "light") ?? [];
    expect(findOwnLights(after, moved)).toHaveLength(1);
    const wanted: Vec3Mm = buildPropLight(after, "light")?.at ?? [0, 0, 0];
    moved[0].at.forEach((value, axis) => expect(Math.abs(value - wanted[axis])).toBeLessThanOrEqual(2));
  });
});

describe("плавуча річ", () => {
  const buildRiver = (depth: number, incline = 0): WorldNode[] => [
    { ...buildHill(incline), at: [-8000, -depth, -8000] },
    { id: "river", kind: "water", at: [0, 0, 0], yaw: 0, size: [16_000, depth, 16_000], style: "river" },
  ];
  const drop = (depth: number, model: string, patch: Partial<PropNode> = {}) => {
    const thing = buildProp(model, { at: [0, 500, 0], ...patch });
    return (dropToSurface(buildDocument([...buildRiver(depth), thing]), [thing])[0] ?? thing).at[1];
  };

  it.each([[3000, -100], [900, -100], [101, -100], [100, -100], [60, -60]])("у воді завглибшки %s мм човен стоїть на %s", (depth, height) => {
    expect(drop(depth, "rowboat")).toBe(height);
  });

  it("осадка росте разом із човном, а скриня тоне", () => {
    expect(drop(900, "rowboat", { scale: 2 })).toBe(-200);
    expect(drop(900, "chest")).toBe(-900);
  });

  it("на суходолі, над водою й на мілині вертає той самий предмет", () => {
    const space = buildWorldSpace(buildRiver(900));
    for (const node of [buildProp("rowboat", { at: [0, 300, 0] }), buildProp("rowboat", { at: [0, -100, 0] }), buildProp("chest", { at: [0, -900, 0] })]) expect(floatOnWater(space, node)).toBe(node);
    const boat = buildProp("rowboat");
    expect(floatOnWater(buildWorldSpace([floor]), boat)).toBe(boat);
  });

  it("човен не міняє глибини води під собою", () => {
    const at: Vec3Mm = [0, -100, 0];
    const listDeep = (nodes: WorldNode[]) => buildWorldSpace(nodes).listSurfaces(0, 0).filter(({ isDeep }) => isDeep);
    expect(listDeep(buildRiver(3000))).toHaveLength(1);
    expect(listDeep([...buildRiver(3000), buildProp("rowboat", { at })])).toEqual(listDeep(buildRiver(3000)));
  });
});
