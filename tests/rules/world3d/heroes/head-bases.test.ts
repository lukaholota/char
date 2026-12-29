import { existsSync, readFileSync } from "node:fs";
import { afterAll, describe, expect, it, vi } from "vitest";
import type { HeroRecipe } from "@/rules/world3d/appearance";
import type { HeadBase } from "@/rules/world3d/heroes/head-bases";

const SCULPTED = {
  orc: { name: "Орк", species: { halfOrc: 0.8 }, faces: { tusker: "Іклань", brute: "Громило" }, people: { man: "tusker", woman: "brute" }, maps: ["normal", "form"], hasExpressions: true, shares: { old: 0.2 }, limits: { jaw_wide: 0.4 } },
  elf: { name: "Ельф", species: { elf: 1 }, faces: { noble: "Витончене" }, people: { man: "noble", woman: "noble" }, maps: [], hasExpressions: false, shares: {}, limits: {} },
};
/// Тести правил ділять модулі між файлами: перелік голів підміняємо лише для свіжих копій і повертаємо назад.
const HEADS = "@/rules/world3d/heroes/head-bases.json";
vi.resetModules();
vi.doMock(HEADS, () => ({ default: SCULPTED }));
const { DEFAULT_APPEARANCE, listFaceShares } = await import("@/rules/world3d/appearance");
const { parseHeroAppearance } = await import("@/rules/world3d/parse-appearance");
const { findExpressionOwner, findFace, findHeadBase, findMapOwner, findOwnHead, HEAD_BASES, moveSlider, readHeadName, readLimit, readRange, readSliderValue } = await import("@/rules/world3d/heroes/head-bases");
const { suggestHeroRecipe } = await import("@/rules/world3d/heroes/recipe-from-sheet");
const { buildLookFromRecipe } = await import("@/components/games/world3d/hero/look-from-recipe");
const { changeSpecies, copyCategory } = await import("@/rules/world3d/workshop/look-categories");
afterAll(() => {
  vi.doUnmock(HEADS);
  vi.resetModules();
});

const ORC = "orc" as HeadBase;
const { body } = DEFAULT_APPEARANCE;
const saved: HeroRecipe = { ...DEFAULT_APPEARANCE, body: { ...body, species: "halfOrc" }, morphs: { jaw_wide: 0.9 } };
const human: HeroRecipe = { ...saved, head: "human" };
const read = (recipe: object) => parseHeroAppearance(JSON.parse(JSON.stringify(recipe)));

describe("голови видів", () => {
  it("рецепт без поля голови читається без змін і бере голову свого виду, а вид без неї — людську", () => {
    expect(read(saved)).toEqual(saved);
    expect(findHeadBase(saved)).toBe(ORC);
    expect(findHeadBase(DEFAULT_APPEARANCE)).toBe("human");
  });

  it("рецепт, збережений до появи голів і облич, читається слово в слово й дістає просте обличчя", () => {
    const old = { version: 2, rig: "biped-53", model: "bard", body: { species: "human", femininity: 0, heightCm: 182, build: { muscle: 0.7, weight: 0.45, age: 0.6, proportions: 0.8 }, skin: "#c98f6f", hair: "#4a3324", eyes: "#4d6b80", stubble: 0.35 }, morphs: { jaw_wide: 0.6 }, parts: { hair: "crop", beard: "short", torso: "bard-doublet", legs: "bard-trousers", feet: "bard-boots", arms: null, shoulders: null, cloak: null, helm: null }, dyes: { jacket: "#17494c" }, slots: { main: "sword", off: null }, pose: "rest", helmetVisible: false };
    const recipe = read(old)!;
    expect(recipe).toStrictEqual(old);
    expect(findFace(recipe)).toBe("plain");
    const shares = listFaceShares(recipe);
    expect(shares).toMatchObject({ human: 1, jaw_wide: 0.6 });
    expect(Object.keys(shares).filter((name) => name.startsWith("face-"))).toEqual([]);
    expect(buildLookFromRecipe(recipe).morphs).toMatchObject({ human: 1, jaw_wide: 0.6 });
  });

  it("голова виду має своє обличчя за статтю, свої форми й силу виду", () => {
    expect(listFaceShares(saved)).toMatchObject({ "face-tusker": 0.8, old: 0.2, jaw_wide: 0.9 });
    expect(listFaceShares(saved)).not.toHaveProperty("orc");
    expect(listFaceShares(saved)).not.toHaveProperty("human");
    expect(listFaceShares({ ...saved, body: { ...saved.body, femininity: 1 } })).not.toHaveProperty("woman");
    expect(findFace({ ...saved, body: { ...saved.body, femininity: 1 } })).toBe("brute");
    expect(findFace({ ...saved, face: "brute" })).toBe("brute");
  });

  it("людина має окремі форми чоловіка й жінки, а голову з одним обличчям жінці пом'якшує різниця між ними", () => {
    const dress = (head: "human" | undefined, femininity: number) => listFaceShares({ ...saved, head, body: { ...saved.body, femininity } });
    expect(dress("human", 0)).not.toHaveProperty("woman");
    expect(dress("human", 1)).toMatchObject({ woman: 1 });
    expect(dress("human", 1)).not.toHaveProperty("human");
    expect(dress("human", 0.25)).toMatchObject({ human: 0.75, woman: 0.25 });
    const { people } = SCULPTED.orc;
    SCULPTED.orc.people = { man: "tusker", woman: "tusker" };
    try {
      expect(dress(undefined, 1)).toMatchObject({ "face-tusker": 0.8, human: -0.6, woman: 0.6 });
      expect(dress(undefined, 0)).not.toHaveProperty("human");
    } finally { SCULPTED.orc.people = people; }
  });

  it("свідомо обрана людська будова зберігається й бере людські обличчя", () => {
    expect(read(human)).toEqual(human);
    expect(findHeadBase(human)).toBe("human");
    expect(listFaceShares(human)).toMatchObject({ human: 1, orc: 1, "face-orc": 0.4, jaw_wide: 0.9 });
  });

  it.each([["зникла голова", { head: "troll" }], ["не рядок", { head: 7 }], ["зникле обличчя", { face: "nobody" }]])("%s не псує героя", (_name, patch) => {
    const recipe = read({ ...saved, ...patch });
    expect(recipe).toMatchObject({ body: saved.body, morphs: saved.morphs });
    expect(findHeadBase(recipe!)).toBe(ORC);
    expect(findFace(recipe!)).toBe("tusker");
  });

  it("голова чужого виду й обличчя чужої голови не діють", () => {
    expect(findHeadBase({ ...DEFAULT_APPEARANCE, head: ORC })).toBe("human");
    expect(findFace({ ...saved, face: "lady" })).toBe("tusker");
    expect(findFace({ ...human, face: "brute" })).toBe("orc");
  });

  it("зміна раси забуває вибір будови, а скидання анатомії й обличчя повертає збережене", () => {
    expect(findHeadBase(suggestHeroRecipe({ seed: 3, race: "HALF_ORC", className: "FIGHTER" })!)).toBe(ORC);
    expect(findHeadBase(changeSpecies({ ...DEFAULT_APPEARANCE, head: "human" }, "halfOrc"))).toBe(ORC);
    expect(copyCategory(human, saved, "anatomy").head).toBeUndefined();
    expect(copyCategory(saved, { ...saved, face: "brute" }, "head")).toMatchObject({ face: "brute" });
  });

  it("випадковий герой лишається в межах своєї голови, а збережений виходить за них без змін", () => {
    for (let seed = 0; seed < 60; seed += 1) {
      const { morphs } = suggestHeroRecipe({ seed, race: "HALF_ORC", className: "FIGHTER" })!;
      for (const [name, share] of Object.entries(morphs)) expect(share).toBeLessThanOrEqual(readLimit(ORC, name as "jaw_wide"));
    }
    expect(read(saved)?.morphs.jaw_wide).toBe(0.9);
  });

  it("довгі вуха, вже виліплені в голові виду, ховаються під каптуром і не додаються вдруге", () => {
    const wear = (helm: HeroRecipe["parts"]["helm"]) => listFaceShares({ ...DEFAULT_APPEARANCE, body: { ...body, species: "elf" }, parts: { ...DEFAULT_APPEARANCE.parts, helm }, helmetVisible: true });
    expect(wear("ranger-hood")).toHaveProperty("ears_long", -1);
    expect(wear("wizard-hat")).not.toHaveProperty("ears_long");
  });

  it("протилежні форми не складаються: один повзунок на дві сторони", () => {
    expect(moveSlider({ jaw_narrow: 0.5, smile: 0.3 }, "jaw_wide", 0.2)).toEqual({ jaw_narrow: 0, jaw_wide: 0.2, smile: 0.3 });
    expect(moveSlider({ jaw_wide: 0.5 }, "jaw_wide", -1.5)).toEqual({ jaw_wide: 0, jaw_narrow: 1.5 });
    expect(moveSlider({ jaw_narrow: 0.5 }, "smile", -1)).toEqual({ jaw_narrow: 0.5, smile: -1 });
    expect([readRange("human", "jaw_wide"), readRange(ORC, "jaw_wide")]).toEqual([[-1.25, 2], [-1.25, 0.4]]);
  });

  it("вроджена форма стоїть на повзунку в тих самих одиницях, що й вибрана", () => {
    const born: HeroRecipe = { ...DEFAULT_APPEARANCE, body: { ...body, species: "kender" }, morphs: {} };
    expect(readSliderValue(born, "eyes_big")).toBeCloseTo(1);
    expect(readSliderValue({ ...born, morphs: { jaw_narrow: 0.4 } }, "jaw_wide")).toBeCloseTo(-0.4);
  });

  it("крайні положення повзунків зберігаються, а за ними — ні", () => {
    const at = (morphs: HeroRecipe["morphs"], muscle = 0.5) => parseHeroAppearance({ ...DEFAULT_APPEARANCE, morphs, body: { ...body, build: { ...body.build, muscle } } });
    expect(at({ eyes_big: 20, lips_full: -3, jaw_wide: 2 }, 2.5)).not.toBeNull();
    for (const rejected of [at({ eyes_big: 21 }), at({ jaw_wide: -1 }), at({}, 3)]) expect(rejected).toBeNull();
  });

  it("бере в людини все, чого не має сама", () => {
    expect(["tint", "normal"].map((map) => findMapOwner(ORC, map))).toEqual(["human", ORC]);
    expect([ORC, "human" as const].map(findExpressionOwner)).toEqual([ORC, "human"]);
    expect([ORC, "human" as const].map(readHeadName)).toEqual(["Орк", "Людська"]);
    expect(findOwnHead("gnome")).toBeUndefined();
    expect(HEAD_BASES).toEqual(["human", "orc", "elf"]);
  });
});

it("у переліку лише ті голови, чиї файли справді лежать поруч", () => {
  const shipped: typeof SCULPTED = JSON.parse(readFileSync("src/rules/world3d/heroes/head-bases.json", "utf8"));
  const lost = Object.entries(shipped).flatMap(([head, { faces, maps }]) => [
    ...Object.keys(faces).flatMap((face) => [0, 1, 2, 3].map((level) => `${head}-face-${face}-${level}.bin`)), ...maps.flatMap((map) => [`${head}-${map}.webp`, `${head}-${map}-512.webp`]), `${head}-expressions-0.bin`, `${head}-expressions-1.bin`,
  ]).filter((file) => !existsSync(`public/world3d/figures/head/${file}`));
  expect(lost).toEqual([]);
});
