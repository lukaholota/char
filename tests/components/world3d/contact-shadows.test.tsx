import { Group, Mesh, Scene, type Object3D } from "three";
import { describe, expect, it, vi } from "vitest";
import { findPaintCode, type WorldNode } from "@/rules/world3d/nodes";
import { WORLD_PROPS } from "@/rules/world3d/props";
import { buildWorldSpace } from "@/rules/world3d/space";
import { ContactShadows, findFigureStain, findPropStain } from "@/components/games/world3d/contact-shadows";

const floor: WorldNode = { id: "floor", kind: "slab", at: [0, 0, 0], yaw: 0, size: [12000, 300, 12000], material: "stone", holes: [] } as unknown as WorldNode;
const lake: WorldNode = { id: "lake", kind: "water", at: [0, 900, 0], yaw: 0, size: [12000, 900, 12000], style: "still" } as unknown as WorldNode;
const stairs: WorldNode = { id: "stairs", kind: "stairs", at: [0, 0, 0], yaw: 0, size: [2000, 2000, 3000], material: "stone", turn: "none" } as unknown as WorldNode;
const hill: WorldNode = { id: "hill", kind: "terrain", at: [-4000, 0, -4000], yaw: 0, cell: 1000, columns: 8, rows: 8, heights: Array.from({ length: 81 }, (_, index) => (index % 9) * 300), paint: findPaintCode("grass").repeat(64) } as unknown as WorldNode;
const bridge: WorldNode = { id: "bridge", kind: "bridge", at: [0, 0, 0], yaw: 0, size: [2000, 300, 6000], style: "stone", rise: 900 } as unknown as WorldNode;
const buildRoof = (material: string) => ({ id: "roof", kind: "roof", at: [0, 3000, 0], yaw: 0, size: [10000, 2000, 6000], material, shape: "gable" }) as unknown as WorldNode;
const buildProp = (model: string, at: [number, number, number] = [0, 0, 0]) => ({ id: model, kind: "prop", model, at, yaw: 30, scale: 1 }) as unknown as WorldNode;
const findPart = () => 7;
const stand = (y: number, z = 0) => ({ spot: { x: 0, y, z }, radius: 0.4 });

describe("контактні плями", () => {
  it("темніють під ногами, слабнуть у стрибку й зникають у польоті", () => {
    const space = buildWorldSpace([floor]);
    const [ground, jump, flight] = [0, 0.6, 3].map((y) => findFigureStain(stand(y), space));
    expect(ground.darkness).toBeGreaterThan(0.4);
    expect(jump.darkness).toBeGreaterThan(0);
    expect(jump.darkness).toBeLessThan(ground.darkness * 0.7);
    expect(jump.y).toBe(0);
    expect(flight.darkness).toBe(0);
  });

  it("обгортають сходи: краї килимка лежать на різній висоті", () => {
    const space = buildWorldSpace([floor, stairs]);
    const [{ y }] = space.listSurfaces(0, 0);
    const heights = findFigureStain(stand(y / 1000), space).heights.filter((rise) => rise > -1);
    expect(Math.max(...heights) - Math.min(...heights)).toBeGreaterThan(0.2);
  });

  it.each([
    ["приступки сходів", stairs, 0.19],
    ["солома даху", buildRoof("thatch"), 0.3],
    ["черепиця даху", buildRoof("slate"), 0.12],
    ["схил", hill, 0],
    ["міст", bridge, 0],
  ])("лежать на намальованій поверхні, а не під нею: %s", (_, node, expected) => {
    const space = buildWorldSpace([node]);
    const shadows = new ContactShadows({ value: null });
    const body = { spot: { x: 0, y: space.listSurfaces(0, 1000)[0].y / 1000, z: 1 }, radius: 0.4 };
    shadows.showProps([node], space, findPart);
    shadows.follow([body], space);
    const surface = findFigureStain(body, space).heights;
    const lifts = [...shadows.mesh.geometry.getAttribute("heights").array.slice(0, 16)].map((rise, index) => rise - surface[index]).filter((_lift, index) => surface[index] > -1);
    expect(lifts.length).toBeGreaterThan(3);
    lifts.forEach((lift) => expect(lift).toBeCloseTo(expected, 3));
    shadows.dispose();
  });

  it("малюються після стін і меблів, але до фігур", () => {
    const [scene, world, models, hero] = [new Scene(), new Group(), new Group(), new Group()];
    const [wall, barrel, boots] = [new Mesh(), new Mesh(), new Mesh()];
    barrel.renderOrder = 1;
    scene.add(hero.add(boots), world.add(wall, models.add(barrel)));
    const shadows = new ContactShadows({ value: null });
    shadows.placeAfter(world);
    expect(listDrawOrder(scene)).toEqual([wall, barrel, shadows.mesh, boots]);
    shadows.dispose();
  });

  it("не лягають під воду, не висять у повітрі й не мають відбитка від дрібниць", () => {
    const [dry, wet] = [buildWorldSpace([floor]), buildWorldSpace([floor, lake])];
    expect(findPropStain(buildProp("barrel"), dry, findPart)).toMatchObject({ part: 7, y: 0 });
    expect(findPropStain(buildProp("barrel"), wet, findPart)).toBeNull();
    expect(findFigureStain(stand(0), wet).darkness).toBe(0);
    expect(findPropStain(buildProp("chandelier", [0, 2600, 0]), dry, findPart)).toBeNull();
    expect(findPropStain(buildProp("plates"), dry, findPart)).toBeNull();
    expect(findPropStain(buildProp("rug"), dry, findPart)).toBeNull();
  });

  it("дерево й валун стоять на своїй плямі, а трава, кущі й ряд печерних нарощень чорної облямівки не мають", () => {
    const space = buildWorldSpace([floor]);
    for (const model of ["saltGrowth", "rockHeap", "stalagmite", "crystalCluster", "bush", "fern"]) expect(findPropStain(buildProp(model), space, findPart), model).toBeNull();
    for (const model of ["column", "pine", "boulder"]) expect(findPropStain(buildProp(model), space, findPart), model).not.toBeNull();
  });

  it("утоплена річ має пляму лише від тієї частини, що стирчить над підлогою", () => {
    const height = WORLD_PROPS.barrel.size[1];
    const space = buildWorldSpace([floor]);
    const findSunk = (sunk: number) => findPropStain(buildProp("barrel", [0, -sunk, 0]), space, findPart);
    const [whole, sunk] = [findSunk(0), findSunk(height / 2)];
    expect(sunk).toMatchObject({ y: 0, halfX: whole?.halfX });
    expect(sunk?.spread).toBeCloseTo((whole?.spread ?? 0) / 2, 5);
    expect(findSunk(height - 200)).toBeNull();
  });

  it("стіл і перекриття над річчю не вважаються її підлогою", () => {
    const [table, chair] = [buildProp("table"), buildProp("chair")];
    const loft = { ...floor, id: "loft", at: [0, 2400, 0] } as WorldNode;
    const space = buildWorldSpace([floor, table, loft]);
    const alone = buildWorldSpace([floor]);
    expect(findPropStain(chair, space, findPart)).toMatchObject({ y: 0, spread: findPropStain(chair, alone, findPart)?.spread });
    expect(findPropStain(buildProp("gearShaft"), space, findPart)?.y).toBe(0);
  });

  it("стійка фігура не перераховує підлоги щокадру, а зрушена — так", () => {
    const space = buildWorldSpace([floor]);
    const shadows = new ContactShadows({ value: null });
    shadows.showProps([floor, buildProp("barrel"), buildProp("table", [3000, 0, 0])], space, findPart);
    expect(shadows.mesh.geometry.instanceCount).toBe(2);
    shadows.follow([stand(0)], space);
    expect(shadows.mesh.geometry.instanceCount).toBe(3);
    const listSurfaces = vi.spyOn(space, "listSurfaces");
    shadows.follow([stand(0)], space);
    expect(listSurfaces).not.toHaveBeenCalled();
    shadows.follow([stand(0, 0.2)], space);
    expect(listSurfaces).toHaveBeenCalled();
    shadows.follow([], space);
    expect(shadows.mesh.geometry.instanceCount).toBe(2);
    shadows.dispose();
  });
});

/// Той самий порядок, що в списках three: спершу найближча група, потім сам меш.
function listDrawOrder(scene: Scene): Object3D[] {
  const items: { part: Object3D; order: [number, number] }[] = [];
  const visit = (part: Object3D, groupOrder: number) => {
    const order = part instanceof Group ? part.renderOrder : groupOrder;
    if (part instanceof Mesh) items.push({ part, order: [order, part.renderOrder] });
    part.children.forEach((child) => visit(child, order));
  };
  visit(scene, 0);
  return items.sort((a, b) => a.order[0] - b.order[0] || a.order[1] - b.order[1]).map(({ part }) => part);
}
