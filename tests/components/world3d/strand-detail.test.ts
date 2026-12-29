import { readFileSync, statSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { Color } from "three";
import { expect, it } from "vitest";
import type { Detail } from "@/components/games/world3d/hero/hero-kit";
import { openHeroPack } from "@/components/games/world3d/hero/hero-pack";
import { buildLookFromRecipe } from "@/components/games/world3d/hero/look-from-recipe";
import { findStrandDetail, findStrandFile } from "@/components/games/world3d/hero/strand-detail";
import { DEFAULT_APPEARANCE } from "@/rules/world3d/appearance";
import { listSpecies, type HeroSpecies } from "@/rules/world3d/heroes/species";
import { BEARDS, type Beard, type Hairstyle } from "@/rules/world3d/heroes/wardrobe";

const SHORT_CUTS = ["crop", "quiff", "crest", "ring"] as const satisfies readonly Hairstyle[];
const LIST_OF_BEARDS = Object.keys(BEARDS) as Beard[];
/// Скільки трикутників може мати коротка стрижка з бородою, бровами й віями на кожному рівні.
const CEILINGS = { 1: 55_000, 2: 15_500, 3: 8_500 } as const;

const buildLook = (species: HeroSpecies, femininity: number, hair: Hairstyle | null, beard: Beard | null) =>
  buildLookFromRecipe({ ...DEFAULT_APPEARANCE, body: { ...DEFAULT_APPEARANCE.body, species, femininity }, parts: { ...DEFAULT_APPEARANCE.parts, hair, beard } });

const sizes = new Map<string, { count: number; points: number; whole: number }>();
const readSize = (file: string) => {
  const known = sizes.get(file);
  if (known) return known;
  const bytes = gunzipSync(readFileSync(`public/world3d/figures/strands/${file}.bin`));
  const { count, points, whole } = openHeroPack<{ count: number; points: number; whole: number }>(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
  sizes.set(file, { count, points, whole });
  return { count, points, whole };
};

const countTriangles = (name: string, detail: Detail) => {
  const [file, look] = [findStrandFile(name, detail), findStrandDetail(name, detail)];
  if (!file || !look) return 0;
  const { count, points, whole } = readSize(file);
  const drawn = Math.min(count, Math.round(whole * look.share));
  /// Менші набори брів навмисне кажуть, що заступають більше волосин, ніж є у файлі.
  if (!name.startsWith("brows")) expect(drawn, `${file}: волосин у файлі менше, ніж просить рівень`).toBe(Math.round(whole * look.share));
  return drawn * 2 * ((look.joints ?? points) - 1);
};

it.each([["чоловіка", 0], ["жінки", 1]])("без бороди в %s нема ні пасом, ні фарби під ними", (_, femininity) => {
  for (const species of listSpecies()) {
    const { skin, strands } = buildLook(species, femininity, "long", null);
    expect(skin.beardCover, species).toEqual([0, 0, 0]);
    expect(Object.keys(strands).filter((name) => name.startsWith("beard"))).toEqual([]);
  }
  expect(Math.max(...buildLook("human", femininity, "long", "short").skin.beardCover)).toBeGreaterThan(0.5);
});

it.each(SHORT_CUTS)("коротка зачіска %s з будь-якою бородою вкладається у стелю й дешевшає з відстанню", (hair) => {
  for (const species of listSpecies()) for (const beard of LIST_OF_BEARDS) {
    const names = Object.keys(buildLook(species, 0, hair, beard).strands);
    const [near, middle, far] = ([1, 2, 3] as const).map((detail) => names.reduce((sum, name) => sum + countTriangles(name, detail), 0));
    const label = `${species} ${beard}: ${near} / ${middle} / ${far}`;
    expect(near, label).toBeLessThanOrEqual(CEILINGS[1]);
    expect(middle, label).toBeLessThanOrEqual(CEILINGS[2]);
    expect(far, label).toBeLessThanOrEqual(CEILINGS[3]);
    if (names.length) expect(near > middle && middle > far, label).toBe(true);
  }
});

it.each(["hair-wave", "hair-undercut", "hair-bangs"])("%s картками вкладається у стелю трикутників і ваги, а зблизька й зовсім близько бере той самий файл", (name) => {
  const files = ([0, 1, 2, 3] as const).map((detail) => findStrandFile(name, detail)!);
  expect(files).toEqual([1, 1, 2, 3].map((level) => `${name}-${level}`));
  const packs = files.slice(1).map((file) => {
    const bytes = gunzipSync(readFileSync(`public/world3d/figures/strands/${file}.bin`));
    const pack = openHeroPack<object>(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
    return { index: pack.read("index"), points: pack.read("spots").length / 3 };
  });
  for (const { index, points } of packs) expect(index.reduce((most, corner) => Math.max(most, corner), 0)).toBe(points - 1);
  packs.forEach(({ index }, at) => expect(index.length / 3).toBeLessThanOrEqual([45_000, 6_000, 2_500][at]));
  const bytes = [...files.slice(1).map((file) => `${file}.bin`), `${name}.webp`].reduce((sum, file) => sum + statSync(`public/world3d/figures/strands/${file}`).size, 0);
  expect(bytes).toBeLessThanOrEqual(900_000);
});

it("під барбютом лишаються лише зачіски картками", () => {
  const listHair = (hair: Hairstyle, helm: "knight-helm" | null) => Object.keys(buildLookFromRecipe({ ...DEFAULT_APPEARANCE, helmetVisible: true, parts: { ...DEFAULT_APPEARANCE.parts, hair, helm } }).strands).filter((name) => name.startsWith("hair-"));
  expect(listHair("wave", "knight-helm")).toEqual(["hair-wave"]);
  expect(listHair("bob", "knight-helm")).toEqual([]);
  expect(listHair("bob", null)).toEqual(["hair-bob"]);
});

it("картки мають суцільну підкладку, а поголена скроня — щетину, крізь яку видно шкіру", () => {
  expect(buildLook("human", 1, "wave", null).skin.cover).toBeGreaterThan(1);
  expect(buildLook("human", 0, "undercut", null).skin.cover).toBeLessThan(1);
});

const readScalp = (hair: string, share = 0, cut: Hairstyle = "ringlets") => new Color(buildLookFromRecipe({ ...DEFAULT_APPEARANCE, greying: { hair: share, temples: 0, beard: 0 }, body: { ...DEFAULT_APPEARANCE.body, hair }, parts: { ...DEFAULT_APPEARANCE.parts, hair: cut, helm: null } }).skin.hair);
const readPart = (hair: string, share: number, cut?: Hairstyle) => { const { r, g, b } = readScalp(hair, share, cut).convertLinearToSRGB(); return { tint: 1 - Math.min(r, g, b) / Math.max(r, g, b), light: g }; };

it.each(["ringlets", "wave"] as const)("сива шкіра під проділом (%s) не лишається ні рудою, ні жовтою", (cut) => {
  for (const hair of ["#17120f", "#6a3f24", "#a8431c", "#d8b878"]) {
    expect(readPart(hair, 0.3, cut).tint).toBeLessThan(0.25);
    expect(readPart(hair, 0.6, cut).tint).toBeLessThan(0.15);
  }
});

it("під світлим волоссям проділ світлий, а під темним і на поголеній голові — як був", () => {
  const shadeHair = (hair: string) => new Color(hair).multiplyScalar(0.72).getHexString();
  for (const hair of ["#17120f", "#6a3f24", "#a8431c"]) expect(readScalp(hair).getHexString()).toBe(shadeHair(hair));
  expect(readScalp("#d8b878", 0, "crest").getHexString()).toBe(shadeHair("#d8b878"));
  for (const cut of ["ringlets", "bob", "wave"] as const) expect(readPart("#d8b878", 0, cut).light).toBeGreaterThan(new Color("#d8b878").convertLinearToSRGB().g * 0.95);
});
