import { beforeEach, describe, expect, it } from "vitest";
import { useDiceUIStore } from "@/lib/stores/diceUIStore";
import {
  buildAbilityRollContext,
  buildCreatureActionRollContext,
  buildInitiativeRollContext,
  buildRollOutcome,
  buildSkillRollContext,
  buildSpellAttackRollContext,
  buildWeaponRollContext,
  formatExtraDice,
  listRollNotations,
  countMainDice,
  describeActionDice,
  describeDamageByType,
  isFlatAction,
} from "./roll-contexts";
import { buildSpellRollContext } from "./spell-roll-contexts";

describe("підсумок кидка", () => {
  it("к20 з перевагою бере більший кубик і додає бонус", () => {
    expect(buildRollOutcome({ actionKey: "save", label: "Ряткидок", bonus: 3, d20Mode: "ADVANTAGE", mainDiceCount: 2, extraDice: [] }, [6, 15])).toMatchObject({ baseValue: 15, total: 18 });
    expect(buildRollOutcome({ actionKey: "save", label: "Ряткидок", bonus: 3, d20Mode: "DISADVANTAGE", mainDiceCount: 2, extraDice: [] }, [6, 15])).toMatchObject({ baseValue: 6, total: 9 });
  });

  it("шкода складає всі кубики", () => {
    expect(buildRollOutcome({ actionKey: "damage", label: "Шкода", bonus: 2, d20Mode: null, mainDiceCount: 2, extraDice: [] }, [3, 5])).toMatchObject({ baseValue: 8, total: 10 });
  });
});

describe("дальність у кидку зброї", () => {
  it("є лише коли відома; без неї контекст старий", () => {
    const input = { weaponName: "Спис", attackBonus: 5, damageBonus: 3, damageDice: "1к6", damageType: "PIERCING" as const };
    const plain = buildWeaponRollContext(input);
    const range = { reachFeet: 5, normalFeet: 20, longFeet: 60 };
    expect(plain).not.toHaveProperty("range");
    expect(buildWeaponRollContext({ ...input, range: null })).toEqual(plain);
    expect(buildWeaponRollContext({ ...input, range })).toEqual({ ...plain, range });
  });
});

describe("шкода за типами в підписі кидка", () => {
  it("меч з додатковою дроблячою шкодою: кожен тип своєю частиною", () => {
    const context = buildWeaponRollContext({ weaponName: "Меч", attackBonus: 5, damageBonus: 10, damageDice: "1к8", damageType: "SLASHING", damageExtraDice: [{ sides: 4, sign: 1, label: "Молот", damageType: "BLUDGEONING" }], damageBonusParts: [{ label: "Молот", damageType: "BLUDGEONING", value: 5 }] });
    const damage = context.actions[1];
    expect(damage).toMatchObject({ damageType: "SLASHING", bonusParts: [{ value: 5 }] });
    const outcome = buildRollOutcome({ actionKey: "damage", label: "Шкода", bonus: 10, d20Mode: null, mainDiceCount: 1, extraDice: damage.extraDice ?? [], damageType: damage.damageType, bonusParts: damage.bonusParts }, [4, 2]);
    expect(describeDamageByType({ ...outcome, groups: [{ values: outcome.dieValues }], extra: outcome.extraValues })).toBe("4+5 (ріжуча) + 2+5 (дробяча)");
  });

  it("кидок без типів лишається старим підписом", () => {
    expect(describeDamageByType({ groups: [{ values: [3] }], extra: [{ sign: -1, label: "Зменшення", value: 2 }], bonus: 1 })).toBeNull();
  });
});

describe("O39 — кубики стану в кидку", () => {
  const bless = { sides: 4, sign: 1 as const, label: "Благословення" };
  const reduce = { sides: 4, sign: -1 as const, label: "Зменшення" };

  it("Благословення додає к4 до ряткидка з перевагою", () => {
    const outcome = buildRollOutcome({ actionKey: "save", label: "Ряткидок", bonus: 3, d20Mode: "ADVANTAGE", mainDiceCount: 2, extraDice: [bless] }, [6, 15, 3]);
    expect(outcome).toMatchObject({ dieValues: [6, 15], baseValue: 15, total: 21 });
    expect(outcome.extraValues).toEqual([{ ...bless, value: 3 }]);
  });

  it("Зменшення віднімає к4 від шкоди, але не нижче 1", () => {
    const small = buildRollOutcome({ actionKey: "damage", label: "Шкода", bonus: 0, d20Mode: null, mainDiceCount: 1, extraDice: [reduce] }, [2, 4]);
    expect(small.total).toBe(1);
  });

  it("звичайна шкода без від'ємних кубиків може бути й нульовою", () => {
    expect(buildRollOutcome({ actionKey: "damage", label: "Шкода", bonus: -1, d20Mode: null, mainDiceCount: 1, extraDice: [] }, [1]).total).toBe(0);
  });

  it("кубики стану коротко: «+к4», від'ємний — «−к4»", () => {
    expect(formatExtraDice([bless])).toBe("+к4");
    expect(formatExtraDice([bless, reduce])).toBe("+к4 −к4");
    expect(formatExtraDice([])).toBe("");
  });

  it("нотації: к20 за режимом, далі кубики стану", () => {
    const action = { key: "save", label: "Ряткидок", count: 1, sides: 20, bonus: 0, isD20: true, extraDice: [bless] };
    expect(listRollNotations(action, "ADVANTAGE")).toEqual(["2d20", "1d4"]);
    expect(listRollNotations(action, "NORMAL")).toEqual(["1d20", "1d4"]);
  });

  it("стан іде в дію: режим і джерела", () => {
    const context = buildSkillRollContext("Атлетика", "Сила", 7, undefined, { mode: "ADVANTAGE", sources: ["Лють"], extraDice: [] });
    expect(context.actions[0]).toMatchObject({ mode: "ADVANTAGE", modeSources: ["Лють"] });
  });
});

describe("контексти кидків листа", () => {
  it("зброя — атака к20 і шкода з кубиків зброї, атака летить одразу", () => {
    const context = buildWeaponRollContext({ weaponName: "Довгий меч", attackBonus: 5, damageBonus: 3, damageDice: "1к8" });
    expect(context.actions).toEqual([
      { key: "attack", label: "Атака", count: 1, sides: 20, bonus: 5, isD20: true },
      { key: "damage", label: "Шкода", count: 1, sides: 8, bonus: 3, isD20: false },
    ]);
    expect(context.autoRollKey).toBe("attack");
  });

  it("зброя з двома групами кубиків кидає другу групу як додаткові кубики шкоди", () => {
    const context = buildWeaponRollContext({ weaponName: "Палаючий меч", attackBonus: 5, damageBonus: 3, damageDice: "1d8+2d6", damageExtraDice: [{ sides: 4, sign: 1, label: "Лють" }] });
    expect(context.subtitle).toBe("Шкода 1к8+2к6");
    expect(context.actions[1]).toMatchObject({ count: 1, sides: 8, extraDice: [{ sides: 6, sign: 1, label: "2к6" }, { sides: 6, sign: 1, label: "2к6" }, { sides: 4, sign: 1, label: "Лють" }] });
  });

  it("характеристика — перевірка й ряткидок зі своїми бонусами, летить те, чого торкнулися", () => {
    const check = buildAbilityRollContext("Сила", 2, 5);
    expect(check.actions.map((action) => [action.label, action.bonus])).toEqual([
      ["Перевірка", 2],
      ["Ряткидок", 5],
    ]);
    expect(check.autoRollKey).toBe("check");
    expect(buildAbilityRollContext("Сила", 2, 5, "save").autoRollKey).toBe("save");
  });

  it("навичка, ініціатива й атака заклинанням — один кидок, що летить одразу", () => {
    expect(buildSkillRollContext("Виживання", "Мудрість", 4)).toMatchObject({ title: "Виживання", subtitle: "Мудрість", autoRollKey: "check" });
    expect(buildInitiativeRollContext(2)).toMatchObject({ autoRollKey: "initiative", actions: [{ bonus: 2, isD20: true }] });
    expect(buildSpellAttackRollContext(7, "Чарівник")).toMatchObject({ subtitle: "Чарівник", autoRollKey: "spell-attack" });
  });

  it("контекст несе правку туди, де лист дозволяє правити", () => {
    const onEdit = () => {};
    expect(buildAbilityRollContext("Сила", 2, 5, "check", onEdit).onEdit).toBe(onEdit);
    expect(buildAbilityRollContext("Сила", 2, 5).onEdit).toBeUndefined();
  });
});

describe("дія істоти з ряткидком цілі", () => {
  const ray = { creatureName: "Банка", actionName: "Промінь", rolls: [{ kind: "attack" as const, bonus: 8 }, { kind: "damage" as const, count: 2, sides: 8, bonus: 0 }, { kind: "save" as const, ability: "CON" as const, dc: 14 }], saveEffect: { ability: "CON" as const, dc: 14, condition: "poisoned" as const, area: { shape: "circle" as const, sizeFeet: 10 } } };

  it("ряткидок несе власний ефект, а шкода променя лишається звичайною", () => {
    const context = buildCreatureActionRollContext({ ...ray, index: 1, canRollTargetSave: true });
    expect(context.targetSave).toBeUndefined();
    expect(context.actions.map((action) => action.label)).toEqual(["Атака", "Шкода", "Ряткидок"]);
    expect(context.actions[2].targetSave).toEqual({ abilityName: "Статури", dc: 14, effect: { ability: "CON", damageType: null, isHalfOnSave: false, condition: "poisoned" } });
  });

  it("без права кидати ряткидок цілі кнопки немає, решта дії лишається", () => {
    expect(buildCreatureActionRollContext({ ...ray, index: 1 }).actions.map((action) => action.key)).toEqual(["roll-0", "roll-1"]);
  });

  it("зона ефекту — лише коли натиснуто сам ряткидок", () => {
    expect(buildCreatureActionRollContext({ ...ray, index: 2, canRollTargetSave: true }).targetArea).toMatchObject({ shape: "circle", sizeFeet: 10 });
    expect(buildCreatureActionRollContext({ ...ray, index: 1, canRollTargetSave: true }).targetArea).toBeUndefined();
  });
});

describe("стан панелі кубиків", () => {
  beforeEach(() => useDiceUIStore.getState().close());

  it("тап по числу відкриває панель у режимі кидка з контекстом", () => {
    const store = useDiceUIStore;
    store.getState().openRoll(buildAbilityRollContext("Сила", 2, 5));
    expect(store.getState()).toMatchObject({ isOpen: true, mode: "roll", rollContext: { title: "Сила" } });
  });

  it("закриття панелі кидка закриває її повністю, а кнопка в навігації перемикає вільні кубики", () => {
    const store = useDiceUIStore;
    store.getState().openRoll(buildInitiativeRollContext(2));
    store.getState().close();
    expect(store.getState()).toMatchObject({ isOpen: false, rollContext: null });

    store.getState().toggle();
    expect(store.getState()).toMatchObject({ isOpen: true, mode: "free" });
    store.getState().openRoll(buildInitiativeRollContext(2));
    store.getState().toggle();
    expect(store.getState().isOpen).toBe(false);
  });
});

describe("кидок заклинання", () => {
  const fireball = { attack: false, save: "DEX" as const, rollsLater: false, pieces: null, rolls: [{ key: "spell-0", label: "Шкода", count: 9, sides: 6, bonus: 0 }] };

  it("Вогняна куля кидає шкоду одразу й показує СК ряткидка цілі", () => {
    const context = buildSpellRollContext({ spellName: "Вогняна куля", plan: fireball, slotLabel: "Слот 4 рівня", attackBonus: 7, saveDC: 15 });
    expect(context).toMatchObject({ title: "Вогняна куля", subtitle: "Слот 4 рівня", autoRollKey: "spell-0", targetSave: { abilityName: "Спритності", dc: 15 } });
    expect(context.actions).toEqual([{ key: "spell-0", label: "Шкода", count: 9, sides: 6, bonus: 0, isD20: false }]);
  });

  it("два типи шкоди — дві нотації поспіль, число без кубиків не кидається", () => {
    const iceStorm = { key: "spell-0", label: "Шкода", count: 2, sides: 8, bonus: 0, isD20: false, secondDice: { count: 4, sides: 6 }, extraDice: [{ sides: 4, sign: 1 as const, label: "Благословення" }] };
    expect(listRollNotations(iceStorm, "NORMAL")).toEqual(["2d8", "4d6", "1d4"]);
    expect(describeActionDice(iceStorm)).toBe("2к8 + 4к6");
    expect(countMainDice(iceStorm, "ADVANTAGE")).toBe(6);
    expect(isFlatAction(iceStorm)).toBe(false);
    const heal = { key: "spell-0", label: "Лікування", count: 0, sides: 0, bonus: 70, isD20: false };
    expect(isFlatAction(heal)).toBe(true);
    expect(isFlatAction({ ...heal, isD20: true })).toBe(false);
    expect(buildRollOutcome({ actionKey: heal.key, label: heal.label, bonus: 70, d20Mode: null, mainDiceCount: 0, extraDice: [] }, [])).toMatchObject({ dieValues: [], total: 70 });
  });

  it("атака заклинанням іде першою й кидається одразу, промені — в підписі", () => {
    const ray = { attack: true, save: null, rollsLater: false, pieces: { label: "Променів", count: 4 }, rolls: [{ key: "spell-0", label: "Шкода", count: 2, sides: 6, bonus: 0 }] };
    const context = buildSpellRollContext({ spellName: "Пекучий промінь", plan: ray, slotLabel: "Слот 3 рівня", attackBonus: 7, saveDC: 15 });
    expect(context.actions.map((action) => action.key)).toEqual(["spell-attack", "spell-0"]);
    expect(context).toMatchObject({ subtitle: "Слот 3 рівня · Променів: 4", autoRollKey: "spell-attack", targetSave: undefined });
    expect(context.actions[0]).toMatchObject({ isD20: true, bonus: 7 });
  });

  it("заклинання без ряткидка теж лишається названим у кидку", () => {
    const ray = { attack: true, save: null, rollsLater: false, pieces: null, rolls: [{ key: "spell-0", label: "Шкода", count: 1, sides: 10, bonus: 0 }] };
    const spell = { engName: "Fire Bolt", level: 0, ruleset: "RULES_2014" as const };
    expect(buildSpellRollContext({ spellName: "Вогняний снаряд", plan: ray, attackBonus: 5, saveDC: 13, spell })).toMatchObject({ spell, targetSave: undefined });
  });

  it.each(["RULES_2014", "RULES_2024"] as const)("шкода атаки заклинанням несе свій тип, %s", (ruleset) => {
    const plan = { attack: true, save: null, rollsLater: false, pieces: null, rolls: [{ key: "spell-0", label: "Шкода", count: 1, sides: 10, bonus: 0 }] };
    const { actions } = buildSpellRollContext({ spellName: "Вогняний снаряд", plan, attackBonus: 5, saveDC: 13, spell: { engName: "Fire Bolt", level: 0, ruleset } });
    expect(actions.map((action) => action.damageType)).toEqual([undefined, "FIRE"]);
  });

  it("без книжного заклинання кидок не називає ні його, ні типу", () => {
    const ray = { attack: true, save: null, rollsLater: false, pieces: null, rolls: [{ key: "spell-0", label: "Шкода", count: 1, sides: 10, bonus: 0 }] };
    expect(buildSpellRollContext({ spellName: "Вогняний снаряд", plan: ray, attackBonus: 5, saveDC: 13 })).not.toHaveProperty("spell");
  });

  it("шкода, що приходить пізніше, не кидається сама", () => {
    const mark = { attack: false, save: null, rollsLater: true, pieces: null, rolls: [{ key: "spell-0", label: "Шкода", count: 1, sides: 6, bonus: 0 }] };
    expect(buildSpellRollContext({ spellName: "Мітка мисливця", plan: mark, attackBonus: 5, saveDC: 13 }).autoRollKey).toBeUndefined();
  });
});
