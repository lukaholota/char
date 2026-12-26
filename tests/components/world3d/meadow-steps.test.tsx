// @vitest-environment jsdom
import { InstancedMesh, type Object3D } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Atmosphere } from "@/components/games/world3d/atmosphere";
import { listGrass, type Meadow } from "@/components/games/world3d/foliage";
import { findGraphics } from "@/components/games/world3d/graphics-presets";
import { PostPipeline } from "@/components/games/world3d/post";
import { WorldStage } from "@/components/games/world3d/world-stage";
import { EMPTY_RUNTIME, type TerrainPaint, type WorldDocument } from "@/rules/world3d/nodes";
import { buildWorldFromTemplate } from "@/rules/world3d/templates";
import { buildTerrainTiles } from "@/rules/world3d/templates/terrain";

vi.mock("@/components/games/world3d/open-renderer", () => ({
  openRenderer: () => ({ shadowMap: {}, info: { reset() {} }, extensions: { has: () => true, get: () => ({}) }, capabilities: {}, renderLists: { dispose() {} }, dispose() {}, forceContextLoss() {} }),
}));

const { settings } = buildWorldFromTemplate("empty");
/// Луг 64 на 64 м, на якому стерто траву в заданих місцях.
const buildMeadow = (...dabs: [number, number][]): WorldDocument => ({
  ...buildWorldFromTemplate("empty"),
  settings,
  nodes: buildTerrainTiles({ corner: [-32_000, 0, -32_000], tiles: [2, 2], side: 32, cell: 1000, findHeight: () => 0, findPaint: (x, z): TerrainPaint => (dabs.some(([atX, atZ]) => Math.hypot(x - atX, z - atZ) < 4000) ? "earth" : "meadow") }),
});
const [WHOLE, FIRST, BOTH] = [buildMeadow(), buildMeadow([-20_000, -20_000]), buildMeadow([-20_000, -20_000], [20_000, 20_000])];

const openStage = (world: WorldDocument) => {
  const stage = new WorldStage(document.createElement("canvas"), findGraphics("light"));
  vi.spyOn(stage.waters.mirror, "update").mockReturnValue(undefined as never);
  stage.show(world, EMPTY_RUNTIME);
  return stage;
};
const readMeadow = (stage: WorldStage) => (stage as unknown as { meadow: Meadow }).meadow;
const isWorking = (stage: WorldStage) => (stage as unknown as { lateLight: unknown }).lateLight !== null;
const listPatches = (stage: WorldStage) => (stage as unknown as { grass: Object3D }).grass.children.filter((child): child is InstancedMesh => child instanceof InstancedMesh && Boolean(child.geometry.getAttribute("sprig")));
const describePatches = (patches: readonly InstancedMesh[]) => patches.map(({ instanceMatrix, geometry }) => Buffer.from(new Float32Array(instanceMatrix.array).buffer).toString("base64") + geometry.getAttribute("position").count).sort();

/// Кожна латка, яку сцена колись показала, і скільки разів її звільнили.
const freed = new Map<Object3D, number>();
beforeEach(() => {
  vi.useFakeTimers();
  freed.clear();
  let now = 0;
  vi.spyOn(performance, "now").mockImplementation(() => (now += 2));
  vi.spyOn(Atmosphere.prototype as unknown as { bakeEnvironment: () => void }, "bakeEnvironment").mockImplementation(() => {});
  vi.spyOn(PostPipeline.prototype, "render").mockImplementation(() => {});
  const { dispose } = InstancedMesh.prototype;
  vi.spyOn(InstancedMesh.prototype, "dispose").mockImplementation(function (this: InstancedMesh) { freed.set(this, (freed.get(this) ?? 0) + 1); return dispose.call(this); });
  vi.stubGlobal("fetch", () => new Promise(() => {}));
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe("трава порціями", () => {
  it("перерваний мазок не лишає по собі ні латок, ні дірок", () => {
    const stage = openStage(WHOLE);
    const before = listPatches(stage);
    const shown = new Set(before);
    stage.show(FIRST, EMPTY_RUNTIME);
    vi.advanceTimersByTime(100);
    const seen: string[] = [];
    for (let frame = 0; frame < 40; frame += 1) { stage.render(0.016); seen.push(listPatches(stage).every((mesh, index) => mesh === before[index]) ? "стара" : "інша"); }
    expect(isWorking(stage)).toBe(true);
    expect(new Set(seen)).toEqual(new Set(["стара"]));

    stage.show(BOTH, EMPTY_RUNTIME);
    while (isWorking(stage)) stage.render(0.016);
    expect(listPatches(stage)).toEqual(before);
    vi.advanceTimersByTime(100);
    while (isWorking(stage)) {
      expect(listPatches(stage)).toEqual(before);
      stage.render(0.016);
    }
    const after = listPatches(stage);
    after.forEach((mesh) => shown.add(mesh));
    expect(describePatches(after)).toEqual(describePatches(listPatches(openStage(BOTH))));
    expect(after).toHaveLength(listGrass(readMeadow(stage)).length);
    expect(after.filter((mesh) => before.includes(mesh)).length).toBeGreaterThan(before.length / 2);
    expect([...shown].map((mesh) => freed.get(mesh) ?? 0)).toEqual([...shown].map((mesh) => (after.includes(mesh) ? 0 : 1)));
    stage.dispose();
    expect([...shown].every((mesh) => freed.get(mesh) === 1)).toBe(true);
  }, 120_000);

  it("дах над травою прибирає її, хоч земля й та сама, а двері не змушують рости наново", () => {
    const stage = openStage(WHOLE);
    const [ground, meadow] = [stage.world.ground, readMeadow(stage)];
    const patches = listPatches(stage).length;
    stage.show({ ...WHOLE }, EMPTY_RUNTIME);
    vi.advanceTimersByTime(100);
    while (isWorking(stage)) stage.render(0.016);
    expect(readMeadow(stage)).toBe(meadow);

    const roof = buildWorldFromTemplate("mill").nodes.find((node) => node.kind === "roof")!;
    stage.show({ ...WHOLE, nodes: [...WHOLE.nodes, { ...roof, at: [0, 1000, 0] }] }, EMPTY_RUNTIME);
    vi.advanceTimersByTime(100);
    while (isWorking(stage)) stage.render(0.016);
    expect(stage.world.ground).toBe(ground);
    expect(patches).toBeGreaterThan(0);
    expect(describePatches(listPatches(stage))).not.toEqual(describePatches(listGrass(meadow)));
  }, 120_000);
});
