// @vitest-environment jsdom
import { DoubleSide, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { drawStairs } from "@/components/games/world3d/build-structures";
import { MeshWriter } from "@/components/games/world3d/mesh-writer";
import { createShadowMaterials, createSharedUniforms, createWorldMaterial } from "@/components/games/world3d/world-material";
import { WorldMesh } from "@/components/games/world3d/world-mesh";
import { EMPTY_RUNTIME, type StairsNode, type WallNode, type WorldRuntime } from "@/rules/world3d/nodes";
import { buildSpiral, findSpiralStep } from "@/rules/world3d/spiral";
import { toRadians } from "@/rules/world3d/units";

const TRIANGLES_PER_FLOOR = 2000;
const TOP_MISS = 0.002;

const buildHelix = (turn: StairsNode["turn"], rise: number, diameter: number): StairsNode => ({ id: "stairs", kind: "stairs", at: [0, 0, 0], yaw: 0, size: [diameter, rise, diameter], material: "timber", turn });

function drawSpiral(node: StairsNode) {
  const writer = new MeshWriter();
  drawStairs(writer, node);
  return new Mesh(writer.build(), new MeshBasicMaterial({ side: DoubleSide }));
}

describe.each(["spiralLeft", "spiralRight"] as const)("намальований гвинт %s", (turn) => {
  it("верх кожного клина — той, на якому стоять за правилами", () => {
    const node = buildHelix(turn, 3000, 1800);
    const mesh = drawSpiral(node);
    const spiral = buildSpiral(node);
    const ray = new Raycaster();
    for (const { yaw, top } of spiral.steps)
      for (const [aside, out] of [[0, 300], [-7, 550], [8, 800]]) {
        const angle = toRadians(yaw + aside);
        const [x, z] = [Math.sin(angle) * out, Math.cos(angle) * out];
        ray.set(new Vector3(x / 1000, top / 1000 + 0.05, z / 1000), new Vector3(0, -1, 0));
        expect(findSpiralStep(spiral, [x, top, z])?.top).toBeCloseTo(top, 6);
        expect(Math.abs(ray.intersectObject(mesh)[0].point.y - top / 1000)).toBeLessThan(TOP_MISS);
      }
  });

  it.each([3000, 6000])("підйом %i з поруччям укладається в бюджет поверху", (rise) => {
    const mesh = drawSpiral({ ...buildHelix(turn, rise, 2438), rail: true });
    expect(mesh.geometry.getAttribute("position").count / 3 / (rise / 3000)).toBeLessThan(TRIANGLES_PER_FLOOR);
  });
});

it("штора перемальовує стіну одразу, щойно її запнули", () => {
  const shared = createSharedUniforms();
  const world = new WorldMesh({ solid: createWorldMaterial(shared, "solid"), terrain: createWorldMaterial(shared, "terrain"), shadows: createShadowMaterials(shared) });
  const wall: WallNode = { id: "wall", kind: "wall", at: [0, 0, 0], yaw: 0, size: [6000, 3000, 300], material: "plaster", openings: [{ id: "window", kind: "window", at: 0, width: 1200, height: 1200, sill: 900, hasCurtain: true }] };
  const nodes = [wall];
  const draw = (runtime: WorldRuntime) => {
    world.show(nodes, runtime);
    let count = 0;
    world.root.traverse((part) => { if (part instanceof Mesh) count += part.geometry.getAttribute("position").count; });
    return count;
  };
  const open = draw(EMPTY_RUNTIME);
  expect(draw({ ...EMPTY_RUNTIME, curtains: { "wall:window": "drawn" } })).not.toBe(open);
  expect(draw({ ...EMPTY_RUNTIME, curtains: { "wall:window": "open" } })).toBe(open);
});
