import { describe, expect, it } from "vitest";
import { applyEdits } from "@/rules/world3d/edit/document";
import { seatMillWheel } from "@/rules/world3d/edit/mill-wheel";
import { findGroundHeight } from "@/rules/world3d/edit/terrain-brush";
import type { PropNode, TerrainNode, WaterNode, WorldNode } from "@/rules/world3d/nodes";
import { buildTerrainTiles } from "@/rules/world3d/templates/terrain";
import type { Vec3Mm } from "@/rules/world3d/units";
import { buildCrate, buildDocument, buildTestWall } from "./helpers";

const [SURFACE, BED] = [-1000, -2500];
/// Берег ліворуч, русло від x = 3000.
const buildBank = (side = 1) => buildTerrainTiles({ corner: [-16_000, 0, -16_000], tiles: [1, 1], side: 32, cell: 1000, findHeight: (x) => (x * side >= 3000 ? BED : 0), findPaint: () => "grass" });
const RIVER: WaterNode = { id: "river", kind: "water", at: [0, SURFACE, 0], yaw: 0, size: [32_000, 3000, 32_000], style: "river" };
const buildWheel = (at: Vec3Mm = [1000, 0, 0], patch: Partial<PropNode> = {}): PropNode => ({ id: "wheel", kind: "prop", model: "millWheel", at, yaw: 0, scale: 1, ...patch });
const readGround = (nodes: readonly WorldNode[], x: number, z = 0) => findGroundHeight(nodes.filter((node): node is TerrainNode => node.kind === "terrain"), x, z)!;
const seat = (nodes: readonly WorldNode[], wheel = buildWheel()) => {
  const seated = seatMillWheel(nodes, wheel);
  return seated && { wheel: seated.wheel, nodes: applyEdits(buildDocument([...nodes]), { put: seated.digRace() }).nodes };
};

describe("колесо млина біля річки", () => {
  it.each([1, -1])("лопаті сидять у воді, а під ними й до русла прокопано рукав (бік %s)", (side) => {
    const { wheel, nodes } = seat([...buildBank(side), RIVER], buildWheel([1000 * side, 0, 0]))!;
    expect(wheel.at).toEqual([1000 * side, SURFACE - 700, 0]);
    for (const x of [1000, 2000, 3000]) for (const z of [-2000, 0, 2000]) expect(readGround(nodes, x * side, z)).toBeLessThan(wheel.at[1]);
    expect([readGround(nodes, -4000 * side), readGround(nodes, 1000 * side, 9000)]).toEqual([0, 0]);
  });

  it("повернуте колесо шукає русло впоперек себе", () => {
    expect(seat([...buildBank(), RIVER], buildWheel([1000, 0, 0], { yaw: 90 }))).toBeNull();
    expect(seat([...buildBank(), RIVER], buildWheel([1000, 0, 0], { yaw: 180 }))!.wheel.at[1]).toBe(SURFACE - 700);
  });

  it("земля під стіною млина лишається, речі на березі сідають на нову землю", () => {
    const wall = buildTestWall("wall", { at: [-300, 0, 0], yaw: 90 });
    const { nodes } = seat([...buildBank(), RIVER, wall, buildCrate("crate", [2000, 0, 0])])!;
    expect(readGround(nodes, 0)).toBe(0);
    expect(nodes.find(({ id }) => id === "crate")!.at[1]).toBeLessThan(SURFACE);
    expect(nodes.find(({ id }) => id === "wall")).toEqual(wall);
  });

  it("замкнений рельєф не копається, та колесо однаково у воді", () => {
    const seated = seatMillWheel([...buildBank().map((tile) => ({ ...tile, isLocked: true as const })), RIVER], buildWheel())!;
    expect([seated.wheel.at[1], seated.digRace()]).toEqual([SURFACE - 700, []]);
  });

  it("без землі, води, русла поруч чи з водою глибоко внизу колесо лишається, де поставили", () => {
    const bank = buildBank();
    for (const nodes of [[RIVER], bank, [...bank, { ...RIVER, style: "lava" as const }], [...bank, { ...RIVER, at: [0, -5000, 0] as Vec3Mm }], [...bank, { ...RIVER, at: [60_000, SURFACE, 0] as Vec3Mm }]]) expect(seat(nodes)).toBeNull();
    expect(seat([...bank, RIVER], buildWheel([-6000, 0, 0]))).toBeNull();
  });
});
