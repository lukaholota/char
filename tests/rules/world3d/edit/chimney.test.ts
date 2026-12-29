import { describe, expect, it } from "vitest";
import { addStorey, buildRoom, ROOF_END } from "@/rules/world3d/edit/building";
import { listBareChimneys, listChimneyRoofs, listOwnChimneys, raiseChimneys } from "@/rules/world3d/edit/chimney";
import { applyEdits } from "@/rules/world3d/edit/document";
import { buildRoofOver, type RoofPlan } from "@/rules/world3d/edit/roofs";
import { turnNodes } from "@/rules/world3d/edit/transform";
import { EMPTY_RUNTIME, type PropNode, type RoofNode, type WorldDocument, type WorldNode } from "@/rules/world3d/nodes";
import type { PropModel } from "@/rules/world3d/props";
import { buildWorldSpace } from "@/rules/world3d/space";
import { WORLD_TEMPLATES } from "@/rules/world3d/template-names";
import { buildWorldFromTemplate } from "@/rules/world3d/templates";
import { LIBRARY_ASSEMBLIES } from "@/rules/world3d/templates/library";
import { findFlatDistanceMm, type Vec3Mm } from "@/rules/world3d/units";
import { buildDocument, createIds } from "./helpers";

const PLAN: RoofPlan = { shape: "gable", material: "shingle", rise: 2700, overhang: 600 };
const buildThing = (id: string, model: PropModel, at: Vec3Mm): PropNode => ({ id, kind: "prop", model, at, yaw: 0, scale: 1 });
const HEARTH = buildThing("hearth", "hearth", [2000, 60, 1000]);
const buildRoof = (patch: Partial<RoofNode> = {}): RoofNode => ({ id: "roof", kind: "roof", at: [0, 3000, 0], yaw: 90, size: [8000, 2000, 6000], material: "thatch", shape: "gable", ...patch });
const isChimney = (node: WorldNode): node is PropNode => node.kind === "prop" && node.model === "village-chimney";
const listChimneys = (nodes: readonly WorldNode[]) => nodes.filter(isChimney);
const raiseOver = (nodes: readonly WorldNode[]) => raiseChimneys(nodes, nodes, listChimneyRoofs(nodes), createIds());

const ids = createIds();
const makeId = (kind: string) => `made-${ids(kind)}`;
const buildHouse = (...things: WorldNode[]) =>
  applyEdits(buildDocument(things), buildRoom(buildDocument(things), { outline: [[-5000, -4000], [5000, -4000], [5000, 4000], [-5000, 4000]], y: 0, walls: { height: 3200, thickness: 300, material: "fieldstone" }, floor: null, name: "Дім", group: "Дім" }, makeId));
const cover = (world: WorldDocument, patch: Partial<RoofPlan> = {}) => applyEdits(world, buildRoofOver(world.nodes, "Дім", { ...PLAN, ...patch }, makeId)!);
/// Просвіт між низом димаря й дахом просто під його серединою: більше нуля — димар висить.
const findAir = ({ nodes }: WorldDocument) => listChimneys(nodes).map(({ at }) => at[1] - Math.max(...buildWorldSpace(nodes.filter(({ kind }) => kind === "roof"), EMPTY_RUNTIME).listAllSurfaces(at[0], at[2]).map(({ y }) => y)));

describe("димар над вогнищем", () => {
  it("стає над вогнищем і горном, повернутий за дахом, у групі дому", () => {
    const made = raiseOver([buildRoof({ group: "Дім", level: "attic" }), HEARTH, buildThing("forge", "forge", [-2000, 60, -2000])]);
    expect(made.map(({ at, yaw, group, level }) => [at[0], at[2], yaw, group, level])).toEqual([[2000, 1000, 90, "Дім", "attic"], [-2000, -2000, 90, "Дім", "attic"]]);
    expect(made.every(({ at }) => at[1] > 3000)).toBe(true);
    expect(raiseOver([buildRoof(), HEARTH])[0]).not.toHaveProperty("group");
  });

  it("не стає без даху, на склепінні, на нижчому навісі, над багаттям і біля наявного димаря", () => {
    for (const nodes of [
      [HEARTH], [buildRoof()], [buildRoof(), buildThing("fire", "campfire", [0, 0, 0])], [buildRoof({ shape: "vault" }), HEARTH],
      [buildRoof({ at: [0, -4000, 0] }), HEARTH], [buildRoof({ at: [20_000, 3000, 0] }), HEARTH], [buildRoof(), HEARTH, buildThing("own", "village-chimney", [3000, 0, 1000])],
    ]) expect(raiseOver(nodes)).toEqual([]);
  });

  it("мурований стовп, вищий за дах, — теж комин, а нижчий — ні", () => {
    const buildStack = (height: number): WorldNode => ({ id: "stack", kind: "block", at: [2000, 0, 2200], yaw: 0, size: [800, height, 800], material: "fieldstone", shape: "box" });
    expect(raiseOver([buildRoof(), HEARTH, buildStack(8000)])).toEqual([]);
    expect(raiseOver([buildRoof(), HEARTH, buildStack(2000)])).toHaveLength(1);
    expect(raiseOver([buildRoof(), HEARTH, { ...buildStack(8000), name: ROOF_END }])).toHaveLength(1);
  });

  it("два вогнища спина до спини мають один димар", () => {
    expect(raiseOver([buildRoof(), HEARTH, { ...HEARTH, id: "back", at: [2000, 60, 100] }])).toHaveLength(1);
  });
});

describe("димар і дах дому", () => {
  it("перший дах над вогнищем несе димар, дім без вогнища — ні", () => {
    const world = cover(buildHouse(HEARTH));
    expect(listChimneys(world.nodes)).toHaveLength(1);
    expect(findAir(world)[0]).toBeLessThan(0);
    expect(listChimneys(cover(buildHouse()).nodes)).toEqual([]);
  });

  it("правка даху не додає другого димаря й не повертає прибраного", () => {
    const world = cover(buildHouse(HEARTH));
    expect(listChimneys(cover(world, { material: "slate" }).nodes)).toHaveLength(1);
    const bare = { ...world, nodes: world.nodes.filter((node) => !isChimney(node)) };
    expect(listChimneys(cover(bare, { rise: 3500 }).nodes)).toEqual([]);
  });

  it("без даху димар редактора зайвий, поки його не тримає інший дах; майстрового й замкненого не чіпає", () => {
    const world = cover(buildHouse(HEARTH));
    const roofs = world.nodes.flatMap(({ kind, id }) => (kind === "roof" ? [id] : []));
    const [chimney] = listChimneys(world.nodes);
    const change = (patch: Partial<PropNode>) => world.nodes.map((node) => (node.id === chimney.id ? { ...chimney, ...patch } : node));
    expect(listBareChimneys(world.nodes, roofs)).toEqual([chimney]);
    expect(listBareChimneys(world.nodes, ["hearth"])).toEqual([]);
    expect(listBareChimneys([...world.nodes, buildRoof({ id: "far", at: [40_000, 3000, 0] })], ["far"])).toEqual([]);
    for (const patch of [{ isLocked: true as const }, { at: [chimney.at[0] + 100, chimney.at[1], chimney.at[2]] as Vec3Mm }, { at: [chimney.at[0], chimney.at[1] + 40, chimney.at[2]] as Vec3Mm }]) expect(listBareChimneys(change(patch), roofs)).toEqual([]);
    const turned = turnNodes(world.nodes, [300, 0, 700], 37);
    expect(listBareChimneys(turned, roofs)).toHaveLength(1);
  });

  it("дім із двох крил: димар зникає лише зі своїм дахом", () => {
    const wings = [buildRoof({ id: "west" }), buildRoof({ id: "east", at: [6000, 3000, 0] }), HEARTH];
    const nodes = [...wings, ...raiseOver(wings)];
    expect([["west"], ["east"], ["west", "hearth"]].map((ids) => listBareChimneys(nodes, ids).length)).toEqual([1, 0, 1]);
  });

  it("під склепінням димар редактора зникає", () => {
    const world = cover(buildHouse(HEARTH));
    expect(listChimneys(cover(world, { shape: "vault", material: "fieldstone" }).nodes)).toEqual([]);
  });

  it("крутіший дах піднімає димар із собою, а замкнений димар і той, що стоїть деінде, лишаються", () => {
    const world = cover(buildHouse(HEARTH));
    const steep = cover(world, { rise: 4500 });
    expect(listChimneys(steep.nodes)[0].at[1]).toBeGreaterThan(listChimneys(world.nodes)[0].at[1] + 500);
    expect(findAir(steep)).toEqual([expect.closeTo(findAir(world)[0], -3)]);
    const kept = { ...world, nodes: [...world.nodes.map((node) => (isChimney(node) ? { ...node, isLocked: true as const } : node)), buildThing("yard", "village-chimney", [0, 0, 0])] };
    expect(listChimneys(cover(kept, { rise: 4500 }).nodes)).toEqual(listChimneys(kept.nodes));
  });

  it("новий поверх піднімає димар разом із дахом", () => {
    const world = cover(buildHouse(HEARTH));
    const taller = applyEdits(world, addStorey(world, "Дім", "planks", makeId)!);
    expect(listChimneys(taller.nodes)[0].at[1]).toBe(listChimneys(world.nodes)[0].at[1] + 3200);
    expect(findAir(taller)).toEqual(findAir(world));
  });
});

describe("заготовки", () => {
  const worlds: [string, readonly WorldNode[]][] = [...WORLD_TEMPLATES.map((id) => [id, buildWorldFromTemplate(id).nodes] as [string, WorldNode[]]), ...LIBRARY_ASSEMBLIES.map(({ name, build }) => [name, build()] as [string, WorldNode[]])];
  it.each(worlds)("%s: над кожним вогнищем під дахом рівно один димар, і він не висить", (_, nodes) => {
    expect(raiseOver(nodes)).toEqual([]);
    const fires = nodes.filter((node): node is PropNode => node.kind === "prop" && (node.model === "hearth" || node.model === "forge"));
    const covered = fires.filter((fire) => raiseOver([...nodes.filter((node) => !isChimney(node) && !fires.includes(node as PropNode)), fire]).length);
    expect(covered.map(({ at }) => listChimneys(nodes).filter((chimney) => findFlatDistanceMm(chimney.at, at) < 1600).length)).toEqual(covered.map(() => 1));
  });

  it.each(worlds)("%s: димар лежить на даху або на камʼяному стовпі", (_, nodes) => {
    const seated = new Set(listOwnChimneys(nodes, listChimneyRoofs(nodes)).map(({ id }) => id));
    const isOnStack = ([x, y, z]: Vec3Mm) => nodes.some(({ kind, at, size }: WorldNode & { size?: Vec3Mm }) => kind === "block" && size && Math.abs(at[0] - x) < size[0] / 2 && Math.abs(at[2] - z) < size[2] / 2 && at[1] < y && at[1] + size[1] >= y);
    expect(listChimneys(nodes).filter(({ id, at }) => !seated.has(id) && !isOnStack(at)).map(({ at }) => at)).toEqual([]);
  });
});
