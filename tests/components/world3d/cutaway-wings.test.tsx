// @vitest-environment jsdom
import { Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { applyEdits } from "@/rules/world3d/edit/document";
import { buildRoom } from "@/rules/world3d/edit/building";
import { buildRoofOver } from "@/rules/world3d/edit/roofs";
import type { FlatPoint } from "@/rules/world3d/edit/outline";
import { DEFAULT_WORLD_SETTINGS, EMPTY_RUNTIME, type WorldDocument, type WorldNode, type ZoneNode } from "@/rules/world3d/nodes";
import { buildWorldSpace } from "@/rules/world3d/space";
import { placeLocal, rotateFlat, type Vec3Mm } from "@/rules/world3d/units";
import { Cutaway } from "@/components/games/world3d/cutaway";
import { PartStates } from "@/components/games/world3d/part-states";

const QUARTERS = [0, 90, 180, 270];
const GROUP = "Хата";
const PLAN: FlatPoint[] = [[-6000, -5500], [6000, -5500], [6000, 5500], [1000, 5500], [1000, 500], [-6000, 500]];
/// Прямокутники крил: довге позаду й коротке спереду праворуч.
const WINGS = [{ at: [0, 0, -2500], size: [12_000, 6000] }, { at: [3500, 0, 3000], size: [5000, 5000] }] satisfies { at: Vec3Mm; size: [number, number] }[];
const IN_WINGS: [string, Vec3Mm][] = [["довгому", [-4000, 0, -2500]], ["короткому", [3500, 0, 3500]]];

/// Г-подібна хата під стріхою. hasWings: по зоні на крило; інакше — одна на всю рамку, як у збережених світах.
function buildHome(yaw: number, { hasWings = true, shift = [0, 0, 0] as Vec3Mm, prefix = "" } = {}): WorldNode[] {
  let count = 0;
  const makeId = (kind: string) => `${prefix}${kind}-${++count}`;
  const outline = PLAN.map(([x, z]): FlatPoint => {
    const turned = rotateFlat(x, z, yaw);
    return [Math.round(turned.x) + shift[0], Math.round(turned.z) + shift[2]];
  });
  const empty: WorldDocument = { settings: DEFAULT_WORLD_SETTINGS, nodes: [] };
  const room = applyEdits(empty, buildRoom(empty, { outline, y: 0, walls: { height: 2700, thickness: 300, material: "plaster" }, floor: "planks", name: GROUP, group: GROUP }, makeId));
  const { nodes } = applyEdits(room, buildRoofOver(room.nodes, GROUP, { shape: "gable", material: "thatch", rise: 2700, overhang: 600 }, makeId)!);
  const zone = nodes.find((node): node is ZoneNode => node.kind === "zone" && node.use === "interior")!;
  const wings = WINGS.map(({ at, size: [w, d] }, index): ZoneNode => {
    const [x, , z] = placeLocal(shift, yaw, at);
    return { ...zone, id: `${prefix}wing-${index}`, at: [x, -300, z], yaw, size: [w, 5400, d] };
  });
  const whole: ZoneNode = { ...zone, id: `${prefix}whole`, at: [shift[0], -300, shift[2]], yaw, size: [12_000, 5400, 11_000] };
  return [...nodes.filter((node) => node.kind !== "zone"), ...(hasWings ? wings : [whole])];
}

const listRoofs = (nodes: readonly WorldNode[]) => nodes.filter((node) => node.kind === "roof").map(({ id }) => id);

/// Герой стоїть у точці, камера — позаду нього під кутом 45 градусів; повертає дахи, що лишились видимими.
function listShownRoofs(nodes: WorldNode[], at: Vec3Mm, yaw: number): string[] {
  const cutaway = new Cutaway(new PartStates());
  cutaway.show(nodes, () => 0);
  const back = rotateFlat(0, 10_600, yaw);
  const camera = new Vector3(at[0] + back.x, at[1] + 10_600, at[2] + back.z).divideScalar(1000);
  const space = buildWorldSpace(nodes, EMPTY_RUNTIME);
  for (let time = 0; time < 1.5; time += 1 / 30) cutaway.update({ at, camera, distance: 15 }, space, 1 / 30);
  return listRoofs(nodes).filter((id) => cutaway.findTopLimit(id) > -Infinity);
}

describe.each(QUARTERS)("розріз Г-подібної хати, поворот %i", (yaw) => {
  it.each(IN_WINGS)("герой у %s крилі відкриває дах усієї хати з будь-якого боку", (_, spot) => {
    const home = buildHome(yaw);
    expect(listRoofs(home).length).toBeGreaterThan(1);
    for (const side of QUARTERS) expect(listShownRoofs(home, placeLocal([0, 0, 0], yaw, spot), side), `камера ${side}`).toEqual([]);
  });

  it.each(IN_WINGS)("збережена хата з однією зоною відкривається, як і раніше: герой у %s крилі", (_, spot) => {
    const home = buildHome(yaw, { hasWings: false });
    for (const side of QUARTERS) expect(listShownRoofs(home, placeLocal([0, 0, 0], yaw, spot), side), `камера ${side}`).toEqual([]);
  });

  it("два окремі будинки в одній групі разом не відкриваються", () => {
    const home = buildHome(yaw);
    const neighbour = buildHome(yaw, { shift: [40_000, 0, 0], prefix: "next-" });
    expect(listShownRoofs([...home, ...neighbour], placeLocal([0, 0, 0], yaw, IN_WINGS[0][1]), 0)).toEqual(listRoofs(neighbour));
  });
});
