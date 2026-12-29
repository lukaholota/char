import { CAT_EARS, CAT_FACES, CAT_FLUFFS, CAT_PATTERNS } from "@/rules/world3d/heroes/cat-traits";
import { statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { DEFAULT_APPEARANCE, HERO_DYES, HERO_MODELS, listWear, type HeroRecipe } from "@/rules/world3d/appearance";
import { parseHeroAppearance } from "@/rules/world3d/parse-appearance";
import { HEAD_BASES, HEAD_FACES } from "@/rules/world3d/heroes/head-bases";
import { HERO_ITEMS, HERO_POSES } from "@/rules/world3d/heroes/items";
import { ACCENT_PLACES, EYE_KINDS, hasSides, HERO_SIDES, layPattern, layScar, layScarGaps, MARK_PATTERNS, MOST_SCARS, PATTERN_SIDES, SCAR_PLACES, SCAR_SHAPES, type Scar } from "@/rules/world3d/heroes/marks";
import { FACE_SLIDERS, HERO_SPECIES, HORN_SHAPES } from "@/rules/world3d/heroes/species";
import { BEARDS, HAIRSTYLES, WARDROBE, WEAR_SLOTS, readPart } from "@/rules/world3d/heroes/wardrobe";
import { rollLook } from "@/rules/world3d/workshop/roll-look";

const SCARRED: HeroRecipe = { ...DEFAULT_APPEARANCE, marks: { scars: [{ shape: "cut", place: "brow", side: "left", strength: 0.8 }, { shape: "burn", place: "neck", side: "right", strength: 0.35 }] } };
const MARKED: HeroRecipe = {
  ...DEFAULT_APPEARANCE,
  marks: { scars: [{ shape: "cut", place: "brow", side: "left", strength: 0.8 }], tattoo: { pattern: "thorns", side: "right", color: "#1c2a33", strength: 0.9 }, paint: { pattern: "mask", side: "both", color: "#a63a26", strength: 0.5 }, freckles: 0.4, moles: 0.2 },
  otherEye: { side: "left", color: "#d8a04a", kind: "artificial" },
  greying: { hair: 0.3, temples: 0.8, beard: 0.5 },
  hairAccent: { where: "streak", side: "right", color: "#d8d2c6" },
  horns: { shape: "ram", color: "#1f1a19", broken: "left" },
};
const save = (recipe: unknown) => parseHeroAppearance(JSON.parse(JSON.stringify(recipe)));
const wearHorns = (species: HeroRecipe["body"]["species"], horns?: HeroRecipe["horns"], helm: HeroRecipe["parts"]["helm"] = null) => listWear({ ...DEFAULT_APPEARANCE, body: { ...DEFAULT_APPEARANCE.body, species }, parts: { ...DEFAULT_APPEARANCE.parts, helm }, horns }).filter((part) => /horns|helm/.test(part));

describe("мітки в рецепті", () => {
  it("старий рецепт читається без змін, новий переживає збереження", () => {
    expect(JSON.stringify(save(DEFAULT_APPEARANCE))).toBe(JSON.stringify(DEFAULT_APPEARANCE));
    expect(save(SCARRED)).toEqual(SCARRED);
    expect(save(MARKED)).toEqual(MARKED);
  });

  it("незнайома мітка зникає сама, решта героя лишається", () => {
    const made = save({ ...MARKED, marks: { ...MARKED.marks, tattoo: { ...MARKED.marks?.tattoo, pattern: "dragon" } }, horns: { shape: "unicorn" }, otherEye: "blue" });
    expect(made).toEqual({ ...MARKED, marks: { ...MARKED.marks, tattoo: undefined }, horns: undefined, otherEye: undefined });
  });

  it("хибний шрам відпадає сам, а зайві після третього обрізаються", () => {
    const lay = (place: Scar["place"]): Scar => ({ shape: "cut", place, side: "left", strength: 0.5 });
    const readScars = (scars: unknown) => save({ ...SCARRED, marks: { scars } })?.marks?.scars;
    const [brow, lip, nose, jaw] = (["brow", "lip", "nose", "jaw"] as const).map(lay);
    expect(readScars([brow, { ...lip, shape: "claw" }, "nose", { ...jaw, strength: "3" }, nose])).toEqual([brow, nose]);
    expect(readScars([brow, lip, nose, jaw])).toEqual([brow, lip, nose]);
    expect(readScars([{ ...lip, place: "tail" }, brow, lip, nose, jaw])).toEqual([brow, lip, nose]);
    expect(readScars("cut")).toBeUndefined();
  });

  it("помітність поза межами стає крайньою й тримає соті", () => {
    const read = (strength: number) => save({ ...SCARRED, marks: { scars: [{ shape: "cut", place: "lip", side: "left", strength }] } })?.marks?.scars?.[0].strength;
    expect([3, -2, 0.123456].map(read)).toEqual([1, 0, 0.12]);
  });

  it("частка поза межами стає крайньою й тримає соті, а колір приймається лише як #rrggbb", () => {
    const made = save({ ...MARKED, marks: { ...MARKED.marks, scars: [{ shape: "cut", place: "lip", side: "left", strength: 3 }], freckles: -2, moles: 0.123456 }, greying: { hair: 7, temples: -1, beard: 1 / 3 } });
    expect(made?.marks).toMatchObject({ scars: [{ strength: 1 }], freckles: 0, moles: 0.12 });
    expect(made?.greying).toEqual({ hair: 1, temples: 0, beard: 0.33 });
    for (const color of ["red", "#abc", "#1c2a33ff", "#1c2a3g", "url(#a)", 7]) {
      const refused = save({ ...MARKED, marks: { tattoo: { ...MARKED.marks!.tattoo, color } }, otherEye: { ...MARKED.otherEye, color }, hairAccent: { ...MARKED.hairAccent, color }, horns: { ...MARKED.horns, color } });
      expect(refused).toMatchObject({ marks: {}, body: MARKED.body });
      expect([refused?.marks?.tattoo, refused?.otherEye, refused?.hairAccent, refused?.horns]).toEqual([undefined, undefined, undefined, undefined]);
    }
  });

  it("найдовший можливий рецепт — не більш як 2 КБ", () => {
    const findLongest = <Name extends string>(names: Iterable<Name>) => [...names].sort((a, b) => b.length - a.length)[0];
    const findFields = <Facts extends object>(facts: Facts) => Object.keys(facts) as (keyof Facts & string)[];
    const wear = Object.fromEntries(WEAR_SLOTS.map((slot) => [slot, findLongest(findFields(WARDROBE).filter((part) => readPart(part).slot === slot))]));
    const [main, off] = [...HERO_ITEMS].filter((item) => item !== "shield" && item !== "lute").sort((a, b) => b.length - a.length);
    const scar: Scar = { shape: findLongest(SCAR_SHAPES), place: findLongest(SCAR_PLACES), side: findLongest(HERO_SIDES), strength: 0.55 };
    const color = "#a1b2c3", side = findLongest(HERO_SIDES), ink = { pattern: findLongest(MARK_PATTERNS), side: findLongest(PATTERN_SIDES), color, strength: 0.55 };
    const longest = save({
      ...DEFAULT_APPEARANCE, model: findLongest(HERO_MODELS), head: findLongest(HEAD_BASES), face: findLongest(HEAD_FACES), pose: findLongest(HERO_POSES), slots: { main, off }, helmetVisible: false,
      body: { ...DEFAULT_APPEARANCE.body, species: findLongest(findFields(HERO_SPECIES)), femininity: 0.55, build: { muscle: 0.55, weight: 0.55, age: 0.55, proportions: 0.55 } },
      marks: { scars: Array(MOST_SCARS).fill(scar), tattoo: ink, paint: ink, freckles: 0.55, moles: 0.55 },
      otherEye: { side, color, kind: findLongest(EYE_KINDS) }, greying: { hair: 0.55, temples: 0.55, beard: 0.55 }, hairAccent: { where: findLongest(ACCENT_PLACES), side, color }, horns: { shape: findLongest(HORN_SHAPES), color, broken: side },
      cat: { pattern: findLongest(CAT_PATTERNS), color, fluff: findLongest(CAT_FLUFFS), face: findLongest(CAT_FACES), ears: findLongest(CAT_EARS) },
      morphs: Object.fromEntries(findFields(FACE_SLIDERS).map((name) => [name, 0.55])),
      parts: { ...wear, hair: findLongest(findFields(HAIRSTYLES)), beard: findLongest(findFields(BEARDS)) }, dyes: Object.fromEntries(HERO_DYES.map((dye) => [dye, color])),
    });
    expect(longest?.marks?.scars).toHaveLength(MOST_SCARS);
    expect([longest?.marks?.tattoo, longest?.marks?.paint, longest?.marks?.freckles, longest?.marks?.moles, longest?.otherEye, longest?.greying, longest?.hairAccent, longest?.horns, longest?.cat].every(Boolean)).toBe(true);
    expect(Buffer.byteLength(JSON.stringify(longest))).toBeLessThanOrEqual(2048);
  });

  it("кубики міток не дають, а сивину — лише старшому", () => {
    for (let seed = 1; seed <= 40; seed += 1) {
      const { marks, otherEye, greying, hairAccent, horns, body } = rollLook(DEFAULT_APPEARANCE, new Set(), seed);
      expect([marks, otherEye, hairAccent, horns]).toEqual([undefined, undefined, undefined, undefined]);
      expect(Boolean(greying), `вік ${body.build.age}`).toBe(body.build.age > 0.425);
    }
  });
});

describe("де лежить мітка", () => {
  const apply = (rows: number[], [x, y, z]: number[]) => Math.hypot(...[0, 4, 8].map((row) => rows[row] * x + rows[row + 1] * y + rows[row + 2] * z + rows[row + 3]));

  it("правий шрам — дзеркало лівого", () => {
    for (const place of SCAR_PLACES) {
      const [left, right] = (["left", "right"] as const).map((side) => layScar({ shape: "cut", place, side, strength: 1 }));
      expect(right.at).toEqual([-left.at[0], left.at[1]]);
      expect(right.way).toEqual([-left.way[0], left.way[1], -left.way[2], left.way[3]]);
    }
  });

  it("брова не росте на самому рубці, а за сантиметр від нього росте", () => {
    const scar: Scar = { shape: "cut", place: "brow", side: "right", strength: 1 };
    const [rows] = layScarGaps([scar]);
    expect(apply(rows, [-0.038, 0.765, 0.137])).toBeCloseTo(0);
    expect(apply(rows, [-0.0417, 0.777, 0.1383])).toBeLessThan(1);
    expect(apply(rows, [-0.0457, 0.765, 0.1307])).toBeGreaterThan(1);
  });

  it("укус не вистригає бороди: слід лежить під волоссям", () => {
    const bite: Scar = { shape: "bite", place: "jaw", side: "left", strength: 1 };
    expect(layScarGaps([bite, { ...bite, shape: "burn" }])).toHaveLength(1);
    expect(layScarGaps([bite])).toEqual([]);
  });

  it("узор через середину обличчя половини не має", () => {
    expect(layPattern("thorns", "left").side).toBe(1);
    for (const pattern of MARK_PATTERNS.filter((each) => !hasSides(each))) expect(layPattern(pattern, "left").side).toBe(0);
  });

  it("усі зразки вміщаються у 200 КБ", () => {
    expect(statSync(join(process.cwd(), "public/world3d/figures/head/marks.webp")).size).toBeLessThan(200 * 1024);
  });
});

describe("роги", () => {
  it("без вибору — рідні для виду", () => {
    expect(wearHorns("tiefling")).toEqual(["tiefling-horns"]);
    expect(wearHorns("human")).toEqual([]);
  });

  it("вибрані заміняють рідні й не пускають шолома; зламаному бракує кінчика", () => {
    expect(wearHorns("tiefling", { shape: "ram" })).toEqual(["horns-ram", "horns-ram-left", "horns-ram-right"]);
    expect(wearHorns("human", { shape: "bull", broken: "left" }, "knight-helm")).toEqual(["horns-bull", "horns-bull-right"]);
  });

  it("у драконячої голови роги свої", () => expect(wearHorns("dragonborn", { shape: "ram" }).some((part) => part.startsWith("horns-"))).toBe(false));
});
