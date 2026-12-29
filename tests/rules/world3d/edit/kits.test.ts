import { expect, it } from "vitest";
import { addStorey, buildCellar, buildRoom } from "@/rules/world3d/edit/building";
import { applyEdits, type NodeEdits } from "@/rules/world3d/edit/document";
import { dressBuilding } from "@/rules/world3d/edit/kits";
import { buildRoofOver } from "@/rules/world3d/edit/roofs";
import type { WorldDocument, WorldNode } from "@/rules/world3d/nodes";
import { buildDocument, buildTestWall, createIds } from "./helpers";

const makeId = createIds();
const HOME = "Дім";
const OUTLINE = [[-4572, -3810], [4572, -3810], [4572, 3810], [-4572, 3810]] as const;
const build = (world: WorldDocument, edits: NodeEdits | null) => applyEdits(world, edits ?? {});

function buildHouse(): WorldDocument {
  const room = { outline: OUTLINE, y: 60, floor: "planks", name: HOME, group: HOME, walls: { height: 2743, thickness: 305, material: "fieldstone", trim: "timber" } } as const;
  let world = buildDocument([buildTestWall("neighbour", { at: [20_000, 0, 0], group: "Сусіди" })]);
  world = build(world, buildRoom(world, room, makeId));
  world = build(world, addStorey(world, HOME, "planks", makeId));
  world = build(world, buildRoofOver(world.nodes, HOME, { shape: "vault", material: "ashlar", rise: 2000, overhang: 300 }, makeId));
  world = build(world, buildCellar(world, HOME, { depth: 2743, walls: "brick", floor: "cobble" }, makeId));
  return build(world, { put: [
    { id: "steps", kind: "stairs", at: [0, 60, 0], yaw: 0, size: [1000, 2743, 3000], material: "timber", turn: "none", group: HOME },
    buildTestWall("rail", { at: [0, 2900, 0], material: "timber", top: "rail", group: HOME }),
    buildTestWall("locked", { at: [0, 60, 0], material: "brick", group: HOME, isLocked: true }),
  ] });
}
const listMaterials = (nodes: readonly WorldNode[], kind: WorldNode["kind"]) => nodes.flatMap((node) => (node.kind === kind && "material" in node ? [`${Math.sign(node.at[1])} ${node.material}`] : [])).sort();
const strip = (node: WorldNode) => ({ ...node, material: null, trim: null, shape: null });

it("новий набір міняє стіни, підлоги, сходи й дах, а розмірів, погреба, поруччя, замкненого й сусідів не чіпає", () => {
  const { nodes } = buildHouse();
  const dressed = dressBuilding(nodes, HOME, "stone");
  expect(new Set(listMaterials(dressed, "wall"))).toEqual(new Set(["1 ashlar"]));
  expect(listMaterials(dressed, "wall")).toHaveLength(8);
  expect(listMaterials(dressed, "slab")).toEqual(["1 planks", "1 slate"]);
  expect(listMaterials(dressed, "stairs")).toEqual(["1 ashlar"]);
  expect(listMaterials(dressed, "roof")).toEqual(["1 slate"]);
  for (const node of dressed) expect(strip(node)).toEqual(strip(nodes.find(({ id }) => id === node.id) ?? node));
  const touched = new Set(dressed.map(({ id }) => id));
  for (const node of nodes) if (["neighbour", "rail", "locked"].includes(node.id) || ("material" in node && node.material === "brick")) expect(touched.has(node.id)).toBe(false);
});

it("деревʼяна покрівля не тримає склепіння: дах стає чотирисхилим, камʼяна форму лишає", () => {
  const { nodes } = buildHouse();
  const findShape = (kit: "log" | "stone") => dressBuilding(nodes, HOME, kit).flatMap((node) => (node.kind === "roof" ? [node.shape] : []));
  expect(findShape("log")).toEqual(["hip"]);
  expect(findShape("stone")).toEqual(["vault"]);
});

it("будівля без погреба й без підлоги теж переодягається", () => {
  expect(dressBuilding([buildTestWall("fence", { group: HOME })], HOME, "log")).toMatchObject([{ material: "timber", trim: "none" }]);
  expect(dressBuilding([], HOME, "log")).toEqual([]);
});
