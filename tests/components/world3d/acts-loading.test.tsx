import { Bone, BufferGeometry, Float32BufferAttribute, Group, MeshStandardMaterial, Skeleton, SkinnedMesh, Uint16BufferAttribute } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ModelStore } from "@/components/games/world3d/assets/model-loader";
import { HeroKit } from "@/components/games/world3d/hero/hero-kit";
import { buildLookFromRecipe } from "@/components/games/world3d/hero/look-from-recipe";
import { listParts } from "@/components/games/world3d/hero/tailored-hero";
import { addActClips, hasFrames, type MotionClips } from "@/components/games/world3d/motion/motion-clips";
import { openActsLoading } from "@/components/games/world3d/session/acts-loading";
import { DEFAULT_APPEARANCE } from "@/rules/world3d/appearance";
import { createSharedUniforms } from "@/components/games/world3d/world-material";
import { OWN_BONES } from "@/rules/world3d/assets/skeleton";
import { flat, raiseHero, readFigure } from "./hero-bench";

const loadHeroAssets = vi.hoisted(() => vi.fn());
vi.mock("@/components/games/world3d/actors/hero-figure", () => ({ loadHeroAssets }));
vi.mock("@/components/games/world3d/hero/hero-textures", async () => {
  const { DataArrayTexture } = await import("three");
  const load = async () => new DataArrayTexture();
  return { loadClothLayers: load, readGrain: load, buildGrain: (texture: never) => texture, loadHeadShape: load, loadHeadTone: load, loadSkinMaps: load };
});
vi.setConfig({ testTimeout: 60_000 });
vi.mock("@/components/games/world3d/assets/model-material", () => ({ createModelMaterial: (source: MeshStandardMaterial) => source.clone() }));
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("рухи дій героїв", () => {
  function openScene(loadActs: (signal: AbortSignal) => Promise<void>) {
    vi.useFakeTimers();
    loadHeroAssets.mockResolvedValue({ loadActs });
    const state = { phase: "loading" };
    const loading = openActsLoading({ quality: "high", hud: { getState: () => state } as never });
    const show = async () => {
      const needsMore = loading.update!(0.016);
      await vi.advanceTimersByTimeAsync(0);
      return needsMore;
    };
    return { state, loading, show };
  }

  it("просить після першого показаного кадру і лише раз", async () => {
    const loadActs = vi.fn(async () => {});
    const { state, show } = openScene(loadActs);
    expect(await show()).toBe(false);
    state.phase = "ready";
    expect(await show()).toBe(true);
    expect(loadActs).not.toHaveBeenCalled();
    for (let frame = 0; frame < 5; frame += 1) expect(await show()).toBe(false);
    expect(loadActs).toHaveBeenCalledTimes(1);
  });

  it("збій не ламає сцену: наступна спроба за 15 секунд, а після виходу — жодної скарги", async () => {
    const report = vi.spyOn(console, "error").mockReturnValue();
    const loadActs = vi.fn((signal: AbortSignal) => loadActs.mock.calls.length === 1 ? Promise.reject(new Error("мережа")) : new Promise<void>((_, leave) => signal.addEventListener("abort", () => leave(signal.reason))));
    const { state, loading, show } = openScene(loadActs);
    state.phase = "ready";
    for (let frame = 0; frame < 5; frame += 1) await show();
    expect(loadActs).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(15_000);
    await show();
    expect(loadActs).toHaveBeenCalledTimes(2);
    loading.dispose();
    await vi.advanceTimersByTimeAsync(0);
    expect(report).toHaveBeenCalledTimes(1);
  });
});

describe("що бачить гравець, поки рухи дій їдуть", () => {
  const isActs = (url: string) => url.endsWith("motion-acts.bin");

  /// Показує сцені кадр і дає відповідям мережі дійти.
  function enterScene(kit: Pick<HeroKit, "loadActs">) {
    loadHeroAssets.mockResolvedValue(kit);
    const loading = openActsLoading({ quality: "high", hud: { getState: () => ({ phase: "ready" }) } as never });
    return { loading, show: () => { loading.update!(0.016); loading.update!(0.016); } };
  }

  it("збій мережі й повтор: удар до файлу лишає стійку, файл посеред удару не смикає тіла, наступний удар грається", async () => {
    const report = vi.spyOn(console, "error").mockReturnValue();
    const walker = await raiseHero({ main: "rapier", off: null } as never, "halfElf", flat, false);
    walker.go([{ pose: "armed", seconds: 1.5 }]);
    const { motion } = walker.hero.motion as unknown as { motion: MotionClips };
    const answers: ((response: Response) => void)[] = [];
    vi.stubGlobal("fetch", (url: string) => (expect(isActs(url)).toBe(true), new Promise<Response>((done) => answers.push(done))));
    vi.useFakeTimers({ toFake: ["performance"] });
    const { show } = enterScene({ loadActs: (signal) => addActClips(motion, "/world3d/figures", signal) });

    show();
    await waitUntil(() => answers.length === 1);
    answers[0](new Response(null, { status: 503 }));
    await waitUntil(() => report.mock.calls.length === 1);
    vi.advanceTimersByTime(15_000);
    show();
    await waitUntil(() => answers.length === 2);

    const still = walker.find("hand_r").clone();
    const contact = walker.hero.play("slash");
    const before = walker.go([{ seconds: 0.2 }]);
    answers[1](await readFigure("/world3d/figures/motion-acts.bin"));
    await waitUntil(() => hasFrames(motion, ["slash"]));
    const after = walker.go([{ seconds: 0.6 }]);
    expect(contact).toBeGreaterThan(0.1);
    expect(walker.hero.motion.isActing).toBe(false);
    expect(Math.max(before.jump, after.jump)).toBeLessThan(2);
    expect(walker.find("hand_r").distanceTo(still)).toBeLessThan(0.05);

    expect(walker.hero.play("slash")).toBeCloseTo(contact, 6);
    walker.go([{ seconds: 0.4 }]);
    expect(walker.find("hand_r").distanceTo(still)).toBeGreaterThan(0.2);
    expect(report).toHaveBeenCalledTimes(1);
  });

  it("вихід посеред завантаження скасовує запит без скарг, а наступна сцена бере рухи один раз", async () => {
    const report = vi.spyOn(console, "error").mockReturnValue();
    const signals: AbortSignal[] = [];
    let isStuck = true;
    vi.stubGlobal("fetch", (url: string, { signal }: { signal?: AbortSignal } = {}) => {
      if (!isActs(url)) return readFigure(url);
      signals.push(signal!);
      return isStuck ? new Promise((_, leave) => signal!.addEventListener("abort", () => leave(signal!.reason))) : readFigure(url);
    });
    const kit = new HeroKit("/world3d/figures", [3], true);
    const { motion } = await kit.load(listParts(buildLookFromRecipe(DEFAULT_APPEARANCE)));

    const first = enterScene(kit);
    first.show();
    await waitUntil(() => signals.length === 1);
    first.loading.dispose();
    await waitUntil(() => false, 20);
    expect(signals[0].aborted).toBe(true);
    expect(hasFrames(motion, ["slash"])).toBe(false);

    isStuck = false;
    const size = motion.touches.length;
    enterScene(kit).show();
    await waitUntil(() => hasFrames(motion, ["slash"]));
    const full = motion.touches.length;
    enterScene(kit).show();
    await waitUntil(() => false, 20);
    expect(full).toBeGreaterThan(size);
    expect(motion.touches).toHaveLength(full);
    expect(signals).toHaveLength(2);
    expect(report).not.toHaveBeenCalled();
  });
});

function buildOwnBody() {
  const bones = OWN_BONES.map(({ name }) => Object.assign(new Bone(), { name }));
  const geometry = new BufferGeometry().setAttribute("position", new Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3))
    .setAttribute("skinIndex", new Uint16BufferAttribute(new Array(12).fill(0), 4)).setAttribute("skinWeight", new Float32BufferAttribute([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], 4));
  const mesh = new SkinnedMesh(geometry, new MeshStandardMaterial());
  const scene = new Group().add(bones[0], mesh);
  bones.slice(1).forEach((bone) => bones[0].add(bone));
  mesh.bind(new Skeleton(bones));
  return { scene, animations: [] };
}

/// setTimeout тут підмінено, тож чекаємо обертами циклу подій, а межу тримаємо часом: читання файлу на повільній машині довше.
async function waitUntil(isDone: () => boolean, mostTurns = Infinity) {
  const giveUpAt = process.uptime() + 20;
  for (let turn = 0; turn < mostTurns && !isDone() && process.uptime() < giveUpAt; turn += 1) await new Promise((done) => setImmediate(done));
}

it("модель із файлу стає на поле без рухів дій, а після збою вони доїжджають у ту саму модель", async () => {
  let isBroken = true;
  const rests: (() => void)[] = [];
  vi.stubGlobal("setTimeout", (run: () => void) => rests.push(run));
  vi.stubGlobal("fetch", async (url: string) => {
    if (url.endsWith("goblin.glb")) return new Response(new ArrayBuffer(4));
    return url.endsWith("motion-acts.bin") && isBroken ? new Response(null, { status: 503 }) : readFigure(url);
  });
  vi.spyOn(GLTFLoader.prototype, "parseAsync").mockImplementation(async () => buildOwnBody() as never);
  const { motions } = await new ModelStore(createSharedUniforms(), () => "/goblin.glb").load({ assetId: 7, version: 1 }, 2);
  expect(hasFrames(motions!, ["walk", "death"])).toBe(true);
  await waitUntil(() => rests.length > 0);
  expect(hasFrames(motions!, ["slash"])).toBe(false);
  isBroken = false;
  rests.splice(0).forEach((run) => run());
  await waitUntil(() => hasFrames(motions!, ["slash"]));
  expect(hasFrames(motions!, ["slash", "shieldBlock"])).toBe(true);
});
