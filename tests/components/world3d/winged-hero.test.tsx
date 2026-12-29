import { Matrix4, Mesh, Vector3, type Object3D, type Sphere } from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HeroKit, isWings, type Detail } from "@/components/games/world3d/hero/hero-kit";
import { buildLookFromRecipe } from "@/components/games/world3d/hero/look-from-recipe";
import { HeroCarry } from "@/components/games/world3d/hero/tailored-carry";
import { listParts, TailoredHero } from "@/components/games/world3d/hero/tailored-hero";
import type { SharedUniforms } from "@/components/games/world3d/world-material";
import { DEFAULT_APPEARANCE, type HeroRecipe } from "@/rules/world3d/appearance";
import { readSpecies } from "@/rules/world3d/heroes/species";
import { flat, readFigure, Walker } from "./hero-bench";

vi.mock("@/components/games/world3d/hero/hero-textures", async (load) => {
  const { Texture } = await import("three");
  const sendTexture = async () => new Texture();
  return { ...(await load<object>()), loadClothLayers: sendTexture, readGrain: sendTexture, buildGrain: (texture: never) => texture, loadHeadShape: async () => ({}), loadHeadTone: async () => ({}), loadSkinMaps: async () => ({}) };
});
afterEach(() => vi.unstubAllGlobals());

const HEIGHT = readSpecies("aarakocra").heightCm.usual / 100;
const buildRecipe = (patch: Partial<HeroRecipe> = {}, body: Partial<HeroRecipe["body"]> = {}): HeroRecipe => {
  const { build, heightCm } = readSpecies("aarakocra");
  return { ...DEFAULT_APPEARANCE, ...patch, body: { ...DEFAULT_APPEARANCE.body, species: "aarakocra", heightCm: heightCm.usual, ...body, build: { ...DEFAULT_APPEARANCE.body.build, ...build, ...body.build } } };
};

async function raiseWinged(recipe = buildRecipe(), details: Detail[] = [3], isCalm = false) {
  vi.stubGlobal("fetch", readFigure);
  const look = buildLookFromRecipe(recipe);
  const kit = new HeroKit("/world3d/figures", details, true);
  const assets = await kit.load(listParts(look));
  const hero = new TailoredHero({} as SharedUniforms, assets, look, flat, 0, isCalm);
  hero.setDetail(3);
  return { hero, kit, assets, walker: new Walker(hero, flat) };
}

/// Кожна вершина крил там, де її малює відеокарта, відносно стоп героя.
function listFeathers({ rig, root }: TailoredHero) {
  const cloth = listMeshes(root).find(({ geometry }) => geometry.getAttribute("kind"))!.geometry;
  const [spots, bones, shares] = ["position", "skinIndex", "skinWeight"].map((name) => cloth.getAttribute(name));
  const [first, at, bone, matrices] = [rig.findBone("wing_l_0"), new Vector3(), new Matrix4(), rig.skeleton.boneMatrices!];
  return Array.from({ length: spots.count }, (_, corner) => corner).filter((corner) => bones.getX(corner) >= first).map((corner) => {
    const seen = new Vector3();
    for (let k = 0; k < 4; k += 1) seen.addScaledVector(at.fromBufferAttribute(spots, corner).applyMatrix4(bone.fromArray(matrices, bones.getComponent(corner, k) * 16)), shares.getComponent(corner, k));
    return seen;
  });
}
const listMeshes = (root: Object3D) => { const meshes: Mesh[] = []; root.traverse((mesh) => { if (mesh instanceof Mesh) meshes.push(mesh); }); return meshes; };
const measureWings = (hero: TailoredHero) => {
  const spots = listFeathers(hero);
  const across = spots.map(({ x }) => x);
  return { width: Math.max(...across) - Math.min(...across), low: Math.min(...spots.map(({ y }) => y)), high: Math.max(...spots.map(({ y }) => y)) };
};
/// Висота кінців крил кадр за кадром: скільки вони встигають пройти за політ.
function findBeat(walker: Walker, leg: Parameters<Walker["go"]>[0][number]) {
  const tips = Array.from({ length: 60 }, () => {
    walker.go([{ ...leg, seconds: 1 / 30 }]);
    const { hero: { rig } } = walker;
    return rig.findSpot("wing_l_5").y - rig.findSpot("spine_03").y;
  });
  return Math.max(...tips) - Math.min(...tips);
}

describe("крила ааракокри", () => {
  it("складені на землі: у стійці, на ходу й на бігу не ширші за плечі з ліктями", async () => {
    const { hero, walker } = await raiseWinged();
    for (const speed of [0, 1.4, 3.1]) {
      walker.go([{ speed, way: "walk", seconds: 1 }]);
      const { width, low } = measureWings(hero);
      expect(width).toBeLessThan(0.7);
      expect(low).toBeGreaterThan(HEIGHT * 0.3);
    }
  }, 60_000);

  it("складені видно спереду: згин над плечем, край за плечима з обох боків", async () => {
    const { hero, walker } = await raiseWinged();
    walker.go([{ way: "walk", seconds: 1 }]);
    const shoulder = hero.rig.findSpot("upperarm_l");
    const { high, width } = measureWings(hero);
    expect(high).toBeGreaterThan(shoulder.y + 0.08);
    expect(width / 2).toBeGreaterThan(Math.abs(shoulder.x) + 0.08);
  }, 60_000);

  it("розкриваються в повітрі, махають і плавно складаються після посадки", async () => {
    const { hero, walker } = await raiseWinged();
    const folded = measureWings(hero).width;
    walker.go([{ way: "fly", rise: 1.5, seconds: 1 / 30 }]);
    expect(measureWings(hero).width).toBeLessThan(folded * 2);
    walker.go([{ way: "fly", rise: 1.5, seconds: 1 }]);
    expect(measureWings(hero).width).toBeGreaterThan(folded * 2.5);
    const climb = findBeat(walker, { way: "fly", rise: 1.5, seconds: 0 });
    walker.go([{ way: "fly", speed: 3.2, seconds: 2 }]);
    const glide = findBeat(walker, { way: "fly", speed: 3.2, seconds: 0 });
    expect(climb).toBeGreaterThan(glide * 2);
    walker.go([{ way: "walk", seconds: 0.1 }]);
    expect(measureWings(hero).width).toBeGreaterThan(folded * 1.5);
    walker.go([{ way: "walk", seconds: 1 }]);
    expect(measureWings(hero).width).toBeCloseTo(folded, 1);
  }, 60_000);

  it("той, хто вміє літати, але стоїть на землі, тримає крила складеними", async () => {
    const { hero, walker } = await raiseWinged();
    walker.go([{ way: "fly", seconds: 1 }]);
    expect(measureWings(hero).width).toBeLessThan(0.7);
  }, 60_000);

  it("для того, хто просить менше руху, крила лише розкриті чи складені, без маху", async () => {
    const { hero, walker } = await raiseWinged(undefined, undefined, true);
    walker.go([{ way: "fly", rise: 1.5, seconds: 1 / 60 }]);
    expect(measureWings(hero).width).toBeGreaterThan(1.8);
    const legs = { way: "fly", rise: 1.5, seconds: 1 / 30 } as const;
    const { rig } = hero;
    const spots = Array.from({ length: 20 }, () => { walker.go([legs]); return rig.findSpot("wing_l_5").clone().sub(rig.findSpot("spine_03")).applyQuaternion(rig.findTurn("spine_03").clone().invert()); });
    spots.forEach((spot) => expect(spot.distanceTo(spots[0])).toBeLessThan(0.02));
  }, 60_000);

  it.each([[145, 0], [165, 1], [185, 0]])("махом не виходять за межі, за якими камера відсікає героя: %i см", async (heightCm, femininity) => {
    const { walker, hero } = await raiseWinged(buildRecipe({}, { heightCm, build: { ...DEFAULT_APPEARANCE.body.build, femininity } }));
    const { center, radius } = listMeshes(hero.root).find(({ geometry }) => geometry.getAttribute("kind"))!.boundingSphere as Sphere;
    walker.go([{ way: "fly", rise: 1.5, seconds: 1 }]);
    for (let step = 0; step < 30; step += 1) {
      walker.go([{ way: "fly", rise: 1.5, seconds: 1 / 30 }]);
      expect(Math.max(...listFeathers(hero).map((spot) => spot.distanceTo(center)))).toBeLessThan(radius);
    }
  }, 60_000);

  it("на сцені герой виходить без крил, а вони доростають, коли приїдуть", async () => {
    const { hero, kit, assets, walker } = await raiseWinged(undefined, [2, 3]);
    expect(assets.grades.get(3)!.wear.some(({ slot }) => slot === "wings")).toBe(false);
    expect(() => hero.rig.findSpot("wing_l_0")).toThrow();
    void kit.loadActs();
    assets.ask(3);
    await vi.waitFor(() => expect(assets.grades.get(3)!.wear.some(({ slot }) => slot === "wings")).toBe(true), 9000);
    hero.setDetail(3);
    walker.go([{ seconds: 0.1 }]);
    expect(measureWings(hero).width).toBeLessThan(0.7);
  }, 60_000);

  it.each([
    ["greatsword", null, []],
    ["bow", null, []],
    ["mace", "shield", ["mace"]],
    ["staff", null, ["staff"]],
  ])("%s і %s: на спині під крилами нічого, а в руках річ є", async (main, off, shownAtRest) => {
    const { hero: { rig, motion } } = await raiseWinged();
    const place = (pose: "armed" | "rest", hasWings: boolean) => [...new HeroCarry(rig, { main, off } as never, 1, false, undefined, hasWings).placeModels(pose, motion.handsFacts).keys()];
    expect(place("rest", true)).toEqual(shownAtRest);
    expect(place("rest", false)).toContain(off ?? main);
    expect(place("armed", true)).toEqual(off ? [main, off] : [main]);
  }, 60_000);

  it("крила — остання річ у списку одягу, тож їхні кістки не зсувають чужих", () => {
    expect(isWings(buildLookFromRecipe(buildRecipe()).wear.at(-1)!)).toBe(true);
  });
});
