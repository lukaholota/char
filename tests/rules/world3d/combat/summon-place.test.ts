import { describe, expect, it } from "vitest";
import { buildSpellSlug } from "@/lib/spell-link";
import { listSummonSpells } from "@/rules/summon-spells";
import { findActorBody } from "@/rules/world3d/actor-body";
import { checkSummon, NO_ROOM, UNSEEN_PLACE, type SummonAim } from "@/rules/world3d/combat/summon-place";
import type { WorldNode } from "@/rules/world3d/nodes";
import { buildWorldSpace } from "@/rules/world3d/space";
import { findSpatialProfile } from "@/rules/world3d/spells/spatial-profile";
import type { Vec3Mm } from "@/rules/world3d/units";

const slab = (id: string, at: Vec3Mm, size: Vec3Mm): WorldNode => ({ id, kind: "slab", at, yaw: 0, size, material: "planks", holes: [] });
/// Підлога, глуха стіна на z = 3 м, поміст на 4 м угорі, прохід 1,1 м між низькими стінками на x = -6 м.
const space = buildWorldSpace([
  slab("floor", [0, 0, 0], [40_000, 300, 40_000]),
  slab("wall", [0, 9000, 3000], [8000, 9000, 300]),
  slab("loft", [0, 4000, -10_000], [8000, 300, 8000]),
  slab("left", [-6700, 1000, 0], [300, 1000, 3000]),
  slab("right", [-5300, 1000, 0], [300, 1000, 3000]),
]);
const FAMILIAR = findSpatialProfile("RULES_2014", "find-familiar")!;
const STEED = findSpatialProfile("RULES_2014", "find-steed")!;
const BEAST = findSpatialProfile("RULES_2014", "summon-beast")!;
const LANE: Vec3Mm = [-6000, 0, 0];
const caster = { at: [0, 0, 0] as Vec3Mm, size: "MEDIUM" };

const summon = (goal: Vec3Mm, change: Partial<SummonAim> = {}, size = "MEDIUM") => {
  const check = checkSummon(space, { caster, body: findActorBody(size), goal, profile: BEAST, occupants: [], zones: [], ...change });
  return check.ok ? check.place : check.text;
};

describe("місце прикликаної істоти", () => {
  it("дальність міряється в кожного закляття своя, від заклинача, з висотою", () => {
    expect(summon([2000, 0, 0], { profile: FAMILIAR })).toEqual({ at: [2000, 0, 0], supportId: "floor" });
    expect(summon([4000, 0, 0], { profile: FAMILIAR })).toBe("Задалеко: дальність 10 фт");
    expect(summon([4000, 0, 0], { profile: STEED })).toMatchObject({ at: [4000, 0, 0] });
    expect(summon([0, 4000, -8900], { profile: STEED })).toBe("Задалеко: дальність 30 фт");
  });

  it("вузький прохід пускає середню істоту, а велику — ні", () => {
    expect(summon(LANE)).toMatchObject({ at: LANE });
    expect(summon(LANE, {}, "LARGE")).toBe(NO_ROOM);
    expect(summon([5000, 0, -2000], {}, "LARGE")).toMatchObject({ supportId: "floor" });
  });

  it("на іншому поверсі стає на його підлогу, у порожнечі й на зайнятому — ні", () => {
    expect(summon([0, 4000, -8000])).toEqual({ at: [0, 4000, -8000], supportId: "loft" });
    expect(summon([0, 2200, -8000])).toBe(NO_ROOM);
    expect(summon(caster.at, { occupants: [{ at: caster.at, body: findActorBody("MEDIUM"), isHostile: false }] })).toBe(NO_ROOM);
  });

  it("глуха стіна спиняє кожне закляття, а туман — лише те, що вимагає бачити місце", () => {
    expect(summon([0, 0, 6000], { profile: STEED })).toBe("Між заклиначем і цим місцем суцільна перешкода");
    expect(summon([0, 0, 6000])).toBe(UNSEEN_PLACE);
    const fog = { zones: [{ ruleset: "RULES_2014" as const, spell: "fog-cloud", volume: { shape: "sphere" as const, sizeFeet: 10, origin: [6000, 0, 0] as Vec3Mm } }] };
    expect(summon([6000, 0, 0], { ...fog, profile: STEED })).toMatchObject({ at: [6000, 0, 0] });
    expect(summon([6000, 0, 0], fog)).toBe(UNSEEN_PLACE);
  });
});

it("кожне закляття прикликання має просторовий профіль, однаковий в обох редакціях: приціл не питає редакції", () => {
  for (const { engName } of [...listSummonSpells("RULES_2014"), ...listSummonSpells("RULES_2024")]) {
    const [old, fresh] = (["RULES_2014", "RULES_2024"] as const).map((ruleset) => findSpatialProfile(ruleset, buildSpellSlug(engName)));
    expect([engName, Number.isFinite(old?.rangeFeet), old?.rangeFeet, old?.blockedBy]).toEqual([engName, true, fresh?.rangeFeet, fresh?.blockedBy]);
  }
});
