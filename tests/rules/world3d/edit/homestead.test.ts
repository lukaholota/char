import { describe, expect, it } from "vitest";
import { addStorey, isLeanTo, listGroup } from "@/rules/world3d/edit/building";
import { findActorBody } from "@/rules/world3d/actor-body";
import { applyEdits } from "@/rules/world3d/edit/document";
import { buildHomestead, dressHomestead, type Homestead, type HomesteadPlan } from "@/rules/world3d/edit/homestead";
import { findNodeBox, isPointInBox } from "@/rules/world3d/edit/node-box";
import { buildRoofOver, followRoof } from "@/rules/world3d/edit/roofs";
import { findGroundHeight } from "@/rules/world3d/edit/terrain-brush";
import { readCell } from "@/rules/world3d/edit/trim";
import { YARD_NAME } from "@/rules/world3d/edit/yard";
import { buildOpeningKey, EMPTY_RUNTIME, type PropNode, type TerrainNode, type WallNode, type WorldDocument, type WorldNode } from "@/rules/world3d/nodes";
import { findWorldPath } from "@/rules/world3d/path";
import { parseWorldNode } from "@/rules/world3d/parse";
import { buildWorldSpace } from "@/rules/world3d/space";
import { buildTerrainTiles } from "@/rules/world3d/templates/terrain";
import { placeLocal } from "@/rules/world3d/units";
import { buildCrate, buildDocument, buildTestWall, createIds } from "./helpers";

const buildLand = (findHeight: (x: number, z: number) => number = () => 0) =>
  buildTerrainTiles({ corner: [-32_000, 0, -32_000], tiles: [4, 4], side: 16, cell: 1000, findHeight, findPaint: (_, z) => (z >= 14_000 && z < 18_000 ? "earth" : "grass") });
const plan = (seed: number, patch: Partial<HomesteadPlan> = {}): HomesteadPlan => ({ seed, at: [0, 0, 0], yaw: 0, group: "Хата", ...patch });
const isWall = (node: WorldNode): node is WallNode => node.kind === "wall";

function raise(seed: number, extra: WorldNode[] = [], land = buildLand(), patch: Partial<HomesteadPlan> = {}): { home: Homestead; world: WorldDocument; before: WorldDocument } {
  const before = buildDocument([...land, ...extra]);
  const makeId = createIds();
  const home = buildHomestead(before, plan(seed, patch), makeId);
  if ("short" in home) throw new Error(home.short);
  return { home, before, world: applyEdits(applyEdits(before, home.edits), { put: dressHomestead(before, home, makeId) }) };
}
const refuse = (nodes: WorldNode[], patch: Partial<HomesteadPlan> = {}) => { const home = buildHomestead(buildDocument(nodes), plan(1, patch), createIds()); return "short" in home ? home.short : null; };
const listLand = ({ nodes }: WorldDocument) => nodes.filter((node): node is TerrainNode => node.kind === "terrain");
const findBase = ({ nodes }: WorldDocument) => Math.min(...nodes.filter(isWall).map(({ at }) => at[1]));

const SEEDS = [0, 1, 2, 3, 4, 5, 6, 7, 8];

describe("хата з двором", () => {
  it.each(SEEDS)("seed %i: двері, вікна, дах, цоколь, ліхтар і двір одного дому — і все зберігається", (seed) => {
    const { world } = raise(seed);
    const own = listGroup(world.nodes, "Хата");
    const openings = own.filter(isWall).flatMap((wall) => wall.openings.map(({ kind }) => kind));
    expect(openings.filter((kind) => kind === "door")).toHaveLength(1);
    expect(openings.filter((kind) => kind === "window").length).toBeGreaterThanOrEqual(3);
    expect(own.filter(({ name }) => name === "Сходинка").length).toBeGreaterThan(0);
    for (const name of ["Цоколь", YARD_NAME]) expect(own.filter((node) => node.name === name).length).toBeGreaterThan(3);
    expect(own.some(({ kind }) => kind === "roof")).toBe(true);
    expect(own.some((node) => node.kind === "light" && node.style === "lantern")).toBe(true);
    expect(world.nodes.map(parseWorldNode)).toEqual(world.nodes);
  });

  it("три сусідні хати мають різний план, висоту цоколя й матеріали, а те саме зерно — ту саму хату", () => {
    const homes = [0, 1, 2].map((seed) => raise(seed).world);
    expect(homes.map(({ nodes }) => nodes.filter(isWall).length)).toEqual([4, 4, 6]);
    expect(homes.map(findBase)).toEqual([300, 450, 150]);
    expect(homes.map(({ nodes }) => nodes.some(isLeanTo))).toEqual([false, true, false]);
    const looks = homes.map(({ nodes }) => { const [wall, roof] = [nodes.find(isWall), nodes.find((node) => node.kind === "roof" && !isLeanTo(node))]; return `${wall?.material} ${roof?.kind === "roof" && roof.material}`; });
    expect(new Set(looks).size).toBe(3);
    const longest = [0, 3, 6].map((seed) => Math.max(...raise(seed).world.nodes.filter(isWall).map(({ size }) => size[0])));
    expect(new Set(longest).size).toBeGreaterThan(1);
    expect(raise(1).world).toEqual(homes[1]);
  });

  it.each([1, 2])("seed %i: від порога до вулиці веде витоптана земля, а сходинки її не перекривають", (seed) => {
    const { world } = raise(seed);
    const [door] = world.nodes.filter(isWall).flatMap((wall) => wall.openings.filter(({ kind }) => kind === "door").map(({ at }) => placeLocal(wall.at, wall.yaw, [at, 0, 0])));
    const rows = Array.from({ length: Math.floor((14_000 - door[2]) / 1000) - 1 }, (_, index) => door[2] + 1500 + index * 1000);
    expect(rows.filter((z) => ![-3, -2, -1, 0, 1, 2, 3].some((step) => readCell(listLand(world), door[0] + step * 1000, z)?.paint === "earth"))).toEqual([]);
    expect(world.nodes.filter((node) => node.kind === "prop" && node.model === "wicketGate")).toHaveLength(1);
  });

  /// Три плани чергуються зерном: у кожного рядка свої двадцять.
  it.each([["коротка", 0], ["довга з навісом", 1], ["кутова", 2]] as const)("%s хата, двадцять зерен: Medium виходить із дверей на вулицю лише хвірткою на стежці", (_, first) => {
    for (let seed = first; seed < 60; seed += 3) {
      const { world } = raise(seed);
      const [door] = world.nodes.filter(isWall).flatMap((wall) => wall.openings.filter(({ kind }) => kind === "door").map((opening) => ({ wall, opening })));
      const [x, , z] = placeLocal(door.wall.at, door.wall.yaw, [door.opening.at, 0, 0]);
      const gates = world.nodes.filter((node): node is PropNode => node.kind === "prop" && node.model === "wicketGate");
      const canGo = (nodes: readonly WorldNode[]) => findWorldPath(buildWorldSpace(nodes, { ...EMPTY_RUNTIME, openings: { [buildOpeningKey(door.wall.id, door.opening.id)]: "open" } }), { from: [x, door.wall.at[1] + 60, z - 1200], goal: [gates[0].at[0], 0, 16_000], body: findActorBody("MEDIUM"), mode: "walk" }).ok;
      const isOnTrail = [-600, 0, 600].some((step) => readCell(listLand(world), gates[0].at[0] + step, gates[0].at[2])?.isTrodden);
      expect({ seed, gates: gates.length, isOnTrail, open: canGo(world.nodes), shut: canGo(world.nodes.map((node) => (node === gates[0] ? { ...gates[0], model: "fence" } : node))) }).toEqual({ seed, gates: 1, isOnTrail: true, open: true, shut: false });
    }
  });

  it("на схилі земля під хатою стає рівною, а решта й чужі речі — на своїх місцях", () => {
    const far = buildCrate("far", [25_000, 2500, -20_000]);
    const { world, home } = raise(4, [far], buildLand((x) => x * 0.1), { at: [2000, 0, 0], yaw: 30 });
    for (const [x, z] of home.outline) expect(findGroundHeight(listLand(world), x, z)).toBeCloseTo(200, -1);
    expect(findBase(world)).toBe(650);
    expect(world.nodes).toContainEqual(far);
    expect(findGroundHeight(listLand(world), 25_000, -20_000)).toBeCloseTo(2500, 0);
  });

  it("дерева на своєму місці хата прибирає, замкнене й чуже не чіпає", () => {
    const buildTree = (id: string, x: number, isLocked = false): WorldNode => ({ id, kind: "prop", model: "oak", at: [x, 0, 0], yaw: 0, scale: 1, ...(isLocked && { isLocked }) });
    const { world } = raise(0, [buildTree("near", 1000), buildTree("far", 20_000)]);
    expect(world.nodes.map(({ id }) => id)).toContain("far");
    expect(world.nodes.map(({ id }) => id)).not.toContain("near");
    expect(refuse([...buildLand(), buildTree("kept", 1000, true)])).toBe("Місце зайняте");
  });

  it("чужа стіна, вода, край карти й круча — відмова з порадою, а стіна поодаль не заважає", () => {
    const land = buildLand();
    expect(refuse([...land, buildTestWall("w", { at: [3000, 0, 0] })])).toBe("Місце зайняте");
    expect(refuse([...land, { id: "pond", kind: "water", at: [0, 0, 0], yaw: 0, size: [3000, 1500, 3000], style: "still" }])).toBe("Місце зайняте");
    expect(refuse([...land, buildTestWall("w", { at: [0, 0, -12_000] })])).toBeNull();
    expect(refuse(land, { at: [31_000, 0, 0] })).toBe("Немає землі під хату");
    expect(refuse([])).toBe("Немає землі під хату");
    expect(refuse(buildLand((x) => x))).toBe("Закрутий схил");
  });

  it("навіс лишається, коли майстер додає поверх і міняє дах", () => {
    const { world } = raise(1);
    const shed = world.nodes.find(isLeanTo);
    const makeId = createIds();
    const listIds = ({ nodes }: WorldDocument) => nodes.map(({ id }) => id);
    const raised = applyEdits(world, addStorey(world, "Хата", "planks", (kind) => `new-${makeId(kind)}`) ?? {});
    expect(raised.nodes.filter(isWall)).toHaveLength(8);
    const roofed = applyEdits(raised, buildRoofOver(raised.nodes, "Хата", { shape: "hip", material: "slate", rise: 2500, overhang: 500 }, (kind) => `roof-${makeId(kind)}`) ?? {});
    expect(roofed.nodes).toContainEqual(shed);
    expect(roofed.nodes.filter((node) => node.kind === "roof" && !isLeanTo(node)).map((node) => node.kind === "roof" && node.material)).toEqual(["slate"]);
    if (shed?.kind !== "roof") throw new Error("навісу немає");
    const moved = followRoof(world.nodes, { put: [{ ...shed, material: "thatch" }] }, makeId);
    if (typeof moved === "string") throw new Error(moved);
    expect(listIds(applyEdits(world, moved))).toEqual(listIds(world));
  });

  it("цоколь ховає лише стіни: під підлогою лишається місце для погреба", () => {
    const { world, home } = raise(2);
    const [x, , z] = home.at;
    const footings = world.nodes.filter(({ name }) => name === "Цоколь").map(findNodeBox);
    expect(footings.some((box) => isPointInBox(box, x, z - 1500))).toBe(false);
    for (const wall of world.nodes.filter(isWall)) expect(footings.some((box) => isPointInBox(box, wall.at[0], wall.at[2]))).toBe(true);
  });
});
