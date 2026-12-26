import { MeshBasicMaterial } from "three";
import { beforeAll, describe, expect, it } from "vitest";
import { readGround } from "@/components/games/world3d/build-terrain";
import { growGrassSteps, type IsCovered, type Meadow } from "@/components/games/world3d/foliage";
import { buildGroundMap } from "@/components/games/world3d/ground-map";
import { finishSteps } from "@/rules/world3d/movement/steps";
import type { TerrainPaint, WorldNode } from "@/rules/world3d/nodes";
import { buildTerrainTiles } from "@/rules/world3d/templates/terrain";
import { YARD_NODES } from "../../fixtures/world3d/fireball-yard";

type Land = { findPaint?: (x: number, z: number) => TerrainPaint; findHeight?: (x: number, z: number) => number; buildings?: readonly WorldNode[]; isCovered?: IsCovered; limit?: number };
const material = new MeshBasicMaterial();
const isInDab = (x: number, z: number) => Math.hypot(x - 9000, z - 7000) < 2500;
const MEADOW: Land = {};

function grow({ findPaint = () => "meadow", findHeight = () => 0, buildings = [], isCovered = () => false, limit = 24_000 }: Land, before?: Meadow): Meadow {
  const nodes: WorldNode[] = [...buildTerrainTiles({ corner: [-32_000, 0, -32_000], tiles: [2, 2], side: 32, cell: 1000, findHeight, findPaint }), ...buildings];
  const ground = readGround(nodes);
  ground.map = buildGroundMap(ground, nodes);
  return finishSteps(growGrassSteps(ground, material, limit, isCovered, before));
}
const describeMeadow = ({ patches }: Meadow) => [...patches].map(([key, { mesh }]) => [key, mesh.castShadow, ...[mesh.instanceMatrix, mesh.instanceColor!, mesh.geometry.getAttribute("sprig"), mesh.geometry.getAttribute("position")].map(({ array }) => Buffer.from(array.buffer).toString("base64"))].join());
const countKept = (after: Meadow, before: Meadow) => [...after.plots].filter(([key, plot]) => before.plots.get(key) === plot).length;

describe("трава після правки", () => {
  let before: Meadow;
  beforeAll(() => {
    before = grow(MEADOW);
  }, 30_000);

  it.each<[string, Land]>([
    ["мазок фарби", { findPaint: (x, z) => (isInDab(x, z) ? "earth" : "meadow") }],
    ["мазок рельєфу", { findHeight: (x, z) => (isInDab(x, z) ? 300 : 0) }],
    ["обрив із осипом", { findHeight: (x, z) => (isInDab(x, z) ? 3000 : 0) }],
    ["новий двір", { buildings: YARD_NODES.filter(({ kind }) => kind === "wall") }],
    ["лише новий дах", { isCovered: (x, _y, z) => Math.hypot(x, z) < 4 }],
    ["інший профіль", { limit: 6000 }],
  ])("%s: ділянками виростає те саме, що й з нуля", (_what, land) => {
    const after = grow(land, before);
    expect(describeMeadow(after)).toEqual(describeMeadow(grow(land)));
    expect(describeMeadow(after)).not.toEqual(describeMeadow(before));
  }, 30_000);

  it("мазок не чіпає далеких ділянок і латок", () => {
    const after = grow({ findPaint: (x, z) => (isInDab(x, z) ? "earth" : "meadow") }, before);
    expect(countKept(after, before)).toBeGreaterThan(before.plots.size * 0.85);
    expect([...after.patches.values()].filter((patch) => [...before.patches.values()].includes(patch)).length).toBeGreaterThan(before.patches.size / 2);
  });
});
