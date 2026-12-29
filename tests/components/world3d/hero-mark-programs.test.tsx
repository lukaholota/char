import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DataArrayTexture, Group, Mesh, SkinnedMesh, Texture, type Material, type Object3D } from "three";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { ActorCrew } from "@/components/games/world3d/actors/actor-crew";
import { buildHeroSamples } from "@/components/games/world3d/actors/hero-samples";
import { loadCardMap } from "@/components/games/world3d/hero/card-hair";
import { HeroKit, type Detail } from "@/components/games/world3d/hero/hero-kit";
import { buildLookFromRecipe } from "@/components/games/world3d/hero/look-from-recipe";
import { findCardHair, swapCardHair } from "@/components/games/world3d/hero/strand-detail";
import { listParts, TailoredHero } from "@/components/games/world3d/hero/tailored-hero";
import type { SharedUniforms } from "@/components/games/world3d/world-material";
import type { WorldStage } from "@/components/games/world3d/world-stage";
import type { WorldPerson } from "@/components/games/world3d/actors/people";
import { DEFAULT_APPEARANCE, type HeroRecipe } from "@/rules/world3d/appearance";
import { HORN_SHAPES } from "@/rules/world3d/heroes/species";
import { HAIRSTYLES, type Hairstyle } from "@/rules/world3d/heroes/wardrobe";
import type { WorldActorView } from "@/rules/world3d/protocol";

vi.mock("@/components/games/world3d/hero/hero-textures", () => {
  const load = async () => new DataArrayTexture();
  return { loadClothLayers: load, readGrain: load, buildGrain: (texture: never) => texture, loadHeadShape: load, loadSkinMaps: load, readMarks: async () => ({}), loadHeadTone: async (_root: string, _size: string, _grain: unknown, _most: unknown, findMarks: () => unknown) => Object.assign(new DataArrayTexture(), { userData: { hasMarks: !!findMarks() } }) };
});

/// jsdom не вантажить картинок, а програмі досить самої наявності карти.
vi.mock("@/components/games/world3d/hero/card-hair", async (load) => ({ ...(await load<object>()), loadCardMap: vi.fn(async () => new Texture()) }));

vi.mock("@/components/games/world3d/actors/portrait-figure", () => ({ PortraitFigure: class { root = new Group(); height = 1; setAlert() {} setDown() {} setProne() {} dispose() { this.root.removeFromParent(); } } }));
vi.mock("@/components/games/world3d/actors/actor-label", () => ({ ActorLabel: class { show() {} remove() {} } }));

beforeAll(() => vi.stubGlobal("fetch", async (path: string) => new Response(readFileSync(join(process.cwd(), "public", path)))));
afterAll(() => vi.unstubAllGlobals());

const PLAIN: HeroRecipe = { ...DEFAULT_APPEARANCE, parts: { ...DEFAULT_APPEARANCE.parts, beard: "full" } };
const MARKED: HeroRecipe = {
  ...PLAIN,
  marks: { scars: [{ shape: "cut", place: "brow", side: "left", strength: 1 }, { shape: "burn", place: "jaw", side: "right", strength: 1 }], tattoo: { pattern: "thorns", side: "left", color: "#1c2a33", strength: 1 }, paint: { pattern: "mask", side: "both", color: "#a63a26", strength: 1 }, freckles: 1, moles: 1 },
  otherEye: { side: "left", color: "#d8a04a", kind: "artificial" },
  greying: { hair: 0.4, temples: 0.8, beard: 0.5 },
  hairAccent: { where: "streak", side: "right", color: "#d8d2c6" },
};

async function raiseHero(kit: HeroKit, recipe: HeroRecipe, detail: Detail) {
  const look = buildLookFromRecipe(recipe);
  const hero = new TailoredHero({} as SharedUniforms, await kit.load(listParts(look)), look, () => 0);
  hero.setDetail(detail);
  return hero;
}

/// Усе, від чого в героя залежить окрема програма відеокарти.
function listPrograms(root: Object3D): Set<string> {
  const programs = new Set<string>();
  root.traverse((mesh) => {
    if (!(mesh instanceof Mesh)) return;
    const moves = mesh.geometry.morphAttributes.position?.length ?? 0;
    for (const look of [mesh.material as Material, mesh.customDepthMaterial, mesh.customDistanceMaterial]) if (look) programs.add(JSON.stringify([look.type, look.customProgramCacheKey(), look.defines, look.alphaToCoverage, look.alphaTest > 0, look.transparent, look.side, mesh instanceof SkinnedMesh, moves]));
  });
  return programs;
}

const DRESSED: [string, HeroRecipe][] = [
  ["усі мітки", MARKED],
  ...HORN_SHAPES.map((shape): [string, HeroRecipe] => [`мітки й роги ${shape}`, { ...MARKED, horns: { shape, color: "#1f1a19", broken: "left" } }]),
  ...(["wave", "undercut", "bangs"] as const).map((hair): [string, HeroRecipe] => [`мітки й зачіска ${hair}`, { ...MARKED, parts: { ...MARKED.parts, hair } }]),
];

describe.each<Detail>([0, 1, 2, 3])("на рівні %i герой не приносить жодної нової програми", (detail) => {
  const kit = Object.assign(new HeroKit("/world3d/figures", [detail], false), { hasShownFrame: true });
  let plain: TailoredHero, samples: ReturnType<typeof buildHeroSamples>, warm: Set<string>;
  beforeAll(async () => {
    plain = await raiseHero(kit, PLAIN, detail);
    samples = buildHeroSamples({} as SharedUniforms, plain.root, "light");
    warm = new Set([...listPrograms(plain.root), ...listPrograms(samples.root)]);
  }, 120_000);
  afterAll(() => {
    samples.dispose();
    plain.dispose();
  });

  it.each(DRESSED)("%s", async (_title, recipe) => {
    const hero = await raiseHero(kit, recipe, detail);
    expect([...listPrograms(hero.root)].filter((program) => !warm.has(program))).toEqual([]);
    hero.dispose();
  }, 120_000);
});

describe("зачіски картками", () => {
  const CARD_STYLES = (Object.keys(HAIRSTYLES) as Hairstyle[]).filter((hair) => findCardHair(`hair-${hair}`));
  const listCards = (root: Object3D) => [...listPrograms(root)].filter((program) => program.includes("card-hair"));
  const wear = (hair: Hairstyle, femininity: number): HeroRecipe => ({ ...MARKED, body: { ...MARKED.body, femininity }, parts: { ...MARKED.parts, hair, beard: null } });

  /// Що стоїть у сцені щоразу, як світ збирає шейдери, що показано й що завантажено.
  async function enterField(recipe: HeroRecipe, isEconomy: boolean) {
    const kit = Object.assign(new HeroKit("/world3d/figures", [3], true), { hasShownFrame: true });
    const scene = new Group();
    const warmed: number[] = [];
    const settle = async () => { warmed.push(listCards(scene).length); };
    const stage = { scene, settle, shared: {}, quality: "light", space: { listSurfaces: () => [], listAllSurfaces: () => [] }, lamps: { refreshAround: vi.fn() }, nodes: [], world: { findRoofTop: () => 0 } } as unknown as WorldStage;
    const crew = new ActorCrew({ stage, overlay: {} as HTMLElement, isCalm: true, isEconomy, wake: vi.fn() });
    const view = { key: "pers:1", at: [0, 0, 0], facing: 0, revision: 1, size: "MEDIUM", mode: "walk", look: { ...recipe, model: "bard" }, move: null } as unknown as WorldActorView;
    const person = { name: "Герой", tone: "own", isMine: true, isDown: false, isFighting: false, health: null, conditions: [] } as unknown as WorldPerson;
    const load = vi.spyOn(globalThis, "fetch");
    vi.mocked(loadCardMap).mockClear();
    crew.show([view], new Map([[view.key, person]]), null);
    crew.giveHeroAssets(kit);
    await vi.waitFor(() => expect(crew.find(view.key)!.figureKey).toMatch(/^model:/), 60_000);
    const { figure, figureKey } = crew.find(view.key)!;
    const shown = { cards: listCards(figure.root).length, hair: (JSON.parse(figureKey.slice("model:".length)) as HeroRecipe).parts.hair };
    const asked = [...load.mock.calls.map(([path]) => String(path)), ...vi.mocked(loadCardMap).mock.calls.map(([, name]) => name)].filter((path) => CARD_STYLES.some((hair) => path.includes(`hair-${hair}`)));
    load.mockRestore();
    crew.dispose();
    return { warmed, shown, asked: asked.length };
  }

  it.each([
    ["wave", 0, "ringlets"],
    ["wave", 1, "ringlets"],
    ["undercut", 0, "mane"],
    ["undercut", 1, "bob"],
    ["bangs", 0, "tail"],
    ["bangs", 1, "tail"],
    ["crop", 0, "crop"],
  ] as const)("«Економний» замість %s при жіночності %i показує %s: без нових програм і без файлів карток", async (hair, femininity, expected) => {
    expect(await enterField(wear(hair, femininity), true)).toEqual({ warmed: [0], shown: { cards: 0, hair: expected }, asked: 0 });
  }, 90_000);

  it.each([["wave", 3, 2], ["undercut", 3, 2], ["bangs", 3, 2], ["crop", 0, 0]] as const)("інші рівні гріють картки завжди й показують %s як є", async (hair, cards, asked) => {
    expect(await enterField(wear(hair, 0), false)).toEqual({ warmed: [3], shown: { cards, hair }, asked });
  }, 90_000);

  it.each(CARD_STYLES.flatMap((hair) => [[hair, 0], [hair, 1]] as const))("заміна для %s при жіночності %i — з пасом, без голеної скроні, з тією самою фарбою", (hair, femininity) => {
    const recipe = wear(hair, femininity), swapped = swapCardHair(recipe), name = `hair-${swapped.parts.hair}`;
    expect(Object.keys(HAIRSTYLES)).toContain(swapped.parts.hair);
    expect(findCardHair(name)).toBeNull();
    expect(recipe.parts.hair).toBe(hair);
    const { skin, strands } = buildLookFromRecipe(swapped);
    expect(skin.cover).toBe(1);
    expect(strands[name].dyes).toEqual(buildLookFromRecipe(recipe).strands[`hair-${hair}`].dyes);
    expect(strands[name].dyes).toMatchObject({ share: 0.4, temples: 0.8, accent: { streak: -1 } });
  });
});

it("зразки міток просить лише герой, якому є що ними малювати", async () => {
  const listAsked = async (marks: HeroRecipe["marks"]) => {
    const kit = Object.assign(new HeroKit("/world3d/figures", [3], true), { hasShownFrame: true });
    const look = buildLookFromRecipe({ ...PLAIN, marks }), assets = await kit.load(listParts(look)), ask = vi.fn(assets.ask);
    const hero = new TailoredHero({} as SharedUniforms, { ...assets, ask }, look, () => 0);
    hero.setDetail(3);
    hero.dispose();
    return ask.mock.calls.map(([, , isMarked]) => isMarked);
  };
  expect(await Promise.all([undefined, { freckles: 1, moles: 1 }, { scars: [] }, MARKED.marks].map(listAsked))).toEqual([[false], [false], [false], [true]]);
}, 60_000);

it("зразки, що прийшли до героя, який уже стоїть, малюють узор без перебудови", async () => {
  const kit = new HeroKit("/world3d/figures", [3], true);
  const hero = await raiseHero(kit, MARKED, 3);
  const uniforms: Record<string, { value: unknown }> = {};
  hero.root.traverse((mesh) => {
    const material = mesh instanceof Mesh ? (mesh.material as Material) : null;
    if (!material?.customProgramCacheKey().includes("head")) return;
    material.onBeforeCompile({ uniforms, vertexShader: "", fragmentShader: "" } as never, {} as never);
  });
  const drawn = { ...uniforms }, bare = uniforms.uTone.value;
  expect(drawn.uMarked.value).toBe(false);

  Object.assign(kit, { hasShownFrame: true });
  hero.setDetail(3);
  await vi.waitFor(() => expect(drawn.uMarked.value).toBe(true));
  expect(drawn.uTone.value).not.toBe(bare);
  expect(drawn.uTone.value).toMatchObject({ userData: { hasMarks: true } });
  hero.dispose();
}, 60_000);
