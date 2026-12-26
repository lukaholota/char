import { readFileSync } from "node:fs";
import { join } from "node:path";
import { BufferAttribute, BufferGeometry, DataArrayTexture, type DataTexture, type Group, Mesh, Vector3 } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dropUnusedCorners } from "@/components/games/world3d/hero/compile-hero";
import { HeroKit } from "@/components/games/world3d/hero/hero-kit";
import { buildLookFromRecipe } from "@/components/games/world3d/hero/look-from-recipe";
import { listParts, TailoredHero } from "@/components/games/world3d/hero/tailored-hero";
import type { SharedUniforms } from "@/components/games/world3d/world-material";
import { DEFAULT_APPEARANCE } from "@/rules/world3d/appearance";

vi.mock("@/components/games/world3d/hero/hero-textures", () => {
  const load = async () => new DataArrayTexture();
  return { loadClothLayers: load, loadGrain: load, loadHeadShape: load, loadHeadTone: load, loadSkinMaps: load };
});

beforeEach(() => vi.stubGlobal("fetch", async (path: string) => new Response(readFileSync(join(process.cwd(), "public", path)))));
afterEach(() => vi.unstubAllGlobals());

const listShown = (hero: TailoredHero) => hero.root.children.filter(({ type, children }) => type === "Group" && children.length > 4);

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
    if (calls > 50) throw new Error("рівень так і не зібрався");
  }
  expect(calls).toBeGreaterThan(4);
  expect(listShown(hero)).toHaveLength(1);
  hero.dispose();
});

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
  for (let turn = 0; turn < 50 && !growing.level.dispose.length; turn += 1) hero.setDetail(2, 0);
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
    for (let turn = 0; turn < 100 && listShown(hero)[0] === far; turn += 1) {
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
    for (let turn = 0; turn < 100 && listShown(hero)[0] === near; turn += 1) {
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
