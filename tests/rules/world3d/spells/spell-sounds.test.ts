import { existsSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { findLoopSeconds, findSoundUrl, findSpellSound, voiceSpell } from "@/rules/world3d/spells/spell-sounds";
import { SPELL_SOUND_FILES } from "@/rules/world3d/spells/spell-sound-catalog";
import { findSpellPresentation, PRESENTED_SPELLS } from "@/rules/world3d/spells/spell-presentations";

const onBody = { isOnBody: () => false };
const shown = findSpellPresentation("RULES_2014", "fireball")!;
const listNames = (sounds: { name: string }[]) => sounds.map(({ name }) => name);

describe("Записи звуків заклять", () => {
  it("кожне закляття має каст і влучання, а каталог збігається з файлами", () => {
    expect(PRESENTED_SPELLS.filter((spell) => !findSpellSound(spell, "cast") || !findSpellSound(spell, "impact"))).toEqual([]);
    expect(Object.keys(SPELL_SOUND_FILES).filter((name) => !existsSync(`public${findSoundUrl(name)}`))).toEqual([]);
    expect(readdirSync("public/sounds/spells")).toHaveLength(Object.keys(SPELL_SOUND_FILES).length);
  });

  it("свій звук переважає сімейний, а вибраний тип шкоди веде в свою сімʼю", () => {
    expect(findSpellSound("fireball", "impact")).toBe("spell.fireball.impact");
    expect(findSpellSound("fireball", "impact", "FIRE")).toBe("spell.fireball.impact");
    expect(findSpellSound("fireball", "impact", "COLD")).toBe("family.frost.impact-big");
    expect(findSpellSound("dragons-breath", "cast")).toBe("family.fire.cast-small");
    expect(findSpellSound("dragons-breath", "aim")).toBe("family.fire.aim");
    expect(findLoopSeconds("family.fire.aim")).toBeGreaterThan(1);
    expect([findSpellSound("unlisted-spell", "cast"), findSoundUrl("fire-burst")]).toEqual([null, null]);
  });

  it("нападник у схованці не чути, а чари без цілі не влучають", () => {
    expect(listNames(voiceSpell(shown, { spell: "fireball", ...onBody }).sounds)).toEqual(["spell.fireball.cast", "spell.fireball.impact"]);
    expect(listNames(voiceSpell(shown, { spell: "fireball", isHidden: true, ...onBody }).sounds)).toEqual(["spell.fireball.impact"]);
    expect(listNames(voiceSpell(shown, { spell: "fireball", isOwnCast: true, ...onBody }).sounds)).toEqual(["spell.fireball.cast"]);
    expect(voiceSpell(shown, { spell: "unlisted-spell", ...onBody })).toBe(shown);
  });
});
