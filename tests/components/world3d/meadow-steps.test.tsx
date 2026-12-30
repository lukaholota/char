// @vitest-environment jsdom
import { InstancedMesh, type Object3D } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Atmosphere } from "@/components/games/world3d/atmosphere";
import { growGrassSteps, listGrass, type Meadow } from "@/components/games/world3d/foliage";
import { finishSteps } from "@/rules/world3d/movement/steps";
import { findGraphics } from "@/components/games/world3d/graphics-presets";
import { PostPipeline } from "@/components/games/world3d/post";
import { WorldStage } from "@/components/games/world3d/world-stage";
import { EMPTY_RUNTIME, findBiomeCode, type BlockNode, type PropNode, type TerrainPaint, type WorldDocument, type WorldNode } from "@/rules/world3d/nodes";
import { projectWorldForPlayer } from "@/rules/world3d/projection";
import { findPropSpec } from "@/rules/world3d/props";
import { isInsideVolume } from "@/rules/world3d/space";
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
  it("рослини на склепінні печери ростуть окремими латками, щоб сховатись разом із ним", () => {
    const stage = openStage(WHOLE);
    const { ground } = readMeadow(stage);
    const meadow = finishSteps(growGrassSteps(ground, stage.materials.solid, 4000, () => false, undefined, () => false, (x) => x > 0));
    const plants = [...meadow.patches.values()].map(({ plants, mesh }) => ({ isOnRoof: mesh.userData.isOnRoof as boolean, sides: new Set(plants.map(({ x }) => x > 0)) }));
    expect(plants.some(({ isOnRoof }) => isOnRoof)).toBe(true);
    expect(plants.every(({ isOnRoof, sides }) => sides.size === 1 && sides.has(isOnRoof))).toBe(true);
    stage.dispose();
  }, 120_000);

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
    const roof = buildWorldFromTemplate("mill").nodes.find((node) => node.kind === "roof")!;
    /// Перший дах на карті засіває поля й перекладає землю, тож один уже стоїть у кутку.
    const village = { ...WHOLE, nodes: [...WHOLE.nodes, { ...roof, id: "first-roof", at: [-26_000, 1000, -26_000] as [number, number, number] }] };
    const stage = openStage(village);
    const [ground, meadow] = [stage.world.ground, readMeadow(stage)];
    const patches = listPatches(stage).length;
    stage.show({ ...village }, EMPTY_RUNTIME);
    vi.advanceTimersByTime(100);
    while (isWorking(stage)) stage.render(0.016);
    expect(readMeadow(stage)).toBe(meadow);

    stage.show({ ...village, nodes: [...village.nodes, { ...roof, at: [0, 1000, 0] }] }, EMPTY_RUNTIME);
    vi.advanceTimersByTime(100);
    while (isWorking(stage)) stage.render(0.016);
    expect(stage.world.ground).toBe(ground);
    expect(patches).toBeGreaterThan(0);
    expect(describePatches(listPatches(stage))).not.toEqual(describePatches(listGrass(meadow)));
  }, 120_000);

  it("крізь пласку картинку з 2D-мапи трава не росте, а схований предмет гравцеві себе не видає", () => {
    const rug: BlockNode = { id: "rug", kind: "block", at: [0, 0, 0], yaw: 45, size: [6000, 20, 6000], material: "cloth", shape: "box", picture: "picture-key" };
    const lay = (node: BlockNode): WorldDocument => ({ ...WHOLE, nodes: [...WHOLE.nodes, node] });
    const countOnRug = (world: WorldDocument) => {
      const stage = openStage(world);
      const plants = [...readMeadow(stage).patches.values()].flatMap((patch) => patch.plants).filter(({ x, z }) => Math.abs(x) + Math.abs(z) < 4);
      stage.dispose();
      return plants.length;
    };
    const bare = countOnRug(WHOLE);
    expect(bare).toBeGreaterThan(20);
    expect(countOnRug(lay(rug))).toBe(0);
    expect(countOnRug(projectWorldForPlayer(lay({ ...rug, isSecret: true }), EMPTY_RUNTIME).document)).toBe(bare);
  }, 120_000);

  it("крізь килим, шкуру й солому не росте нічого, а решта рослин стоїть, де стояла", () => {
    const lay = (model: string, spot: number, y = 0): PropNode => ({ id: `${model}-${spot}`, kind: "prop", model, scale: 2, yaw: 35, at: [(spot % 6) * 10_000 - 25_000, y, Math.floor(spot / 6) * 10_000 - 25_000] });
    const spots = Array.from({ length: 36 }, (_, spot) => spot);
    /// Під соснами росте підлісок, від якого залежить густота всієї трави: відсіяний зарано, він пересадив би решту.
    const grove: WorldNode[] = [
      ...WHOLE.nodes.map((node) => (node.kind === "terrain" ? { ...node, growth: { seed: 1, biomes: findBiomeCode("forest").repeat(node.paint.length), density: "5".repeat(node.paint.length) } } : node)),
      ...spots.map((spot) => ({ ...lay("pine", spot), scale: 1 })),
    ];
    const listPlants = (...props: PropNode[]) => {
      const stage = openStage({ ...WHOLE, nodes: [...grove, ...props] });
      const plants = [...readMeadow(stage).patches.values()].flatMap((patch) => patch.plants);
      stage.dispose();
      return plants.map((plant) => JSON.stringify(plant)).sort();
    };
    const isUnder = (plant: string, { at, yaw, model }: PropNode) => {
      const { x, y, z } = JSON.parse(plant);
      const [width, height, depth] = findPropSpec(model)!.size.map((side) => side * 2);
      return isInsideVolume({ at, yaw, size: [width, height, depth] }, [x * 1000, y * 1000, z * 1000]);
    };
    const laid = spots.map((spot) => lay(["rug", "hide", "floorStraw"][spot % 3], spot));
    const bare = listPlants();
    for (const model of ["rug", "hide", "floorStraw"]) expect(bare.some((plant) => laid.some((node) => node.model === model && isUnder(plant, node))), model).toBe(true);
    expect(listPlants(...laid)).toEqual(bare.filter((plant) => !laid.some((node) => isUnder(plant, node))));
    expect(listPlants(lay("chair", 0), lay("stool", 1), lay("plates", 2), lay("rug", 3, 1600))).toEqual(bare);
    /// Мішок і кошик землі довкола не витоптують: за їхнім боком лука та сама.
    const sacks = spots.map((spot) => lay(spot % 2 ? "sack" : "basket", spot));
    for (const model of ["sack", "basket"]) expect(bare.some((plant) => sacks.some((node) => node.model === model && isUnder(plant, node))), model).toBe(true);
    expect(listPlants(...sacks)).toEqual(bare.filter((plant) => !sacks.some((node) => isUnder(plant, node))));
    /// Купа мішків, човен і діжка міняють траву й довкола, тож дивимося лише під них.
    const heavy = spots.map((spot) => lay(["sackPile", "rowboat", "barrel"][spot % 3], spot));
    expect(listPlants(...heavy).filter((plant) => heavy.some((node) => isUnder(plant, node)))).toEqual([]);
    /// Спальник і сам витоптує землю довкола, тож із незайманим гаєм його не порівняти.
    const bedroll = lay("bedroll", 0);
    expect(listPlants(bedroll).filter((plant) => isUnder(plant, bedroll))).toEqual([]);
  }, 120_000);
});
