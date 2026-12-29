// @vitest-environment jsdom
import { Box3, Vector3 } from "three";
import { beforeAll, describe, expect, it, vi } from "vitest";
import type { PackedModel } from "@/components/games/world3d/assets/model-pack";
import { readGround } from "@/components/games/world3d/build-terrain";
import { findPropStain } from "@/components/games/world3d/contact-shadows";
import { isTableThing } from "@/components/games/world3d/editor/tools/aim";
import { buildGroundMap } from "@/components/games/world3d/ground-map";
import { findPropPrint, loadPropFeet } from "@/components/games/world3d/prop-prints";
import { createShadowMaterials, createSharedUniforms, createWorldMaterial } from "@/components/games/world3d/world-material";
import { WorldMesh } from "@/components/games/world3d/world-mesh";
import { EMPTY_RUNTIME, type PropNode, type WorldNode } from "@/rules/world3d/nodes";
import type { PropModel } from "@/rules/world3d/props";
import { buildWorldSpace } from "@/rules/world3d/space";
import { buildTerrainTiles } from "@/rules/world3d/templates/terrain";
import { openWholePack } from "./open-packs";

const packed = vi.hoisted(() => new Map<string, unknown>());
vi.mock("@/components/games/world3d/prop-models", () => ({ findPackedModel: (name: string) => packed.get(name) ?? null, needModels: () => undefined }));
beforeAll(async () => {
  await loadPropFeet();
  for (const pack of ["furniture", "storage", "smith"]) openWholePack("public/world3d/decor", pack).forEach((model: PackedModel, name) => packed.set(name, model));
});

const STRETCH: [number, number] = [1.4, 0.7];
const buildProp = (model: PropModel, patch: Partial<PropNode> = {}): PropNode => ({ id: "thing", kind: "prop", model, at: [0, 0, 0], yaw: 90, scale: 1, ...patch });

/// Річ повернуто на 90°: власна ширина лягає вздовж світової осі Z, глибина — вздовж X.
function measureDrawn(node: PropNode): Vector3 {
  const shared = createSharedUniforms();
  const world = new WorldMesh({ solid: createWorldMaterial(shared, "solid"), terrain: createWorldMaterial(shared, "terrain"), shadows: createShadowMaterials(shared) });
  world.show([node], EMPTY_RUNTIME);
  world.animate(0, 0, new Vector3(0, 1, 1));
  world.root.updateMatrixWorld(true);
  const size = new Box3().setFromObject(world.root, true).getSize(new Vector3());
  world.dispose();
  return size;
}

describe("розтягнута річ у кадрі", () => {
  it.each(["table", "roundTable", "forge", "crate"] as const)("%s намальовано розтягнутим уздовж власних осей", (model) => {
    const [plain, wide] = [{}, { stretch: STRETCH }].map((patch) => measureDrawn(buildProp(model, patch)));
    expect(plain.x).toBeGreaterThan(0.3);
    expect([wide.x / plain.x, wide.y / plain.y, wide.z / plain.z]).toEqual([expect.closeTo(0.7, 1), expect.closeTo(1, 1), expect.closeTo(1.4, 1)]);
  });

  it.each(["table", "cart"] as const)("пляма під річчю %s розтягнута разом із нею", (model) => {
    const floor = { id: "floor", kind: "slab", at: [0, 0, 0], yaw: 0, size: [12_000, 300, 12_000], material: "stone", holes: [] } as WorldNode;
    const space = buildWorldSpace([floor]);
    const [plain, wide] = [{}, { stretch: STRETCH }].map((patch) => findPropStain(buildProp(model, patch), space, () => 1)!);
    expect([wide.halfX / plain.halfX, wide.halfZ / plain.halfZ]).toEqual([expect.closeTo(1.4), expect.closeTo(0.7)]);
    expect(wide.spread).toBe(plain.spread);
    const print = findPropPrint(model)!;
    expect([wide.x, wide.z]).toEqual([expect.closeTo(print.z * 0.7), expect.closeTo(-print.x * 1.4)]);
  });

  it("витоптано довкола справжнього краю речі", () => {
    const terrain = buildTerrainTiles({ corner: [-16_000, 0, -16_000], tiles: [1, 1], side: 32, cell: 1000, findHeight: () => 0, findPaint: () => "grass" });
    const [plain, wide] = [{}, { stretch: STRETCH }].map((patch) => {
      const nodes = [...terrain, buildProp("table", { scale: 4, ...patch })];
      const map = buildGroundMap(readGround(nodes), nodes)!;
      const findEdge = (alongX: number, alongZ: number) => Array.from({ length: 100 }, (_, index) => index / 10).filter((away) => map.readTraits(alongX * away, alongZ * away).bare > 0.3).at(-1)!;
      return { wide: findEdge(0, 1), deep: findEdge(1, 0) };
    });
    expect(wide.wide - plain.wide).toBeCloseTo((1.8 * 4 * 0.4) / 2, 0);
    expect(plain.deep - wide.deep).toBeCloseTo((0.9 * 4 * 0.3) / 2, 0);
  });

  it("завелика розтягнута річ на стільницю не стає", () => {
    expect(isTableThing(buildProp("scrolls"))).toBe(true);
    expect(isTableThing(buildProp("scrolls", { stretch: [1.6, 1] }))).toBe(false);
  });
});
