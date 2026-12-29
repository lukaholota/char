import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DataArrayTexture, Mesh, type Object3D } from "three";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { HeroKit } from "@/components/games/world3d/hero/hero-kit";
import { buildLookFromRecipe } from "@/components/games/world3d/hero/look-from-recipe";
import type { Strands } from "@/components/games/world3d/hero/strand-hair";
import { listParts, TailoredHero } from "@/components/games/world3d/hero/tailored-hero";
import type { SharedUniforms } from "@/components/games/world3d/world-material";
import { DEFAULT_APPEARANCE } from "@/rules/world3d/appearance";
import { OUTFITS } from "@/rules/world3d/heroes/wardrobe";

const strands = vi.hoisted((): Strands[] => []);
vi.mock("@/components/games/world3d/hero/strand-hair", async (importOriginal) => {
  const own = await importOriginal<typeof import("@/components/games/world3d/hero/strand-hair")>();
  return { ...own, buildStrands: (...args: Parameters<typeof own.buildStrands>) => (strands.push(args[1]), own.buildStrands(...args)) };
});
vi.mock("@/components/games/world3d/hero/hero-textures", () => {
  const load = async () => new DataArrayTexture();
  return { loadClothLayers: load, readGrain: load, buildGrain: (texture: never) => texture, loadHeadShape: load, loadHeadTone: load, loadSkinMaps: load };
});

beforeEach(() => vi.stubGlobal("fetch", async (path: string) => new Response(readFileSync(join(process.cwd(), "public", path)))));
afterEach(() => vi.unstubAllGlobals());

const HEROES = {
  "довге волосся й плащ": { species: "elf", parts: { ...OUTFITS.bard.parts, hair: "long", beard: null }, details: [3, 2, 1, 0] },
  "довга борода": { species: "dwarf", parts: { ...OUTFITS.wizard.parts, helm: null, hair: "braid", beard: "long" }, details: [3, 2, 1] },
  "лати й шолом": { species: "halfOrc", parts: { ...OUTFITS.knight.parts, hair: "bob", beard: "goatee" }, details: [3, 2, 1] },
} as const;

const print = (array: ArrayBufferView) => `${array.byteLength}:${createHash("sha256").update(new Uint8Array(array.buffer, array.byteOffset, array.byteLength)).digest("hex")}`;

/// Відбитки всіх буферів показаного рівня: точки, нормалі, індекси, міміка, пасма.
function printLevel(root: Object3D): string[] {
  const prints: string[] = [];
  root.traverse((part) => {
    if (!(part instanceof Mesh)) return;
    const { attributes, morphAttributes, index } = part.geometry;
    const arrays = [...Object.entries(attributes), ...Object.entries(morphAttributes).flatMap(([name, list]) => list.map((one) => [name, one] as const)), ...(index ? [["index", index] as const] : [])];
    prints.push(...arrays.map(([name, one]) => `${part.name} ${name} ${print("array" in one ? (one.array as ArrayBufferView) : one.data.array)}`));
  });
  return [...prints, ...strands.map(({ spots, seeds, count }) => `пасма ${count} ${print(spots.image.data as ArrayBufferView)} ${print(seeds)}`)];
}

it.each(Object.entries(HEROES))("%s: кожен рівень, зібраний по кроку, до байта такий самий, як зібраний за раз", async (_, { species, parts, details }) => {
  const look = buildLookFromRecipe({ ...DEFAULT_APPEARANCE, morphs: { nose_long: 0.6 }, parts, body: { ...DEFAULT_APPEARANCE.body, species } });
  const listPrints = async (patience: number) => {
    const kit = new HeroKit("/world3d/figures", details, false);
    Object.assign(kit, { hasShownFrame: true });
    const assets = await kit.load(listParts(look));
    const hero = new TailoredHero({} as SharedUniforms, assets, look, () => 0);
    const levels: string[][] = [];
    let steps = 0;
    for (const detail of details) {
      assets.ask(detail);
      await vi.waitFor(() => expect(assets.grades.has(detail)).toBe(true), 20_000);
      strands.length = 0;
      while (hero.setDetail(detail, patience)) steps += 1;
      levels.push(printLevel(hero.root));
    }
    hero.dispose();
    kit.dispose();
    return { levels, steps };
  };
  const [whole, stepped] = [await listPrints(Infinity), await listPrints(0)];
  expect(whole.steps).toBe(0);
  expect(stepped.steps).toBeGreaterThan(100);
  whole.levels.forEach((level) => ["position", "normal", "index", "пасма"].forEach((name) => expect(level.some((line) => line.includes(name))).toBe(true)));
  expect(new Set(whole.levels.map(String)).size).toBe(details.length);
  expect(stepped.levels).toEqual(whole.levels);
}, 150_000);
