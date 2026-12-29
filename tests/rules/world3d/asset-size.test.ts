import { describe, expect, it } from "vitest";
import { findActorBody } from "@/rules/world3d/actor-body";
import { listDependents } from "@/rules/world3d/edit/dependents";
import { findNodeBox } from "@/rules/world3d/edit/node-box";
import { scaleNodes } from "@/rules/world3d/edit/transform";
import { EMPTY_RUNTIME, type AssetNode, type WorldNode } from "@/rules/world3d/nodes";
import { parseWorldNode } from "@/rules/world3d/parse";
import { findWorldPath } from "@/rules/world3d/path";
import { buildNodeSolids, findAssetSize, findNodeSize } from "@/rules/world3d/solids";
import { buildWorldSpace } from "@/rules/world3d/space";
import { placeLocal } from "@/rules/world3d/units";
import { buildCrate, buildDocument, buildTestSlab } from "./edit/helpers";

const HERO = findActorBody("MEDIUM");
const HERO_RADIUS = 762;
const floor = buildTestSlab("floor", { size: [20_000, 240, 20_000] });
const buildModel = (scale: number, patch: Partial<AssetNode> = {}): AssetNode => ({ id: "own", kind: "asset", assetId: 7, version: 1, at: [1000, 0, 500], yaw: 30, size: [2000, 1500, 1000], scale, ...patch });

describe.each([[1, [2000, 1500, 1000]], [3, [6000, 4500, 3000]], [0.5, [1000, 750, 500]]] as const)("власна модель, масштаб %s", (scale, size) => {
  const model = buildModel(scale);
  const [halfX, tall, halfZ] = [size[0] / 2, size[1], size[2] / 2];

  it("рамка, перешкода й розмір — одне й те саме", () => {
    const [solid, ...rest] = buildNodeSolids(model, EMPTY_RUNTIME);
    expect(rest).toEqual([]);
    expect(findNodeBox(model)).toEqual({ center: [1000, tall / 2, 500], size: [...size], yaw: 30 });
    expect(solid).toMatchObject({ at: [1000, 0, 500], yaw: 30, halfX, halfZ, bottomBack: 0, bottomFront: 0, topBack: tall, topFront: tall });
    expect([findAssetSize(model), findNodeSize(model)]).toEqual([[...size], [...size]]);
  });

  it("герой упирається в намальований край, а за крок від нього стоїть вільно", () => {
    const space = buildWorldSpace([floor, model]);
    const isFree = (x: number, z: number) => space.isBodyClear(placeLocal(model.at, model.yaw, [x, 0, z]), HERO);
    expect([isFree(halfX - 50, 0), isFree(0, halfZ - 50)]).toEqual([false, false]);
    expect([isFree(halfX + HERO_RADIUS + 50, 0), isFree(0, halfZ + HERO_RADIUS + 50)]).toEqual([true, true]);
  });

  it("річ на її верху лишиться без опори разом із нею", () => {
    const onTop = buildCrate("on-top", placeLocal(model.at, model.yaw, [halfX - 100, tall, 0]));
    const listFallen = (thing: WorldNode) => listDependents(buildDocument([floor, model, thing]), ["own"]).standing.map(({ id }) => id);
    expect(listFallen(onTop)).toEqual(["on-top"]);
    expect(listFallen({ ...onTop, at: [onTop.at[0], tall + 1000, onTop.at[2]] })).toEqual([]);
  });

  it("крізь дозволену модель герой іде прямо, крізь звичайну — ні", () => {
    const [from, goal] = [placeLocal(model.at, model.yaw, [0, 0, -5000]), placeLocal(model.at, model.yaw, [0, 0, 5000])];
    const measure = (node: WorldNode) => { const found = findWorldPath(buildWorldSpace([floor, node]), { from, goal, body: HERO, mode: "walk" }); return found.ok ? found.path.costMm : Infinity; };
    expect(measure({ ...model, isPassable: true })).toBeLessThan(10_100);
    expect(measure(model)).toBeGreaterThan(10_100);
  });
});

it("дробовий масштаб дає цілі міліметри, а зміна масштабу росте разом із рамкою", () => {
  expect(findAssetSize(buildModel(0.333, { size: [1001, 1003, 1007] }))).toEqual([333, 334, 335]);
  const [grown] = scaleNodes([buildModel(1)], [1000, 0, 500], 3);
  expect(findNodeBox(grown).size).toEqual([6000, 4500, 3000]);
});

it("сервер приймає масштаб у тих самих межах, що й редактор", () => {
  expect([0.1, 0.2, 5, 6].map((scale) => !!parseWorldNode(buildModel(scale)))).toEqual([false, true, true, false]);
});
