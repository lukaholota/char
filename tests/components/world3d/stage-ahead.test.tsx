// @vitest-environment jsdom
import type { Data3DTexture, Mesh } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Atmosphere } from "@/components/games/world3d/atmosphere";
import { findGraphics } from "@/components/games/world3d/graphics-presets";
import { WorldStage } from "@/components/games/world3d/world-stage";
import { EMPTY_RUNTIME, type WorldDocument } from "@/rules/world3d/nodes";
import { buildWorldFromTemplate } from "@/rules/world3d/templates";

/// Відеокарти тут немає: перевіряємо, що саме сцена складає й коли, а не як це намальовано.
vi.mock("@/components/games/world3d/open-renderer", () => ({
  openRenderer: () => ({ shadowMap: {}, info: {}, extensions: { has: () => true, get: () => ({}) }, capabilities: {}, renderLists: { dispose() {} }, dispose() {}, forceContextLoss() {} }),
}));
const { paint } = vi.hoisted(() => ({ paint: vi.fn() }));
vi.mock("@/components/games/world3d/surface-textures", () => ({ paintSurfaceTextures: paint }));

const MILL = buildWorldFromTemplate("mill");
const LAMP = MILL.nodes.find(({ kind }) => kind === "light")!;
/// Куток млина з ліхтарем: увесь млин рахувався б утричі довше.
const CORNER: WorldDocument = { ...MILL, nodes: MILL.nodes.filter(({ kind, at }) => kind !== "zone" && Math.hypot(at[0] - LAMP.at[0], at[2] - LAMP.at[2]) < 15_000) };
const BARE: WorldDocument = { ...MILL, nodes: CORNER.nodes.filter(({ kind }) => kind === "terrain" || kind === "light") };
const first = { document: CORNER, runtime: EMPTY_RUNTIME };

const openStage = () => {
  const stage = new WorldStage(document.createElement("canvas"), findGraphics("economy"));
  const settle = vi.spyOn(stage, "settle").mockResolvedValue(undefined);
  return { stage, settle };
};

const listMeshes = (stage: WorldStage) => {
  const meshes: string[] = [];
  stage.scene.traverse((object) => {
    const { geometry, instanceMatrix } = object as Mesh & { instanceMatrix?: { array: ArrayLike<number> } };
    if (geometry) meshes.push([object.visible, geometry.index?.count, ...[geometry.getAttribute("position")?.array ?? [], instanceMatrix?.array ?? []].map(hash)].join(" "));
  });
  return meshes;
};
const hash = (numbers: ArrayLike<number>) => { let sum = numbers.length; for (let index = 0; index < numbers.length; index += 1) sum = (sum * 31 + Math.round(numbers[index] * 1000)) | 0; return sum; };
const readLight = ({ volume }: WorldStage) => [volume!.light, volume!.occlusion].map((texture: Data3DTexture) => hash(texture.image.data as Uint8Array));
const describeWorld = (stage: WorldStage) => ({ meshes: listMeshes(stage), light: readLight(stage) });
const showAtOnce = (world: WorldDocument) => { const { stage } = openStage(); stage.show(world, EMPTY_RUNTIME); return describeWorld(stage); };

/// Кожен погляд на годинник забирає 10 мс, тож порція — це кілька кроків, а не швидкість машини.
beforeEach(() => {
  let now = 0;
  vi.spyOn(performance, "now").mockImplementation(() => (now += 10));
  vi.spyOn(Atmosphere.prototype as unknown as { bakeEnvironment: () => void }, "bakeEnvironment").mockImplementation(() => {});
  vi.stubGlobal("fetch", () => new Promise(() => {}));
  paint.mockImplementation(async () => ({ color: {}, detail: {}, dispose() {} }));
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

const letOthersWork = () => new Promise<void>((resolve) => setImmediate(resolve));

describe("світ, складений наперед", () => {
  it("віддає потік між порціями й дає той самий світ, що й показ одним шматком", async () => {
    const { stage, settle } = openStage();
    let turns = 0;
    let isDone = false;
    const preparing = stage.prepare(() => true, first).then((isReady) => { isDone = true; return isReady; });
    while (!isDone) { await letOthersWork(); turns += 1; }
    expect(await preparing).toBe(true);
    expect(turns).toBeGreaterThan(20);
    expect(settle).toHaveBeenCalledOnce();
    const ahead = describeWorld(stage);
    expect(ahead).toEqual(showAtOnce(CORNER));
    const rebuild = vi.spyOn(stage.world, "show");
    stage.show(CORNER, EMPTY_RUNTIME);
    expect(rebuild).not.toHaveBeenCalled();
  }, 60_000);

  it.each<[string, (stage: WorldStage, leave: () => void) => void]>([
    ["сцену закрито", (stage) => stage.dispose()],
    ["вхід скасовано", (_, leave) => leave()],
  ])("%s посередині: ні світла, ні трави, ні шейдерів", async (_, stop) => {
    const { stage, settle } = openStage();
    let isWanted = true;
    const preparing = stage.prepare(() => isWanted, first);
    for (let turn = 0; turn < 12; turn += 1) await letOthersWork();
    stop(stage, () => { isWanted = false; });
    const left = listMeshes(stage);
    await preparing;
    for (let turn = 0; turn < 12; turn += 1) await letOthersWork();
    expect(stage.volume).toBeNull();
    expect(listMeshes(stage)).toEqual(left);
    expect(settle).not.toHaveBeenCalled();
  }, 60_000);

  it("поки атласи не намалювалися, а складання йде, збій прибирає сцену й нічого не дописує", async () => {
    const { stage, settle } = openStage();
    paint.mockRejectedValue(new Error("атлас"));
    await expect(stage.prepare(() => true, first)).rejects.toThrow("атлас");
    stage.dispose();
    for (let turn = 0; turn < 1000; turn += 1) await letOthersWork();
    expect(stage.volume).toBeNull();
    expect(settle).not.toHaveBeenCalled();
  }, 60_000);

  it("інший світ посередині складання перемагає, старий нічого не дописує", async () => {
    const { stage, settle } = openStage();
    const preparing = stage.prepare(() => true, first);
    for (let turn = 0; turn < 12; turn += 1) await letOthersWork();
    stage.show(BARE, EMPTY_RUNTIME);
    await preparing;
    expect(describeWorld(stage)).toEqual(showAtOnce(BARE));
    expect(settle).not.toHaveBeenCalled();
  }, 60_000);
});
