import { describe, expect, it } from "vitest";
import creatures2014 from "@/lib/generated/creatures.json";
import creatures2024 from "@/lib/generated/creatures2024.json";
import { toEntitySlug } from "@/lib/slug-utils";
import { isClashing, listWear, showsHair } from "@/rules/world3d/appearance";
import { findCreatureFolk, FOLK_VARIANTS, listFolkKeys } from "@/rules/world3d/creatures/creature-folk";
import { findCreatureModel } from "@/rules/world3d/creatures/creature-registry";
import { parseHeroAppearance } from "@/rules/world3d/parse-appearance";

const VARIANTS = Array.from({ length: FOLK_VARIANTS }, (_, at) => at);
const read = (key: string, id: number, size?: string) => findCreatureFolk(key, id, size)!;

describe("людиноподібні істоти бестіарію", () => {
  it("кожен ключ є в бестіарії й не має звіриної моделі", () => {
    const known = new Set([...creatures2014, ...creatures2024].map(({ nameEng }) => toEntitySlug(nameEng)));
    expect(listFolkKeys().filter((key) => !known.has(key))).toEqual([]);
    expect(listFolkKeys().filter((key) => findCreatureModel(key, "MEDIUM"))).toEqual([]);
  });

  it.each(listFolkKeys())("%s: рецепти дійсні, увесь одяг видно, частини не перетинаються", (key) => {
    for (const id of VARIANTS) {
      const recipe = read(key, id);
      expect(parseHeroAppearance(JSON.parse(JSON.stringify(recipe)))).toEqual(recipe);
      const { hair: _hair, beard: _beard, ...wear } = recipe.parts;
      expect((Object.keys(wear) as (keyof typeof wear)[]).filter((slot) => isClashing(recipe.parts, slot))).toEqual([]);
      if (recipe.parts.torso) expect(listWear(recipe)).toContain(recipe.parts.torso);
      else expect(recipe.body.femininity).toBeLessThan(0.5);
    }
  });

  it("та сама істота завжди однакова, сусідні різняться, а різних виглядів не більше за межу", () => {
    for (const key of listFolkKeys()) {
      expect(read(key, 41)).toEqual(read(key, 41));
      const looks = Array.from({ length: 15 }, (_, id) => JSON.stringify(read(key, 100 + id)));
      looks.slice(1).forEach((look, at) => expect(look).not.toBe(looks[at]));
      expect(new Set(looks).size).toBe(FOLK_VARIANTS);
    }
  });

  it("простолюдин, розбійник і вартовий убрані по-різному", () => {
    const list = (key: string) => VARIANTS.map((id) => { const { parts, dyes } = read(key, id); return JSON.stringify([parts.torso, parts.legs, dyes.jacket, dyes.leather]); });
    const outfits = ["commoner", "bandit", "guard"].map(list);
    for (const outfit of outfits[0]) expect([...outfits[1], ...outfits[2]]).not.toContain(outfit);
    for (const outfit of outfits[1]) expect(outfits[2]).not.toContain(outfit);
  });

  it("шість гоблінів різняться основою обличчя, зачіскою, очима й шкірою", () => {
    const looks = VARIANTS.map((id) => read("goblin", id));
    for (const pick of [(r) => r.face, (r) => r.parts.hair, (r) => r.body.eyes, (r) => r.body.skin] as ((r: (typeof looks)[number]) => unknown)[]) {
      expect(new Set(looks.map(pick)).size).toBe(FOLK_VARIANTS);
    }
  });

  it("гоблін насуплений, а людина зберігає свій вираз", () => {
    for (const id of VARIANTS) {
      expect(read("goblin", id).morphs.smile).toBeLessThan(0);
      expect(read("guard", id).morphs.smile ?? 0).toBeGreaterThanOrEqual(0);
      expect(read("guard", id).parts.hair).not.toBe("crest");
    }
  });

  it("зомбі — мрець без зброї в обох редакціях, огр-зомбі лишається фігуркою", () => {
    for (const id of VARIANTS) {
      for (const key of ["zombie", "zombie-2024"]) {
        const { slots, parts, body } = read(key, id);
        expect(slots).toEqual({ main: null, off: null });
        expect(parts.helm).toBeNull();
        expect(body.eyes).toBe("#c9cdb8");
      }
    }
    expect(findCreatureFolk("ogre-zombie", 1)).toBeNull();
  });

  it("народ із бестіарію дістає своє тіло, а не людське", () => {
    for (const [key, species] of [["drow", "drow"], ["duergar", "duergar"], ["lizardfolk", "lizardfolk"], ["minotaur", "minotaur"], ["kenku", "kenku"], ["centaur", "centaur"], ["succubus", "wingedTiefling"]]) expect(read(key, 1).body.species).toBe(species);
    expect(read("lich", 1).parts.torso).toBe("warlock-robe");
    expect(read("lich", 1).remains).toBe("corpse");
  });

  it("розмір, який задав майстер, росте разом із тілом у межах рецепта", () => {
    expect(read("orc", 1, "LARGE").body.heightCm).toBeGreaterThan(read("orc", 1).body.heightCm);
    expect(read("goblin", 1, "TINY").body.heightCm).toBe(90);
    expect(read("orc", 1, "GARGANTUAN").body.heightCm).toBe(230);
  });

  it("решта істот лишається без тіла", () => {
    for (const key of ["wolf", "beholder", "constructor", ""]) expect(findCreatureFolk(key, 1)).toBeNull();
  });

  it("вовкулака — вовча голова, хвіст і лапи замість шолома, чобіт і зачіски", () => {
    for (const id of VARIANTS) {
      const recipe = read("werewolf", id);
      expect(recipe.beast).toBe("wolf");
      const worn = listWear({ ...recipe, parts: { ...recipe.parts, helm: "knight-helm", feet: "bard-boots" } });
      expect(worn).toEqual(expect.arrayContaining(["wolf-head", "wolf-tail", "leonin-feet"]));
      expect(worn).not.toContain("knight-helm");
      expect(worn).not.toContain("bard-boots");
      expect(showsHair(recipe)).toBe(false);
    }
    expect(parseHeroAppearance({ ...read("guard", 1), beast: "bear" })!.beast).toBeUndefined();
  });

  it("голий торс і босі ноги дозволені лише істоті, герой лишається вдягненим", () => {
    const bare = (key: string) => ({ ...read(key, 1), parts: { ...read(key, 1).parts, torso: null, feet: null } });
    expect(parseHeroAppearance(bare("minotaur"))).not.toBeNull();
    expect(parseHeroAppearance(bare("guard"))).toBeNull();
  });

  it("скелет — кістки зі зброєю в обох редакціях, решта лишається в тілі", () => {
    for (const key of ["skeleton", "skeleton-2024"]) {
      for (let id = 0; id < FOLK_VARIANTS; id += 1) {
        const recipe = findCreatureFolk(key, id)!;
        expect(parseHeroAppearance(recipe)).toEqual(recipe);
        expect(recipe.remains).toBe("bones");
        expect(recipe.slots.main).not.toBeNull();
      }
    }
    const gear = Array.from({ length: FOLK_VARIANTS }, (_, id) => findCreatureFolk("skeleton", id)!).map(({ parts, slots }) => `${parts.shoulders} ${slots.main} ${slots.off}`);
    expect(new Set(gear).size).toBe(FOLK_VARIANTS);
    expect(findCreatureFolk("zombie", 1)!.remains).toBe("corpse");
    expect(findCreatureFolk("minotaur-skeleton", 1)).toBeNull();
  });
});
