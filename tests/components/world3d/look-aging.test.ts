import { Color } from "three";
import { describe, expect, it } from "vitest";
import { buildLookFromRecipe } from "@/components/games/world3d/hero/look-from-recipe";
import { DEFAULT_APPEARANCE, type HeroRecipe } from "@/rules/world3d/appearance";
import { parseHeroAppearance } from "@/rules/world3d/parse-appearance";
import { copyCategory, hasCategoryChanged, setAge } from "@/rules/world3d/workshop/look-categories";

const styleHero = (age: number, body: Partial<HeroRecipe["body"]> = {}, rest: Partial<HeroRecipe> = {}): HeroRecipe => ({ ...DEFAULT_APPEARANCE, styling: 2, ...rest, body: { ...DEFAULT_APPEARANCE.body, ...body, build: { ...DEFAULT_APPEARANCE.body.build, ...body.build, age } } });
const readLight = (color: string) => new Color(color).getHSL({ h: 0, s: 0, l: 0 }, "srgb").l;
const readSaturation = (color: string) => { const { r, g, b } = new Color(color); return 1 - Math.min(r, g, b) / Math.max(r, g, b); };
const readDistance = (one: string, other: string) => { const [a, b] = [new Color(one), new Color(other)]; return Math.hypot(a.r - b.r, a.g - b.g, a.b - b.b); };
const buildAgeFacts = (recipe: HeroRecipe) => { const { build, morphs, skin: { brow: _, ...skin } } = buildLookFromRecipe(recipe); return { build, morphs, skin }; };

describe("вік героя", () => {
  it("сивина сивить голову кентавра, а масть лишає", () => {
    const buildCentaur = (rest = {}) => buildLookFromRecipe(styleHero(0.7, { species: "centaur" }, rest));
    const plain = buildCentaur(), greyed = buildCentaur({ greying: { hair: 0.6, temples: 1, beard: 1 } });
    expect(greyed.dyes!.pelt).toBe(plain.dyes!.pelt);
    expect(greyed.skin.hair).not.toBe(plain.skin.hair);
  });

  it("збереженому герою новий вік нічого не додає", () => {
    expect(buildAgeFacts({ ...styleHero(0.5), styling: undefined }).morphs.old ?? 0).toBe(0);
    const saved = buildLookFromRecipe({ ...styleHero(1), styling: undefined });
    expect([saved.build.muscle, saved.skin.marks, saved.eyes.isAwake]).toEqual([DEFAULT_APPEARANCE.body.build.muscle, undefined, false]);
  });

  it("у вісімнадцять гладша шкіра, у сімдесят зморшки, плями й слабше тіло", () => {
    const [young, grown, old] = [0, 0.5, 1].map((age) => buildLookFromRecipe(styleHero(age)));
    expect(young.skin.relief).toBeLessThan(grown.skin.relief);
    expect(young.morphs.cheeks_full ?? 0).toBeGreaterThan((grown.morphs.cheeks_full ?? 0) + 0.3);
    expect([young.skin.folds, old.skin.folds]).toEqual([0, expect.any(Number)]);
    expect(old.skin.folds).toBeGreaterThan(grown.skin.folds ?? 0);
    expect([young.skin.old, grown.skin.old, old.skin.old]).toEqual([0, expect.any(Number), 2]);
    expect(grown.skin.old).toBeGreaterThan(0.35);
    expect(grown.skin.old).toBeLessThan(0.5);
    expect(old.skin.marks?.moles).toBeGreaterThan(0.3);
    expect(old.build.muscle).toBeLessThan(grown.build.muscle);
    expect(old.build.proportions).toBeLessThan(grown.build.proportions);
  });

  it("вісімнадцять, сорок і сімдесят різняться шкірою, губами й бровами, а не лише лініями", () => {
    for (const femininity of [0, 1]) {
      const [young, grown, old] = [0, 0.5, 1].map((age) => buildLookFromRecipe(setAge(styleHero(0.5, { femininity }), age)));
      const readBrowWidth = (look: typeof old) => Object.entries(look.strands).find(([pack]) => pack.startsWith("brows"))![1].width;
      expect(grown.skin.folds).toBeGreaterThan(0.5);
      expect(readLight(young.skin.skin)).toBeGreaterThan(readLight(grown.skin.skin) + 0.02);
      expect(old.skin.folds).toBeGreaterThan(1.5);
      expect(readSaturation(old.skin.skin)).toBeLessThan(readSaturation(grown.skin.skin) - 0.05);
      expect(readDistance(old.skin.lips, old.skin.skin)).toBeLessThan(readDistance(young.skin.lips, young.skin.skin) * 0.75);
      expect(readLight(old.skin.brow)).toBeGreaterThan(readLight(grown.skin.brow) + 0.15);
      if (femininity) expect(readBrowWidth(old)).toBeLessThan(readBrowWidth(grown));
      else expect(readBrowWidth(old)).toBeGreaterThan(readBrowWidth(grown));
    }
  });

  it("збережений герой старіє по-новому лише тоді, коли гравець сам рушив вік", () => {
    const saved = { ...styleHero(0.5), styling: undefined }, moved = setAge(saved, 1);
    expect(buildLookFromRecipe(saved).skin.folds).toBe(0);
    expect(buildLookFromRecipe(moved).skin.folds).toBeGreaterThan(1.5);
    expect(buildLookFromRecipe(moved).eyes.isAwake).toBe(false);
    expect(parseHeroAppearance(moved)).toEqual(expect.objectContaining({ aging: 2 }));
    expect(hasCategoryChanged(copyCategory(moved, saved, "figure"), saved, "figure")).toBe(false);
    expect(buildLookFromRecipe(copyCategory(moved, saved, "figure")).skin.folds).toBe(0);
  });

  it("збереженого сорокарічного з лишком повзунок теж робить сивим", () => {
    expect(setAge({ ...styleHero(0.55), styling: undefined }, 1).greying?.hair).toBeGreaterThan(0.8);
  });

  it("очі ширші лише в нового дворфа", () => {
    const readEyes = (styling?: 2) => buildLookFromRecipe({ ...styleHero(0.5, { species: "dwarf" }), styling }).morphs.eyes_big ?? 0;
    expect(readEyes(2)).toBeGreaterThan(readEyes() + 0.2);
  });

  it("повзунок зморшок головніший за вік", () => {
    expect(buildLookFromRecipe(styleHero(1, {}, { morphs: { old: 0.2 } })).morphs.old).toBe(0.2);
  });
});

it("«Скинути» в обличчі повертає збереженому герою його погляд", () => {
  const saved = { ...styleHero(0.5), styling: undefined }, isAwakeAfterReset = (now: HeroRecipe) => buildLookFromRecipe(copyCategory(now, saved, "head")).eyes.isAwake;
  expect(hasCategoryChanged(saved, saved, "head")).toBe(false);
  expect(isAwakeAfterReset({ ...saved, morphs: { smile: 1 } })).toBe(false);
  expect(isAwakeAfterReset(styleHero(0.5))).toBe(false);
});

it("брови трохи темніші за волосся й сивіють разом із ним", () => {
  const readBrow = (recipe: HeroRecipe) => readLight(buildLookFromRecipe(recipe).skin.brow);
  for (const hair of ["#17110e", "#8a4a26", "#c9a86a"]) for (const femininity of [0, 1]) {
    const [brow, light] = [readBrow(styleHero(0.5, { hair, femininity })), readLight(hair)];
    expect(brow).toBeGreaterThan(light * 0.7);
    expect(brow).toBeLessThan(light + 0.12);
  }
  const dark = styleHero(0.5, { hair: "#17110e" });
  expect(readBrow({ ...dark, greying: { hair: 0.9, temples: 1, beard: 1 } })).toBeGreaterThan(readBrow(dark) + 0.25);
});

describe("рельєф тіла", () => {
  const readDefinition = (muscle: number, { femininity = 0, weight = 0.42, age = 0.5 } = {}) =>
    buildLookFromRecipe(styleHero(age, { femininity, build: { ...DEFAULT_APPEARANCE.body.build, muscle, weight } })).skin.muscle;

  it("видно в мʼязистого, а звичайний герой лишається гладким", () => {
    const strong = readDefinition(0.85);
    expect(strong).toBeGreaterThan(0.7);
    expect(readDefinition(0.6)).toBeLessThan(0.1);
    expect(readDefinition(0.85, { femininity: 1 })).toBeLessThan(strong / 2);
    expect(readDefinition(0.85, { weight: 1.1 })).toBeLessThan(strong / 2);
    expect(readDefinition(0.85, { age: 1 })).toBeLessThan(strong / 2);
    expect(readDefinition(0.85, { age: 0.2 })).toBeGreaterThan(0.7);
  });
});
