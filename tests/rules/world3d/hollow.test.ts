import { describe, expect, it } from "vitest";
import { findActorBody } from "@/rules/world3d/actor-body";
import { cutCave, type CaveCut } from "@/rules/world3d/edit/cave";
import { applyEdits } from "@/rules/world3d/edit/document";
import { findNodeBox } from "@/rules/world3d/edit/node-box";
import { COVER, findCaveFloorOnRay, findHollowSpot, isHollow, listHollowTiles } from "@/rules/world3d/hollow";
import { EMPTY_RUNTIME, findPaintCode, type TerrainNode, type WorldDocument } from "@/rules/world3d/nodes";
import { parseWorldNode } from "@/rules/world3d/parse";
import { findWorldPath } from "@/rules/world3d/path";
import { projectWorldForPlayer } from "@/rules/world3d/projection";
import { buildWorldSpace } from "@/rules/world3d/space";
import { buildWorldFromTemplate } from "@/rules/world3d/templates";
import type { Vec3Mm } from "@/rules/world3d/units";
import { createIds } from "./edit/helpers";

const makeId = createIds();
const PEAK = 9000;
const raiseMountain = (tile: TerrainNode): TerrainNode => ({
  ...tile,
  heights: tile.heights.map((_, corner) => {
    const x = tile.at[0] + (corner % (tile.columns + 1)) * tile.cell;
    const z = tile.at[2] + Math.floor(corner / (tile.columns + 1)) * tile.cell;
    return Math.round(Math.max(0, Math.min(PEAK, (20_000 - Math.hypot(x, z)) * 0.8)) - tile.at[1]);
  }),
});
const plain = buildWorldFromTemplate("empty");
const world: WorldDocument = { ...plain, nodes: plain.nodes.map((node) => (node.kind === "terrain" ? raiseMountain(node) : node)) };

const corridor: CaveCut = { shape: { points: [[-24_000, 0], [-6000, 0]], width: 3000 }, floor: 0, paint: "gravel", hasSky: true };
const hall: CaveCut = { shape: { x: 0, z: 0, rx: 6000, rz: 6000 }, floor: 0, paint: "salt", hasSky: true };
const cut = (start: WorldDocument, ...cuts: CaveCut[]) => cuts.reduce((next, one) => {
  const edits = cutCave(next.nodes, one, makeId);
  if (typeof edits === "string") throw new Error(edits);
  return applyEdits(next, edits);
}, start);

const carved = cut(world, corridor, hall);
const space = buildWorldSpace(carved.nodes, EMPTY_RUNTIME);
const listHeights = (x: number, z: number) => space.listSurfaces(x, z).map(({ y }) => Math.round(y / 100) * 100).sort((a, b) => a - b);
const walk = (from: Vec3Mm, goal: Vec3Mm) => findWorldPath(space, { from, goal, body: findActorBody("MEDIUM"), mode: "walk" }).ok;

describe("печера під горою", () => {
  it("гора лишається цілою, а порожнина лягає окремим шаром", () => {
    for (const tile of world.nodes.filter((node) => node.kind === "terrain")) expect(carved.nodes.find(({ id }) => id === tile.id)).toBe(tile);
    const hollows = carved.nodes.filter(isHollow);
    expect(hollows.length).toBeGreaterThan(0);
    expect(hollows.map(parseWorldNode)).not.toContain(null);
    expect(findNodeBox(hollows[0]).size[1]).toBeLessThan(PEAK * 2);
  });

  it("під вершиною є і підлога зали, і сама вершина", () => {
    expect(listHeights(100, 100)).toEqual([0, PEAK]);
  });

  it("зі схилу можна зайти пішки аж до зали", () => {
    expect(walk([-24_000, 0, 0], [100, 0, 100])).toBe(true);
  });

  it("підлога печери отримує вибране покриття, а земля на горі лишається своєю", () => {
    const [{ terrain, hollow }] = listHollowTiles(carved.nodes).filter((tile) => tile.hollow.paint.includes(findPaintCode("salt")));
    expect(hollow.paint).toContain(findPaintCode("salt"));
    expect(terrain.paint).not.toContain(findPaintCode("salt"));
  });

  it("погляд крізь зняту кришку влучає в підлогу, а повз печеру — в гору", () => {
    const tiles = listHollowTiles(carved.nodes);
    const floor = Math.round(findHollowSpot(tiles, 100, 100)!.height);
    expect(findCaveFloorOnRay(tiles, [100, 30_000, 100], [100, -1000, 100])).toEqual([100, floor, 100]);
    expect(findCaveFloorOnRay(tiles, [100, 30_000, 15_000], [100, -1000, 15_000])).toBeNull();
    expect(findCaveFloorOnRay([], [100, 30_000, 100], [100, -1000, 100])).toBeNull();
  });

  it("на вході неба не затуляє нічого, а осторонь гора суцільна", () => {
    const tiles = listHollowTiles(carved.nodes);
    expect(findHollowSpot(tiles, -16_100, 100)?.cover).toBe(COVER.open);
    expect(findHollowSpot(tiles, 100, 100)?.cover).toBe(COVER.roofed);
    expect(findHollowSpot(tiles, 100, 15_100)).toBeNull();
  });

  it("повторне прорізання дописує той самий шар", () => {
    const again = cut(carved, { ...hall, shape: { x: 4000, z: 0, rx: 4000, rz: 4000 } });
    expect(again.nodes.filter(isHollow).map(({ id }) => id).sort()).toEqual(carved.nodes.filter(isHollow).map(({ id }) => id).sort());
  });

  it("гравець отримує порожнину разом із залою", () => {
    const seen = projectWorldForPlayer(carved, EMPTY_RUNTIME).document.nodes;
    expect(seen.filter(isHollow)).toHaveLength(carved.nodes.filter(isHollow).length);
  });
});
