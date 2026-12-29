import { Group, Mesh, Scene, type Object3D } from "three";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { findPaintCode, type WorldNode } from "@/rules/world3d/nodes";
import { WORLD_PROPS } from "@/rules/world3d/props";
import { buildWorldSpace } from "@/rules/world3d/space";
import { ContactShadows, findFigureStain, findPropStain } from "@/components/games/world3d/contact-shadows";
import { loadPropFeet } from "@/components/games/world3d/prop-prints";

beforeAll(loadPropFeet);

const floor: WorldNode = { id: "floor", kind: "slab", at: [0, 0, 0], yaw: 0, size: [12000, 300, 12000], material: "stone", holes: [] } as unknown as WorldNode;
const lake: WorldNode = { id: "lake", kind: "water", at: [0, 900, 0], yaw: 0, size: [12000, 900, 12000], style: "still" } as unknown as WorldNode;
const stairs: WorldNode = { id: "stairs", kind: "stairs", at: [0, 0, 0], yaw: 0, size: [2000, 2000, 3000], material: "stone", turn: "none" } as unknown as WorldNode;
const hill: WorldNode = { id: "hill", kind: "terrain", at: [-4000, 0, -4000], yaw: 0, cell: 1000, columns: 8, rows: 8, heights: Array.from({ length: 81 }, (_, index) => (index % 9) * 300), paint: findPaintCode("grass").repeat(64) } as unknown as WorldNode;
const bridge: WorldNode = { id: "bridge", kind: "bridge", at: [0, 0, 0], yaw: 0, size: [2000, 300, 6000], style: "stone", rise: 900 } as unknown as WorldNode;
const roof: WorldNode = { id: "roof", kind: "roof", at: [0, 3000, 0], yaw: 0, size: [10000, 2000, 6000], material: "thatch", shape: "gable" } as unknown as WorldNode;
const findCover = (x: number, z: number) => 0.1 + x / 10_000 + z / 20_000;
const findNoRoof = () => 0;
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
    ["приступки сходів", stairs, () => 0.19],
    ["покрівля, у кожній точці своєї товщини", roof, findCover],
    ["схил", hill, () => 0],
    ["міст", bridge, () => 0],
  ])("лежать на намальованій поверхні, а не під нею: %s", (_, node, findExpected) => {
    const space = buildWorldSpace([node]);
    const shadows = new ContactShadows({ value: null });
    const body = { spot: { x: 0, y: space.listSurfaces(0, 1000)[0].y / 1000, z: 1 }, radius: 0.4 };
    shadows.showProps([node], space, findPart);
    shadows.follow([body], space, (id, x, z) => (id === "roof" ? findCover(x, z) : 0));
    const { heights, halfX, spread } = findFigureStain(body, space);
    const drawn = shadows.mesh.geometry.getAttribute("heights").array;
    const seen = heights.flatMap((rise, index) => (rise > -1 ? [index] : []));
    expect(seen.length).toBeGreaterThan(3);
    const findSide = (step: number) => ((step / 3) * 2 - 1) * (halfX + spread) * 1000;
    seen.forEach((index) => expect(drawn[index] - heights[index]).toBeCloseTo(findExpected(findSide(index % 4), 1000 + findSide(Math.floor(index / 4))), 3));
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

  it("перекинутий стіл темнить під боком, на якому лежить, а ледь нахилений — під ніжками", () => {
    const space = buildWorldSpace([floor]);
    const [width, height, depth] = WORLD_PROPS.table.size;
    const lean = (roll: number, y = 0) => findPropStain({ ...buildProp("table", [0, y, 0]), yaw: 0, tilt: { pitch: 0, roll } } as WorldNode, space, findPart);
    const lying = lean(90, width / 2);
    expect(lying).toMatchObject({ x: -height / 2000, y: 0 });
    expect(lying?.halfX).toBeLessThan(height / 2000);
    expect(lying?.halfZ).toBeCloseTo((depth / 2000) * 0.88, 5);
    expect(lying?.print).toBeUndefined();
    expect(lean(10)?.print).toBeDefined();
  });

  it("стійка фігура не перераховує підлоги щокадру, а зрушена — так", () => {
    const space = buildWorldSpace([floor]);
    const shadows = new ContactShadows({ value: null });
    shadows.showProps([floor, buildProp("barrel"), buildProp("table", [3000, 0, 0])], space, findPart);
    expect(shadows.mesh.geometry.instanceCount).toBe(2);
    shadows.follow([stand(0)], space, findNoRoof);
    expect(shadows.mesh.geometry.instanceCount).toBe(3);
    const listSurfaces = vi.spyOn(space, "listSurfaces");
    shadows.follow([stand(0)], space, findNoRoof);
    expect(listSurfaces).not.toHaveBeenCalled();
    shadows.follow([stand(0, 0.2)], space, findNoRoof);
    expect(listSurfaces).toHaveBeenCalled();
    shadows.follow([], space, findNoRoof);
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
