import { describe, expect, it } from "vitest";
import spells2014 from "@/lib/generated/spells.json";
import spells2024 from "../../../../data/2024/normalized/spells.json";
import { buildSpellSlug } from "@/lib/spell-link";
import type { Ruleset } from "@/rules/types";
import type { EffectPresentation, EffectStep } from "@/rules/world3d/spells/effect-steps";
import { COMMON_SPELLS } from "@/rules/world3d/spells/common-presentations";
import { findFrontMs, findFrontTime, scheduleEffect } from "@/rules/world3d/spells/effect-timing";
import { chooseSteps, findPresentation, type ShownFacts } from "@/rules/world3d/spells/find-presentation";
import { PILLAR_FALLS } from "@/rules/world3d/spells/presentation-parts";
import { buildCasting, findSchoolLook } from "@/rules/world3d/spells/school-casting";
import { SPELL_SCHOOLS } from "@/rules/world3d/spells/spell-schools";
import { findSpatialProfile, PROFILED_SPELLS } from "@/rules/world3d/spells/spatial-profile";
import { findSpellPresentation, PRESENTED_SPELLS } from "@/rules/world3d/spells/spell-presentations";
import { buildStrikePresentation, PRESENTED_DAMAGE } from "@/rules/world3d/spells/strike-presentations";

const REFERENCE = ["fireball", "magic-missile", "eldritch-blast", "lightning-bolt", "cone-of-cold", "misty-step", "shield", "counterspell", "cure-wounds", "spirit-guardians", "invisibility", "vicious-mockery"];
const readKeys = (data: unknown) => {
  const list = Array.isArray(data) ? data : Object.values(data as object).find(Array.isArray)!;
  return new Map((list as { engName: string; range: string }[]).map((spell) => [buildSpellSlug(spell.engName), spell]));
};
const CATALOGS: Record<Ruleset, ReturnType<typeof readKeys>> = { RULES_2014: readKeys(spells2014), RULES_2024: readKeys(spells2024) };
const EDITIONS = Object.keys(CATALOGS) as Ruleset[];

describe("дванадцять еталонних заклинань", () => {
  it("мають і простір, і показ", () => {
    expect(PRESENTED_SPELLS).toEqual(expect.arrayContaining(REFERENCE));
    expect(PROFILED_SPELLS).toEqual(expect.arrayContaining(REFERENCE));
  });

  it.each(EDITIONS.flatMap((ruleset) => REFERENCE.map((key) => ({ ruleset, key }))))("$key у $ruleset", ({ ruleset, key }) => {
    const spell = CATALOGS[ruleset].get(key);
    expect(spell, "є в каталозі цієї редакції").toBeDefined();
    const profile = findSpatialProfile(ruleset, key)!;
    expect(profile).toMatchObject({ key, ruleset });
    if (profile.reach === "ranged") expect(spell!.range).toContain(String(profile.rangeFeet));
    if (profile.shape && profile.reach === "self") expect(spell!.range).toContain(String(profile.shape.sizeFeet));
    expectComplete(findSpellPresentation(ruleset, key)!);
  });

  it("не знають чужих ключів", () => {
    expect(findSpellPresentation("RULES_2014", "unlisted-spell")).toBeNull();
    expect(findSpatialProfile("RULES_2014", "unlisted-spell")).toBeNull();
  });
});

function expectComplete(shown: EffectPresentation) {
  expect(shown.steps.length).toBeGreaterThan(0);
  expect(shown.sounds.length).toBeGreaterThan(0);
  for (const isLight of [false, true]) expectCalm(chooseSteps(shown, isLight, true));
  Object.values(shown.palette).forEach((color) => expect(color).toMatch(/^#[0-9a-f]{6}$/));
}

const LASTING_KINDS = ["cloud", "wash", "circles", "slash", "beam", "flight", "crystals", "strands", "facet", "weave", "seam", "spirits", "veil", "syllables", "figure", "tongues", "growth", "skin", "prop", "plates", "swarm", "ribbon", "thread", "double", "liquid", "sign", "rift", "structure", "body", "breath", "surface"];
/// Після дотику має лишитися хоч щось видиме, хай і без жодної рухливої частинки.
function expectCalm(steps: readonly EffectStep[]) {
  expect(steps.filter((step) => ["flash", "sparks", "vortex"].includes(step.kind) || (step.kind === "gather" && step.motes > 0))).toEqual([]);
  expect(steps.some(({ kind }) => LASTING_KINDS.includes(kind))).toBe(true);
}

describe("найуживаніші заклинання", () => {
  const COMMON = PRESENTED_SPELLS.filter((key) => !REFERENCE.includes(key));
  const fillsZone = ({ steps }: EffectPresentation) => steps.some((step) => step.kind === "strands" || ("meters" in step && step.meters === null) || ("opensMs" in step && step.kind === "sparks"));

  it.each(EDITIONS.flatMap((ruleset) => COMMON.filter((key) => CATALOGS[ruleset].has(key)).map((key) => ({ ruleset, key }))))("$key у $ruleset", ({ ruleset, key }) => {
    const shown = findSpellPresentation(ruleset, key)!;
    expectComplete(shown);
    if (fillsZone(shown)) expect(findSpatialProfile(ruleset, key)?.shape, "зону малює правило, а не показ").toBeTruthy();
  });

  it("усі є в каталозі хоч однієї редакції", () => {
    expect(COMMON.filter((key) => !EDITIONS.some((ruleset) => CATALOGS[ruleset].has(key)))).toEqual([]);
  });

  it.each(["chill-touch", "sleep", "sorcerous-burst"])("%s у 2024 має власний показ", (key) => {
    const shown = findSpellPresentation("RULES_2024", key)!;
    expectComplete(shown);
    expect(shown).not.toBe(findSpellPresentation("RULES_2014", key));
    if (fillsZone(shown)) expect(findSpatialProfile("RULES_2024", key)?.shape).toBeTruthy();
  });

  it("міняються лише там, де інше правило", () => {
    expect(findSpellPresentation("RULES_2014", "acid-splash")!.recipe).toBe("projectile");
    expect(findSpellPresentation("RULES_2024", "acid-splash")!.recipe).toBe("zone");
  });

  it("стіна вогню горить ясно, стоїть на місці й має час вирости та згаснути", () => {
    const rows = PRESENTED_SPELLS.flatMap((key) => EDITIONS.flatMap((ruleset) => findSpellPresentation(ruleset, key)?.steps ?? [])).flatMap((step) => (step.kind === "tongues" && step.row ? [step] : []));
    rows.forEach((step) => {
      expect(step).toMatchObject({ burns: "bright", place: "center" });
      expect(step.lasts).toBeGreaterThanOrEqual(2000);
    });
  });

  it("слабкий пристрій натягує менше ниток", () => {
    const count = (isLight: boolean) => chooseSteps(COMMON_SPELLS.web, isLight, false).flatMap((step) => (step.kind === "strands" ? [step.amount] : []))[0];
    expect(count(true)).toBe(count(false) / 2);
  });
});

describe("час показу", () => {
  const fireball = findSpellPresentation("RULES_2014", "fireball")!;

  it("«Вогняна куля» тримає фази: замах 180, снаряд до 450, дим до 2400", () => {
    const schedule = scheduleEffect(fireball, [13]);
    expect(schedule.flightAt).toBe(180);
    expect(schedule.impact).toBeGreaterThan(430);
    expect(schedule.impact).toBeLessThan(470);
    const cloud = fireball.steps.find(({ kind }) => kind === "cloud")!;
    expect(schedule.impact + ("lasts" in cloud ? cloud.lasts : 0)).toBeCloseTo(2400, -2);
  });

  it("політ залежить від відстані, але має межі", () => {
    expect(scheduleEffect(fireball, [0]).impact).toBe(380);
    expect(scheduleEffect(fireball, [100]).impact).toBe(600);
  });

  it("кожен промінь має свій дотик, а дротики сходяться майже разом", () => {
    const blast = scheduleEffect(findSpellPresentation("RULES_2014", "eldritch-blast")!, [10, 10, 10]);
    expect(blast.impacts[2] - blast.impacts[0]).toBe(420);
    const missiles = scheduleEffect(findSpellPresentation("RULES_2014", "magic-missile")!, [10, 10, 10]);
    expect(missiles.impacts[2] - missiles.impacts[0]).toBeLessThan(120);
  });

  it("без цілей показ усе одно має дотик і кінець", () => {
    const schedule = scheduleEffect(buildStrikePresentation({ damageType: null, school: null, isHealing: false, hasVolume: false, hasFlight: false }), []);
    expect(schedule.impacts).toEqual([0]);
    expect(schedule.end).toBeGreaterThan(0);
  });
});

describe("фронт хвилі", () => {
  it("дальше доходить пізніше, а за краєм не виходить за межі", () => {
    const times = Array.from({ length: 11 }, (_, index) => findFrontTime(index / 10));
    expect([times[0], times[10], findFrontTime(-1), findFrontTime(4)]).toEqual([0, 1, 0, 1]);
    expect([...times].sort((left, right) => left - right)).toEqual(times);
  });

  it("число чекає хвилю: ціль при вершині дістає своє одразу, а при краї — коли фронт дійшов; промінь без хвилі не чекає", () => {
    const { steps } = findSpellPresentation("RULES_2014", "cone-of-cold")!;
    expect([0, 1, 3].map((share) => findFrontMs(steps, share))).toEqual([0, 760, 760]);
    expect(findFrontMs(steps, 0.4)).toBeGreaterThan(150);
    expect(findFrontMs(findSpellPresentation("RULES_2014", "lightning-bolt")!.steps, 1)).toBe(0);
  });

  it.each(["flame-strike", "moonbeam"])("стовп %s торкається землі разом із числом, а не після нього", (spell) => {
    const { steps, windupMs } = findSpellPresentation("RULES_2014", spell)!;
    const column = steps.find((step) => step.kind === "cloud" && (step.look === "pillar" || step.look === "shaft"))!;
    expect(column).toMatchObject({ from: "start", at: windupMs - PILLAR_FALLS, opensMs: PILLAR_FALLS });
    expect(findFrontMs(steps, 1)).toBe(0);
  });

  it("обпалений слід «Небесного вогню» лишається після стовпа", () => {
    const { steps, windupMs } = findSpellPresentation("RULES_2014", "flame-strike")!;
    const findLasts = (kind: string) => steps.find((step) => step.kind === kind)!.lasts;
    expect(findLasts("wash") + windupMs - findLasts("cloud")).toBeGreaterThan(3000);
  });

  it("у «Конуса холоду» один на хмару, скалки, кристали й паморозь", () => {
    /// Гроно довкола цілі — кульмінація після фронту, а не його шар.
    const layers = findSpellPresentation("RULES_2014", "cone-of-cold")!.steps.filter((step) => ["cloud", "sparks", "crystals", "wash"].includes(step.kind) && !(step.kind === "crystals" && step.meters));
    const opened = layers.filter((step) => "opensMs" in step && step.opensMs).map((step) => ({ kind: step.kind, from: step.from, at: step.at, opensMs: "opensMs" in step ? step.opensMs : 0 }));
    expect(new Set(opened.map(({ kind }) => kind))).toEqual(new Set(["cloud", "sparks", "crystals", "wash"]));
    opened.forEach((step) => expect(step).toMatchObject({ from: "impact", at: 0, opensMs: opened[0].opensMs }));
  });
});

describe("типовий показ", () => {
  const base = { ruleset: "RULES_2014" as const, isHealing: false, hasVolume: false, hasFlight: false };

  it.each([...PRESENTED_DAMAGE, "UNKNOWN", null])("шкода %s видна зброєю, чарами й зоною", (damageType) => {
    for (const spell of [null, "unlisted-spell"]) {
      expectComplete(findPresentation({ ...base, spell, damageType }));
      expectComplete(findPresentation({ ...base, spell, damageType, hasVolume: true }));
      expectComplete(findPresentation({ ...base, spell, damageType, hasFlight: true }));
    }
  });

  it("промах не має звуку дотику", () => {
    const strike = findPresentation({ ...base, spell: null, damageType: "SLASHING" });
    const missed = strike.sounds.filter(({ when }) => when !== "hit").map(({ name }) => name);
    expect(missed).toEqual(["blade-swing", "shield-block"]);
    expect(strike.steps.some((step) => step.kind === "sparks" && step.when === "miss")).toBe(true);
  });

  it("постріл лишає слід і звучить тятивою, а не лезом", () => {
    const shot = findPresentation({ ...base, spell: null, damageType: "PIERCING", hasFlight: true });
    expect(shot.steps[0].kind).toBe("flight");
    expect(shot.steps.some(({ kind }) => kind === "slash")).toBe(false);
    expect(shot.sounds.filter(({ when }) => when !== "hit").map(({ name }) => name)).toEqual(["arrow-loose"]);
  });

  it("лікування видно й без влучання", () => {
    const healing = findPresentation({ ...base, spell: "unlisted-spell", damageType: null, isHealing: true });
    expect(healing.steps.some((step) => step.kind === "sparks" && step.when === undefined)).toBe(true);
  });

  it("відоме заклинання має перевагу над типом шкоди", () => {
    const own = findSpellPresentation("RULES_2014", "fireball")!;
    const shown = findPresentation({ ...base, spell: "fireball", damageType: "COLD" });
    expect(shown).toMatchObject({ palette: own.palette });
    expect(shown.sounds.map(({ name }) => name)).toEqual(["spell.fireball.cast", "spell.fireball.impact"]);
    expect(shown.steps.slice(0, own.steps.length)).toEqual(own.steps);
    expect(findPresentation({ ...base, ruleset: "RULES_2024", spell: "counterspell", damageType: null }).windupMs).toBe(460);
  });

  it("слабкий пристрій показує ті самі кроки меншою кількістю", () => {
    const fireball = findPresentation({ ...base, spell: "fireball", damageType: "FIRE" });
    const amount = (isLight: boolean) => chooseSteps(fireball, isLight, false).reduce((sum, step) => sum + ("amount" in step ? step.amount : "motes" in step ? step.motes : 0), 0);
    expect(amount(true)).toBeLessThan(amount(false) * 0.6);
  });
});

describe("прихований нападник", () => {
  const hidden = { ruleset: "RULES_2014" as const, isHealing: false, hasVolume: false, hasFlight: false, isHidden: true };
  const listKinds = (facts: Partial<ShownFacts>, when?: "miss") => findPresentation({ ...hidden, spell: null, damageType: "PIERCING", ...facts }).steps.filter((step) => when === undefined || ("when" in step && step.when === when)).map(({ kind }) => kind);
  const REVEALING = ["gather", "flight", "beam", "facet", "spirits", "syllables", "slash"];

  it.each([null, "unlisted-spell", ...PRESENTED_SPELLS])("%s не показує сторони, жесту й звуку заклинача", (spell) => {
    for (const damageType of ["SLASHING", "PIERCING", "FIRE", null]) for (const hasFlight of [false, true]) {
      const shown = findPresentation({ ...hidden, spell, damageType, hasFlight });
      expect(shown.steps.filter(({ kind }) => REVEALING.includes(kind))).toEqual([]);
      expect(shown.sounds.filter(({ place }) => place !== "targets")).toEqual([]);
      expect(shown.steps.length).toBeGreaterThan(0);
    }
  });

  it("промах здіймає пил на місці, а не блок щитом", () => {
    expect(listKinds({}, "miss")).toEqual(["cloud", "sparks"]);
    expect(findPresentation({ ...hidden, spell: null, damageType: "PIERCING" }).sounds.filter(({ when }) => when === "miss").map(({ name }) => name)).toEqual(["spell-pass"]);
  });

  it("вибух у далекій точці лишається видимим", () => {
    const kinds = listKinds({ spell: "fireball", damageType: "FIRE", hasVolume: true });
    expect(kinds).toContain("cloud");
    expect(kinds).not.toContain("flight");
  });
});

describe("чаклування без цілі", () => {
  const cast = { damageType: null, isHealing: false, hasVolume: false, hasFlight: false, isOwnCast: true };

  it.each(EDITIONS)("не обводять колами заклинача, що зник і став кимось іншим: %s", (ruleset) => {
    const kinds = findPresentation({ ...cast, ruleset, spell: "shapechange" }).steps.map(({ kind }) => kind);
    expect(kinds).toEqual(expect.arrayContaining(["react", "body"]));
    expect(kinds).not.toContain("circles");
  });

  const STRIKES = ["flight", "beam", "slash", "crystals"];
  const everySpell = EDITIONS.flatMap((ruleset) => [...PRESENTED_SPELLS, "unlisted-spell"].map((spell) => ({ ruleset, spell })));

  it.each(everySpell)("$spell у $ruleset видно без польоту, удару й відповіді на влучання (денне сяйво — не удар)", ({ ruleset, spell }) => {
    const shown = findPresentation({ ...cast, ruleset, spell });
    expectComplete(shown);
    expect(shown.steps.filter((step) => (STRIKES.includes(step.kind) && !(step.kind === "slash" && step.form === "sun")) || ("when" in step && step.when !== undefined))).toEqual([]);
    expect(shown.sounds.filter((sound) => "when" in sound && sound.when !== undefined)).toEqual([]);
  });

  it("крок із when: undefined стається завжди, тож лишається: заклинач справді зникає", () => {
    const shown = findPresentation({ ...cast, ruleset: "RULES_2014", spell: "vanish-to-the-space-between-worlds" });
    expect(shown.steps.filter((step) => step.kind === "react" && step.motion === "vanish")).toHaveLength(1);
  });

  it.each(["shield", "invisibility", "misty-step", "counterspell"])("%s без спалаху", (spell) => {
    for (const ruleset of EDITIONS) expect(findPresentation({ ...cast, ruleset, spell }).steps.some(({ kind }) => kind === "flash")).toBe(false);
  });

  it("закляття удару лишає свої кольори й рід", () => {
    const fireball = findSpellPresentation("RULES_2014", "fireball")!;
    expect(findPresentation({ ...cast, ruleset: "RULES_2014", spell: "fireball" })).toMatchObject({ recipe: "projectile", palette: fireball.palette });
  });

  it("школи різняться і кольором, і фігурою, і рухом частинок", () => {
    const shown = SPELL_SCHOOLS.map((school) => buildCasting({ look: findSchoolLook(school), intent: "other" }));
    const corners = shown.map(({ steps }) => steps.flatMap((step) => (step.kind === "circles" ? [step.corners] : []))[0]);
    expect(new Set(shown.map(({ palette }) => palette.body)).size).toBe(SPELL_SCHOOLS.length);
    expect(new Set(corners).size).toBe(SPELL_SCHOOLS.length);
  });

  it("чари без шкоди на комусь обіймають його фігурою школи, а не спалахом", () => {
    const shown = buildStrikePresentation({ damageType: null, school: findSchoolLook("enchantment"), isHealing: false, hasVolume: false, hasFlight: false });
    expect(shown.palette).toEqual(findSchoolLook("enchantment").palette);
    expect(shown.steps.some(({ kind }) => kind === "flash" || kind === "slash")).toBe(false);
  });
});

describe("заклинання без власного вигляду", () => {
  it("відрізняються від тих, що його мають", () => {
    for (const ruleset of EDITIONS) {
      expect(PRESENTED_SPELLS.every((key) => findSpellPresentation(ruleset, key) !== null)).toBe(true);
      expect(findSpellPresentation(ruleset, "unlisted-spell")).toBeNull();
    }
  });
});
