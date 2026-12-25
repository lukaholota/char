import { describe, expect, it } from "vitest";
import { getAllSpells } from "@/lib/spellsData";
import { buildSpellSlug } from "@/lib/spell-link";
import type { Ruleset } from "@/rules/types";
import type { WorldNode } from "@/rules/world3d/nodes";
import { buildWorldSpace } from "@/rules/world3d/space";
import { findCastShape } from "@/rules/world3d/spells/spatial-profile";
import { findZoneRule, listZoneSpells } from "@/rules/world3d/spells/zone-rules";
import { toMm, type Vec3Mm } from "@/rules/world3d/units";
import type { SpellVolume } from "@/rules/world3d/volumes";
import { findMoveObstacle, findZoneGoal, findZoneMove, moveZoneTo } from "@/rules/world3d/zone-move";
import type { ZoneShape } from "@/rules/world3d/zone-space";

const RULESETS: readonly Ruleset[] = ["RULES_2014", "RULES_2024"];
const feet = (x: number, y: number, z: number): Vec3Mm => [toMm(x), toMm(y), toMm(z)];
const floor: WorldNode = { id: "floor", kind: "slab", at: [0, 0, 0], yaw: 0, size: [30_000, 300, 30_000], material: "planks", holes: [] };
const buildWall = (height: number): WorldNode => ({ id: "wall", kind: "wall", at: [0, 0, toMm(10)], yaw: 0, size: [30_000, height, 300], material: "stone", openings: [] });
const [open, walled, fenced] = [[floor], [floor, buildWall(3000)], [floor, buildWall(900)]].map((nodes) => buildWorldSpace(nodes));

const buildZone = (spell: string, at: Vec3Mm = feet(0, 0, 0)): ZoneShape => {
  const { isFromCaster: _, ...shape } = findCastShape("RULES_2014", spell, { name: spell, shape: "circle", sizeFeet: 5 });
  return { spell, ruleset: "RULES_2014", volume: { ...shape, origin: at } as SpellVolume };
};
const check = (spell: string, goal: Vec3Mm, { space = open, casterAt = null as Vec3Mm | null, zones = [] as ZoneShape[] } = {}) => findMoveObstacle(buildZone(spell), goal, { space, casterAt, zones });

describe("рух зони", () => {
  it.each(RULESETS)("дальність руху — з опису закляття (%s)", (ruleset) => {
    const spells = new Map(getAllSpells(ruleset).map((spell) => [buildSpellSlug(spell.engName), spell.description]));
    const moving = listZoneSpells(ruleset).flatMap((key) => {
      const [move, text] = [findZoneRule(ruleset, key)?.move, spells.get(key)];
      return move && text ? [{ key, feet: move.feet, text }] : [];
    });
    expect(moving.map(({ key }) => key)).toEqual(expect.arrayContaining(["moonbeam", "flaming-sphere", "cloudkill", "incendiary-cloud", ruleset === "RULES_2014" ? "dawn" : "conjure-celestial"]));
    for (const { key, feet: far, text } of moving) expect(text, key).toMatch(new RegExp(`${far} фут`));
  });

  it("далі за правило не йде, і висота теж рахується", () => {
    expect(check("moonbeam", feet(42, 0, 42))).toBeNull();
    expect(check("moonbeam", feet(45, 0, 45))).toBe("Задалеко: за раз 60 фт");
    expect(check("moonbeam", feet(45, 45, 0))).toBe("Задалеко: за раз 60 фт");
    expect(check("web", feet(5, 0, 0))).toBe("Ця зона не рухається");
  });

  it("сфера котиться по опорі: стіна й силова стіна спиняють, низький паркан — ні", () => {
    expect(check("flaming-sphere", feet(0, 0, 20))).toBeNull();
    expect(check("flaming-sphere", feet(0, 0, 20), { space: fenced })).toBeNull();
    expect(check("flaming-sphere", feet(0, 0, 20), { space: walled })).toBe("Дорогу перекрито");
    expect(check("moonbeam", feet(0, 0, 20), { space: walled })).toBeNull();
    const force: ZoneShape = { spell: "wall-of-force", ruleset: "RULES_2014", volume: { shape: "wall", origin: feet(-20, 0, 10), points: [feet(-20, 0, 10), feet(20, 0, 10)], sizeFeet: 100, heightFeet: 10, widthFeet: 1 / 48 } };
    expect(check("flaming-sphere", feet(0, 0, 20), { zones: [force] })).toBe("Дорогу перекрито");
    expect(check("flaming-sphere", feet(0, 15, 0))).toBe("Це заклинання стоїть на землі чи підлозі, а тут нема опори");
    expect(findZoneGoal(buildZone("flaming-sphere"), feet(5, 1, 0), open)).toEqual(feet(5, 0, 0));
    expect(findZoneGoal(buildZone("moonbeam"), feet(5, 1, 0), open)).toEqual(feet(5, 1, 0));
  });

  it("отруйну хмару жене лише геть від заклинача", () => {
    const casterAt = feet(0, 0, -30);
    expect([feet(0, 0, 10), feet(0, 0, -10), feet(3, 0, -3)].map((goal) => check("cloudkill", goal, { casterAt }))).toEqual([null, "Ця зона рухається лише геть від заклинача", "Ця зона рухається лише геть від заклинача"]);
    expect(check("cloudkill", feet(0, 0, -10))).toBeNull();
  });

  // Підлога з люком: під люком погріб на −10 футах, навколо нього суцільна земля.
  const cellar = buildWorldSpace([{ ...floor, holes: [{ x: 0, z: 0, w: 6000, d: 6000 }] }, { ...floor, id: "cellar", at: feet(0, -10, 0), size: [8000, 300, 8000] }]);
  const OUTSIDE = "Тут край світу або глибина під землею";
  const PATHS = { ground: "flaming-sphere dust-devil whirlwind", free: "moonbeam dawn healing-spirit conjure-celestial", away: "cloudkill incendiary-cloud" };
  it.each(Object.entries(PATHS).flatMap(([path, keys]) => keys.split(" ").map((spell) => ({ path, spell }))))("$path $spell: під землю й за край світу не йде, а погребом нижче нуля йде", ({ path, spell }) => {
    const ruleset: Ruleset = spell === "conjure-celestial" ? "RULES_2024" : "RULES_2014";
    expect(findZoneRule(ruleset, spell)?.move?.path).toBe(path);
    const go = (at: Vec3Mm, goal: Vec3Mm) => findMoveObstacle({ ...buildZone(spell, at), ruleset }, goal, { space: cellar, casterAt: null, zones: [] });
    expect(go(feet(30, 0, 0), feet(30, -8, 0))).toBe(OUTSIDE);
    expect(go(feet(0, -10, 0), feet(0, -18, 0))).toBe(OUTSIDE);
    expect(go(feet(45, 0, 0), feet(52, 0, 0))).toBe(OUTSIDE);
    expect(go(feet(30, 0, 0), feet(37, 0, 0))).toBeNull();
    expect(go(feet(0, -10, 0), feet(6, -10, 0))).toBeNull();
  });

  it("форма лишається тією самою, а зону на учасникові не пересувають", () => {
    const { volume } = buildZone("moonbeam", feet(1, 2, 3));
    expect(moveZoneTo(volume, feet(9, 0, 9))).toEqual({ ...volume, origin: feet(9, 0, 9) });
    expect(findZoneMove({ ...buildZone("moonbeam"), anchorKey: null })).toMatchObject({ feet: 60 });
    expect(findZoneMove({ ...buildZone("moonbeam"), anchorKey: "hero:1" })).toBeNull();
    expect(findZoneMove({ ...buildZone("web"), anchorKey: null })).toBeNull();
  });
});
