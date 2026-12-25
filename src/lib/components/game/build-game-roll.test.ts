import { parseGameRollDraft } from "@/server/game-sessions/parse-game-roll-draft";
import { describe, expect, it } from "vitest";
import { buildCreatureActionRollContext, buildD20Action, buildInitiativeRollContext, buildRollOutcome, buildWeaponRollContext, countMainDice } from "@/lib/components/dice/roll-contexts";
import { buildSpellRollContext } from "@/lib/components/dice/spell-roll-contexts";
import { findGameRollProblem } from "@/rules/game-roll";
import { ADDED_DAMAGE_KEY, buildActionGameRoll, buildFreeGameRoll, buildTargetSaveGameRoll, canRollTakeTarget, findActionRollKind, takeDiceToPublish } from "./build-game-roll";

function rollAction(context: ReturnType<typeof buildWeaponRollContext>, actionIndex: number, d20Mode: "NORMAL" | "ADVANTAGE" | "DISADVANTAGE", values: number[]) {
  const action = context.actions[actionIndex];
  const outcome = buildRollOutcome(
    { actionKey: action.key, label: action.label, bonus: action.bonus, d20Mode: action.isD20 ? d20Mode : null, mainDiceCount: action.isD20 ? (d20Mode === "NORMAL" ? 1 : 2) : action.count, extraDice: action.extraDice ?? [] },
    values,
  );
  return buildActionGameRoll({ context, action, d20Mode }, outcome);
}

describe("buildTargetSaveGameRoll", () => {
  const rolls = [{ kind: "save" as const, ability: "WIS" as const, dc: 12 }];
  const context = buildCreatureActionRollContext({ creatureName: "Банка", actionName: "Погляд", rolls, index: 0, canRollTargetSave: true, saveEffect: { ability: "WIS", dc: 12, condition: "frightened" } });
  const targetSave = context.actions[0].targetSave!;

  it("кидок без кубиків, який сервер приймає, з ефектом від дії статблоку", () => {
    const published = buildTargetSaveGameRoll(context, targetSave);
    expect(published).toMatchObject({ label: "Банка · Погляд · ряткидок Мудрості СК 12", isFromSheet: false, kind: null, save: { spell: null, dc: 12, effect: { ability: "WIS", damageType: null, condition: "frightened" } } });
    expect(findGameRollProblem(published.roll, { isDiceless: true })).toBeNull();
  });

  it("зона переходить у публікацію, а лоток показує вибір цілі", () => {
    const areaTargets = { creatureIds: [3], persIds: [5] };
    expect(buildTargetSaveGameRoll({ ...context, areaTargets }, targetSave).areaTargets).toEqual(areaTargets);
    expect(canRollTakeTarget(context)).toBe(true);
  });
});

describe("buildActionGameRoll", () => {
  const blessed = { mode: "ADVANTAGE" as const, sources: ["Безрозсудна атака"], extraDice: [{ sides: 4, sign: 1 as const, label: "Благословення" }] };
  const context = buildWeaponRollContext({ weaponName: "Довгий меч", attackBonus: 5, damageBonus: 3, damageDice: "1d8", attackState: blessed, damageExtraDice: [{ sides: 6, sign: 1, label: "Лють" }] });

  it("keeps advantage sources and extra dice, and the server accepts it", () => {
    const published = rollAction(context, 0, "ADVANTAGE", [4, 17, 3]);
    expect(published.label).toBe("Довгий меч · Атака");
    expect(published.roll).toMatchObject({ d20Mode: "ADVANTAGE", modeSources: ["Безрозсудна атака"], groups: [{ sides: 20, values: [4, 17] }], bonus: 5, total: 25 });
    expect(findGameRollProblem(published.roll)).toBeNull();
  });

  it("drops mode sources when the player overrides the mode", () => {
    expect(rollAction(context, 0, "NORMAL", [12, 2]).roll.modeSources).toEqual([]);
  });

  it("publishes damage with its die sides", () => {
    const published = rollAction(context, 1, "NORMAL", [6, 5]);
    expect(published.roll).toMatchObject({ d20Mode: null, groups: [{ sides: 8, values: [6] }], extra: [{ sides: 6, value: 5, label: "Лють" }], total: 14 });
    expect(findGameRollProblem(published.roll)).toBeNull();
  });

  it("adds a check verdict that matches the total", () => {
    const concentration = { title: "Концентрація", actions: [buildD20Action("save", "Ряткидок", 2)], check: { dc: 10, successText: "", failureText: "", onResult: () => {} } };
    const outcome = buildRollOutcome({ actionKey: "save", label: "Ряткидок", bonus: 2, d20Mode: "NORMAL", mainDiceCount: 1, extraDice: [] }, [8]);
    const published = buildActionGameRoll({ context: concentration, action: concentration.actions[0], d20Mode: "NORMAL" }, outcome);
    expect(published.roll.check).toEqual({ dc: 10, isSuccess: true });
    expect(findGameRollProblem(published.roll)).toBeNull();
  });
});

describe("докинуті кубики шкоди", () => {
  const context = buildWeaponRollContext({ weaponName: "Довгий меч", attackBonus: 6, damageBonus: 3, damageDice: "1d8" });
  const smite = { key: ADDED_DAMAGE_KEY, label: "Докинута шкода", count: 3, sides: 8, bonus: 0, isD20: false };

  it("ідуть шкодою в ціль окремим кидком без бонусу зброї, і сервер його приймає", () => {
    const outcome = buildRollOutcome({ actionKey: smite.key, label: smite.label, bonus: 0, d20Mode: null, mainDiceCount: 3, extraDice: [] }, [6, 4, 5]);
    const published = buildActionGameRoll({ context, action: smite, d20Mode: "NORMAL" }, outcome);
    expect(published).toMatchObject({ label: "Довгий меч · Докинута шкода", kind: "damage", isFromSheet: true, roll: { groups: [{ sides: 8, values: [6, 4, 5] }], bonus: 0, total: 15 } });
    expect(findGameRollProblem(published.roll)).toBeNull();
  });

  it("б'ють ціль і з кидка істоти", () => {
    expect(findActionRollKind({ isCreatureRoll: true }, smite)).toBe("damage");
  });
});

describe("кидок істоти з бестіарію", () => {
  const owlbear = buildCreatureActionRollContext({
    creatureName: "Сововедмідь",
    actionName: "Роздирання",
    rolls: [{ kind: "attack", bonus: 7 }, { kind: "damage", count: 2, sides: 8, bonus: 5 }],
    index: 1,
  });

  it("іде вільним кидком з назвою істоти й дії, а шкода — з її кубиками", () => {
    expect(owlbear.autoRollKey).toBe("roll-1");
    const published = rollAction(owlbear, 1, "NORMAL", [3, 8]);
    expect(published).toMatchObject({ label: "Сововедмідь · Роздирання · Шкода", isFromSheet: false });
    expect(published.roll).toMatchObject({ d20Mode: null, groups: [{ sides: 8, values: [3, 8] }], bonus: 5, total: 16 });
    expect(findGameRollProblem(published.roll)).toBeNull();
  });

  it("атака кидає к20 з бонусом", () => {
    expect(rollAction(owlbear, 0, "NORMAL", [11]).roll).toMatchObject({ d20Mode: "NORMAL", groups: [{ sides: 20, values: [11] }], total: 18 });
  });
});

describe("buildFreeGameRoll", () => {
  it("groups dice by sides and names them with «к»", () => {
    const published = buildFreeGameRoll([{ sides: 8, value: 3 }, { sides: 6, value: 2 }, { sides: 6, value: 6 }]);
    expect(published?.label).toBe("2к6 + 1к8");
    expect(published?.roll.total).toBe(11);
    expect(findGameRollProblem(published?.roll)).toBeNull();
  });

  it("publishes nothing for an empty pool", () => {
    expect(buildFreeGameRoll([])).toBeNull();
  });
});

describe("takeDiceToPublish", () => {
  it("publishes an added die alone and a reroll of the pool in full", () => {
    const published = new Set<string>();
    const firstPool = [{ rollId: 0 }, { rollId: 1 }];
    expect(takeDiceToPublish(firstPool, published, false)).toEqual(firstPool);

    const withAdded = [...firstPool, { rollId: 2 }];
    expect(takeDiceToPublish(withAdded, published, true)).toEqual([{ rollId: 2 }]);
    expect(takeDiceToPublish(withAdded, published, true)).toEqual([]);

    expect(takeDiceToPublish(withAdded, published, false)).toEqual(withAdded);
  });
});

describe("шкода заклинання в журналі", () => {
  const fireball = buildSpellRollContext({
    spellName: "Вогняна куля",
    plan: { attack: false, save: "DEX", rollsLater: false, pieces: null, rolls: [{ key: "spell-0", label: "Шкода", count: 9, sides: 6, bonus: 0 }] },
    slotLabel: "Слот 4 рівня",
    attackBonus: 7,
    saveDC: 15,
  });

  it("підписана СК ряткидка цілі й іде від персонажа", () => {
    const published = rollAction(fireball, 0, "NORMAL", [1, 2, 3, 4, 5, 6, 1, 2, 3]);
    expect(published).toMatchObject({ label: "Вогняна куля · Шкода · ряткидок Спритності СК 15", isFromSheet: true });
    expect(published.roll).toMatchObject({ groups: [{ sides: 6, values: [1, 2, 3, 4, 5, 6, 1, 2, 3] }], total: 27 });
    expect(findGameRollProblem(published.roll)).toBeNull();
  });
});

describe("шкода заклинання з ряткидком", () => {
  const fireballPlan = { attack: false, save: "DEX" as const, rollsLater: false, pieces: null, rolls: [{ key: "damage", label: "Шкода", count: 8, sides: 6, bonus: 0 }] };
  const spell = { engName: "Fireball", level: 3, ruleset: "RULES_2014" as const };
  const fireball = buildSpellRollContext({ spellName: "Вогняна куля", plan: fireballPlan, attackBonus: 5, saveDC: 15, spell });
  const rollFireball = (context: typeof fireball) => {
    const outcome = buildRollOutcome({ actionKey: "damage", label: "Шкода", bonus: 0, d20Mode: null, mainDiceCount: 8, extraDice: [] }, [1, 2, 3, 4, 5, 6, 1, 2]);
    return buildActionGameRoll({ context, action: context.actions[0], d20Mode: "NORMAL" }, outcome);
  };

  it("несе заклинання й СК, щоб кімната кинула ряткидки цілей, і зону, якщо її наклали", () => {
    const targets = { creatureIds: [3, 4], persIds: [7] };
    expect(rollFireball(fireball)).toMatchObject({ kind: "damage", save: { spell, dc: 15 } });
    expect(rollFireball(fireball).areaTargets).toBeUndefined();
    expect(rollFireball({ ...fireball, areaTargets: targets }).areaTargets).toEqual(targets);
  });

  it("несе позначку витраченого слота, і сервер її приймає", () => {
    const { roll } = rollFireball({ ...fireball, isSlotSpent: true });
    expect(roll.isSlotSpent).toBe(true);
    expect(rollFireball(fireball).roll).not.toHaveProperty("isSlotSpent");
    const body = { idempotencyKey: "0b7c3c1e-1d2f-4a9b-8c3d-5e6f7a8b9c0d", visibility: "PUBLIC", source: "CHARACTER", persId: 5, label: "Вогняна куля", rolledAt: new Date().toISOString(), roll };
    expect(parseGameRollDraft(body)).toMatchObject({ draft: { roll: { isSlotSpent: true } } });
  });

  it("заклинання без шкоди з ряткидком лишається звичайною шкодою", () => {
    const sleep = buildSpellRollContext({ spellName: "Сон", plan: fireballPlan, attackBonus: 5, saveDC: 15, spell: { ...spell, engName: "Sleep" } });
    const targets = { creatureIds: [3], persIds: [] };
    expect(rollFireball({ ...sleep, areaTargets: targets })).not.toHaveProperty("save");
    expect(rollFireball({ ...sleep, areaTargets: targets })).not.toHaveProperty("areaTargets");
  });
});

describe("кидки заклинань 4–9 рівня", () => {
  const rollFirst = (context: ReturnType<typeof buildSpellRollContext>, values: number[]) => {
    const action = context.actions[0];
    const outcome = buildRollOutcome({ actionKey: action.key, label: action.label, bonus: action.bonus, d20Mode: null, mainDiceCount: countMainDice(action, "NORMAL"), extraDice: [] }, values);
    return buildActionGameRoll({ context, action, d20Mode: "NORMAL" }, outcome);
  };

  it("Крижаний шторм публікує дві групи кубиків — по одній на тип шкоди — і сервер їх приймає", () => {
    const plan = { attack: false, save: "DEX" as const, rollsLater: false, pieces: null, rolls: [{ key: "spell-0", label: "Шкода", count: 2, sides: 8, bonus: 0, secondDice: { count: 4, sides: 6 } }] };
    const iceStorm = buildSpellRollContext({ spellName: "Крижаний шторм", plan, attackBonus: 5, saveDC: 15, spell: { engName: "Ice Storm", level: 4, ruleset: "RULES_2014" } });
    const published = rollFirst(iceStorm, [5, 4, 6, 3, 2, 4]);
    expect(published).toMatchObject({ kind: "damage", save: { dc: 15 }, roll: { groups: [{ sides: 8, values: [5, 4] }, { sides: 6, values: [6, 3, 2, 4] }], total: 24 } });
    expect(findGameRollProblem(published.roll)).toBeNull();
  });

  it("«Зцілення» публікує число без кубиків як лікування", () => {
    const plan = { attack: false, save: null, rollsLater: false, pieces: null, rolls: [{ key: "spell-0", label: "Лікування", count: 0, sides: 0, bonus: 70 }] };
    const heal = buildSpellRollContext({ spellName: "Зцілення", plan, attackBonus: 5, saveDC: 15, spell: { engName: "Heal", level: 6, ruleset: "RULES_2014" } });
    const published = rollFirst(heal, []);
    expect(published.roll).toMatchObject({ groups: [], bonus: 70, total: 70 });
    expect(findGameRollProblem(published.roll)).toBeNull();
    expect(published.kind).toBe("heal");
  });
});

describe("canRollTakeTarget", () => {
  const healingWord = buildSpellRollContext({
    spellName: "Цілюще слово",
    plan: { attack: false, save: null, rollsLater: false, pieces: null, rolls: [{ key: "spell-0", label: "Лікування", count: 1, sides: 4, bonus: 3 }] },
    attackBonus: 5,
    saveDC: 13,
  });

  it("лікування не бере ціль, атака зброєю й шкода — беруть", () => {
    expect(canRollTakeTarget(healingWord)).toBe(false);
    expect(findActionRollKind(healingWord, healingWord.actions[0])).toBe("heal");
    expect(findActionRollKind({ isCreatureRoll: true }, { ...healingWord.actions[0] })).toBeNull();
    expect(canRollTakeTarget(buildWeaponRollContext({ weaponName: "Лук", attackBonus: 5, damageBonus: 3, damageDice: "1d8" }))).toBe(true);
  });
});

describe("кидок ініціативи з листа", () => {
  it("позначений для черги бою, кидок зброї — ні", () => {
    const initiative = buildInitiativeRollContext(2) as ReturnType<typeof buildWeaponRollContext>;
    expect(rollAction(initiative, 0, "NORMAL", [13])).toMatchObject({ isInitiative: true, roll: { total: 15 } });
    const weapon = buildWeaponRollContext({ weaponName: "Кинджал", attackBonus: 4, damageBonus: 2, damageDice: "1d4" });
    expect(rollAction(weapon, 0, "NORMAL", [10]).isInitiative).toBeUndefined();
  });
});

describe("місце дії у 3D-світі", () => {
  const zone = { sceneId: 119, from: "hero:7", spell: "Fireball", volume: { shape: "sphere" as const, origin: [0, 4572, 0] as [number, number, number], sizeFeet: 20 } };
  const aimed = { ...zone, spell: null, volume: null };
  const sword = buildWeaponRollContext({ weaponName: "Меч", attackBonus: 5, damageBonus: 3, damageDice: "1d8" });

  it("зона їде зі шкодою, але не з атакою; дія по цілі — з обома", () => {
    expect(rollAction({ ...sword, worldCue: zone }, 1, "NORMAL", [6]).roll.worldCue).toEqual(zone);
    expect(rollAction({ ...sword, worldCue: zone }, 0, "NORMAL", [12]).roll.worldCue).toBeUndefined();
    expect(rollAction({ ...sword, worldCue: aimed }, 0, "NORMAL", [12]).roll.worldCue).toEqual(aimed);
    expect(rollAction(sword, 1, "NORMAL", [6]).roll).not.toHaveProperty("worldCue");
    const rapier = { ...sword, worldCue: aimed, actions: sword.actions.map((action) => (action.isD20 ? action : { ...action, damageType: "PIERCING" as const })) };
    expect(rollAction(rapier, 0, "NORMAL", [12]).roll.worldCue).toEqual({ ...aimed, damageType: "PIERCING" });
    const bow = { reachFeet: null, normalFeet: 80, longFeet: 320 };
    expect(rollAction({ ...sword, worldCue: aimed, range: bow }, 0, "NORMAL", [12]).roll.worldCue).toEqual({ ...aimed, isShot: true });
    expect(rollAction({ ...sword, worldCue: aimed, range: { ...bow, reachFeet: 5 } }, 0, "NORMAL", [12]).roll.worldCue).toEqual(aimed);
  });

  it("ряткидок цілей без кубиків теж несе зону, і сервер його приймає", () => {
    const rolls = [{ kind: "save" as const, ability: "WIS" as const, dc: 12 }];
    const gaze = buildCreatureActionRollContext({ creatureName: "Банка", actionName: "Погляд", rolls, index: 0, canRollTargetSave: true, saveEffect: { ability: "WIS", dc: 12, condition: "frightened" } });
    const { roll } = buildTargetSaveGameRoll({ ...gaze, worldCue: zone }, gaze.actions[0].targetSave!);
    expect(roll.worldCue).toEqual(zone);
    expect(findGameRollProblem(roll, { isDiceless: true })).toBeNull();
  });

  it("закляття й редакцію бере з кидка, id істоти-нападника не розкриває, кидок без цілі не ставить", () => {
    const spell = { engName: "Fire Bolt", level: 0, ruleset: "RULES_2024" as const };
    expect(rollAction({ ...sword, spell, worldCue: { ...aimed, from: "creature:9" } }, 0, "NORMAL", [12]).roll.worldCue).toEqual({ ...aimed, from: null, spell: "Fire Bolt", ruleset: "RULES_2024" });
    expect(rollAction({ ...(buildInitiativeRollContext(2) as typeof sword), worldCue: aimed }, 0, "NORMAL", [13]).roll.worldCue).toBeUndefined();
  });
});
