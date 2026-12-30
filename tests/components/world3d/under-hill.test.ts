import { describe, expect, it } from "vitest";
import { cutCave } from "@/rules/world3d/edit/cave";
import { applyEdits } from "@/rules/world3d/edit/document";
import { listHollowTiles } from "@/rules/world3d/hollow";
import type { TerrainNode } from "@/rules/world3d/nodes";
import { buildWorldFromTemplate } from "@/rules/world3d/templates";
import { isUnderHill } from "@/components/games/world3d/draw-hollow";
import { createIds } from "../../rules/world3d/edit/helpers";

const PEAK = 9000;
const raise = (tile: TerrainNode): TerrainNode => ({ ...tile, heights: tile.heights.map(() => PEAK - tile.at[1]) });
const plain = buildWorldFromTemplate("empty");
const world = { ...plain, nodes: plain.nodes.map((node) => (node.kind === "terrain" ? raise(node) : node)) };
const edits = cutCave(world.nodes, { shape: { x: 0, z: 0, rx: 6000, rz: 6000 }, floor: 0, paint: "salt", hasSky: true }, createIds());
if (typeof edits === "string") throw new Error(edits);
const tiles = listHollowTiles(applyEdits(world, edits).nodes);

describe("чи погляд у печері під горою", () => {
  it("біля підлоги й під склепінням — так, на вершині й поза печерою — ні", () => {
    expect([0, 1200, 3500, 5000].map((y) => isUnderHill(tiles, [100, y, 100]))).toEqual([true, true, true, true]);
    expect([PEAK, 7000, -3000].map((y) => isUnderHill(tiles, [100, y, 100]))).toEqual([false, false, false]);
    expect(isUnderHill(tiles, [15_000, 0, 100])).toBe(false);
  });
});
