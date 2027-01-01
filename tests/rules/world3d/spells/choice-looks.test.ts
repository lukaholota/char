import { describe, expect, it } from "vitest";
import { buildSpellKey, getAllSpells } from "@/lib/spellsData";
import { findChoiceLook } from "@/rules/world3d/spells/choice-looks";
import { findPresentation, type ShownFacts } from "@/rules/world3d/spells/find-presentation";
import { listSpellChoices } from "@/rules/world3d/spells/spell-choices";
import { findSustainedLook } from "@/rules/world3d/spells/sustained-looks";
import { findZoneRule } from "@/rules/world3d/spells/zone-rules";
import { findZoneLook } from "@/rules/world3d/spells/zone-looks";

const RULESETS = ["RULES_2014", "RULES_2024"] as const;
const FACTS = { damageType: null, isHealing: false, hasVolume: false, hasFlight: true } as const;
const SITUATIONS: Readonly<Record<string, Omit<ShownFacts, "ruleset" | "spell">>> = {
  own: { ...FACTS, hasFlight: false, isOwnCast: true },
  target: { ...FACTS, damageType: "FORCE" },
  harmless: FACTS,
  volume: { ...FACTS, damageType: "FORCE", hasVolume: true },
  hidden: { ...FACTS, damageType: "FORCE", isHidden: true },
};
const CHOOSABLE = RULESETS.flatMap((ruleset) => [...new Set(getAllSpells(ruleset).map(buildSpellKey))].map((spell) => ({ ruleset, spell, choices: listSpellChoices(ruleset, spell).map(({ key }) => key) })).filter(({ choices }) => choices.length));
const countLooks = (looks: readonly unknown[]) => new Set(looks.map((look) => JSON.stringify(look))).size;
const hideColors = (look: object) => JSON.stringify(look).replace(/#[0-9a-f]{6}/g, "");

describe("вигляд за вибором гравця", () => {
  it("довідник вибору не порожній", () => expect(CHOOSABLE.length).toBeGreaterThan(80));

  it.each(CHOOSABLE)("$ruleset $spell: кожен варіант має свій вигляд", ({ ruleset, spell, choices }) => {
    for (const [name, facts] of Object.entries(SITUATIONS)) expect(countLooks(choices.map((choice) => findPresentation({ ruleset, spell, choice, ...facts }))), name).toBe(choices.length);
    if (findZoneRule(ruleset, spell)) expect(countLooks(choices.map((choice) => findZoneLook(ruleset, spell, choice)))).toBe(choices.length);
  });

  it.each(CHOOSABLE)("$ruleset $spell: без вибору й з незнайомим — той самий вигляд, що був", ({ ruleset, spell }) => {
    for (const facts of Object.values(SITUATIONS)) {
      const usual = JSON.stringify(findPresentation({ ruleset, spell, ...facts }));
      for (const choice of [undefined, null, "", "nonsense", "__proto__"]) expect(JSON.stringify(findPresentation({ ruleset, spell, choice, ...facts }))).toBe(usual);
    }
    expect(findZoneLook(ruleset, spell, "nonsense")).toEqual(findZoneLook(ruleset, spell));
    expect(findSustainedLook(ruleset, spell, "nonsense")).toEqual(findSustainedLook(ruleset, spell));
    expect(findChoiceLook(ruleset, spell, "nonsense")).toBeNull();
  });

  it.each(["chromatic-orb", "chaos-bolt", "delerium-orb"])("%s: види шкоди різні й без кольору", (spell) => {
    const looks = listSpellChoices("RULES_2014", spell).map(({ key }) => hideColors({ ...findPresentation({ ruleset: "RULES_2014", spell, choice: key, ...FACTS, damageType: "FIRE" }), sounds: [] }));
    expect(new Set(looks).size).toBe(looks.length);
  });

  it("кулька кожного виду шкоди летить по-своєму", () => {
    const flights = listSpellChoices("RULES_2014", "chromatic-orb").map(({ key }) => findPresentation({ ruleset: "RULES_2014", spell: "chromatic-orb", choice: key, ...FACTS, damageType: "FIRE" }).steps.filter(({ kind }) => kind === "flight"));
    expect(flights.every(({ length }) => length > 0)).toBe(true);
    expect(countLooks(flights)).toBe(flights.length);
  });

  it("вибір без власних кроків грає спільні, вибір із власними — свої", () => {
    const listKinds = (spell: string, choice?: string) => findPresentation({ ruleset: "RULES_2014", spell, choice, ...FACTS, hasVolume: true }).steps.map(({ kind }) => kind);
    expect(listKinds("create-or-destroy-water", "create")).toEqual(listKinds("create-or-destroy-water"));
    expect(listKinds("transmute-rock", "mud")).toEqual(listKinds("transmute-rock"));
    expect(listKinds("create-or-destroy-water", "destroy")).not.toEqual(listKinds("create-or-destroy-water"));
  });

  it("варіант чужого закляття нічого не міняє", () => {
    expect(findChoiceLook("RULES_2014", "fireball", "COLD")).toBeNull();
    expect(findChoiceLook("RULES_2014", null, "COLD")).toBeNull();
    expect(findChoiceLook("RULES_2014", "light", "COLD")).toBeNull();
  });

  it("синє «Світло» синє, а не бурштинове", () => {
    expect(findPresentation({ ruleset: "RULES_2014", spell: "light", choice: "blue", ...SITUATIONS.own }).palette.body).toBe("#4f97ff");
  });

  it("темні духи некротичні й мають власні постаті, сяйні — звичні", () => {
    for (const ruleset of RULESETS) {
      const cast = (choice?: string) => findPresentation({ ruleset, spell: "spirit-guardians", choice, ...FACTS, hasVolume: true });
      expect(cast("RADIANT")).toEqual(cast());
      expect(cast("NECROTIC").steps).toContainEqual(expect.objectContaining({ kind: "spirits", isFell: true }));
      expect(findSustainedLook(ruleset, "spirit-guardians", "RADIANT")).toEqual(findSustainedLook(ruleset, "spirit-guardians"));
      expect(findSustainedLook(ruleset, "spirit-guardians", "NECROTIC")).toMatchObject({ isFell: true, spirits: 7, palette: cast("NECROTIC").palette });
    }
  });

  it("подих дракона холодом не лишає кіптяви, а вогнем лишається собою", () => {
    const breathe = (choice?: string) => findPresentation({ ruleset: "RULES_2014", spell: "dragons-breath", choice, ...FACTS, damageType: "FIRE", hasVolume: true });
    expect(breathe("FIRE")).toEqual(breathe());
    expect(breathe("COLD").steps.flatMap((step) => ("look" in step ? [step.look] : []))).toEqual(["frost", "frost"]);
    expect(breathe("LIGHTNING").steps.flatMap((step) => ("look" in step ? [step.look] : []))).toEqual(["glow", "cracks"]);
  });

  it("«Страж природи»: звір і дерево мають свої кроки, прихований заклинач — жодного з них", () => {
    const stand = (choice: string | undefined, isHidden = false) => findPresentation({ ruleset: "RULES_2024", spell: "guardian-of-nature", choice, ...FACTS, hasFlight: false, isOwnCast: !isHidden, isHidden }).steps;
    const listForms = (choice: string) => stand(choice).flatMap((step) => ("form" in step ? [step.form] : "matter" in step ? [step.matter] : []));
    expect(listForms("beast")).toContain("thorn");
    expect(listForms("tree")).toContain("bark");
    expect(stand("tree", true)).toHaveLength(stand(undefined, true).length);
  });

  it("зона мовчазних символів і туман беруть вибране", () => {
    expect(findZoneLook("RULES_2014", "hallow", "darkness").added).toContainEqual(expect.objectContaining({ kind: "cloud", look: "murk", strength: 3.4 }));
    expect(findZoneLook("RULES_2014", "druid-grove", "undergrowth").added).toEqual([expect.objectContaining({ kind: "wash", look: "roots" }), expect.objectContaining({ kind: "strands", form: "vines" })]);
  });
});
