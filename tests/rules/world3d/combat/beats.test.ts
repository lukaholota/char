import { describe, expect, it } from "vitest";
import { EMPTY_GAME_ROLL, type GameRoll } from "@/rules/game-roll";
import type { GameRollHeroTargetView } from "@/rules/game-roll-hero-target";
import type { GameRollSaveRowView } from "@/rules/game-roll-saves";
import type { GameRollTargetView } from "@/rules/game-roll-target";
import { findBeat, findStrikeAct, isAddedStrike, isFollowUp, type RolledEvent, awaitsDamage, mergeStrike } from "@/rules/world3d/combat/beats";

const attackRoll = (value: number): GameRoll => ({ ...EMPTY_GAME_ROLL, d20Mode: "NORMAL", groups: [{ sides: 20, values: [value] }], total: value });
const damageRoll: GameRoll = { ...EMPTY_GAME_ROLL, groups: [{ sides: 8, values: [7] }], total: 7, damageType: "SLASHING" };
const foe = (over: Partial<GameRollTargetView>): GameRollTargetView => ({ creatureId: 5, name: "Гоблін", kind: "attack", isHit: true, damage: null, isDowned: false, damageDefenses: [], isUndone: false, gm: null, ...over });
const hero = (over: Partial<GameRollHeroTargetView>): GameRollHeroTargetView => ({ persId: 9, name: "Каель", kind: "attack", damage: null, healing: null, isHit: true, armorClass: null, isAppliedToSheet: true, damageDefenses: [], ...over });
const saveRow = (over: Partial<GameRollSaveRowView>): GameRollSaveRowView => ({ name: "Гоблін", creatureId: 5, persId: null, isSaved: false, damage: 28, condition: null, isAppliedToSheet: false, defenses: [], isUndone: false, gm: null, ...over });
const event = (over: Partial<RolledEvent>): RolledEvent => ({ seq: 1, authorUserId: 7, label: "Удар", source: "CHARACTER", roll: attackRoll(15), target: null, saves: null, heroTarget: null, ...over });

describe("удар і його шкода", () => {
  const attack = (isHit: boolean | null) => findBeat(event({ target: foe({ isHit }) }))!;
  const damage = (over: Parameters<typeof foe>[0]) => findBeat(event({ seq: 2, target: foe({ kind: "damage", damage: 7, ...over }) }))!;

  it("шкоду чекає лише влучання", () => {
    expect([attack(true), attack(false), attack(null), damage({})].map(awaitsDamage)).toEqual([true, false, false, false]);
  });

  it("стають одним ударом: замах від атаки, число й наслідок від шкоди", () => {
    expect(mergeStrike(attack(true), damage({}))).toMatchObject({ seq: 1, kind: "attack", targets: [{ reaction: "hurt", tone: "harm", notes: ["Влучання −7"] }] });
    expect(mergeStrike(attack(true), damage({ damage: 0 })).targets[0]).toMatchObject({ reaction: null, notes: ["Влучання", "Без шкоди"] });
  });
});

describe("findBeat", () => {
  it("рахує кубики з усіх груп: «Магічний дротик» летить стільки разів, скільки кинуто к4", () => {
    const darts: GameRoll = { ...EMPTY_GAME_ROLL, groups: [{ sides: 4, values: [1, 4] }, { sides: 4, values: [3] }], total: 11 };
    expect(findBeat(event({ roll: darts, target: foe({ kind: "damage", damage: 11 }) }))?.dice).toBe(3);
  });

  it("мовчить про чуже: прихований, скасований кидок, повідомлення й кидок без цілі", () => {
    const target = foe({});
    expect(findBeat(event({ target, roll: null }))).toBeNull();
    expect(findBeat(event({ target, isCancelled: true }))).toBeNull();
    expect(findBeat(event({ target, cancelsSeq: 3 }))).toBeNull();
    expect(findBeat(event({ target, source: "MESSAGE" }))).toBeNull();
    expect(findBeat(event({}))).toBeNull();
    expect(findBeat(event({ target: foe({ creatureId: null }) }))).toBeNull();
  });

  it.each([
    [15, true, "hit", "hurt", ["Влучання"], false],
    [20, true, "hit", "hurt", ["Критичне влучання"], true],
    [3, false, "miss", "dodge", ["Промах"], false],
    [12, null, null, null, [], false],
  ] as const)("атака: к20 = %s, влучання = %s", (value, isHit, outcome, reaction, notes, isCritical) => {
    const beat = findBeat(event({ roll: attackRoll(value), target: foe({ isHit }) }));
    expect(beat).toMatchObject({ kind: "attack", isCritical, targets: [{ key: { creatureId: 5 }, outcome, reaction, notes }] });
  });

  it("шкода показує вже зменшене опорами число, а неприйнята майстром числа не називає", () => {
    expect(findBeat(event({ roll: damageRoll, target: foe({ kind: "damage", damage: 3 }) }))).toMatchObject({ kind: "damage", damageType: "SLASHING", targets: [{ notes: ["−3"], tone: "harm" }] });
    expect(findBeat(event({ roll: damageRoll, target: foe({ kind: "damage", damage: 0 }) }))?.targets[0]).toMatchObject({ reaction: null, notes: ["Без шкоди"] });
    expect(findBeat(event({ roll: damageRoll, target: foe({ kind: "damage", damage: null }) }))?.targets[0].notes).toEqual(["−7"]);
    expect(findBeat(event({ roll: damageRoll, target: foe({ kind: "damage", damage: 7 }), damageReview: { isPending: true } }))?.targets[0].notes).toEqual(["Шкода чекає майстра"]);
  });

  it("опір, імунітет і вразливість видно в показі: з мішаної шкоди — найпомітніше", () => {
    const note = (defense: "immune" | "resistant" | "vulnerable") => ({ damageType: "FIRE" as const, defense, before: 7, after: 3 });
    const show = (damage: number, ...defenses: ReturnType<typeof note>[]) => findBeat(event({ roll: damageRoll, target: foe({ kind: "damage", damage, damageDefenses: defenses }) }))?.targets[0];
    expect(show(3, note("resistant"))).toMatchObject({ defense: "resistant", notes: ["−3", "Опір"] });
    expect(show(0, note("immune"))).toMatchObject({ defense: "immune", reaction: null, notes: ["Без шкоди", "Імунітет"] });
    expect(show(14, note("immune"), note("vulnerable"))?.defense).toBe("vulnerable");
    const rows = [saveRow({ damage: 14, defenses: [{ damageType: "FIRE", defense: "resistant" }] })];
    expect(findBeat(event({ roll: damageRoll, saves: { ability: "DEX", dc: 15, damageType: "fire", rows } }))?.targets[0]).toMatchObject({ defense: "resistant", notes: ["−14", "Опір"] });
  });

  it("лікування й удар по герою", () => {
    expect(findBeat(event({ roll: damageRoll, heroTarget: hero({ kind: "heal", healing: 8 }) }))?.targets[0]).toMatchObject({ key: { persId: 9 }, outcome: "healed", notes: ["+8"], tone: "heal" });
    expect(findBeat(event({ roll: damageRoll, heroTarget: hero({ kind: "heal" }) }))?.targets[0].notes).toEqual(["+7"]);
    expect(findBeat(event({ heroTarget: hero({ isHit: false }), fromCreatureId: 4 }))).toMatchObject({ kind: "attack", fromCreatureId: 4, targets: [{ outcome: "miss" }] });
  });

  it("область: кожна ціль зі своїм ряткидком, прибрана істота не заважає решті", () => {
    const rows = [saveRow({}), saveRow({ creatureId: null, persId: 9, isSaved: true, damage: 14 }), saveRow({ isSaved: true, damage: 0 }), saveRow({ damage: 0, condition: "prone" }), saveRow({ damage: 0 }), saveRow({ creatureId: null })];
    const beat = findBeat(event({ roll: { ...damageRoll, damageType: undefined }, saves: { ability: "DEX", dc: 15, damageType: "fire", rows } }));
    expect(beat).toMatchObject({ kind: "save", damageType: "FIRE" });
    expect(beat?.targets.map(({ notes }) => notes)).toEqual([["−28"], ["Врятувався", "−14"], ["Врятувався"], ["Повалений"], ["Не врятувався"]]);
    expect(beat?.targets.map(({ reaction }) => reaction)).toEqual(["hurt", "hurt", "dodge", null, null]);
  });

  it("вибух у порожнє місце теж показується, а атака по цілі без зони — ні", () => {
    const volume = { shape: "sphere", origin: [0, 0, 0], sizeFeet: 20 } as const;
    expect(findBeat(event({ roll: { ...damageRoll, worldCue: { sceneId: 1, from: null, spell: "Fireball", volume: { ...volume, origin: [0, 0, 0] } } } }))).toMatchObject({ kind: "damage", targets: [], cue: { spell: "Fireball" } });
    expect(findBeat(event({ roll: { ...damageRoll, worldCue: { sceneId: 1, from: null, spell: null, volume: null } } }))).toBeNull();
  });
});

describe("чаклування без кидка", () => {
  const cast = { ...EMPTY_GAME_ROLL, worldCue: { sceneId: 1, from: null, spell: "Shield", volume: null } };

  it("показується й без цілей, а приховане — ні", () => {
    expect(findBeat(event({ roll: cast }))).toMatchObject({ kind: "cast", targets: [], cue: { spell: "Shield" } });
    expect(findBeat(event({ roll: null }))).toBeNull();
    expect(findBeat(event({ roll: cast, isCancelled: true }))).toBeNull();
  });

  it("названі цілі отримують закляття як влучання без приміток", () => {
    const beat = findBeat(event({ roll: cast, castTargets: [{ creatureId: 3 }, { persId: 7 }] }));
    expect(beat).toMatchObject({ kind: "cast", targets: [{ key: { creatureId: 3 }, outcome: "hit", reaction: null, notes: [] }, { key: { persId: 7 }, outcome: "hit" }] });
  });
});

describe("isFollowUp", () => {
  const attack = findBeat(event({ target: foe({}) }));
  const damage = (over: Partial<RolledEvent>) => findBeat(event({ seq: 2, roll: damageRoll, target: foe({ kind: "damage", damage: 7 }), ...over }))!;

  it("шкода по тій самій цілі продовжує удар", () => {
    expect(isFollowUp(attack, damage({}))).toBe(true);
    expect(isFollowUp(null, damage({ confirmsSeq: 1 }))).toBe(true);
    const onHero = findBeat(event({ heroTarget: hero({}) }));
    expect(isFollowUp(onHero, damage({ target: null, heroTarget: hero({ kind: "damage", damage: 7 }) }))).toBe(true);
  });

  const naming = (roll: GameRoll, spell: string): GameRoll => ({ ...roll, worldCue: { sceneId: 1, from: null, spell, volume: null } });

  it("шкода чарів, яких атака не називала, — свій удар без другого замаху", () => {
    const smite = damage({ roll: naming(damageRoll, "Searing Smite") });
    expect([isFollowUp(attack, smite), isAddedStrike(attack, smite)]).toEqual([false, true]);
    const bolt = findBeat(event({ roll: naming(attackRoll(15), "Fire Bolt"), target: foe({}) }));
    for (const own of [damage({ roll: naming(damageRoll, "Fire Bolt") }), damage({})]) expect([isFollowUp(bolt, own), isAddedStrike(bolt, own)]).toEqual([true, false]);
    expect(isAddedStrike(null, smite)).toBe(false);
    expect(isFollowUp(attack, damage({ roll: naming(damageRoll, "Searing Smite"), confirmsSeq: 1 }))).toBe(true);
  });

  it("інша ціль, інший автор чи інша дія — новий удар", () => {
    expect(isFollowUp(null, damage({}))).toBe(false);
    expect(isFollowUp(attack, attack!)).toBe(false);
    expect(isFollowUp(attack, damage({ authorUserId: 8 }))).toBe(false);
    expect(isFollowUp(attack, damage({ fromCreatureId: 3 }))).toBe(false);
    expect(isFollowUp(attack, damage({ target: foe({ kind: "damage", creatureId: 6, damage: 7 }) }))).toBe(false);
    expect(isFollowUp(attack, damage({ target: null, heroTarget: hero({ kind: "damage", damage: 7 }) }))).toBe(false);
  });
});

it.each([
  [{ isSpell: true, isShot: false, isClose: true, damageType: "FIRE", seq: 1 }, "cast"],
  [{ isSpell: false, isShot: false, isClose: false, damageType: "PIERCING", seq: 1 }, "throw"],
  [{ isSpell: false, isShot: true, isClose: false, damageType: "PIERCING", seq: 1 }, "shoot"],
  [{ isSpell: false, isShot: true, isClose: true, damageType: "PIERCING", seq: 1 }, "shoot"],
  [{ isSpell: false, isShot: false, isClose: true, damageType: "BLUDGEONING", seq: 1 }, "bash"],
  [{ isSpell: false, isShot: false, isClose: true, damageType: "PIERCING", seq: 1 }, "cut"],
  [{ isSpell: false, isShot: false, isClose: true, damageType: null, seq: 1 }, "slash"],
  [{ isSpell: false, isShot: false, isClose: true, damageType: "SLASHING", seq: 2 }, "chop"],
] as const)("findStrikeAct %o", (facts, act) => expect(findStrikeAct(facts)).toBe(act));
