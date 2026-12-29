import { describe, expect, it } from "vitest";
import { findWallSwings } from "@/components/games/world3d/door-swing";
import { groupBuildingZones } from "@/rules/world3d/building-zones";
import { addStorey, buildCellar, buildRoom, isBuildingZone, listGroup, type RoomPlan } from "@/rules/world3d/edit/building";
import { applyEdits } from "@/rules/world3d/edit/document";
import { findNodeBox, isPointInBox } from "@/rules/world3d/edit/node-box";
import { addOpening } from "@/rules/world3d/edit/openings";
import type { FlatPoint } from "@/rules/world3d/edit/outline";
import { buildRoofOver } from "@/rules/world3d/edit/roofs";
import { DEFAULT_WORLD_SETTINGS, type WallNode, type WorldDocument, type WorldNode, type ZoneNode } from "@/rules/world3d/nodes";
import { placeLocal, rotateFlat } from "@/rules/world3d/units";
import { createIds } from "./helpers";

const TURNS = [0, 90, 180, 270];
const PLAN: FlatPoint[] = [[0, 0], [12_000, 0], [12_000, 11_000], [7000, 11_000], [7000, 6000], [0, 6000]];
/// Центр рамки цього плану лежить у дворі.
const THIN: FlatPoint[] = [[0, 0], [14_000, 0], [14_000, 14_000], [10_000, 14_000], [10_000, 4000], [0, 4000]];
const COURT: FlatPoint = [3500, 8500];
const EMPTY: WorldDocument = { settings: DEFAULT_WORLD_SETTINGS, nodes: [] };

const turn = ([x, z]: FlatPoint, yaw: number): FlatPoint => {
  const flat = rotateFlat(x, z, yaw);
  return [Math.round(flat.x), Math.round(flat.z)];
};
const planHome = (outline: FlatPoint[], yaw: number, y = 0): RoomPlan => ({ outline: outline.map((point) => turn(point, yaw)), y, walls: { height: 2700, thickness: 300, material: "plaster" }, floor: "planks", name: "Хата", group: "Хата" });
const buildHome = (outline: FlatPoint[], yaw: number, makeId = createIds()) => applyEdits(EMPTY, buildRoom(EMPTY, planHome(outline, yaw), makeId));
const listZones = (nodes: readonly WorldNode[]) => nodes.filter(isBuildingZone);
const isCovered = (zones: readonly ZoneNode[], [x, z]: FlatPoint) => zones.some((zone) => isPointInBox(findNodeBox(zone), x, z));
/// Збережена давніше хата: одна зона на весь план разом із двором у куті.
const joinZones = (world: WorldDocument, yaw: number): WorldDocument => {
  const [first, ...rest] = listZones(world.nodes);
  const [x, z] = turn([6000, 5500], yaw);
  return { ...world, nodes: world.nodes.filter((node) => !rest.some(({ id }) => id === node.id)).map((node) => (node === first ? { ...first, at: [x, first.at[1], z], yaw, size: [12_000, first.size[1], 11_000] } : node)) };
};

describe("зони Г-подібного дому", () => {
  it.each(TURNS)("поворот %i: крила всередині, двір у куті надворі, а будівля одна", (yaw) => {
    const zones = listZones(buildHome(PLAN, yaw).nodes);
    expect(zones).toHaveLength(2);
    expect(groupBuildingZones(zones)).toHaveLength(1);
    expect(isCovered(zones, turn(COURT, yaw))).toBe(false);
    for (const point of [[1000, 1000], [6000, 5000], [11_000, 1000], [11_000, 10_000], [7600, 9000]] as FlatPoint[]) expect(isCovered(zones, turn(point, yaw))).toBe(true);
  });

  it.each(TURNS)("поворот %i: кожна віконниця відчиняється надвір", (yaw) => {
    const makeId = createIds();
    const world = buildHome(PLAN, yaw, makeId);
    const walls = world.nodes.filter((node): node is WallNode => node.kind === "wall").map((wall) => addOpening(wall, "window", 0, makeId)!.wall);
    const nodes = applyEdits(world, { put: walls }).nodes;
    for (const wall of walls) for (const { face } of findWallSwings(wall, nodes).values()) {
      const [x, , z] = placeLocal(wall.at, wall.yaw, [0, 0, face * 700]);
      expect(isCovered(listZones(nodes), [x, z])).toBe(false);
    }
  });

  it("поверх, дах і погріб ростять обидві зони, навіть коли центр плану надворі", () => {
    const makeId = createIds();
    const low = buildHome(THIN, 0, makeId);
    const drawn = applyEdits(low, buildRoom(low, { ...planHome(THIN, 0, 2700), name: "Верх", group: "Верх" }, makeId));
    const raised = applyEdits(low, addStorey(low, "Хата", "planks", makeId)!);
    for (const world of [drawn, raised]) {
      const roofed = applyEdits(world, buildRoofOver(world.nodes, "Хата", { shape: "gable", material: "thatch", rise: 2700, overhang: 600 }, makeId)!);
      const zones = listZones(applyEdits(roofed, buildCellar(roofed, "Хата", { depth: 2600, walls: "fieldstone", floor: "flagstone" }, makeId)!).nodes);
      expect(zones.map(({ group }) => group)).toEqual(["Хата", "Хата"]);
      expect(new Set(zones.map(({ at, size }) => `${at[1]}:${size[1]}`)).size).toBe(1);
      expect(zones[0].at[1]).toBeLessThan(-2500);
      expect(zones[0].at[1] + zones[0].size[1]).toBeGreaterThan(5400);
      expect(groupBuildingZones(zones)).toHaveLength(1);
    }
  });

  it.each(TURNS)("поворот %i: збережена хата з однією зоною лишається однією будівлею", (yaw) => {
    const makeId = createIds();
    const old = joinZones(buildHome(PLAN, yaw, makeId), yaw);
    const world = applyEdits(old, buildRoom(old, { ...planHome(PLAN, yaw, 2700), group: "Верх" }, makeId));
    expect(listZones(world.nodes)).toHaveLength(1);
    expect(listGroup(world.nodes, "Верх")).toEqual([]);
    expect(listZones(world.nodes)[0].size[1]).toBeGreaterThan(5400);
  });

  it("прямокутна кімната має одну зону", () => {
    expect(listZones(buildHome([[0, 0], [6000, 0], [6000, 4000], [0, 4000]], 0).nodes)).toHaveLength(1);
  });
});
