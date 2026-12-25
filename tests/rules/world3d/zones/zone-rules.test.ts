import { describe, expect, it } from "vitest";
import { getAllSpells } from "@/lib/spellsData";
import { buildSpellSlug } from "@/lib/spell-link";
import { findSpellArea } from "@/rules/spell-area";
import type { Ruleset } from "@/rules/types";
import { findSpatialProfile } from "@/rules/world3d/spells/spatial-profile";
import { buildWallVolume, clampWallPoint, findPointsLimit, findWall, isWallAllowed, WALL_SPELLS } from "@/rules/world3d/spells/wall-forms";
import { findZoneRule, isZoneVolumeAllowed, listZoneSpells } from "@/rules/world3d/spells/zone-rules";
import { toMm, type Vec3Mm } from "@/rules/world3d/units";
import { parseSpellDuration } from "@/rules/world3d/zones";

const RULESETS: readonly Ruleset[] = ["RULES_2014", "RULES_2024"];
const feet = (x: number, y: number, z: number): Vec3Mm => [toMm(x), toMm(y), toMm(z)];
const FIRE = findWall("RULES_2014", "wall-of-fire")!;
const loadSpells = (ruleset: Ruleset) => new Map(getAllSpells(ruleset).map((spell) => [buildSpellSlug(spell.engName), spell]));

describe("таблиця тривалих зон", () => {
  it.each(RULESETS)("кожне закляття корпусу має форму й тривалість (%s)", (ruleset) => {
    const spells = loadSpells(ruleset);
    const known = listZoneSpells(ruleset).filter((key) => spells.has(key));
    expect(known.length).toBeGreaterThan(35);
    const broken = known.filter((key) => (!findWall(ruleset, key) && !findSpatialProfile(ruleset, key)?.shape) || parseSpellDuration(spells.get(key)!.duration) === 0);
    expect(broken).toEqual([]);
  });

  /// Жодної назви повз: друкарська помилка в таблиці мовчки лишила б закляття без зони.
  it("кожен рядок таблиці є хоч в одному корпусі", () => {
    const all = new Set(RULESETS.flatMap((ruleset) => [...loadSpells(ruleset).keys()]));
    expect([...new Set([...RULESETS.flatMap(listZoneSpells), ...WALL_SPELLS])].filter((key) => !all.has(key))).toEqual([]);
  });

  it("розміри стін — з опису закляття обох редакцій", () => {
    const quotes: Record<string, RegExp[]> = { "wall-of-fire": [/60 фут/, /20 фут/, /1 фут/], "wall-of-stone": [/(10|десяти) панел/], "wind-wall": [/50 фут/, /15 фут/], "blade-barrier": [/100 фут/, /60 фут/] };
    for (const ruleset of RULESETS) for (const [key, patterns] of Object.entries(quotes)) for (const pattern of patterns) expect(loadSpells(ruleset).get(key)?.description, `${ruleset} ${key}`).toMatch(pattern);
    expect(findWall("RULES_2014", "wall-of-thorns")?.forms[1].sizeFeet).toBe(40);
    expect(findWall("RULES_2024", "wall-of-thorns")?.forms[1].sizeFeet).toBe(20);
    expect(findWall("RULES_2024", "fireball")).toBeNull();
  });

  it("пласка мапа стін і далі не малює: її області без змін", () => {
    for (const ruleset of RULESETS) for (const key of ["wall-of-fire", "wall-of-force", "wall-of-ice"]) {
      const spell = loadSpells(ruleset).get(key)!;
      expect(findSpellArea({ engName: spell.engName, description: spell.description })).toBeNull();
    }
    const fireball = loadSpells("RULES_2014").get("fireball")!;
    expect(findSpellArea({ engName: fireball.engName, description: fireball.description })).toMatchObject({ shape: "circle", sizeFeet: 20 });
  });

  it("правила різняться редакцією, а незнайоме закляття зони не має", () => {
    expect(findZoneRule("RULES_2014", "cloudkill")?.on).toEqual({ enter: 0, start: 0 });
    expect(findZoneRule("RULES_2024", "cloudkill")?.on).toEqual({ enter: 0, end: 0, swept: 0 });
    expect([findZoneRule("RULES_2014", "conjure-celestial"), findZoneRule("RULES_2024", "conjure-celestial")?.move]).toEqual([null, { feet: 30, path: "free" }]);
    expect(findZoneRule("RULES_2014", "wall-of-fire")).toMatchObject({ slow: 1, isOnGround: false, blocks: ["sight"], on: { enter: 0, end: 10 } });
    expect(findZoneRule("RULES_2014", "gust-of-wind")?.isCarried).toBe(true);
    expect(findZoneRule("RULES_2014", "jallarzis-storm-of-radiance")).toBeNull();
    expect(findZoneRule("RULES_2014", "fireball")).toBeNull();
  });
});

describe("форма, яку дозволяє опис", () => {
  const [band, ring] = FIRE.forms;
  it("стіна не довша за правило, а кільце лише свого діаметра", () => {
    expect(isWallAllowed("RULES_2014", "wall-of-fire", buildWallVolume(band, [feet(0, 0, 0), feet(60, 0, 0)]))).toBe(true);
    expect(isWallAllowed("RULES_2014", "wall-of-fire", buildWallVolume(band, [feet(0, 0, 0), feet(61, 0, 0)]))).toBe(false);
    expect(isWallAllowed("RULES_2014", "wall-of-fire", buildWallVolume(band, [feet(0, 0, 0), feet(0, 0, 0)]))).toBe(false);
    expect(isWallAllowed("RULES_2014", "wall-of-fire", buildWallVolume(ring, [feet(0, 0, 0)]))).toBe(true);
    expect(isWallAllowed("RULES_2014", "wall-of-fire", { ...buildWallVolume(ring, [feet(0, 0, 0)]), sizeFeet: 60 })).toBe(false);
    expect(isWallAllowed("RULES_2014", "fireball", buildWallVolume(ring, [feet(0, 0, 0)]))).toBe(false);
  });

  it("пряма стіна не гнеться, гнучка — до дванадцяти точок", () => {
    const straight = findWall("RULES_2014", "blade-barrier")!.forms[0];
    expect([findPointsLimit(straight), findPointsLimit(band), findPointsLimit(ring)]).toEqual([2, 12, 1]);
    expect(isWallAllowed("RULES_2014", "blade-barrier", buildWallVolume(straight, [feet(0, 0, 0), feet(10, 0, 0), feet(10, 0, 10)]))).toBe(false);
  });

  it("наступна точка зупиняється там, де скінчилася довжина", () => {
    expect(clampWallPoint(band, [], feet(500, 0, 0))).toEqual(feet(500, 0, 0));
    expect(clampWallPoint(band, [feet(0, 0, 0), feet(40, 0, 0)], feet(40, 0, 90))).toEqual(feet(40, 0, 20));
    expect(clampWallPoint(band, [feet(0, 0, 0)], feet(10, 0, 0))).toEqual(feet(10, 0, 0));
  });

  it("решта зон — рівно з профілю", () => {
    const { shape } = findSpatialProfile("RULES_2014", "web")!;
    const web = { ...shape!, origin: feet(0, 0, 0) };
    expect(isZoneVolumeAllowed("RULES_2014", "web", web)).toBe(true);
    expect(isZoneVolumeAllowed("RULES_2014", "web", { ...web, sizeFeet: 100 })).toBe(false);
    expect(isZoneVolumeAllowed("RULES_2014", "wall-of-fire", web)).toBe(false);
    expect(isZoneVolumeAllowed("RULES_2014", "wall-of-fire", buildWallVolume(ring, [feet(0, 0, 0)]))).toBe(true);
    expect(isZoneVolumeAllowed("RULES_2014", "shield", web)).toBe(false);
  });

  it("бік має лише стіна вогню", () => {
    for (const spell of WALL_SPELLS) {
      const volume = buildWallVolume(findWall("RULES_2014", spell)!.forms[0], [feet(0, 0, 0), feet(10, 0, 0)]);
      expect(isZoneVolumeAllowed("RULES_2014", spell, { ...volume, side: 1 }), spell).toBe(spell === "wall-of-fire");
    }
    const { shape } = findSpatialProfile("RULES_2014", "web")!;
    expect(isZoneVolumeAllowed("RULES_2014", "web", { ...shape!, origin: feet(0, 0, 0), side: 1 })).toBe(false);
  });

  /// «Радіус збільшується на 20 футів за кожен рівень» є лише в туману; нова зона з таким описом має зʼявитися в таблиці росту.
  it.each(RULESETS)("кожна зона, що росте з коміркою, приймається в усіх своїх розмірах (%s)", (ruleset) => {
    const spells = loadSpells(ruleset);
    const listGrown = listZoneSpells(ruleset).filter((key) => {
      const higher = /вищ[а-яіїєґ]* рівн[\s\S]*$/iu.exec(spells.get(key)?.description ?? "")?.[0] ?? "";
      return /(радіус|розмір|площ|довжин|діаметр|куб)[^.]*(збільшу|зроста)/iu.test(higher);
    });
    expect(listGrown).toEqual(["fog-cloud"]);
    for (const sizeFeet of [20, 40, 60, 180]) expect(isZoneVolumeAllowed(ruleset, "fog-cloud", { shape: "sphere", origin: feet(0, 0, 0), sizeFeet })).toBe(true);
    for (const sizeFeet of [10, 30, 200]) expect(isZoneVolumeAllowed(ruleset, "fog-cloud", { shape: "sphere", origin: feet(0, 0, 0), sizeFeet })).toBe(false);
  });
});
