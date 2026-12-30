import { describe, expect, it } from "vitest";
import { findFighterRuleset, findRollerKey, listTargetKeys } from "@/components/games/world3d/staging/target-cycle";
import { listPlanRisks } from "@/components/games/world3d/staging/plan-risks";
import type { WorldMoveMode } from "@/rules/world3d/path";
import { toMm, type Vec3Mm } from "@/rules/world3d/units";

type Change = { isFoe?: boolean; isDown?: boolean; conditions?: string[] };
const place = (key: string, x: number, { isFoe = false, isDown = false, conditions = [] }: Change = {}) => ({
  key,
  view: { at: [toMm(x), 0, 0] as Vec3Mm, size: "MEDIUM", isFoe },
  person: { name: key, target: key.startsWith("hero") ? { persId: Number(key.split(":")[1]) } : { creatureId: Number(key.split(":")[1]) }, isDown, conditions },
});

describe("перебір цілей клавіатурою", () => {
  const me = place("hero:1", 0);
  const field = [me, place("hero:2", 5), place("creature:1", 30, { isFoe: true }), place("creature:2", 10, { isFoe: true }), place("creature:3", 5, { isFoe: true, isDown: true })];

  it("спершу найближчі супротивники, далі свої, полеглі наприкінці, себе немає", () => {
    expect(listTargetKeys(field, me, false)).toEqual(["creature:2", "creature:1", "hero:2", "creature:3"]);
  });

  it("лікують лише героїв, зокрема себе", () => {
    expect(listTargetKeys(field, me, true)).toEqual(["hero:1", "hero:2"]);
  });

  it("істота майстра перебирає героїв, хоч хто відкрив статблок", () => {
    expect(findRollerKey({ rollerCreatureId: 2 }, null)).toBe("creature:2");
    expect(findRollerKey({ fromCreatureId: 3 }, "hero:1")).toBe("creature:3");
    expect(findRollerKey({}, "hero:1")).toBe("hero:1");
    expect(listTargetKeys(field, field[3], false).slice(0, 2)).toEqual(["hero:2", "hero:1"]);
  });
});

it("редакція нападника: герой зі знімка світу, істота зі статблоку, чужий герой невідомий", () => {
  const actors = [{ key: "hero:1", ability: { strength: 10, ownSpeeds: [], budgetsMm: { walk: 1, crawl: 1, climb: 1, swim: 1, fly: 0, jump: 1 }, ruleset: "RULES_2024" as const } }, { key: "hero:2" }];
  const creatures = [{ id: 7, ruleset: "RULES_2024" as const }];
  expect(findFighterRuleset({ key: "hero:1", creatureId: null }, actors, creatures)).toBe("RULES_2024");
  expect(findFighterRuleset({ key: "creature:7", creatureId: 7 }, actors, creatures)).toBe("RULES_2024");
  expect(findFighterRuleset({ key: "hero:2", creatureId: null }, actors, creatures)).toBeUndefined();
});

describe("ризики шляху у свій хід", () => {
  const TURN = { key: "hero:1", spentMm: 0, dashes: 0 };
  const describeWalk = (actors: ReturnType<typeof place>[], turn: typeof TURN | null = TURN, mode: WorldMoveMode = "walk") => {
    const steps = [0, 10, 20, 30].map((feet) => ({ at: [toMm(feet), 0, 0] as Vec3Mm, costMm: toMm(feet), slowdown: null }));
    const crew = { list: () => actors, find: (key: string | null) => actors.find((actor) => actor.key === key) ?? null };
    return listPlanRisks({ key: "hero:1", mode, plan: { steps, costMm: toMm(30), stop: null, turns: 1, isOffGround: false } }, crew as unknown as Parameters<typeof listPlanRisks>[1], turn);
  };

  it("попереджає про супротивника, від якого відходять", () => {
    expect(describeWalk([place("hero:1", 0), place("creature:1", -5, { isFoe: true })])).toEqual(["Спровокує атаку, якщо без «Відступу»: creature:1"]);
  });

  it("свої, непритомні й мирний час не лякають", () => {
    expect(describeWalk([place("hero:1", 0), place("hero:2", -5), place("creature:1", -5, { isFoe: true, conditions: ["stunned"] })])).toEqual([]);
    expect(describeWalk([place("hero:1", 0), place("creature:1", -5, { isFoe: true })], null)).toEqual([]);
  });

  it("не у свій хід каже, хто ходить, а схованого не називає", () => {
    const field = [place("hero:1", 0), place("creature:1", -5, { isFoe: true })];
    expect(describeWalk(field, { ...TURN, key: "creature:1" })).toEqual(["Зараз ходить: creature:1"]);
    expect(describeWalk(field, { ...TURN, key: "creature:9" })).toEqual(["Зараз не ваш хід"]);
  });

  it("попереджає про лаву на шляху, але не тому, хто з неї виходить", () => {
    const listRisks = (hazards: ("lava" | undefined)[]) => {
      const steps = hazards.map((hazard, index) => ({ at: [toMm(index * 5), 0, 0] as Vec3Mm, costMm: toMm(index * 5), slowdown: null, hazard }));
      const crew = { list: () => [], find: () => null };
      return listPlanRisks({ key: "hero:1", mode: "walk", plan: { steps, costMm: toMm(10), stop: null, turns: 1, isOffGround: false } }, crew as unknown as Parameters<typeof listPlanRisks>[1], null);
    };
    expect(listRisks([undefined, "lava", "lava"])).toEqual(["Крізь лаву, це небезпечно: шкоду визначає майстер"]);
    expect(listRisks(["lava", undefined, undefined])).toEqual([]);
  });

  it("називає спосіб руху, навіть поза боєм", () => {
    const describeWay = (mode: WorldMoveMode) => describeWalk([place("hero:1", 0)], null, mode);
    expect(describeWay("jump")).toEqual(["Стрибок"]);
    expect(describeWay("climb")).toEqual(["Лазіння: майстер може попросити перевірку Атлетики"]);
  });

  it("нагадує про вставання", () => {
    expect(describeWalk([place("hero:1", 0, { conditions: ["prone"] })])).toHaveLength(1);
    expect(describeWalk([place("hero:1", 0, { conditions: ["prone"] })], null)).toEqual(["Лежить: повзе, кожен фут коштує вдвічі"]);
    expect(describeWalk([place("hero:1", 0, { conditions: ["prone"] })], null, "fly")).toEqual(["Політ"]);
  });
});
