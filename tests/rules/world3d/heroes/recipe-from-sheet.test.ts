import { existsSync } from "node:fs";
import { Classes } from "@prisma/client";
import { describe, expect, it } from "vitest";
import { findCardHair } from "@/components/games/world3d/hero/strand-detail";
import { DEFAULT_APPEARANCE } from "@/rules/world3d/appearance";
import { parseHeroAppearance } from "@/rules/world3d/parse-appearance";
import { HERO_ITEMS } from "@/rules/world3d/heroes/items";
import { findItem, findOutfit, findSlots, findSpecies, suggestHeroRecipe } from "@/rules/world3d/heroes/recipe-from-sheet";
import { HERO_SPECIES, HORN_SHAPES, listSpecies, readSpecies } from "@/rules/world3d/heroes/species";
import { BEARDS, HAIRSTYLES, OUTFITS, WARDROBE, readPart, WEAR_SLOTS } from "@/rules/world3d/heroes/wardrobe";

const RACES = ["HUMAN_2014", "ELF_2024", "HALF_ELF_2014", "DWARF_2014", "GNOME_2014", "HALFLING_2014", "HALF_ORC_2014", "TIEFLING_2014", "DRAGONBORN_2014", "TABAXI_MPMM", "MINOTAUR_GGTR", "LEONIN", "AARAKOCRA_MPMM", "HARENGON_MPMM",
  "GOLIATH_VGTM", "FIRBOLG_VGTM", "GITHYANKI_MTF", "GITHZERAI_MTF", "GENASI_AIR_EEPC", "GENASI_EARTH_EEPC", "GENASI_FIRE_EEPC", "GENASI_WATER_EEPC", "TRITON_VGTM", "VEDALKEN_GGTR", "VERDAN_AI", "CHANGELING_ERLW", "SHIFTER_ERLW", "GOBLIN_MPMM", "HOBGOBLIN_MPMM", "HEXBLOOD_VRGTR",
  "FAIRY_MPMM", "SATYR_MPMM", "BUGBEAR_MPMM", "OWLIN_SACOC", "KENKU_MPMM", "LOCATHAH_LR", "SIMIC_HYBRID_GGTR", "TORTLE_MPMM", "WARFORGED_EBERRON", "AUTOGNOME_SPELLJAMMER",
  "KOBOLD_MPMM", "LIZARDFOLK_MPMM", "GRUNG_OGA", "HADOZEE_SPELLJAMMER", "LOXODON_GGTR", "GIFF_SPELLJAMMER"];
const CLASSES = ["BARBARIAN", "BARD", "CLERIC", "DRUID", "FIGHTER", "MONK", "PALADIN", "RANGER", "ROGUE", "SORCERER", "WARLOCK", "WIZARD", "ARTIFICER"];
/// Перші 24 воїни до поголеної скроні й воїтельки після того, як зібране волосся стало рідкісним: обличчя й шоломи в обох ті самі, що й до карткових зачісок.
const BEFORE_CARDS = {
  man: {
    hair: "knot crop tail crest tail curls curls crop crop quiff curls knot knot tail crop crop tail knot knot tail crop mane crop crest".split(" "),
    faces: "bard lean plain bard lean lean bard plain plain bard lean bard lean plain bard lean lean lean bard lean plain lean lean bard".split(" "),
    helmets: "000000001000001000001001",
  },
  woman: {
    hair: "bob wave braid long braid ringlets ringlets long wave braid bob long long ringlets ringlets knot bob ringlets long bob long bob long wave".split(" "),
    faces: "maiden lady maiden lady lady maiden lady plain maiden lady plain plain lady lady lady plain lady plain matron plain maiden plain plain maiden".split(" "),
    helmets: "011000000001000100111000",
  },
};
const isShipped = (file: string) => existsSync(`public/world3d/figures/${file}.bin`);

describe("вигляд героя з даних аркуша", () => {
  it("для кожного виду й класу виходить справний одягнений рецепт", () => {
    for (const [at, race] of RACES.entries())
      for (const [seed, name] of CLASSES.entries()) {
        const made = suggestHeroRecipe({ seed: at * 100 + seed, race, className: `${name}_2014`, femininity: seed % 2, hasShield: seed % 3 === 0 });
        expect(made && parseHeroAppearance(made), `${race} ${name}`).toEqual(made);
      }
  });

  it("той самий персонаж завжди однаковий, а різні різняться", () => {
    const make = (seed: number) => suggestHeroRecipe({ seed, race: "HUMAN_2014", className: "FIGHTER_2014" });
    expect(make(7)).toEqual(make(7));
    expect(new Set(Array.from({ length: 12 }, (_, seed) => JSON.stringify(make(seed)))).size).toBe(12);
  });

  it("до темної шкіри випадає темна масть, а обличчя має рису щелепи, носа й погляду", () => {
    const people = Array.from({ length: 60 }, (_, seed) => suggestHeroRecipe({ seed, race: "HUMAN_2014", className: "FIGHTER_2014" })!);
    const dark = people.filter(({ body }) => body.skin === "#4c3629");
    expect(dark.length).toBeGreaterThan(0);
    for (const { body } of dark) expect(["#2a1d17", "#3a2a1c"]).toEqual([body.hair, body.eyes]);
    for (const { morphs } of people) {
      const rolled = Object.entries(morphs).filter(([slider, value]) => slider !== "smile" && !(slider === "eyes_big" && value === 0.3));
      expect(rolled).toHaveLength(3);
    }
  });

  it("обличчя випадає з дозволених виду й статі, а решта кидків лишається, як була до нього", () => {
    const roll = (race: string, femininity: number) => Array.from({ length: 60 }, (_, seed) => suggestHeroRecipe({ seed, race, className: "FIGHTER_2014", femininity })!);
    for (const [femininity, faces] of [[0, ["bard", "lean", "plain", "warrior"]], [1, ["lady", "maiden", "matron", "plain"]]] as const)
      expect([...new Set(roll("HUMAN_2014", femininity).map(({ face }) => face))].sort()).toEqual(faces);
    for (const { face, body } of [...roll("HUMAN_2014", 0), ...roll("HUMAN_2014", 1)]) if (face === "warrior" || face === "matron") expect(body.build.age).toBeGreaterThanOrEqual(0.6);
    expect(roll("DWARF_2014", 0).every((recipe) => !("face" in recipe))).toBe(true);
    expect(roll("HUMAN_2014", 0).slice(0, 24).map(({ helmetVisible }) => Number(helmetVisible)).join("")).toBe("000000001000001000001001");
  });

  it("піворкові випадає лише борода без вусів, а решта кидків лишається, як була", () => {
    const orcs = Array.from({ length: 200 }, (_, seed) => suggestHeroRecipe({ seed, race: "HALF_ORC_2014", className: "FIGHTER_2014" })!);
    expect(new Set(orcs.map(({ parts }) => parts.beard))).toEqual(new Set([null, "goatee"]));
    expect(orcs.slice(0, 24).map(({ helmetVisible }) => Number(helmetVisible)).join("")).toBe("000000001000001000001001");
    const shaggy = { ...orcs[0], parts: { ...orcs[0].parts, beard: "braids" } };
    expect(parseHeroAppearance(shaggy)?.parts.beard).toBe("braids");
  });

  it.each([["wave", "woman", 1], ["undercut", "man", 0]] as const)("%s випадає лише своїй статі й не зсуває решти кидків", (newest, sex, femininity) => {
    const roll = (share: number, race = "HUMAN_2014") => Array.from({ length: 200 }, (_, seed) => suggestHeroRecipe({ seed, race, className: "FIGHTER_2014", femininity: share })!);
    const people = roll(femininity);
    const share = people.filter(({ parts }) => parts.hair === newest).length / people.length;
    expect(share).toBeGreaterThan(0.05);
    expect(share).toBeLessThan(0.35);
    expect([...roll(1 - femininity), ...roll(femininity, "DRAGONBORN_2014")].some(({ parts }) => parts.hair === newest)).toBe(false);
    const [first, before] = [people.slice(0, 24), BEFORE_CARDS[sex]];
    expect(first.map(({ helmetVisible }) => Number(helmetVisible)).join("")).toBe(before.helmets);
    expect(first.map(({ face }) => face)).toEqual(before.faces);
    first.forEach(({ parts }, seed) => expect([newest, before.hair[seed]], `кидок ${seed}`).toContain(parts.hair));
  });

  it("лисина й «Вінець» нікому не випадають самі, лише як вибір у майстерні", () => {
    for (const race of ["HUMAN_2014", "DWARF_2014", "HALF_ORC_2014", "TIEFLING_2014"]) for (let seed = 0; seed < 400; seed += 1) expect(["ring", null]).not.toContain(suggestHeroRecipe({ seed, race, className: "ROGUE_2014" })!.parts.hair);
  });

  it("збережений рецепт відкривається з будь-якою зачіскою, а невідому відхиляє", () => {
    const made = suggestHeroRecipe({ seed: 2, race: "HUMAN_2014", className: "FIGHTER_2014", femininity: 1 })!;
    for (const hair of [...Object.keys(HAIRSTYLES), null]) expect(parseHeroAppearance({ ...made, parts: { ...made.parts, hair } })?.parts.hair).toBe(hair);
    expect(Object.keys(HAIRSTYLES).slice(-3)).toEqual(["wave", "undercut", "bangs"]);
  });

  it("новій жінці коротка чи зібрана зачіска випадає вдесятеро рідше за довгу, але випадає", () => {
    const counts = new Map<string, number>();
    for (let seed = 0; seed < 8000; seed += 1) {
      const { hair } = suggestHeroRecipe({ seed, race: "HUMAN_2014", className: "MONK_2014", femininity: 1 })!.parts;
      counts.set(hair!, (counts.get(hair!) ?? 0) + 1);
    }
    const average = (names: string[]) => names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / names.length;
    expect([...counts.keys()].sort()).toEqual(["bob", "braid", "curls", "knot", "long", "ringlets", "tail", "wave"]);
    const share = average(["bob", "braid", "long", "ringlets"]) / average(["curls", "knot", "tail"]);
    expect(share).toBeGreaterThan(7);
    expect(share).toBeLessThan(14);
  });

  it("шкіра за замовчуванням — у кольорах арту раси, решта лише в редакторі", () => {
    for (const species of listSpecies()) {
      const { usual, skins } = readSpecies(species);
      if (!usual) continue;
      const race = species === "thriKreen" ? "THRI_KREEN_SPELLJAMMER" : species.toUpperCase();
      const rolled = new Set(Array.from({ length: 60 }, (_, seed) => suggestHeroRecipe({ seed, race, className: "BARD_2014" })!.body.skin));
      expect([...rolled].toSorted(), species).toEqual(skins.slice(0, usual).toSorted());
    }
  });

  it("масть кентавра за замовчуванням кінська, а не людська сивина", () => {
    const coats = new Set(Array.from({ length: 60 }, (_, seed) => suggestHeroRecipe({ seed, race: "CENTAUR_MPMM", className: "RANGER_2014" })!.body.hair));
    expect([...coats].toSorted()).toEqual([...readSpecies("centaur").hairs].toSorted());
    expect(coats).not.toContain("#6d6863");
  });

  it("вид без анатомії лишається фігуркою", () => {
    expect(suggestHeroRecipe({ seed: 1, race: "НЕВІДОМА_РАСА", className: "FIGHTER_2014" })).toBeNull();
    expect(["CENTAUR_MPMM", "CENTAUR_GGTR", "PLASMOID_SPELLJAMMER", "THRI_KREEN_SPELLJAMMER"].map((race) => findSpecies(race))).toEqual(["centaur", "centaur", "plasmoid", "thriKreen"]);
    expect(findSpecies("AUTOGNOME_SPELLJAMMER")).toBe("autognome");
    expect(findSpecies("SEA_ELF_2014")).toBe("seaElf");
    expect(findSpecies("TIEFLING_2014", "TIEFLING_VARIANT_WINGED_SCAG")).toBe("wingedTiefling");
    expect(findSpecies("TIEFLING_2014", "TIEFLING_ZARIEL_MTOF")).toBe("tiefling");
    expect(["TABAXI_MPMM", "MINOTAUR_GGTR", "MINOTAUR_MPMM", "LEONIN", "LEONIN_MOOT", "AARAKOCRA_MPMM", "HARENGON_MPMM"].map((race) => findSpecies(race))).toEqual(["tabaxi", "minotaur", "minotaur", "leonin", "leonin", "aarakocra", "harengon"]);
  });

  it("варвар-мінотавр одягнений у барву своєї шерсті, людина — у звичайну", () => {
    const readRed = (color: string) => parseInt(color.slice(1, 3), 16);
    const bull = suggestHeroRecipe({ seed: 1, race: "MINOTAUR_MPMM", className: "BARBARIAN_2014" })!;
    expect(readRed(bull.dyes.cloth!) / readRed(bull.body.skin)).toBeCloseTo(0.74, 1);
    expect(suggestHeroRecipe({ seed: 1, race: "MINOTAUR_MPMM", className: "FIGHTER_2014" })!.dyes.cloth).toBeUndefined();
    const human = suggestHeroRecipe({ seed: 1, race: "HUMAN_2014", className: "BARBARIAN_2014" })!;
    expect(["#5a4a38", "#47503c", "#6a3a2a"]).toContain(human.dyes.cloth);
  });

  it("одягнена броня важить більше за клас", () => {
    expect(findOutfit("CLERIC_2014", "PLATE")).toBe("knight");
    expect(findOutfit("FIGHTER_2024", null)).toBe("knight");
    expect(findOutfit("WIZARD_2014", "LEATHER")).toBe("wizard");
    expect(findOutfit("PALADIN_2014", "PLATE")).toBe("paladin");
    expect(findOutfit("NOBODY", null)).toBe("ranger");
  });

  it("кожен клас сайту має власний комплект, а не запасний", () => {
    const names = [...new Set(Object.values(Classes).map((code) => code.replace(/_20(14|24)$/, "")))].sort();
    const outfits = names.map((name) => findOutfit(name, null));
    expect(names.filter((_, at) => outfits.indexOf(outfits[at]) !== outfits.lastIndexOf(outfits[at]))).toEqual([]);
  });

  it("заклиначі без кидка на шолом лишаються при своїх обличчях і волоссі", () => {
    const strip = (className: string) => { const { body, morphs, face, parts } = suggestHeroRecipe({ seed: 11, race: "HUMAN_2014", className })!; return { body, morphs, face, hair: parts.hair, beard: parts.beard }; };
    for (const name of ["SORCERER_2014", "WARLOCK_2014"]) expect(strip(name)).toEqual(strip("WIZARD_2014"));
    expect(strip("DRUID_2014")).toEqual(strip("MONK_2014"));
  });

  it("новий герой ледь усміхнений і не сонний, а збережений і стандартний вигляд не міняються", () => {
    for (const race of ["HUMAN_2014", "ELF_2014", "HALF_ORC_2014", "TIEFLING_2014"]) for (let seed = 0; seed < 30; seed += 1) {
      const { smile, eyes_big: eyes } = suggestHeroRecipe({ seed, race, className: "BARD_2014", femininity: seed % 2 })!.morphs;
      expect(smile).toBeGreaterThan(0.1);
      expect(smile).toBeLessThan(0.4);
      expect(eyes).toBeGreaterThan(0.2);
    }
    expect(DEFAULT_APPEARANCE.morphs).toEqual({});
    expect(parseHeroAppearance(DEFAULT_APPEARANCE)?.morphs).toEqual({});
  });

  it("сивина випадає лише старшим, а драконородженим ніколи", () => {
    const roll = (race: string) => Array.from({ length: 80 }, (_, seed) => suggestHeroRecipe({ seed, race, className: "BARD_2014" })!);
    for (const { styling, greying, body } of roll("HUMAN_2014")) {
      expect(styling).toBe(2);
      if (body.build.age <= 0.42) expect(greying).toBeUndefined();
      if (body.build.age > 0.45) expect(greying!.temples).toBeGreaterThan(greying!.hair);
    }
    expect(roll("DRAGONBORN_2014").some(({ greying }) => greying)).toBe(false);
    expect(parseHeroAppearance(DEFAULT_APPEARANCE)).not.toHaveProperty("styling", 2);
  });

  it("бере в руки те, що є в аркуші, а щит лишає вільну руку", () => {
    expect(findSlots({ seed: 1, race: "", className: "FIGHTER_2014", weapons: ["Longbow", "Longsword"], hasShield: true })).toEqual({ main: "sword", off: "shield" });
    expect(findSlots({ seed: 1, race: "", className: "ROGUE_2014", weapons: ["Shortsword", "Dagger"] })).toEqual({ main: "sword", off: "dagger" });
    expect(findSlots({ seed: 1, race: "", className: "BARD_2014" })).toEqual({ main: "rapier", off: "lute" });
    expect(findSlots({ seed: 1, race: "", className: "NOBODY" })).toEqual({ main: "sword", off: null });
    expect(findItem("Net")).toBeNull();
  });
});

describe("рецепт посилається лише на готове", () => {
  it("кожна частина, зачіска, борода й риса виду має файли всіх рівнів", () => {
    const parts = [...Object.keys(WARDROBE), ...listSpecies().flatMap((species) => HERO_SPECIES[species].features), ...HORN_SHAPES.flatMap((shape) => [`horns-${shape}`, `horns-${shape}-left`, `horns-${shape}-right`])];
    const strands = [...Object.keys(HAIRSTYLES).map((name) => `hair-${name}`).filter((name) => !findCardHair(name)), ...Object.keys(BEARDS).map((name) => `beard-${name}`), "beard-chin", "brows", "brows-fine", "brows-bushy", "brows-sparse"];
    const files = [...[...parts.map((part) => `wear/${part}`), ...HERO_ITEMS.map((item) => `props/${item}`)].flatMap((name) => [0, 1, 2, 3].map((level) => `${name}-${level}`)), ...strands.flatMap((name) => [`strands/${name}`, `strands/${name}-light`])];
    expect(files.filter((file) => !isShipped(file))).toEqual([]);
  });

  it("частина комплекту стоїть у своєму слоті", () => {
    for (const { parts } of Object.values(OUTFITS)) for (const slot of WEAR_SLOTS) if (parts[slot]) expect(readPart(parts[slot]).slot).toBe(slot);
  });

  it("хвостатий герой без плаща, а без шолома видно обличчя", () => {
    const made = suggestHeroRecipe({ seed: 3, race: "TIEFLING_2014", className: "BARD_2014" });
    expect(made?.parts.cloak).toBeNull();
    const seen = Array.from({ length: 30 }, (_, seed) => suggestHeroRecipe({ seed, race: "HUMAN_2014", className: "FIGHTER_2014" })?.helmetVisible);
    expect(seen.filter(Boolean).length).toBeLessThan(18);
  });
});

it("ґітьянкі за замовчуванням молоді й без міток навколо очей", () => {
  for (const femininity of [0, 1]) for (let seed = 0; seed < 100; seed += 1) {
    const { body, marks } = suggestHeroRecipe({ seed, race: "GITHYANKI_MPMM", className: "FIGHTER_2014", femininity })!;
    expect(body.build.age).toBeLessThanOrEqual(0.3);
    expect(["thorns", "mask"]).not.toContain(marks?.tattoo?.pattern);
  }
});
