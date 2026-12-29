import { readFileSync } from "node:fs";
import { join } from "node:path";
import { BufferAttribute, BufferGeometry, DataArrayTexture, type DataTexture, type Group, Mesh, SkinnedMesh, Vector3 } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { forgetHeroAssets, HeroFigure, loadHeroAssets } from "@/components/games/world3d/actors/hero-figure";
import { dropUnusedCorners } from "@/components/games/world3d/hero/compile-hero";
import { EyeGaze } from "@/components/games/world3d/hero/eye-gaze";
import { EXPRESSIONS, FaceMotion } from "@/components/games/world3d/hero/face-motion";
import { HeroKit, type Detail } from "@/components/games/world3d/hero/hero-kit";
import type { OpenMorphs } from "@/components/games/world3d/hero/hero-library";
import { buildLookFromRecipe } from "@/components/games/world3d/hero/look-from-recipe";
import { listParts, TailoredHero } from "@/components/games/world3d/hero/tailored-hero";
import type { SharedUniforms } from "@/components/games/world3d/world-material";
import { DEFAULT_APPEARANCE } from "@/rules/world3d/appearance";
import { listSpecies } from "@/rules/world3d/heroes/species";
import { OUTFITS } from "@/rules/world3d/heroes/wardrobe";

vi.mock("@/components/games/world3d/hero/hero-textures", () => {
  const load = async () => new DataArrayTexture();
  return { loadClothLayers: load, readGrain: load, buildGrain: (texture: never) => texture, loadHeadShape: load, loadHeadTone: load, loadSkinMaps: load };
});

beforeEach(() => vi.stubGlobal("fetch", async (path: string) => new Response(readFileSync(join(process.cwd(), "public", path)))));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const listShown = (hero: TailoredHero) => hero.root.children.filter(({ type, children }) => type === "Group" && children.some((mesh) => mesh instanceof SkinnedMesh));

it("докладніший рівень збирається уривками, а герой увесь час стоїть у наявному", async () => {
  const kit = new HeroKit("/world3d/figures", [2, 3], true);
  const look = buildLookFromRecipe(DEFAULT_APPEARANCE);
  const assets = await kit.load(listParts(look));
  const hero = new TailoredHero({} as SharedUniforms, assets, look, () => 0);
  hero.setDetail(3);
  const [far] = listShown(hero);
  expect(far).toBeDefined();

  hero.setDetail(2, 0);
  expect(listShown(hero)).toEqual([far]);
  await vi.waitFor(() => expect(assets.grades.has(2)).toBe(true), 5000);

  let calls = 0;
  while (listShown(hero)[0] === far) {
    expect(listShown(hero)).toHaveLength(1);
    hero.setDetail(2, 0);
    hero.update({ spot: new Vector3(), yaw: 0, speed: 0, lookAt: null }, new Vector3(), 1 / 60);
    calls += 1;
    if (calls > 5000) throw new Error("рівень так і не зібрався");
  }
  expect(calls).toBeGreaterThan(4);
  expect(listShown(hero)).toHaveLength(1);
  hero.dispose();
});

it("поки не його черга, герой нічого не збирає, а готовий рівень показує одразу", async () => {
  const kit = new HeroKit("/world3d/figures", [2, 3], true);
  const look = buildLookFromRecipe(DEFAULT_APPEARANCE);
  const assets = await kit.load(listParts(look));
  const hero = new TailoredHero({} as SharedUniforms, assets, look, () => 0);
  expect(hero.setDetail(3)).toBe(false);
  const [far] = listShown(hero);
  hero.setDetail(2, -1);
  await vi.waitFor(() => expect(assets.grades.has(2)).toBe(true), 5000);
  expect(hero.setDetail(2, -1)).toBe(true);
  expect(listShown(hero)).toEqual([far]);
  const inside = hero as unknown as { growing: unknown };
  expect(inside.growing === null).toBe(true);
  expect(hero.setDetail(2, 0)).toBe(true);
  const { growing } = inside;
  expect(growing === null).toBe(false);
  expect(hero.setDetail(2, -1)).toBe(true);
  expect(inside.growing === growing).toBe(true);
  expect(hero.setDetail(2)).toBe(false);
  expect(listShown(hero)[0]).not.toBe(far);
  expect(hero.setDetail(3, -1)).toBe(false);
  expect(listShown(hero)[0]).toBe(far);
  hero.dispose();
});

it("новий герой видимий одразу, навіть коли черга будувати не його", async () => {
  const kit = new HeroKit("/world3d/figures", [2, 3], true);
  await kit.load(listParts(buildLookFromRecipe(DEFAULT_APPEARANCE)));
  const draw = (figure: HeroFigure, distance: number) => figure.update({ spot: new Vector3(), yaw: 0, speed: 0, lookAt: null, camera: new Vector3(0, 0, distance), cameraPitch: 0 }, new Vector3(), 1 / 60);
  const stand = () => new HeroFigure({} as SharedUniforms, kit, DEFAULT_APPEARANCE, () => 0, 0, "light");
  const first = stand();
  draw(first, 3);
  draw(first, 3);
  const late = stand();
  draw(late, 6);
  const heroOf = (figure: HeroFigure) => (figure as unknown as { hero: TailoredHero }).hero;
  expect(listShown(heroOf(late))).toHaveLength(1);
  [first, late].forEach((figure) => figure.dispose());
  kit.dispose();
});

it.each(listSpecies())("%s збирається в кожному вбранні, навіть коли воно ховає всю шкіру", async (species) => {
  const kit = new HeroKit("/world3d/figures", [2, 3], true);
  for (const { parts } of Object.values(OUTFITS)) {
    const look = buildLookFromRecipe({ ...DEFAULT_APPEARANCE, parts: { ...DEFAULT_APPEARANCE.parts, ...parts }, body: { ...DEFAULT_APPEARANCE.body, species } });
    const assets = await kit.load(listParts(look));
    assets.ask(2);
    await vi.waitFor(() => expect(assets.grades.has(2)).toBe(true), 5000);
    const hero = new TailoredHero({} as SharedUniforms, assets, look, () => 0);
    hero.setDetail(2);
    expect(listShown(hero)).toHaveLength(1);
    hero.dispose();
  }
}, 60_000);

it("вихід посеред збирання звільняє вже зроблені сітки", async () => {
  const kit = new HeroKit("/world3d/figures", [2, 3], true);
  const look = buildLookFromRecipe(DEFAULT_APPEARANCE);
  const assets = await kit.load(listParts(look));
  const hero = new TailoredHero({} as SharedUniforms, assets, look, () => 0);
  hero.setDetail(3);
  assets.ask(2);
  await vi.waitFor(() => expect(assets.grades.has(2)).toBe(true), 5000);
  hero.setDetail(2, 0);
  const { growing } = hero as unknown as { growing: { level: { dispose: unknown[] } } };
  for (let turn = 0; turn < 5000 && !growing.level.dispose.length; turn += 1) hero.setDetail(2, 0);
  const drop = vi.fn();
  expect(growing.level.dispose.length).toBeGreaterThan(0);
  growing.level.dispose.push(drop);
  hero.dispose();
  expect(drop).toHaveBeenCalledOnce();
});

it("зайві точки не йдуть у відеопамʼять, а трикутники лишаються тими самими", () => {
  const geometry = new BufferGeometry()
    .setAttribute("position", new BufferAttribute(Float32Array.from({ length: 21 }, (_, at) => at), 3))
    .setAttribute("shade", new BufferAttribute(Uint8Array.from([0, 10, 20, 30, 40, 50, 60]), 1, true))
    .setIndex([6, 2, 4, 4, 2, 5]);
  const listCorners = () => [...geometry.index!.array].map((corner) => [geometry.attributes.position.getX(corner), geometry.attributes.shade.getX(corner)]);
  const before = listCorners();
  dropUnusedCorners(geometry);
  expect(listCorners()).toEqual(before);
  expect(geometry.attributes.position.count).toBe(4);
  expect(geometry.index!.array).toBeInstanceOf(Uint16Array);
});

describe("відеопамʼять рівнів", () => {
  const listLevels = (hero: TailoredHero) => [...(hero as unknown as { levels: Map<number, unknown> }).levels.keys()].sort();
  const bring = async (count = 1, isLight = false) => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
    const details = isLight ? ([2, 3] as const) : ([1, 2, 3] as const);
    const kit = new HeroKit("/world3d/figures", details, isLight);
    const look = buildLookFromRecipe(DEFAULT_APPEARANCE);
    const assets = await kit.load(listParts(look));
    details.forEach(assets.ask);
    await vi.waitFor(() => expect(assets.grades.size).toBe(details.length), 10_000);
    return { kit, assets, heroes: Array.from({ length: count }, () => new TailoredHero({} as SharedUniforms, assets, look, () => 0)) };
  };
  const watchFreed = (hero: TailoredHero) => {
    const freed = vi.fn();
    listShown(hero)[0].traverse((mesh) => { if (mesh instanceof Mesh) mesh.geometry.addEventListener("dispose", freed); });
    return freed;
  };
  afterEach(() => vi.useRealTimers());

  it("лишає поточний рівень і щойно покинутий, решту звільняє через 30 секунд", async () => {
    const { heroes: [hero] } = await bring();
    hero.setDetail(3);
    const far = watchFreed(hero);
    ([2, 1] as const).forEach((detail) => { vi.advanceTimersByTime(1); hero.setDetail(detail); });
    const near = watchFreed(hero);
    vi.advanceTimersByTime(29_000);
    expect(far).not.toHaveBeenCalled();
    vi.advanceTimersByTime(2000);
    expect(far.mock.calls.length).toBeGreaterThan(3);
    expect(listLevels(hero)).toEqual([1, 2]);

    for (let crossing = 0; crossing < 20; crossing += 1) {
      hero.setDetail(crossing % 2 ? 1 : 2);
      vi.advanceTimersByTime(8000);
    }
    expect(near).not.toHaveBeenCalled();
    hero.dispose();
  });

  it("стрибок камери здалеку одразу повертає той самий докладний рівень", async () => {
    const { heroes: [hero] } = await bring();
    hero.setDetail(1);
    const [near] = listShown(hero);
    vi.advanceTimersByTime(1);
    hero.setDetail(3);
    vi.advanceTimersByTime(60_000);
    hero.setDetail(1, 0);
    expect(listShown(hero)).toEqual([near]);
    hero.dispose();
  });

  it("часті переходи не відкладають звільнення, а після повернення рівень збирається без порожнього кадру", async () => {
    const { kit, heroes: [hero] } = await bring();
    hero.setDetail(1);
    const near = watchFreed(hero);
    for (let crossing = 0; crossing < 9; crossing += 1) {
      hero.setDetail(crossing % 2 ? 3 : 2);
      vi.advanceTimersByTime(5000);
    }
    hero.setDetail(3);
    vi.advanceTimersByTime(31_000);
    expect(near.mock.calls.length).toBeGreaterThan(3);
    expect(listLevels(hero)).toEqual([2, 3]);

    const [far] = listShown(hero);
    for (let turn = 0; turn < 5000 && listShown(hero)[0] === far; turn += 1) {
      hero.setDetail(1, 0);
      expect(listShown(hero)).toHaveLength(1);
    }
    expect(listShown(hero)[0]).not.toBe(far);
    expect(listLevels(hero)).toEqual([1, 3]);
    hero.dispose();
    kit.dispose();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("телефон: понад межу геометрії покинутий рівень звільняється одразу, до межі лишається", async () => {
    const { kit, assets: { meshes }, heroes: [hero] } = await bring(1, true);
    const weigh = () => {
      const geometries = new Set<BufferGeometry>(), spots = new Set<DataTexture>();
      const { levels } = hero as unknown as { levels: Map<number, { group: Group }> };
      levels.forEach(({ group }) => group.traverse((mesh) => {
        if (!(mesh instanceof Mesh)) return;
        geometries.add(mesh.geometry);
        if (!("seeds" in mesh.geometry.attributes)) return;
        const shader = { uniforms: {} as { uSpots: { value: DataTexture } }, vertexShader: "", fragmentShader: "" };
        mesh.material.onBeforeCompile(shader);
        spots.add(shader.uniforms.uSpots.value);
      }));
      const arrays = [...geometries].flatMap(({ attributes, index }) => [...Object.values(attributes), ...(index ? [index] : [])].map(({ array }) => array.byteLength));
      return [...arrays, ...[...spots].map(({ image }) => image.data!.byteLength)].reduce((sum, bytes) => sum + bytes, 0);
    };
    hero.setDetail(3);
    const farFreed = watchFreed(hero);
    vi.advanceTimersByTime(1);
    hero.setDetail(2);
    expect(meshes.bytes).toBe(weigh());

    const others = meshes.most - meshes.bytes;
    meshes.bytes += others;
    hero.setDetail(2);
    expect(listLevels(hero)).toEqual([2, 3]);
    meshes.bytes += 1;
    hero.setDetail(2);
    expect(listLevels(hero)).toEqual([2]);
    expect(farFreed.mock.calls.length).toBeGreaterThan(3);
    expect(meshes.bytes).toBe(weigh() + others + 1);

    meshes.bytes = meshes.most + 1;
    const [near] = listShown(hero);
    for (let swing = 0; swing < 5; swing += 1) {
      hero.setDetail(3);
      vi.advanceTimersByTime(7000);
      hero.setDetail(3);
      expect(listShown(hero)[0] === near).toBe(true);
      hero.setDetail(2);
    }
    vi.advanceTimersByTime(8000);
    for (let turn = 0; turn < 5000 && listShown(hero)[0] === near; turn += 1) {
      hero.setDetail(3, 0);
      expect(listShown(hero)).toHaveLength(1);
    }
    expect(listLevels(hero)).toEqual([3]);
    meshes.bytes = meshes.most;
    hero.setDetail(2);
    expect(listLevels(hero)).toEqual([2]);

    meshes.bytes = weigh();
    hero.setDetail(3);
    expect(listLevels(hero)).toEqual([2, 3]);
    expect(meshes.bytes).toBe(weigh());
    hero.dispose();
    expect(meshes.bytes).toBe(0);
    kit.dispose();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("гола шкіра одна на всі рівні, а сітка ока здалеку рідша", async () => {
    const { heroes: [hero] } = await bring();
    const listMeshes = (detail: 1 | 2 | 3) => {
      vi.advanceTimersByTime(100);
      hero.setDetail(detail);
      return listShown(hero)[0].children.filter((mesh) => mesh instanceof Mesh).map(({ geometry }) => geometry as BufferGeometry);
    };
    const [near, middle, far] = ([1, 2, 3] as const).map(listMeshes);
    const shared = near.filter((geometry) => middle.includes(geometry) && far.includes(geometry));
    expect(shared).toHaveLength(1);
    const countEyeCorners = (level: BufferGeometry[]) => level.find(({ attributes }) => "eyeCenter" in attributes)!.attributes.position.count;
    expect(countEyeCorners(middle)).toBeLessThan(countEyeCorners(near) / 3);

    const freed = vi.fn();
    shared[0].addEventListener("dispose", freed);
    vi.advanceTimersByTime(31_000);
    expect(listLevels(hero)).toEqual([2, 3]);
    expect(freed).not.toHaveBeenCalled();
    hero.dispose();
    expect(freed).toHaveBeenCalledOnce();
  });

  it("звільнення рівня чи всього героя не чіпає ні сусіда, ні спільних карт", async () => {
    const { kit, assets, heroes: [gone, near] } = await bring(2);
    const freedMaps = vi.fn();
    [assets.cloth.value, assets.heads.shape.value, assets.heads.tone.value, assets.skin.body.value, assets.spread].forEach((map) => map.addEventListener("dispose", freedMaps));
    [gone, near].forEach((hero) => hero.setDetail(1));
    const [goneFreed, nearFreed] = [watchFreed(gone), watchFreed(near)];
    ([2, 3] as const).forEach((detail) => { vi.advanceTimersByTime(1); gone.setDetail(detail); });
    vi.advanceTimersByTime(31_000);
    gone.dispose();
    expect(goneFreed).toHaveBeenCalled();
    expect(nearFreed).not.toHaveBeenCalled();
    expect(freedMaps).not.toHaveBeenCalled();
    near.dispose();
    kit.dispose();
    expect(nearFreed).toHaveBeenCalled();
    expect(freedMaps).toHaveBeenCalledTimes(5);
  });
});

/// Одяг і зброя міміки не стосуються, а збирати їх на рівні 0 найдовше.
const BARE_HERO = { ...DEFAULT_APPEARANCE, slots: { main: null, off: null }, parts: { hair: null, beard: null, torso: null, legs: null, feet: null, arms: null, shoulders: null, cloak: null, helm: null } };
const listMoods = (hero: TailoredHero) => {
  const moods: { moves: boolean; turns: boolean }[] = [];
  hero.root.traverse((mesh) => { if (mesh instanceof Mesh && mesh.geometry.morphAttributes.position) moods.push({ moves: mesh.geometry.morphAttributes.position.length > 0, turns: Boolean(mesh.geometry.morphAttributes.normal) }); });
  return moods;
};

/// Рівень 3 замість справжнього: правила залежать від номера рівня, а збирати найгрубіший швидше.
async function openFace(detail: Detail) {
  const kit = new HeroKit("/world3d/figures", [3], false);
  const look = { ...buildLookFromRecipe(BARE_HERO), strands: {} };
  const assets = await kit.load(listParts(look));
  const grade = assets.grades.get(3)!;
  const grades = new Map([[detail, grade]]);
  const hero = new TailoredHero({} as SharedUniforms, { ...assets, grades }, look, () => 0);
  hero.setDetail(detail);
  const expressions = { step: 1e-4, ids: Uint32Array.of(0), moves: Int16Array.of(10, 0, 0), morphs: { smile: [0, 1] } } as unknown as OpenMorphs;
  return { hero, bringMoods: () => grades.set(detail, { ...grade, expressions }), close: () => (hero.dispose(), kit.dispose()) };
}

it("міміка, що дійшла після першого кадру, перезбирає рівень один раз, рухає його нормалі й звільняє старий", async () => {
  const { hero, bringMoods, close } = await openFace(0);
  const [plain] = listShown(hero);
  const freed = vi.fn();
  plain.traverse((mesh) => { if (mesh instanceof Mesh) mesh.geometry.addEventListener("dispose", freed); });
  expect(listMoods(hero)).toEqual([]);

  bringMoods();
  for (let turn = 0; turn < 5000 && listShown(hero)[0] === plain; turn += 1) {
    hero.setDetail(0, 0);
    expect(listShown(hero)).toHaveLength(1);
  }
  const [lively] = listShown(hero);
  expect(lively).not.toBe(plain);
  expect(listMoods(hero)).toEqual([{ moves: true, turns: true }]);
  expect(freed).toHaveBeenCalled();
  hero.setDetail(0);
  expect(listShown(hero)).toEqual([lively]);
  close();
});

it("міміка рівня 1 нормалей не рухає: зблизька різниці не видно, а памʼяті вдвічі менше", async () => {
  const { hero, bringMoods, close } = await openFace(1);
  bringMoods();
  hero.setDetail(1);
  expect(listMoods(hero)).toEqual([{ moves: true, turns: false }]);
  close();
});

it.each([true, false])("у спокійному режимі герой, що просто стоїть, не водить очима й не кліпає; спокійно: %s", async (isCalm) => {
  const [turnEyes, moveFace] = [vi.spyOn(EyeGaze.prototype, "update"), vi.spyOn(FaceMotion.prototype, "update")];
  const kit = new HeroKit("/world3d/figures", [3], false);
  await kit.load(listParts(buildLookFromRecipe(BARE_HERO)));
  const figure = new HeroFigure({} as SharedUniforms, kit, BARE_HERO, () => 0, 0, "high", isCalm);
  const [turned, shut]: [number[], number[]] = [[], []];
  for (let frame = 0; frame < 900; frame += 1) {
    figure.update({ spot: new Vector3(), yaw: 0, speed: 0, lookAt: null, camera: new Vector3(0, 1, 1), cameraPitch: 0 }, new Vector3(), 1 / 60);
    const [gaze, face] = [turnEyes.mock.instances[0] as unknown as EyeGaze, moveFace.mock.instances[0] as unknown as FaceMotion];
    turned.push(Math.hypot(gaze.turn.aside, gaze.turn.up));
    shut.push(face.shares[EXPRESSIONS.indexOf("blink")]);
  }
  expect(Math.max(...turned) < 0.001).toBe(isCalm);
  expect(Math.max(...shut) < 0.5).toBe(isCalm);
  figure.dispose();
  kit.dispose();
}, 15_000);

it.each([
  ["телефон", "light", "head/human-morphs-2", []],
  ["ПК", "high", "head/human-expressions-1", ["head/human-expressions-1"]],
] as const)("сцена, герой упритул до камери, %s: міміку близького плану просить лише ПК", async (_, quality, nearest, moods) => {
  const asked = vi.fn();
  vi.stubGlobal("fetch", async (path: string) => (asked(path.replace("/world3d/figures/", "").replace(".bin", "")), new Response(readFileSync(join(process.cwd(), "public", path)))));
  const kit = await loadHeroAssets(quality);
  await kit.load(listParts(buildLookFromRecipe(BARE_HERO)));
  await kit.loadActs();
  const figure = new HeroFigure({} as SharedUniforms, kit, BARE_HERO, () => 0, 0, quality);
  const listAsked = () => asked.mock.calls.map(([name]) => name as string);
  const showFrame = () => figure.update({ spot: new Vector3(), yaw: 0, speed: 0, lookAt: null, camera: new Vector3(0, 1, 1), cameraPitch: 0 }, new Vector3(), 1 / 60);
  await vi.waitFor(() => (showFrame(), expect(listAsked()).toContain(nearest)), 10_000);
  for (let frame = 0; frame < 30; frame += 1) {
    showFrame();
    await new Promise((done) => setTimeout(done));
  }
  expect(listAsked().filter((name) => name.includes("expressions"))).toEqual(moods);
  figure.dispose();
  forgetHeroAssets();
}, 20_000);
