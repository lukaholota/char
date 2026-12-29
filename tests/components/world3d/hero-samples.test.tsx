import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DataArrayTexture, InstancedBufferGeometry, Mesh, Texture, WebGLRenderTarget, type Material, type Object3D } from "three";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { buildHeroSamples } from "@/components/games/world3d/actors/hero-samples";
import { EXPRESSIONS } from "@/components/games/world3d/hero/face-motion";
import { HeroKit, type Detail } from "@/components/games/world3d/hero/hero-kit";
import { buildLookFromRecipe } from "@/components/games/world3d/hero/look-from-recipe";
import { listParts, TailoredHero } from "@/components/games/world3d/hero/tailored-hero";
import type { SharedUniforms } from "@/components/games/world3d/world-material";
import { DEFAULT_APPEARANCE, type HeroRecipe } from "@/rules/world3d/appearance";

vi.mock("@/components/games/world3d/hero/hero-textures", () => {
  const load = async () => new DataArrayTexture();
  return { loadClothLayers: load, readGrain: load, buildGrain: (texture: never) => texture, loadHeadShape: load, loadHeadTone: load, loadSkinMaps: load };
});

/// jsdom не вантажить картинок, а програмі досить самої наявності карти.
vi.mock("@/components/games/world3d/hero/card-hair", async (load) => ({ ...(await load<object>()), loadCardMap: async () => new Texture() }));

beforeEach(() => vi.stubGlobal("fetch", async (path: string) => new Response(readFileSync(join(process.cwd(), "public", path)))));
afterEach(() => vi.unstubAllGlobals());

const wear = (hair: HeroRecipe["parts"]["hair"], beard: HeroRecipe["parts"]["beard"]): HeroRecipe => ({ ...DEFAULT_APPEARANCE, parts: { ...DEFAULT_APPEARANCE.parts, hair, beard } });

async function raiseClose(recipe: HeroRecipe, detail: Detail) {
  const kit = Object.assign(new HeroKit("/world3d/figures", [detail], false), { hasShownFrame: true });
  const look = buildLookFromRecipe(recipe);
  const hero = new TailoredHero({} as SharedUniforms, await kit.load(listParts(look)), look, () => 0);
  hero.setDetail(detail);
  return hero;
}

/// Усе, від чого в пасом та обличчя залежить окрема програма відеокарти.
function listPrograms(root: Object3D): string[] {
  const programs = new Set<string>();
  root.traverse((mesh) => {
    if (!(mesh instanceof Mesh)) return;
    const material = mesh.material as Material;
    if (mesh.name !== "face" && !/strand|card/.test(material.customProgramCacheKey())) return;
    const moves = mesh.geometry.morphAttributes.position?.length ?? 0;
    for (const look of [material, mesh.customDepthMaterial, mesh.customDistanceMaterial]) if (look) programs.add(JSON.stringify([look.type, look.customProgramCacheKey(), look.defines, look.alphaToCoverage, look.alphaTest > 0, look.transparent, moves]));
  });
  return [...programs];
}

it.each<["high" | "light", Detail[]]>([["high", [1, 2, 3]], ["light", [2, 3]]])("якість %s: жодна зачіска, борода чи міміка не приносить у гру незібраного шейдера", async (quality, details) => {
  const first = await raiseClose(wear(null, null), 3);
  const samples = buildHeroSamples({} as SharedUniforms, first.root, quality);
  first.root.add(samples.root);
  const warm = listPrograms(first.root);
  expect(warm.filter((program) => program.includes("hero-strand"))).toHaveLength(1);
  expect(warm.filter((program) => program.includes("card-hair"))).toHaveLength(3);
  for (const recipe of [wear("crop", "short"), wear("quiff", "full"), wear("long", null), wear("wave", null), wear("undercut", "short"), wear("bangs", null)]) for (const detail of details) {
    const hero = await raiseClose(recipe, detail);
    expect(warm).toEqual(expect.arrayContaining(listPrograms(hero.root)));
    hero.dispose();
  }
  samples.dispose();
  expect(samples.root.parent).toBeNull();
  first.dispose();
}, 120_000);

it.each<["high" | "light", number]>([["high", EXPRESSIONS.length], ["light", 0]])("якість %s: у голеного героя здалеку зразок міміки має стільки рухів: %i", async (quality, moves) => {
  const first = await raiseClose(wear(null, null), 3);
  const samples = buildHeroSamples({} as SharedUniforms, first.root, quality);
  const face = samples.root.getObjectByName("face") as Mesh | undefined;
  expect(face?.geometry.morphAttributes.position.length ?? 0).toBe(moves);
  samples.dispose();
  first.dispose();
});

/// Скільки трикутників меша відеокарта малює просто зараз.
const countDrawn = ({ geometry }: Mesh) => (Math.min(geometry.index!.count, geometry.drawRange.count) / 3) * (geometry instanceof InstancedBufferGeometry ? geometry.instanceCount : 1);

it.each<[HeroRecipe["parts"]["hair"], HeroRecipe["parts"]["beard"], Detail]>([["long", "full", 0], ["long", "full", 1], ["quiff", "short", 1]])("тінь зачіски %s з бородою %s на рівні %i втричі дешевша за саме волосся", async (hair, beard, detail) => {
  const hero = await raiseClose(wear(hair, beard), detail);
  const casters: Mesh[] = [];
  hero.root.traverse((mesh) => { if (mesh instanceof Mesh && mesh.castShadow && mesh.customDepthMaterial) casters.push(mesh); });
  expect(casters).toHaveLength(beard ? 2 : 1);
  const inShadow = [{ getRenderTarget: () => new WebGLRenderTarget(512, 512) }] as unknown as Parameters<Mesh["onBeforeShadow"]>;
  for (const mesh of casters) {
    const whole = countDrawn(mesh);
    mesh.onBeforeShadow(...inShadow);
    const shade = countDrawn(mesh);
    mesh.onAfterShadow(...inShadow);
    expect(shade).toBeGreaterThan(0);
    expect(shade / whole).toBeLessThanOrEqual(1 / 3);
    expect(countDrawn(mesh)).toBe(whole);
    /// Лампа має шість граней: без відсікання волосся малюється в кожну.
    expect(mesh.frustumCulled).toBe(true);
  }
  hero.dispose();
}, 60_000);
