import { describe, expect, it } from "vitest";
import { dropToSurface, listPassedRoofs } from "@/rules/world3d/edit/dependents";
import { applyEdits } from "@/rules/world3d/edit/document";
import { buildHomestead, dressHomestead } from "@/rules/world3d/edit/homestead";
import { EMPTY_RUNTIME, type PropNode, type RoofNode, type WorldNode } from "@/rules/world3d/nodes";
import { buildWorldSpace } from "@/rules/world3d/space";
import { buildWorldFromTemplate } from "@/rules/world3d/templates";
import { LIBRARY_ASSEMBLIES } from "@/rules/world3d/templates/library";
import { WORLD_TEMPLATES } from "@/rules/world3d/template-names";
import { buildTerrainTiles } from "@/rules/world3d/templates/terrain";
import type { Vec3Mm } from "@/rules/world3d/units";
import { buildCrate, buildDocument, buildTestSlab, createIds } from "./helpers";

const [SUNK_MM, LIFTED_MM] = [50, 300];
const SEEDS = Array.from({ length: 20 }, (_, seed) => seed);
const roof: RoofNode = { id: "roof", kind: "roof", at: [0, 3000, 0], yaw: 0, size: [6000, 2000, 5000], material: "thatch", shape: "gable" };
const buildChimney = (at: Vec3Mm): PropNode => ({ id: "chimney", kind: "prop", model: "village-chimney", at, yaw: 0, scale: 1 });

/// Гак під звисом висить на стіні нижче схилу, тож опора — лише те, що під самою річчю.
function listOnRoofs(nodes: readonly WorldNode[]): string[] {
  const roofs = new Set(nodes.flatMap(({ kind, id }) => (kind === "roof" ? [id] : [])));
  const space = buildWorldSpace(nodes, EMPTY_RUNTIME);
  return nodes.filter((node) => listPassedRoofs(nodes, [node]).length).flatMap(({ id, kind, at: [x, y, z] }) => {
    const [under] = kind === "prop" ? space.listSurfaces(x, z).filter((surface) => surface.y - y <= SUNK_MM && y - surface.y <= LIFTED_MM).sort((a, b) => Math.abs(a.y - y) - Math.abs(b.y - y)) : [];
    return under && roofs.has(under.supportId) ? [id] : [];
  });
}

function raiseHomestead(seed: number): WorldNode[] {
  const land = buildDocument(buildTerrainTiles({ corner: [-32_000, 0, -32_000], tiles: [4, 4], side: 16, cell: 1000, findHeight: () => 0, findPaint: () => "grass" }));
  const makeId = createIds();
  const home = buildHomestead(land, { seed, at: [0, 0, 0], yaw: 0, group: "Хата" }, makeId);
  if ("short" in home) throw new Error(home.short);
  return applyEdits(applyEdits(land, home.edits), { put: dressHomestead(land, home, makeId) }).nodes;
}

describe("на схилі даху речей немає", () => {
  it("ящик на схилі знаходимо, димар там на місці", () => {
    expect(listOnRoofs([roof, buildCrate("lost", [0, 5000, 0]), buildCrate("kept", [0, 0, 0]), buildChimney([1000, 4800, 0])])).toEqual(["lost"]);
  });
  it.each(WORLD_TEMPLATES)("шаблон «%s»", (template) => expect(listOnRoofs(buildWorldFromTemplate(template).nodes)).toEqual([]));
  it.each(LIBRARY_ASSEMBLIES.map(({ name, build }) => [name, build] as const))("заготовка «%s»", (_, build) => expect(listOnRoofs(build())).toEqual([]));
  it("хата з двором, двадцять зерен", () => expect(SEEDS.flatMap((seed) => listOnRoofs(raiseHomestead(seed)).map((id) => `${seed}: ${id}`))).toEqual([]));
});

describe("«На поверхню» зі схилу даху", () => {
  const drop = (thing: WorldNode, others: WorldNode[]) => dropToSurface(buildDocument([...others, thing]), [thing]).map(({ at }) => at[1]);
  it("ящик опускається на підлогу під дахом, димар лишається на схилі", () => {
    const floor = buildTestSlab("floor", { at: [0, 400, 0] });
    expect(drop(buildCrate("lost", [0, 5000, 0]), [roof, floor])).toEqual([400]);
    expect(drop(buildChimney([0, 5600, 0]), [roof, floor])[0]).toBeGreaterThan(4500);
  });
  it("під дахом немає нічого — річ лишається, де була", () => expect(drop(buildCrate("lost", [0, 5000, 0]), [roof])).toEqual([]));
});
